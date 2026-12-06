/**
 * 発展学習：問題データ（自動生成問題・固定問題・チュートリアルの確認問題で共通）。
 *
 * buildQuestion(spec) で、テンプレートが作った素の値（または将来の固定問題の JSON）から、判定に使える問題にする。
 *   {
 *     id, templateId, category, difficulty, grades: ['elementary6', 'junior2'],
 *     kind: 'counting' | 'probability',
 *     params: { … 生成パラメータ },
 *     question: '問題文', instruction: '補足の指示（「かけ算の式に直そう」など）' | null,
 *     conditions: ['条件の整理（解説）', …],
 *     answerType: 'formula' | 'pc-choice',
 *     givenFormula: '8C3' | null       … 公式が与えられた展開問題（立式は済んでいる。立式モードでも展開を入力する）
 *     expected: '8C3',                   … 模範解答の数式（仕様文字列。expression-schema.js）
 *     accepted: ['8C3', '8P3/3!', …],   … 許容する数式（expected を含む）。構造的に正規化して比べる
 *     requiredTypes: ['combination'],    … 「C を使って式を作ろう」のように必須の記号
 *     symmetricCombination: true,        … nCr = nC(n−r) を同じとみなすか
 *     choice: { answer: 'P' | 'C' | 'neither' } | null  … P・C・どちらでもない の3択（answerType 'pc-choice'）
 *     answer: { type: 'integer' | 'fraction', value: '56' | '15/28' },
 *     tags: ['repeat', 'complement', 'fixed', …],  … 誤りの分類のための目印
 *     hints: ['ヒント1', 'ヒント2', 'ヒント3'], feedback: { 誤りの種類: '専用の案内' },
 *     explanation: { notes: [] }, alternatives: ['別解の説明'],
 *     answerConfig: { formula, expansion: 'mode' | 'always' | 'never', autoCalc, numericInput, fractionInput },
 *     signature,
 *   }
 * answerConfig は第8-B段階（入試チャレンジ）で「自分で計算した数値の入力」「自動計算なし」にも広げられるようにしている
 * （今回の問題演習は numericInput: false・autoCalc: true だけを使う）。
 */
import { tokensFromSpec } from './expression/expression-schema.js';
import { parseTokens } from './expression/expression-parser.js';
import { canonicalKey } from './expression/expression-normalizer.js';
import { evaluateExpression } from './expression/expression-evaluator.js';
import { fractionToString, parseFraction } from './math/exact-fraction.js';

export const DEFAULT_ANSWER_CONFIG = Object.freeze({
  formula: true, expansion: 'mode', autoCalc: true, numericInput: false, fractionInput: false,
});

/** 仕様文字列 → AST（問題データの中で使う。誤りがあれば例外） */
export function specToAst(spec, idPrefix = 'q') {
  const res = parseTokens(tokensFromSpec(spec, { idPrefix }));
  if (!res.ok) throw new Error(`数式が正しくありません: ${spec}（${res.errors.map((e) => e.code).join(', ')}）`);
  return res.ast;
}

export function buildQuestion(spec) {
  const accepted = [...new Set([spec.expected, ...(spec.accepted ?? [])])];
  const q = {
    id: spec.id ?? null,
    templateId: spec.templateId ?? null,
    category: spec.category,
    difficulty: spec.difficulty ?? 1,
    grades: spec.grades ?? ['elementary6', 'junior2'],
    kind: spec.kind ?? 'counting',
    params: spec.params ?? {},
    question: spec.question,
    instruction: spec.instruction ?? null,
    conditions: spec.conditions ?? [],
    answerType: spec.answerType ?? 'formula',
    givenFormula: spec.givenFormula ?? null,
    expected: spec.expected,
    accepted,
    requiredTypes: spec.requiredTypes ?? [],
    symmetricCombination: spec.symmetricCombination !== false,
    orderedExpansion: Boolean(spec.orderedExpansion),
    choice: spec.choice ?? null,
    answer: spec.answer ?? null,
    tags: spec.tags ?? [],
    hints: spec.hints ?? [],
    feedback: spec.feedback ?? {},
    explanation: spec.explanation ?? { notes: [] },
    alternatives: spec.alternatives ?? [],
    answerConfig: { ...DEFAULT_ANSWER_CONFIG, ...(spec.answerConfig ?? {}) },
    signature: spec.signature ?? null,
    unit: spec.unit ?? (spec.kind === 'probability' ? '' : '通り'),
  };
  if (!q.answer) {
    const v = evaluateExpression(specToAst(q.expected));
    q.answer = { type: v.value.denominator === 1n ? 'integer' : 'fraction', value: fractionToString(v.value) };
  }
  if (!q.signature) q.signature = `${q.templateId ?? q.id}|${canonicalKey(expectedAst(q), q)}|${q.answerType}`;
  return q;
}

const astCache = new WeakMap();
/** 模範解答の AST */
export function expectedAst(q) {
  if (!astCache.has(q)) astCache.set(q, { expected: specToAst(q.expected), accepted: null });
  return astCache.get(q).expected;
}
/** 許容する数式の正規化キーの集合 */
export function acceptedKeys(q) {
  expectedAst(q);
  const c = astCache.get(q);
  if (!c.accepted) c.accepted = new Set(q.accepted.map((s) => canonicalKey(specToAst(s), q)));
  return c.accepted;
}
export const answerFraction = (q) => parseFraction(q.answer.value);

/** 展開式の入力が必要か（解答方式 mode: 'jikkuri' | 'formula'） */
export function expansionRequired(q, mode) {
  if (q.answerType !== 'formula') return false;
  const e = q.answerConfig.expansion;
  return e === 'always' || (e === 'mode' && mode === 'jikkuri');
}

/**
 * 問題データの整合性（模範解答・許容する数式の値が正解値と一致する・問題文がある 等）。
 * @returns {string[]} 問題点（なければ空）
 */
export function validateQuestion(q) {
  const problems = [];
  if (!q.question) problems.push('問題文がない');
  if (!q.category) problems.push('カテゴリがない');
  let answer;
  try { answer = answerFraction(q); } catch { problems.push(`正解値が読めない: ${q.answer?.value}`); }
  for (const s of q.accepted) {
    try {
      const v = evaluateExpression(specToAst(s));
      if (!v.ok) problems.push(`計算できない式: ${s}`);
      else if (answer && fractionToString(v.value) !== fractionToString(answer)) problems.push(`式 ${s} の値 ${fractionToString(v.value)} が正解値 ${q.answer.value} と一致しない`);
    } catch (e) {
      problems.push(String(e.message));
    }
  }
  if (q.givenFormula && !q.accepted.includes(q.givenFormula)) problems.push('与えた公式が許容する数式にない');
  if (q.answerType === 'pc-choice' && !['P', 'C', 'neither'].includes(q.choice?.answer)) problems.push('3択の正解がない');
  if (q.kind === 'probability' && answer && !(answer.numerator >= 0n && answer.numerator <= answer.denominator)) problems.push('確率が0以上1以下でない');
  if (q.hints.length < 3) problems.push('ヒントが3段階ない');
  return problems;
}
