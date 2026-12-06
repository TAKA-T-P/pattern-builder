import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coinExperiment as coin } from '../js/lab/experiments/coin-experiment.js';
import { diceExperiment as dice } from '../js/lab/experiments/dice-experiment.js';
import { createLabSession } from '../js/lab/lab-session.js';
import { getExperiment, listExperiments } from '../js/lab/lab-registry.js';
import { LAB_EXPERIMENTS, LAB_LIMITS, isLabAvailable } from '../js/lab/lab-config.js';
import { createRng } from '../js/utils/random.js';

const sum = (a) => a.reduce((x, y) => x + y, 0);
const session = (exp, config, seed = 1, o = {}) => createLabSession(exp, { config, rng: createRng(seed), seed, ...o });

test('登録：全6種類の実験が実装済み（COMING SOON はない）', () => {
  const ids = ['lab-coin', 'lab-dice', 'lab-ball', 'lab-lottery', 'lab-janken', 'lab-roulette'];
  assert.deepEqual(listExperiments().map((e) => e.id), ids);
  assert.deepEqual(LAB_EXPERIMENTS.map((e) => e.id), ids);
  for (const id of ids) assert.ok(getExperiment(id), id);
  assert.equal(getExperiment('lab-unknown'), null);
  assert.ok(LAB_EXPERIMENTS.every((e) => !('implemented' in e)));
});

test('確率実験室は小学6年生以上・中学2年生以上の両方で選べる', () => {
  assert.ok(isLabAvailable('junior2'));
  assert.ok(isLabAvailable('elementary6'));
  for (const g of ['junior1', undefined, null]) assert.ok(!isLabAvailable(g), String(g));
});

test('1回・10回・100回・1000回を続けると、累計は1・11・111・1111回', () => {
  const s = session(dice, { diceCount: 2 });
  const totals = [1, 10, 100, 1000].map((n) => { s.run(n); return s.totalTrials; });
  assert.deepEqual(totals, [1, 11, 111, 1111]);
  assert.equal(sum(s.counts), 1111);
});

test('リセットで度数・履歴・予想が消え、実験条件はそのまま', () => {
  const s = session(coin, { coinCount: 3 });
  s.setRatioPrediction('heads-eq:1', 40);
  s.run(500);
  s.reset();
  assert.equal(s.totalTrials, 0);
  assert.equal(sum(s.counts), 0);
  assert.equal(s.sampler.size, 0);
  assert.equal(s.lastOutcome, null);
  assert.equal(s.ratioPrediction('heads-eq:1'), null);
  assert.deepEqual(s.config, { coinCount: 3 });
});

test('実験条件を変えると標本空間が変わり、結果はリセットされる', () => {
  const s = session(coin, { coinCount: 1 });
  s.run(20);
  s.applyConfig({ coinCount: 3 });
  assert.equal(s.outcomes.length, 8);
  assert.equal(s.totalTrials, 0);
  assert.equal(s.observation.distributionId, 'heads');
  assert.throws(() => s.applyConfig({ coinCount: 5 }));
});

test('同じシードなら同じ結果、違うシードなら（ほぼ確実に）違う結果', () => {
  const a = session(dice, { diceCount: 2 }, 42);
  const b = session(dice, { diceCount: 2 }, 42);
  const c = session(dice, { diceCount: 2 }, 43);
  a.run(5000); b.run(5000); c.run(5000);
  assert.deepEqual(a.counts, b.counts);
  assert.equal(a.lastOutcome.key, b.lastOutcome.key);
  assert.notDeepEqual(a.counts, c.counts);
});

test('上限：100万回を超えない。上限に達したら追加されない', () => {
  const s = session(coin, { coinCount: 1 }, 1, { maxTrials: 1500 });
  assert.equal(s.run(1000).added, 1000);
  assert.equal(s.run(1000).added, 500);
  assert.equal(s.run(1).added, 0);
  assert.equal(s.totalTrials, 1500);
  assert.equal(LAB_LIMITS.maxTrials, 1_000_000);
});

test('処理中・破棄後は実験しない（二重実行の防止）', () => {
  const s = session(coin, { coinCount: 1 });
  s.setStatus('animating');
  assert.equal(s.run(10).added, 0);
  s.setStatus('idle');
  assert.equal(s.run(10).added, 10);
  s.dispose();
  assert.equal(s.run(10).added, 0);
  assert.equal(s.totalTrials, 10);
});

