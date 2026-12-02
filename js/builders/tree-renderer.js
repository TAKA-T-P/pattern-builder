/**
 * 樹形図の SVG 描画。
 * 解答状態（treeState）と表示オプションから毎回描き直す。状態の正本は持たない。
 * スクロール位置はコンテナ要素を作り直さないことで維持し、
 * 操作中のノードがずれた分だけスクロール量を補正して視点を保つ。
 */
import { computeTreeLayout, getSubtreeBounds } from './tree-layout.js';
import {
  ROOT_ID, getDescendantIds, getNodePath, traverse,
} from './tree-builder.js';
import {
  estimateTextWidth, h, s, clearElement,
} from '../utils/helpers.js';
import { clampFitScale } from '../ui/zoom-control.js';

const NODE_FONT = 18;
const RESULT_FONT = 16;
const COMPACT_LAYOUT = Object.freeze({ paddingLeft: 8, branchGap: 24, childGap: 34 });

export function measureTree(items, treeConfig) {
  const labels = treeConfig.choicesByLevel.flat().map((id) => items[id]?.label ?? id);
  const nodeWidth = Math.ceil(Math.max(...labels.map((l) => estimateTextWidth(l, NODE_FONT)), 18) + 24);
  // 結果ラベルの最大幅（各階層で最も長いラベルの合計）
  const joiner = treeConfig.resultJoiner ?? '';
  const longest = treeConfig.choicesByLevel
    .map((choices) => choices.map((id) => items[id]?.label ?? id)
      .reduce((a, b) => (estimateTextWidth(a) >= estimateTextWidth(b) ? a : b), ''))
    .join(joiner);
  const resultWidth = Math.ceil(estimateTextWidth(longest, RESULT_FONT) + 40);
  return { nodeWidth, resultWidth };
}

/** 枝の追加先に表示する空欄の枠（描画だけに使う仮のノード。解答状態には入れない） */
export const GHOST_ID = '__ghost__';

function withGhost(state, parentId) {
  const parent = parentId && state.nodes[parentId];
  if (!parent || parent.depth >= state.maxDepth) return state;
  const ghost = {
    id: GHOST_ID, parentId, depth: parent.depth + 1, itemId: null, isFixed: false, isGhost: true, children: [],
  };
  return {
    ...state,
    nodes: { ...state.nodes, [parentId]: { ...parent, children: [...parent.children, GHOST_ID] }, [GHOST_ID]: ghost },
  };
}

export function formatOutcome(path, items, joiner = '') {
  return path.map((id) => (id === null ? '？' : items[id]?.label ?? id)).join(joiner);
}

/** 経路（項目IDの並び）に一致する既存ノードを探す */
export function findNodesByPaths(state, paths) {
  const result = new Set();
  for (const path of paths ?? []) {
    let current = ROOT_ID;
    for (const itemId of path) {
      const next = state.nodes[current].children.find((cid) => state.nodes[cid].itemId === itemId);
      if (!next) break;
      result.add(next);
      current = next;
    }
  }
  return result;
}

