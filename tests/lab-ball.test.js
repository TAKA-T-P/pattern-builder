/**
 * 第7-B段階：玉の取り出し実験（理論値は指示書 37-1 の独立した期待値で確かめる）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ballExperiment as ball, ballItems } from '../js/lab/experiments/ball-experiment.js';
import { createLabSession } from '../js/lab/lab-session.js';
import { distributionStats, targetStats } from '../js/lab/lab-stats.js';
import { createRng } from '../js/utils/random.js';
import { drawOnce, enumerateDraws } from '../js/lab/experiments/draw-common.js';

const cfg = (c) => ball.normalizeConfig({ ...ball.defaultConfig, ...c });
const session = (c, seed = 1) => createLabSession(ball, { config: cfg(c), rng: createRng(seed), seed });
const p = (s, id) => {
  const f = targetStats(s, id).theory.probability;
  return f.numerator === 0 ? '0' : f.denominator === 1 ? String(f.numerator) : `${f.numerator}/${f.denominator}`;
};

test('玉は1個ずつ区別する（赤①〜③・白①②、内部IDは red-1 など）', () => {
  const items = ballItems(cfg({ red: 3, white: 2 }));
  assert.deepEqual(items.map((i) => i.id), ['red-1', 'red-2', 'red-3', 'white-1', 'white-2']);
  assert.deepEqual(items.map((i) => i.label), ['赤①', '赤②', '赤③', '白①', '白②']);
});

test('1個取り出す：5通り、赤3/5・白2/5（色を等確率で選ばない）', () => {
  const s = session({ red: 3, white: 2, draws: 1 });
  assert.equal(s.outcomes.length, 5);
  assert.equal(p(s, 'color-eq:red'), '3/5');
  assert.equal(p(s, 'color-eq:white'), '2/5');
  assert.equal(p(s, 'color-not:red'), '2/5');
  assert.equal(p(s, 'ball-eq:red-2'), '1/5');
});

test('赤3・白2から2個：戻す25・戻さない20・同時10通りと各確率（37-1）', () => {
  const expected = {
    with: [25, '9/25', '4/25', '12/25', '13/25', '21/25'],
    without: [20, '3/10', '1/10', '3/5', '2/5', '9/10'],
    simultaneous: [10, '3/10', '1/10', '3/5', '2/5', '9/10'],
  };
  for (const [method, [n, rr, ww, diff, same, some]] of Object.entries(expected)) {
    const s = session({ red: 3, white: 2, draws: 2, method });
    assert.equal(s.outcomes.length, n, method);
    assert.deepEqual([p(s, 'both:red'), p(s, 'both:white'), p(s, 'different'), p(s, 'same'), p(s, 'some:red')], [rr, ww, diff, same, some], method);
  }
});

test('赤1・白3（戻さない）：2個とも赤0、少なくとも1個赤1/2、2個とも白1/2', () => {
  const s = session({ red: 1, white: 3, draws: 2, method: 'without' });
  assert.deepEqual([p(s, 'both:red'), p(s, 'some:red'), p(s, 'both:white')], ['0', '1/2', '1/2']);
  s.run(5000);
  assert.equal(targetStats(s, 'both:red').hits, 0, '確率0の結果は起こらない');
});

test('赤2・白2・青1（戻さない）：同じ色1/5・異なる色4/5・少なくとも1個が青2/5', () => {
  const s = session({
    colorCount: 3, red: 2, white: 2, blue: 1, draws: 2, method: 'without',
  });
  assert.deepEqual([p(s, 'same'), p(s, 'different'), p(s, 'some:blue')], ['1/5', '4/5', '2/5']);
});

test('同時に取り出す：AB と BA を別の結果にしない・1個目／2個目の条件はない', () => {
  const s = session({ red: 3, white: 2, draws: 2, method: 'simultaneous' });
  const keys = s.outcomes.map((o) => [...o.values].sort().join());
  assert.equal(new Set(keys).size, 10);
  const ids = ball.targets(s.config).map((t) => t.id);
  for (const id of ['first', 'second', 'order']) assert.ok(!ids.includes(id), id);
  s.run(3000);
  assert.equal(s.counts.reduce((a, b) => a + b, 0), 3000);
  const combo = distributionStats(s, 'combo').categories.map((c) => c.label);
  assert.ok(!combo.includes('白と赤'), '赤と白・白と赤を1つにまとめる');
});

test('抽選：戻さないと同じ玉は出ない、戻すと出ることがある、毎回袋は元に戻る', () => {
  const ids = ['red-1', 'red-2', 'white-1'];
  const rng = createRng(5);
  let sameWith = 0;
  for (let i = 0; i < 3000; i += 1) {
    const w = drawOnce(ids, 2, 'without', rng);
    assert.notEqual(w[0], w[1]);
    const r = drawOnce(ids, 2, 'with', rng);
    if (r[0] === r[1]) sameWith += 1;
  }
  assert.ok(sameWith > 0);
  assert.equal(enumerateDraws(ids, 2, 'with').length, 9);
  assert.equal(enumerateDraws(ids, 2, 'without').length, 6);
  assert.equal(enumerateDraws(ids, 2, 'simultaneous').length, 3);
});

test('大量実験：各色の相対度数は理論値に近い傾向（完全一致は条件にしない）', () => {
  const s = session({ red: 3, white: 2, draws: 1 }, 42);
  s.run(100000);
  assert.ok(Math.abs(targetStats(s, 'color-eq:red').relative - 0.6) < 0.01);
});

test('条件の検証：合計6個まで・各色1個以上・3色にすると6個をこえるときは案内', () => {
  assert.deepEqual(ball.validateConfig(cfg({ red: 3, white: 3 })), []);
  assert.ok(ball.validateConfig(cfg({ red: 4, white: 3 })).length);
  assert.ok(ball.validateConfig(cfg({ red: 0, white: 3 })).length);
  assert.ok(ball.configGuard(cfg({ red: 3, white: 3, blue: 1 }), { colorCount: 3 }));
  assert.equal(ball.configGuard(cfg({ red: 2, white: 2, blue: 1 }), { colorCount: 3 }), null);
});

test('理論の図：1個は樹形図、2個は表（戻さない：対角線×、同時：左下を数えない、6個でも表）', () => {
  assert.equal(ball.theoryFigure(cfg({ draws: 1 })).kind, 'tree');
  const w = ball.theoryFigure(cfg({ draws: 2, method: 'without' }));
  assert.equal(w.kind, 'table');
  assert.equal(w.invalidCellPolicy, 'diagonal');
  const sim = ball.theoryFigure(cfg({ draws: 2, method: 'simultaneous' }));
  assert.equal(sim.orderMatters, false);
  const big = ball.theoryFigure(cfg({
    colorCount: 3, red: 2, white: 2, blue: 2, draws: 2, method: 'with',
  }));
  assert.equal(big.rows.length, 6);
  assert.equal(big.invalidCellPolicy, 'none');
});

test('観察対象を変えても実験回数・基本結果の度数はそのまま', () => {
  const s = session({ red: 3, white: 2, draws: 2, method: 'with' });
  s.run(500);
  const counts = s.counts.slice();
  assert.ok(s.setObservation({ distributionId: 'count-red', targetId: 'some:red' }));
  assert.equal(s.totalTrials, 500);
  assert.deepEqual(s.counts, counts);
  assert.equal(distributionStats(s, 'count-red').total, 500);
});
