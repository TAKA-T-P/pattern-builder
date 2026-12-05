import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coinExperiment as coin } from '../js/lab/experiments/coin-experiment.js';
import { diceExperiment as dice } from '../js/lab/experiments/dice-experiment.js';
import { createLabSession } from '../js/lab/lab-session.js';
import {
  distributionStats, formatExpected, formatPoints, formatRatio, lineSeries, relativeFrequency, targetStats, theoryComment, trialComment,
} from '../js/lab/lab-stats.js';
import { createRng } from '../js/utils/random.js';

const session = (exp, config) => createLabSession(exp, { config, rng: createRng(11) });

test('実験回数0：相対度数・差は null（0で割らない）、表示は「―」', () => {
  const s = session(coin, { coinCount: 2 });
  const st = distributionStats(s, 'heads');
  assert.ok(st.categories.every((c) => c.relative === null && c.diffPoints === null && c.count === 0));
  assert.equal(relativeFrequency(0, 0), null);
  assert.equal(formatRatio(null), '―');
  assert.equal(formatPoints(null), '―');
  const t = targetStats(s, 'heads-eq:1');
  assert.equal(t.relative, null);
  assert.equal(t.hits, 0);
});

test('分類の度数は基本結果の度数から求め、合計は実験回数に等しい', () => {
  const s = session(coin, { coinCount: 2 });
  s.injectOutcomes([['H', 'H'], ['H', 'T'], ['T', 'H'], ['T', 'H'], ['T', 'T']]);
  const st = distributionStats(s, 'heads');
  assert.deepEqual(st.categories.map((c) => c.count), [1, 3, 1]);
  assert.equal(st.total, 5);
  assert.equal(st.categories[1].relative, 0.6);
  assert.ok(Math.abs(st.categories[1].diffPoints - 10) < 1e-9);
  assert.equal(st.categories[1].expected, 2.5);
  const same = distributionStats(s, 'same');
  assert.deepEqual(same.categories.map((c) => c.count), [2, 3]);
});

test('観察対象：当てはまった回数・当てはまらなかった回数・差（ポイント）', () => {
  const s = session(dice, { diceCount: 2 });
  s.injectOutcomes([[1, 6], [3, 4], [2, 2], [6, 6]]);
  const t = targetStats(s, 'sum-eq:7');
  assert.equal(t.hits, 2);
  assert.equal(t.misses, 2);
  assert.equal(t.relative, 0.5);
  assert.ok(Math.abs(t.diffPoints - (50 - 100 / 6)) < 1e-9);
  assert.equal(targetStats(s, 'nothing'), null);
});

test('表示の形式：百分率は小数第1位、小数は第3位、差は符号付きのポイント', () => {
  assert.equal(formatRatio(1 / 6), '16.7％');
  assert.equal(formatRatio(1 / 6, 'decimal'), '0.167');
  assert.equal(formatRatio(0), '0.0％');
  assert.equal(formatPoints(1.26), '+1.3ポイント');
  assert.equal(formatPoints(-0.84), '−0.8ポイント');
  assert.equal(formatPoints(0.01), '±0.0ポイント');
  assert.equal(formatExpected(1000 / 6), '166.7回');
  assert.equal(formatExpected(250), '250回');
});

test('折れ線の系列：0回の点を作らず、最後の点はいまの累計', () => {
  const s = session(coin, { coinCount: 1 });
  assert.deepEqual(lineSeries(s, 'heads'), []);
  s.injectOutcomes([['H'], ['T'], ['H'], ['H']]);
  assert.deepEqual(lineSeries(s, 'heads').map((p) => p.value), [1, 0.5, 2 / 3, 0.75]);
  s.run(5000);
  const pts = lineSeries(s, 'heads');
  assert.equal(pts[0].trials, 1);
  assert.equal(pts.at(-1).trials, s.totalTrials);
  assert.equal(pts.at(-1).value, targetStats(s, 'heads').relative);
});

test('観察対象を変えても、同じ履歴から折れ線を求め直せる', () => {
  const s = session(dice, { diceCount: 2 });
  s.run(2000);
  const a = lineSeries(s, 'sum-eq:7');
  const b = lineSeries(s, 'same');
  assert.equal(a.length, b.length);
  assert.equal(b.at(-1).value, targetStats(s, 'same').relative);
});

test('実験回数のコメント（5段階）と理論値のコメント', () => {
  assert.match(trialComment(0), /10回/);
  assert.match(trialComment(5), /偏る/);
  assert.match(trialComment(50), /繰り返す/);
  assert.match(trialComment(500), /最初/);
  assert.match(trialComment(5000), /理論上の確率/);
  const s = session(coin, { coinCount: 1 });
  assert.match(theoryComment(targetStats(s, 'heads')), /実験すると/);
  s.injectOutcomes([...Array(500).fill(['H']), ...Array(500).fill(['T'])]);
  const msg = theoryComment(targetStats(s, 'heads'));
  assert.match(msg, /近い値/);
  assert.match(msg, /必ず理論値との差が小さくなるわけではない/);
  s.injectOutcomes(Array(1000).fill(['H']));
  assert.match(theoryComment(targetStats(s, 'heads')), /差がまだある/);
});
