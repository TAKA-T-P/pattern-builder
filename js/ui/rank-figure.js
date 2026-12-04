/**
 * 段位認定の選択肢の図（樹形図・表）。既存の描画エンジン（TreeView・TableView）を読み取り専用で使う。
 * 「＋」・空欄の「？」・編集・削除・操作ガイドは表示しない。
 * STEP 2 では、条件に合う経路・マスを数えるための任意のメモ（青い選択）ができる（正誤判定には使わない）。
 * 正解の図だけを見やすくしたり、特別な枠を付けたりはしない（どの選択肢も同じ色・ラベル・階層の見出し）。
 */
import { createTreeFromOutcomes, getCompletedOutcomes } from '../builders/tree-builder.js';
import { TreeView } from '../builders/tree-renderer.js';
import { CELL_KINDS, createTableState } from '../builders/table-builder.js';
import { TableView } from '../builders/table-renderer.js';
import { createItemContext } from '../core/question-validator.js';
import { buildOptionTableModel } from '../rank/rank-options.js';
import { sfx } from '../audio/sound-manager.js';
import { h } from '../utils/helpers.js';

/** 3択の図の「＋」「－」：3つにそろえた倍率に掛ける倍率（1 が初期。図ごとに変えられる） */
export const FIGURE_ZOOM_FACTORS = Object.freeze([0.5, 0.75, 1, 1.5, 2, 3]);
const DEFAULT_FACTOR_INDEX = FIGURE_ZOOM_FACTORS.indexOf(1);

/**
 * @param {HTMLElement} viewport 図を描く（スクロールする）要素
 * @param {object} base 段位認定の問題の元の問題（rankQuestion.base）
 * @param {object} option 選択肢
 * @param {object} [o] { memo: true（メモの選択ができる）, ariaLabel, highlight: 経路（数え方の例を示す。解説用） }
 */
export function createOptionFigure(viewport, base, option, o = {}) {
  const fig = {
    viewport, base, option, zoom: { level: 1, fit: true }, scale: 1, baseScale: null, factorIndex: DEFAULT_FACTOR_INDEX,
  };
  if (base.type === 'tree') {
    const items = createItemContext(base).itemsById;
    // 固定ノードの印（錠前の点）は出さない（編集できない図なので、選択肢の間で見た目の違いを作らない）
    const state = createTreeFromOutcomes(option.outcomes, option.treeConfig.depth, { fixed: false });
    const view = new TreeView(viewport, {
      onOutcomeTap: (id) => {
        if (!o.memo) return;
        const list = state.selectedOutcomeNodeIds;
        const i = list.indexOf(id);
        if (i >= 0) list.splice(i, 1);
        else list.push(id);
        // 正誤にかかわらず同じ選択音
        sfx(i >= 0 ? 'deselect' : 'select');
        fig.render();
      },
    });
    fig.state = state;
    fig.render = (zoom = fig.zoom) => {
      fig.zoom = zoom;
      view.render(state, {
        items, treeConfig: option.treeConfig, mode: o.memo ? 'select' : 'readonly', zoom, ariaLabel: o.ariaLabel ?? '樹形図',
      });
      fig.scale = view.scale;
      return view.scale;
    };
    fig.clearMemo = () => { state.selectedOutcomeNodeIds = []; fig.render(); };
    fig.memoCount = () => state.selectedOutcomeNodeIds.length;
    fig.selectPaths = (paths) => {
      const keys = new Set(paths.map((p) => JSON.stringify(p)));
      state.selectedOutcomeNodeIds = getCompletedOutcomes(state).filter((x) => keys.has(JSON.stringify(x.path))).map((x) => x.nodeId);
    };
  } else {
    const model = buildOptionTableModel(base, option);
    const state = createTableState(model);
    const view = new TableView(viewport, {
      onCellTap: (key) => {
        if (!o.memo) return;
        // 無効マス・重ねて数えないマスは選べない
        if (model.cells[key]?.kind !== CELL_KINDS.VALID) return;
        const cs = state.cells[key];
        cs.isSelected = !cs.isSelected;
        sfx(cs.isSelected ? 'select' : 'deselect');
        fig.render();
      },
    });
    fig.model = model;
    fig.state = state;
    fig.render = (zoom = fig.zoom) => {
      fig.zoom = zoom;
      view.render(model, state, { mode: o.memo ? 'select' : 'readonly', revealAll: true, zoom });
      fig.scale = view.scale;
      return view.scale;
    };
    fig.clearMemo = () => {
      for (const k of model.cellOrder) state.cells[k].isSelected = false;
      fig.render();
    };
    fig.memoCount = () => model.cellOrder.filter((k) => state.cells[k].isSelected).length;
    fig.selectPaths = (paths) => {
      const keys = new Set(paths.map((p) => JSON.stringify(p)));
      for (const k of model.cellOrder) {
        const c = model.cells[k];
        state.cells[k].isSelected = c.kind === CELL_KINDS.VALID && keys.has(JSON.stringify(c.outcome));
      }
    };
  }
  viewport.classList.add('rank-figure', `rank-figure--${base.type}`);
  return fig;
}

