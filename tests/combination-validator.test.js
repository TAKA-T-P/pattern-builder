/**
 * 並べ方・組み合わせ方・整数づくり・メニュー・試合の数学的な正誤判定（指示書 20-3）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getQuestion, loadPools } from './helpers.js';
import { validateTree, validateTreeSelection, getOutcomeKeyFn } from '../js/core/answer-validator.js';
import { createTreeFromOutcomes, createEmptyTree, addNode, ROOT_ID, getCompletedOutcomes } from '../js/builders/tree-builder.js';
import { buildTableModel, CELL_KINDS } from '../js/builders/table-builder.js';
import { combinationKey, createItemOrder, generateTreeOutcomes, generateTableOutcomes } from '../js/utils/combinatorics.js';
import { combinationQuestion } from '../js/generators/templates/combination.js';
import { numberQuestion } from '../js/generators/templates/number.js';
import { menuQuestion } from '../js/generators/templates/menu.js';
import { matchQuestion } from '../js/generators/templates/match.js';
import { createRng } from '../js/utils/random.js';

const pools = loadPools();
const people = pools.combinationThemes.find((t) => t.id === 'representatives');
const letters = (n) => ['A', 'B', 'C', 'D', 'E', 'F'].slice(0, n);

/** 経路の一覧から生徒の解答（樹形図）を作る */
function treeOf(paths, depth) {
  return createTreeFromOutcomes(paths, depth, { fixed: false });
}

function combo(n, k, difficulty = 3) {
  return combinationQuestion({
    type: 'tree', difficulty, rng: createRng(1), pools, n, k, theme: people, labels: letters(n),
  });
}

test('場合の数：4枚から2枚を並べる12通り・4人から2人6通り・5人から2人10通り・5人から3人10通り・6人から2人15通り', () => {
  const cfg = (n, k, orderMatters) => ({
    depth: k, choicesByLevel: Array.from({ length: k }, () => letters(n)), allowReuse: false, orderMatters,
  });
  assert.equal(generateTreeOutcomes(cfg(4, 2, true)).length, 12);
  assert.equal(generateTreeOutcomes(cfg(4, 2, false)).length, 6);
  assert.equal(generateTreeOutcomes(cfg(5, 2, false)).length, 10);
  assert.equal(generateTreeOutcomes(cfg(5, 3, false)).length, 10);
  assert.equal(generateTreeOutcomes(cfg(6, 2, false)).length, 15);
  // 標準解答は項目の並び順（A・B・C・D の順）
  assert.deepEqual(generateTreeOutcomes(cfg(4, 2, false)), [['A', 'B'], ['A', 'C'], ['A', 'D'], ['B', 'C'], ['B', 'D'], ['C', 'D']]);
});

test('正規化キー：項目IDの並び順で並べ替える（元の経路は変えない）', () => {
  const order = createItemOrder({ choicesByLevel: [['A', 'B', 'C', 'D']] });
  const path = ['B', 'A'];
  assert.equal(combinationKey(path, order), JSON.stringify(['A', 'B']));
  assert.deepEqual(path, ['B', 'A']);
  assert.equal(combinationKey(['C', 'B', 'A'], order), combinationKey(['A', 'C', 'B'], order));
});

test('並べ方：AB と BA は別々の場合（両方必要）', () => {
  const q = getQuestion('tree-007'); // 4枚から2枚を並べる
  const all = q.correctOutcomes;
  assert.ok(validateTree(treeOf(all, 2), q).isCorrect);
  const withoutBA = all.filter((p) => !(p[0] === 'B' && p[1] === 'A'));
  const r = validateTree(treeOf(withoutBA, 2), q);
  assert.equal(r.isCorrect, false);
  assert.equal(r.summary.missingCount, 1);
});

test('組み合わせ方（自由な整理方法）：AB の代わりに BA は正解、AB と BA の両方は重複', () => {
  const q = combo(4, 2, 3);
  assert.equal(q.treeConfig.combinationRule, 'any-orientation');
  const alt = [['A', 'B'], ['C', 'A'], ['A', 'D'], ['B', 'C'], ['D', 'B'], ['C', 'D']]; // 指示書 8-3 の別解
  assert.ok(validateTree(treeOf(alt, 2), q).isCorrect, '順序の異なる別解');
  const swapped = q.correctOutcomes.map((p) => (p[0] === 'A' && p[1] === 'B' ? ['B', 'A'] : p));
  assert.ok(validateTree(treeOf(swapped, 2), q).isCorrect, 'AB の代わりに BA');
  const both = [...q.correctOutcomes, ['B', 'A']];
  const r = validateTree(treeOf(both, 2), q);
  assert.equal(r.isCorrect, false);
  assert.ok(r.errors.some((e) => e.type === 'duplicate-combination'));
  assert.equal(r.summary.duplicateCount, 1);
});

