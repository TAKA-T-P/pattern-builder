/**
 * 操作ガイドの表示：次に操作する場所を、オレンジ色の点線の枠（ゆるやかに点滅）と指さしアイコンで示す。
 *
 * 対象は画面の座標ではなく、論理的な対象（lesson-goals.js の goalTargets）から、描画のたびに要素を探して印を付ける。
 * 印は対象の要素そのもの（または SVG のノードの中）に付けるので、表示倍率の変更・スクロール・画面の向きの変更・
 * 枝の追加で位置がずれない。印は枠線だけで、対象を覆い隠さない（タップの邪魔をしない）。
 */
import { s as svg } from '../utils/helpers.js';

const CLASSES = ['guide-target', 'guide-line', 'guide-ref'];

function selectorFor(target) {
  const esc = (v) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(String(v)) : String(v));
  switch (target.kind) {
    case 'tree-plus': return `[data-action="plus"][data-id="${esc(target.nodeId)}"]`;
    case 'tree-node': return target.nodeId === 'root' ? '.tree-root' : `[data-node="${esc(target.nodeId)}"]`;
    case 'tree-result': return `[data-result="${esc(target.nodeId)}"]`;
    case 'choice': return `.panel [data-choice="${esc(target.itemId)}"]`;
    case 'panel-action': return `.panel [data-panel-action="${esc(target.id)}"]`;
    case 'cell': return `[data-cell-key="${esc(target.key)}"]`;
    case 'row': return `[data-row-head="${esc(target.rowId)}"]`;
    case 'col': return `[data-col-head="${esc(target.colId)}"]`;
    case 'action': return `[data-action="${esc(target.action)}"]`;
    case 'fraction-field': return `[data-fraction-field="${esc(target.field)}"]`;
    case 'fraction-mode': return `[data-fraction-mode="${esc(target.mode)}"]`;
    default: return null;
  }
}

/** 前に付けた印を消す */
export function clearGuide(root) {
  for (const el of root.querySelectorAll('.guide-target, .guide-line, .guide-ref')) el.classList.remove(...CLASSES);
  for (const el of root.querySelectorAll('.guide-svg')) el.remove();
}

/** SVG のノード・結果・「＋」には、まわりに点線の枠と指さしアイコンを描き足す */
function decorateSvg(el, style) {
  let box;
  try {
    box = el.getBBox();
  } catch {
    return;
  }
  if (!box || (!box.width && !box.height)) return;
  const pad = 6;
  const g = svg('g', { class: `guide-svg guide-svg--${style}`, 'aria-hidden': 'true' });
  g.append(svg('rect', {
    class: 'guide-svg__ring', x: box.x - pad, y: box.y - pad, width: box.width + pad * 2, height: box.height + pad * 2, rx: 12,
  }));
  if (style === 'target') {
    const t = svg('text', { class: 'guide-svg__hand', x: box.x + box.width + 2, y: box.y + box.height + 16 });
    t.textContent = '👆';
    g.append(t);
  }
  el.append(g);
}

/**
 * 印を付ける。
 * @param {HTMLElement} root 画面（プレイ画面）の要素
 * @param {Array<object>} targets 論理的な対象
 * @param {object} [o] { scroll: 新しい対象のときは見える位置までスクロールする }
 * @returns {Element[]} 印を付けた要素
 */
export function applyGuide(root, targets, o = {}) {
  clearGuide(root);
  const marked = [];
  for (const target of targets ?? []) {
    const selector = selectorFor(target);
    if (!selector) continue;
    const els = [...root.querySelectorAll(selector)];
    for (const el of els) {
      const isSvg = el instanceof SVGElement;
      let style = 'target';
      if (target.kind === 'row' || target.kind === 'col') style = 'line';
      if (target.style === 'ref') style = 'ref';
      el.classList.add(style === 'line' ? 'guide-line' : style === 'ref' ? 'guide-ref' : 'guide-target');
      if (isSvg) decorateSvg(el, style);
      marked.push(el);
    }
  }
  // 行・列の強調：その行（列）のマスにも薄い色を付ける
  for (const target of targets ?? []) {
    if (target.kind !== 'row' && target.kind !== 'col') continue;
    const attr = target.kind === 'row' ? target.rowId : target.colId;
    for (const el of root.querySelectorAll('[data-cell-key]')) {
      const [r, c] = el.dataset.cellKey.split(':');
      if ((target.kind === 'row' && r === attr) || (target.kind === 'col' && c === attr)) el.classList.add('guide-line');
    }
  }
  if (o.scroll) {
    const main = marked.find((el) => el.classList.contains('guide-target'));
    main?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  return marked;
}