export class TreeView {
  /**
   * @param {HTMLElement} viewport スクロールするコンテナ
   * @param {object} handlers { onNodeTap, onPlusTap, onOutcomeTap }
   */
  constructor(viewport, handlers = {}) {
    this.viewport = viewport;
    this.handlers = handlers;
    this.layout = null;
    this.svg = null;
    viewport.addEventListener('click', (e) => this.handleActivate(e));
    viewport.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        if (e.target.closest?.('[data-action]')) {
          e.preventDefault();
          this.handleActivate(e);
        }
      }
    });
  }

  handleActivate(event) {
    if (this.options?.mode === 'readonly') return;
    const target = event.target.closest?.('[data-action]');
    if (!target || !this.viewport.contains(target)) return;
    const { action, id } = target.dataset;
    if (action === 'node') this.handlers.onNodeTap?.(id);
    else if (action === 'plus') this.handlers.onPlusTap?.(id);
    else if (action === 'outcome') this.handlers.onOutcomeTap?.(id);
  }

  /**
   * 縮小したとき、階層の見出し（1枚目・2枚目…）と最初のノードが重ならないように図の上に足す余白（画面上のpx）。
   * 見出しを表示しない倍率（40%未満）では余白を足さない（全体表示で図をできるだけ大きくするため）。
   */
  topOffset(scale, layout = this.layout) {
    return Math.max(0, headerSpace(scale) - layout.constants.paddingTop * scale);
  }

  /** 作業エリアに全体が収まる倍率（上の余白も含めて収まるように、数回くり返して求める） */
  fitScale(layout) {
    const W = this.viewport.clientWidth - 8;
    const H = this.viewport.clientHeight - 4;
    if (W <= 0 || H <= 0) return 1;
    const byWidth = W / layout.width;
    let scale = Math.min(byWidth, H / layout.height);
    for (let i = 0; i < 4; i += 1) {
      scale = Math.min(byWidth, (H - this.topOffset(scale, layout)) / layout.height);
    }
    return clampFitScale(scale);
  }

  /**
   * @param {object} state treeState
   * @param {object} o 表示オプション
   *   items, treeConfig, mode ('fill'|'free'|'select'|'readonly'),
   *   activeNodeId, activeParentId, anchorId, focusTopIds, deletePreviewId,
   *   hintNodeIds(Set), zoom({level, fit}), blockedPlusIds(Set), ariaLabel,
   *   ghostParentId（枝の追加先。そこに空欄の枠を表示する）
   */
  render(answerState, o) {
    this.options = o;
    const state = withGhost(answerState, o.ghostParentId);
    const items = o.items;
    const cfg = o.treeConfig;
    const { nodeWidth, resultWidth } = measureTree(items, cfg);
    const previousLayout = this.layout;
    const oldScale = this.scale ?? 1;
    // 幅の狭い画面では枝の間隔を詰める（「＋」のタップ領域44pxは維持）
    const compact = this.viewport.clientWidth > 0 && this.viewport.clientWidth < 560;
    const layout = computeTreeLayout(state, {
      nodeWidth, resultWidth, layout: compact ? COMPACT_LAYOUT : undefined,
    });
    this.layout = layout;
    const zoom = o.zoom ?? { level: 1, fit: false };
    const scale = zoom.fit ? this.fitScale(layout) : zoom.level;
    this.scale = scale;

    // 視点維持：アンカーノードの以前の位置を記録
    const anchorId = o.anchorId;
    const oldAnchor = anchorId && previousLayout?.nodes[anchorId];
    const oldScrollTop = this.viewport.scrollTop;
    const oldScrollLeft = this.viewport.scrollLeft;
    const cw = this.viewport.clientWidth;
    const ch = this.viewport.clientHeight;

    const svg = this.buildSvg(state, layout, { ...o, hideColumnLabels: true, scale });
    clearElement(this.viewport);
    this.viewport.append(buildStickyHeaders(layout, cfg, scale));
    this.viewport.append(svg);
    this.svg = svg;

    const newAnchor = anchorId && layout.nodes[anchorId];
    const scaleChanged = Math.abs(scale - oldScale) > 0.0001;
    if (oldAnchor && newAnchor && previousLayout) {
      // 操作中のノードが画面上の同じ位置に来るようにする
      const screenY = oldAnchor.y * oldScale + this.topOffset(oldScale, previousLayout) - oldScrollTop;
      this.viewport.scrollTop = newAnchor.y * scale + this.topOffset(scale) - screenY;
      this.viewport.scrollLeft = scaleChanged
        ? newAnchor.x * scale - (oldAnchor.x * oldScale - oldScrollLeft)
        : oldScrollLeft;
    } else if (scaleChanged && previousLayout) {
      // 倍率を変えたときは、表示していた範囲の中央を保つ
      const cx = (oldScrollLeft + cw / 2) / oldScale;
      const cy = (oldScrollTop + ch / 2 - this.topOffset(oldScale, previousLayout)) / oldScale;
      this.viewport.scrollLeft = cx * scale - cw / 2;
      this.viewport.scrollTop = cy * scale + this.topOffset(scale) - ch / 2;
    } else {
      this.viewport.scrollLeft = oldScrollLeft;
      this.viewport.scrollTop = oldScrollTop;
    }
  }

  /** ノードが表示領域に入るようにスクロールする */
  ensureVisible(nodeId, { margin = 60 } = {}) {
    const p = this.layout?.nodes[nodeId];
    if (!p) return;
    const sc = this.scale ?? 1;
    const vp = this.viewport;
    const y = p.y * sc + this.topOffset(sc);
    const m = Math.max(30, margin * sc);
    const top = y - m;
    const bottom = y + m;
    if (top < vp.scrollTop) vp.scrollTop = Math.max(0, top);
    else if (bottom > vp.scrollTop + vp.clientHeight) vp.scrollTop = bottom - vp.clientHeight;
    const nw = this.layout.nodeWidth * sc;
    const left = p.x * sc - nw;
    const right = p.x * sc + nw * 1.5 + 60 * sc;
    if (left < vp.scrollLeft) vp.scrollLeft = Math.max(0, left);
    else if (right > vp.scrollLeft + vp.clientWidth) vp.scrollLeft = right - vp.clientWidth;
  }

  buildSvg(state, layout, o) {
    const items = o.items;
    const cfg = o.treeConfig;
    const mode = o.mode;
    const interactive = mode !== 'readonly';
    const scale = o.scale ?? 1;
    const L = layout.constants;
    const w = layout.nodeWidth;
    const hh = layout.nodeHeight / 2;
    const selectedLeaves = new Set(state.selectedOutcomeNodeIds);
    const selectedPath = new Set();
    for (const leafId of selectedLeaves) {
      let cur = state.nodes[leafId];
      while (cur && cur.id !== ROOT_ID) {
        selectedPath.add(cur.id);
        cur = state.nodes[cur.parentId];
      }
    }

    const svg = s('svg', {
      class: ['tree-svg', `tree-svg--${mode}`].join(' '),
      xmlns: 'http://www.w3.org/2000/svg',
      role: 'group',
      'aria-label': o.ariaLabel ?? '樹形図',
      viewBox: `0 0 ${layout.width} ${layout.height}`,
      width: Math.round(layout.width * scale),
      height: Math.round(layout.height * scale),
      preserveAspectRatio: 'xMidYMin meet',
    });
    svg.dataset.scale = String(scale);
    // 縮小しても見出し（1枚目・2枚目…）と最初のノードが重ならないよう、上の余白を画面上で保つ
    const offset = Math.max(0, headerSpace(scale) - L.paddingTop * scale);
    if (offset > 0) svg.style.marginTop = `${offset}px`;
    // 縮小時も「＋」を押しやすいよう、当たり判定を少し広げる（ノードと重ならない範囲）
    const plusHit = Math.min(L.plusHitRadius / Math.min(scale, 1), Math.max(L.plusHitRadius, L.branchGap - 2));

    // 階層ごとの帯と見出し
    const bands = s('g', { class: 'tree-columns', 'aria-hidden': 'true' });
    layout.columns.forEach((col, i) => {
      bands.append(s('rect', {
        class: `tree-column ${i % 2 ? 'is-odd' : ''}`,
        x: col.x - w / 2 - 10, y: 4, width: w + 20, height: layout.height - 8, rx: 12,
      }));
      if (!o.hideColumnLabels) {
        bands.append(s('text', { class: 'tree-column__label', x: col.x, y: 28, 'text-anchor': 'middle' },
          cfg.levelLabels?.[col.depth - 1] ?? `${col.depth}`));
      }
    });
    const lastCol = layout.columns[layout.columns.length - 1];
    if (lastCol && !o.hideColumnLabels) {
      bands.append(s('text', {
        class: 'tree-column__label is-result', x: lastCol.x + w / 2 + L.resultGap + 4, y: 28,
      }, '結果'));
    }
    svg.append(bands);

    // 誤りのある範囲（2回目の不正解）・削除範囲の強調
    const overlays = s('g', { class: 'tree-overlays', 'aria-hidden': 'true' });
    for (const topId of o.focusTopIds ?? []) {
      if (!state.nodes[topId]) continue;
      const b = getSubtreeBounds(layout, [topId, ...getDescendantIds(state, topId)], 10);
      if (b) overlays.append(s('rect', { class: 'tree-focus', ...b, rx: 14 }));
    }
    if (o.deletePreviewId && state.nodes[o.deletePreviewId]) {
      const ids = [o.deletePreviewId, ...getDescendantIds(state, o.deletePreviewId)];
      const b = getSubtreeBounds(layout, ids, 6);
      if (b) overlays.append(s('rect', { class: 'tree-delete-preview', ...b, rx: 12 }));
    }
    svg.append(overlays);

    // 枝
    const edges = s('g', { class: 'tree-edges', 'aria-hidden': 'true' });
    const showPlus = interactive && mode === 'free';
    for (const id of traverse(state)) {
      const node = state.nodes[id];
      const p = layout.nodes[id];
      const branch = layout.branches[id];
      if (!branch) continue;
      const startX = id === ROOT_ID ? p.x + L.rootRadius : p.x + w / 2;
      const hasChildren = node.children.length > 0;
      const canGrow = id === ROOT_ID || node.itemId !== null;
      if (hasChildren || (showPlus && canGrow)) {
        const anySelected = node.children.some((cid) => selectedPath.has(cid));
        edges.append(s('line', {
          class: `tree-edge ${hasChildren ? '' : 'is-stub'} ${anySelected ? 'is-selected' : ''}`,
          x1: startX, y1: p.y, x2: branch.x, y2: branch.y,
        }));
      }
      for (const cid of node.children) {
        const c = layout.nodes[cid];
        edges.append(s('line', {
          class: `tree-edge ${selectedPath.has(cid) ? 'is-selected' : ''} ${cid === GHOST_ID ? 'is-ghost' : ''}`,
          x1: branch.x, y1: branch.y, x2: c.x - w / 2, y2: c.y,
        }));
      }
    }
    svg.append(edges);

    // ノード
    const nodesGroup = s('g', { class: 'tree-nodes' });
    for (const id of traverse(state)) {
      const node = state.nodes[id];
      const p = layout.nodes[id];
      if (id === ROOT_ID) {
        const rootActive = o.activeParentId === ROOT_ID;
        const g = s('g', {
          class: `tree-root ${rootActive ? 'is-active-parent' : ''}`,
          transform: `translate(${p.x} ${p.y})`,
          ...(showPlus ? { dataset: { action: 'node', id }, tabindex: -1 } : {}),
        });
        g.append(s('circle', { r: L.rootRadius }));
        g.append(s('text', { class: 'tree-root__label', y: L.rootRadius + 16, 'text-anchor': 'middle' }, 'スタート'));
        nodesGroup.append(g);
        continue;
      }
      if (node.isGhost) {
        // 追加される場所を示す空欄の枠（タップの対象にはしない）
        const g = s('g', { class: 'tree-node is-ghost', transform: `translate(${p.x} ${p.y})`, 'aria-hidden': 'true' });
        g.append(s('rect', {
          class: 'tree-node__box', x: -w / 2, y: -hh, width: w, height: layout.nodeHeight, rx: 10,
        }));
        g.append(s('text', {
          class: 'tree-node__label', y: 1, 'text-anchor': 'middle', 'dominant-baseline': 'central',
        }, '？'));
        nodesGroup.append(g);
        continue;
      }
      const item = items[node.itemId];
      const isBlank = node.itemId === null;
      const editable = !node.isFixed;
      const classes = ['tree-node'];
      if (node.isFixed) classes.push('is-fixed');
      if (isBlank) classes.push('is-blank');
      if (editable) classes.push('is-editable');
      if (o.activeNodeId === id) classes.push('is-active');
      if (o.activeParentId === id) classes.push('is-active-parent');
      if (selectedPath.has(id)) classes.push('is-selected-path');
      if (o.hintNodeIds?.has(id)) classes.push('is-hint');
      const isLeafOutcome = node.depth === state.maxDepth && node.children.length === 0;
      const tappable = interactive && (
        (mode === 'fill' && editable)
        || mode === 'free'
        || (mode === 'select' && isLeafOutcome));
      if (tappable) classes.push('is-tappable');
      const label = isBlank ? '？' : (item?.label ?? node.itemId);
      const actionName = mode === 'select' ? 'outcome' : 'node';
      const g = s('g', {
        class: classes.join(' '),
        transform: `translate(${p.x} ${p.y})`,
        // 位置の目印（レッスンの操作ガイドで、ノードを経路から探すために使う）
        'data-node': id,
        ...(tappable ? {
          dataset: { action: actionName, id },
          tabindex: 0,
          role: 'button',
          'aria-label': `${cfg.levelLabels?.[node.depth - 1] ?? ''} ${isBlank ? '空欄' : label}${node.isFixed ? '（固定）' : ''}`,
          'aria-pressed': mode === 'select' ? String(selectedLeaves.has(id)) : undefined,
        } : {}),
      });
      g.append(s('rect', {
        class: 'tree-node__box', x: -w / 2, y: -hh, width: w, height: layout.nodeHeight, rx: 10,
      }));
      if (item?.color && !isBlank) {
        g.append(s('rect', {
          class: 'tree-node__accent', x: -w / 2 + 5, y: -hh + 5, width: 4, height: layout.nodeHeight - 10, rx: 2, fill: item.color,
        }));
      }
      g.append(s('text', {
        class: 'tree-node__label', y: 1, 'text-anchor': 'middle', 'dominant-baseline': 'central',
        ...(item?.color && !isBlank ? { fill: item.color } : {}),
      }, label));
      if (node.isFixed) {
        g.append(s('circle', { class: 'tree-node__lock', cx: w / 2 - 6, cy: -hh + 6, r: 3 }));
      }
      nodesGroup.append(g);
    }
    svg.append(nodesGroup);

    // 結果ラベル
    const resultsGroup = s('g', { class: 'tree-results' });
    for (const [id, r] of Object.entries(layout.results)) {
      const node = state.nodes[id];
      if (node.children.length > 0 || node.isGhost) continue;
      const path = getNodePath(state, id);
      const complete = path.every((x) => x !== null);
      const selected = selectedLeaves.has(id);
      const tappable = interactive && mode === 'select' && complete;
      const text = complete ? formatOutcome(path, items, cfg.resultJoiner ?? '') : '…';
      const g = s('g', {
        class: ['tree-result', selected ? 'is-selected' : '', tappable ? 'is-tappable' : '', o.hintNodeIds?.has(id) ? 'is-hint' : ''].join(' '),
        transform: `translate(${r.x} ${r.y})`,
        'data-result': id,
        ...(tappable ? {
          dataset: { action: 'outcome', id },
          tabindex: 0,
          role: 'button',
          'aria-label': `結果 ${text}`,
          'aria-pressed': String(selected),
        } : {}),
      });
      g.append(s('rect', {
        class: 'tree-result__box', x: 0, y: -r.height / 2, width: r.width, height: r.height, rx: r.height / 2,
      }));
      g.append(s('text', {
        class: 'tree-result__label', x: selected ? 28 : r.width / 2, y: 1,
        'text-anchor': selected ? 'start' : 'middle', 'dominant-baseline': 'central',
      }, text));
      if (selected) {
        g.append(s('text', {
          class: 'tree-result__check', x: 9, y: 1, 'dominant-baseline': 'central',
        }, '✓'));
      }
      resultsGroup.append(g);
    }
    svg.append(resultsGroup);

    // 「＋」ボタン（最後の階層には表示しない）
    if (showPlus) {
      const plusGroup = s('g', { class: 'tree-plus-buttons' });
      for (const [id, b] of Object.entries(layout.branches)) {
        const node = state.nodes[id];
        if (id !== ROOT_ID && node.itemId === null) continue;
        const blocked = o.blockedPlusIds?.has(id);
        const parentLabel = id === ROOT_ID ? 'スタート' : (items[node.itemId]?.label ?? '');
        const g = s('g', {
          class: ['tree-plus', o.activeParentId === id ? 'is-active' : '', blocked ? 'is-blocked' : ''].join(' '),
          transform: `translate(${b.x} ${b.y})`,
          dataset: { action: 'plus', id },
          tabindex: 0,
          role: 'button',
          'aria-label': `${parentLabel}の次に枝を追加`,
        });
        g.append(s('circle', { class: 'tree-plus__hit', r: plusHit }));
        g.append(s('circle', { class: 'tree-plus__circle', r: L.plusRadius }));
        g.append(s('path', { class: 'tree-plus__icon', d: 'M -7 0 H 7 M 0 -7 V 7' }));
        plusGroup.append(g);
      }
      svg.append(plusGroup);
    }
    return svg;
  }
}

