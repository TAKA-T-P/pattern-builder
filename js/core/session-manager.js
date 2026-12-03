/**
 * トレーニングセッション（出題順・問題・成績・時間）の管理。
 * メモリ上でのみ保持する（永続保存はしない）。
 *
 * 出題する問題はセッション開始時に確定した問題オブジェクト（自動生成問題を含む）をそのまま保持する。
 * 解説の表示や「間違えた問題に再挑戦」では、この問題オブジェクトを使う（生成し直さない）。
 * 問題データは解答状態と分けて扱い、プレイ中に変更しない。
 */
import { DEVELOPER_SESSION, PLAY_MODES, RESULT_CLASSIFICATION } from '../config.js';
import { createUniqueId } from '../utils/helpers.js';

/**
 * @param {object} settings
 * @param {Array<object|string>} questions 問題オブジェクト（テスト用に問題IDの文字列も可）
 */
export function createSession(settings, questions, options = {}) {
  const now = options.now ?? Date.now;
  const list = questions.map((q) => (typeof q === 'string' ? { id: q } : q));
  return {
    id: createUniqueId('session'),
    settings: { ...settings, questionCount: list.length },
    isRetry: Boolean(options.isRetry),
    parentSessionId: options.parentSessionId ?? null,
    // 学習モード（training：通常のトレーニング／review：間違えた問題の復習／perfect-challenge：パーフェクトチャレンジ）。
    // 出題形式の mode（tree・table・mix）とは別の属性
    playMode: options.playMode ?? (options.isRetry ? 'review' : 'training'),
    challenge: options.challenge ?? null,
    // 開発者確認画面の試し解き（DEVELOPER_SESSION）：成績・学習記録・称号・レッスンの進捗に反映しない
    ...developerFlags(options.playMode),
    questions: list.map((q) => Object.freeze(q)),
    questionIds: list.map((q) => q.id),
    currentQuestionIndex: 0,
    startedAt: now(),
    completedAt: null,
    questionResults: [],
  };
}

function developerFlags(playMode) {
  const dev = playMode === PLAY_MODES.DEVELOPER;
  return {
    isDeveloperMode: dev,
    persistResults: !dev,
    recordStatistics: !dev,
    recordLessonProgress: !dev,
    unlockAchievements: !dev,
  };
}

/** 開発者用のセッション（試し解き）か */
export function isDeveloperSession(session) {
  return Boolean(session) && (session.playMode === DEVELOPER_SESSION.playMode || session.isDeveloperMode === true);
}

/** 成績・学習記録として保存してよいセッションか（開発者用のセッションは保存しない） */
export function shouldPersistSession(session) {
  return Boolean(session) && !isDeveloperSession(session) && session.persistResults !== false && session.recordStatistics !== false;
}

export function getCurrentQuestionId(session) {
  return session.questionIds[session.currentQuestionIndex] ?? null;
}

export function getCurrentQuestion(session) {
  return session.questions[session.currentQuestionIndex] ?? null;
}

export function getSessionQuestion(session, id) {
  return session.questions.find((q) => q.id === id) ?? null;
}

export function isLastQuestion(session) {
  return session.currentQuestionIndex >= session.questionIds.length - 1;
}

/** 問題の結果を記録する。同じ問題の結果は上書きする */
export function recordQuestionResult(session, result) {
  const index = session.questionResults.findIndex((r) => r.questionId === result.questionId);
  if (index >= 0) session.questionResults[index] = result;
  else session.questionResults.push(result);
}

export function advanceQuestion(session) {
  if (session.currentQuestionIndex < session.questionIds.length) {
    session.currentQuestionIndex += 1;
  }
  return getCurrentQuestionId(session);
}

export function completeSession(session, now = Date.now) {
  session.completedAt = now();
  return session;
}

/**
 * ステップごとの結果から問題全体の結果を組み立てる。
 */
export function buildQuestionResult(questionId, stepResults, elapsedMs) {
  const usedSolution = stepResults.some((s) => s.usedSolution);
  return {
    questionId,
    isFirstTryCorrect: !usedSolution && stepResults.every((s) => s.firstTryCorrect),
    isFinalCorrect: !usedSolution && stepResults.every((s) => s.finalCorrect),
    usedSolution,
    hintCount: stepResults.reduce((sum, s) => sum + s.hintCount, 0),
    incorrectCount: stepResults.reduce((sum, s) => sum + s.incorrectCount, 0),
    elapsedMs,
    stepResults: stepResults.map((s) => ({ ...s, errors: [...s.errors], errorCounts: { ...(s.errorCounts ?? {}) } })),
  };
}

export function classifyQuestionResult(result) {
  if (result.usedSolution) return RESULT_CLASSIFICATION.SOLUTION_VIEWED;
  if (result.isFirstTryCorrect) return RESULT_CLASSIFICATION.FIRST_TRY;
  return RESULT_CLASSIFICATION.RETRY_CORRECT;
}

export function summarizeSession(session) {
  const questionCount = session.questionIds.length;
  const results = session.questionIds.map((id) => session.questionResults.find((r) => r.questionId === id) ?? null);
  const answered = results.filter(Boolean);
  const firstTryCount = answered.filter((r) => r.isFirstTryCorrect).length;
  const finalCorrectCount = answered.filter((r) => r.isFinalCorrect).length;
  const end = session.completedAt ?? Date.now();
  return {
    questionCount,
    firstTryCount,
    firstTryRate: questionCount === 0 ? 0 : Math.round((firstTryCount / questionCount) * 100),
    finalCorrectCount,
    hintCount: answered.reduce((sum, r) => sum + r.hintCount, 0),
    solutionViewedCount: answered.filter((r) => r.usedSolution).length,
    elapsedMs: session.startedAt !== null ? end - session.startedAt : 0,
    perQuestion: results.map((r, index) => ({
      index,
      questionId: session.questionIds[index],
      categoryGroup: session.questions[index]?.categoryGroup ?? null,
      classification: r ? classifyQuestionResult(r) : null,
      hintCount: r?.hintCount ?? 0,
      result: r,
    })),
    byCategory: summarizeByCategory(session, results),
  };
}

/** カテゴリ別の結果（出題されたカテゴリだけ、出題順に） */
export function summarizeByCategory(session, results = session.questionIds.map((id) => session.questionResults.find((r) => r.questionId === id) ?? null)) {
  const map = new Map();
  session.questions.forEach((q, i) => {
    const group = q.categoryGroup ?? null;
    if (!group) return;
    if (!map.has(group)) map.set(group, { categoryGroup: group, questionCount: 0, firstTryCount: 0 });
    const entry = map.get(group);
    entry.questionCount += 1;
    if (results[i]?.isFirstTryCorrect) entry.firstTryCount += 1;
  });
  return [...map.values()].map((e) => ({
    ...e,
    firstTryRate: e.questionCount ? Math.round((e.firstTryCount / e.questionCount) * 100) : 0,
  }));
}

/** 初回正解できなかった問題（再挑戦で正解・解説確認）のID */
export function getRetryQuestionIds(session) {
  return session.questionIds.filter((id) => {
    const r = session.questionResults.find((x) => x.questionId === id);
    return r && !r.isFirstTryCorrect;
  });
}

/** 再挑戦する問題（出題したときと同じ問題オブジェクト。数字・条件・初期状態・空欄位置もそのまま） */
export function getRetryQuestions(session) {
  const ids = new Set(getRetryQuestionIds(session));
  return session.questions.filter((q) => ids.has(q.id));
}
