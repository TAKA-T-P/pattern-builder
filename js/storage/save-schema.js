/**
 * 保存データ（学習記録）の形式・初期値・検証・移行。
 *
 * 保存データの形式（schemaVersion 1）
 * {
 *   appId: 'pattern-builder', schemaVersion: 1, appVersion, profileId, revision, createdAt, updatedAt,
 *   settings: { selectedGrade, gradeConfirmed, training: {…}, challenge: { [学習コース]: { courseId, difficulty } }, sound: { enabled, volume } },
 *   stats: {
 *     cells:  { '学年|カテゴリ|難易度|形式|学習内容|学習モード': { q, first, final, hint, solution, perfect, elapsedMs } },
 *     steps:  { '学年|学習ステップ|対象|学習モード': { n, first, final, wrong, hint } },
 *     errors: { '学年|誤りの分類|学習モード': { occurrences, questions } },
 *     totals: { [学習モード]: { sessions, questions, first, final, elapsedMs } },
 *   },
 *   challengeRecords: { '学年:コース': { attempts, completedAttempts, abandonedAttempts, perfectCount, starCount,
 *                         currentStreak, bestStreak, lastPlayedAt, lastPerfectAt, unlockedTitles } }（Ver. 0.6.3 から難易度をまとめた）,
 *   lessonProgress: { 'lesson-01': { status, completedCount, clearedCount, lastResult, firstCompletedAt, firstClearedAt, lastCompletedAt } },
 *   studyDays: ['YYYY-MM-DD', …]（学習した日。重複なし・すべて残す）,
 *   pastStudyDays: studyDays に日付の無い、学習した日の数（PB2 の引継ぎコードは直近30日の日付だけを運ぶ。
 *                  学習した日の合計 = studyDays.length + pastStudyDays）,
 *   daily: { 'YYYY-MM-DD': { sessions, questions, first, elapsedMs } }（直近365日分）,
 *   recentSessions: [ … ]（直近100件）, recentQuestions: [ … ]（直近200問）,
 *   processedIds: [ … ]（集計済みのセッション・チャレンジのID。二重集計を防ぐ）,
 *   activeChallenge: null | { attemptId, challengeKey, startedAt, status, eligible, firstFailure, tabId, heartbeatAt },
 *   rankRecords: { counting | probability: { attempts, completedAttempts, abandonedAttempts, bestScore, bestRank, … } }（Ver. 0.6.0 段位認定）,
 *   activeRank: null | { attemptId, course, startedAt, tabId, heartbeatAt }（段位認定のプレイ中）,
 *   questRecords: { stages: { [ステージID]: {…} }, enemies: { [敵ID]: {…} } }（Ver. 0.7.0 パターン・クエスト）,
 *   activeQuest: null | { attemptId, stageId, enemyId, startedAt, tabId }（クエストの挑戦中）,
 *   endings: { [エンディングID]: 初めて見た日時 }（Ver. 0.7.6 エンディング演出）
 * }
 * 学年・カテゴリ・難易度・形式・学習内容・学習モードを複合キーで集計するので、複数の条件での絞り込みができる。
 * 問題文・正解・プレイ途中の解答状態・操作履歴・個人情報は保存しない。
 * アプリのバージョン（appVersion）と保存データの形式のバージョン（schemaVersion）は別に管理する。
 */
import { APP_INFO, DEFAULT_SETTINGS, SAVE_LIMITS } from '../config.js';
import { DEFAULT_SOUND_SETTINGS, normalizeSoundSettings } from '../audio/sound-settings.js';
import { validateRankRecords, migrateRankRecords } from '../rank/rank-records.js';
import { mergeLegacyChallengeRecords, migrateChallengeKey } from '../challenge/challenge.js';
import {
  emptyQuestRecords, migrateQuestRecords, questTotals, validateQuestRecords,
} from '../quest/quest-records.js';
import { migrateEndings, validateEndings } from '../ending/endings.js';

