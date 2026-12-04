/**
 * パターン・クエストの記録（保存データ draft への記録・検証・表示用の集計）。DOM・localStorage には依存しない。
 *
 * 保存データ：
 *   questRecords: {
 *     stages: { [ステージID]: { attempts, clears, failures, abandonedAttempts, bestStars, bestWrongCount, totalCorrect,
 *               totalIncomplete, totalPlayTime（秒）, totalWrongCount, totalHintCount, firstClearedAt, lastClearedAt,
 *               bestStarsAt, lastPlayedAt } },
 *     enemies: { [敵ID]: { encountered, defeated, encounters, defeats, firstEncounteredAt, firstDefeatedAt, lastDefeatedAt } } }
 *   activeQuest: null | { attemptId, stageId, enemyId, startedAt, tabId }（挑戦中。再読み込みで途中終了として1回だけ処理）
 *
 * 合計スター数・クリアしたステージ数・攻略したワールド数・解放状況は保存せず、ステージごとの最高スター数から求める
 * （quest-unlocks.js）。同じ情報を2か所に持たないので食い違わない。
 * 学年（学習コース）では分けない（WORLD 01〜04 の記録は小6・中2で共通）。
 * 未知のステージID・敵ID（新しいバージョンのデータ）は消さずに残すが、画面の集計には使わない。
 * クエストの正解は、学習量（プレイ回数・解答数・プレイ時間・学習した日）にだけ含め、通常の正解率・カテゴリ別の成績・
 * パーフェクトチャレンジ・段位認定の記録には入れない。
 */
import { SAVE_LIMITS } from '../config.js';
import { localDateKey, pushProcessed } from '../records/statistics.js';
import { QUEST_PLAY_MODE, STAR_RULES } from './quest-config.js';
import { mergeBestStars } from './quest-stars.js';

const ID = /^[0-9a-z][0-9a-z-]{0,39}$/;
export const QUEST_STAGE_FIELDS = Object.freeze([
  'attempts', 'clears', 'failures', 'abandonedAttempts', 'bestStars', 'totalCorrect', 'totalIncomplete', 'totalPlayTime',
  'totalWrongCount', 'totalHintCount',
]);
export const QUEST_ENEMY_FIELDS = Object.freeze(['encounters', 'defeats']);

export function emptyQuestRecords() {
  return { stages: {}, enemies: {} };
}

export function emptyStageRecord() {
  return {
    attempts: 0,
    clears: 0,
    failures: 0,
    abandonedAttempts: 0,
    bestStars: 0,
    bestWrongCount: null,
    totalCorrect: 0,
    totalIncomplete: 0,
    totalPlayTime: 0,
    totalWrongCount: 0,
    totalHintCount: 0,
    firstClearedAt: null,
    lastClearedAt: null,
    bestStarsAt: null,
    lastPlayedAt: null,
  };
}

export function emptyEnemyRecord() {
  return {
    encountered: false, defeated: false, encounters: 0, defeats: 0, firstEncounteredAt: null, firstDefeatedAt: null, lastDefeatedAt: null,
  };
}

function questRoot(draft) {
  if (!draft.questRecords || typeof draft.questRecords !== 'object' || Array.isArray(draft.questRecords)) draft.questRecords = emptyQuestRecords();
  draft.questRecords.stages ??= {};
  draft.questRecords.enemies ??= {};
  return draft.questRecords;
}

function stageRecord(draft, id) {
  const root = questRoot(draft);
  const r = root.stages[id] ?? (root.stages[id] = emptyStageRecord());
  for (const [k, v] of Object.entries(emptyStageRecord())) if (r[k] === undefined) r[k] = v;
  return r;
}

function enemyRecord(draft, id) {
  const root = questRoot(draft);
  const r = root.enemies[id] ?? (root.enemies[id] = emptyEnemyRecord());
  for (const [k, v] of Object.entries(emptyEnemyRecord())) if (r[k] === undefined) r[k] = v;
  return r;
}

/** 表示用：記録（なければ空の記録） */
export function readStageRecord(data, id) {
  return { ...emptyStageRecord(), ...(data?.questRecords?.stages?.[id] ?? {}) };
}

/**
 * 挑戦を始めたとき（問題を用意できて、バトルが始まるとき）。挑戦回数と、敵との遭遇を記録する。
 * @param {object} a { attemptId, stageId, enemyId, startedAt(ISO), tabId }
 */
export function recordQuestStart(draft, a) {
  const r = stageRecord(draft, a.stageId);
  r.attempts += 1;
  r.lastPlayedAt = a.startedAt;
  if (a.enemyId) {
    const e = enemyRecord(draft, a.enemyId);
    e.encountered = true;
    e.encounters += 1;
    e.firstEncounteredAt = e.firstEncounteredAt ?? a.startedAt;
  }
  draft.activeQuest = { ...a };
  return r;
}

