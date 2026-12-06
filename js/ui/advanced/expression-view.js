/**
 * 発展学習：数式の表示（外部の数式ライブラリは使わない。css/advanced-learning.css）。
 * - 順列・組合せは n を左下、r を右下に小さく書く（₈P₃・₈C₃）
 * - 分数は縦型（分子・横線・分母）。入れ子の分数は作らない（各公式を個別に展開してから代入する）
 * - 計算過程：入力した式 → 公式ごとの展開式と約分 → 置き換えた式からの途中式 → 結果
 */
import { h } from '../../utils/helpers.js';
import { formatInteger } from '../../advanced/math/exact-fraction.js';
import { astToText } from '../../advanced/expression/expression-text.js';
import { OP_LABELS } from '../../advanced/expression/expression-schema.js';

const BLANK = '□';
const show = (v) => (v === undefined || v === null || v === '' ? BLANK : String(v));

/** 公式1つの記号（₈P₃・₈C₃・5!・整数） */
export function renderFormulaSymbol(t, o = {}) {
  const cls = `ax-sym ax-sym--${t.type}${o.size ? ` ax-sym--${o.size}` : ''}`;
  if (t.type === 'integer') return h('span', { class: cls }, t.value === undefined || t.value === null || t.value === '' ? BLANK : formatInteger(t.value));
  if (t.type === 'factorial') return h('span', { class: cls, 'aria-label': `${show(t.n)}の階乗` }, h('span', { class: 'ax-sym__base' }, show(t.n)), h('span', { class: 'ax-sym__bang' }, '!'));
  const letter = t.type === 'permutation' ? 'P' : 'C';
  return h('span', { class: cls, 'aria-label': `${show(t.n)}${letter}${show(t.r)}` },
    h('sub', { class: 'ax-sym__n' }, show(t.n)),
    h('span', { class: 'ax-sym__letter' }, letter),
    h('sub', { class: 'ax-sym__r' }, show(t.r)));
}

const opSpan = (label) => h('span', { class: 'ax-op' }, label);
const AST_OPS = {
  add: OP_LABELS['+'], subtract: OP_LABELS['-'], multiply: OP_LABELS['*'], divide: OP_LABELS['/'],
};

/** 縦型の分数 */
export function renderVFrac(num, den, cls = '') {
  return h('span', { class: `ax-frac ${cls}` },
    h('span', { class: 'ax-frac__num' }, num),
    h('span', { class: 'ax-frac__bar', 'aria-hidden': 'true' }),
    h('span', { class: 'ax-frac__den' }, den));
}

/** 分数の値（BigInt） */
export function renderValue(f, o = {}) {
  if (o.raw) return renderVFrac(formatInteger(o.raw.numerator), formatInteger(o.raw.denominator), 'ax-frac--value');
  if (f.denominator === 1n) return h('span', { class: 'ax-num' }, formatInteger(f.numerator));
  return renderVFrac(formatInteger(f.numerator), formatInteger(f.denominator), 'ax-frac--value');
}

/** AST を描く */
export function renderAst(node) {
  switch (node.type) {
    case 'integer': return h('span', { class: 'ax-num' }, formatInteger(node.value));
    case 'factorial': case 'permutation': case 'combination': return renderFormulaSymbol(node);
    case 'value': return renderValue(node.value, { raw: node.raw });
    case 'group': return h('span', { class: 'ax-group' }, h('span', { class: 'ax-paren' }, '('), renderAst(node.child), h('span', { class: 'ax-paren' }, ')'));
    case 'fraction': return renderVFrac(renderAst(node.numerator), renderAst(node.denominator));
    case 'power': return h('span', { class: 'ax-pow' }, renderAst(node.base), h('sup', {}, String(node.exponent)));
    default: return h('span', { class: 'ax-bin' }, renderAst(node.left), opSpan(AST_OPS[node.type]), renderAst(node.right));
  }
}

/** 数式の表示（読み上げ用の文字も付ける） */
export function renderExpressionLine(ast, cls = '') {
  return h('span', { class: `ax-expr ${cls}`, role: 'math', 'aria-label': astToText(ast) }, renderAst(ast));
}

/** 因数の列「8 × 7 × 6」（cancel: { index → { after, color } } で約分の表示） */
export function renderFactors(values, o = {}) {
  if (!values.length) return h('span', { class: 'ax-num' }, '1');
  const out = [];
  values.forEach((v, i) => {
    if (i > 0) out.push(opSpan('×'));
    const c = o.cancel?.[i];
    out.push(c
      ? h('span', { class: `ax-cancel ax-cancel--${c.color}`, dataset: { cancelPair: String(c.color) } },
        h('span', { class: `ax-cancel__after ax-cancel__after--${o.side ?? 'num'}` }, formatInteger(c.after)),
        h('s', { class: 'ax-cancel__before' }, formatInteger(v)))
      : h('span', { class: 'ax-num' }, formatInteger(v)));
  });
  return h('span', { class: 'ax-factors' }, out);
}

