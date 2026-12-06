/**
 * 確率実験室：実験選択画面。上のタブで「🔬 自由実験」と「💡 テーマ実験」（Ver. 0.8.2）を切り替える（初期は自由実験）。
 * - 自由実験：全6種類（コイン・サイコロ・玉・くじ・じゃんけん・ルーレット）。実験ごとに色を変える（lab-card--テーマ）
 * - テーマ実験：4チャプター・18テーマ。すべて最初から選べる（クリア・スター・達成率・受講済みの表示はない）
 * 解放条件はない（レッスン・クエストなどの進み具合に関係なく選べる）。
 */
import { h } from '../utils/helpers.js';
import { LAB_EXPERIMENTS } from '../lab/lab-config.js';
import { THEMES } from '../lab/themes/theme-data.js';
import { renderSoundToggle } from './sound-toggle.js';
import { renderThemeList } from './lab-theme-screen.js';

const MODES = [
  { id: 'free', icon: '🔬', name: '自由実験', desc: '自分で好きな条件を決めて実験しよう！' },
  { id: 'theme', icon: '💡', name: 'テーマ実験', desc: '数学の疑問を実験で解き明かそう！' },
];

/** @param {object} o { mode: 'free' | 'theme', onMode(mode), onBack, onSelect(labId), onSelectTheme(themeId), onHelp } */
export function renderLabSelect(container, o) {
  const mode = o.mode === 'theme' ? 'theme' : 'free';
  const body = mode === 'theme'
    ? [
      h('p', { class: 'lab-select__lead' }, '予想して、実験して、数学のひみつを発見しよう！'),
      renderThemeList(THEMES, (id) => o.onSelectTheme?.(id)),
    ]
    : [
      h('p', { class: 'lab-select__lead' }, '予想して、試して、発見しよう！ 何度も繰り返すと、どんなことが分かるかな？'),
      h('div', { class: 'lab-select__grid' }, LAB_EXPERIMENTS.map((e) => h('button', {
        type: 'button',
        class: `lab-card lab-card--${e.theme}`,
        dataset: { labId: e.id, sfx: 'select' },
        onClick: () => o.onSelect(e.id),
      },
      h('span', { class: 'lab-card__icon', 'aria-hidden': 'true' }, e.icon),
      h('span', { class: 'lab-card__body' },
        h('span', { class: 'lab-card__name' }, e.name),
        h('span', { class: 'lab-card__desc' }, e.desc)),
      h('span', { class: 'lab-card__arrow', 'aria-hidden': 'true' }, '›')))),
    ];
  container.append(h('div', { class: 'lab lab-select', dataset: { labMode: mode } },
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
      h('div', { class: 'lab-mode-tabs', role: 'tablist', 'aria-label': '学習のしかた' }, MODES.map((m) => h('button', {
        type: 'button',
        role: 'tab',
        class: `lab-mode-tab${m.id === mode ? ' is-active' : ''}`,
        'aria-selected': String(m.id === mode),
        dataset: { labModeTab: m.id, sfx: m.id === mode ? 'none' : 'select' },
        onClick: () => { if (m.id !== mode) o.onMode?.(m.id); },
      },
      h('span', { class: 'lab-mode-tab__name' }, `${m.icon} ${m.name}`),
      h('span', { class: 'lab-mode-tab__desc' }, m.desc)))),
      ...body)));
}