/**
 * 途中終了（もどる・再読み込み・タブを閉じた）。同じ挑戦は1回だけ数える。
 * クリア回数・最高スター・撃破・解放は変えない。学習量にも入れない。
 */
export function recordQuestAbandon(draft, attemptId, stageId, now = new Date()) {
  if (draft.activeQuest?.attemptId === attemptId) draft.activeQuest = null;
  if (draft.processedIds.includes(attemptId)) return false;
  const r = stageRecord(draft, stageId);
  r.abandonedAttempts += 1;
  r.lastPlayedAt = now.toISOString();
  pushProcessed(draft, attemptId);
  return true;
}

/**
 * クリア・失敗した挑戦の記録（同じ挑戦は1回だけ）。
 * @param {object} p { attemptId, stageId, enemyId, grade, summary（summarizeQuest）, completedAt(Date), label }
 * @returns {false | { record, previousBest, bestStars, newBest, firstClear, firstDefeat }}
 */
export function recordQuestResult(draft, p) {
  if (p.persistResults === false) return false;
  if (draft.activeQuest?.attemptId === p.attemptId) draft.activeQuest = null;
  if (draft.processedIds.includes(p.attemptId)) return false;
  const s = p.summary;
  const r = stageRecord(draft, p.stageId);
  const at = (p.completedAt ?? new Date()).toISOString();
  const previousBest = r.bestStars;
  const firstClear = s.cleared && r.clears === 0;
  let firstDefeat = false;
  r.lastPlayedAt = at;
  r.totalCorrect += s.correctCount;
  r.totalIncomplete += s.failed ? 1 : 0;
  r.totalPlayTime += Math.max(0, Math.round((s.playMs ?? 0) / 1000));
  r.totalWrongCount += s.wrongCount;
  r.totalHintCount += s.hintCount;
  if (s.cleared) {
    r.clears += 1;
    r.firstClearedAt = r.firstClearedAt ?? at;
    r.lastClearedAt = at;
    r.bestWrongCount = r.bestWrongCount === null ? s.wrongCount : Math.min(r.bestWrongCount, s.wrongCount);
    const best = mergeBestStars(previousBest, s.stars);
    if (best > previousBest) r.bestStarsAt = at;
    r.bestStars = Math.min(STAR_RULES.max, best);
    if (p.enemyId) {
      const e = enemyRecord(draft, p.enemyId);
      firstDefeat = !e.defeated;
      e.encountered = true;
      e.defeated = true;
      e.defeats += 1;
      e.firstDefeatedAt = e.firstDefeatedAt ?? at;
      e.lastDefeatedAt = at;
    }
  } else {
    r.failures += 1;
  }
  // 学習量（プレイ回数・解答数・プレイ時間・学習した日・学習履歴）にだけ含める。正解率・カテゴリ別には入れない
  const questions = s.correctCount;
  const elapsedMs = Math.max(0, Math.round(s.playMs ?? 0));
  const totalsKey = `${p.grade}|${QUEST_PLAY_MODE}`;
  const totals = draft.stats.totals[totalsKey] ?? (draft.stats.totals[totalsKey] = {
    sessions: 0, questions: 0, first: 0, final: 0, elapsedMs: 0,
  });
  totals.sessions += 1;
  totals.questions += questions;
  totals.elapsedMs += elapsedMs;
  const day = localDateKey(p.completedAt ?? new Date());
  if (!draft.studyDays.includes(day)) draft.studyDays.push(day);
  const d = draft.daily[day] ?? (draft.daily[day] = {
    sessions: 0, questions: 0, scored: 0, first: 0, elapsedMs: 0,
  });
  d.sessions += 1;
  d.questions += questions;
  d.elapsedMs += elapsedMs;
  const days = Object.keys(draft.daily).sort();
  for (const old of days.slice(0, Math.max(0, days.length - SAVE_LIMITS.dailyDays))) delete draft.daily[old];
  const notes = [];
  if (firstClear) notes.push('FIRST CLEAR!');
  if (s.cleared && r.bestStars > previousBest && previousBest > 0) notes.push('NEW RECORD!');
  draft.recentSessions.unshift({
    id: p.attemptId,
    playMode: QUEST_PLAY_MODE,
    at,
    grade: p.grade,
    questStage: p.stageId,
    questCleared: s.cleared,
    questStars: s.stars,
    correct: s.correctCount,
    wrong: s.wrongCount,
    questionCount: questions,
    firstTryCount: 0,
    elapsedMs,
    label: p.label ?? null,
    notes,
  });
  if (draft.recentSessions.length > SAVE_LIMITS.recentSessions) draft.recentSessions.length = SAVE_LIMITS.recentSessions;
  pushProcessed(draft, p.attemptId);
  return {
    record: r,
    previousBest,
    bestStars: r.bestStars,
    newBest: s.cleared && r.bestStars > previousBest,
    firstClear,
    firstDefeat,
  };
}

