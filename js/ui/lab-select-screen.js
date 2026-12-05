/**
 * 確率実験室：実験選択画面。コイン・サイコロは実験できる。玉・くじ・じゃんけん・ルーレットは COMING SOON（開けない）。
 * 解放条件はない（レッスン・クエストなどの進み具合に関係なく選べる）。
 */
import { h } from '../utils/helpers.js';
import { LAB_EXPERIMENTS } from '../lab/lab-config.js';
import { renderSoundToggle } from './sound-toggle.js';

/** @param {object} o { onBack, onSelect(labId), onHelp } */
export function renderLabSelect(container, o) {
  const ready = LAB_EXPERIMENTS.filter((e) => e.implemented);
  const soon = LAB_EXPERIMENTS.filter((e) => !e.implemented);
  container.append(h('div', { class: 'lab lab-select' },
    h('header', { class: 'topbar lab-topbar' },
      h('button', {
        type: 'button', class: 'btn btn--ghost btn--icon topbar__back', onClick: o.onBack, 'aria-label': 'タイトルへ戻る', dataset: { action: 'back', sfx: 'cancel' },
      }, '‹ もどる'),
      h('h1', { class: 'topbar__title lab-topbar__title' }, '🧪 確率実験室 ', h('span', { class: 'lab-topbar__en' }, 'PROBABILITY LAB')),
      h('div', { class: 'lab-topbar__tools' },
        renderSoundToggle('lab-topbar__sound'),
        h('button', {
          type: 'button', class: 'btn btn--ghost btn--icon', 'aria-label': 'あそびかた', title: 'あそびかた', onClick: o.onHelp, dataset: { action: 'lab-help' },
        }, '？'))),
    h('div', { class: 'lab-select__body' },
      h('p', { class: 'lab-select__lead' }, 'コインやサイコロで実験してみよう！ 何度も繰り返すと、どんなことが分かるかな？'),
      h('div', { class: 'lab-select__grid' }, ready.map((e) => h('button', {
        type: 'button',
        class: 'lab-card',
        dataset: { labId: e.id, sfx: 'select' },
        onClick: () => o.onSelect(e.id),
      },
      h('span', { class: 'lab-card__icon', 'aria-hidden': 'true' }, e.icon),
      h('span', { class: 'lab-card__body' },
        h('span', { class: 'lab-card__name' }, e.name),
        h('span', { class: 'lab-card__desc' }, e.desc)),
      h('span', { class: 'lab-card__arrow', 'aria-hidden': 'true' }, '›')))),
      h('h2', { class: 'lab-select__soon-title' }, 'COMING SOON（今後追加予定の実験）'),
      h('ul', { class: 'lab-select__soon', 'aria-label': '今後追加予定の実験' }, soon.map((e) => h('li', {
        class: 'lab-soon', dataset: { labSoon: e.id }, 'aria-disabled': 'true',
      },
      h('span', { class: 'lab-soon__icon', 'aria-hidden': 'true' }, e.icon),
      h('span', { class: 'lab-soon__name' }, e.name),
      h('span', { class: 'lab-soon__tag' }, 'COMING SOON')))))));
}