/** 展開式（分子・分母の因数）。分母がなければかけ算の列 */
export function renderExpansionExpr(numerator, denominator, o = {}) {
  if (!denominator.length) return renderFactors(numerator);
  return renderVFrac(renderFactors(numerator, { cancel: o.numCancel, side: 'num' }), renderFactors(denominator, { cancel: o.denCancel, side: 'den' }), 'ax-frac--expansion');
}

const PAIR_COLORS = 6;

/** 約分の過程（因数ごとの約分の組を同じ色で示し、約分前の数に取り消し線） */
export function renderCancellation(entry, cancellation) {
  const numCancel = {};
  const denCancel = {};
  // 同じ因数が何回も約分されたときは、最後の値を表示する
  cancellation.steps.forEach((s, k) => {
    const color = (k % PAIR_COLORS) + 1;
    numCancel[s.numIndex] = { after: s.numAfter, color };
    denCancel[s.denIndex] = { after: s.denAfter, color };
  });
  const steps = cancellation.steps.map((s, k) => h('li', { class: `pcw-cancel-step ax-cancel--${(k % PAIR_COLORS) + 1}`, dataset: { cancelStep: String(k) } },
    `${formatInteger(s.numBefore)} と ${formatInteger(s.denBefore)} を ${formatInteger(s.divisor)} でわる → ${formatInteger(s.numAfter)} と ${formatInteger(s.denAfter)}`));
  return h('div', { class: 'pcw-cancel' },
    h('div', { class: 'pcw-cancel__figure' }, renderExpansionExpr(entry.numerator.map(BigInt), entry.denominator.map(BigInt), { numCancel, denCancel })),
    steps.length ? h('ol', { class: 'pcw-cancel__steps' }, steps) : h('p', { class: 'pcw-cancel__none' }, '約分できる数の組はないよ。'));
}

/**
 * 計算過程（calculation-steps.js の結果）を行の列にする。各行は .pcw-line（順番に表示する演出に使う）。
 * @param {object} calc buildCalculation の結果
 * @param {object} [o] { unit: '通り' など }
 */
export function renderCalculation(calc, o = {}) {
  const lines = [];
  const line = (cls, ...children) => h('div', { class: `pcw-line ${cls}` }, children);
  for (const s of calc.sections) {
    if (s.kind === 'formula') {
      lines.push(line('pcw-line--formula', h('span', { class: 'pcw-line__label' }, '入力した式'), renderExpressionLine(s.ast)));
    } else if (s.kind === 'expansion') {
      const sym = renderFormulaSymbol(s.node);
      if (s.special) {
        lines.push(line('pcw-line--expansion', sym, opSpan('＝'), h('span', { class: 'ax-num' }, '1'), h('span', { class: 'pcw-line__note' }, '（何もかけない積は 1 と考えるよ）')));
        continue;
      }
      const expr = renderExpansionExpr(s.entry.numerator.map(BigInt), s.entry.denominator.map(BigInt));
      if (s.auto) {
        lines.push(line('pcw-line--expansion', sym, opSpan('＝'), expr));
      } else {
        // じっくりモード：入力した展開式の計算として示す（公式と等号で結ばない）
        lines.push(line('pcw-line--expansion pcw-line--student', h('span', { class: 'pcw-line__label' }, h('span', {}, renderFormulaSymbol(s.node, { size: 'sm' })), ' の展開式として入力した式の計算'), expr));
      }
      if (s.cancellation && s.cancellation.steps.length) {
        lines.push(line('pcw-line--cancel', h('span', { class: 'pcw-line__label' }, '約分'), renderCancellation(s.entry, s.cancellation)));
        const c = s.cancellation;
        const after = c.denominator.every((d) => d === 1n)
          ? renderFactors(c.numerator)
          : renderVFrac(renderFactors(c.numerator), renderFactors(c.denominator));
        lines.push(line('pcw-line--after', opSpan('＝'), after, opSpan('＝'), renderValue(s.value)));
      } else {
        lines.push(line('pcw-line--after', opSpan('＝'), renderValue(s.value)));
      }
    } else if (s.kind === 'arithmetic') {
      const parts = [];
      s.lines.forEach((ast, i) => {
        if (i > 0) parts.push(opSpan('＝'));
        parts.push(renderExpressionLine(ast));
      });
      lines.push(line('pcw-line--arith', h('span', { class: 'pcw-line__label' }, '公式の値を入れて計算'), h('span', { class: 'pcw-arith' }, parts)));
    } else if (s.kind === 'result') {
      lines.push(line('pcw-line--result', h('span', { class: 'pcw-line__label' }, '計算結果'), renderValue(s.value), o.unit && s.value.denominator === 1n ? h('span', { class: 'pcw-unit' }, o.unit) : null));
    }
  }
  return lines;
}
