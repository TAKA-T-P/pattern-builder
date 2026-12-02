/**
 * 分数の計算（確率の判定・解説で共通利用）。
 * 判定には浮動小数点数を使わず、整数のかけ算で比べる。
 * 分数は { numerator, denominator }（どちらも整数）で表す。
 */

/** 最大公約数（0以上の整数） */
export function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) [x, y] = [y, x % y];
  return x;
}

/** 分数として成立しているか（整数で、分母が0でない） */
export function isValidFraction(numerator, denominator) {
  return Number.isInteger(numerator) && Number.isInteger(denominator) && denominator !== 0;
}

/** 確率として成立しているか（0以上1以下） */
export function isProbabilityRange(numerator, denominator) {
  return isValidFraction(numerator, denominator) && denominator > 0 && numerator >= 0 && numerator <= denominator;
}

/** 約分した分数（分母は正にそろえる。0 は 0/1） */
export function reduceFraction(numerator, denominator) {
  if (!isValidFraction(numerator, denominator)) throw new Error(`分数として成立しません: ${numerator}/${denominator}`);
  const sign = denominator < 0 ? -1 : 1;
  if (numerator === 0) return { numerator: 0, denominator: 1 };
  const g = gcd(numerator, denominator);
  return { numerator: (sign * numerator) / g, denominator: (sign * denominator) / g };
}

/** これ以上約分できないか（0 は 0/1、1 は 1/1 だけが既約） */
export function isReducedFraction(numerator, denominator) {
  if (!isValidFraction(numerator, denominator)) return false;
  if (numerator === 0) return Math.abs(denominator) === 1;
  return gcd(numerator, denominator) === 1;
}

/** 同じ大きさか（a.n × b.d ＝ b.n × a.d で比べる） */
export function isEquivalentFraction(a, b) {
  if (!isValidFraction(a.numerator, a.denominator) || !isValidFraction(b.numerator, b.denominator)) return false;
  return a.numerator * b.denominator === b.numerator * a.denominator;
}

/** a − b（約分した結果） */
export function subtractFractions(a, b) {
  return reduceFraction(a.numerator * b.denominator - b.numerator * a.denominator, a.denominator * b.denominator);
}

/** 1 − a（約分した結果） */
export function complementOf(a) {
  return subtractFractions({ numerator: 1, denominator: 1 }, a);
}

/** 表示用の文字列（分母が1なら整数） */
export function fractionText(f) {
  return f.denominator === 1 ? String(f.numerator) : `${f.numerator}/${f.denominator}`;
}
