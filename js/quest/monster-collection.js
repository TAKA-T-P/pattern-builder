/**
 * モンスター図鑑・チャプター・全攻略の判定（DOM には依存しない）。
 *
 * 図鑑専用の保存項目は持たない。状態は既存の記録から毎回求める。
 *   - 遭遇・撃破：questRecords.enemies[敵ID]（encountered・defeated・encounters・defeats・日時）
 *   - 最高スター：モンスターが登場するステージの questRecords.stages[ステージID].bestStars
 * ステージを★1以上でクリアした記録があれば、敵の記録がなくても撃破済みとして扱う（Ver. 0.7.0 の記録の自動登録）。
 * 図鑑の閲覧・絞り込みは記録しない（学習量に入れない）。
 */
import { STAR_RULES } from './quest-config.js';
import { bestStarsOf, isWorldCleared } from './quest-unlocks.js';

/** モンスターの種類（将来の実績・画像の差し替え用。図鑑の絞り込みには使わない） */
export const MONSTER_TYPES = Object.freeze({
  slime: 'スライム系',
  animal: '動物系',
  ghost: 'ゴースト系',
  golem: 'ゴーレム系',
  knight: 'ナイト系',
  mage: '魔法使い系',
  dragon: 'ドラゴン系',
  other: 'その他',
});

/** チャプター（場合の数編・確率編） */
export const QUEST_CHAPTERS = Object.freeze([
  Object.freeze({ id: 1, code: 'CHAPTER 1', name: '場合の数編' }),
  Object.freeze({ id: 2, code: 'CHAPTER 2', name: '確率編' }),
]);

export const chapterOf = (world) => (world?.chapter ?? (world?.number <= 4 ? 1 : 2));

/** 図鑑の状態：unseen（未遭遇）／seen（遭遇済み・未撃破）／defeated（撃破済み）／perfect（★3で撃破） */
export const COLLECTION_STATES = Object.freeze(['unseen', 'seen', 'defeated', 'perfect']);

/** 図鑑の絞り込み（収集状態） */
export const COLLECTION_FILTERS = Object.freeze([
  Object.freeze({ id: 'all', label: 'すべて' }),
  Object.freeze({ id: 'defeated', label: '撃破済み' }),
  Object.freeze({ id: 'undefeated', label: '未撃破' }),
  Object.freeze({ id: 'not-perfect', label: '★3未達成' }),
]);

/** モンスターが登場するステージ（データの最初のもの） */
export function stageOfEnemy(catalog, enemyId) {
  return catalog.stages.find((s) => s.enemyId === enemyId) ?? null;
}

/** 1体の図鑑の記録（表示用） */
export function collectionEntry(catalog, records, enemy) {
  const stage = stageOfEnemy(catalog, enemy.id);
  const world = catalog.world(stage?.worldId ?? enemy.worldId);
  const r = records?.enemies?.[enemy.id] ?? {};
  const bestStars = stage ? bestStarsOf(records, stage.id) : 0;
  const defeated = Boolean(r.defeated) || bestStars >= 1;
  const encountered = defeated || Boolean(r.encountered);
  let state = 'unseen';
  if (defeated) state = bestStars >= STAR_RULES.max ? 'perfect' : 'defeated';
  else if (encountered) state = 'seen';
  const count = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
  return {
    enemy,
    stage,
    world,
    chapter: chapterOf(world),
    state,
    encountered,
    defeated,
    perfect: state === 'perfect',
    bestStars,
    encounters: Math.max(count(r.encounters), encountered ? 1 : 0),
    defeats: Math.max(count(r.defeats), defeated ? 1 : 0),
    firstDefeatedAt: r.firstDefeatedAt ?? (defeated ? records?.stages?.[stage?.id]?.firstClearedAt ?? null : null),
    lastDefeatedAt: r.lastDefeatedAt ?? (defeated ? records?.stages?.[stage?.id]?.lastClearedAt ?? null : null),
  };
}

/**
 * 学習コースの図鑑（小6以上：WORLD 01〜04 の20体、中2以上：50体）。図鑑番号の順。
 * 実装済みでプレイできるステージに登場するモンスターだけを対象にする。
 */
export function collectionEntries(catalog, records, grade) {
  const stageEnemyIds = new Set(catalog.playableStagesForGrade(grade).map((s) => s.enemyId));
  return catalog.enemies
    .filter((e) => stageEnemyIds.has(e.id))
    .slice()
    .sort((a, b) => a.number - b.number)
    .map((e) => collectionEntry(catalog, records, e));
}

