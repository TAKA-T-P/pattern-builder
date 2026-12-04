/**
 * パターン・クエストのデータ（ワールド・ステージ・敵キャラクター）の読み込みと参照。DOM には依存しない。
 *
 * データの検証は quest-validator.js の validateQuestData で行い、エラーのあるステージは「実装済み」として扱わない
 * （プレイできない・スター数の分母に入れない）。ワールド・ステージ・敵は ID で参照する。
 * WORLD 02 以降も、data/quest-*.json にデータを足すだけで追加できる（画面の処理は変えない）。
 */
import { MISSIONS, MIXED_MISSION, QUEST_DEFAULTS, STAR_RULES } from './quest-config.js';
import { validateQuestData } from './quest-validator.js';

/** 1つの出題定義から出題される問題の数（比較問題は2問） */
export function definitionQuestionCount(def) {
  return MISSIONS[def?.mission]?.pair ? 2 : 1;
}

/** ステージで実際に出題される問題の数（＝敵のHP） */
export function stageQuestionCount(stage) {
  return (stage?.questions ?? []).reduce((n, d) => n + definitionQuestionCount(d), 0);
}

/** ステージの見出しのミッション（1種類ならそのミッション、複数なら「総合」） */
export function stageMission(stage) {
  const ids = [...new Set((stage?.questions ?? []).map((d) => d.mission))];
  return ids.length === 1 ? MISSIONS[ids[0]] ?? MIXED_MISSION : MIXED_MISSION;
}

/**
 * @param {object} worldsJson { worlds }
 * @param {object} stagesJson { stages }
 * @param {object} enemiesJson { enemies }
 * @param {object} [o] { templateIds: 登録済みのテンプレートID（出題条件の確認に使う） }
 */
export function createQuestCatalog(worldsJson, stagesJson, enemiesJson, o = {}) {
  const worlds = (worldsJson?.worlds ?? []).slice().sort((a, b) => a.number - b.number);
  const stages = stagesJson?.stages ?? [];
  const enemies = enemiesJson?.enemies ?? [];
  const { errors, invalidStageIds } = validateQuestData({ worlds, stages, enemies }, o);
  const worldById = new Map(worlds.map((w) => [w.id, w]));
  const stageById = new Map(stages.map((s) => [s.id, s]));
  const enemyById = new Map(enemies.map((e) => [e.id, e]));

  const catalog = {
    worlds,
    stages,
    enemies,
    errors,
    invalidStageIds,
    world: (id) => worldById.get(id) ?? null,
    stage: (id) => stageById.get(id) ?? null,
    enemy: (id) => enemyById.get(id) ?? null,
    /** 学習コースで表示するワールド（小6以上：WORLD 01〜04、中2以上：01〜10） */
    worldsForGrade: (grade) => worlds.filter((w) => (w.grades ?? []).includes(grade)),
    /** ステージがプレイできる（実装済みで、データの検証に通った） */
    isPlayableStage: (id) => {
      const s = stageById.get(id);
      const w = s ? worldById.get(s.worldId) : null;
      return Boolean(s && w && s.implemented && w.implemented && !invalidStageIds.has(id));
    },
    /** ワールドがプレイできる（実装済みで、プレイできるステージが1つ以上ある） */
    isPlayableWorld: (id) => {
      const w = worldById.get(id);
      return Boolean(w?.implemented) && (w.stageIds ?? []).some((sid) => catalog.isPlayableStage(sid));
    },
    /** ワールドのステージ（データの並び順） */
    stagesOfWorld: (id) => (worldById.get(id)?.stageIds ?? []).map((sid) => stageById.get(sid)).filter(Boolean),
    /** プレイできるステージ（スター数・攻略率の分母。未実装のステージは入れない） */
    playableStagesForGrade: (grade) => catalog.worldsForGrade(grade)
      .flatMap((w) => catalog.stagesOfWorld(w.id))
      .filter((s) => catalog.isPlayableStage(s.id)),
    /** 学習コースで獲得できるスターの最大数（実装済みのステージ × 3） */
    maxStarsForGrade: (grade) => catalog.playableStagesForGrade(grade).length * STAR_RULES.max,
    playerHpOf: (stage) => Math.min(QUEST_DEFAULTS.maxPlayerHp, Math.max(1, Number(stage?.playerHp) || QUEST_DEFAULTS.playerHp)),
    enemyHpOf: (stage) => stageQuestionCount(stage),
  };
  return catalog;
}
