/**
 * 第7-B段階：ルーレット実験（指示書 37-4 の期待値）。区画IDを等確率で抽選し、同じ色・数字の区画を重複排除しない。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ROULETTE_PRESETS, nextSectorValue, resizeSectors, rouletteExperiment as rl,
} from '../js/lab/experiments/roulette-experiment.js';
import { nextWheelState, restAngle, sectorAtNeedle } from '../js/lab/visuals/roulette-visual.js';
import { createLabSession } from '../js/lab/lab-session.js';
import { distributionStats, targetStats } from '../js/lab/lab-stats.js';
import { createRng } from '../js/utils/random.js';

const cfg = (c) => rl.normalizeConfig({ ...rl.defaultConfig, ...c });
const session = (c, seed = 1) => createLabSession(rl, { config: cfg(c), rng: createRng(seed), seed });
const p = (s, id) => {
  const f = targetStats(s, id).theory.probability;
  return f.denominator === 1 ? String(f.numerator) : `${f.numerator}/${f.denominator}`;
};

test('1台・赤3青2黄1：赤1/2・青1/3・黄1/6（色の種類ではなく区画数）', () => {
  const s = session({ wheels: 1, kind: 'color', a: ['red', 'red', 'red', 'blue', 'blue', 'yellow'] });
  assert.equal(s.outcomes.length, 6);
  assert.deepEqual(['color-eq:red', 'color-eq:blue', 'color-eq:yellow'].map((id) => p(s, id)), ['1/2', '1/3', '1/6']);
});

test('2台・色 A赤2青2／B赤1青3（37-4）', () => {
  const s = session({
    wheels: 2, kind: 'color', a: ['red', 'red', 'blue', 'blue'], b: ['red', 'blue', 'blue', 'blue'],
  });
  assert.equal(s.outcomes.length, 16);
  assert.deepEqual(['both:red', 'both:blue', 'same', 'different', 'some:red'].map((id) => p(s, id)), ['1/8', '3/8', '1/2', '1/2', '5/8']);
});

test('2台・数字 A1,1,2,3／B1,2,2：12通り、和2・3・4・5 が 2・5・3・2 通り', () => {
  const s = session({
    wheels: 2, kind: 'number', a: [1, 1, 2, 3], b: [1, 2, 2],
  });
  assert.equal(s.outcomes.length, 12);
  const sums = distributionStats(s, 'sum').categories;
  assert.deepEqual(sums.map((c) => [c.label, c.theory.count]), [['2', 2], ['3', 5], ['4', 3], ['5', 2]]);
  assert.deepEqual(['sum-eq:2', 'sum-eq:3', 'sum-eq:4', 'sum-eq:5'].map((id) => p(s, id)), ['1/6', '5/12', '1/4', '1/6']);
});

test('重複する数字：A「1」2区画 × B「2」3区画 ＝ 数字の組(1,2)は6通り', () => {
  const s = session({
    wheels: 2, kind: 'number', a: [1, 1, 3], b: [2, 2, 2],
  });
  assert.equal(s.outcomes.filter((o) => ['a1', 'a2'].includes(o.values[0])).length, 6);
});

test('1台・数字：偶数・奇数・以上・以下・重複する数字が出やすくなる', () => {
  const s = session({ wheels: 1, kind: 'number', a: [1, 1, 2, 3, 3, 3] });
  assert.deepEqual(['num-eq:3', 'num-eq:1', 'even', 'odd', 'num-gte:2', 'num-lte:1'].map((id) => p(s, id)), ['1/2', '1/3', '1/6', '5/6', '2/3', '1/3']);
});

test('すべて同じ色：確率1。抽選は区画IDを等確率（各区画の相対度数がほぼ等しい）', () => {
  const same = session({ wheels: 1, kind: 'color', a: ['red', 'red', 'red', 'red'] });
  assert.equal(p(same, 'color-eq:red'), '1');
  const s = session({ wheels: 1, kind: 'color', a: ['red', 'red', 'red', 'blue', 'blue', 'yellow'] }, 4);
  s.run(60000);
  for (const c of distributionStats(s, 'sector').categories) assert.ok(Math.abs(c.relative - 1 / 6) < 0.01, c.label);
});

test('演出：選ばれた区画の中央が針の位置に来る（停止位置と抽選結果が一致）', () => {
  for (let n = 2; n <= 6; n += 1) {
    for (let i = 0; i < n; i += 1) assert.equal(sectorAtNeedle(restAngle(i, n), n), i, `${n}区画の${i}`);
  }
  const s = session({ wheels: 2, kind: 'number', a: [1, 2, 3, 4, 5], b: [1, 2] }, 11);
  let state = null;
  for (let k = 0; k < 200; k += 1) {
    s.run(1);
    state = nextWheelState(state, s, k % 3 !== 0);
    s.lastOutcome.values.forEach((id, w) => {
      const n = w === 0 ? 5 : 2;
      assert.equal(sectorAtNeedle(state.wheels[w].to, n), Number(id.slice(1)) - 1);
      const offset = ((((-state.wheels[w].to) % 360) + 360) % 360) % (360 / n);
      assert.ok(offset > (360 / n) * 0.2 && offset < (360 / n) * 0.8, '境目付近に止まらない');
    });
  }
});

test('区画の編集・プリセット・検証（2〜6区画、色と数字を混ぜない）', () => {
  assert.equal(nextSectorValue('color', 'green'), 'red');
  assert.equal(nextSectorValue('number', 6), 1);
  assert.deepEqual(resizeSectors(['red', 'blue'], 3), ['red', 'blue', 'blue']);
  assert.deepEqual(resizeSectors([1, 2, 3], 2), [1, 2]);
  assert.equal(ROULETTE_PRESETS.length, 6);
  assert.ok(rl.validateConfig(cfg({ a: ['red'] })).length);
  assert.ok(rl.validateConfig(cfg({ kind: 'color', a: [1, 2] })).length);
  const adj = rl.adjustConfig(cfg({}), { kind: 'number', a: [1, 2, 3, 4, 5, 6] });
  assert.deepEqual(adj.patch.a, [1, 2, 3, 4, 5, 6]);
  assert.ok(adj.notice);
});

test('理論の図：1台は区画図、2台は表（区画ごとに1行・1列。6×6まで）', () => {
  assert.equal(rl.theoryFigure(cfg({ wheels: 1 })).kind, 'wheel');
  const f = rl.theoryFigure(cfg({
    wheels: 2, kind: 'number', a: [1, 2, 3, 4, 5, 6], b: [1, 1, 2, 2, 3, 3],
  }), 'sum');
  assert.equal(f.kind, 'table');
  assert.equal(f.columns.length, 6);
  assert.equal(new Set(f.columns).size, 6, '同じ数字の区画を1列にまとめない');
  assert.equal(f.cellOperation, 'sum');
});
