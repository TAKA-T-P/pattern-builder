/**
 * 入試チャレンジ：小問の答えの判定（純粋関数。画面・保存とは独立）。
 *
 * 入力の形（answerType ごと）
 *   integer  { value: '1234' }
 *   fraction { mode: 'fraction' | 'integer', numerator, denominator, integer }   … fraction-pad.js と同じ形
 *   select   { ids: ['2-6', …] }                                                 … 図・表でタップした点・マス
 *   choice   { id: 'B' }
 *   linear   { a: '-1', b: '6' }                                                  … y＝ax＋b の a・b（負の数は先頭に '-'）
 *   formula  { tokens, value }  … 学習モード：既存の数式エンジンで立式を判定（tokens）
 *                                  実戦モード：計算した数値だけを判定（value。整数か分数の入力）
 * 結果 { status: 'incomplete', message } または { status: 'judged', verdict: 'correct' | 'incorrect' | 'unverified', soft?, message }
 *   soft: 'not-reduced'（約分していない。値は正しいので、約分をうながす。正解にはしない）
 *   unverified: 立式の値は正しいが、登録した式の形と一致しない（断定しない。既存の判定と同じ扱い）
 */
import { buildQuestion } from '../advanced-question.js';
import { judgeAnswer } from '../validation/formula-answer-validator.js';
import { parseFraction, reduceFraction } from '../math/exact-fraction.js';
import { EXAM_INPUT } from './exam-config.js';

const INT_RE = /^-?\d+$/;
const incomplete = (message) => ({ status: 'incomplete', message });
const judged = (verdict, message, extra = {}) => ({
  status: 'judged', verdict, correct: verdict === 'correct', message, ...extra,
});

/** 小問の整数の入力の上限けた数（小問ごとに指定できる。最大8けた） */
export const partMaxDigits = (part) => Math.min(part?.maxDigits ?? EXAM_INPUT.maxDigits, EXAM_INPUT.maxDigits);

/** 入力が空か（未入力の小問の扱い） */
export function isEmptyInput(part, input) {
  if (!input) return true;
  switch (part.answerType) {
    case 'integer': return !input.value;
    case 'fraction': return input.mode === 'integer' ? !input.integer : (!input.numerator && !input.denominator);
    case 'select': return !(input.ids?.length);
    case 'choice': return !input.id;
    case 'linear': return !input.a && !input.b;
    case 'formula': return input.tokens ? input.tokens.length === 0 : !(input.value || input.numerator || input.integer);
    default: return true;
  }
}

/** 整数の判定（文字列の '0012' のような先頭の0は数として扱う） */
export function judgeInteger(part, input) {
  const v = String(input?.value ?? '');
  if (!v) return incomplete('答えの数を入力しよう。');
  if (!/^\d+$/.test(v)) return incomplete('整数を入力しよう。');
  const correct = BigInt(v) === BigInt(part.answer.value);
  return judged(correct ? 'correct' : 'incorrect', correct ? '正解！' : '答えがちがうよ。もう一度考えてみよう。');
}

/** 入力を分数（BigInt）にする。読めなければ { error } */
export function fractionFromInput(input) {
  if (!input) return { error: '答えを入力しよう。' };
  if (input.mode === 'integer') {
    if (!input.integer) return { error: '整数を入力しよう。' };
    return { value: { numerator: BigInt(input.integer), denominator: 1n }, raw: true };
  }
  if (!input.numerator || !input.denominator) return { error: '分子と分母の両方を入力しよう。' };
  const n = BigInt(input.numerator);
  const d = BigInt(input.denominator);
  if (d === 0n) return { error: '分母に 0 は使えないよ。' };
  return { value: { numerator: n, denominator: d }, raw: true };
}

/** 分数の判定（値が等しく、約分されていれば正解。約分していないときは soft: 'not-reduced'） */
export function judgeFraction(part, input) {
  const r = fractionFromInput(input);
  if (r.error) return incomplete(r.error);
  const ans = parseFraction(part.answer.value);
  const red = reduceFraction(r.value.numerator, r.value.denominator);
  const equal = red.numerator === ans.numerator && red.denominator === ans.denominator;
  if (!equal) return judged('incorrect', '答えがちがうよ。もう一度考えてみよう。');
  const reduced = r.value.denominator === red.denominator;
  if (!reduced) {
    return judged('incorrect', '値は合っているよ。分数は約分して答えよう。', { soft: 'not-reduced' });
  }
  return judged('correct', '正解！');
}

/** 図・表の選択の判定（選んだものの集合が一致すれば正解） */
export function judgeSelect(part, input) {
  const ids = [...new Set(input?.ids ?? [])];
  if (!ids.length) return incomplete(`${part.selectNoun ?? 'あてはまるもの'}をタップして選ぼう。`);
  const want = new Set(part.answer.ids);
  const missing = [...want].filter((id) => !ids.includes(id)).length;
  const extra = ids.filter((id) => !want.has(id)).length;
  if (!missing && !extra) return judged('correct', '正解！');
  let message = '選んだものがちがうよ。';
  if (!extra && missing) message = `足りない${part.selectNoun ?? 'もの'}があるよ。`;
  else if (extra && !missing) message = `条件に合わない${part.selectNoun ?? 'もの'}もふくまれているよ。`;
  return judged('incorrect', message, { missing, extra });
}