export const APP_ID = 'pattern-builder';
export const SCHEMA_VERSION = 1;
export const GRADE_IDS = Object.freeze(['elementary6', 'junior2']);
export const PLAY_MODE_IDS = Object.freeze(['training', 'perfect-challenge', 'review']);
export const LESSON_STATUSES = Object.freeze(['not-started', 'completed', 'cleared']);

function randomId() {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  } catch { /* 使えない環境 */ }
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function defaultSettings() {
  return {
    selectedGrade: DEFAULT_SETTINGS.grade,
    // 初めて起動したときに「あなたは何年生？」で学習コースを選んだか（選ぶまでは起動のたびにたずねる）
    gradeConfirmed: false,
    training: { ...DEFAULT_SETTINGS },
    challenge: {},
    sound: { ...DEFAULT_SOUND_SETTINGS },
  };
}

export function createDefaultSaveData(now = new Date()) {
  const iso = now.toISOString();
  return {
    appId: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    appVersion: APP_INFO.version,
    profileId: randomId(),
    revision: 0,
    createdAt: iso,
    updatedAt: iso,
    settings: defaultSettings(),
    stats: { cells: {}, steps: {}, errors: {}, totals: {} },
    challengeRecords: {},
    lessonProgress: {},
    studyDays: [],
    pastStudyDays: 0,
    daily: {},
    recentSessions: [],
    recentQuestions: [],
    processedIds: [],
    activeChallenge: null,
    rankRecords: {},
    activeRank: null,
    questRecords: emptyQuestRecords(),
    activeQuest: null,
    endings: {},
  };
}

/** 古い形式の保存データを今の形式に直す（今後の段階で形式を変えるときに処理を足す） */
export function migrateSaveData(data) {
  if (!data || typeof data !== 'object') return data;
  const out = structuredClone(data);
  // schemaVersion 1 が最初の形式。今後 2 以上を作るときは、ここで 1 → 2 の変換を書く
  // Ver. 0.5.1：効果音の設定（settings.sound）。Ver. 0.5.0 以前の記録には無いので初期値を補う（範囲外の音量は直す）。
  // 形式の互換を保てるので schemaVersion は 1 のまま
  if (out.settings !== null && typeof out.settings === 'object' && !Array.isArray(out.settings)) {
    out.settings.sound = normalizeSoundSettings(out.settings.sound);
    // 初回の学年選択（gradeConfirmed）。これより前の記録は、すでに使っている人の記録なので「選択済み」とする
    if (typeof out.settings.gradeConfirmed !== 'boolean') out.settings.gradeConfirmed = true;
  }
  // Ver. 0.6.0：段位認定の記録（rankRecords）。Ver. 0.5.2 以前の記録には無いので、未認定・記録なしの初期状態を補う。
  // ほかの記録はそのまま。形式の互換を保てるので schemaVersion は 1 のまま
  if (out.rankRecords === undefined || out.rankRecords === null) out.rankRecords = {};
  if (out.activeRank === undefined) out.activeRank = null;
  // Ver. 0.6.1：正解数制から得点制へ（正解数 × 10点）。最高段位は最高得点から求め直す（2つの値が食い違わないように）
  migrateRankRecords(out);
  // Ver. 0.6.3：パーフェクトチャレンジの記録を難易度ごとからコースごとにまとめ、★の累計（starCount）を加える
  if (out.challengeRecords !== null && typeof out.challengeRecords === 'object' && !Array.isArray(out.challengeRecords)) {
    out.challengeRecords = mergeLegacyChallengeRecords(out.challengeRecords);
  }
  if (out.activeChallenge && typeof out.activeChallenge === 'object') {
    out.activeChallenge.challengeKey = migrateChallengeKey(out.activeChallenge.challengeKey);
  }
  // Ver. 0.7.0：パターン・クエストの記録（questRecords・activeQuest）。Ver. 0.6.6 以前の記録には無いので初期状態を補う。
  // ほかの記録はそのまま。形式の互換を保てるので schemaVersion は 1 のまま
  if (out.questRecords === undefined || out.questRecords === null || isObj(out.questRecords)) migrateQuestRecords(out);
  if (out.activeQuest === undefined) out.activeQuest = null;
  // Ver. 0.7.6：見たエンディング（endings）。Ver. 0.7.5 以前の記録には無いので空にする（schemaVersion は 1 のまま）
  migrateEndings(out);
  // PB2 の引継ぎコード：日付の無い学習した日の数（pastStudyDays）。無い記録は0（schemaVersion は 1 のまま）
  if (out.pastStudyDays === undefined) out.pastStudyDays = 0;
  return out;
}

