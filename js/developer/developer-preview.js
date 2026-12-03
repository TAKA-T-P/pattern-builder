/**
 * 開発者確認画面：試し解き・レッスンプレビューの準備（DOM には依存しない。ユニットテストで確かめる）。
 *
 * - 試し解きは通常の QuestionRun（正誤判定・ステップ進行）と PlayScreen をそのまま使う。開発者専用の解答エンジンは作らない
 * - 途中のステップから始めるときは、それより前のステップを正しい状態（autoSolve）にしてから始める
 *   （autoSolve は成績用の「正解を見る」とは別の処理で、効果音も鳴らさない）
 * - セッションは DEVELOPER_SESSION（playMode: developer-preview, persistResults: false …）で作り、学習記録に入れない
 */
import { DEVELOPER_SESSION, STEP_STATUS } from '../config.js';
import { QuestionRun } from '../core/game-manager.js';
import { createSession } from '../core/session-manager.js';
import { createLessonSession } from '../lessons/lesson-session.js';

/** 試し解き用のセッション（1問だけ。通常のランダム抽選はしない） */
export function createDeveloperSession(question, settings = {}) {
  const session = createSession({
    grade: (question.grade ?? ['elementary6'])[0],
    mode: question.type,
    difficulty: question.difficulty,
    learningContent: question.learningContent ?? 'counting',
    categories: 'all',
    ...settings,
  }, [question], { playMode: DEVELOPER_SESSION.playMode });
  return session;
}

/**
 * 指定したステップから始める QuestionRun を作る（前のステップは正しい状態にする）。
 * @param {object} question
 * @param {number} startStep 0 から
 */
export function createRunAtStep(question, startStep = 0) {
  const run = new QuestionRun(question);
  const target = Math.max(0, Math.min(startStep, run.steps.length - 1));
  while (run.stepIndex < target) {
    if (!run.autoSolve()) break;
    run.nextStep();
  }
  run.history.clear();
  run.stepStartAnswer = structuredClone(run.answer);
  run.developerStartStep = run.stepIndex;
  return run;
}

/**
 * いまのステップを正しい解答状態にする（答え合わせはしない。「1つ戻す」で取り消せる）。
 * @returns {boolean} 変更したか
 */
export function fillCurrentStep(run) {
  if (!run.isEditable) return false;
  return run.mutate(() => run.fillSolution());
}

/** 試し解きの結果の要約（表示用。保存はしない） */
export function summarizeTrial(run, result) {
  return {
    questionId: run.question.id,
    startStep: run.developerStartStep ?? 0,
    complete: run.isComplete,
    firstTryCorrect: Boolean(result?.isFirstTryCorrect),
    finalCorrect: Boolean(result?.isFinalCorrect),
    usedSolution: Boolean(result?.usedSolution),
    hintCount: result?.hintCount ?? 0,
    incorrectCount: result?.incorrectCount ?? 0,
    elapsedMs: result?.elapsedMs ?? 0,
    steps: run.steps.map((s, i) => ({
      number: i + 1,
      type: s.type,
      status: s.status,
      skipped: i < (run.developerStartStep ?? 0),
      firstTryCorrect: s.firstTryCorrect === true,
      incorrectCount: s.incorrectCount,
      hintCount: s.hintLevel,
      usedSolution: s.usedSolution,
      softErrors: s.softErrors.length,
    })),
  };
}

/**
 * レッスンのページから始めるときの開始ページ。前のページの解答状態を引き継ぐページ（task.from）は、
 * 単独では初期状態を再現できないので、引き継ぎ元のページから始める。
 * @returns {{ index:number, adjusted:boolean, fromPageId:string|null }}
 */
export function lessonStartPage(lesson, pageIndex) {
  let index = Math.max(0, Math.min(pageIndex, lesson.pages.length - 1));
  const requested = index;
  const seen = new Set();
  let page = lesson.pages[index];
  while (page?.task?.from && !seen.has(page.id)) {
    seen.add(page.id);
    const j = lesson.pages.findIndex((p) => p.id === page.task.from);
    if (j < 0 || j >= index) break;
    index = j;
    page = lesson.pages[j];
  }
  return { index, adjusted: index !== requested, fromPageId: index !== requested ? lesson.pages[index].id : null };
}

/**
 * レッスンプレビュー用の受講状態（メモリ上だけ。受講・クリアの記録には使わない）。
 * 途中のページから始めるときは、それより前のページを完了済みにする（「前へ」で戻って確認できる）。
 */
export function createPreviewLessonSession(lesson, startIndex = 0) {
  const session = createLessonSession(lesson);
  session.id = `dev-lesson-${Date.now().toString(36)}`;
  Object.assign(session, {
    playMode: DEVELOPER_SESSION.playMode,
    isDeveloperMode: true,
    persistResults: false,
    recordLessonProgress: false,
  });
  session.currentPageIndex = Math.max(0, Math.min(startIndex, lesson.pages.length - 1));
  session.completedPageIds = lesson.pages.slice(0, session.currentPageIndex).map((p) => p.id);
  return session;
}

/** 試し解きのステップの状態の表示名 */
export const STATUS_LABELS = Object.freeze({
  [STEP_STATUS.ANSWERING]: '解答中',
  [STEP_STATUS.INCORRECT]: '不正解',
  [STEP_STATUS.CORRECT]: '正解',
  [STEP_STATUS.REVEALED]: '正解を見た',
});