/** 図鑑のまとめ（収集数＝撃破数、収集率、★3撃破数） */
export function collectionSummary(entries) {
  const total = entries.length;
  const collected = entries.filter((e) => e.defeated).length;
  const perfect = entries.filter((e) => e.perfect).length;
  return {
    total,
    collected,
    perfect,
    seen: entries.filter((e) => e.encountered).length,
    rate: total ? Math.floor((collected / total) * 100) : 0,
    perfectRate: total ? Math.floor((perfect / total) * 100) : 0,
    complete: total > 0 && collected === total,
    perfectComplete: total > 0 && perfect === total,
  };
}

/** 図鑑の絞り込み（worldId：'all' かワールドID、state：COLLECTION_FILTERS の id） */
export function filterCollection(entries, { worldId = 'all', state = 'all' } = {}) {
  return entries.filter((e) => {
    if (worldId !== 'all' && e.world?.id !== worldId) return false;
    if (state === 'defeated') return e.defeated;
    if (state === 'undefeated') return !e.defeated;
    if (state === 'not-perfect') return !e.perfect;
    return true;
  });
}

/** チャプターの攻略状況（ワールド・ステージ・スター・モンスター）。学習コースで表示する範囲だけ */
export function chapterProgress(catalog, records, chapterId, grade) {
  const worlds = catalog.worldsForGrade(grade).filter((w) => chapterOf(w) === chapterId && catalog.isPlayableWorld(w.id));
  const stages = worlds.flatMap((w) => catalog.stagesOfWorld(w.id)).filter((s) => catalog.isPlayableStage(s.id));
  const enemyIds = new Set(stages.map((s) => s.enemyId));
  const entries = collectionEntries(catalog, records, grade).filter((e) => enemyIds.has(e.enemy.id));
  return {
    chapter: QUEST_CHAPTERS.find((c) => c.id === chapterId) ?? null,
    worlds: worlds.length,
    clearedWorlds: worlds.filter((w) => isWorldCleared(catalog, records, w.id)).length,
    stages: stages.length,
    clearedStages: stages.filter((s) => bestStarsOf(records, s.id) >= 1).length,
    stars: stages.reduce((n, s) => n + bestStarsOf(records, s.id), 0),
    maxStars: stages.length * STAR_RULES.max,
    monsters: entries.length,
    defeatedMonsters: entries.filter((e) => e.defeated).length,
    perfectMonsters: entries.filter((e) => e.perfect).length,
  };
}

/** チャプターの攻略（チャプターのすべてのワールドのボスを撃破） */
export function isChapterCleared(catalog, records, chapterId, grade = 'junior2') {
  const p = chapterProgress(catalog, records, chapterId, grade);
  return p.worlds > 0 && p.clearedWorlds === p.worlds;
}

/** 全ワールド攻略（学習コースで遊べるすべてのワールドのボスを撃破。WORLD 10 の撃破だけでは成立しない） */
export function isAllWorldClear(catalog, records, grade = 'junior2') {
  const worlds = catalog.worldsForGrade(grade).filter((w) => catalog.isPlayableWorld(w.id));
  return worlds.length > 0 && worlds.every((w) => isWorldCleared(catalog, records, w.id));
}

/** 全ステージ完全攻略（学習コースで遊べるすべてのステージで★3） */
export function isPerfectQuest(catalog, records, grade = 'junior2') {
  const stages = catalog.playableStagesForGrade(grade);
  return stages.length > 0 && stages.every((s) => bestStarsOf(records, s.id) >= STAR_RULES.max);
}

/**
 * 達成状況のスナップショット（挑戦の前後で比べて、新しく達成したものを見つける）。
 * 図鑑の完成は、学習コースに関係なく WORLD 01〜04（20体）・05〜10（30体）・全50体で判定する。
 */
export function questSnapshot(catalog, records, grade) {
  const all = collectionEntries(catalog, records, 'junior2');
  const byChapter = (id) => all.filter((e) => e.chapter === id);
  const done = (list) => list.length > 0 && list.every((e) => e.defeated);
  const worlds = {};
  for (const w of catalog.worlds) {
    const list = all.filter((e) => e.world?.id === w.id);
    worlds[w.id] = { collection: done(list) };
  }
  return {
    grade,
    defeated: new Set(all.filter((e) => e.defeated).map((e) => e.enemy.id)),
    perfect: new Set(all.filter((e) => e.perfect).map((e) => e.enemy.id)),
    worlds,
    chapterCollection: { 1: done(byChapter(1)), 2: done(byChapter(2)) },
    allMonsters: done(all),
    chapterClear: { 1: isChapterCleared(catalog, records, 1, 'junior2'), 2: isChapterCleared(catalog, records, 2, 'junior2') },
    allWorldClear: isAllWorldClear(catalog, records, 'junior2'),
    perfectQuest: isPerfectQuest(catalog, records, grade),
  };
}