test('組み合わせ方（3人）：ABC の代わりに CBA は正解、ABC と ACB の両方は重複', () => {
  const q = combo(5, 3, 3);
  const swapped = q.correctOutcomes.map((p) => (p.join('') === 'ABC' ? ['C', 'B', 'A'] : p));
  assert.ok(validateTree(treeOf(swapped, 3), q).isCorrect, 'ABC の代わりに CBA');
  const r = validateTree(treeOf([...q.correctOutcomes, ['A', 'C', 'B']], 3), q);
  assert.equal(r.isCorrect, false);
  assert.ok(r.errors.some((e) => e.type === 'duplicate-combination'));
});

test('組み合わせ方（並び順どおりに整理 ascending）：BA と作ると整理方法の誤りとして指摘', () => {
  const q = combo(4, 2, 2);
  assert.equal(q.treeConfig.combinationRule, 'ascending');
  assert.ok(validateTree(treeOf(q.correctOutcomes, 2), q).isCorrect);
  const swapped = q.correctOutcomes.map((p) => (p.join('') === 'AB' ? ['B', 'A'] : p));
  const r = validateTree(treeOf(swapped, 2), q);
  assert.equal(r.isCorrect, false);
  assert.ok(r.errors.some((e) => e.type === 'order-violation'));
  assert.ok(r.errors.some((e) => e.type === 'missing-outcome'));
});

test('同じカードを1経路で2回使用・未完成の枝・並び順の指定違反・同じ親の下の重複は不正解', () => {
  const q = combo(4, 2, 3);
  const reuse = validateTree(treeOf([...q.correctOutcomes, ['A', 'A']], 2), q);
  assert.ok(reuse.errors.some((e) => e.type === 'invalid-reuse'));
  // 途中で終わる枝
  const t = treeOf(q.correctOutcomes, 2);
  addNode(t, ROOT_ID, 'D');
  const incomplete = validateTree(t, q);
  assert.ok(incomplete.errors.some((e) => e.type === 'incomplete-path'));
  // 同じ親の下に同じノード
  const dup = treeOf(q.correctOutcomes, 2);
  const a = dup.nodes[ROOT_ID].children[0];
  addNode(dup, a, 'B');
  assert.ok(validateTree(dup, q).errors.some((e) => e.type === 'duplicate-sibling'));
  // 並べ方の問題：先頭に0（位置の指定違反）
  const n = getQuestion('tree-011'); // 0・1・2・3 の2けた
  const zero = validateTree(treeOf([...n.correctOutcomes, ['0', '1']], 2), n);
  assert.ok(zero.errors.some((e) => e.type === 'invalid-position'));
});

test('条件に合う結果の選択：自由な整理方法の組み合わせでも、正規化して判定する', () => {
  const q = combinationQuestion({
    type: 'tree', difficulty: 3, rng: createRng(3), pools, n: 4, k: 2, theme: people, labels: letters(4),
    cond: () => ({ rule: {}, text: 'Aを含む', condition: { operation: 'countItem', item: 'A', comparison: 'greaterThanOrEqual', value: 1 }, hint1: 'x', hint2: 'y' }),
  });
  const tree = treeOf([['B', 'A'], ['C', 'A'], ['A', 'D'], ['B', 'C'], ['D', 'B'], ['C', 'D']], 2);
  const leaves = getCompletedOutcomes(tree).filter((o) => o.path.includes('A')).map((o) => o.nodeId);
  tree.selectedOutcomeNodeIds = leaves;
  const r = validateTreeSelection(tree, q.targetOutcomes, getOutcomeKeyFn(q));
  assert.ok(r.isCorrect, JSON.stringify(r.errors));
});

test('整数づくり：0・1・2・3 の2けた9通り・3けた18通り・2けたの偶数5通り', () => {
  const two = numberQuestion({ type: 'tree', difficulty: 2, rng: createRng(1), pools, length: 2, digits: [0, 1, 2, 3] });
  assert.equal(two.totalCount, 9);
  const three = numberQuestion({ type: 'tree', difficulty: 3, rng: createRng(1), pools, length: 3, digits: [0, 1, 2, 3] });
  assert.equal(three.totalCount, 18);
  const even = numberQuestion({
    type: 'tree', difficulty: 2, rng: createRng(1), pools, length: 2, digits: [0, 1, 2, 3],
    cond: () => ({ rule: {}, text: '偶数になる', condition: { operation: 'number', comparison: 'isEven' }, tableCondition: { operation: 'number', comparison: 'isEven' }, hint1: 'a', hint2: 'b' }),
  });
  assert.equal(even.targetCount, 5); // 10, 12, 20, 30, 32
  // 表でも同じ数になる（十の位が0の行・同じ数字の対角線を無効）
  const table = numberQuestion({ type: 'table', difficulty: 2, rng: createRng(1), pools, length: 2, digits: [0, 1, 2, 3] });
  assert.equal(table.totalCount, 9);
  const model = buildTableModel(table);
  const zeroRow = model.cellOrder.map((k) => model.cells[k]).filter((c) => c.rowValue === 0);
  assert.ok(zeroRow.every((c) => c.kind === CELL_KINDS.INVALID && (c.invalidReason === 'rule' || c.invalidReason === 'diagonal')));
  const c23 = model.cellOrder.map((k) => model.cells[k]).find((c) => c.rowValue === 2 && c.columnValue === 3);
  assert.equal(c23.expectedValue, 23);
});

