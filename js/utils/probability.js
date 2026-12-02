/**
 * 確率の入力の解釈と正誤判定（DOMに依存しない）。
 *
 * 入力 { mode: 'fraction' | 'integer', numerator, denominator, integer }（いずれも文字列。未入力は ''）
 * - 分数モード：分子 0〜999、分母 1〜999
 * - 整数モード：確率 0・1 を答えるためのもの（0 は 0/1、1 は 1/1 として判定）
 * 未入力と 0 を区別する。分母が0など、分数として成立しない入力は答え合わせできない（誤答に数えない）。
 */
import {
  isEquivalentFraction, isProbabilityRange, isReducedFraction, reduceFraction,
} from './fraction.js';

export const PROBABILITY_ERROR_TYPES = Object.freeze([
  'probability-reversed', // 分母と分子が逆
  'probability-wrong-value', // 確率の値が違う
  'probability-out-of-range', // 0以上1以下になっていない
  'not-reduced', // 値は正しいが約分が足りない（誤答には数えない）
  'complement-not-subtracted', // 反対の場合の確率をそのまま答えた
  'invalid-fraction', // 分母が0など、分数として成立しない
]);

export function emptyProbabilityInput(mode = 'fraction') {
  return { mode, numerator: '', denominator: '', integer: '' };
}

/**
 * 入力を分数として解釈する。
 * @returns {{ status: 'empty' | 'invalid' | 'ok', fraction?: {numerator, denominator}, reason?: string }}
 */
export function parseProbabilityInput(input) {
  const p = input ?? emptyProbabilityInput();
  if (p.mode === 'integer') {
    if (p.integer === '' || p.integer === undefined || p.integer === null) return { status: 'empty', reason: '確率を入力しよう。' };
    const n = Number(p.integer);
    if (!Number.isInteger(n) || n < 0) return { status: 'invalid', reason: '0以上の整数を入力しよう。' };
    return { status: 'ok', fraction: { numerator: n, denominator: 1 } };
  }
  if (p.numerator === '' && p.denominator === '') return { status: 'empty', reason: '確率を分数で入力しよう。' };
  if (p.numerator === '') return { status: 'empty', reason: '分子を入力しよう。' };
  if (p.denominator === '') return { status: 'empty', reason: '分母を入力しよう。' };
  const numerator = Number(p.numerator);
  const denominator = Number(p.denominator);
  if (!Number.isInteger(numerator) || !Number.isInteger(denominator) || numerator < 0 || denominator < 0) {
    return { status: 'invalid', reason: '分子・分母には0以上の整数を入れよう。' };
  }
  if (denominator === 0) return { status: 'invalid', reason: '分母に0は使えないよ。分母を入れ直そう。' };
  return { status: 'ok', fraction: { numerator, denominator } };
}

/**
 * 確率の答えを判定する。
 * @param {object} input 生徒の入力
 * @param {{numerator, denominator}} expected 正しい確率（約分済みでなくてもよい）
 * @param {object} [options] { complement: 反対の場合の確率（1から引く問題で、そのまま答えたかを見分ける）, requireReduced }
 * @returns {{ isCorrect, isSoft, errors: [{type}], summary }}
 *   isSoft: 値は正しく約分だけが足りない（誤答回数に数えない）
 */
export function judgeProbability(input, expected, options = {}) {
  const parsed = parseProbabilityInput(input);
  const requireReduced = options.requireReduced !== false;
  if (parsed.status !== 'ok') {
    return {
      isCorrect: false, isSoft: false, isInvalid: true, errors: [{ type: 'invalid-fraction', reason: parsed.reason }], summary: {},
    };
  }
  const f = parsed.fraction;
  const exp = reduceFraction(expected.numerator, expected.denominator);
  const summary = { input: f, expected: exp };
  if (isEquivalentFraction(f, exp)) {
    if (requireReduced && !isReducedFraction(f.numerator, f.denominator)) {
      return { isCorrect: false, isSoft: true, errors: [{ type: 'not-reduced' }], summary };
    }
    return { isCorrect: true, isSoft: false, errors: [], summary };
  }
  const errors = [];
  // 分母と分子が逆（例：36/6）。正しい確率が0のときは逆にできないので見ない
  if (exp.numerator > 0 && isEquivalentFraction(f, { numerator: exp.denominator, denominator: exp.numerator })) {
    errors.push({ type: 'probability-reversed' });
  } else if (options.complement && isEquivalentFraction(f, options.complement)) {
    errors.push({ type: 'complement-not-subtracted' });
  } else if (!isProbabilityRange(f.numerator, f.denominator)) {
    errors.push({ type: 'probability-out-of-range' });
  } else {
    errors.push({ type: 'probability-wrong-value' });
  }
  return { isCorrect: false, isSoft: false, errors, summary };
}

/** 問題の確率（target：求めたい場合、complement：反対の場合） */
export function expectedProbability(question, target = 'target') {
  const count = target === 'complement' ? question.complementCount : (question.targetCount ?? question.totalCount);
  return reduceFraction(count, question.totalCount);
}

/** 正解を表示するときの入力（0・1 は整数で、それ以外は約分した分数で） */
export function inputFromFraction(f) {
  const r = reduceFraction(f.numerator, f.denominator);
  if (r.denominator === 1) return { mode: 'integer', numerator: '', denominator: '', integer: String(r.numerator) };
  return { mode: 'fraction', numerator: String(r.numerator), denominator: String(r.denominator), integer: '' };
}
