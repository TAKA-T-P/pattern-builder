import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diceExperiment as dice } from '../js/lab/experiments/dice-experiment.js';
import { resolveTarget, theoryForDistribution, theoryForTarget, targetIdOf } from '../js/lab/lab-theory.js';

const two = { diceCount: 2 };
const one = { diceCount: 1 };
const out = (c) => dice.enumerateOutcomes(c);
const countsOf = (c, distId) => {
  const d = dice.distributions(c).find((x) => x.id === distId);
  return Object.fromEntries(theoryForDistribution(out(c), d).map((cat) => [cat.label, cat.theory.count]));
};
const tt = (c, id) => theoryForTarget(out(c), resolveTarget(dice, c, id)).probability;
const frac = (p) => `${p.numerator}/${p.denominator}`;

test('サイコロの基本結果：1個6通り・2個36通り（区別する）', () => {
  assert.equal(out(one).length, 6);
  assert.equal(out(two).length, 36);
  assert.equal(new Set(out(two).map((o) => o.key)).size, 36);
  assert.ok(out(two).some((o) => o.key === '1,2') && out(two).some((o) => o.key === '2,1'));
});

test('1個：各目1/6、偶数・奇数は1/2', () => {
  assert.deepEqual(Object.values(countsOf(one, 'face')), [1, 1, 1, 1, 1, 1]);
  assert.deepEqual(countsOf(one, 'parity'), { 偶数: 3, 奇数: 3 });
});

test('2個の和：2〜12の場合の数は 1,2,3,4,5,6,5,4,3,2,1', () => {
  assert.deepEqual(Object.values(countsOf(two, 'sum')), [1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1]);
  assert.equal(frac(tt(two, 'sum-eq:7')), '1/6');
  assert.equal(frac(tt(two, 'sum-eq:2')), '1/36');
});

test('2個の差：0〜5の場合の数は 6,10,8,6,4,2', () => {
  assert.deepEqual(Object.values(countsOf(two, 'diff')), [6, 10, 8, 6, 4, 2]);
});

test('2個の積：18種類、合計36通り、6と12は4通り', () => {
  const p = countsOf(two, 'product');
  assert.equal(Object.keys(p).length, 18);
  assert.equal(Object.values(p).reduce((a, b) => a + b, 0), 36);
  assert.equal(frac(tt(two, 'product-eq:6')), '1/9');
  assert.equal(frac(tt(two, 'product-eq:12')), '1/9');
  assert.equal(frac(tt(two, 'product-eq:1')), '1/36');
});

test('同じ目1/6・異なる目5/6、偶奇の組み合わせ 1/4・1/2・1/4', () => {
  assert.equal(frac(tt(two, 'same')), '1/6');
  assert.equal(frac(tt(two, 'different')), '5/6');
  assert.deepEqual(Object.values(countsOf(two, 'parity')), [9, 18, 9]);
  assert.equal(frac(tt(two, 'both-even')), '1/4');
});

test('しきい値つきの観察対象（和が10以上 1/6、和が4以下 1/6、差が3以上 1/3、和が素数 5/12、積が偶数 3/4）', () => {
  assert.equal(frac(tt(two, 'sum-gte:10')), '1/6');
  assert.equal(frac(tt(two, 'sum-lte:4')), '1/6');
  assert.equal(frac(tt(two, 'diff-gte:3')), '1/3');
  assert.equal(frac(tt(two, 'sum-prime')), '5/12');
  assert.equal(frac(tt(two, 'product-even')), '3/4');
  assert.equal(frac(tt(two, 'product-multiple:6')), '5/12');
  assert.equal(frac(tt(one, 'face-gte:5')), '1/3');
  assert.equal(frac(tt(one, 'prime')), '1/2');
});

test('少なくとも1個が6：11/36（反対の場合 2個とも6以外 25/36）。少なくとも1個が偶数：3/4', () => {
  const t6 = theoryForTarget(out(two), resolveTarget(dice, two, 'some-six'));
  assert.equal(frac(t6.probability), '11/36');
  assert.equal(t6.complement.probability.count, 25);
  const te = theoryForTarget(out(two), resolveTarget(dice, two, 'some-even'));
  assert.equal(frac(te.probability), '3/4');
  assert.equal(te.complement.probability.count, 9);
});

test('すべての分類と観察対象：理論値の合計・範囲が正しい', () => {
  for (const c of [one, two]) {
    for (const d of dice.distributions(c)) {
      const cats = theoryForDistribution(out(c), d);
      assert.equal(cats.reduce((s, x) => s + x.theory.count, 0), out(c).length, d.id);
      assert.ok(d.defaultTarget && resolveTarget(dice, c, d.defaultTarget), `defaultTarget ${d.id}`);
    }
    for (const def of dice.targets(c)) {
      const ids = def.param ? def.param.values.map((v) => targetIdOf(def, v.value)) : [def.id];
      for (const id of ids) {
        const p = tt(c, id);
        assert.ok(p.value >= 0 && p.value <= 1, id);
      }
    }
    const obs = dice.defaultObservation(c);
    assert.ok(resolveTarget(dice, c, obs.targetId));
  }
});

test('理論の図：1個は樹形図、2個は6×6の表', () => {
  assert.equal(dice.theoryFigure(one).kind, 'tree');
  assert.equal(dice.theoryFigure(two).kind, 'table');
});
