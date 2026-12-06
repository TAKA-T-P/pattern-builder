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

const INLINE_FRACTION = /(\d+)\/(\d+)/g;

/**
 * 文章の中の「1/3」のような分数を、縦型の分数（分子・横線・分母）にして返す（レッスンの説明文などで使う）。
 * 文字列と要素の配列を返すので、h() の子にそのまま渡せる。分数がない文章はそのまま。
 */
export function renderMathText(text, o = {}) {
  if (typeof text !== 'string' || !text.includes('/')) return text;
  const out = [];
  let last = 0;
  for (const m of text.matchAll(INLINE_FRACTION)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(renderFraction({ numerator: m[1], denominator: m[2] }, { size: o.size ?? 'inline' }));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** 縦型の分数にしない要素（選択肢の option などは子要素を持てない。SVG のグラフ・すでに分数の要素も対象外） */
const MATH_SKIP = 'option, select, textarea, input, script, style, svg, .frac, .frac-int, .frac-expr, [data-no-math]';

/**
 * 要素の中の文章の「1/2」のような分数を、縦型の分数に置き換える（確率実験室の説明文・コメント・発見・クイズなど。Ver. 0.8.3）。
 * 文字列を組み立てる処理はそのままにして、描画した後の文字のノードだけを置き換える。何度呼んでも同じ結果になる。
 */
export function mathifyText(root) {
  if (!root || typeof document === 'undefined') return root;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (/\d\/\d/.test(node.nodeValue) && !node.parentElement?.closest(MATH_SKIP)
      ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const parts = renderMathText(node.nodeValue);
    if (Array.isArray(parts)) node.replaceWith(...parts);
  }
  return root;
}

/** 生徒の入力（分数・整数）を表示する */
export function renderProbabilityInput(input, o = {}) {
  if (input.mode === 'integer') return h('span', { class: `frac-int frac--${o.size ?? 'md'}` }, input.integer === '' ? '?' : input.integer);
  return renderFraction({
    numerator: input.numerator === '' ? '?' : input.numerator,
    denominator: input.denominator === '' ? '?' : input.denominator,
  }, o);
}
