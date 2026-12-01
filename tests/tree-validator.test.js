import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getQuestion } from './helpers.js';
import { validateTree, validateTreeSelection } from '../js/core/answer-validator.js';
import {
  addNode, createEmptyTree, createTreeFromOutcomes, createTreeFromSpec, getCompletedOutcomes, ROOT_ID,
} from '../js/builders/tree-builder.js';
import { buildIncorrectFeedback } from '../js/ui/feedback.js';

const q001 = getQuestion('tree-001'); // A,B,C から2枚を並べる（6通り）
const ALL_001 = [['A', 'B'], ['A', 'C'], ['B', 'A'], ['B', 'C'], ['C', 'A'], ['C', 'B']];

function treeOf(outcomes, depth = 2) {
  return createTreeFromOutcomes(outcomes, depth, { fixed: false });
}

function types(result) {
  return result.errors.map((e) => e.type).sort();
}

test('正しい樹形図を作成 → 正解', () => {
  const r = validateTree(treeOf(ALL_001), q001);
  assert.equal(r.isCorrect, true);
  assert.deepEqual(r.errors, []);
});

test('兄弟ノードの順序だけが異なる → 正解', () => {
  const reordered = [['C', 'B'], ['C', 'A'], ['A', 'C'], ['A', 'B'], ['B', 'C'], ['B', 'A']];
  const r = validateTree(treeOf(reordered), q001);
  assert.equal(r.isCorrect, true);
});

test('必要な枝が1本不足 → 不正解（missing-outcome 1件）', () => {
  const tree = treeOf(ALL_001.filter((o) => o.join('') !== 'BC'));
  const r = validateTree(tree, q001);
  assert.equal(r.isCorrect, false);
  assert.equal(r.summary.missingCount, 1);
  assert.deepEqual(r.errors.find((e) => e.type === 'missing-outcome').path, ['B', 'C']);
});

test('必要な枝が複数不足 → 不正解', () => {
  const tree = treeOf([['A', 'B'], ['B', 'A'], ['C', 'A']]);
  const r = validateTree(tree, q001);
  assert.equal(r.isCorrect, false);
  assert.equal(r.summary.missingCount, 3);
});

test('存在しない枝を追加 → 不正解（extra-outcome）', () => {
  // 正解経路が AB, BA だけの問題で AC を作った場合
  const q = structuredClone(q001);
  q.correctOutcomes = [['A', 'B'], ['B', 'A']];
  const r = validateTree(treeOf([['A', 'B'], ['A', 'C'], ['B', 'A']]), q);
  assert.equal(r.isCorrect, false);
  assert.deepEqual(types(r), ['extra-outcome']);
  assert.equal(r.summary.extraCount, 1);
});

test('同じ結果を重複して作成 → 不正解（duplicate-outcome）', () => {
  const tree = treeOf(ALL_001);
  // ルートの下にもう1つ A → B を作る
  const a2 = addNode(tree, ROOT_ID, 'A').nodeId;
  addNode(tree, a2, 'B');
  const r = validateTree(tree, q001);
  assert.equal(r.isCorrect, false);
  assert.ok(types(r).includes('duplicate-outcome'));
  assert.ok(types(r).includes('duplicate-sibling'));
  assert.equal(r.summary.duplicateCount, 1);
});

test('同じ親の下に重複ノードが存在 → 不正解（duplicate-sibling）', () => {
  const tree = treeOf(ALL_001);
  const a = tree.nodes[ROOT_ID].children.find((id) => tree.nodes[id].itemId === 'A');
  addNode(tree, a, 'B');
  const r = validateTree(tree, q001);
  assert.equal(r.isCorrect, false);
  const sib = r.errors.find((e) => e.type === 'duplicate-sibling');
  assert.ok(sib);
  assert.equal(sib.nodeIds.length, 2);
  assert.deepEqual(sib.path, ['A', 'B']);
});

test('同じカードを1経路で2回使用 → 不正解（invalid-reuse、extraとして二重に数えない）', () => {
  const tree = treeOf([['A', 'A'], ['A', 'B'], ['A', 'C'], ['B', 'A'], ['B', 'C'], ['C', 'A'], ['C', 'B']]);
  const r = validateTree(tree, q001);
  assert.equal(r.isCorrect, false);
  assert.deepEqual(types(r), ['invalid-reuse']);
  assert.equal(r.summary.extraCount, 1);
});

test('途中で終わっている枝が存在 → 不正解（incomplete-path）', () => {
  const tree = treeOf(ALL_001);
  addNode(tree, ROOT_ID, 'A'); // 子のない A（ただし兄弟重複にもなる）
  const tree2 = treeOf(ALL_001.filter((o) => o[0] !== 'C'));
  addNode(tree2, ROOT_ID, 'C');
  const r = validateTree(tree2, q001);
  assert.equal(r.isCorrect, false);
  assert.ok(types(r).includes('incomplete-path'));
  assert.equal(r.summary.incompleteCount, 1);
  assert.equal(validateTree(tree, q001).isCorrect, false);
});

test('ルートのみの樹形図 → 不正解（incomplete-path / missing）', () => {
  const r = validateTree(createEmptyTree(2), q001);
  assert.equal(r.isCorrect, false);
  assert.ok(types(r).includes('incomplete-path'));
  assert.equal(r.summary.missingCount, 6);
});

test('未入力の空欄が存在 → 不正解（blank-node）', () => {
  const tree = createTreeFromSpec(q001.treeConfig.initialTree, 2);
  const r = validateTree(tree, q001);
  assert.equal(r.isCorrect, false);
  assert.equal(r.summary.blankCount, 4);
});

