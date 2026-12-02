/**
 * 確率の数学的な検証（指示書 28-3）・内部IDとグループ（28-4）・固定問題24問（24章）。
 * 期待値は、このファイル内の素朴な列挙（判定エンジン・生成エンジンを使わない）と、指示書の表の値で照合する。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getQuestion, loadProbabilityQuestions, loadAllQuestions } from './helpers.js';
import { validateQuestion, computeOutcomeSets, computeTableOutcomeSets } from '../js/core/question-validator.js';
import { validateTree } from '../js/core/answer-validator.js';
import { createTreeFromOutcomes, addNode, ROOT_ID } from '../js/builders/tree-builder.js';
import { buildTableModel, canCrossDiagonal, findCellKeyByValues } from '../js/builders/table-builder.js';
import { evaluateCondition, jankenResult } from '../js/utils/conditions.js';
import { reduceFraction } from '../js/utils/fraction.js';
import { STEP_TYPES } from '../js/config.js';

// ---------------------------------------------------------------- 素朴な列挙
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const DICE = range(1, 6);
const dicePairs = DICE.flatMap((a) => DICE.map((b) => [a, b]));
const coins = (n) => (n === 0 ? [[]] : coins(n - 1).flatMap((c) => [[...c, 'H'], [...c, 'T']]));
const bag = (spec) => Object.entries(spec).flatMap(([color, n]) => range(1, n).map((i) => `${color}${i}`));
const ordered = (items, k, replace) => (k === 0 ? [[]] : ordered(items, k - 1, replace).flatMap((p) => items.filter((x) => replace || !p.includes(x)).map((x) => [...p, x])));
const unordered = (items) => items.flatMap((a, i) => items.slice(i + 1).map((b) => [a, b]));
const color = (id) => id.replace(/\d+$/, '');
const prob = (all, pred) => {
  const hit = all.filter(pred).length;
  return { total: all.length, target: hit, p: reduceFraction(hit, all.length) };
};
const BEATS = { g: 'c', c: 'p', p: 'g' };

const MATH = [
  ['コイン3回で表がちょうど2回', prob(coins(3), (o) => o.filter((x) => x === 'H').length === 2), 8, 3, [3, 8]],
  ['コイン3回で少なくとも1回表', prob(coins(3), (o) => o.includes('H')), 8, 7, [7, 8]],
  ['サイコロの和が7', prob(dicePairs, ([a, b]) => a + b === 7), 36, 6, [1, 6]],
  ['サイコロの積が偶数', prob(dicePairs, ([a, b]) => (a * b) % 2 === 0), 36, 27, [3, 4]],
  ['サイコロの積が6の倍数', prob(dicePairs, ([a, b]) => (a * b) % 6 === 0), 36, 15, [5, 12]],
  ['サイコロの少なくとも一方が6', prob(dicePairs, ([a, b]) => a === 6 || b === 6), 36, 11, [11, 36]],
  ['赤2白2から戻さず2個、両方赤', prob(ordered(bag({ r: 2, w: 2 }), 2, false), (o) => o.every((x) => color(x) === 'r')), 12, 2, [1, 6]],
  ['赤2白2から戻して2回、両方赤', prob(ordered(bag({ r: 2, w: 2 }), 2, true), (o) => o.every((x) => color(x) === 'r')), 16, 4, [1, 4]],
  ['赤2白2から同時に2個、両方赤', prob(unordered(bag({ r: 2, w: 2 })), (o) => o.every((x) => color(x) === 'r')), 6, 1, [1, 6]],
  ['赤2白3から戻さず2個、異なる色', prob(ordered(bag({ r: 2, w: 3 }), 2, false), ([a, b]) => color(a) !== color(b)), 20, 12, [3, 5]],
  ['5本中2本当たり、戻さず2本で1本当たり', prob(ordered(bag({ win: 2, lose: 3 }), 2, false), (o) => o.filter((x) => color(x) === 'win').length === 1), 20, 12, [3, 5]],
  ['2人のじゃんけんでAが勝つ', prob(['g', 'c', 'p'].flatMap((a) => ['g', 'c', 'p'].map((b) => [a, b])), ([a, b]) => BEATS[a] === b), 9, 3, [1, 3]],
  ['赤2区画・青1区画のルーレットを2回、同じ色', prob(ordered(bag({ r: 2, b: 1 }), 2, true), ([a, b]) => color(a) === color(b)), 9, 5, [5, 9]],
];

for (const [name, r, total, target, [n, d]] of MATH) {
  test(`数学的な検証：${name}（${total}通り中${target}通り、確率${n}/${d}）`, () => {
    assert.equal(r.total, total);
    assert.equal(r.target, target);
    assert.deepEqual(r.p, { numerator: n, denominator: d });
  });
}

// ---------------------------------------------------------------- 固定問題24問（指示書24章の表）
const SPEC = {
  'prob-tree-001': [1, 2, 1, '1/2'],
  'prob-tree-002': [1, 4, 1, '1/4'],
  'prob-tree-003': [1, 5, 3, '3/5'],
  'prob-tree-004': [1, 5, 2, '2/5'],
  'prob-tree-005': [2, 8, 3, '3/8'],
  'prob-tree-006': [2, 12, 2, '1/6'],
  'prob-tree-007': [2, 16, 4, '1/4'],
  'prob-tree-008': [2, 12, 6, '1/2'],
  'prob-tree-009': [3, 10, 4, '2/5'],
  'prob-tree-010': [3, 24, 18, '3/4'],
  'prob-tree-011': [3, 8, 7, '7/8'],
  'prob-tree-012': [3, 6, 0, '0'],
  'prob-table-001': [1, 36, 6, '1/6'],
  'prob-table-002': [1, 36, 6, '1/6'],
  'prob-table-003': [1, 9, 3, '1/3'],
  'prob-table-004': [1, 4, 2, '1/2'],
  'prob-table-005': [2, 36, 8, '2/9'],
  'prob-table-006': [2, 36, 27, '3/4'],
  'prob-table-007': [2, 20, 12, '3/5'],
  'prob-table-008': [2, 9, 5, '5/9'],
  'prob-table-009': [3, 36, 15, '5/12'],
  'prob-table-010': [3, 36, 11, '11/36'],
  'prob-table-011': [3, 20, 14, '7/10'],
  'prob-table-012': [3, 36, 36, '1'],
};

test('固定問題：確率24問（樹形図12問・表12問）が指示書の表どおり', () => {
  const list = loadProbabilityQuestions().filter((q) => q.id.startsWith('prob-'));
  assert.equal(list.length, 24);
  assert.deepEqual(list.map((q) => q.id).sort(), Object.keys(SPEC).sort());
  for (const q of list) {
    const [difficulty, total, target, p] = SPEC[q.id];
    assert.deepEqual(validateQuestion(q), [], q.id);
    assert.equal(q.difficulty, difficulty, q.id);
    assert.equal(q.totalCount, total, q.id);
    assert.equal(q.targetCount, target, q.id);
    const cp = q.correctProbability;
    assert.equal(cp.denominator === 1 ? String(cp.numerator) : `${cp.numerator}/${cp.denominator}`, p, q.id);
    // 正解は totalCount と targetCount から算出した値と一致する
    assert.deepEqual(cp, reduceFraction(q.targetCount, q.totalCount), q.id);
    // 列挙し直しても同じ数
    const sets = computeOutcomeSets(q);
    assert.equal(sets.all.length, total, q.id);
    assert.equal(sets.target.length, target, q.id);
    assert.equal(q.learningContent, 'probability');
    assert.deepEqual(q.grade, ['junior2']);
    assert.ok(q.question.includes('同様に確からしい') || q.question.includes('同じ確からしさ'), `${q.id}: 同様に確からしいことを明記`);
    assert.ok(q.steps.some((s) => s.type === STEP_TYPES.CALCULATE_PROBABILITY), q.id);
    // 「かぞえる」は使わず、確率（分数）の入力だけで答える
    assert.ok(q.steps.every((s) => s.type !== STEP_TYPES.COUNT_OUTCOMES), `${q.id}: 「かぞえる」ステップなし`);
  }
  assert.equal(list.filter((q) => q.type === 'tree').length, 12);
});

test('既存の固定問題48問には確率のステップを追加していない', () => {
  const old = loadAllQuestions();
  assert.equal(old.length, 48);
  for (const q of old) {
    assert.equal(q.learningContent ?? 'counting', 'counting', q.id);
    assert.ok(q.steps.every((s) => ![STEP_TYPES.CALCULATE_PROBABILITY, STEP_TYPES.CALCULATE_COMPLEMENT, STEP_TYPES.CHOOSE_COMPLEMENT].includes(s.type)), q.id);
  }
});

// ---------------------------------------------------------------- 内部ID・色・グループ（28-4）
test('内部ID：赤①と赤②は別の玉。戻さない問題で赤①を2回使うと不正解、戻す問題では有効', () => {
  const without = getQuestion('prob-tree-006');
  const ids = without.items.map((i) => i.id);
  assert.deepEqual(without.items.map((i) => i.label), ['赤①', '赤②', '白①', '白②']);
  assert.ok(new Set(ids).size === ids.length && ids.includes('red-1') && ids.includes('red-2'));
  // 赤①→赤② は有効な結果（同じ色でも別の玉）
  assert.ok(without.correctOutcomes.some((o) => o[0] === 'red-1' && o[1] === 'red-2'));
  assert.ok(!without.correctOutcomes.some((o) => o[0] === 'red-1' && o[1] === 'red-1'));
  // 樹形図に赤①→赤①を作ると「同じものの再使用」
  const tree = createTreeFromOutcomes(without.correctOutcomes, 2);
  const first = tree.nodes[ROOT_ID].children.find((id) => tree.nodes[id].itemId === 'red-1');
  addNode(tree, first, 'red-1');
  assert.ok(validateTree(tree, without).errors.some((e) => e.type === 'invalid-reuse'));
  const withRep = getQuestion('prob-tree-007');
  assert.ok(withRep.treeConfig.allowReuse);
  assert.ok(withRep.correctOutcomes.some((o) => o[0] === 'red-1' && o[1] === 'red-1'), '戻す問題では赤①→赤①も起こる');
});

test('グループ：同じ色の判定は内部IDではなく group で行う', () => {
  const context = { itemsById: Object.fromEntries(getQuestion('prob-tree-006').items.map((i) => [i.id, i])) };
  assert.equal(evaluateCondition({ operation: 'sameGroup', comparison: 'equal', value: true }, ['red-1', 'red-2'], context), true);
  assert.equal(evaluateCondition({ operation: 'sameGroup', comparison: 'equal', value: true }, ['red-1', 'white-1'], context), false);
  assert.equal(evaluateCondition({ operation: 'countItem', item: 'red', comparison: 'equal', value: 2 }, ['red-1', 'red-2'], context), true);
  assert.equal(evaluateCondition({ operation: 'distinctGroupCount', comparison: 'equal', value: 2 }, ['red-1', 'white-2'], context), true);
  assert.equal(evaluateCondition({ operation: 'itemGroupAt', index: 1, comparison: 'equal', value: 'white' }, ['red-1', 'white-2'], context), true);
  assert.equal(evaluateCondition({ logic: 'not', condition: { operation: 'countItem', item: 'red', comparison: 'equal', value: 0 } }, ['red-1', 'white-2'], context), true);
});

test('表の内部ID：同じ色の区画・玉を行・列の値（内部ID）で区別し、ヒントは正しいマスだけを示す', () => {
  const q = getQuestion('prob-table-008');
  const model = buildTableModel(q);
  assert.deepEqual(model.rows.map((r) => r.label), ['赤①', '赤②', '青①']);
  assert.equal(new Set(model.rows.map((r) => r.value)).size, 3, '行の値は重複しない');
  assert.equal(model.targetOutcomeKeys.length, 5);
  assert.equal(findCellKeyByValues(model, 'red-2', 'red-1'), 'r2:c1', '内部IDでマスを特定');
  for (const step of q.steps) {
    for (const hint of step.hints) {
      for (const [r, c] of hint.highlightCells ?? []) assert.ok(findCellKeyByValues(model, r, c), `${r},${c}`);
    }
  }
  // 戻さない玉の表：対角線（同じ玉）は起こらない。最初から×を出さない★★★では「対角線に×」を使える
  const balls = getQuestion('prob-table-011');
  const ballModel = buildTableModel(balls);
  assert.equal(ballModel.validOutcomeKeys.length, 20);
  assert.equal(canCrossDiagonal(ballModel), !balls.tableConfig.showInvalidCells);
  // サイコロ・コインの表では「対角線に×」を出さない
  assert.equal(canCrossDiagonal(buildTableModel(getQuestion('prob-table-001'))), false);
  assert.equal(canCrossDiagonal(buildTableModel(getQuestion('prob-table-004'))), false);
});

test('じゃんけん：勝ち・負け・あいこの判定（2人・3人）', () => {
  assert.equal(jankenResult(['rock', 'scissors'], 0), 'win');
  assert.equal(jankenResult(['rock', 'scissors'], 1), 'lose');
  assert.equal(jankenResult(['paper', 'paper'], 0), 'draw');
  assert.equal(jankenResult(['rock', 'scissors', 'paper'], 0), 'draw', '3種類そろうとあいこ');
  assert.equal(jankenResult(['rock', 'rock', 'scissors'], 2), 'lose');
  const q = getQuestion('prob-table-003');
  const model = buildTableModel(q);
  assert.equal(model.cells[findCellKeyByValues(model, 'rock', 'scissors')].expectedValue, '勝ち');
  assert.equal(computeTableOutcomeSets(q).target.length, 3);
});
