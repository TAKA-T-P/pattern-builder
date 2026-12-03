/**
 * 第4段階：レッスンの進行（指示書 18-3）・操作の目標と誤操作の案内（18-4 のうち DOM を使わない部分）・クリア状況。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLessonCatalog } from './helpers.js';
import {
  canGoNext, createLessonSession, createPageRun, dependentPageIds, finishSession, goNext, goPrev, lessonOutcome,
  markPageComplete, recordPracticeResult, resetPage,
} from '../js/lessons/lesson-session.js';
import {
  allGoalsMet, announceAction, checkAction, currentGoalIndex, evaluateGoal, findNodeByPath, goalTargets,
} from '../js/lessons/lesson-goals.js';
import {
  createLessonProgress, getLessonStatus, recordLessonCompletion, summarizeProgress,
} from '../js/lessons/lesson-progress.js';
import { addNode, getBlankNodeIds, removeNode, updateNode, getCompletedOutcomes } from '../js/builders/tree-builder.js';
import { findCellKeyByValues, setDiagonalCross, toggleCellSelection } from '../js/builders/table-builder.js';
import { applyFractionKey, reduceInput } from '../js/ui/fraction-pad.js';
import { STEP_TYPES } from '../js/config.js';

const catalog = await loadLessonCatalog();
const lessonOf = (id) => catalog.lessons.find((l) => l.id === id);
const pageOf = (lessonId, pageId) => lessonOf(lessonId).pages.find((p) => p.id === pageId);
const q = (id) => catalog.questionsById.get(id);

function ctxFor(run, task, extra = {}) {
  return {
    run, question: run.question, ui: { countPadOpen: false, ...extra.ui }, flags: { reduced: false, softChecked: false, ...extra.flags }, endStep: task.endStep ?? task.startStep ?? 0,
  };
}

/** 確認問題の結果（buildResult と同じ形）を作る */
function fakeResult(usedSolution) {
  return {
    questionId: 'x', isFirstTryCorrect: !usedSolution, hintCount: 0, stepResults: [{ usedSolution, firstTryCorrect: !usedSolution }],
  };
}

test('説明ページで次へ・前へ。完了していないページでは次へ進めない', () => {
  const lesson = lessonOf('lesson-01');
  const s = createLessonSession(lesson, { now: () => 0 });
  assert.equal(canGoNext(s, lesson), false, '表示しただけではまだ完了していない（画面が完了にする）');
  markPageComplete(s, 'intro');
  assert.equal(goNext(s, lesson), true);
  assert.equal(s.currentPageIndex, 1);
  assert.equal(goNext(s, lesson), false, '次のページは未完了');
  assert.equal(goPrev(s), true);
  assert.equal(s.currentPageIndex, 0);
  assert.equal(goPrev(s), false, '最初のページより前はない');
});

test('LESSON 01 の操作体験：空欄をうめると完了。前のページの解答状態を引き継いで「かぞえる」から始まる', () => {
  const page = pageOf('lesson-01', 'fill');
  const run = createPageRun(q('lesson-01-menu'), page.task);
  const ctx = () => ctxFor(run, page.task);
  assert.equal(getBlankNodeIds(run.answer.tree).length, 2, '空欄2つから始まる');
  assert.equal(allGoalsMet(page.task.goals, ctx()), false);
  assert.deepEqual(goalTargets(page.task.goals[0], ctx()).map((t) => t.kind), ['tree-node'], '空欄を強調');
  const [b1, b2] = getBlankNodeIds(run.answer.tree);
  updateNode(run.answer.tree, b1, 'juice');
  const msg = announceAction({ type: 'fill', path: ['croissant', 'juice'], itemId: 'juice' }, page.task, ctx());
  assert.equal(msg, '「クロワッサン・ジュース」の組み合わせができたね！', '組み合わせができたことを示す');
  updateNode(run.answer.tree, b2, 'tea');
  assert.equal(allGoalsMet(page.task.goals, ctx()), true);
  // 次のページ（かぞえる）は、この樹形図を引き継ぐ
  const next = pageOf('lesson-01', 'count');
  const run2 = createPageRun(q('lesson-01-menu'), next.task, run);
  assert.equal(run2.step.type, STEP_TYPES.COUNT_OUTCOMES);
  assert.deepEqual(getCompletedOutcomes(run2.answer.tree).length, 6);
  assert.equal(evaluateGoal(next.task.goals[0], ctxFor(run2, next.task)), false);
  run2.answer.count = '6';
  assert.equal(run2.check().isCorrect, true);
  assert.equal(evaluateGoal(next.task.goals[0], ctxFor(run2, next.task)), true, '答え合わせで正解すると完了');
});

