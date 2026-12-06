/**
 * 発展学習（Ver. 0.9.0）：BigInt の厳密計算（階乗・順列・組合せ・累乗・分数・約分）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FORMULA_LIMITS, InvalidFormulaError, combination, expansionFactors, factorial, integerPower, permutation,
} from '../js/advanced/math/combinatorics.js';
import {
  DivisionByZeroError, addFraction, divideFraction, formatInteger, fraction, fractionFromJSON, fractionToJSON, fractionToString,
  gcd, isProbabilityValue, multiplyFraction, parseFraction, reduceFraction, subtractFraction,
} from '../js/advanced/math/exact-fraction.js';
import { cancelFactors } from '../js/advanced/math/cancellation.js';

/** 独立した素朴な計算（Number で十分な範囲） */
const naiveFact = (n) => { let x = 1; for (let i = 2; i <= n; i += 1) x *= i; return x; };

test('階乗：0! = 1! = 1、5! = 120、20! は BigInt で正確', () => {
  assert.equal(factorial(0), 1n);
  assert.equal(factorial(1), 1n);
  assert.equal(factorial(5), 120n);
  assert.equal(factorial(10), 3628800n);
  assert.equal(factorial(20), 2432902008176640000n);
  for (let n = 0; n <= 12; n += 1) assert.equal(factorial(n), BigInt(naiveFact(n)));
});

test('順列 nPr：nP0 = 1、nPn = n!、8P3 = 336', () => {
  assert.equal(permutation(8, 3), 336n);
  assert.equal(permutation(5, 0), 1n);
  assert.equal(permutation(6, 6), factorial(6));
  for (let n = 0; n <= 10; n += 1) {
    for (let r = 0; r <= n; r += 1) assert.equal(permutation(n, r), BigInt(naiveFact(n) / naiveFact(n - r)), `${n}P${r}`);
  }
});

test('組合せ nCr：nC0 = nCn = 1、8C3 = 56、対称性 nCr = nC(n−r)', () => {
  assert.equal(combination(8, 3), 56n);
  assert.equal(combination(10, 4), 210n);
  assert.equal(combination(20, 10), 184756n);
  for (let n = 0; n <= 12; n += 1) {
    for (let r = 0; r <= n; r += 1) {
      assert.equal(combination(n, r), BigInt(naiveFact(n) / (naiveFact(r) * naiveFact(n - r))), `${n}C${r}`);
      assert.equal(combination(n, r), combination(n, n - r));
    }
  }
});

test('累乗と入力の上限・誤りの分類', () => {
  assert.equal(integerPower(2, 10), 1024n);
  assert.equal(integerPower(3, 0), 1n);
  assert.equal(FORMULA_LIMITS.maxN, 20);
  const code = (fn) => { try { fn(); return null; } catch (e) { assert.ok(e instanceof InvalidFormulaError); return e.code; } };
  assert.equal(code(() => factorial(-1)), 'negative');
  assert.equal(code(() => permutation(3, 5)), 'r-greater-than-n');
  assert.equal(code(() => combination(21, 2)), 'n-too-large');
  assert.equal(code(() => factorial(2.5)), 'not-integer');
});

test('展開式の因数：n! は n 個、nPr は r 個、nCr は分子 r 個・分母 r 個', () => {
  assert.deepEqual(expansionFactors('factorial', 5), { numerator: [5, 4, 3, 2, 1], denominator: [] });
  assert.deepEqual(expansionFactors('permutation', 8, 3), { numerator: [8, 7, 6], denominator: [] });
  assert.deepEqual(expansionFactors('combination', 8, 3), { numerator: [8, 7, 6], denominator: [3, 2, 1] });
  assert.deepEqual(expansionFactors('permutation', 5, 0), { numerator: [], denominator: [] });
  assert.deepEqual(expansionFactors('factorial', 0), { numerator: [], denominator: [] });
});

test('分数：約分・符号・四則・0でわる', () => {
  assert.deepEqual(reduceFraction(6, 8), { numerator: 3n, denominator: 4n });
  assert.deepEqual(reduceFraction(3, -6), { numerator: -1n, denominator: 2n });
  assert.deepEqual(reduceFraction(0, 5), { numerator: 0n, denominator: 1n });
  assert.equal(gcd(84, 36), 12n);
  assert.equal(gcd(0, 0), 0n);
  const a = fraction(1, 2);
  const b = fraction(1, 3);
  assert.equal(fractionToString(addFraction(a, b)), '5/6');
  assert.equal(fractionToString(subtractFraction(a, b)), '1/6');
  assert.equal(fractionToString(multiplyFraction(a, b)), '1/6');
  assert.equal(fractionToString(divideFraction(a, b)), '3/2');
  assert.throws(() => divideFraction(a, fraction(0)), DivisionByZeroError);
  assert.throws(() => reduceFraction(1, 0), DivisionByZeroError);
  assert.equal(isProbabilityValue(fraction(20, 21)), true);
  assert.equal(isProbabilityValue(fraction(22, 21)), false);
});

test('分数：JSON は10進数の文字列（BigInt をそのまま入れない）・表示の区切り', () => {
  const f = fraction(15, 28);
  const j = fractionToJSON(f);
  assert.deepEqual(j, { numerator: '15', denominator: '28' });
  assert.doesNotThrow(() => JSON.stringify(j));
  assert.deepEqual(fractionFromJSON(j), f);
  assert.deepEqual(parseFraction('15/28'), f);
  assert.deepEqual(parseFraction('480'), fraction(480));
  assert.equal(formatInteger(1234567n), '1,234,567');
});

test('約分の過程：10C4 は 8/4・9/3・10/2 を約分して 210', () => {
  const c = cancelFactors([10, 9, 8, 7], [4, 3, 2, 1]);
  assert.deepEqual(c.value, fraction(210));
  assert.equal(c.steps.length, 3);
  assert.deepEqual(c.denominator, [1n, 1n, 1n, 1n]);
  // 約分の前後で値が変わらない（多数の組で確かめる）
  for (let n = 1; n <= 15; n += 1) {
    for (let r = 1; r <= n; r += 1) {
      const e = expansionFactors('combination', n, r);
      assert.deepEqual(cancelFactors(e.numerator, e.denominator).value, fraction(combination(n, r)), `${n}C${r}`);
    }
  }
  // 約分しきれない分数
  const odd = cancelFactors([3, 5], [2, 7]);
  assert.deepEqual(odd.value, fraction(15, 14));
  assert.equal(odd.steps.length, 0);
});
