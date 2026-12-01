/**
 * 樹形図の自動レイアウト（左から右へ伸びる横型）。
 * 解答状態から座標を計算するだけで、状態は変更しない。
 *
 * ・同じ階層のノードは同じX座標
 * ・子を持たないノード（未完成の枝の終点を含む）を上から順に一定間隔で配置
 * ・親ノードのY座標は、最上段と最下段の子の中央
 * ・「＋」ボタンは親ノードと子ノードの間の分岐点に置く
 */
import { ROOT_ID } from './tree-builder.js';

export const TREE_LAYOUT = Object.freeze({
  paddingTop: 52,
  paddingBottom: 28,
  paddingLeft: 16,
  paddingRight: 16,
  rootRadius: 14,
  nodeHeight: 44,
  minNodeWidth: 48,
  leafGap: 58,
  branchGap: 30,
  childGap: 46,
  plusRadius: 15,
  plusHitRadius: 22,
  resultGap: 16,
  resultHeight: 36,
  minResultWidth: 56,
});

/**
 * @param {object} state treeState
 * @param {object} options { nodeWidth, resultWidth }
 */
export function computeTreeLayout(state, options = {}) {
  const L = { ...TREE_LAYOUT, ...(options.layout ?? {}) };
  const nodeWidth = Math.max(L.minNodeWidth, options.nodeWidth ?? L.minNodeWidth);
  const resultWidth = Math.max(L.minResultWidth, options.resultWidth ?? L.minResultWidth);
  const maxDepth = state.maxDepth;

  const rootX = L.paddingLeft + L.rootRadius;
  const firstColumnX = rootX + L.rootRadius + L.branchGap + L.childGap + nodeWidth / 2;
  const columnStep = nodeWidth + L.branchGap + L.childGap;
  const columnX = (depth) => (depth === 0 ? rootX : firstColumnX + (depth - 1) * columnStep);
  const rightEdge = (depth) => (depth === 0 ? rootX + L.rootRadius : columnX(depth) + nodeWidth / 2);
  const branchX = (depth) => rightEdge(depth) + L.branchGap;

  const nodes = {};
  let leafIndex = 0;
  const firstY = L.paddingTop + L.nodeHeight / 2;

  const layoutNode = (nodeId) => {
    const node = state.nodes[nodeId];
    const x = columnX(node.depth);
    if (node.children.length === 0) {
      const y = firstY + leafIndex * L.leafGap;
      leafIndex += 1;
      nodes[nodeId] = { x, y, depth: node.depth };
      return nodes[nodeId];
    }
    const childPositions = node.children.map((childId) => layoutNode(childId));
    const top = childPositions[0].y;
    const bottom = childPositions[childPositions.length - 1].y;
    nodes[nodeId] = { x, y: (top + bottom) / 2, depth: node.depth };
    return nodes[nodeId];
  };
  layoutNode(ROOT_ID);

  const branches = {};
  const results = {};
  for (const [id, pos] of Object.entries(nodes)) {
    const node = state.nodes[id];
    if (node.depth < maxDepth) {
      branches[id] = { x: branchX(node.depth), y: pos.y };
    } else {
      results[id] = {
        x: rightEdge(node.depth) + L.resultGap,
        y: pos.y,
        width: resultWidth,
        height: L.resultHeight,
      };
    }
  }

  const leafCount = Math.max(1, leafIndex);
  const width = Math.ceil(rightEdge(maxDepth) + L.resultGap + resultWidth + L.paddingRight);
  const height = Math.ceil(L.paddingTop + (leafCount - 1) * L.leafGap + L.nodeHeight + L.paddingBottom);
  const columns = [];
  for (let d = 1; d <= maxDepth; d += 1) columns.push({ depth: d, x: columnX(d) });

  return {
    nodes,
    branches,
    results,
    columns,
    width,
    height,
    nodeWidth,
    nodeHeight: L.nodeHeight,
    resultWidth,
    constants: L,
  };
}

/** 部分木（ノードと子孫）を囲む矩形 */
export function getSubtreeBounds(layout, nodeIds, padding = 8) {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const id of nodeIds) {
    const p = layout.nodes[id];
    if (!p) continue;
    const halfW = p.depth === 0 ? layout.constants.rootRadius : layout.nodeWidth / 2;
    minX = Math.min(minX, p.x - halfW);
    maxX = Math.max(maxX, p.x + halfW + (layout.results[id] ? layout.constants.resultGap + layout.resultWidth : 0));
    minY = Math.min(minY, p.y - layout.nodeHeight / 2);
    maxY = Math.max(maxY, p.y + layout.nodeHeight / 2);
  }
  if (minX === Infinity) return null;
  return {
    x: minX - padding, y: minY - padding, width: maxX - minX + padding * 2, height: maxY - minY + padding * 2,
  };
}