// ---------------------------------------------------------------- 検証
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isCount = (v) => Number.isInteger(v) && v >= 0 && v <= 1e9;
const isIsoOrNull = (v) => v === null || v === undefined || (typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v)));
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function depthOf(value, depth = 0) {
  if (depth > 12) return depth;
  if (Array.isArray(value)) return Math.max(depth, ...value.map((v) => depthOf(v, depth + 1)));
  if (isObj(value)) return Math.max(depth, ...Object.values(value).map((v) => depthOf(v, depth + 1)));
  return depth;
}

function checkCounters(obj, fields, label, errors, rules = []) {
  if (!isObj(obj)) {
    errors.push(`${label} がありません`);
    return;
  }
  const keys = Object.keys(obj);
  if (keys.length > 20000) errors.push(`${label} の項目が多すぎます`);
  for (const k of keys) {
    const v = obj[k];
    if (k.length > 120 || !isObj(v)) {
      errors.push(`${label}.${k} が不正です`);
      continue;
    }
    for (const f of fields) {
      if (v[f] !== undefined && !isCount(v[f])) errors.push(`${label}.${k}.${f} が0以上の整数ではありません`);
    }
    for (const [a, b] of rules) {
      if ((v[a] ?? 0) > (v[b] ?? 0)) errors.push(`${label}.${k} の ${a} が ${b} より大きくなっています`);
    }
  }
}

/**
 * 保存データ（引継ぎコードの中身を含む）を検証する。
 * @param {object} data
 * @param {object} [o] { titleIds: 称号のID, lessonIds: レッスンのID（あれば中身まで確かめる） }
 * @returns {string[]} エラーの一覧（空なら正しい）
 */