test('空欄補充型：空欄を正しく埋めると正解', () => {
  const tree = createTreeFromSpec(q001.treeConfig.initialTree, 2);
  // A→[B, _], B→[_, _], C→[A, _]
  const fill = { A: ['C'], B: ['A', 'C'], C: ['B'] };
  for (const pid of tree.nodes[ROOT_ID].children) {
    const p = tree.nodes[pid];
    const blanks = p.children.filter((cid) => tree.nodes[cid].itemId === null);
    blanks.forEach((cid, i) => { tree.nodes[cid].itemId = fill[p.itemId][i]; });
  }
  assert.equal(validateTree(tree, q001).isCorrect, true);
});

test('先頭が0の整数を作成 → 不正解（invalid-position）', () => {
  const q011 = getQuestion('tree-011');
  const outcomes = [...q011.correctOutcomes, ['0', '1']];
  const r = validateTree(treeOf(outcomes), q011);
  assert.equal(r.isCorrect, false);
  assert.ok(types(r).includes('invalid-position'));
  assert.ok(!types(r).includes('extra-outcome'));
});

test('3けた：先頭が0の枝は不正解、正しい18通りは正解', () => {
  const q015 = getQuestion('tree-015');
  assert.equal(validateTree(treeOf(q015.correctOutcomes, 3), q015).isCorrect, true);
  const r = validateTree(treeOf([...q015.correctOutcomes, ['0', '1', '2']], 3), q015);
  assert.equal(r.isCorrect, false);
  assert.ok(types(r).includes('invalid-position'));
});

test('結果数は正しいが一部の内容が誤っている → 不正解', () => {
  const wrong = [['A', 'B'], ['A', 'C'], ['B', 'A'], ['B', 'C'], ['C', 'A'], ['C', 'C']];
  const r = validateTree(treeOf(wrong), q001);
  assert.equal(r.isCorrect, false);
  assert.equal(getCompletedOutcomes(treeOf(wrong)).length, 6);
  assert.equal(r.summary.missingCount, 1);
  assert.equal(r.summary.extraCount, 1);
});

test('誤答のフィードバック：同じ誤りを二重に数えない', () => {
  const wrong = [['A', 'B'], ['A', 'C'], ['B', 'A'], ['B', 'C'], ['C', 'A'], ['C', 'C']];
  const tree = treeOf(wrong);
  const result = validateTree(tree, q001);
  const fb = buildIncorrectFeedback({
    stepType: 'build-tree', result, incorrectCount: 1, question: q001, tree, labelOf: (x) => x,
  });
  assert.equal(fb.lines[0], '足りない並べ方が1通り、余分な並べ方が1通りあります。');
  assert.ok(fb.lines.includes('同じカードを2回使っていないか確認しよう。'));
  assert.equal(fb.canReveal, false);
  const fb2 = buildIncorrectFeedback({
    stepType: 'build-tree', result, incorrectCount: 2, question: q001, tree, labelOf: (x) => x,
  });
  assert.ok(fb2.focus.treeTopNodeIds.length >= 1);
  assert.ok(fb2.lines.some((l) => l.includes('「C」から伸びる枝')));
  const fb3 = buildIncorrectFeedback({
    stepType: 'build-tree', result, incorrectCount: 3, question: q001, tree, labelOf: (x) => x,
  });
  assert.equal(fb3.canReveal, true);
});

test('3階層：4人から3人を並べる24通り（兄弟順を逆にしても正解）', () => {
  const q013 = getQuestion('tree-013');
  assert.equal(validateTree(treeOf(q013.correctOutcomes, 3), q013).isCorrect, true);
  const reversed = q013.correctOutcomes.slice().reverse();
  assert.equal(validateTree(treeOf(reversed, 3), q013).isCorrect, true);
});

// ---- 条件に合う結果の選択 ----
const q009 = getQuestion('tree-009');

function selectByLabels(tree, labels) {
  const want = new Set(labels);
  tree.selectedOutcomeNodeIds = getCompletedOutcomes(tree)
    .filter((o) => want.has(o.path.join('')))
    .map((o) => o.nodeId);
}

test('条件に合う結果だけをすべて選択 → 正解（選択順は無関係）', () => {
  const tree = treeOf(q009.correctOutcomes);
  selectByLabels(tree, ['32', '12']);
  tree.selectedOutcomeNodeIds.reverse();
  assert.equal(validateTreeSelection(tree, q009.targetOutcomes).isCorrect, true);
});

test('条件に合う結果の選択漏れ → 不正解', () => {
  const tree = treeOf(q009.correctOutcomes);
  selectByLabels(tree, ['12']);
  const r = validateTreeSelection(tree, q009.targetOutcomes);
  assert.equal(r.isCorrect, false);
  assert.equal(r.summary.missingCount, 1);
});

test('条件に合わない結果も選択 → 不正解', () => {
  const tree = treeOf(q009.correctOutcomes);
  selectByLabels(tree, ['12', '32', '13']);
  const r = validateTreeSelection(tree, q009.targetOutcomes);
  assert.equal(r.isCorrect, false);
  assert.equal(r.summary.extraCount, 1);
});

test('選択数0でも判定できる（正解数0なら正解）', () => {
  const tree = treeOf(q009.correctOutcomes);
  assert.equal(validateTreeSelection(tree, []).isCorrect, true);
  assert.equal(validateTreeSelection(tree, q009.targetOutcomes).isCorrect, false);
});
