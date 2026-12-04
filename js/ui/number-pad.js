/**
 * 画面内テンキー。端末標準のソフトウェアキーボードは使わない。
 * 入力値は文字列で管理し、未入力（''）と 0（'0'）を区別する。
 */
import { NUMBER_INPUT } from '../config.js';
import { h } from '../utils/helpers.js';

/** キー入力を反映した新しい値を返す（純粋関数） */
export function applyNumberKey(value, key, maxDigits = NUMBER_INPUT.maxDigits) {
  const current = value ?? '';
  if (key === 'C') return '';
  if (key === 'BS') return current.slice(0, -1);
  if (/^[0-9]$/.test(key)) {
    if (current === '0') return key; // 先頭の不要な0を整理
    if (current.length >= maxDigits) return current;
    return current + key;
  }
  return current;
}

/** キーボードイベントをテンキーのキーに変換する */
export function keyFromKeyboard(event) {
  if (/^[0-9]$/.test(event.key)) return event.key;
  if (event.key === 'Backspace') return 'BS';
  if (event.key === 'Delete' || event.key === 'Escape') return 'C';
  return null;
}

/**
 * @param {object} p { value, onKey(key), unit, showDisplay, disabled, label, compact,
 *                     confirm: { label, onClick, disabled, className } … 表示欄の横に置く決定ボタン（答え合わせなら className: 'btn--check'） }
 */
export function renderNumberPad(p) {
  // compact：4列×3行（表の空欄補充用。縦の高さを抑える）
  const keys = p.compact
    ? ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'C', 'BS']
    : ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'BS'];
  const display = p.showDisplay === false ? null : h('div', {
    class: ['numpad__display', p.value === '' ? 'is-empty' : ''].join(' '),
    'aria-live': 'polite',
    'aria-label': p.value === '' ? '未入力' : `${p.value}${p.unit ?? ''}`,
  },
  h('span', { class: 'numpad__value' }, p.value === '' ? '?' : p.value),
  p.unit ? h('span', { class: 'numpad__unit' }, p.unit) : null,
  p.confirm ? h('button', {
    type: 'button',
    class: ['btn btn--primary numpad__confirm', p.confirm.className ?? ''].join(' ').trim(),
    disabled: p.confirm.disabled,
    dataset: { panelAction: 'enter' },
    onClick: p.confirm.onClick,
  }, p.confirm.label) : null);

  return h('div', { class: ['numpad', p.compact ? 'numpad--compact' : ''].join(' '), role: 'group', 'aria-label': p.label ?? 'テンキー', dataset: { sfxDefault: 'none' } },
    display,
    h('div', { class: 'numpad__keys' }, keys.map((key) => h('button', {
      type: 'button',
      class: ['numpad__key', key === 'C' || key === 'BS' ? 'is-func' : ''].join(' '),
      disabled: p.disabled,
      'aria-label': key === 'BS' ? '1文字消す' : key === 'C' ? 'すべて消す' : key,
      dataset: { key },
      onClick: () => p.onKey(key),
    }, key === 'BS' ? '⌫' : key))));
}
