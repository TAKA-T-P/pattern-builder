/**
 * 発展学習：数式の文字表示（テスト・開発者確認・読み上げ用）。画面の数式は ui/advanced/expression-view.js が描く。
 *   8P3 → 「8P3」、8C3 → 「8C3」、5! → 「5!」、分数 → 「(5C2 × 3C1)/8C3」
 */
import { fractionToString } from '../math/exact-fraction.js';

const OP_TEXT = Object.freeze({
  add: ' + ', subtract: ' − ', multiply: ' × ', divide: ' ÷ ',
});

const isSimple = (node) => ['integer', 'factorial', 'permutation', 'combination', 'group'].includes(node.type)
  || (node.type === 'value' && node.value.denominator === 1n && !node.raw);

/** AST を文字にする */
export function astToText(node) {
  switch (node.type) {
    case 'integer': return String(node.value);
    case 'factorial': return `${node.n}!`;
    case 'permutation': return `${node.n}P${node.r}`;
    case 'combination': return `${node.n}C${node.r}`;
    case 'group': return `(${astToText(node.child)})`;
    case 'power': return `${astToText(node.base)}^${node.exponent}`;
    case 'value': {
      if (node.raw) return `${node.raw.numerator}/${node.raw.denominator}`;
      return fractionToString(node.value);
    }
    case 'fraction': {
      const wrap = (n) => (isSimple(n) ? astToText(n) : `(${astToText(n)})`);
      return `${wrap(node.numerator)}/${wrap(node.denominator)}`;
    }
    default: return `${astToText(node.left)}${OP_TEXT[node.type]}${astToText(node.right)}`;
  }
}

/** 展開式（因数の列）を文字にする：「8 × 7 × 6」「(8 × 7 × 6)/(3 × 2 × 1)」 */
export function factorsToText(numerator, denominator = []) {
  const join = (list) => (list.length ? list.map((v) => (v === '' ? '□' : String(v))).join(' × ') : '1');
  if (!denominator.length) return join(numerator);
  const wrap = (list) => (list.length > 1 ? `(${join(list)})` : join(list));
  return `${wrap(numerator)}/${wrap(denominator)}`;
}

/** 公式1つの文字（展開式の見出し） */
export function formulaText(entry) {
  if (entry.type === 'factorial') return `${entry.n}!`;
  return `${entry.n}${entry.type === 'permutation' ? 'P' : 'C'}${entry.r}`;
}
