import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getQuestion } from './helpers.js';
import { computeTreeLayout } from '../js/builders/tree-layout.js';
import {
  addNode, canAddChild, canRemoveNode, countNodes, createEmptyTree, createTreeFromOutcomes, createTreeFromSpec,
  getDescendantIds, removeNode, ROOT_ID, traverse, updateNode, getChoiceStates,
} from '../js/builders/tree-builder.js';
import { HistoryManager } from '../js/core/history-manager.js';
import { TREE_LIMITS } from '../js/config.js';

const OPTIONS = { nodeWidth: 52, resultWidth: 70 };

function assertNoOverlap(state, layout) {
  const { nodeHeight, nodeWidth } = layout;
  const byDepth = new Map();
  for (const id of traverse(state)) {
    const p = layout.nodes[id];
    assert.ok(p, `座標がない: ${id}`);
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
    if (!byDepth.has(p.depth)) byDepth.set(p.depth, []);
    byDepth.get(p.depth).push(p);
  }
  for (const list of byDepth.values()) {
    const ys = list.map((p) => p.y).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i += 1) {
      assert.ok(ys[i] - ys[i - 1] >= nodeHeight + 8, `同じ階層のノードが近すぎる: ${ys[i - 1]}, ${ys[i]}`);
    }
  }
  // 「＋」ボタン（タップ領域）がどのノードとも重ならない
  const hit = layout.constants.plusHitRadius;
  for (const b of Object.values(layout.branches)) {
    for (const p of Object.values(layout.nodes)) {
      if (p.depth === 0) continue;
      const dx = Math.abs(b.x - p.x);
      const dy = Math.abs(b.y - p.y);
      assert.ok(dx >= nodeWidth / 2 + hit || dy >= nodeHeight / 2 + hit, '＋ボタンがノードと重なる');
    }
  }
  // 同じ階層の「＋」ボタン同士・結果ラベル同士が重ならない
  const plusYs = Object.values(layout.branches).map((b) => `${b.x}:${b.y}`);
  assert.equal(new Set(plusYs).size, plusYs.length);
  const resultYs = Object.values(layout.results).map((r) => r.y).sort((a, b) => a - b);
  for (let i = 1; i < resultYs.length; i += 1) {
    assert.ok(resultYs[i] - resultYs[i - 1] >= layout.constants.resultHeight);
  }
  // 全要素が描画領域内に収まる
  for (const p of Object.values(layout.nodes)) {
    assert.ok(p.y - nodeHeight / 2 >= 0 && p.y + nodeHeight / 2 <= layout.height);
  }
  for (const r of Object.values(layout.results)) assert.ok(r.x + r.width <= layout.width);
}

test('2階層の樹形図を描画できる', () => {
  const q = getQuestion('tree-001');
  const state = createTreeFromOutcomes(q.correctOutcomes, 2);
  const layout = computeTreeLayout(state, OPTIONS);
  assertNoOverlap(state, layout);
  assert.equal(Object.keys(layout.results).length, 6);
  // 親は最上段と最下段の子の中央
  for (const id of traverse(state)) {
    const children = state.nodes[id].children;
    if (!children.length) continue;
    const ys = children.map((c) => layout.nodes[c].y);
    assert.equal(layout.nodes[id].y, (ys[0] + ys[ys.length - 1]) / 2);
  }
  // 同じ階層は同じX座標
  const depth1X = state.nodes.root.children.map((id) => layout.nodes[id].x);
  assert.equal(new Set(depth1X).size, 1);
});

test('3階層の樹形図を描画できる', () => {
  const q = getQuestion('tree-008');
  const state = createTreeFromOutcomes(q.correctOutcomes, 3);
  const layout = computeTreeLayout(state, OPTIONS);
  assertNoOverlap(state, layout);
  assert.equal(layout.columns.length, 3);
});

test('24通りの結果を持つ樹形図でもノードが重ならない', () => {
  const q = getQuestion('tree-013');
  const state = createTreeFromOutcomes(q.correctOutcomes, 3);
  assert.equal(countNodes(state), 4 + 12 + 24);
  const layout = computeTreeLayout(state, OPTIONS);
  assertNoOverlap(state, layout);
  assert.equal(Object.keys(layout.results).length, 24);
});

test('幅の狭い画面向けの詰めたレイアウトでも重ならない', () => {
  const q = getQuestion('tree-015');
  const state = createTreeFromOutcomes(q.correctOutcomes, 3);
  const layout = computeTreeLayout(state, { ...OPTIONS, layout: { paddingLeft: 8, branchGap: 24, childGap: 34 } });
  assertNoOverlap(state, layout);
});