/**
 * 挑戦の前後のスナップショットから、新しく達成したものを求める（結果画面に1つにまとめて表示する）。
 * @returns {{ newMonster, perfectDefeat, worldCollection, chapterCollection:number[], allMonsters, chapterClear:number|null,
 *   allWorldClear, perfectQuest }}
 */
export function questAchievements(before, after, { enemyId, worldId } = {}) {
  const chapterCollection = [1, 2].filter((c) => !before.chapterCollection[c] && after.chapterCollection[c]);
  const chapterClears = [1, 2].filter((c) => !before.chapterClear[c] && after.chapterClear[c]);
  return {
    newMonster: Boolean(enemyId) && !before.defeated.has(enemyId) && after.defeated.has(enemyId),
    perfectDefeat: Boolean(enemyId) && !before.perfect.has(enemyId) && after.perfect.has(enemyId),
    worldCollection: Boolean(worldId) && !before.worlds[worldId]?.collection && Boolean(after.worlds[worldId]?.collection),
    chapterCollection,
    allMonsters: !before.allMonsters && after.allMonsters,
    chapterClear: chapterClears[0] ?? null,
    allWorldClear: !before.allWorldClear && after.allWorldClear,
    perfectQuest: !before.perfectQuest && after.perfectQuest,
  };
}

/** 日時の表示（YYYY/MM/DD HH:MM。記録がなければ「－」） */
export function formatQuestDate(iso) {
  if (!iso) return '－';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '－';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * 開発者確認画面の図鑑プレビュー用の一時的な記録（保存データは変更しない）。
 * kind：none（全員未遭遇）／partial（一部遭遇・一部撃破）／world（WORLD 01 の5体）／chapter1（20体）／
 *       chapter2（確率編30体）／all（50体）／perfect（全150スター）
 */
export function previewQuestRecords(catalog, kind) {
  const records = { stages: {}, enemies: {} };
  const at = '2026-01-01T09:00:00.000Z';
  const clear = (stage, stars) => {
    records.stages[stage.id] = {
      attempts: 1, clears: 1, failures: 0, abandonedAttempts: 0, bestStars: stars, bestWrongCount: 0, totalCorrect: 1, totalIncomplete: 0,
      totalPlayTime: 60, totalWrongCount: 0, totalHintCount: 0, firstClearedAt: at, lastClearedAt: at, bestStarsAt: at, lastPlayedAt: at,
    };
    records.enemies[stage.enemyId] = {
      encountered: true, defeated: true, encounters: 1, defeats: 1, firstEncounteredAt: at, firstDefeatedAt: at, lastDefeatedAt: at,
    };
  };
  const meet = (stage) => {
    records.enemies[stage.enemyId] = {
      encountered: true, defeated: false, encounters: 1, defeats: 0, firstEncounteredAt: at, firstDefeatedAt: null, lastDefeatedAt: null,
    };
  };
  const stages = catalog.stages.slice().sort((a, b) => (catalog.world(a.worldId)?.number ?? 0) - (catalog.world(b.worldId)?.number ?? 0) || a.number - b.number);
  stages.forEach((s, i) => {
    const w = catalog.world(s.worldId);
    const ch = chapterOf(w);
    switch (kind) {
      case 'partial':
        if (w.number === 1) clear(s, (i % 3) + 1);
        else if (w.number === 2 && s.number <= 2) clear(s, s.number === 1 ? 3 : 1);
        else if (w.number === 2 && s.number === 3) meet(s);
        else if (w.number === 5 && s.number === 1) meet(s);
        break;
      case 'world':
        if (w.number === 1) clear(s, s.number === 2 ? 3 : 2);
        break;
      case 'chapter1':
        if (ch === 1) clear(s, (i % 3) + 1);
        break;
      case 'chapter2':
        if (ch === 2) clear(s, (i % 3) + 1);
        break;
      case 'all':
        clear(s, (i % 3) + 1);
        break;
      case 'perfect':
        clear(s, 3);
        break;
      default:
        break;
    }
  });
  return records;
}
