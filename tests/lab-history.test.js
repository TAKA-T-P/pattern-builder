import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HistorySampler } from '../js/lab/history-sampler.js';
import { LAB_LIMITS } from '../js/lab/lab-config.js';
import { createLabSession } from '../js/lab/lab-session.js';
import { diceExperiment as dice } from '../js/lab/experiments/dice-experiment.js';
import { createRng } from '../js/utils/random.js';

function feed(sampler, n, k = 2) {
  const counts = new Array(k).fill(0);
  for (let t = 1; t <= n; t += 1) {
    counts[t % k] += 1;
    sampler.record(t, counts);
  }
  return counts;
}

test('最初の fineUntil 回は1回ごとに記録する', () => {
  const s = new HistorySampler({ maxSnapshots: 200, fineUntil: 100 });
  feed(s, 100);
  assert.equal(s.size, 100);
  assert.deepEqual(s.snapshots.map((x) => x.trials), Array.from({ length: 100 }, (_, i) => i + 1));
});

test('点の数は上限を超えず、実験回数の順に並び、各時点の度数の合計はその時点の回数', () => {
  const s = new HistorySampler({ maxSnapshots: 150, fineUntil: 50 });
  feed(s, 200000, 3);
  assert.ok(s.size <= 150);
  let prev = 0;
  for (const snap of s.snapshots) {
    assert.ok(snap.trials > prev);
    prev = snap.trials;
    assert.equal(snap.counts.reduce((a, b) => a + b, 0), snap.trials);
  }
  // 最初の50回は残る
  assert.deepEqual(s.snapshots.slice(0, 50).map((x) => x.trials), Array.from({ length: 50 }, (_, i) => i + 1));
});

test('記録した度数は写しで、あとから変わらない', () => {
  const s = new HistorySampler();
  const counts = [1, 0];
  s.record(1, counts);
  counts[0] = 99;
  assert.deepEqual(s.snapshots[0].counts, [1, 0]);
});

test('描画用の点：いまの累計を最後に加える（重複しない）', () => {
  const s = new HistorySampler({ maxSnapshots: 120, fineUntil: 100 });
  const counts = feed(s, 1001);
  const pts = s.points(1001, counts);
  assert.equal(pts.at(-1).trials, 1001);
  assert.equal(new Set(pts.map((p) => p.trials)).size, pts.length);
  assert.deepEqual(new HistorySampler().points(0, [0, 0]), []);
});

test('100万回の実験でも点は上限以内（既定の設定）', () => {
  const session = createLabSession(dice, { config: { diceCount: 2 }, rng: createRng(8) });
  session.run(1_000_000);
  assert.ok(session.sampler.size <= LAB_LIMITS.maxSnapshots);
  assert.ok(session.sampler.size > LAB_LIMITS.fineUntil);
  const last = session.sampler.snapshots.at(-1);
  assert.equal(last.counts.reduce((a, b) => a + b, 0), last.trials);
});

test('リセットで履歴が空になる', () => {
  const s = new HistorySampler();
  feed(s, 500);
  s.reset();
  assert.equal(s.size, 0);
  assert.equal(s.interval, 1);
});
