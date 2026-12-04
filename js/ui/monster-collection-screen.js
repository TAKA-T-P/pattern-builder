/**
 * モンスター図鑑（MONSTER COLLECTION）の一覧画面。
 * 状態は js/quest/monster-collection.js が既存の記録から求める。ここでは表示と絞り込みだけを行う（絞り込みは保存しない）。
 */
import { h, clearElement } from '../utils/helpers.js';
import { renderSoundToggle } from './sound-toggle.js';
import {
  COLLECTION_FILTERS, collectionEntries, collectionSummary, filterCollection,
} from '../quest/monster-collection.js';
import { renderEnemyIcon, renderStars, worldCode, worldThemeAttrs } from './quest-screens.js';
import { openMonsterDetail } from './monster-detail-view.js';

const STATE_LABELS = Object.freeze({
  unseen: '未遭遇', seen: '遭遇済み', defeated: '撃破済み', perfect: '★3で撃破',
});

export const monsterNo = (enemy) => `No.${String(enemy?.number ?? 0).padStart(3, '0')}`;

/** モンスターのカード（一覧の1枚） */
export function renderMonsterCard(entry, { onOpen } = {}) {
  const { enemy, state } = entry;
  const known = state !== 'unseen';
  const defeated = entry.defeated;
  const label = known
    ? `${monsterNo(enemy)} ${enemy.name}（${STATE_LABELS[state]}${defeated ? `・スター${entry.bestStars}` : ''}）`
    : `${monsterNo(enemy)} 未遭遇のモンスター`;
  const inner = [
    h('span', { class: 'monster-card__no' }, monsterNo(enemy)),
    enemy.isBoss ? h('span', { class: 'monster-card__boss' }, 'BOSS') : null,
    h('span', { class: `monster-card__figure${defeated ? '' : ' is-silhouette'}` }, renderEnemyIcon(enemy, 'monster-card__icon')),
    h('span', { class: 'monster-card__name' }, known ? enemy.name : '？？？'),
    defeated ? renderStars(entry.bestStars, { size: 'sm' }) : h('span', { class: 'monster-card__state' }, STATE_LABELS[state]),
  ];
  const attrs = {
    class: `monster-card is-${state}${enemy.isBoss ? ' is-boss' : ''}`,
    ...worldThemeAttrs(entry.world),
    dataset: { monster: enemy.id, state },
    'aria-label': label,
  };
  // 未遭遇のモンスターは開けない（番号だけを見せて、まだ集めていないことが分かるようにする）
  return h('li', { class: 'monster-grid__item' }, known && onOpen
    ? h('button', { type: 'button', ...attrs, onClick: () => onOpen(entry) }, ...inner)
    : h('div', { ...attrs, 'aria-disabled': 'true' }, ...inner));
}

/**
 * @param {HTMLElement} container
 * @param {object} o { screens, catalog, records, grade, preview, onBack, canFight(stageId), onFight(stageId) }
 */
export function openMonsterCollection(container, o) {
  const entries = collectionEntries(o.catalog, o.records, o.grade);
  const sum = collectionSummary(entries);
  const worlds = o.catalog.worldsForGrade(o.grade).filter((w) => entries.some((e) => e.world?.id === w.id));
  const filter = { worldId: 'all', state: 'all' };
  const grid = h('ol', { class: 'monster-grid', 'aria-label': 'モンスター一覧', dataset: { monsterGrid: '' } });
  const count = h('p', { class: 'monster-collection__shown', 'aria-live': 'polite' });

  const render = () => {
    clearElement(grid);
    const list = filterCollection(entries, filter);
    for (const e of list) {
      grid.append(renderMonsterCard(e, {
        onOpen: (entry) => openMonsterDetail(o.screens, entry, {
          canFight: o.canFight?.(entry.stage?.id) ?? false,
          preview: o.preview,
          onFight: () => o.onFight?.(entry.stage?.id),
        }),
      }));
    }
    count.textContent = list.length ? `${list.length}体を表示しています` : '条件に合うモンスターはいません';
  };

  const worldSelect = h('select', {
    class: 'monster-filter__select', id: 'monster-filter-world', dataset: { monsterFilter: 'world' },
    onChange: (ev) => { filter.worldId = ev.target.value; render(); },
  },
  h('option', { value: 'all' }, 'すべてのワールド'),
  worlds.map((w) => h('option', { value: w.id }, `${worldCode(w)} ${w.name}`)));
  const stateButtons = COLLECTION_FILTERS.map((f) => h('button', {
    type: 'button',
    class: `monster-filter__chip${f.id === filter.state ? ' is-active' : ''}`,
    'aria-pressed': String(f.id === filter.state),
    dataset: { monsterFilter: 'state', value: f.id },
    onClick: (ev) => {
      filter.state = f.id;
      for (const b of stateButtons) {
        const on = b === ev.currentTarget;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', String(on));
      }
      render();
    },
  }, f.label));

  const root = h('div', { class: `quest monster-collection${o.preview ? ' is-preview' : ''}`, dataset: { monsterCollection: o.grade } },
    h('header', { class: 'quest-topbar' },
      h('button', {
        type: 'button', class: 'btn btn--ghost btn--icon quest-topbar__back', dataset: { action: 'collection-back', sfx: 'cancel' }, onClick: o.onBack,
      }, '‹ もどる'),
      h('div', { class: 'quest-topbar__title' },
        h('h1', { class: 'quest-topbar__name', 'data-autofocus': '', tabindex: '-1' }, '📖 モンスター図鑑'),
        h('span', { class: 'quest-topbar__english' }, 'MONSTER COLLECTION')),
      renderSoundToggle('quest-topbar__sound')),
    o.preview ? h('p', { class: 'monster-collection__preview' }, '開発者確認のプレビューです（一時的な記録を表示しています。保存データは変わりません）') : null,
    h('section', { class: 'monster-collection__summary', 'aria-label': '図鑑の集計' },
      h('span', { class: 'monster-summary__item', dataset: { monsterCollected: `${sum.collected}/${sum.total}` } },
        h('span', { class: 'monster-summary__label' }, 'モンスター収集'), `${sum.collected} / ${sum.total}`),
      h('span', { class: 'monster-summary__item', dataset: { monsterRate: String(sum.rate) } },
        h('span', { class: 'monster-summary__label' }, '収集率'), `${sum.rate}%`),
      h('span', { class: 'monster-summary__item', dataset: { monsterPerfect: `${sum.perfect}/${sum.total}` } },
        h('span', { class: 'monster-summary__label' }, 'パーフェクト撃破'), `${sum.perfect} / ${sum.total}`),
      sum.perfectComplete ? h('span', { class: 'quest-badge quest-badge--complete' }, '👑 パーフェクト完成！')
        : sum.complete ? h('span', { class: 'quest-badge quest-badge--cleared' }, '📖 図鑑完成！') : null),
    h('section', { class: 'monster-filter', 'aria-label': '絞り込み' },
      h('label', { class: 'monster-filter__label', for: 'monster-filter-world' }, 'ワールド'),
      worldSelect,
      h('div', { class: 'monster-filter__chips', role: 'group', 'aria-label': '収集状態' }, stateButtons)),
    count,
    grid);
  render();
  container.append(root);
  return root;
}
