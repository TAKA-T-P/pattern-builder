import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coinExperiment as coin } from '../js/lab/experiments/coin-experiment.js';
import { createLabSession } from '../js/lab/lab-session.js';
import { resolveTarget, theoryForDistribution, theoryForTarget, targetIdOf } from '../js/lab/lab-theory.js';
import { createRng } from '../js/utils/random.js';

const outcomes = (n) => coin.enumerateOutcomes({ coinCount: n });
const frac = (p) => `${p.numerator}/${p.denominator}`;
const distTheory = (n, distId) => {
  const d = coin.distributions({ coinCount: n }).find((x) => x.id === distId);
  return Object.fromEntries(theoryForDistribution(outcomes(n), d).map((c) => [c.label, frac(c.theory)]));
};
const targetTheory = (n, id) => theoryForTarget(outcomes(n), resolveTarget(coin, { coinCount: n }, id));

test('コインの基本結果の数（1枚2通り・2枚4通り・3枚8通り・4枚16通り）とキーの重複なし', () => {
  for (const [n, k] of [[1, 2], [2, 4], [3, 8], [4, 16]]) {
    const list = outcomes(n);
    assert.equal(list.length, k);
    assert.equal(new Set(list.map((o) => o.key)).size, k);
  }
});

test('コイン1枚：表・裏はどちらも1/2', () => {
  assert.deepEqual(distTheory(1, 'face'), { 表: '1/2', 裏: '1/2' });
});

test('コイン2枚：組み合わせは各1/4、表の枚数は1/4・1/2・1/4、同じ・異なるは1/2', () => {
  assert.deepEqual(distTheory(2, 'combo'), {
    表表: '1/4', 表裏: '1/4', 裏表: '1/4', 裏裏: '1/4',
  });
  assert.deepEqual(distTheory(2, 'heads'), { '0枚': '1/4', '1枚': '1/2', '2枚': '1/4' });
  assert.deepEqual(distTheory(2, 'same'), { '2枚とも同じ': '1/2', 異なる: '1/2' });
});

test('コイン3枚：表の枚数は1/8・3/8・3/8・1/8、組み合わせは各1/8', () => {
  assert.deepEqual(distTheory(3, 'heads'), {
    '0枚': '1/8', '1枚': '3/8', '2枚': '3/8', '3枚': '1/8',
  });
  assert.ok(Object.values(distTheory(3, 'combo')).every((v) => v === '1/8'));
});

test('少なくとも1枚が表：2枚3/4・3枚7/8。反対の場合（すべて裏）と合わせて全体になる', () => {
  for (const [n, p, c] of [[2, '3/4', '1/4'], [3, '7/8', '1/8'], [4, '15/16', '1/16']]) {
    const t = targetTheory(n, 'heads-gte1');
    assert.equal(frac(t.probability), p);
    assert.equal(frac(t.complement.probability), c);
    assert.equal(t.probability.count + t.complement.probability.count, 2 ** n);
    assert.deepEqual([...t.matchedIndices, ...t.complement.indices].sort((a, b) => a - b), outcomes(n).map((_, i) => i));
  }
  const t2 = targetTheory(3, 'heads-gte2');
  assert.equal(frac(t2.probability), '1/2');
  assert.equal(t2.complement.probability.count, 4);
});

test('コイン3枚：3枚とも同じは1/4、指定したコインが表は1/2', () => {
  assert.equal(frac(targetTheory(3, 'same').probability), '1/4');
  for (const i of [0, 1, 2]) assert.equal(frac(targetTheory(3, `coin-heads:${i}`).probability), '1/2');
});

test('数を選ぶ観察対象の表示名（0枚＝すべて裏）と範囲外の値', () => {
  assert.equal(resolveTarget(coin, { coinCount: 2 }, 'heads-eq:0').label, '2枚とも裏（表が0枚）');
  assert.equal(resolveTarget(coin, { coinCount: 3 }, 'heads-eq:3').label, '3枚とも表');
  assert.equal(resolveTarget(coin, { coinCount: 2 }, 'heads-eq:5'), null);
  assert.equal(resolveTarget(coin, { coinCount: 1 }, 'unknown'), null);
  const def = coin.targets({ coinCount: 2 }).find((t) => t.id === 'heads-eq');
  assert.equal(targetIdOf(def), 'heads-eq:1');
});

test('すべての観察対象の理論値は0〜1で、条件に合う結果と合わない結果で全体になる', () => {
  for (const n of [1, 2, 3, 4]) {
    for (const def of coin.targets({ coinCount: n })) {
      const ids = def.param ? def.param.values.map((v) => targetIdOf(def, v.value)) : [def.id];
      for (const id of ids) {
        const t = targetTheory(n, id);
        assert.equal(t.matchedIndices.length + t.otherIndices.length, 2 ** n, id);
        assert.ok(t.probability.value >= 0 && t.probability.value <= 1, id);
      }
    }
  }
});

