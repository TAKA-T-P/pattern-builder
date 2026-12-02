/**
 * レッスンの進行（1回分の受講）。DOM には依存しない。
 *
 * lessonSession
 *   lessonId, currentPageIndex, pageStates（ページごとの状態）, completedPageIds, practiceResults,
 *   startedAt, completedAt, status（'in-progress' | 'completed'）
 *
 * 進行のルール
 * - ページを完了する（説明は表示した時点、図解は最後まで表示、操作は目標を達成、確認問題は最後まで解く）と「次へ」が押せる
 * - 「前へ」で戻ったページは、完了したときの状態で表示する（状態は pageStates に残す）
 * - 「もう一度やってみる」はそのページを最初の状態に戻し、そのページの状態を引き継ぐ後のページ（task.from）も初期化する
 * - 確認問題の結果は practiceResults に残す。通常のトレーニングの成績（session-manager）には入れない
 *
 * 操作体験・確認問題で使う QuestionRun は、ここで用意する（既存の正誤判定・ステップ進行をそのまま使う）。
 */
import { STEP_STATUS } from '../config.js';
import { QuestionRun } from '../core/game-manager.js';
import { addNode, createTreeFromOutcomes } from '../builders/tree-builder.js';
import { findNodeByPath, goalPaths } from './lesson-goals.js';

export const BUILDER_PAGE_TYPES = Object.freeze(['guided-action', 'interactive-task']);

export function isBuilderPage(page) {
  return BUILDER_PAGE_TYPES.includes(page?.type);
}

export function createLessonSession(lesson, { now = Date.now } = {}) {
  return {
    lessonId: lesson.id,
    currentPageIndex: 0,
    pageStates: {},
    completedPageIds: [],
    practiceResults: [],
    startedAt: now(),
    completedAt: null,
    status: 'in-progress',
  };
}

export function currentPage(session, lesson) {
  return lesson.pages[session.currentPageIndex];
}

export function isPageComplete(session, pageId) {
  return session.completedPageIds.includes(pageId);
}

export function markPageComplete(session, pageId) {
  if (!session.completedPageIds.includes(pageId)) session.completedPageIds.push(pageId);
}

/** いまのページから次へ進めるか（ページを完了したか） */
export function canGoNext(session, lesson) {
  const page = currentPage(session, lesson);
  return Boolean(page) && isPageComplete(session, page.id);
}

export function goNext(session, lesson) {
  if (!canGoNext(session, lesson) || session.currentPageIndex >= lesson.pages.length - 1) return false;
  session.currentPageIndex += 1;
  return true;
}

export function goPrev(session) {
  if (session.currentPageIndex <= 0) return false;
  session.currentPageIndex -= 1;
  return true;
}

/** pageId の状態を引き継いでいる後のページ（task.from をたどる） */
export function dependentPageIds(lesson, pageId) {
  const result = [];
  const queue = [pageId];
  while (queue.length) {
    const id = queue.shift();
    for (const p of lesson.pages) {
      if (p.task?.from === id && !result.includes(p.id)) {
        result.push(p.id);
        queue.push(p.id);
      }
    }
  }
  return result;
}

/**
 * ページを最初の状態に戻す（「もう一度やってみる」）。後のページで状態を引き継いでいるものも初期化する。
 * @returns {string[]} 初期化したページのID
 */
export function resetPage(session, lesson, pageId) {
  const ids = [pageId, ...dependentPageIds(lesson, pageId)];
  for (const id of ids) {
    delete session.pageStates[id];
    session.completedPageIds = session.completedPageIds.filter((x) => x !== id);
    session.practiceResults = session.practiceResults.filter((r) => r.pageId !== id);
  }
  return ids;
}

/**
 * 操作体験用の初期の樹形図（わざと枝が足りない・重複している樹形図など）。
 * 問題データ（正しい問題）とは別に、ページの task.initial で指定する。
 *   { paths: [[...]] | 'all', extra: [[...]]（同じ経路をもう1本）, fixed: 固定ノードにするか }
 */
export function buildInitialTree(question, initial) {
  const paths = goalPaths(initial.paths, question);
  const tree = createTreeFromOutcomes(paths, question.treeConfig.depth, { fixed: initial.fixed !== false });
  for (const path of initial.extra ?? []) {
    // 経路の最後の1つだけを、同じ親の下にもう1本追加する（重複した枝）
    const parentId = findNodeByPath(tree, path.slice(0, -1));
    if (parentId) addNode(tree, parentId, path[path.length - 1]);
  }
  return tree;
}

/**
 * ページで使う QuestionRun を用意する。
 * - source（前のページの run）があれば、その解答状態を引き継ぐ（そのページまでのステップは済んだものとする）
 * - なければ問題の最初の状態から始め、startStep より前のステップは正しい状態にして進める
 * @param {object} question
 * @param {object} task { startStep, initial }
 * @param {QuestionRun} [source]
 */
export function createPageRun(question, task = {}, source = null) {
  const run = new QuestionRun(question);
  const startStep = Math.min(task.startStep ?? 0, run.steps.length - 1);
  if (source) {
    const advance = () => {
      while (run.stepIndex < startStep) {
        run.step.status = STEP_STATUS.CORRECT;
        run.step.finalCorrect = true;
        run.nextStep();
      }
    };
    if (source.stepIndex >= startStep) {
      // 前のページと同じステップの続き（例：入力した 6/36 を約分する）：入力をそのまま引き継ぐ
      advance();
      run.answer = structuredClone(source.answer);
    } else {
      // 前のページの次のステップから：ステップに入るときの初期化（選択・入力を空にする）を行う
      run.answer = structuredClone(source.answer);
      advance();
    }
  } else {
    if (task.initial && question.type === 'tree') run.answer.tree = buildInitialTree(question, task.initial);
    while (run.stepIndex < startStep) {
      run.autoSolve();
      run.nextStep();
    }
  }
  run.history.clear();
  run.stepStartAnswer = structuredClone(run.answer);
  return run;
}

/** 確認問題の結果を記録する（自力で正解したか＝「正解を見る」を使わなかったか） */
export function recordPracticeResult(session, pageId, index, result) {
  session.practiceResults = session.practiceResults.filter((r) => !(r.pageId === pageId && r.index === index));
  const usedSolution = result.stepResults.some((s) => s.usedSolution);
  session.practiceResults.push({
    pageId,
    index,
    questionId: result.questionId,
    solvedByThemselves: !usedSolution,
    usedSolution,
    firstTryCorrect: result.isFirstTryCorrect,
    hintCount: result.hintCount,
    stepResults: result.stepResults,
  });
}

/** 確認問題の数（レッスン全体） */
export function practiceQuestionCount(lesson) {
  return lesson.pages.filter((p) => p.type === 'practice').reduce((n, p) => n + p.questions.length, 0);
}

/**
 * レッスンの結果。確認問題をすべて自力で正解した（「正解を見る」を使わなかった）ときクリア。
 * ヒントを使ったり、途中で誤答したりしても、最後に自力で正解すればクリアとする。
 */
export function lessonOutcome(session, lesson) {
  const total = practiceQuestionCount(lesson);
  const results = session.practiceResults;
  const solved = results.filter((r) => r.solvedByThemselves).length;
  const done = results.length >= total;
  return {
    finished: done,
    cleared: done && total > 0 && solved === total,
    solved,
    total,
  };
}

export function finishSession(session, lesson, { now = Date.now } = {}) {
  session.completedAt = now();
  session.status = 'completed';
  return lessonOutcome(session, lesson);
}