/** 画面の大きさが変わったら、「全体」表示の図を描き直す（返り値で監視をやめる） */
export function observeFigure(fig) {
  if (typeof ResizeObserver === 'undefined') return () => {};
  let last = null;
  const ro = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    const key = `${Math.round(width)}x${Math.round(height)}`;
    if (last !== null && key !== last && fig.zoom.fit && fig.viewport.isConnected) fig.render();
    last = key;
  });
  ro.observe(fig.viewport);
  return () => ro.disconnect();
}

/**
 * 3つの図を同じ倍率で描く（どれか1つだけが大きく見えて手がかりにならないように）。
 * それぞれ枠に収まる倍率を求め、いちばん小さい倍率でそろえる。画面の大きさが変わったら描き直す。
 * @returns {function} 監視をやめる
 */
export function renderUniform(figs, container) {
  const draw = () => {
    if (!figs.length || !figs[0].viewport.isConnected) return;
    const scales = figs.map((f) => f.render({ level: 1, fit: true }));
    const s = Math.min(...scales);
    // そろえた倍率を基準にして、「＋」「－」で変えた図はその倍率を保つ
    for (const f of figs) {
      f.baseScale = s;
      f.render({ level: s * FIGURE_ZOOM_FACTORS[f.factorIndex ?? DEFAULT_FACTOR_INDEX], fit: false, uniform: true });
      f.onScaleChange?.();
    }
  };
  draw();
  if (typeof ResizeObserver === 'undefined' || !container) return () => {};
  let last = null;
  const ro = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    const key = `${Math.round(width)}x${Math.round(height)}`;
    if (last !== null && key !== last) draw();
    last = key;
  });
  ro.observe(container);
  return () => ro.disconnect();
}

/**
 * 3択の図ごとの「＋」「－」（拡大表示を開かずに、その図だけを大きく・小さくする。判定はしない）。
 * renderUniform でそろえた倍率を基準に FIGURE_ZOOM_FACTORS の段階で変える。見ていた位置の中央を保つ。
 * @returns {HTMLElement[]} ［＋, －］のボタン
 */
export function figureZoomButtons(fig, optionId) {
  const make = (dir, label, aria) => h('button', {
    type: 'button',
    class: 'btn btn--ghost btn--small rank-option__scale',
    'aria-label': aria,
    title: aria,
    dataset: { action: dir > 0 ? 'rank-figure-zoom-in' : 'rank-figure-zoom-out', option: optionId, sfx: 'tap' },
    onClick: () => zoomFigure(fig, dir),
  }, label);
  const plus = make(1, '＋', `${optionId} の図を大きくする`);
  const minus = make(-1, '－', `${optionId} の図を小さくする`);
  fig.onScaleChange = () => {
    plus.disabled = fig.factorIndex >= FIGURE_ZOOM_FACTORS.length - 1;
    minus.disabled = fig.factorIndex <= 0;
  };
  fig.onScaleChange();
  return [plus, minus];
}

/** 図の倍率を1段階変える（dir：+1 大きく・-1 小さく）。変えられたら true */
export function zoomFigure(fig, dir) {
  const next = Math.max(0, Math.min(FIGURE_ZOOM_FACTORS.length - 1, (fig.factorIndex ?? DEFAULT_FACTOR_INDEX) + dir));
  if (next === fig.factorIndex || fig.baseScale === null) return false;
  const vp = fig.viewport;
  // 見ていた範囲の中央（割合）を保つ
  const cx = vp.scrollWidth ? (vp.scrollLeft + vp.clientWidth / 2) / vp.scrollWidth : 0.5;
  const cy = vp.scrollHeight ? (vp.scrollTop + vp.clientHeight / 2) / vp.scrollHeight : 0.5;
  fig.factorIndex = next;
  fig.render({ level: fig.baseScale * FIGURE_ZOOM_FACTORS[next], fit: false, uniform: true });
  vp.scrollLeft = Math.max(0, cx * vp.scrollWidth - vp.clientWidth / 2);
  vp.scrollTop = Math.max(0, cy * vp.scrollHeight - vp.clientHeight / 2);
  fig.onScaleChange?.();
  return true;
}