export function judgeChoiceAnswer(part, input) {
  if (!input?.id) return incomplete('答えを1つ選ぼう。');
  const correct = input.id === part.answer.id;
  return judged(correct ? 'correct' : 'incorrect', correct ? '正解！' : '答えがちがうよ。もう一度考えてみよう。');
}

/** 一次式 y＝ax＋b の判定（a・b ともに一致して正解） */
export function judgeLinear(part, input) {
  const a = String(input?.a ?? '');
  const b = String(input?.b ?? '');
  if (!INT_RE.test(a) || !INT_RE.test(b)) return incomplete('a と b の両方に数を入れよう。');
  const okA = BigInt(a) === BigInt(part.answer.a);
  const okB = BigInt(b) === BigInt(part.answer.b);
  if (okA && okB) return judged('correct', '正解！');
  let message = '式がちがうよ。';
  if (okA && !okB) message = 'x の係数は合っているよ。定数の部分を見直そう。';
  else if (!okA && okB) message = '定数の部分は合っているよ。x の係数（符号も）を見直そう。';
  return judged('incorrect', message);
}

const formulaCache = new WeakMap();
/** 立式の小問を、既存の数式エンジンで判定できる問題にする（展開式の入力は使わない） */
export function formulaQuestion(question, part) {
  if (!formulaCache.has(part)) {
    formulaCache.set(part, buildQuestion({
      id: `${question.id}-${part.id}`,
      category: question.category,
      kind: question.learningContent === 'probability' ? 'probability' : 'counting',
      question: part.question,
      expected: part.formula.expected,
      accepted: part.formula.accepted,
      answer: { type: part.answer.value.includes('/') ? 'fraction' : 'integer', value: part.answer.value },
      hints: part.hints,
      unit: part.unit ?? '',
      answerConfig: { expansion: 'never', autoCalc: true },
    }));
  }
  return formulaCache.get(part);
}

/** 立式の判定：学習モードは数式（tokens）、実戦モードは数値（value または分数の入力） */
export function judgeFormula(question, part, input, mode) {
  if (mode === 'learning' && input?.tokens) {
    if (!input.tokens.length) return incomplete('式を作ろう。');
    const q = formulaQuestion(question, part);
    const r = judgeAnswer(q, { tokens: input.tokens, expansions: {}, mode: 'formula' });
    if (r.status !== 'judged') return incomplete(r.errors?.[0]?.message ?? '式を確かめよう。');
    const message = r.verdict === 'correct' ? '正解！ 考え方に合った式だよ。' : (r.messages?.[0] ?? '式がちがうよ。');
    return judged(r.verdict, message, { formula: r });
  }
  // 数値の入力（実戦モード・または学習モードで数値を入れたとき）
  if (part.answer.value.includes('/')) return judgeFraction(part, input);
  return judgeInteger(part, input);
}

/**
 * 小問の判定
 * @param {object} question 大問
 * @param {object} part 小問
 * @param {object} input 入力
 * @param {'learning'|'practice'} mode
 */
export function judgePart(question, part, input, mode = 'learning') {
  switch (part.answerType) {
    case 'integer': return judgeInteger(part, input);
    case 'fraction': return judgeFraction(part, input);
    case 'select': return judgeSelect(part, input);
    case 'choice': return judgeChoiceAnswer(part, input);
    case 'linear': return judgeLinear(part, input);
    case 'formula': return judgeFormula(question, part, input, mode);
    default: throw new Error(`未対応の解答形式です: ${part.answerType}`);
  }
}

/** 正解の表示用の文字列 */
export function answerText(part) {
  const a = part.answer;
  switch (part.answerType) {
    case 'integer': return `${Number(a.value).toLocaleString('ja-JP')}${part.unit ?? ''}`;
    case 'fraction': return a.value;
    case 'formula': return a.value.includes('/') ? a.value : `${Number(a.value).toLocaleString('ja-JP')}${part.unit ?? ''}`;
    case 'select': return `${a.ids.length}${part.selectNoun === '点' ? '個' : 'つ'}の${part.selectNoun ?? 'もの'}`;
    case 'choice': return part.options.find((o) => o.id === a.id)?.label ?? a.id;
    case 'linear': return linearText(a.a, a.b);
    default: return '';
  }
}

/** y＝ax＋b の表示（a＝1・−1、b＝0・負の数を整える） */
export function linearText(a, b) {
  const A = Number(a);
  const B = Number(b);
  let s = 'y＝';
  if (A === 1) s += 'x';
  else if (A === -1) s += '−x';
  else if (A === 0) s += '';
  else s += `${A < 0 ? '−' : ''}${Math.abs(A)}x`;
  if (A === 0) s += B < 0 ? `−${Math.abs(B)}` : String(B);
  else if (B > 0) s += `＋${B}`;
  else if (B < 0) s += `−${Math.abs(B)}`;
  return s;
}