test('分割実行：合計回数が正しく、中止できる', async () => {
  const s = session(dice, { diceCount: 1 });
  const progress = [];
  const done = await s.runChunked(25000, { chunk: 10000, onProgress: (d) => progress.push(d) });
  assert.equal(done, 25000);
  assert.deepEqual(progress, [10000, 20000, 25000]);
  let calls = 0;
  const stopped = await s.runChunked(50000, { chunk: 10000, shouldStop: () => (calls += 1) > 2 });
  assert.equal(stopped, 20000);
  assert.equal(s.totalTrials, 45000);
});

test('リセットすると、進行中の分割実行は止まる', async () => {
  const s = session(dice, { diceCount: 1 });
  const p = s.runChunked(100000, { chunk: 10000 });
  s.reset();
  await p;
  assert.ok(s.totalTrials <= 10000);
});

test('存在しない基本結果は加えられない。テスト用の結果には印が付く', () => {
  const s = session(coin, { coinCount: 2 });
  assert.throws(() => s.addOutcome(['X', 'H']));
  assert.equal(s.synthetic, false);
  s.injectOutcomes([['H', 'H']]);
  assert.equal(s.synthetic, true);
  s.reset();
  assert.equal(s.synthetic, false);
});

test('独立性：表が3回続いた直後の表の割合も、だいたい1/2（シード固定・統計的な確認）', () => {
  const rng = createRng(2024);
  let run = 0;
  let after = 0;
  let afterHeads = 0;
  for (let i = 0; i < 400000; i += 1) {
    const h = coin.runTrial({ coinCount: 1 }, rng)[0] === 'H';
    if (run >= 3) { after += 1; if (h) afterHeads += 1; }
    run = h ? run + 1 : 0;
  }
  assert.ok(after > 10000);
  assert.ok(Math.abs(afterHeads / after - 0.5) < 0.02, String(afterHeads / after));
});

test('大量実験の相対度数は理論値の近くになる（シード固定。厳密な一致は求めない）', () => {
  const s = session(dice, { diceCount: 2 }, 99);
  s.run(360000);
  s.counts.forEach((c) => assert.ok(Math.abs(c / s.totalTrials - 1 / 36) < 0.003));
  const c = session(coin, { coinCount: 3 }, 5);
  c.run(200000);
  c.counts.forEach((n) => assert.ok(Math.abs(n / c.totalTrials - 1 / 8) < 0.005));
});

test('予想は最初の実験の前だけ変えられ、観察対象ごとに別', () => {
  const s = session(dice, { diceCount: 2 });
  assert.ok(s.setRatioPrediction('sum-eq:7', 150));
  assert.equal(s.ratioPrediction('sum-eq:7'), 100);
  assert.ok(s.setModePrediction('sum', '7'));
  assert.equal(s.ratioPrediction('sum-eq:8'), null);
  s.run(1);
  assert.ok(!s.canPredict);
  assert.ok(!s.setRatioPrediction('sum-eq:7', 20));
  assert.ok(!s.setModePrediction('sum', '8'));
  assert.equal(s.ratioPrediction('sum-eq:7'), 100);
  assert.equal(s.modePrediction('sum'), '7');
});

test('観察対象の切り替えは度数を変えない。存在しない対象は拒否する', () => {
  const s = session(dice, { diceCount: 2 });
  s.run(300);
  const before = s.counts.slice();
  assert.ok(s.setObservation({ distributionId: 'product', targetId: 'product-eq:6' }));
  assert.ok(!s.setObservation({ targetId: 'sum-eq:13' }));
  assert.ok(!s.setObservation({ distributionId: 'nothing' }));
  assert.deepEqual(s.counts, before);
  assert.equal(s.observation.targetId, 'product-eq:6');
});

test('100万回の実験ができる（1回の上限）', () => {
  const s = session(coin, { coinCount: 1 }, 3);
  s.run(LAB_LIMITS.maxTrials);
  assert.equal(s.totalTrials, 1_000_000);
  assert.equal(sum(s.counts), 1_000_000);
  assert.ok(s.sampler.size <= LAB_LIMITS.maxSnapshots);
  assert.equal(s.remaining, 0);
});
