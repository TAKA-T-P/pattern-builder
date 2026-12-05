/**
 * 確率実験室：グラフの変化（一括実験の分け方・1回目からの変化の再生）のテスト（Ver. 0.8.1 追加）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getExperiment } from '../js/lab/lab-registry.js';
import { createLabSession } from '../js/lab/lab-session.js';
import { distributionStats, lineSeries, targetStats } from '../js/lab/lab-stats.js';
import {
  batchPlan, graphDuration, replayFrameMs, replayFrames, sessionAt,
} from '../js/lab/lab-replay.js';
import { createRng } from '../js/utils/random.js';
import { LAB_TIMING } from '../js/lab/lab-config.js';

const dice = (seed = 1) => createLabSession(getExperiment('lab-dice'), { config: { diceCount: 2 }, rng: createRng(seed), seed });
const sum = (a) => a.reduce((x, y) => x + y, 0);

test('一括実験の分け方：合計は必ず実験回数、どのコマも1回以上、コマ数は上限以下', () => {
  for (const n of [1, 2, 7, 10, 59, 60, 61, 100, 999, 1000, 12345]) {
    const plan = batchPlan(n, LAB_TIMING.graphFrames);
    assert.equal(sum(plan), n, `${n}回`);
    assert.ok(plan.every((x) => x >= 1));
    assert.ok(plan.length <= LAB_TIMING.graphFrames);
    assert.equal(plan.length, Math.min(n, LAB_TIMING.graphFrames));
    assert.ok(Math.max(...plan) - Math.min(...plan) <= 1, 'なるべく同じ回数ずつ');
  }
  assert.deepEqual(batchPlan(10, 60), Array(10).fill(1), '10回は1回ずつ');
  assert.deepEqual(batchPlan(0, 60), []);
  assert.equal(graphDuration(10), 1000);
  assert.equal(graphDuration(100), 2000);
  assert.equal(graphDuration(1000), 3000);
});

test('少しずつ実験しても、まとめて実験した場合と同じ乱数の列で同じ結果になる（調整はしない）', () => {
  const a = dice(42);
  a.run(1000);
  const b = dice(42);
  for (const chunk of batchPlan(1000, LAB_TIMING.graphFrames)) b.run(chunk);
  assert.deepEqual(b.counts, a.counts);
  assert.equal(b.totalTrials, 1000);
  assert.deepEqual(lineSeries(b, 'sum-eq:7'), lineSeries(a, 'sum-eq:7'));
});

test('1回目からの変化のコマ：1回目から始まり、いまの結果で終わる。実験回数は増えていく。上限以内', () => {
  for (const n of [2, 11, 100, 1111, 50000]) {
    const s = dice(3);
    s.run(n);
    const frames = replayFrames(s, LAB_TIMING.replayFrames);
    assert.equal(frames[0].trials, 1, `${n}回：1回目から`);
    assert.equal(frames[frames.length - 1].trials, n, `${n}回：いまの結果まで`);
    assert.deepEqual(frames[frames.length - 1].counts, s.counts);
    assert.ok(frames.length <= LAB_TIMING.replayFrames);
    for (let i = 1; i < frames.length; i += 1) assert.ok(frames[i].trials > frames[i - 1].trials);
    for (const f of frames) assert.equal(sum(f.counts), f.trials, '各時点の度数の合計＝その時点の実験回数');
  }
  const few = dice(4);
  few.run(11);
  assert.equal(replayFrames(few, 120).length, 11, '少ないときは1回ごと');
});

test('ある時点の結果：度数・相対度数・折れ線はその時点まで。セッションは変えない', () => {
  const s = dice(5);
  s.run(500);
  const before = JSON.stringify({ c: s.counts, t: s.totalTrials, o: s.observation });
  const mid = s.sampler.points(s.totalTrials, s.counts).find((f) => f.trials === 50);
  assert.ok(mid, '最初の100回は1回ごとに記録している');
  const v = sessionAt(s, mid);
  const st = distributionStats(v, 'sum');
  assert.equal(st.trials, 50);
  assert.equal(st.total, 50);
  const t = targetStats(v, 'sum-eq:7');
  assert.equal(t.trials, 50);
  const line = lineSeries(v, 'sum-eq:7');
  assert.equal(line[line.length - 1].trials, 50);
  assert.ok(line.every((p) => p.trials <= 50));
  // 再生しても実験結果・観察する条件は変わらない
  assert.equal(JSON.stringify({ c: s.counts, t: s.totalTrials, o: s.observation }), before);
  assert.equal(targetStats(s, 'sum-eq:7').trials, 500);
});

test('1コマの長さ：全体の長さに合わせ、短すぎ・長すぎにしない', () => {
  const r = LAB_TIMING.replayFrameMs;
  assert.equal(replayFrameMs(120, 6000, r), 50);
  assert.equal(replayFrameMs(2, 6000, r), r.max);
  assert.equal(replayFrameMs(1000, 6000, r), r.min);
});