test('LESSON 02：指定した場所以外の「＋」・同じカードの再使用・同じ枝の追加には具体的な案内を出す', () => {
  const p3 = pageOf('lesson-02', 'first-level');
  const run = createPageRun(q('lesson-02-cards'), p3.task);
  const ctx = () => ctxFor(run, p3.task);
  assert.deepEqual(goalTargets(p3.task.goals[0], ctx()), [{ kind: 'tree-plus', nodeId: 'root' }], 'スタートの＋を強調');
  assert.deepEqual(goalTargets(p3.task.goals[0], { ...ctx(), ui: { activeParentId: 'root' } }), [{ kind: 'choice', itemId: 'A' }], 'パネルを開くとカードを強調');
  addNode(run.answer.tree, 'root', 'A');
  const dup = checkAction({ type: 'add', parentPath: [], itemId: 'A' }, p3.task, ctx());
  assert.match(dup.message, /Aの枝はもうある/);
  assert.equal(checkAction({ type: 'add', parentPath: [], itemId: 'B' }, p3.task, ctx()), null, '正しい操作は受け付ける');
  assert.match(checkAction({ type: 'plus', path: ['A'] }, p3.task, ctx()).message, /スタートの右の「＋」/);
  addNode(run.answer.tree, 'root', 'B');
  addNode(run.answer.tree, 'root', 'C');
  assert.equal(allGoalsMet(p3.task.goals, ctx()), true);

  const p4 = pageOf('lesson-02', 'after-a');
  const run4 = createPageRun(q('lesson-02-cards'), p4.task, run);
  const ctx4 = () => ctxFor(run4, p4.task);
  assert.deepEqual(goalTargets(p4.task.goals[0], ctx4()), [{ kind: 'tree-plus', nodeId: findNodeByPath(run4.answer.tree, ['A']) }], 'Aの＋を強調');
  assert.equal(checkAction({ type: 'plus', path: ['B'] }, p4.task, ctx4()).message, 'まずは、Aの右側の「＋」を押してみよう。');
  assert.equal(checkAction({ type: 'add', parentPath: ['A'], itemId: 'A' }, p4.task, ctx4()).message, 'おしい！ 今回は同じカードを2回使うことはできないよ。');
  assert.equal(checkAction({ type: 'check' }, p4.task, ctx4()).message, '先に、上の指示どおりに操作してみよう。', '答え合わせは目標の操作のあと');
  const a = findNodeByPath(run4.answer.tree, ['A']);
  addNode(run4.answer.tree, a, 'B');
  addNode(run4.answer.tree, a, 'C');
  assert.equal(allGoalsMet(p4.task.goals, ctx4()), true);

  const p5 = pageOf('lesson-02', 'rest');
  const run5 = createPageRun(q('lesson-02-cards'), p5.task, run4);
  const msg = checkAction({ type: 'add', parentPath: ['B'], itemId: 'B' }, p5.task, ctxFor(run5, p5.task)).message;
  assert.equal(msg, 'Bは1枚目で使っているよ。2枚目には、残りのカードを選ぼう。');
});

test('LESSON 04：わざと足りない・重複した樹形図から始め、足りない枝の追加・余分な枝の削除を検知する', () => {
  const add = pageOf('lesson-04', 'add-missing');
  const run = createPageRun(q('lesson-04-cards'), add.task);
  assert.equal(getCompletedOutcomes(run.answer.tree).length, 5, '5通り（BCがない）');
  const b = findNodeByPath(run.answer.tree, ['B']);
  assert.deepEqual(goalTargets(add.task.goals[0], ctxFor(run, add.task)), [{ kind: 'tree-plus', nodeId: b }]);
  addNode(run.answer.tree, b, 'C');
  assert.equal(allGoalsMet(add.task.goals, ctxFor(run, add.task)), true);

  const del = pageOf('lesson-04', 'remove-dup');
  const run2 = createPageRun(q('lesson-04-cards'), del.task);
  const ctx = () => ctxFor(run2, del.task);
  assert.equal(getCompletedOutcomes(run2.answer.tree).length, 7, 'ABが2本');
  const target = goalTargets(del.task.goals[0], ctx())[0];
  assert.equal(target.kind, 'tree-node', '重複したノードを強調');
  assert.equal(goalTargets(del.task.goals[0], { ...ctx(), ui: { activeNodeId: target.nodeId } })[0].id, 'delete', '編集パネルでは削除ボタンを強調');
  const correctB = findNodeByPath(run2.answer.tree, ['B', 'A']);
  assert.match(checkAction({ type: 'delete', path: ['B', 'A'], nodeId: correctB }, del.task, ctx()).message, /必要な枝/);
  assert.match(checkAction({ type: 'plus', path: ['A'] }, del.task, ctx()).message, /追加しない/);
  assert.equal(checkAction({ type: 'delete', path: ['A', 'B'], nodeId: target.nodeId }, del.task, ctx()), null);
  removeNode(run2.answer.tree, target.nodeId);
  assert.equal(allGoalsMet(del.task.goals, ctx()), true);
});