export function validateSaveData(data, o = {}) {
  const errors = [];
  if (!isObj(data)) return ['保存データがオブジェクトではありません'];
  if (data.appId !== APP_ID) return ['パターン・ビルダーの記録ではありません'];
  if (!Number.isInteger(data.schemaVersion) || data.schemaVersion < 1) return ['保存データの形式のバージョンが不正です'];
  if (data.schemaVersion > SCHEMA_VERSION) return ['新しいバージョンのアプリで作られた記録のため、読み込めません'];
  if (depthOf(data) > 8) errors.push('データの入れ子が深すぎます');
  if (typeof data.profileId !== 'string' || data.profileId.length > 80) errors.push('profileId が不正です');
  if (!isCount(data.revision)) errors.push('revision が不正です');
  if (!isIsoOrNull(data.createdAt) || !isIsoOrNull(data.updatedAt)) errors.push('日時が不正です');
  if (!isObj(data.settings)) errors.push('settings がありません');
  else {
    if (!GRADE_IDS.includes(data.settings.selectedGrade)) errors.push('学習コースが不正です');
    if (data.settings.training !== undefined && !isObj(data.settings.training)) errors.push('トレーニングの設定が不正です');
    if (data.settings.challenge !== undefined && !isObj(data.settings.challenge)) errors.push('チャレンジの設定が不正です');
  }
  const stats = data.stats;
  if (!isObj(stats)) errors.push('stats がありません');
  else {
    checkCounters(stats.cells, ['q', 'first', 'final', 'hint', 'solution', 'perfect', 'elapsedMs'], 'stats.cells', errors,
      [['first', 'q'], ['final', 'q'], ['hint', 'q'], ['solution', 'q'], ['perfect', 'first']]);
    checkCounters(stats.steps, ['n', 'first', 'final', 'wrong', 'hint'], 'stats.steps', errors,
      [['first', 'n'], ['final', 'n'], ['wrong', 'n'], ['hint', 'n']]);
    checkCounters(stats.errors, ['occurrences', 'questions'], 'stats.errors', errors, [['questions', 'occurrences']]);
    checkCounters(stats.totals, ['sessions', 'questions', 'first', 'final', 'elapsedMs'], 'stats.totals', errors,
      [['first', 'questions'], ['final', 'questions']]);
  }
  if (!isObj(data.challengeRecords)) errors.push('challengeRecords がありません');
  else {
    const titleIds = o.titleIds ? new Set(o.titleIds) : null;
    for (const [k, r] of Object.entries(data.challengeRecords)) {
      if (!/^(elementary6|junior2):[a-z-]{1,40}$/.test(k) || !isObj(r)) {
        errors.push(`チャレンジの記録 ${k} が不正です`);
        continue;
      }
      for (const f of ['attempts', 'completedAttempts', 'abandonedAttempts', 'perfectCount', 'starCount', 'currentStreak', 'bestStreak']) {
        if (!isCount(r[f])) errors.push(`チャレンジの記録 ${k}.${f} が不正です`);
      }
      if (r.completedAttempts + r.abandonedAttempts > r.attempts) errors.push(`チャレンジの記録 ${k} の回数が合いません`);
      if (r.perfectCount > r.completedAttempts) errors.push(`チャレンジの記録 ${k} のパーフェクト回数が多すぎます`);
      if (r.currentStreak > r.bestStreak || r.bestStreak > r.perfectCount) errors.push(`チャレンジの記録 ${k} の連続記録が合いません`);
      if (r.starCount < r.perfectCount || r.starCount > r.perfectCount * 3) errors.push(`チャレンジの記録 ${k} の★の数が合いません`);
      if (!Array.isArray(r.unlockedTitles) || r.unlockedTitles.length > 50) errors.push(`チャレンジの記録 ${k} の称号が不正です`);
      else if (titleIds && r.unlockedTitles.some((t) => !titleIds.has(t))) errors.push(`チャレンジの記録 ${k} に存在しない称号があります`);
      if (!isIsoOrNull(r.lastPlayedAt) || !isIsoOrNull(r.lastPerfectAt)) errors.push(`チャレンジの記録 ${k} の日時が不正です`);
    }
  }
  if (!isObj(data.lessonProgress)) errors.push('lessonProgress がありません');
  else {
    const lessonIds = o.lessonIds ? new Set(o.lessonIds) : null;
    for (const [id, p] of Object.entries(data.lessonProgress)) {
      if (!/^lesson-\d{2}$/.test(id) || !isObj(p) || (lessonIds && !lessonIds.has(id))) {
        errors.push(`レッスンの記録 ${id} が不正です`);
        continue;
      }
      if (!LESSON_STATUSES.includes(p.status)) errors.push(`レッスンの記録 ${id} の状態が不正です`);
      if (!isCount(p.completedCount) || !isCount(p.clearedCount) || p.clearedCount > p.completedCount) errors.push(`レッスンの記録 ${id} の回数が不正です`);
      if (p.status === 'cleared' && p.clearedCount < 1) errors.push(`レッスンの記録 ${id} のクリアが合いません`);
    }
  }
  if (!Array.isArray(data.studyDays) || data.studyDays.length > 20000 || data.studyDays.some((d) => typeof d !== 'string' || !DATE_KEY.test(d))) {
    errors.push('学習した日の記録が不正です');
  }
  if (data.pastStudyDays !== undefined && (!isCount(data.pastStudyDays) || data.pastStudyDays > 100000)) errors.push('学習した日の数が不正です');
  if (!isObj(data.daily) || Object.keys(data.daily).length > SAVE_LIMITS.dailyDays + 31) errors.push('日別の記録が不正です');
  else {
    for (const [d, v] of Object.entries(data.daily)) {
      if (!DATE_KEY.test(d) || !isObj(v) || !['sessions', 'questions', 'first', 'elapsedMs'].every((f) => isCount(v[f] ?? 0)) || (v.first ?? 0) > (v.questions ?? 0)) {
        errors.push(`日別の記録 ${d} が不正です`);
      }
    }
  }
  for (const [key, limit] of [['recentSessions', SAVE_LIMITS.recentSessions], ['recentQuestions', SAVE_LIMITS.recentQuestions], ['processedIds', SAVE_LIMITS.processedIds]]) {
    if (!Array.isArray(data[key]) || data[key].length > limit) errors.push(`${key} が不正です`);
  }
  for (const s of Array.isArray(data.recentSessions) ? data.recentSessions : []) {
    if (!isObj(s) || !isCount(s.questionCount ?? 0) || !isCount(s.firstTryCount ?? 0) || (s.firstTryCount ?? 0) > (s.questionCount ?? 0)) {
      errors.push('学習履歴の内容が不正です');
      break;
    }
  }
  for (const r of Array.isArray(data.recentQuestions) ? data.recentQuestions : []) {
    if (!isObj(r) || typeof r.first !== 'boolean') {
      errors.push('最近の問題の記録が不正です');
      break;
    }
  }
  if (data.activeChallenge !== null && data.activeChallenge !== undefined && !isObj(data.activeChallenge)) errors.push('activeChallenge が不正です');
  validateRankRecords(data.rankRecords, errors);
  if (data.activeRank !== null && data.activeRank !== undefined && !isObj(data.activeRank)) errors.push('activeRank が不正です');
  validateQuestRecords(data.questRecords, errors);
  if (data.activeQuest !== null && data.activeQuest !== undefined && !isObj(data.activeQuest)) errors.push('activeQuest が不正です');
  validateEndings(data.endings, errors);
  return errors;
}

