/**
 * 発展学習：AST の評価（正確な有理数。浮動小数点数は使わない）。
 * - 立式モード：公式（n!・nPr・nCr）を定義どおりに計算する
 * - じっくりモード：公式の代わりに、生徒が入力した展開式の値（leafValues: nodeId → 分数）を使う。
 *   生徒の展開式が誤っていても、そのまま計算する（自動で直さない）
 * 0 による除算は { ok: false, code: 'division-by-zero' }。確率として不適切な値（1より大きい・負）も、そのまま返す。
 */
import {
  DivisionByZeroError, addFraction, divideFraction, fromInteger, multiplyFraction, subtractFraction,
} from '../math/exact-fraction.js';
import {
  InvalidFormulaError, combination, factorial, integerPower, permutation,
} from '../math/combinatorics.js';

/** 公式1つの値（BigInt の分数） */
export function formulaValue(node) {
  switch (node.type) {
    case 'integer': return fromInteger(node.value);
    case 'factorial': return fromInteger(factorial(node.n));
    case 'permutation': return fromInteger(permutation(node.n, node.r));
    case 'combination': return fromInteger(combination(node.n, node.r));
    default: throw new Error(`公式ではありません: ${node.type}`);
  }
}

/**
 * @param {object} ast
 * @param {object} [o] { leafValues: Map|object（nodeId → 分数）。指定した公式はその値を使う }
 * @returns {object} 分数（例外：DivisionByZeroError・InvalidFormulaError）
 */
export function evaluateAst(ast, o = {}) {
  const lookup = o.leafValues instanceof Map ? (id) => o.leafValues.get(id) : (id) => o.leafValues?.[id];
  const ev = (node) => {
    switch (node.type) {
      case 'integer': return fromInteger(node.value);
      case 'factorial': case 'permutation': case 'combination': return lookup(node.id) ?? formulaValue(node);
      case 'group': return ev(node.child);
      case 'add': return addFraction(ev(node.left), ev(node.right));
      case 'subtract': return subtractFraction(ev(node.left), ev(node.right));
      case 'multiply': return multiplyFraction(ev(node.left), ev(node.right));
      case 'divide': return divideFraction(ev(node.left), ev(node.right));
      case 'fraction': return divideFraction(ev(node.numerator), ev(node.denominator));
      case 'power': return fromInteger(integerPower(ev(node.base).numerator, node.exponent));
      case 'value': return node.value;
      default: throw new Error(`未対応のノードです: ${node.type}`);
    }
  };
  return ev(ast);
}

/** 例外を結果にする版。{ ok: true, value } または { ok: false, code, message } */
export function evaluateExpression(ast, o = {}) {
  try {
    return { ok: true, value: evaluateAst(ast, o) };
  } catch (e) {
    if (e instanceof DivisionByZeroError) return { ok: false, code: 'division-by-zero', message: '0でわる式になっているので、計算できないよ。' };
    if (e instanceof InvalidFormulaError) return { ok: false, code: e.code, message: e.message };
    throw e;
  }
}
