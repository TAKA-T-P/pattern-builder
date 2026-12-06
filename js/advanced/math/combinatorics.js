/**
 * 発展学習：階乗・順列・組合せの計算型エンジン（BigInt）。
 * 既存の js/utils/combinatorics.js（すべての場合を列挙する列挙型エンジン）とは分けている。
 * ここでは場合を列挙せず、必要な個数の整数をかけ合わせて求める（20C5 = 15,504 通りも列挙しない）。
 *
 * 公式の入力として無効なもの（負の数・小数・r > n・上限を超える n）は InvalidFormulaError。
 * 「数学的に不可能な条件を 0 通りとする」場合分けは、呼び出し側（問題のテンプレート）で区別して扱う。
 */
import { toBigInt } from './exact-fraction.js';

/** 公式（n!・nPr・nCr）で扱う n の上限（通常の演習は手計算で扱える範囲。内部の検証では 20! まで） */
export const FORMULA_LIMITS = Object.freeze({ maxN: 20, maxInteger: 999999 });

export class InvalidFormulaError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'InvalidFormulaError';
    this.code = code;
  }
}

function checkInteger(value, label) {
  if (typeof value === 'bigint') {
    if (value < 0n) throw new InvalidFormulaError(`${label}は0以上の整数にしよう`, 'negative');
    return value;
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) throw new InvalidFormulaError(`${label}は整数にしよう`, 'not-integer');
  if (value < 0) throw new InvalidFormulaError(`${label}は0以上の整数にしよう`, 'negative');
  return toBigInt(value);
}

function checkN(n) {
  const big = checkInteger(n, 'n');
  if (big > BigInt(FORMULA_LIMITS.maxN)) throw new InvalidFormulaError(`nは${FORMULA_LIMITS.maxN}以下にしよう`, 'n-too-large');
  return big;
}

function checkNR(n, r) {
  const bn = checkN(n);
  const br = checkInteger(r, 'r');
  if (br > bn) throw new InvalidFormulaError('rはn以下にしよう', 'r-greater-than-n');
  return [bn, br];
}

/** 連続する整数の積 from × (from−1) × … （count 個）。count = 0 なら 1（空の積） */
function fallingProduct(from, count) {
  let result = 1n;
  for (let i = 0n; i < count; i += 1n) result *= from - i;
  return result;
}

/** n!（0! = 1! = 1） */
export function factorial(n) {
  const bn = checkN(n);
  return fallingProduct(bn, bn);
}

/** nPr = n × (n−1) × … × (n−r+1)（r 個の整数の積） */
export function permutation(n, r) {
  const [bn, br] = checkNR(n, r);
  return fallingProduct(bn, br);
}

/** nCr = nPr / r!（nCr = nC(n−r) を使って小さいほうで計算する） */
export function combination(n, r) {
  const [bn, br0] = checkNR(n, r);
  const br = br0 > bn - br0 ? bn - br0 : br0;
  // 1つずつかけて割ると、途中も必ず整数になる（C(n, k) = C(n, k−1) × (n−k+1) / k）
  let result = 1n;
  for (let k = 1n; k <= br; k += 1n) result = (result * (bn - k + 1n)) / k;
  return result;
}

/** 整数の累乗（指数は0以上の整数） */
export function integerPower(base, exponent) {
  const b = toBigInt(base);
  const e = checkInteger(exponent, '指数');
  if (e > 64n) throw new InvalidFormulaError('指数が大きすぎます', 'exponent-too-large');
  return b ** e;
}

/**
 * 公式を展開したときの因数（展開式の入力枠の数とその正しい値）。
 * - n!：n, n−1, …, 1（n 個。0! は 0 個）
 * - nPr：n, n−1, …, n−r+1（r 個）
 * - nCr：分子 nPr の r 個、分母 r, r−1, …, 1（r 個）
 * 値は Number（入力枠に表示する小さな整数）。
 */
export function expansionFactors(type, n, r) {
  const down = (from, count) => Array.from({ length: count }, (_, i) => from - i);
  if (type === 'factorial') {
    checkN(n);
    return { numerator: down(n, n), denominator: [] };
  }
  checkNR(n, r);
  if (type === 'permutation') return { numerator: down(n, r), denominator: [] };
  if (type === 'combination') return { numerator: down(n, r), denominator: down(r, r) };
  throw new InvalidFormulaError(`未対応の公式です: ${type}`, 'unknown-type');
}

/** 公式が有効か（エラーなら { ok: false, code, message }） */
export function checkFormula(type, n, r) {
  try {
    if (type === 'factorial') checkN(n);
    else checkNR(n, r);
    return { ok: true };
  } catch (e) {
    if (e instanceof InvalidFormulaError) return { ok: false, code: e.code, message: e.message };
    throw e;
  }
}
