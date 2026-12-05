/**
 * 第7-B段階：じゃんけん実験（指示書 19・20章の期待値）。勝敗は既存の jankenOutcome を使う。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jankenExperiment as jk } from '../js/lab/experiments/janken-experiment.js';
import { createLabSession } from '../js/lab/lab-session.js';
import { distributionStats, targetStats } from '../js/lab/lab-stats.js';
import { createRng } from '../js/utils/random.js';

const session = (players, seed = 1) => createLabSession(jk, { config: { players }, rng: createRng(seed), seed });
const count = (s, id) => targetStats(s, id).theory.matchedIndices.length;
const p = (s, id) => {
  const f = targetStats(s, id).theory.probability;
  return `${f.numerator}/${f.denominator}`;
};

test('2人：9通り、勝ち・負け・あいこ1/3、負けない2/3、グーが勝つ2/9、Aさんがグーで勝つ1/9', () => {
  const s = session(2);
  assert.equal(s.outcomes.length, 9);
  assert.deepEqual(['a-win', 'a-lose', 'draw', 'a-notlose', 'winhand:rock', 'a-hand-win:rock'].map((id) => count(s, id)), [3, 3, 3, 6, 2, 1]);
  assert.deepEqual(['a-win', 'a-notlose', 'winhand:rock', 'a-hand-win:rock'].map((id) => p(s, id)), ['1/3', '2/3', '2/9', '1/9']);
});

test('3人：27通りと各条件の場合の数（20-5）', () => {
  const s = session(3);
  assert.equal(s.outcomes.length, 27);
  const expected = {
    'all-same': 3, 'all-diff': 6, draw: 9, decided: 18, 'one-winner': 9, 'two-winners': 9, 'a-only-win': 3, 'a-only-lose': 3,
    'a-win': 9, 'a-lose': 9, 'a-notlose': 18, 'ab-only-win': 3, 'winhand:rock': 6, 'a-only-win-hand:rock': 1, 'hand-one:rock': 12, 'hand-some:rock': 19,
  };
  for (const [id, n] of Object.entries(expected)) assert.equal(count(s, id), n, id);
  assert.equal(p(s, 'hand-some:rock'), '19/27');
});

test('3人のあいこは2種類（全員同じ・全員異なる）、勝者2人も正しく判定する', () => {
  assert.equal(jk.personResult(['rock', 'scissors', 'paper'], 0), 'draw');
  assert.equal(jk.personResult(['rock', 'rock', 'rock'], 2), 'draw');
  assert.equal(jk.personResult(['rock', 'rock', 'scissors'], 0), 'win');
  assert.equal(jk.personResult(['rock', 'rock', 'scissors'], 1), 'win');
  assert.equal(jk.personResult(['rock', 'rock', 'scissors'], 2), 'lose');
  const s = session(3);
  const notes = s.target('draw').notes(s.outcomes).join('');
  assert.match(notes, /全員が同じ手 3通り ＋ 全員が異なる手 6通り ＝ 9通り/);
});

test('各人の手は独立（大量実験で手の組み合わせがほぼ均等。完全一致は条件にしない）', () => {
  const s = session(2, 9);
  s.run(90000);
  for (const c of distributionStats(s, 'combo').categories) assert.ok(Math.abs(c.relative - 1 / 9) < 0.01, c.label);
});

test('分類：3人の勝負の結果・手の種類・指定した手の人数（0〜3人を並べる）', () => {
  const s = session(3);
  assert.deepEqual(distributionStats(s, 'result').categories.map((c) => c.theory.count), [9, 9, 9]);
  assert.deepEqual(distributionStats(s, 'kinds').categories.map((c) => c.theory.count), [3, 18, 6]);
  assert.deepEqual(distributionStats(s, 'hand-rock').categories.map((c) => c.theory.count), [8, 12, 6, 1]);
});

test('理論の図：2人は3×3の表（Aさんから見た勝敗）、3人は27通りの樹形図', () => {
  const two = jk.theoryFigure({ players: 2 });
  assert.equal(two.kind, 'table');
  assert.equal(two.cellOperation, 'janken');
  const three = jk.theoryFigure({ players: 3 });
  assert.equal(three.kind, 'tree');
  assert.equal(three.levelLabels.length, 3);
});