test('LESSON 03・05：指定したマスの選択（行・列の補助表示を減らす）、同じ組み合わせの二重選択の案内', () => {
  const page = pageOf('lesson-03', 'find-cell');
  const run = createPageRun(q('lesson-03-select'), page.task);
  const ctx = () => ctxFor(run, page.task);
  const kinds = () => goalTargets(page.task.goals[currentGoalIndex(page.task.goals, ctx())], ctx()).map((t) => t.kind).sort();
  assert.deepEqual(kinds(), ['cell', 'col', 'row'], '最初は行・列・マスを強調');
  const msg = checkAction({ type: 'cell', key: 'x', row: 'shirt', column: 'jeans', selecting: true }, page.task, ctx()).message;
  assert.equal(msg, 'そのマスは「Tシャツ」と「ジーンズ」の組み合わせだよ。今回は「パーカー」と「ジーンズ」のマスを探そう。');
  const sel = (r, c) => toggleCellSelection(run.model, run.answer.table, findCellKeyByValues(run.model, r, c));
  sel('parka', 'jeans');
  assert.deepEqual(kinds(), ['col', 'row'], '次は行・列だけ');
  sel('sweater', 'shorts');
  assert.deepEqual(kinds(), [], '最後は補助なし');
  sel('shirt', 'shorts');
  assert.equal(allGoalsMet(page.task.goals, ctx()), true);

  const org = pageOf('lesson-05', 'organize');
  const run5 = createPageRun(q('lesson-05-pairs'), org.task);
  const c5 = () => ctxFor(run5, org.task);
  const key = (r, c) => findCellKeyByValues(run5.model, r, c);
  toggleCellSelection(run5.model, run5.answer.table, key('A', 'B'));
  assert.equal(checkAction({ type: 'cell', key: key('B', 'A'), row: 'B', column: 'A', selecting: true }, org.task, c5()).message,
    '「BA」と「AB」は同じ組み合わせだから、どちらか一方だけを選ぼう。');
  // どちら側を選んでも正解（左下のマスでもよい）
  for (const [r, c] of [['C', 'A'], ['A', 'D'], ['C', 'B'], ['B', 'D'], ['D', 'C']]) toggleCellSelection(run5.model, run5.answer.table, key(r, c));
  assert.equal(currentGoalIndex(org.task.goals, c5()), 6, '6組とも一方を選んだ');
  assert.equal(run5.check().isCorrect, true, '既存の判定でも正解');
  assert.equal(allGoalsMet(org.task.goals, c5()), true);
});

test('LESSON 04・06：「対角線に×」と、作れない数のマスの案内', () => {
  const page = pageOf('lesson-06', 'invalid-cells');
  const run = createPageRun(q('lesson-06-zero'), page.task);
  const ctx = () => ctxFor(run, page.task);
  assert.deepEqual(goalTargets(page.task.goals[0], ctx()), [{ kind: 'action', action: 'diagonal-cross' }]);
  setDiagonalCross(run.model, run.answer.table, true);
  assert.equal(evaluateGoal(page.task.goals[0], ctx()), true);
  const k = findCellKeyByValues(run.model, 0, 2);
  assert.equal(checkAction({ type: 'cell', key: k, row: 0, column: 2, selecting: true }, page.task, ctx()).message,
    '02は2けたの整数ではないね。十の位が0のマスは選ばないよ。');
});

