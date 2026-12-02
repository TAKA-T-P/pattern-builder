/**
 * 表の描画（CSS Grid）。
 * model（表の構造・正解情報）と tableState（入力・選択）から毎回描き直す。
 */
import { CELL_KINDS, getCellDisplay, isCellCrossed } from './table-builder.js';
import { h, clearElement } from '../utils/helpers.js';
import { clampFitScale } from '../ui/zoom-control.js';

export class TableView {
  constructor(viewport, handlers = {}) {
    this.viewport = viewport;
    this.handlers = handlers;
    viewport.addEventListener('click', (e) => {
      if (this.options?.mode === 'readonly') return;
      const cell = e.target.closest?.('[data-cell]');
      if (cell && viewport.contains(cell)) this.handlers.onCellTap?.(cell.dataset.cell);
    });
  }

  /**
   * @param {object} o { mode: 'fill'|'select'|'readonly', activeCellKey, hintCellKeys(Set),
   *                     focusRowIds(Set), revealAll, showSelection }
   */
  render(model, state, o = {}) {
    this.options = o;
    const scrollTop = this.viewport.scrollTop;
    const scrollLeft = this.viewport.scrollLeft;
    const oldScale = this.scale ?? 1;
    const cw = this.viewport.clientWidth;
    const ch = this.viewport.clientHeight;
    clearElement(this.viewport);
    const wrap = buildTable(model, state, o);
    this.viewport.append(wrap);

    // 表示倍率：CSS の zoom で表全体（マス・文字・余白）を拡大縮小する（タップ位置も追従する）
    const zoom = o.zoom ?? { level: 1, fit: false };
    let scale = zoom.level;
    if (zoom.fit) {
      const W = cw - 4;
      const H = ch - 4;
      // 倍率1のときの大きさを測ってから収まる倍率を決める
      const w = wrap.scrollWidth;
      const hgt = wrap.scrollHeight;
      scale = W > 0 && H > 0 && w > 0 && hgt > 0 ? clampFitScale(Math.min(W / w, H / hgt)) : 1;
    }
    wrap.style.zoom = String(scale);
    wrap.dataset.scale = String(scale);
    this.scale = scale;

    if (Math.abs(scale - oldScale) > 0.0001) {
      // 倍率を変えたときは、表示していた範囲の中央を保つ
      this.viewport.scrollLeft = ((scrollLeft + cw / 2) / oldScale) * scale - cw / 2;
      this.viewport.scrollTop = ((scrollTop + ch / 2) / oldScale) * scale - ch / 2;
    } else {
      this.viewport.scrollTop = scrollTop;
      this.viewport.scrollLeft = scrollLeft;
    }
  }

