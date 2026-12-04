/**
 * モンスター図鑑の詳細（モーダル）。
 * 撃破済み：すべての項目を表示。遭遇済み・未撃破：名前・所属ワールド・登場ステージだけ（説明・画像は撃破後に表示）。
 * 「もう一度戦う」はステージ情報を開くだけ（バトルは自動で始めない。解放条件・学習コースの範囲は呼び出し側で守る）。
 */
import { h } from '../utils/helpers.js';
import { MONSTER_TYPES, formatQuestDate } from '../quest/monster-collection.js';
import {
  renderEnemyIcon, renderStars, stageCode, worldCode, worldThemeAttrs,
} from './quest-screens.js';

const pad3 = (n) => String(n ?? 0).padStart(3, '0');

/**
 * @param {object} screens
 * @param {object} entry collectionEntry の結果
 * @param {object} o { canFight, onFight, preview }
 */
export function openMonsterDetail(screens, entry, o = {}) {
  const { enemy, world, stage } = entry;
  const defeated = entry.defeated;
  const row = (label, value) => [h('dt', {}, label), h('dd', {}, value)];
  const body = h('div', { class: `monster-detail is-${entry.state}`, ...worldThemeAttrs(world), dataset: { monsterDetail: enemy.id } },
    h('div', { class: 'monster-detail__head' },
      h('span', { class: `monster-detail__figure${defeated ? '' : ' is-silhouette'}` }, renderEnemyIcon(enemy, 'monster-detail__icon')),
      h('div', { class: 'monster-detail__title' },
        h('p', { class: 'monster-detail__no' }, `No.${pad3(enemy.number)}`, enemy.isBoss ? h('span', { class: 'monster-card__boss' }, 'BOSS') : null),
        h('p', { class: 'monster-detail__name' }, enemy.name),
        defeated ? renderStars(entry.bestStars, { size: 'md', label: `最高獲得スター ${entry.bestStars} / 3` }) : null,
        entry.perfect ? h('p', { class: 'monster-detail__perfect' }, '✨ パーフェクト撃破') : null)),
    defeated
      ? h('p', { class: 'monster-detail__desc' }, enemy.description)
      : h('p', { class: 'monster-detail__desc is-locked' }, 'まだ倒していないモンスターです。倒すと、説明と姿が図鑑に登録されます。'),
    h('dl', { class: 'monster-detail__list' },
      row('所属ワールド', world ? `${worldCode(world)}「${world.name}」` : '－'),
      row('登場ステージ', stage ? `${stageCode(stage)}「${stage.name}」` : '－'),
      row('区分', enemy.isBoss ? 'ボス' : '通常のモンスター'),
      defeated ? row('種類', MONSTER_TYPES[enemy.type] ?? MONSTER_TYPES.other) : null,
      defeated ? row('学習テーマ', world?.theme ?? '－') : null,
      row('遭遇回数', `${entry.encounters}回`),
      row('撃破回数', `${entry.defeats}回`),
      defeated ? row('初めて倒した日時', formatQuestDate(entry.firstDefeatedAt)) : null,
      defeated ? row('最後に倒した日時', formatQuestDate(entry.lastDefeatedAt)) : null),
    !o.preview && !o.canFight ? h('p', { class: 'monster-detail__note', dataset: { monsterLocked: '' } }, 'いまの学習コース・解放状況では、このステージに挑戦できません。') : null);
  const actions = [{
    label: 'とじる', variant: 'secondary', id: 'close', sfx: 'cancel', onClick: (close) => close('close'),
  }];
  if (!o.preview) {
    actions.push({
      label: '⚔️ もう一度戦う',
      variant: 'primary',
      id: 'fight',
      sfx: 'none',
      disabled: !o.canFight,
      onClick: (close) => {
        if (!o.canFight) return;
        close('fight');
        o.onFight?.();
      },
    });
  }
  return screens.openModal({
    title: defeated ? enemy.name : `No.${pad3(enemy.number)} ${enemy.name}`,
    className: 'modal--monster-detail',
    body,
    actions,
  });
}
