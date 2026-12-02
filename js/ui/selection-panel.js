/**
 * 画面内の選択パネル（カード・数字・文字などを選ぶ）。
 * 樹形図の空欄補充・枝の追加・ノードの編集、表の空欄補充で共通に使う。
 */
import { h } from '../utils/helpers.js';

const REASON_TEXT = {
  used: '使用済み',
  sibling: '追加済み',
  position: '使えない',
};

/**
 * @param {object} p
 * @param {string} [p.title] 見出し（省略すると見出しの行を出さない）
 * @param {string} [p.ariaLabel] パネルの名前（読み上げ用。省略時は title）
 * @param {string} [p.subtitle]
 * @param {Array<{id,label,color,disabled,reason,selected}>} p.choices
 * @param {function} p.onChoose
 * @param {Array<{label,onClick,variant,disabled,id}>} [p.actions]
 * @param {function} [p.onClose] 「閉じる」を表示する
 * @param {string} [p.closeLabel] 「閉じる」の代わりの文字（例：数を入れたら「決定」）
 * @param {string} [p.closeVariant] そのボタンの見た目（例：'primary'）
 * @param {'head'|'actions'} [p.closePlacement] 「閉じる」の位置。既定は 'actions'（下のボタン列の先頭）、'head' は見出しの右
 * @param {string} [p.message] 上限到達などの説明
 * @param {HTMLElement} [p.extra] テンキーなど追加の要素
 */
export function renderSelectionPanel(p) {
  const choiceButtons = (p.choices ?? []).map((c) => h('button', {
    type: 'button',
    class: ['choice', c.selected ? 'is-selected' : '', c.disabled ? 'is-disabled' : '', String(c.label).length > 3 ? 'choice--wide' : ''].join(' '),
    disabled: c.disabled,
    'aria-pressed': c.selected ? 'true' : undefined,
    'aria-label': c.disabled ? `${c.label}（${REASON_TEXT[c.reason] ?? '選べません'}）` : c.label,
    style: c.color ? { '--item-color': c.color } : undefined,
    dataset: { choice: c.id },
    onClick: () => p.onChoose(c.id),
  },
  h('span', { class: 'choice__label' }, c.label),
  c.disabled && c.reason ? h('span', { class: 'choice__reason' }, REASON_TEXT[c.reason] ?? '') : null));

  const closeInActions = p.onClose && p.closePlacement !== 'head';
  const actions = [
    closeInActions ? { label: p.closeLabel ?? '閉じる', id: 'close', variant: p.closeVariant, onClick: p.onClose } : null,
    ...(p.actions ?? []),
  ].filter(Boolean);
  const showHead = p.title || p.subtitle || (p.onClose && !closeInActions);

  return h('section', { class: 'panel', 'aria-label': p.ariaLabel ?? p.title },
    showHead ? h('div', { class: 'panel__head' },
      h('div', { class: 'panel__heading' },
        p.title ? h('div', { class: 'panel__title' }, p.title) : null,
        p.subtitle ? h('div', { class: 'panel__subtitle' }, p.subtitle) : null),
      p.onClose && !closeInActions ? h('button', {
        type: 'button',
        class: `btn btn--small ${p.closeVariant ? `btn--${p.closeVariant}` : 'btn--ghost'} panel__close`,
        dataset: { panelAction: 'close' },
        onClick: p.onClose,
      }, p.closeLabel ?? '閉じる') : null) : null,
    p.message ? h('div', { class: 'panel__message', role: 'alert' }, p.message) : null,
    choiceButtons.length ? h('div', { class: 'panel__choices' }, choiceButtons) : null,
    p.extra ?? null,
    actions.length
      ? h('div', { class: 'panel__actions' }, actions.map((a) => h('button', {
        type: 'button',
        class: `btn btn--small ${a.variant ? `btn--${a.variant}` : 'btn--ghost'}`,
        disabled: a.disabled,
        dataset: a.id ? { panelAction: a.id } : undefined,
        onClick: a.onClick,
      }, a.label)))
      : null);
}