  focusCell(key) {
    const el = this.viewport.querySelector(`[data-cell="${CSS.escape(key)}"]`);
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

export function buildTable(model, state, o = {}) {
  const cfg = model.config;
  const cols = model.columns.length;
  const rows = model.rows.length;
  const mode = o.mode ?? 'readonly';
  const longText = model.cellOrder.some((k) => String(model.cells[k].expectedValue ?? '').length > 3);

  const grid = h('div', {
    class: ['ptable', `ptable--${mode}`, longText ? 'ptable--wide' : ''].join(' '),
    role: 'grid',
    'aria-label': `${cfg.rowTitle ?? ''}と${cfg.columnTitle ?? ''}の表`,
    style: { '--cols': cols, '--rows': rows },
  });

  // 列タイトル
  grid.append(h('div', { class: 'ptable__spacer', style: { gridColumn: '1 / 3', gridRow: '1' } }));
  grid.append(h('div', {
    class: 'ptable__col-title', style: { gridColumn: `3 / span ${cols}`, gridRow: '1' },
  }, cfg.columnTitle ?? ''));
  // 行タイトル
  grid.append(h('div', {
    class: 'ptable__row-title', style: { gridColumn: '1', gridRow: `3 / span ${rows}` },
  }, h('span', {}, cfg.rowTitle ?? '')));
  // 角
  grid.append(h('div', { class: 'ptable__corner', style: { gridColumn: '2', gridRow: '2' } }, cfg.cornerLabel ?? ''));
  // 列見出し
  model.columns.forEach((c, i) => {
    grid.append(h('div', {
      class: 'ptable__head ptable__head--col', role: 'columnheader', style: { gridColumn: String(i + 3), gridRow: '2' }, dataset: { colHead: c.id },
    }, c.label));
  });

  model.rows.forEach((r, ri) => {
    const focusRow = o.focusRowIds?.has(r.id);
    grid.append(h('div', {
      class: ['ptable__head', 'ptable__head--row', focusRow ? 'is-focus' : ''].join(' '),
      role: 'rowheader',
      style: { gridColumn: '2', gridRow: String(ri + 3) },
      dataset: { rowHead: r.id },
    }, r.label));
    model.columns.forEach((c, ci) => {
      const key = `${r.id}:${c.id}`;
      const cell = model.cells[key];
      const cs = state.cells[key];
      const showInvalid = cell.kind === CELL_KINDS.INVALID && (cfg.showInvalidCells || o.revealAll);
      // 生徒が「対角線に×」で付けた×（選べないマスとして表示する）
      const crossed = !showInvalid && !o.revealAll && isCellCrossed(model, state, key);
      const value = getCellDisplay(model, state, key, { revealAll: o.revealAll });
      const selected = (o.showSelection ?? true) && cs.isSelected;
      const isBlank = cell.isBlankTarget && !o.revealAll;
      const classes = ['tcell'];
      if (showInvalid) classes.push('is-invalid');
      if (crossed) classes.push('is-crossed');
      if (isBlank) classes.push(cs.inputValue === null ? 'is-blank' : 'is-input');
      if (selected) classes.push('is-selected');
      if (o.activeCellKey === key) classes.push('is-active');
      if (o.hintCellKeys?.has(key)) classes.push('is-hint');
      if (focusRow) classes.push('is-focus-row');
      if (cell.kind === CELL_KINDS.DUPLICATE && o.revealAll) classes.push('is-duplicate');

      const tappable = (mode === 'fill' && cell.isBlankTarget)
        || (mode === 'select' && !showInvalid && !crossed);
      if (tappable) classes.push('is-tappable');

      let content;
      if (showInvalid || crossed) content = h('span', { class: 'tcell__mark', 'aria-hidden': 'true' }, '×');
      else if (value !== null && value !== undefined) content = h('span', { class: 'tcell__value' }, value);
      else if (isBlank) content = h('span', { class: 'tcell__placeholder', 'aria-hidden': 'true' }, '?');
      else content = null;

      const labelParts = [`${r.label}行 ${c.label}列`];
      if (showInvalid) labelParts.push('無効');
      if (crossed) labelParts.push('×');
      if (value) labelParts.push(value);
      else if (isBlank) labelParts.push('空欄');
      if (selected) labelParts.push('選択中');

      // 生徒がタップしたマス（data-cell）とは別に、どのマスにも位置の目印（data-cell-key）を付ける（レッスンの操作ガイド用）
      const attrs = {
        class: classes.join(' '),
        style: { gridColumn: String(ci + 3), gridRow: String(ri + 3) },
        role: 'gridcell',
        'aria-label': labelParts.join(' '),
      };
      const el = tappable
        ? h('button', {
          ...attrs, type: 'button', dataset: { cell: key, cellKey: key }, 'aria-pressed': mode === 'select' ? String(selected) : undefined,
        }, content, selected ? h('span', { class: 'tcell__check', 'aria-hidden': 'true' }, '✓') : null)
        : h('div', { ...attrs, dataset: { cellKey: key } }, content, selected ? h('span', { class: 'tcell__check', 'aria-hidden': 'true' }, '✓') : null);
      grid.append(el);
    });
  });
  return h('div', { class: 'ptable-wrap' }, grid);
}
