/**
 * 分数の計算（指示書 28-1）
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  complementOf, gcd, isEquivalentFraction, isProbabilityRange, isReducedFraction, isValidFraction, reduceFraction, subtractFractions,
} from '../js/utils/fraction.js';

const f = (numerator, denominator) => ({ numerator, denominator });

test('約分：6/36→1/6、12/36→1/3、27/36→3/4、0/36→0/1、36/36→1/1', () => {
  assert.deepEqual(reduceFraction(6, 36), f(1, 6));
  assert.deepEqual(reduceFraction(12, 36), f(1, 3));
  assert.deepEqual(reduceFraction(27, 36), f(3, 4));
  assert.deepEqual(reduceFraction(0, 36), f(0, 1));
  assert.deepEqual(reduceFraction(36, 36), f(1, 1));
  assert.equal(gcd(12, 18), 6);
  assert.equal(gcd(7, 0), 7);
});

test('同値の判定（整数のかけ算で比べる）', () => {
  assert.equal(isEquivalentFraction(f(6, 36), f(1, 6)), true);
  assert.equal(isEquivalentFraction(f(2, 12), f(1, 6)), true);
  assert.equal(isEquivalentFraction(f(1, 6), f(1, 36)), false);
  assert.equal(isEquivalentFraction(f(1, 0), f(1, 6)), false, '分母0は比べない');
});

test('分母0は無効・負の分子や分子が分母より大きいものは確率として無効', () => {
  assert.equal(isValidFraction(1, 0), false);
  assert.equal(isValidFraction(1, 6), true);
  assert.equal(isProbabilityRange(-1, 6), false);
  assert.equal(isProbabilityRange(7, 6), false);
  assert.equal(isProbabilityRange(0, 6), true);
  assert.equal(isProbabilityRange(6, 6), true);
  assert.throws(() => reduceFraction(1, 0));
});

test('既約分数の判定（0 は 0/1、1 は 1/1 だけが既約）', () => {
  assert.equal(isReducedFraction(1, 6), true);
  assert.equal(isReducedFraction(6, 36), false);
  assert.equal(isReducedFraction(0, 1), true);
  assert.equal(isReducedFraction(0, 36), false);
  assert.equal(isReducedFraction(1, 1), true);
  assert.equal(isReducedFraction(36, 36), false);
});

test('ひき算：1−1/8＝7/8、1−25/36＝11/36、1−1＝0、1−0＝1', () => {
  assert.deepEqual(complementOf(f(1, 8)), f(7, 8));
  assert.deepEqual(complementOf(f(25, 36)), f(11, 36));
  assert.deepEqual(complementOf(f(1, 1)), f(0, 1));
  assert.deepEqual(complementOf(f(0, 1)), f(1, 1));
  assert.deepEqual(subtractFractions(f(1, 2), f(1, 3)), f(1, 6));
});