test('実験条件の正規化と検証', () => {
  assert.deepEqual(coin.normalizeConfig({ coinCount: '3' }), { coinCount: 3 });
  assert.deepEqual(coin.normalizeConfig({ coinCount: 9 }), { coinCount: 1 });
  assert.deepEqual(coin.validateConfig({ coinCount: 2 }), []);
  assert.deepEqual(coin.validateConfig({ coinCount: 4 }), []);
  assert.deepEqual(coin.normalizeConfig({ coinCount: '4' }), { coinCount: 4 });
  assert.equal(coin.validateConfig({ coinCount: 5 }).length, 1);
  assert.deepEqual(coin.configFields[0].options.map((o) => o.label), ['1枚', '2枚', '3枚', '4枚']);
});

test('1回の実験結果は必ず基本結果のどれか', () => {
  const rng = createRng(7);
  for (const n of [1, 2, 3, 4]) {
    const keys = new Set(outcomes(n).map((o) => o.key));
    for (let i = 0; i < 200; i += 1) assert.ok(keys.has(coin.runTrial({ coinCount: n }, rng).join(',')));
  }
});

test('コイン1枚の連続出現：同じ面が続くと伸び、違う面で1に戻る', () => {
  const s = createLabSession(coin, { config: { coinCount: 1 }, rng: createRng(1) });
  s.injectOutcomes([['H'], ['H'], ['H']]);
  assert.deepEqual(s.streak, { key: 'H', length: 3 });
  s.injectOutcomes([['T']]);
  assert.deepEqual(s.streak, { key: 'T', length: 1 });
  assert.ok(coin.showsStreak({ coinCount: 1 }));
  assert.ok(!coin.showsStreak({ coinCount: 2 }));
});

test('独立性のメッセージは「次は出やすい」と言わない', () => {
  for (const n of [1, 2, 3, 4]) {
    for (const d of coin.distributions({ coinCount: n })) {
      const text = coin.discovery({ coinCount: n }, d.id);
      assert.ok(!/次は.*出やすい|そろそろ/.test(text), text);
    }
  }
  assert.match(coin.discovery({ coinCount: 1 }, 'face'), /1\/2のまま/);
});

test('コイン4枚（Ver. 0.8.1 追加）：表の枚数は 1/16・1/4・3/8・1/4・1/16、組み合わせは各1/16', () => {
  assert.deepEqual(distTheory(4, 'heads'), {
    '0枚': '1/16', '1枚': '1/4', '2枚': '3/8', '3枚': '1/4', '4枚': '1/16',
  });
  const combo = distTheory(4, 'combo');
  assert.equal(Object.keys(combo).length, 16);
  assert.ok(Object.values(combo).every((v) => v === '1/16'));
  assert.equal(frac(targetTheory(4, 'heads-gte2').probability), '11/16');
  const t3 = targetTheory(4, 'heads-gte3');
  assert.equal(frac(t3.probability), '5/16');
  assert.equal(t3.complement.probability.count, 11);
  assert.equal(frac(targetTheory(4, 'same').probability), '1/8');
  for (const i of [0, 1, 2, 3]) assert.equal(frac(targetTheory(4, `coin-heads:${i}`).probability), '1/2');
  assert.equal(resolveTarget(coin, { coinCount: 4 }, 'heads-eq:4').label, '4枚とも表');
  assert.equal(resolveTarget(coin, { coinCount: 4 }, 'coin-heads:3').label, 'コインDが表');
  assert.deepEqual(coin.partNames({ coinCount: 4 }), ['コインA', 'コインB', 'コインC', 'コインD']);
  assert.deepEqual(coin.defaultObservation({ coinCount: 4 }), { distributionId: 'heads', targetId: 'heads-eq:2' });
  // 3枚までの観察対象は変わらない（4枚だけ「少なくとも3枚が表」を追加）
  assert.ok(!coin.targets({ coinCount: 3 }).some((t) => t.id === 'heads-gte3'));
  const fig = coin.theoryFigure({ coinCount: 4 });
  assert.equal(fig.kind, 'tree');
  assert.deepEqual(fig.levelLabels, ['コインA', 'コインB', 'コインC', 'コインD']);
});

test('コイン4枚：実験すると16通りの度数の合計が実験回数になる', () => {
  const s = createLabSession(coin, { config: { coinCount: 4 }, rng: createRng(11) });
  s.run(4000);
  assert.equal(s.counts.length, 16);
  assert.equal(s.counts.reduce((a, b) => a + b, 0), 4000);
  // 表の枚数2枚の相対度数は 3/8 の近く（4000回で ±0.05 以内。乱数の種を固定しているので毎回同じ）
  const two = outcomes(4).reduce((acc, o, i) => acc + (o.values.filter((v) => v === 'H').length === 2 ? s.counts[i] : 0), 0);
  assert.ok(Math.abs(two / 4000 - 3 / 8) < 0.05);
});
