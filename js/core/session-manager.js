/**
 * トレーニングセッション（出題順・成績・時間）の管理。
 * 第1段階ではメモリ上でのみ保持する（永続保存はしない）。
 */
import { RESULT_CLASSIFICATION } from '../config.js';
import { createUniqueId } from '../utils/helpers.js';

export function createSession(settings, questionIds, options = {}) {
  const now = options.now ?? Date.now;
  return {
    id: createUniqueId('session'),
    settings: { ...settings, questionCount: questionIds.length },
    isRetry: Boolean(options.isRetry),
    parentSessionId: options.parentSessionId ?? null,
    questionIds: questionIds.slice(),
    currentQuestionIndex: 0,
    startedAt: now(),
    completedAt: null,
    questionResults: [],
  };
}

export function getCurrentQuestionId(session) {
  return session.questionIds[session.currentQuestionIndex] ?? null;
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
    stepResults: stepResults.map((s) => ({ ...s, errors: [...s.errors] })),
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
      classification: r ? classifyQuestionResult(r) : null,
      hintCount: r?.hintCount ?? 0,
      result: r,
    })),
  };
}

/** 初回正解できなかった問題（再挑戦で正解・解説確認）のID */
export function getRetryQuestionIds(session) {
  return session.questionIds.filter((id) => {
    const r = session.questionResults.find((x) => x.questionId === id);
    return r && !r.isFirstTryCorrect;
  });
}
