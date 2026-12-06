/**
 * 入試チャレンジ：問題データの検証（開発者画面の「全48問を検証」・テストで使う）。
 * 必須項目・カテゴリ・難易度・学習範囲・小問・答えの形・分数の範囲・けた数・ヒント3段階・解説・
 * 立式の値と答えの一致・verify（標本空間の列挙などによる独立の計算）と答えの一致・図の種類・選択肢・ID の重複を調べる。
 */
import { specToAst } from '../advanced-question.js';
import { evaluateExpression } from '../expression/expression-evaluator.js';
import { fractionToString, parseFraction } from '../math/exact-fraction.js';
import {
  EXAM_CATEGORIES, EXAM_SCOPES, KNOWLEDGE, ANSWER_TYPES,
} from './exam-config.js';
import { partMaxDigits } from './exam-answer-validator.js';
import { EXAM_QUESTIONS } from './exam-question-registry.js';

/** 図の種類（visuals/ の描画がある種類） */
export const VISUAL_TYPES = Object.freeze([
  'dice-pair', 'number-cards', 'arrangement-slots', 'coordinate-plane', 'polygon', 'route-grid',
  'movement-network', 'card-removal', 'score-grid', 'numbered-balls', 'grouped-people',
]);

const REQUIRED = ['id', 'title', 'category', 'difficulty', 'minGrade', 'learningContent', 'requiredKnowledge', 'question', 'visual', 'parts', 'relatedLessons', 'verify'];

function formulaProblems(part, specs) {
  const out = [];
  for (const s of new Set([specs.expected, ...(specs.accepted ?? [])])) {
    try {
      const r = evaluateExpression(specToAst(s));
      if (!r.ok) out.push(`式 ${s} が計算できない`);
      else if (fractionToString(r.value) !== part.answer.value) out.push(`式 ${s} の値 ${fractionToString(r.value)} が答え ${part.answer.value} と一致しない`);
    } catch (e) {
      out.push(String(e.message));
    }
  }
  return out;
}

/** verify の値と答えが一致するか */
function verifyProblem(q, part) {
  const fn = q.verify?.[part.id];
  if (typeof fn !== 'function') return `小問(${part.id})の verify がない`;
  let v;
  try { v = fn(); } catch (e) { return `小問(${part.id})の verify が失敗: ${e.message}`; }
  const a = part.answer;
  switch (part.answerType) {
    case 'select': {
      const got = [...v].sort().join(',');
      const want = [...a.ids].sort().join(',');
      return got === want ? null : `小問(${part.id})の選択の答えが verify と一致しない（${got} / ${want}）`;
    }
    case 'linear':
      return String(v?.a) === String(a.a) && String(v?.b) === String(a.b) ? null : `小問(${part.id})の一次式が verify と一致しない`;
    case 'choice':
      return String(v) === a.id ? null : `小問(${part.id})の選択肢が verify（${v}）と一致しない`;
    default:
      return String(v) === a.value ? null : `小問(${part.id})の答え ${a.value} が verify（${v}）と一致しない`;
  }
}

