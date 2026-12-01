/**
 * 表示倍率（ズーム）の状態と操作ボタン。樹形図・表で共通に使う。
 * 状態は { level: number, fit: boolean }。fit が true のときは作業エリアに全体が収まる倍率で表示する。
 */
import { ZOOM } from '../config.js';
import { h } from '../utils/helpers.js';

export function defaultZoom() {
  return { level: ZOOM.defaultLevel, fit: false };
}

/**
 * 「－」「＋」で次の段階へ。fit 中は、表示中の倍率（currentScale）から見た次の段階へ移る。
 * @returns {{level:number, fit:boolean}|null} 変化がなければ null
 */
export function stepZoom(zoom, direction, currentScale = zoom.level) {
  const levels = ZOOM.levels;
  const base = zoom.fit ? currentScale : zoom.level;
  const eps = 0.001;
  const next = direction > 0
    ? levels.find((l) => l > base + eps)
    : [...levels].reverse().find((l) => l < base - eps);
  if (next === undefined) return null;
  return { level: next, fit: false };
}

export function canStepZoom(zoom, direction, currentScale = zoom.level) {
  return stepZoom(zoom, direction, currentScale) !== null;
}

/** 作業エリアに収まる倍率（拡大はしない） */
export function clampFitScale(scale) {
  if (!Number.isFinite(scale) || scale <= 0) return 1;
  return Math.max(ZOOM.minFitScale, Math.min(1, scale));
}

export function formatScale(scale) {
  return `${Math.round(scale * 100)}%`;
}

/**
 * ツールバーに置く倍率ボタン（－・倍率・＋・全体）
 * @param {object} p { zoom, scale, onChange(zoom) }
 */
export function renderZoomControl({ zoom, scale, onChange }) {
  const out = stepZoom(zoom, -1, scale);
  const inn = stepZoom(zoom, +1, scale);
  return h('div', { class: 'zoom', role: 'group', 'aria-label': '表示の大きさ' },
    h('button', {
      type: 'button',
      class: 'btn btn--small btn--secondary zoom__btn',
      'aria-label': '縮小',
      disabled: !out,
      dataset: { action: 'zoom-out' },
      onClick: () => out && onChange(out),
    }, '－'),
    h('span', { class: 'zoom__value', 'aria-live': 'polite', dataset: { zoomValue: '' } }, formatScale(scale)),
    h('button', {
      type: 'button',
      class: 'btn btn--small btn--secondary zoom__btn',
      'aria-label': '拡大',
      disabled: !inn,
      dataset: { action: 'zoom-in' },
      onClick: () => inn && onChange(inn),
    }, '＋'),
    h('button', {
      type: 'button',
      class: `btn btn--small ${zoom.fit ? 'btn--primary' : 'btn--secondary'} zoom__fit`,
      'aria-pressed': String(zoom.fit),
      'aria-label': zoom.fit ? '全体表示をやめて100%にもどす' : '全体が見える大きさにする',
      dataset: { action: 'zoom-fit' },
      onClick: () => onChange(zoom.fit ? { level: ZOOM.defaultLevel, fit: false } : { ...zoom, fit: true }),
    }, '全体'));
}
