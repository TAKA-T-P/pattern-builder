/**
 * 発展学習（第8-A段階）：正確な整数・有理数の計算（BigInt）。
 * 既存の js/utils/fraction.js は Number で確率の判定をしているので、そちらは変えずに、発展学習専用として新設する。
 * - 分数は { numerator: bigint, denominator: bigint }。分母は正の整数に正規化し、常に約分した形で返す。
 * - BigInt と Number を混ぜない（入力は toBigInt でそろえる）。0 による除算は DivisionByZeroError。
 * - JSON にするときは 10 進数の文字列（fractionToJSON）。
 */

export class DivisionByZeroError extends Error {
  constructor(message = '0でわることはできません') {
    super(message);
    this.name = 'DivisionByZeroError';
    this.code = 'division-by-zero';
  }
}

/** Number（安全な整数）・BigInt・整数の文字列を BigInt にする。それ以外は TypeError */
export function toBigInt(value) {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new TypeError(`整数ではありません: ${value}`);
    return BigInt(value);
  }
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) return BigInt(value.trim());
  throw new TypeError(`整数ではありません: ${String(value)}`);
}

const abs = (x) => (x < 0n ? -x : x);

/** 最大公約数（BigInt。gcd(0, 0) = 0） */
export function gcd(a, b) {
  let x = abs(toBigInt(a));
  let y = abs(toBigInt(b));
  while (y) [x, y] = [y, x % y];
  return x;
}

/** 約分した分数（分母は正。0 は 0/1） */
export function reduceFraction(numerator, denominator = 1n) {
  let n = toBigInt(numerator);
  let d = toBigInt(denominator);
  if (d === 0n) throw new DivisionByZeroError();
  if (d < 0n) { n = -n; d = -d; }
  if (n === 0n) return { numerator: 0n, denominator: 1n };
  const g = gcd(n, d);
  return { numerator: n / g, denominator: d / g };
}

/** 分数を作る（整数なら分母1） */
export const fraction = (numerator, denominator = 1n) => reduceFraction(numerator, denominator);
export const fromInteger = (n) => ({ numerator: toBigInt(n), denominator: 1n });

export const ZERO = Object.freeze({ numerator: 0n, denominator: 1n });
export const ONE = Object.freeze({ numerator: 1n, denominator: 1n });

export function addFraction(a, b) {
  return reduceFraction(a.numerator * b.denominator + b.numerator * a.denominator, a.denominator * b.denominator);
}
export function subtractFraction(a, b) {
  return reduceFraction(a.numerator * b.denominator - b.numerator * a.denominator, a.denominator * b.denominator);
}
export function multiplyFraction(a, b) {
  return reduceFraction(a.numerator * b.numerator, a.denominator * b.denominator);
}
export function divideFraction(a, b) {
  if (b.numerator === 0n) throw new DivisionByZeroError();
  return reduceFraction(a.numerator * b.denominator, a.denominator * b.numerator);
}

export const isIntegerFraction = (f) => f.denominator === 1n;
export const fractionEquals = (a, b) => a.numerator === b.numerator && a.denominator === b.denominator;
/** 確率として成り立つ範囲（0以上1以下）か */
export const isProbabilityValue = (f) => f.numerator >= 0n && f.numerator <= f.denominator;

/** 3桁ごとにカンマを入れる（BigInt でも Number でも） */
export function formatInteger(value) {
  const s = toBigInt(value).toString();
  const neg = s.startsWith('-');
  const digits = neg ? s.slice(1) : s;
  return (neg ? '−' : '') + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 「15/28」「56」「−3/4」（表示・テスト用の文字列） */
export function fractionToString(f, { comma = false } = {}) {
  const fmt = (x) => (comma ? formatInteger(x) : x.toString());
  return f.denominator === 1n ? fmt(f.numerator) : `${fmt(f.numerator)}/${fmt(f.denominator)}`;
}

/** JSON に入れられる形（BigInt を 10 進数の文字列に） */
export function fractionToJSON(f) {
  return { numerator: f.numerator.toString(), denominator: f.denominator.toString() };
}

/** fractionToJSON の逆 */
export function fractionFromJSON(o) {
  return reduceFraction(toBigInt(o.numerator), toBigInt(o.denominator ?? '1'));
}

/** 文字列「15/28」「56」を分数にする（開発者確認・テスト用） */
export function parseFraction(text) {
  const m = String(text).trim().match(/^(-?\d+)(?:\/(\d+))?$/);
  if (!m) throw new TypeError(`分数ではありません: ${text}`);
  return reduceFraction(BigInt(m[1]), m[2] ? BigInt(m[2]) : 1n);
}

/** JSON.stringify で BigInt を文字列にする replacer */
export const bigintReplacer = (_key, value) => (typeof value === 'bigint' ? value.toString() : value);