/** 小問の検証 */
function partProblems(q, part) {
  const out = [];
  const tag = `小問(${part.id})`;
  if (!part.question) out.push(`${tag}の問題文がない`);
  if (!ANSWER_TYPES[part.answerType]) out.push(`${tag}の解答形式が不明: ${part.answerType}`);
  const a = part.answer ?? {};
  if (['integer', 'fraction', 'formula'].includes(part.answerType)) {
    if (typeof a.value !== 'string') out.push(`${tag}の答えがない`);
    else {
      try {
        const f = parseFraction(a.value);
        if (fractionToString(f) !== a.value) out.push(`${tag}の答え ${a.value} が約分されていない`);
        if (part.answerType === 'integer' && f.denominator !== 1n) out.push(`${tag}の整数の答えが分数`);
        if (part.answerType === 'fraction' && q.learningContent === 'probability' && !(f.numerator >= 0n && f.numerator <= f.denominator)) out.push(`${tag}の確率が0以上1以下でない`);
        const digits = String(f.numerator).length;
        if (digits > partMaxDigits(part)) out.push(`${tag}の答えが入力できるけた数をこえる`);
      } catch {
        out.push(`${tag}の答えが読めない: ${a.value}`);
      }
    }
  }
  if (part.answerType === 'formula') {
    if (!part.formula?.expected) out.push(`${tag}の立式（formula.expected）がない`);
    else out.push(...formulaProblems(part, part.formula).map((m) => `${tag}: ${m}`));
  }
  if (part.formulaAid) out.push(...formulaProblems(part, part.formulaAid).map((m) => `${tag}（式で計算）: ${m}`));
  if (part.answerType === 'select' && !(a.ids?.length)) out.push(`${tag}の選択の答えがない`);
  if (part.answerType === 'choice') {
    if (!part.options?.length) out.push(`${tag}の選択肢がない`);
    else if (!part.options.some((o) => o.id === a.id)) out.push(`${tag}の正解が選択肢にない`);
    if (new Set(part.options?.map((o) => o.id)).size !== part.options?.length) out.push(`${tag}の選択肢が重複`);
  }
  if (part.answerType === 'linear' && !(/^-?\d+$/.test(a.a ?? '') && /^-?\d+$/.test(a.b ?? ''))) out.push(`${tag}の一次式の答えが不正`);
  if (part.hints?.length !== 3 || part.hints.some((h) => !h)) out.push(`${tag}のヒントが3段階ない`);
  if (!part.explanation?.steps?.length) out.push(`${tag}の解説がない`);
  const v = verifyProblem(q, part);
  if (v) out.push(v);
  return out;
}

/** 大問1つの検証。問題点の配列（なければ空） */
export function validateExamQuestion(q) {
  const out = [];
  for (const k of REQUIRED) if (q[k] === undefined || q[k] === null || q[k] === '') out.push(`${k} がない`);
  if (!EXAM_CATEGORIES.some((c) => c.id === q.category)) out.push(`カテゴリが不明: ${q.category}`);
  if (![1, 2, 3].includes(q.difficulty)) out.push(`難易度が不正: ${q.difficulty}`);
  if (!EXAM_SCOPES.some((s) => s.id === q.minGrade)) out.push(`学習範囲が不明: ${q.minGrade}`);
  if (!['counting', 'probability'].includes(q.learningContent)) out.push(`学習内容が不明: ${q.learningContent}`);
  if (q.learningContent === 'probability' && q.minGrade === 'elementary6') out.push('確率の問題が小6までになっている');
  if (typeof q.requiresCombinatorics !== 'boolean') out.push('requiresCombinatorics がない');
  for (const k of q.requiredKnowledge ?? []) if (!KNOWLEDGE[k]) out.push(`知識のタグが不明: ${k}`);
  if (!VISUAL_TYPES.includes(q.visual?.type)) out.push(`図の種類が不明: ${q.visual?.type}`);
  if (!q.parts?.length) out.push('小問がない');
  const ids = (q.parts ?? []).map((p) => p.id);
  if (new Set(ids).size !== ids.length) out.push('小問の ID が重複');
  for (const part of q.parts ?? []) out.push(...partProblems(q, part));
  if (q.explore && typeof q.explore.run !== 'function') out.push('操作体験の run がない');
  return out;
}

/** すべての問題の検証 */
export function validateAllExamQuestions(list = EXAM_QUESTIONS) {
  const results = list.map((q) => ({ id: q.id, problems: validateExamQuestion(q) }));
  const ids = list.map((q) => q.id);
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dup.length) results.push({ id: '(全体)', problems: [`問題 ID が重複: ${[...new Set(dup)].join(', ')}`] });
  return {
    ok: results.every((r) => !r.problems.length),
    total: list.length,
    invalid: results.filter((r) => r.problems.length),
    results,
  };
}
