/**
 * 樹形図の解答状態（treeState）を操作する共通関数。
 * 状態はプレーンなオブジェクトで、DOM・SVG・座標情報は含まない。
 *
 * treeState = {
 *   rootId: 'root', maxDepth, nextId,
 *   nodes: { [id]: { id, parentId, depth, itemId, isFixed, children: [] } },
 *   selectedOutcomeNodeIds: []
 * }
 */
import { TREE_LIMITS } from '../config.js';
import { isItemAllowedAtLevel } from '../utils/combinatorics.js';

export const ROOT_ID = 'root';

export const ADD_BLOCK_REASONS = Object.freeze({
  'not-found': '枝を追加するノードが見つかりません。',
  'max-depth': 'これ以上右へ枝をのばすことはできません（最後の階層です）。',
  'max-children': `1つのノードから出せる枝は${TREE_LIMITS.maxChildrenPerNode}本までです。`,
  'max-nodes': `樹形図のノードは${TREE_LIMITS.maxTotalNodes}個までです。余分な枝を消してから追加しよう。`,
  'blank-parent': '空欄のノードには枝を追加できません。先に内容を選ぼう。',
});

export function createEmptyTree(maxDepth) {
  return {
    rootId: ROOT_ID,
    maxDepth,
    nextId: 1,
    nodes: {
      [ROOT_ID]: {
        id: ROOT_ID, parentId: null, depth: 0, itemId: null, isFixed: true, children: [],
      },
    },
    selectedOutcomeNodeIds: [],
  };
}

function insertNode(state, parentId, itemId, isFixed) {
  const parent = state.nodes[parentId];
  const id = `node-${state.nextId}`;
  state.nextId += 1;
  state.nodes[id] = {
    id,
    parentId,
    depth: parent.depth + 1,
    itemId: itemId ?? null,
    isFixed: Boolean(isFixed),
    children: [],
  };
  parent.children.push(id);
  return id;
}

/**
 * 問題データの initialTree（入れ子の配列）から内部データ構造を作る。
 * [{ itemId, fixed, children: [...] }]
 */
export function createTreeFromSpec(initialTree = [], maxDepth) {
  const state = createEmptyTree(maxDepth);
  const walk = (specs, parentId) => {
    for (const spec of specs ?? []) {
      const id = insertNode(state, parentId, spec.itemId ?? null, spec.fixed);
      walk(spec.children, id);
    }
  };
  walk(initialTree, ROOT_ID);
  return state;
}

/** 経路の一覧から樹形図を作る（正解の表示・解説用） */
export function createTreeFromOutcomes(outcomes, maxDepth, { fixed = true } = {}) {
  const state = createEmptyTree(maxDepth);
  for (const outcome of outcomes) {
    let parentId = ROOT_ID;
    for (const itemId of outcome) {
      const existing = state.nodes[parentId].children
        .find((cid) => state.nodes[cid].itemId === itemId);
      parentId = existing ?? insertNode(state, parentId, itemId, fixed);
    }
  }
  return state;
}

export function countNodes(state) {
  return Object.keys(state.nodes).length - 1;
}

export function getChildren(state, nodeId) {
  return (state.nodes[nodeId]?.children ?? []).map((id) => state.nodes[id]);
}

/** 深さ優先（前順）で全ノードIDを返す */
export function traverse(state, startId = ROOT_ID) {
  const order = [];
  const walk = (id) => {
    order.push(id);
    for (const cid of state.nodes[id].children) walk(cid);
  };
  if (state.nodes[startId]) walk(startId);
  return order;
}

export function getDescendantIds(state, nodeId) {
  return traverse(state, nodeId).slice(1);
}

/** ルートを除いた祖先ID（浅い順）。自分自身は含まない */
export function getAncestorIds(state, nodeId) {
  const result = [];
  let current = state.nodes[nodeId];
  while (current && current.parentId && current.parentId !== ROOT_ID) {
    result.unshift(current.parentId);
    current = state.nodes[current.parentId];
  }
  return result;
}

/** 第1階層の祖先（自分が第1階層なら自分） */
export function getTopAncestorId(state, nodeId) {
  if (nodeId === ROOT_ID) return null;
  const ancestors = getAncestorIds(state, nodeId);
  return ancestors.length ? ancestors[0] : nodeId;
}

/** ルートからそのノードまでの項目IDの並び */
export function getNodePath(state, nodeId) {
  if (nodeId === ROOT_ID) return [];
  return [...getAncestorIds(state, nodeId), nodeId].map((id) => state.nodes[id].itemId);
}

export function getLeafNodes(state) {
  return traverse(state).filter((id) => state.nodes[id].children.length === 0);
}

/** 最終階層まで到達し、途中に空欄がない経路 */
export function getCompletedOutcomes(state) {
  return getLeafNodes(state)
    .filter((id) => state.nodes[id].depth === state.maxDepth)
    .map((id) => ({ nodeId: id, path: getNodePath(state, id) }))
    .filter(({ path }) => path.every((itemId) => itemId !== null));
}

