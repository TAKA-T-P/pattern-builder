/**
 * ステージ・ワールドの解放と攻略状況。DOM に依存しない。
 *
 * 解放フラグは保存しない。保存した最高スター数（questRecords.stages[id].bestStars）とデータの前提条件から毎回求める。
 *   - ワールド：initiallyUnlocked、または unlockAfterWorldIds のワールドをすべて攻略（ボスを撃破）
 *   - ステージ：ワールドが解放されていて、前提ステージ（prerequisiteStageIds）をすべて★1以上でクリア
 *   - 攻略済み（WORLD CLEAR!）：ボスを★1以上でクリア ／ 完全攻略（WORLD COMPLETE!）：全ステージ★3
 * 未実装のワールド・ステージは、解放条件を満たしていてもプレイできない（COMING SOON）。
 * 集計は、データにある実装済みのステージだけで行う（保存データにある未知のステージIDは数えない）。
 */
import { STAR_RULES } from './quest-config.js';

export function bestStarsOf(records, stageId) {
  const n = records?.stages?.[stageId]?.bestStars;
  return Number.isInteger(n) ? Math.max(0, Math.min(STAR_RULES.max, n)) : 0;
}

export function isStageCleared(records, stageId) {
  return bestStarsOf(records, stageId) >= 1;
}

/** ワールドの攻略（ボスのステージを★1以上でクリア。ボスがいないワールドは全ステージ） */
export function isWorldCleared(catalog, records, worldId) {
  const stages = catalog.stagesOfWorld(worldId);
  if (!stages.length || !catalog.world(worldId)?.implemented) return false;
  const bosses = stages.filter((s) => s.isBoss);
  return (bosses.length ? bosses : stages).every((s) => isStageCleared(records, s.id));
}

/** ワールドの完全攻略（全ステージ★3） */
export function isWorldComplete(catalog, records, worldId) {
  const stages = catalog.stagesOfWorld(worldId).filter((s) => catalog.isPlayableStage(s.id));
  return stages.length > 0 && stages.every((s) => bestStarsOf(records, s.id) >= STAR_RULES.max);
}

export function isWorldUnlocked(catalog, records, worldId) {
  const w = catalog.world(worldId);
  if (!w) return false;
  if (w.initiallyUnlocked) return true;
  const after = w.unlockAfterWorldIds ?? [];
  return after.length > 0 && after.every((id) => isWorldCleared(catalog, records, id));
}

export function isStageUnlocked(catalog, records, stageId) {
  const s = catalog.stage(stageId);
  if (!s || !isWorldUnlocked(catalog, records, s.worldId)) return false;
  return (s.prerequisiteStageIds ?? []).every((p) => isStageCleared(records, p));
}

/** ステージがいまプレイできるか（解放済み・実装済み） */
export function canPlayStage(catalog, records, stageId) {
  return catalog.isPlayableStage(stageId) && isStageUnlocked(catalog, records, stageId);
}

/** ステージの状態：coming-soon（未実装）／locked／open（未クリア）／cleared／perfect（★3） */
export function stageStatus(catalog, records, stageId) {
  if (!catalog.isPlayableStage(stageId)) return 'coming-soon';
  if (!isStageUnlocked(catalog, records, stageId)) return 'locked';
  const best = bestStarsOf(records, stageId);
  if (best >= STAR_RULES.max) return 'perfect';
  return best >= 1 ? 'cleared' : 'open';
}

/** ワールドの状態：coming-soon／locked／open（未挑戦）／in-progress（攻略中）／cleared／complete */
export function worldStatus(catalog, records, worldId) {
  if (!catalog.isPlayableWorld(worldId)) return 'coming-soon';
  if (!isWorldUnlocked(catalog, records, worldId)) return 'locked';
  if (isWorldComplete(catalog, records, worldId)) return 'complete';
  if (isWorldCleared(catalog, records, worldId)) return 'cleared';
  const any = catalog.stagesOfWorld(worldId).some((s) => bestStarsOf(records, s.id) > 0);
  return any ? 'in-progress' : 'open';
}

/** ワールドの解放条件の説明（未解放のとき） */
export function unlockConditionText(catalog, worldId) {
  const w = catalog.world(worldId);
  const names = (w?.unlockAfterWorldIds ?? []).map((id) => {
    const x = catalog.world(id);
    return x ? `WORLD ${String(x.number).padStart(2, '0')}「${x.name}」` : id;
  });
  return names.length ? `${names.join('と')}を攻略すると解放` : '';
}

/** ワールドのスター（実装済みのステージだけ） */
export function worldStars(catalog, records, worldId) {
  const stages = catalog.stagesOfWorld(worldId).filter((s) => catalog.isPlayableStage(s.id));
  return {
    stars: stages.reduce((n, s) => n + bestStarsOf(records, s.id), 0),
    max: stages.length * STAR_RULES.max,
    cleared: stages.filter((s) => isStageCleared(records, s.id)).length,
    total: stages.length,
  };
}

/**
 * 学習コースで遊べる範囲の攻略状況（タイトル・ワールド選択・学習記録で表示）。
 * スター数の分母は、いまの学習コースでプレイできる実装済みのステージ数 × 3。
 */
export function questProgress(catalog, records, grade) {
  const worlds = catalog.worldsForGrade(grade);
  const stages = catalog.playableStagesForGrade(grade);
  const playableWorlds = worlds.filter((w) => catalog.isPlayableWorld(w.id));
  const enemyIds = new Set(stages.map((s) => s.enemyId));
  const current = playableWorlds.find((w) => isWorldUnlocked(catalog, records, w.id) && !isWorldCleared(catalog, records, w.id))
    ?? playableWorlds.filter((w) => isWorldUnlocked(catalog, records, w.id)).pop() ?? null;
  return {
    stars: stages.reduce((n, s) => n + bestStarsOf(records, s.id), 0),
    maxStars: stages.length * STAR_RULES.max,
    clearedStages: stages.filter((s) => isStageCleared(records, s.id)).length,
    totalStages: stages.length,
    clearedWorlds: playableWorlds.filter((w) => isWorldCleared(catalog, records, w.id)).length,
    completeWorlds: playableWorlds.filter((w) => isWorldComplete(catalog, records, w.id)).length,
    playableWorlds: playableWorlds.length,
    // 撃破数：敵の撃破記録、またはその敵のステージを★1以上でクリアした記録（Ver. 0.7.0 の記録も数える）
    defeatedEnemies: [...enemyIds].filter((id) => records?.enemies?.[id]?.defeated || stages.some((s) => s.enemyId === id && isStageCleared(records, s.id))).length,
    perfectEnemies: [...enemyIds].filter((id) => stages.some((s) => s.enemyId === id && bestStarsOf(records, s.id) >= STAR_RULES.max)).length,
    totalEnemies: enemyIds.size,
    currentWorld: current,
    currentWorldStatus: current ? worldStatus(catalog, records, current.id) : null,
  };
}

/** 次のステージ（同じワールドの、データで次に並んでいるステージ） */
export function nextStageOf(catalog, stageId) {
  const s = catalog.stage(stageId);
  if (!s) return null;
  const list = catalog.stagesOfWorld(s.worldId);
  const i = list.findIndex((x) => x.id === stageId);
  return list[i + 1] ?? null;
}