test('確率の入力：分子・分母のガイド、6/36 を入れて「約分する」で 1/6（LESSON 08）、整数への切り替え', () => {
  const p4 = pageOf('lesson-08', 'input-636');
  const run = createPageRun(q('lesson-08-sum7'), p4.task, createPageRun(q('lesson-08-sum7'), {}));
  assert.equal(run.step.type, STEP_TYPES.CALCULATE_PROBABILITY);
  const flags = { reduced: false, softChecked: false };
  const ctx = (padOpen = true) => ({ ...ctxFor(run, p4.task), ui: { countPadOpen: padOpen }, flags });
  assert.equal(p4.task.goals[0].instruction, '分子に条件に合う場合の数「6」、分母にすべての場合の数「36」を入れて、約分ボタンを押そう。');
  assert.ok(!p4.task.goals.some((g) => g.type === 'soft-check'), '「約分が足りない」の答え合わせはしない');
  assert.deepEqual(goalTargets(p4.task.goals[0], ctx(false)), [{ kind: 'action', action: 'probability-open' }], 'パネルを開くボタン');
  assert.deepEqual(goalTargets(p4.task.goals[0], ctx()), [{ kind: 'fraction-field', field: 'numerator' }]);
  let input = run.answer.probability;
  input = applyFractionKey(input, 'numerator', '6');
  run.answer.probability = input;
  assert.deepEqual(goalTargets(p4.task.goals[0], ctx()), [{ kind: 'fraction-field', field: 'denominator' }]);
  input = applyFractionKey(applyFractionKey(input, 'denominator', '3'), 'denominator', '6');
  run.answer.probability = input;
  assert.equal(evaluateGoal(p4.task.goals[0], ctx()), false, '6/36 を入れただけではまだ');
  assert.deepEqual(goalTargets(p4.task.goals[0], ctx()), [{ kind: 'action', action: 'fraction-reduce' }], '次は「約分する」');
  // 「約分する」
  flags.reduced = true;
  run.answer.probability = reduceInput(input);
  assert.equal(evaluateGoal(p4.task.goals[0], ctx()), true, '6/36 を約分して 1/6');
  assert.equal(evaluateGoal(p4.task.goals[1], ctx(false)), true, '決定でパネルを閉じた');
  assert.equal(run.check().isCorrect, true, '最初の答え合わせで正解');
  assert.equal(run.step.incorrectCount, 0);
  assert.equal(allGoalsMet(p4.task.goals, ctx(false)), true);
  // 約分ボタンを使わずに、直接 1/6 と入れても次に進める
  const direct = createPageRun(q('lesson-08-sum7'), p4.task, createPageRun(q('lesson-08-sum7'), {}));
  const dflags = { reduced: false, softChecked: false };
  const dctx = (open = true) => ({ ...ctxFor(direct, p4.task), ui: { countPadOpen: open }, flags: dflags });
  direct.answer.probability = { mode: 'fraction', numerator: '1', denominator: '6', integer: '' };
  assert.equal(evaluateGoal(p4.task.goals[0], dctx()), true, '直接 1/6');
  assert.equal(currentGoalIndex(p4.task.goals, dctx()), 1, '次は「決定」');
  assert.equal(direct.check().isCorrect, true);
  assert.equal(allGoalsMet(p4.task.goals, dctx(false)), true);

  const pi = pageOf('lesson-11', 'integer');
  const runZ = createPageRun(q('lesson-11-zero'), pi.task);
  const cz = (open = true) => ({ ...ctxFor(runZ, pi.task), ui: { countPadOpen: open } });
  assert.deepEqual(goalTargets(pi.task.goals[0], cz()), [{ kind: 'fraction-mode', mode: 'integer' }]);
  runZ.answer.probability = applyFractionKey({ ...runZ.answer.probability, mode: 'integer' }, 'numerator', '0');
  assert.equal(currentGoalIndex(pi.task.goals, cz()), 2, '整数の0を入れた');
});

test('確率0：何も選ばずに答え合わせ。選ぼうとすると案内', () => {
  const page = pageOf('lesson-11', 'zero');
  const run = createPageRun(q('lesson-11-zero'), page.task);
  assert.equal(run.step.type, STEP_TYPES.SELECT_OUTCOMES, '「つくる」を済ませた状態から');
  assert.match(checkAction({ type: 'outcome', path: ['3'], selecting: true }, page.task, ctxFor(run, page.task)).message, /3の目だね/);
  assert.deepEqual(goalTargets(page.task.goals[0], ctxFor(run, page.task)), [{ kind: 'action', action: 'check' }]);
  assert.equal(run.check().isCorrect, true);
  assert.equal(allGoalsMet(page.task.goals, ctxFor(run, page.task)), true);
});