/** 最終階層に到達していない枝 */
export function getIncompletePaths(state) {
  return getLeafNodes(state)
    .filter((id) => state.nodes[id].depth < state.maxDepth)
    .map((id) => ({ nodeId: id, path: getNodePath(state, id) }));
}

export function getBlankNodeIds(state) {
  return traverse(state).filter((id) => id !== ROOT_ID && state.nodes[id].itemId === null);
}

export function canAddChild(state, parentId, limits = TREE_LIMITS) {
  const parent = state.nodes[parentId];
  if (!parent) return { ok: false, reason: 'not-found' };
  if (parentId !== ROOT_ID && parent.itemId === null) return { ok: false, reason: 'blank-parent' };
  if (parent.depth >= state.maxDepth || parent.depth >= limits.maxDepth) {
    return { ok: false, reason: 'max-depth' };
  }
  if (parent.children.length >= limits.maxChildrenPerNode) return { ok: false, reason: 'max-children' };
  if (countNodes(state) >= limits.maxTotalNodes) return { ok: false, reason: 'max-nodes' };
  return { ok: true };
}

export function addNode(state, parentId, itemId, limits = TREE_LIMITS) {
  const check = canAddChild(state, parentId, limits);
  if (!check.ok) return check;
  const nodeId = insertNode(state, parentId, itemId, false);
  return { ok: true, nodeId };
}

export function canEditNode(state, nodeId) {
  const node = state.nodes[nodeId];
  return Boolean(node && nodeId !== ROOT_ID && !node.isFixed);
}

export function updateNode(state, nodeId, itemId) {
  if (!canEditNode(state, nodeId)) return false;
  state.nodes[nodeId].itemId = itemId;
  return true;
}

export function canRemoveNode(state, nodeId) {
  if (!canEditNode(state, nodeId)) return { ok: false, reason: 'fixed' };
  const hasFixedDescendant = getDescendantIds(state, nodeId).some((id) => state.nodes[id].isFixed);
  if (hasFixedDescendant) return { ok: false, reason: 'fixed-descendant' };
  return { ok: true };
}

/** ノードとその子孫をすべて削除する */
export function removeNode(state, nodeId) {
  const check = canRemoveNode(state, nodeId);
  if (!check.ok) return check;
  const removedIds = [nodeId, ...getDescendantIds(state, nodeId)];
  const parent = state.nodes[state.nodes[nodeId].parentId];
  parent.children = parent.children.filter((id) => id !== nodeId);
  for (const id of removedIds) delete state.nodes[id];
  state.selectedOutcomeNodeIds = state.selectedOutcomeNodeIds.filter((id) => !removedIds.includes(id));
  return { ok: true, removedIds };
}

export function toggleOutcomeSelection(state, leafId) {
  const node = state.nodes[leafId];
  if (!node || node.children.length > 0 || node.depth !== state.maxDepth) return false;
  const list = state.selectedOutcomeNodeIds;
  const index = list.indexOf(leafId);
  if (index >= 0) list.splice(index, 1);
  else list.push(leafId);
  return true;
}

/** 選択された結果へ至るすべてのノードID（経路の強調表示用） */
export function getSelectedPathNodeIds(state) {
  const set = new Set();
  for (const leafId of state.selectedOutcomeNodeIds) {
    if (!state.nodes[leafId]) continue;
    set.add(leafId);
    for (const id of getAncestorIds(state, leafId)) set.add(id);
  }
  return set;
}

/**
 * 選択パネルに表示する選択肢と、選択可否。
 * target: { nodeId } … 既存ノードの内容を入力・変更する場合
 *         { parentId } … 新しい子ノードを追加する場合
 * ★（入門）の問題では restrictInvalidChoices / restrictDuplicateSiblings により
 * 明らかに選べない選択肢を無効にできる。
 */
export function getChoiceStates(state, treeConfig, target) {
  const parentId = target.nodeId ? state.nodes[target.nodeId].parentId : target.parentId;
  const parent = state.nodes[parentId];
  const levelIndex = parent.depth; // 子ノードの階層（0始まり）
  const choices = treeConfig.choicesByLevel[levelIndex] ?? [];
  const ancestorItems = getNodePath(state, parentId).filter((x) => x !== null);
  const siblingItems = parent.children
    .filter((cid) => cid !== target.nodeId)
    .map((cid) => state.nodes[cid].itemId)
    .filter((x) => x !== null);

  return choices.map((itemId) => {
    let disabledReason = null;
    if (treeConfig.restrictInvalidChoices) {
      if (!treeConfig.allowReuse && ancestorItems.includes(itemId)) disabledReason = 'used';
      else if (!isItemAllowedAtLevel(treeConfig, levelIndex, itemId)) disabledReason = 'position';
    }
    if (!disabledReason && treeConfig.restrictDuplicateSiblings && siblingItems.includes(itemId)) {
      disabledReason = 'sibling';
    }
    return { itemId, disabled: Boolean(disabledReason), reason: disabledReason };
  });
}
