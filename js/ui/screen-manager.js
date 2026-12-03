/**
 * 画面の切り替えと、モーダル（ダイアログ）の表示。
 */
import { h, clearElement } from '../utils/helpers.js';
import { sfx, soundManager } from '../audio/sound-manager.js';

export class ScreenManager {
  constructor(root) {
    this.root = root;
    this.currentName = null;
    this.cleanup = null;
    this.modals = [];
  }

  /**
   * 画面を表示する。render(container) が関数を返した場合、画面を離れるときに呼ぶ。
   */
  show(name, render) {
    // 前の画面の演出の続き（予約した効果音）は取り消す
    soundManager.cancelScheduled();
    this.closeAllModals();
    if (this.cleanup) {
      this.cleanup();
      this.cleanup = null;
    }
    clearElement(this.root);
    const screen = h('div', { class: `screen screen--${name}`, dataset: { screen: name } });
    this.root.append(screen);
    this.currentName = name;
    const cleanup = render(screen);
    if (typeof cleanup === 'function') this.cleanup = cleanup;
    window.scrollTo(0, 0);
    const heading = screen.querySelector('[data-autofocus], h1, h2');
    if (heading) {
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  }

  /**
   * モーダルを開く。
   * @returns {{ element: HTMLElement, close: function }}
   */
  /**
   * モーダルを開く。
   * headerContent：見出しと同じ行に置く部品（例：解説の倍率ボタン）
   * actionsInHeader：操作ボタン（「とじる」など）を下ではなく見出しの行に置く（本文の表示領域を広げる）
   */
  openModal({
    title, body, actions = [], className = '', onClose, dismissible = true, headerContent = null, actionsInHeader = false,
  }) {
    const previousFocus = document.activeElement;
    const titleId = `modal-title-${Date.now()}`;
    let closed = false;
    const close = (reason) => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
      this.modals = this.modals.filter((m) => m.close !== close);
      // Esc・背景のタップで閉じたときは閉じる音（ボタンで閉じたときは、そのボタンの音）
      if (reason === 'escape' || reason === 'backdrop') sfx('cancel');
      onClose?.(reason);
      if (previousFocus && document.contains(previousFocus)) previousFocus.focus({ preventScroll: true });
    };
    const onKey = (e) => {
      if (this.modals[this.modals.length - 1]?.close !== close) return;
      if (e.key === 'Escape' && dismissible) {
        e.preventDefault();
        e.stopPropagation();
        close('escape');
      } else if (e.key === 'Tab') {
        trapFocus(e, dialog);
      }
    };
    const actionBar = actions.length
      ? h('div', { class: actionsInHeader ? 'modal__actions modal__actions--head' : 'modal__actions' }, actions.map((a) => h('button', {
        type: 'button',
        class: `btn ${a.variant ? `btn--${a.variant}` : 'btn--secondary'}`,
        onClick: () => a.onClick?.(close),
        disabled: a.disabled,
        dataset: { ...(a.id ? { action: a.id } : {}), ...(a.sfx ? { sfx: a.sfx } : {}) },
      }, a.label)))
      : null;
    const dialog = h('div', {
      class: `modal ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId,
    },
    headerContent || actionsInHeader
      ? h('div', { class: 'modal__head' },
        h('h2', { class: 'modal__title', id: titleId, tabindex: '-1' }, title),
        headerContent,
        actionsInHeader ? actionBar : null)
      : h('h2', { class: 'modal__title', id: titleId, tabindex: '-1' }, title),
    h('div', { class: 'modal__body' }, body),
    actionsInHeader ? null : actionBar);
    const backdrop = h('div', {
      class: 'modal-backdrop',
      onClick: (e) => { if (e.target === backdrop && dismissible) close('backdrop'); },
    }, dialog);
    document.body.append(backdrop);
    document.addEventListener('keydown', onKey, true);
    const entry = { close, element: dialog };
    this.modals.push(entry);
    const focusTarget = dialog.querySelector('[data-autofocus]') ?? dialog.querySelector('.modal__actions .btn--primary') ?? dialog.querySelector('h2');
    focusTarget?.focus({ preventScroll: true });
    return entry;
  }

  /** 確認ダイアログ。OKなら true */
  /**
   * okSfx：「はい」の効果音（初期値は決定の音。専用の音があるときはその ID、呼び出し側で鳴らすときは 'none'）
   */
  confirm({
    title, message, okLabel = 'OK', cancelLabel = 'キャンセル', danger = false, okSfx = 'confirm',
  }) {
    return new Promise((resolve) => {
      let result = false;
      this.openModal({
        title,
        className: 'modal--confirm',
        body: h('p', { class: 'modal__message' }, message),
        actions: [
          {
            label: cancelLabel, variant: 'secondary', id: 'cancel', sfx: 'cancel', onClick: (close) => close('cancel'),
          },
          {
            label: okLabel,
            variant: danger ? 'danger' : 'primary',
            id: 'ok',
            sfx: okSfx,
            onClick: (close) => {
              result = true;
              close('ok');
            },
          },
        ],
        onClose: () => resolve(result),
      });
    });
  }

  closeAllModals() {
    for (const m of [...this.modals]) m.close('replace');
  }
}

function trapFocus(event, container) {
  const focusables = [...container.querySelectorAll('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')];
  if (focusables.length === 0) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