test('整数づくり（固定問題）：0・2・4・7 の偶数7通り、1・2・3・4 の3けたの3の倍数12通り、30以上の偶数3通り', () => {
  assert.equal(getQuestion('tree-021').targetCount, 7);
  assert.equal(getQuestion('table-022').targetCount, 7);
  assert.equal(getQuestion('tree-024').targetCount, 12);
  assert.equal(getQuestion('table-024').targetCount, 3);
});

test('表の無効マス：対角線と位置の規則を併用でき、無効の理由を区別する', () => {
  const cfg = {
    rows: [0, 1, 2], columns: [0, 1, 2], cellOperation: 'number', invalidCellPolicy: 'diagonal',
    invalidCellRules: [{ axis: 'row', disallowValues: [0] }], orderMatters: true, showCellValues: true, showInvalidCells: false,
  };
  const outcomes = generateTableOutcomes(cfg);
  assert.deepEqual(outcomes.map((o) => o.outcome), [[1, 0], [1, 2], [2, 0], [2, 1]]);
  const model = buildTableModel({ id: 't', tableConfig: cfg });
  const cell = (r, c) => model.cellOrder.map((k) => model.cells[k]).find((x) => x.rowValue === r && x.columnValue === c);
  assert.equal(cell(0, 2).invalidReason, 'rule');
  assert.equal(cell(1, 1).invalidReason, 'diagonal');
  // 無効マスを × で示さない問題では「02」のように数字を並べて表示する（「2」にならない）
  assert.equal(cell(0, 2).displayValue, '02');
  // 既存の invalidCellPolicy の動作は変わらない
  assert.equal(generateTableOutcomes({ ...cfg, invalidCellRules: undefined }).length, 6);
  assert.equal(generateTableOutcomes({ ...cfg, invalidCellRules: undefined, invalidCellPolicy: 'none' }).length, 9);
});

test('メニュー：3種類と2種類で6通り、3種類・2種類・2種類で12通り', () => {
  const two = menuQuestion({ type: 'tree', difficulty: 2, rng: createRng(4), pools, sizes: [3, 2] });
  assert.equal(two.totalCount, 6);
  const three = menuQuestion({ type: 'tree', difficulty: 3, rng: createRng(4), pools, sizes: [3, 2, 2] });
  assert.equal(three.totalCount, 12);
  const table = menuQuestion({ type: 'table', difficulty: 1, rng: createRng(4), pools, sizes: [3, 2] });
  assert.equal(table.totalCount, 6);
});

test('試合：5チーム10試合・6チーム15試合・指定チームが出る5試合・出ない10試合', () => {
  const rr = (n, cond) => matchQuestion({ difficulty: 3, rng: createRng(2), pools, n, cond });
  assert.equal(rr(5).totalCount, 10);
  assert.equal(rr(6).totalCount, 15);
  const include = rr(6, () => ({ rule: {}, text: 'A', condition: { operation: 'countItem', item: 'A', comparison: 'greaterThanOrEqual', value: 1 }, hint1: 'a', hint2: 'b', explain: '' }));
  assert.equal(include.targetCount, 5);
  const exclude = rr(6, () => ({ rule: {}, text: 'A', condition: { operation: 'countItem', item: 'A', comparison: 'equal', value: 0 }, hint1: 'a', hint2: 'b', explain: '' }));
  assert.equal(exclude.targetCount, 10);
  assert.equal(getQuestion('table-023').targetCount, 10);
});

test('条件判定 itemAt：指定した位置の項目（0始まり）', async () => {
  const { evaluateCondition, validateCondition } = await import('../js/utils/conditions.js');
  const c = { operation: 'itemAt', index: 0, comparison: 'equal', value: 'A' };
  assert.equal(evaluateCondition(c, ['A', 'B']), true);
  assert.equal(evaluateCondition(c, ['B', 'A']), false);
  assert.deepEqual(validateCondition(c), []);
  assert.ok(validateCondition({ operation: 'itemAt', comparison: 'equal', value: 'A' }).length > 0, 'index がない');
  assert.throws(() => evaluateCondition({ ...c, index: 5 }, ['A', 'B']));
  // 問題データの検証で範囲外の index を検出する
  const { validateQuestion } = await import('../js/core/question-validator.js');
  const q = getQuestion('tree-012');
  q.condition = { operation: 'itemAt', index: 2, comparison: 'equal', value: '1' };
  assert.ok(validateQuestion(q).some((e) => e.includes('itemAt')));
});
