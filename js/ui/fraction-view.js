/**
 * 分数の表示（分子・分母を横線をはさんで上下に並べる）。
 * 入力欄・ヒント・解説・正解の表示で共通に使う。外部の数式ライブラリは使わない（css/fraction.css）。
 */
import { h } from '../utils/helpers.js';

/**
 * @param {{numerator, denominator}} f 分数（数値または文字列）
 * @param {object} [o] { size: 'sm' | 'md' | 'lg', integerWhenWhole: 分母が1なら整数で表示, label: 読み上げ用 }
 */
export function renderFraction(f, o = {}) {
  const n = String(f.numerator);
  const d = String(f.denominator);
  if (o.integerWhenWhole && d === '1') {
    return h('span', { class: `frac-int frac--${o.size ?? 'md'}` }, n);
  }
  return h('span', {
    class: `frac frac--${o.size ?? 'md'}`,
    role: 'img',
    'aria-label': o.label ?? `${d}分の${n}`,
  },
  h('span', { class: 'frac__num', 'aria-hidden': 'true' }, n),
  h('span', { class: 'frac__bar', 'aria-hidden': 'true' }),
  h('span', { class: 'frac__den', 'aria-hidden': 'true' }, d));
}

/**
 * 式の表示。parts は文字列または分数（{numerator, denominator}）の配列。
 * 例) ['1 −', {1,8}, '＝', {7,8}]
 */
export function renderExpression(parts, o = {}) {
  return h('span', { class: `frac-expr frac-expr--${o.size ?? 'md'}` }, parts.map((part) => (
    typeof part === 'string' || typeof part === 'number'
      ? h('span', { class: 'frac-expr__op' }, String(part))
      : renderFraction(part, { size: o.size, integerWhenWhole: part.integer === true || o.integerWhenWhole })
  )));
}

/** 生徒の入力（分数・整数）を表示する */
export function renderProbabilityInput(input, o = {}) {
  if (input.mode === 'integer') return h('span', { class: `frac-int frac--${o.size ?? 'md'}` }, input.integer === '' ? '?' : input.integer);
  return renderFraction({
    numerator: input.numerator === '' ? '?' : input.numerator,
    denominator: input.denominator === '' ? '?' : input.denominator,
  }, o);
}
