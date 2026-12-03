/**
 * 段位認定の記録（保存データ draft への記録と、表示用の集計）。DOM・localStorage には依存しない。
 *
 * 保存データ：rankRecords: { counting | probability: {
 *   attempts, completedAttempts, abandonedAttempts, bestScore, bestRank, totalCorrect, totalPlayTime（秒）,
 *   totalWrongChoices, totalWrongAnswers, totalPasses, totalSoftErrors, totalTimeouts,
 *   errorKinds: { order, reuse, both, count, probability, soft, pass, timeout }（誤答の分類。原因を断定するものではない）,
 *   firstPlayedAt, lastPlayedAt, bestRecordAt, rankAchievedAt: { [段位ID]: 日時 } } }
 *   activeRank: null | { attemptId, course, startedAt, tabId, heartbeatAt }（プレイ中。再読み込みで中断として1回だけ処理）
 *
 * 場合の数検定は小6・中2で同じ記録（コースIDだけで管理する）。最高段位は最高正解数から求めるので食い違わない。
 * 段位認定の正解率は、通常のトレーニング・パーフェクトチャレンジの初回正解率やカテゴリ別の成績には入れない
 * （学習量：プレイ回数・解答数・プレイ時間・学習した日には含める）。
 */
import { RANKS, rankById, rankForScore } from './rank-config.js';
import { localDateKey, pushProcessed } from '../records/statistics.js';
import { SAVE_LIMITS } from '../config.js';

export const RANK_PLAY_MODE = 'rank';
export const RANK_COURSE_IDS = Object.freeze(['counting', 'probability']);
export const RANK_ERROR_KINDS = Object.freeze(['order', 'reuse', 'both', 'count', 'probability', 'soft', 'pass', 'timeout']);

export const RANK_ERROR_LABELS = Object.freeze({
  order: '順番を区別するかどうかの判断',
  reuse: '同じものを再使用できるかどうかの判断',
  both: '順番と再使用の両方の判断',
  count: '場合の数の入力',
  probability: '確率の入力',
  soft: '約分不足',
  pass: 'パス',
  timeout: '時間切れ',
});

export const RANK_COUNTER_FIELDS = Object.freeze([
  'attempts', 'completedAttempts', 'abandonedAttempts', 'bestScore', 'totalCorrect', 'totalPlayTime',
  'totalWrongChoices', 'totalWrongAnswers', 'totalPasses', 'totalSoftErrors', 'totalTimeouts', 'totalQuestions',
]);

export function emptyRankRecord() {
  return {
    attempts: 0,
    completedAttempts: 0,
    abandonedAttempts: 0,
    bestScore: 0,
    bestRank: 'unranked',
    totalCorrect: 0,
    totalPlayTime: 0,
    totalWrongChoices: 0,
    totalWrongAnswers: 0,
    totalPasses: 0,
    totalSoftErrors: 0,
    totalTimeouts: 0,
    totalQuestions: 0,
    errorKinds: {},
    firstPlayedAt: null,
    lastPlayedAt: null,
    bestRecordAt: null,
    rankAchievedAt: {},
  };
}

export function rankRecordOf(draft, course) {
  if (!draft.rankRecords || typeof draft.rankRecords !== 'object') draft.rankRecords = {};
  const r = draft.rankRecords[course] ?? (draft.rankRecords[course] = emptyRankRecord());
  for (const [k, v] of Object.entries(emptyRankRecord())) if (r[k] === undefined) r[k] = structuredClone(v);
  return r;
}

/** 表示用（記録がなければ空の記録） */
export function readRankRecord(data, course) {
  return { ...emptyRankRecord(), ...(data?.rankRecords?.[course] ?? {}) };
}

/** 挑戦を始めたときに保存する（再読み込みしても、途中の挑戦をなかったことにできないように） */
export function recordRankStart(draft, attempt) {
  const r = rankRecordOf(draft, attempt.course);
  r.attempts += 1;
  r.firstPlayedAt = r.firstPlayedAt ?? attempt.startedAt;
  r.lastPlayedAt = attempt.startedAt;
  draft.activeRank = { ...attempt };
  return r;
}