/** 記録の概要（引継ぎの確認画面・設定画面で表示） */
export function summarizeSaveData(data) {
  const totals = data.stats?.totals ?? {};
  const sum = (f) => Object.values(totals).reduce((s, t) => s + (t[f] ?? 0), 0);
  const records = Object.values(data.challengeRecords ?? {});
  return {
    updatedAt: data.updatedAt ?? null,
    questions: sum('questions'),
    trainingSessions: Object.entries(totals).filter(([k]) => k.endsWith('|training')).reduce((s, [, v]) => s + (v.sessions ?? 0), 0),
    perfectCount: records.reduce((s, r) => s + r.perfectCount, 0),
    bestStreak: records.reduce((m, r) => Math.max(m, r.bestStreak), 0),
    starCount: records.reduce((s, r) => s + (r.starCount ?? 0), 0),
    lessonsCleared: Object.values(data.lessonProgress ?? {}).filter((p) => p.status === 'cleared').length,
    // 段位認定の最高正解数（コースごと）
    rankBest: Object.fromEntries(Object.entries(data.rankRecords ?? {}).map(([c, r]) => [c, r?.bestScore ?? 0])),
    // パターン・クエスト：クリアしたステージの数・最高スターの合計（保存データにあるステージで数える）
    questClearedStages: Object.values(data.questRecords?.stages ?? {}).filter((r) => (r?.bestStars ?? 0) > 0).length,
    questStars: Object.values(data.questRecords?.stages ?? {}).reduce((n, r) => n + (r?.bestStars ?? 0), 0),
    questAttempts: questTotals(data).attempts,
    hasRecords: sum('sessions') > 0 || records.length > 0 || Object.keys(data.lessonProgress ?? {}).length > 0
      || Object.values(data.rankRecords ?? {}).some((r) => (r?.attempts ?? 0) > 0)
      || questTotals(data).attempts > 0,
  };
}