test('未完成の枝があっても描画が破綻しない', () => {
  const state = createEmptyTree(3);
  const a = addNode(state, ROOT_ID, 'A').nodeId;
  addNode(state, ROOT_ID, 'B');
  const ab = addNode(state, a, 'B').nodeId;
  addNode(state, ab, 'C');
  addNode(state, a, 'C'); // 未完成
  const layout = computeTreeLayout(state, OPTIONS);
  assertNoOverlap(state, layout);
  // 未完成の枝の終点にもスペースを確保（葉の数 = 3）
  const leafYs = traverse(state).filter((id) => state.nodes[id].children.length === 0).map((id) => layout.nodes[id].y);
  assert.equal(new Set(leafYs).size, 3);
  // ルートのみでも描画できる
  const empty = computeTreeLayout(createEmptyTree(2), OPTIONS);
  assert.ok(empty.width > 0 && empty.height > 0);
});

test('ノード追加の前後で列のX座標が変わらない（視点維持のため）', () => {
  const state = createEmptyTree(2);
  const before = computeTreeLayout(state, OPTIONS);
  const a = addNode(state, ROOT_ID, 'A').nodeId;
  addNode(state, a, 'B');
  const after = computeTreeLayout(state, OPTIONS);
  assert.deepEqual(before.columns, after.columns);
  assert.equal(before.width, after.width);
});

test('親ノードを削除すると子孫ノードも削除される／取り消しで子孫を含めて復元', () => {
  const state = createEmptyTree(3);
  const history = new HistoryManager();
  const a = addNode(state, ROOT_ID, 'A').nodeId;
  const ab = addNode(state, a, 'B').nodeId;
  addNode(state, ab, 'C');
  addNode(state, a, 'C');
  assert.equal(getDescendantIds(state, a).length, 3);

  history.push(state);
  const result = removeNode(state, a);
  assert.equal(result.ok, true);
  assert.equal(result.removedIds.length, 4);
  assert.equal(countNodes(state), 0);

  const restored = history.undo();
  assert.equal(countNodes(restored), 4);
  assert.deepEqual(restored.nodes[a].children.length, 2);
});

test('固定ノード・固定ノードを子孫に持つノードは削除できない', () => {
  const q = getQuestion('tree-001');
  const state = createTreeFromSpec(q.treeConfig.initialTree, 2);
  const fixedA = state.nodes.root.children[0];
  assert.equal(canRemoveNode(state, fixedA).ok, false);
  assert.equal(removeNode(state, fixedA).ok, false);
  assert.equal(updateNode(state, fixedA, 'B'), false);
  assert.equal(canRemoveNode(state, ROOT_ID).ok, false);

  const q2 = getQuestion('tree-002');
  const s2 = createTreeFromSpec(q2.treeConfig.initialTree, 2);
  const blankParent = s2.nodes.root.children[2]; // 空欄（固定の子 2 を持つ）
  assert.equal(canRemoveNode(s2, blankParent).reason, 'fixed-descendant');
});

test('ノード数・子の数・階層の上限に到達すると追加が制限される', () => {
  const state = createEmptyTree(3);
  const limits = { ...TREE_LIMITS, maxTotalNodes: 5 };
  for (let i = 0; i < 5; i += 1) assert.equal(addNode(state, ROOT_ID, `X${i}`, limits).ok, true);
  const r = addNode(state, ROOT_ID, 'Y', limits);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'max-nodes');

  const s2 = createEmptyTree(2);
  for (let i = 0; i < TREE_LIMITS.maxChildrenPerNode; i += 1) addNode(s2, ROOT_ID, `X${i}`);
  assert.equal(canAddChild(s2, ROOT_ID).reason, 'max-children');

  const s3 = createEmptyTree(1);
  const leaf = addNode(s3, ROOT_ID, 'A').nodeId;
  assert.equal(canAddChild(s3, leaf).reason, 'max-depth');
});

test('★の選択肢制限：使用済み・同じ親の下の重複を選べない', () => {
  const q = getQuestion('tree-001');
  const state = createTreeFromSpec(q.treeConfig.initialTree, 2);
  const a = state.nodes.root.children[0];
  const blank = state.nodes[a].children[1];
  const choices = getChoiceStates(state, q.treeConfig, { nodeId: blank });
  const enabled = choices.filter((c) => !c.disabled).map((c) => c.itemId);
  assert.deepEqual(enabled, ['C']);
  // B の下の空欄は A と C の2択
  const b = state.nodes.root.children[1];
  const bChoices = getChoiceStates(state, q.treeConfig, { nodeId: state.nodes[b].children[0] });
  assert.deepEqual(bChoices.filter((c) => !c.disabled).map((c) => c.itemId), ['A', 'C']);
  // ★★（制限なし）ではすべて選べる
  const q6 = getQuestion('tree-006');
  const s6 = createTreeFromSpec(q6.treeConfig.initialTree, 3);
  const free = getChoiceStates(s6, q6.treeConfig, { parentId: s6.nodes.root.children[0] });
  assert.equal(free.every((c) => !c.disabled), true);
});