/**
 * 途中終了（戻る・再読み込み・タブを閉じた）。同じ挑戦を2回数えない。
 * 今回の正解数は認定しない（最高記録・段位は変えない）。
 */
export function recordRankAbandon(draft, attemptId, course, now = new Date()) {
  if (draft.activeRank?.attemptId === attemptId) draft.activeRank = null;
  if (draft.processedIds.includes(attemptId)) return false;
  const r = rankRecordOf(draft, course);
  r.abandonedAttempts += 1;
  r.lastPlayedAt = now.toISOString();
  pushProcessed(draft, attemptId);
  return true;
}

/** 1回のプレイの誤答の分類（誤答した選択肢の整理方法から推測できる内容） */
export function rankErrorKinds(results) {
  const kinds = {};
  const add = (k, n = 1) => { kinds[k] = (kinds[k] ?? 0) + n; };
  for (const r of results) {
    for (const id of r.wrongOptionIds ?? []) {
      const option = r.question.options.find((o) => o.id === id);
      if (option?.diff) add(option.diff);
    }
    if ((r.wrongAnswers ?? 0) > 0) add(r.question.answer.type === 'fraction' ? 'probability' : 'count', r.wrongAnswers);
    if ((r.softErrors ?? 0) > 0) add('soft', r.softErrors);
    if (r.status === 'pass') add('pass');
    if (r.status === 'timeout') add('timeout');
  }
  return kinds;
}

/**
 * 完了した挑戦の結果を記録する（同じ挑戦は一度だけ）。
 * @param {object} draft 保存データ（変更してよい複製）
 * @param {object} p { attemptId, course, grade, summary（summarizeRank）, results, completedAt(Date), courseName }
 * @returns {false | { record, newRecord, previousBest, previousRank, rankUp, newRanks }}
 */
export function recordRankResult(draft, p) {
  if (draft.activeRank?.attemptId === p.attemptId) draft.activeRank = null;
  if (draft.processedIds.includes(p.attemptId)) return false;
  const r = rankRecordOf(draft, p.course);
  const s = p.summary;
  const at = (p.completedAt ?? new Date()).toISOString();
  const previousBest = r.bestScore;
  const previousRank = r.bestRank;
  r.completedAttempts += 1;
  r.totalCorrect += s.score;
  r.totalPlayTime += Math.max(0, Math.round((s.playMs ?? 0) / 1000));
  r.totalWrongChoices += s.wrongChoices;
  r.totalWrongAnswers += s.wrongAnswers;
  r.totalPasses += s.passes;
  r.totalSoftErrors += s.softErrors;
  r.totalTimeouts += s.timeouts;
  r.totalQuestions += s.answered + s.passes;
  r.lastPlayedAt = at;
  r.firstPlayedAt = r.firstPlayedAt ?? at;
  for (const [k, n] of Object.entries(rankErrorKinds(p.results ?? []))) r.errorKinds[k] = (r.errorKinds[k] ?? 0) + n;
  const newRecord = s.score > previousBest;
  const newRanks = [];
  if (newRecord) {
    r.bestScore = s.score;
    r.bestRecordAt = at;
    // 初めて上位の段位を獲得したら、それより下の段位も獲得済みとして日時を残す
    const best = rankForScore(s.score, p.course);
    for (const rank of RANKS) {
      if (rank.id === 'unranked' || rank.min > best.min) continue;
      if (!r.rankAchievedAt[rank.id]) {
        r.rankAchievedAt[rank.id] = at;
        newRanks.push(rank.id);
      }
    }
  }
  r.bestRank = rankForScore(r.bestScore, p.course).id;
  // 学習量（プレイ回数・解答数・プレイ時間・学習した日・学習履歴）にだけ含める。正解率・カテゴリ別には入れない
  const questions = s.answered + s.passes;
  const elapsedMs = Math.max(0, Math.round(s.playMs ?? 0));
  const totalsKey = `${p.grade}|${RANK_PLAY_MODE}`;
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
  if (newRecord) notes.push('NEW RECORD!');
  if (newRecord && rankForScore(s.score, p.course).id !== previousRank) notes.push(`${rankById(r.bestRank).label}認定`);
  draft.recentSessions.unshift({
    id: p.attemptId,
    playMode: RANK_PLAY_MODE,
    at,
    grade: p.grade,
    rankCourse: p.course,
    score: s.score,
    rankId: rankForScore(s.score, p.course).id,
    questionCount: questions,
    firstTryCount: 0,
    elapsedMs,
    label: p.courseName ?? null,
    notes,
  });
  if (draft.recentSessions.length > SAVE_LIMITS.recentSessions) draft.recentSessions.length = SAVE_LIMITS.recentSessions;
  pushProcessed(draft, p.attemptId);
  return {
    record: r,
    newRecord,
    previousBest,
    previousRank,
    rankUp: newRecord && r.bestRank !== previousRank,
    newRanks,
  };
}