/** 記録の合計（学習記録のクエストのまとめ） */
export function questTotals(data, stageIds = null) {
  const stages = data?.questRecords?.stages ?? {};
  const ids = stageIds ?? Object.keys(stages);
  const sum = (f) => ids.reduce((n, id) => n + (Number(stages[id]?.[f]) || 0), 0);
  return {
    attempts: sum('attempts'),
    clears: sum('clears'),
    failures: sum('failures'),
    abandoned: sum('abandonedAttempts'),
    totalCorrect: sum('totalCorrect'),
    totalPlayTime: sum('totalPlayTime'),
    totalWrongCount: sum('totalWrongCount'),
    totalHintCount: sum('totalHintCount'),
  };
}

/** 古い保存データ（Ver. 0.6.6 以前）にはクエストの記録がないので、初期状態を補う */
export function migrateQuestRecords(data) {
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObject(data.questRecords)) data.questRecords = emptyQuestRecords();
  if (!isObject(data.questRecords.stages)) data.questRecords.stages = {};
  if (!isObject(data.questRecords.enemies)) data.questRecords.enemies = {};
  if (data.activeQuest === undefined) data.activeQuest = null;
  return data;
}

/** 保存データのクエストの記録の検証（引継ぎコードの読み込みでも使う） */
export function validateQuestRecords(qr, errors) {
  if (qr === undefined) return;
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const isCount = (v) => Number.isInteger(v) && v >= 0 && v <= 1e9;
  const isIso = (v) => v === null || v === undefined || (typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v)));
  if (!isObj(qr) || !isObj(qr.stages ?? {}) || !isObj(qr.enemies ?? {})) {
    errors.push('クエストの記録が不正です');
    return;
  }
  const stageKeys = Object.keys(qr.stages ?? {});
  if (stageKeys.length > 500) errors.push('クエストのステージの記録が多すぎます');
  for (const id of stageKeys) {
    const r = qr.stages[id];
    if (!ID.test(id) || !isObj(r)) {
      errors.push(`クエストの記録 ${id} が不正です`);
      continue;
    }
    for (const f of QUEST_STAGE_FIELDS) if (r[f] !== undefined && !isCount(r[f])) errors.push(`クエストの記録 ${id}.${f} が0以上の整数ではありません`);
    if ((r.bestStars ?? 0) > STAR_RULES.max) errors.push(`クエストの記録 ${id} のスターが多すぎます`);
    if ((r.clears ?? 0) + (r.failures ?? 0) + (r.abandonedAttempts ?? 0) > (r.attempts ?? 0)) errors.push(`クエストの記録 ${id} の回数が合いません`);
    if ((r.bestStars ?? 0) > 0 && (r.clears ?? 0) < 1) errors.push(`クエストの記録 ${id} のスターとクリア回数が合いません`);
    if (r.bestWrongCount !== undefined && r.bestWrongCount !== null && !isCount(r.bestWrongCount)) errors.push(`クエストの記録 ${id}.bestWrongCount が不正です`);
    for (const f of ['firstClearedAt', 'lastClearedAt', 'bestStarsAt', 'lastPlayedAt']) if (!isIso(r[f])) errors.push(`クエストの記録 ${id} の日時が不正です`);
  }
  const enemyKeys = Object.keys(qr.enemies ?? {});
  if (enemyKeys.length > 500) errors.push('クエストのキャラクターの記録が多すぎます');
  for (const id of enemyKeys) {
    const e = qr.enemies[id];
    if (!ID.test(id) || !isObj(e)) {
      errors.push(`キャラクターの記録 ${id} が不正です`);
      continue;
    }
    for (const f of QUEST_ENEMY_FIELDS) if (e[f] !== undefined && !isCount(e[f])) errors.push(`キャラクターの記録 ${id}.${f} が不正です`);
    if (e.defeated && !e.encountered) errors.push(`キャラクターの記録 ${id} の撃破と遭遇が合いません`);
    if ((e.defeats ?? 0) > (e.encounters ?? 0)) errors.push(`キャラクターの記録 ${id} の撃破回数が遭遇回数より多くなっています`);
    for (const f of ['firstEncounteredAt', 'firstDefeatedAt', 'lastDefeatedAt']) if (!isIso(e[f])) errors.push(`キャラクターの記録 ${id} の日時が不正です`);
  }
}