/** 階層の見出し（1枚目・2枚目…）。図と一緒にスクロールする。文字は倍率に関係なく読める大きさで表示 */
function buildStickyHeaders(layout, cfg, scale = 1) {
  const last = layout.columns[layout.columns.length - 1];
  return h('div', {
    class: ['tree-headers', scale < 0.9 ? 'is-small' : '', scale < 0.6 ? 'is-tiny' : '', scale < 0.4 ? 'is-hidden' : ''].join(' '),
    style: { width: `${Math.round(layout.width * scale)}px` },
    'aria-hidden': 'true',
  },
  layout.columns.map((col) => h('span', { class: 'tree-headers__label', style: { left: `${col.x * scale}px` } },
    cfg.levelLabels?.[col.depth - 1] ?? `${col.depth}`)),
  last ? h('span', {
    class: 'tree-headers__label is-result',
    style: { left: `${(last.x + layout.nodeWidth / 2 + layout.constants.resultGap + layout.resultWidth / 2) * scale}px` },
  }, '結果') : null);
}

/**
 * 階層の見出しに必要な高さ（画面上のpx）。見出しの文字は倍率に関係なく読める大きさなので、
 * 倍率に応じて3段階の大きさ（通常・小・極小）、40%未満は非表示（buildStickyHeaders と対応）。
 */
export function headerSpace(scale) {
  if (scale < 0.4) return 0;
  if (scale < 0.6) return 24;
  if (scale < 0.9) return 28;
  return 34;
}

/** 読み取り専用の樹形図を描画する（解説・ヒント用） */
export function renderStaticTree(container, state, options) {
  const view = new TreeView(container);
  view.render(state, { ...options, mode: 'readonly' });
  return view;
}
