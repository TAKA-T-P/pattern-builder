/**
 * 発展学習：自動約分（分子・分母の因数どうしを約分する過程を記録する）。
 * 1. 分母の因数（大きい順）ごとに、それで割り切れる分子の因数を探して、まるごと約分する（10C4 なら 8と4、9と3、10と2）
 * 2. 残った因数の組で最大公約数が2以上のものを、なくなるまで約分する
 * 3. 残った因数をかけ合わせ、最後に分数全体を既約にする（因数の約分で既約になっていなくても正しい値にする）
 * 約分の前後で値は変わらない（テストで確認）。0 の因数は約分しない。分母に 0 があるときは計算しない。
 */
import { DivisionByZeroError, gcd, reduceFraction, toBigInt } from './exact-fraction.js';

/**
 * @param {Array<number|bigint>} numeratorFactors
 * @param {Array<number|bigint>} denominatorFactors
 * @returns {{ steps: Array<{numIndex, denIndex, divisor: bigint, numBefore: bigint, numAfter: bigint, denBefore: bigint, denAfter: bigint}>,
 *   numerator: bigint[], denominator: bigint[], numeratorProduct: bigint, denominatorProduct: bigint, value: {numerator: bigint, denominator: bigint} }}
 */
export function cancelFactors(numeratorFactors, denominatorFactors) {
  const num = numeratorFactors.map(toBigInt);
  const den = denominatorFactors.map(toBigInt);
  if (den.some((d) => d === 0n)) throw new DivisionByZeroError();
  const steps = [];
  const apply = (i, j, g) => {
    const step = {
      numIndex: i, denIndex: j, divisor: g, numBefore: num[i], denBefore: den[j], numAfter: num[i] / g, denAfter: den[j] / g,
    };
    num[i] = step.numAfter;
    den[j] = step.denAfter;
    steps.push(step);
  };
  const positive = (x) => x > 0n;
  // 1. 分母の因数で割り切れる分子の因数（分母の大きい因数から）
  const denOrder = den.map((d, j) => j).sort((a, b) => (den[b] > den[a] ? 1 : den[b] < den[a] ? -1 : a - b));
  for (const j of denOrder) {
    if (den[j] <= 1n) continue;
    const i = num.findIndex((x) => positive(x) && x % den[j] === 0n);
    if (i >= 0) apply(i, j, den[j]);
  }
  // 2. 残りの組の最大公約数
  let changed = true;
  while (changed) {
    changed = false;
    for (let j = 0; j < den.length; j += 1) {
      if (den[j] <= 1n) continue;
      for (let i = 0; i < num.length; i += 1) {
        if (!positive(num[i]) || den[j] <= 1n) continue;
        const g = gcd(num[i], den[j]);
        if (g > 1n) { apply(i, j, g); changed = true; }
      }
    }
  }
  const product = (list) => list.reduce((a, b) => a * b, 1n);
  const numeratorProduct = product(num);
  const denominatorProduct = product(den);
  return {
    steps,
    numerator: num,
    denominator: den,
    numeratorProduct,
    denominatorProduct,
    value: reduceFraction(numeratorProduct, denominatorProduct),
  };
}