test('もう一度やってみる：そのページと、状態を引き継ぐ後のページを初期化する', () => {
  const lesson = lessonOf('lesson-02');
  assert.deepEqual(dependentPageIds(lesson, 'first-level'), ['after-a', 'rest', 'count']);
  assert.deepEqual(dependentPageIds(lesson, 'rest'), ['count']);
  const s = createLessonSession(lesson);
  for (const id of ['intro', 'first-card', 'first-level', 'after-a', 'rest', 'count']) {
    markPageComplete(s, id);
    s.pageStates[id] = { done: true };
  }
  const cleared = resetPage(s, lesson, 'rest');
  assert.deepEqual(cleared, ['rest', 'count']);
  assert.ok(!s.completedPageIds.includes('rest') && !s.completedPageIds.includes('count'));
  assert.ok(s.completedPageIds.includes('after-a'), '前のページはそのまま');
  assert.equal(s.pageStates.count, undefined);
});

test('確認問題：自力で正解するとクリア。正解を見たら学習済み。誤答・ヒントがあっても自力で正解すればクリア', () => {
  const lesson = lessonOf('lesson-11'); // 確認問題2問
  const s = createLessonSession(lesson);
  recordPracticeResult(s, 'practice', 0, fakeResult(false));
  assert.equal(lessonOutcome(s, lesson).finished, false, '2問目がまだ');
  recordPracticeResult(s, 'practice', 1, { ...fakeResult(false), isFirstTryCorrect: false, hintCount: 2 });
  assert.equal(lessonOutcome(s, lesson).cleared, true);
  recordPracticeResult(s, 'practice', 1, fakeResult(true));
  const outcome = finishSession(s, lesson, { now: () => 5 });
  assert.deepEqual([outcome.cleared, outcome.solved, outcome.total], [false, 1, 2], '正解を見ると学習済み');
  assert.equal(s.status, 'completed');
});

test('確認問題は既存の判定・ヒント・正解を見るで解き、結果はトレーニングの成績とは別に残す', () => {
  const lesson = lessonOf('lesson-12');
  const s = createLessonSession(lesson);
  const run = createPageRun(q('lesson-12-practice'), {});
  assert.deepEqual(run.question.steps.map((x) => x.type), ['select-cells', 'calculate-probability', 'calculate-complement'], '既存の反対の場合のステップ構成');
  assert.equal(run.step.def.selectTarget, 'complement');
  assert.ok(run.revealNextHint(), 'ヒントを使える');
  for (let i = 0; i < 3; i += 1) {
    run.answer.table.cells[run.model.cellOrder[0]].isSelected = !run.answer.table.cells[run.model.cellOrder[0]].isSelected;
    run.check();
  }
  assert.equal(run.revealSolution(), true, '3回まちがえると正解を見られる');
  run.nextStep();
  // 反対の場合（2個とも奇数）の確率 1/4 → 求める確率 1 − 1/4 ＝ 3/4
  run.answer.probability = { mode: 'fraction', numerator: '1', denominator: '4', integer: '' };
  assert.equal(run.check().isCorrect, true);
  run.nextStep();
  run.answer.probability = { mode: 'fraction', numerator: '3', denominator: '4', integer: '' };
  assert.equal(run.check().isCorrect, true);
  assert.equal(run.nextStep(), 'complete');
  recordPracticeResult(s, 'practice', 0, run.buildResult());
  assert.equal(lessonOutcome(s, lesson).cleared, false);
  assert.equal(s.practiceResults[0].usedSolution, true);
});

test('クリア状況：最後まで受講したときだけ記録。クリアは再受講で正解を見ても保つ。小6・中2で共有', () => {
  const progress = createLessonProgress();
  assert.equal(getLessonStatus(progress, 'lesson-01'), 'not-started');
  recordLessonCompletion(progress, 'lesson-01', { cleared: false });
  assert.equal(getLessonStatus(progress, 'lesson-01'), 'completed');
  recordLessonCompletion(progress, 'lesson-01', { cleared: true });
  recordLessonCompletion(progress, 'lesson-01', { cleared: false });
  assert.deepEqual(progress['lesson-01'], {
    status: 'cleared', completedCount: 3, clearedCount: 1, lastResult: 'completed',
  });
  recordLessonCompletion(progress, 'lesson-07', { cleared: true });
  recordLessonCompletion(progress, 'lesson-02', { cleared: false });
  const elem = catalog.lessons.filter((l) => l.grades.includes('elementary6'));
  const junior = catalog.lessons.filter((l) => l.grades.includes('junior2'));
  assert.deepEqual(summarizeProgress(progress, elem), { cleared: 1, completed: 1, total: 6 });
  assert.deepEqual(summarizeProgress(progress, junior), { cleared: 2, completed: 1, total: 12 });
});

