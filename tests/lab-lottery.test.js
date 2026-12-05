/**
 * 第7-B段階：くじ引き実験（指示書 37-2 の期待値）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lotteryExperiment as lot } from '../js/lab/experiments/lottery-experiment.js';
import { createLabSession } from '../js/lab/lab-session.js';
import { conditionGroupStats, distributionStats, targetStats } from '../js/lab/lab-stats.js';
import { resolveTarget } from '../js/lab/lab-theory.js';
import { createRng } from '../js/utils/random.js';

const cfg = (c) => lot.normalizeConfig({ ...lot.defaultConfig, ...c });
const session = (c, seed = 1) => createLabSession(lot, { config: cfg(c), rng: createRng(seed), seed });
const p = (s, id) => {
  const f = targetStats(s, id).theory.probability;
  return f.numerator === 0 ? '0' : f.denominator === 1 ? String(f.numerator) : `${f.numerator}/${f.denominator}`;
};

test('5本中2本・2人：各条件の理論値（37-2）', () => {
  const s = session({ total: 5, wins: 2, people: 2 });
  assert.equal(s.outcomes.length, 20);
  assert.deepEqual(
    ['person-win:0', 'person-win:1', 'all-win', 'none-win', 'one-win', 'some-win', 'only:0', 'only:1'].map((id) => p(s, id)),
    ['2/5', '2/5', '1/10', '3/10', '3/5', '7/10', '3/10', '3/10'],
  );
});

test('4本中2本・3人：24通り、各人1/2、ちょうど1人1/2・2人1/2・3人0・少なくとも1人1', () => {
  const s = session({ total: 4, wins: 2, people: 3 });
  assert.equal(s.outcomes.length, 24);
  assert.deepEqual(['person-win:0', 'person-win:1', 'person-win:2', 'one-win', 'wins-eq:2', 'all-win', 'some-win'].map((id) => p(s, id)),
    ['1/2', '1/2', '1/2', '1/2', '1/2', '0', '1']);
});

test('当たり0本・すべて当たり：確率0・1を正しく扱い、起こらない結果は出ない', () => {
  const zero = session({ total: 5, wins: 0, people: 2 });
  zero.run(3000);
  assert.equal(p(zero, 'some-win'), '0');
  assert.equal(targetStats(zero, 'some-win').hits, 0);
  const all = session({ total: 4, wins: 4, people: 3 });
  all.run(3000);
  assert.equal(p(all, 'all-win'), '1');
  assert.equal(targetStats(all, 'all-win').hits, 3000);
});

test('当たり・はずれの組み合わせ：起こり得ない組み合わせも理論値0として並べる', () => {
  const s = session({ total: 4, wins: 1, people: 2 });
  const cats = distributionStats(s, 'pattern').categories;
  assert.deepEqual(cats.map((c) => c.label), ['当・当', '当・外', '外・当', '外・外']);
  assert.equal(cats[0].theory.count, 0);
  s.run(2000);
  assert.equal(cats.length, distributionStats(s, 'pattern').categories.length);
  assert.equal(distributionStats(s, 'pattern').categories[0].count, 0);
});

test('引く順番ごとの当たり（条件別比較）：合計が100％になるとは限らない', () => {
  const s = session({ total: 5, wins: 2, people: 2 }, 3);
  s.run(20000);
  const g = lot.conditionGroups(s.config)[0];
  const st = conditionGroupStats(s, g);
  assert.equal(st.exclusive, false);
  assert.equal(st.rows.length, 2);
  for (const r of st.rows) {
    assert.equal(r.theory.numerator, 2);
    assert.equal(r.theory.denominator, 5);
    assert.ok(Math.abs(r.relative - 0.4) < 0.02);
  }
  assert.ok(Math.abs(st.rows[0].relative + st.rows[1].relative - 1) > 0.05, '合計は100％ではない');
  assert.equal(lot.conditionGroups(cfg({ people: 1 })).length, 0);
});

test('Bさんが当たる場合を、Aさんの結果で分けて数える説明（前の人の結果を知った後の割合も）', () => {
  const s = session({ total: 5, wins: 2, people: 2 });
  const t = resolveTarget(lot, s.config, 'person-win:1');
  const notes = t.notes(s.outcomes).join('\n');
  assert.match(notes, /2通り ＋ .*6通り ＝ 8通り/);
  assert.match(notes, /残り4本中1本/);
  assert.match(notes, /残り4本中2本/);
});

test('抽選：同じくじを2人が引かない・存在しない人の観察対象は出さない', () => {
  const s = session({ total: 3, wins: 1, people: 3 });
  s.run(2000);
  assert.ok(s.outcomes.every((o) => new Set(o.values).size === 3));
  const one = session({ total: 3, wins: 1, people: 1 });
  assert.equal(resolveTarget(lot, one.config, 'person-win:1'), null);
  assert.equal(resolveTarget(lot, one.config, 'all-win'), null);
});

test('条件の検証：3人は合計3〜4本・人数は本数以下（変えられないときは案内する）', () => {
  assert.ok(lot.validateConfig(cfg({ total: 5, people: 3 })).length);
  assert.deepEqual(lot.validateConfig(cfg({ total: 4, wins: 2, people: 3 })), []);
  assert.match(lot.configGuard(cfg({ total: 6, people: 2 }), { people: 3 }), /3〜4本/);
  const adj = lot.adjustConfig(cfg({ total: 5, wins: 5 }), { total: 4 });
  assert.equal(adj.patch.wins, 4);
  assert.ok(adj.notice);
});