/** 平均正解数（完了した挑戦の累計正解数 ÷ 完了回数） */
export function averageScore(record) {
  return record.completedAttempts > 0 ? Math.round((record.totalCorrect / record.completedAttempts) * 10) / 10 : null;
}

/** 保存データの段位認定の記録の検証（引継ぎコードの読み込みでも使う） */
export function validateRankRecords(rankRecords, errors) {
  if (rankRecords === undefined) return;
  if (!rankRecords || typeof rankRecords !== 'object' || Array.isArray(rankRecords)) {
    errors.push('段位認定の記録が不正です');
    return;
  }
  const isCount = (v) => Number.isInteger(v) && v >= 0 && v <= 1e9;
  const isIso = (v) => v === null || v === undefined || (typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v)));
  for (const [course, r] of Object.entries(rankRecords)) {
    if (!RANK_COURSE_IDS.includes(course) || !r || typeof r !== 'object' || Array.isArray(r)) {
      errors.push(`段位認定の記録 ${course} が不正です`);
      continue;
    }
    for (const f of RANK_COUNTER_FIELDS) {
      if (r[f] !== undefined && !isCount(r[f])) errors.push(`段位認定の記録 ${course}.${f} が0以上の整数ではありません`);
    }
    if ((r.completedAttempts ?? 0) + (r.abandonedAttempts ?? 0) > (r.attempts ?? 0)) errors.push(`段位認定の記録 ${course} の回数が合いません`);
    if ((r.bestScore ?? 0) > (r.totalCorrect ?? 0)) errors.push(`段位認定の記録 ${course} の最高正解数が累計より多くなっています`);
    if (r.bestRank !== undefined && r.bestRank !== rankForScore(r.bestScore ?? 0, course).id) errors.push(`段位認定の記録 ${course} の最高段位が最高正解数と合いません`);
    if (r.rankAchievedAt !== undefined) {
      if (!r.rankAchievedAt || typeof r.rankAchievedAt !== 'object' || Array.isArray(r.rankAchievedAt)) errors.push(`段位認定の記録 ${course} の段位の日時が不正です`);
      else {
        for (const [id, at] of Object.entries(r.rankAchievedAt)) {
          if (!RANKS.some((x) => x.id === id && id !== 'unranked') || !isIso(at)) errors.push(`段位認定の記録 ${course} の段位 ${id} が不正です`);
        }
      }
    }
    if (r.errorKinds !== undefined) {
      if (!r.errorKinds || typeof r.errorKinds !== 'object' || Array.isArray(r.errorKinds)) errors.push(`段位認定の記録 ${course} の誤答の分類が不正です`);
      else {
        for (const [k, v] of Object.entries(r.errorKinds)) {
          if (!RANK_ERROR_KINDS.includes(k) || !isCount(v)) errors.push(`段位認定の記録 ${course} の誤答の分類 ${k} が不正です`);
        }
      }
    }
    for (const f of ['firstPlayedAt', 'lastPlayedAt', 'bestRecordAt']) if (!isIso(r[f])) errors.push(`段位認定の記録 ${course} の日時が不正です`);
  }
}