test('全レッスンの操作体験：前のページから順に正しく操作すると、すべてのページの目標を達成できる', () => {
  for (const lesson of catalog.lessons) {
    const runs = {};
    for (const page of lesson.pages.filter((p) => p.task)) {
      const source = page.task.from ? runs[page.task.from] : null;
      const run = createPageRun(q(page.task.question), page.task, source);
      const flags = { reduced: false, softChecked: false };
      const ctx = (open) => ({ ...ctxFor(run, page.task), ui: { countPadOpen: open }, flags });
      // 目標を1つずつ達成する（画面の操作の代わりに、同じ解答状態を作る）
      for (let guard = 0; guard < 20 && !allGoalsMet(page.task.goals, ctx(false)); guard += 1) {
        const goal = page.task.goals[currentGoalIndex(page.task.goals, ctx(false))];
        satisfy(goal, run, flags);
      }
      assert.ok(allGoalsMet(page.task.goals, ctx(false)), `${lesson.id}/${page.id}`);
      runs[page.id] = run;
    }
  }
});

/** 目標を満たす解答状態を作る（テスト用） */
function satisfy(goal, run, flags) {
  const tree = run.answer.tree;
  switch (goal.type) {
    case 'tree-complete':
      for (const id of getBlankNodeIds(tree)) {
        const parent = tree.nodes[tree.nodes[id].parentId];
        const used = parent.children.map((c) => tree.nodes[c].itemId);
        const choice = run.question.treeConfig.choicesByLevel[tree.nodes[id].depth - 1].find((x) => !used.includes(x));
        updateNode(tree, id, choice);
      }
      break;
    case 'tree-paths': {
      const paths = goal.paths === 'all' ? run.question.correctOutcomes : goal.paths;
      for (const p of paths) {
        for (let k = 1; k <= p.length; k += 1) {
          if (!findNodeByPath(tree, p.slice(0, k))) addNode(tree, findNodeByPath(tree, p.slice(0, k - 1)), p[k - 1]);
        }
      }
      break;
    }
    case 'tree-exact': {
      const t = goalTargets(goal, { run, question: run.question, ui: {} })[0];
      removeNode(tree, t.nodeId);
      break;
    }
    case 'outcomes-selected':
      tree.selectedOutcomeNodeIds = goal.paths.map((p) => findNodeByPath(tree, p));
      break;
    case 'cells-selected':
      for (const [r, c] of goal.cells) run.answer.table.cells[findCellKeyByValues(run.model, r, c)].isSelected = true;
      break;
    case 'one-of':
      run.answer.table.cells[findCellKeyByValues(run.model, ...goal.cells[0])].isSelected = true;
      break;
    case 'diagonal':
      setDiagonalCross(run.model, run.answer.table, true);
      break;
    case 'probability':
      if (goal.from) {
        // from の分数を入れてから「約分する」（LESSON 08：6/36 → 1/6）
        run.answer.probability = reduceInput({
          mode: 'fraction', numerator: String(goal.from.numerator), denominator: String(goal.from.denominator), integer: '',
        });
        flags.reduced = true;
        break;
      }
      run.answer.probability = goal.value.integer !== undefined
        ? { mode: 'integer', numerator: '', denominator: '', integer: String(goal.value.integer) }
        : { mode: 'fraction', numerator: String(goal.value.numerator), denominator: String(goal.value.denominator), integer: '' };
      break;
    case 'mode':
      run.answer.probability = { ...run.answer.probability, mode: goal.mode };
      break;
    case 'reduced':
      run.answer.probability = reduceInput(run.answer.probability);
      flags.reduced = true;
      break;
    case 'soft-check': {
      const r = run.check();
      flags.softChecked = Boolean(r?.isSoft);
      break;
    }
    case 'step-resolved': {
      if (run.isEditable && run.step.type !== STEP_TYPES.SELECT_OUTCOMES && run.step.type !== STEP_TYPES.SELECT_CELLS
        && run.step.type !== STEP_TYPES.MARK_VALID_CELLS && run.step.type !== STEP_TYPES.BUILD_TREE) {
        run.autoSolve();
      } else if (run.isEditable) {
        const before = JSON.stringify(run.answer);
        const r = run.check();
        if (!r?.isCorrect) {
          run.answer = JSON.parse(before);
          run.step.status = 'answering';
          run.autoSolve();
        }
      }
      break;
    }
    default:
      break;
  }
}
