import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getQuestion, loadAllQuestions, seededRandom } from './helpers.js';
import {
  buildQuestionResult, classifyQuestionResult, createSession, getRetryQuestionIds, recordQuestionResult,
  summarizeSession, completeSession, advanceQuestion, getCurrentQuestionId,
} from '../js/core/session-manager.js';
import { QuestionBank } from '../js/core/question-manager.js';
import { QuestionRun } from '../js/core/game-manager.js';
import { addNode, getCompletedOutcomes, ROOT_ID } from '../js/builders/tree-builder.js';
import { findCellKeyByValues } from '../js/builders/table-builder.js';
import { STEP_STATUS } from '../js/config.js';

const step = (over = {}) => ({
  type: 'build-tree', firstTryCorrect: true, finalCorrect: true, incorrectCount: 0, hintCount: 0, usedSolution: false, errors: [], ...over,
});

test('成績の分類：初回正解・再挑戦で正解・解説確認・ヒント使用', () => {
  const first = buildQuestionResult('q1', [step(), step({ type: 'count-outcomes' })], 1000);
  assert.equal(classifyQuestionResult(first), 'first-try');
  assert.equal(first.isFinalCorrect, true);

  const withHint = buildQuestionResult('q2', [step({ hintCount: 2 }), step()], 1000);
  assert.equal(classifyQuestionResult(withHint), 'first-try');
  assert.equal(withHint.hintCount, 2);

  const retry = buildQuestionResult('q3', [
    step(),
    step({ type: 'select-outcomes', firstTryCorrect: false, incorrectCount: 2, errors: ['missing-outcome'] }),
    step({ type: 'count-outcomes' }),
  ], 1000);
  assert.equal(classifyQuestionResult(retry), 'retry-correct');
  assert.equal(retry.isFirstTryCorrect, false);
  assert.equal(retry.isFinalCorrect, true);
  assert.equal(retry.incorrectCount, 2);

  const solution = buildQuestionResult('q4', [
    step({ firstTryCorrect: false, finalCorrect: false, incorrectCount: 3, usedSolution: true }),
    step({ type: 'count-outcomes' }),
  ], 1000);
  assert.equal(classifyQuestionResult(solution), 'solution-viewed');
  assert.equal(solution.isFinalCorrect, false);
});

test('セッションの集計：初回正解率（四捨五入）・最終正解数・ヒント回数', () => {
  let t = 0;
  const session = createSession({ mode: 'mix', difficulty: 2, questionCount: 3 }, ['a', 'b', 'c'], { now: () => t });
  recordQuestionResult(session, buildQuestionResult('a', [step()], 1));
  recordQuestionResult(session, buildQuestionResult('b', [step({ firstTryCorrect: false, incorrectCount: 1, hintCount: 1 })], 1));
  recordQuestionResult(session, buildQuestionResult('c', [step({ firstTryCorrect: false, finalCorrect: false, usedSolution: true, hintCount: 3 })], 1));
  t = 328000;
  completeSession(session, () => t);
  const s = summarizeSession(session);
  assert.equal(s.firstTryCount, 1);
  assert.equal(s.firstTryRate, 33);
  assert.equal(s.finalCorrectCount, 2);
  assert.equal(s.hintCount, 4);
  assert.equal(s.solutionViewedCount, 1);
  assert.equal(s.elapsedMs, 328000);
  assert.deepEqual(s.perQuestion.map((p) => p.classification), ['first-try', 'retry-correct', 'solution-viewed']);
  assert.deepEqual(getRetryQuestionIds(session), ['b', 'c']);
});

test('再挑戦：新しいセッションを作り、元の結果を上書きしない', () => {
  const s1 = createSession({ mode: 'tree', difficulty: 1, questionCount: 2 }, ['a', 'b']);
  recordQuestionResult(s1, buildQuestionResult('a', [step()], 1));
  recordQuestionResult(s1, buildQuestionResult('b', [step({ firstTryCorrect: false })], 1));
  const retryIds = getRetryQuestionIds(s1);
  const s2 = createSession(s1.settings, retryIds, { isRetry: true, parentSessionId: s1.id });
  recordQuestionResult(s2, buildQuestionResult('b', [step()], 1));
  assert.notEqual(s1.id, s2.id);
  assert.equal(s2.questionIds.length, 1);
  assert.equal(s1.questionResults.find((r) => r.questionId === 'b').isFirstTryCorrect, false);
  assert.equal(getRetryQuestionIds(s2).length, 0);
});

test('問題の進行', () => {
  const s = createSession({ mode: 'tree', difficulty: 1, questionCount: 2 }, ['a', 'b']);
  assert.equal(getCurrentQuestionId(s), 'a');
  assert.equal(advanceQuestion(s), 'b');
});

// ---- 出題 ----
const bank = new QuestionBank(loadAllQuestions());

test('同じ問題を重複出題しない・条件に一致する問題のみ出題', () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const ids = bank.pickQuestionIds({ mode: 'tree', difficulty: 2, questionCount: 5 }, seededRandom(seed));
    assert.equal(ids.length, 5);
    assert.equal(new Set(ids).size, 5);
    for (const id of ids) {
      const q = bank.getById(id);
      assert.equal(q.type, 'tree');
      assert.equal(q.difficulty, 2);
    }
  }
});

test('ミックス：樹形図と表をできるだけ均等に（奇数ならどちらかが1問多い）', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 40; seed += 1) {
    const ids = bank.pickQuestionIds({ mode: 'mix', difficulty: 3, questionCount: 5 }, seededRandom(seed));
    assert.equal(new Set(ids).size, 5);
    const trees = ids.filter((id) => bank.getById(id).type === 'tree').length;
    assert.ok(trees === 2 || trees === 3);
    seen.add(trees);
    const even = bank.pickQuestionIds({ mode: 'mix', difficulty: 3, questionCount: 10 }, seededRandom(seed));
    assert.equal(even.filter((id) => bank.getById(id).type === 'tree').length, 5);
  }
  assert.equal(seen.size, 2, '奇数のときにどちらが多くなるかがランダム');
});

test('問題数の選択制限は問題データの件数から算出する', () => {
  assert.equal(bank.countAvailable('tree', 1), 5);
  assert.equal(bank.countAvailable('mix', 1), 10);
  assert.deepEqual(bank.getQuestionCountOptions('tree', 1).map((o) => o.enabled), [true, true, true, false]);
  assert.deepEqual(bank.getQuestionCountOptions('mix', 1).map((o) => o.enabled), [true, true, true, true]);
  assert.equal(bank.resolveQuestionCount('tree', 1, 10), 5);
  const small = new QuestionBank(loadAllQuestions().filter((q) => q.id === 'tree-001' || q.id === 'tree-002'));
  assert.deepEqual(small.getQuestionCountOptions('tree', 1).map((o) => o.enabled), [true, false, false, false]);
  assert.equal(small.resolveQuestionCount('tree', 1, 5), 1);
  assert.equal(small.resolveQuestionCount('table', 1, 5), 0);
});

// ---- 1問の進行（ステップ・履歴・ヒント） ----
function buildCorrectTree(run) {
  run.mutate((answer) => {
    for (const outcome of run.question.correctOutcomes) {
      let parent = ROOT_ID;
      for (const itemId of outcome) {
        const existing = answer.tree.nodes[parent].children.find((c) => answer.tree.nodes[c].itemId === itemId);
        parent = existing ?? addNode(answer.tree, parent, itemId).nodeId;
      }
    }
  });
}

test('複数ステップの途中で誤答した場合の成績', () => {
  let t = 0;
  const run = new QuestionRun(getQuestion('tree-009'), { now: () => t });
  buildCorrectTree(run);
  assert.equal(run.check().isCorrect, true);
  assert.equal(run.nextStep(), 'next');
  // 選択ステップ：1回まちがえてから正解
  assert.equal(run.check().isCorrect, false);
  assert.equal(run.revealNextHint(), true);
  run.mutate((a) => {
    a.tree.selectedOutcomeNodeIds = getCompletedOutcomes(a.tree)
      .filter((o) => ['12', '32'].includes(o.path.join(''))).map((o) => o.nodeId);
  });
  assert.equal(run.check().isCorrect, true);
  run.nextStep();
  run.mutate((a) => { a.count = '2'; });
  assert.equal(run.check().isCorrect, true);
  t = 42000;
  assert.equal(run.nextStep(), 'complete');
  const result = run.buildResult();
  assert.equal(result.isFirstTryCorrect, false);
  assert.equal(result.isFinalCorrect, true);
  assert.equal(result.hintCount, 1);
  assert.equal(result.incorrectCount, 1);
  assert.equal(result.elapsedMs, 42000);
  assert.deepEqual(result.stepResults.map((s) => s.firstTryCorrect), [true, false, true]);
  assert.deepEqual(result.stepResults[1].errors, ['missing-outcome']);
  assert.equal(classifyQuestionResult(result), 'retry-correct');
});

test('正解を見る：3回目の不正解から使用でき、正解状態を次のステップへ引き継ぐ', () => {
  const run = new QuestionRun(getQuestion('tree-012'));
  assert.equal(run.canRevealSolution(), false);
  for (let i = 0; i < 3; i += 1) run.check();
  assert.equal(run.step.incorrectCount, 3);
  assert.equal(run.revealSolution(), true);
  assert.equal(run.step.status, STEP_STATUS.REVEALED);
  assert.equal(run.isEditable, false);
  assert.equal(run.mutate(() => true), false, '正解済みのステップは編集不可');
  run.nextStep();
  assert.equal(getCompletedOutcomes(run.answer.tree).length, 12);
  assert.deepEqual(run.answer.tree.selectedOutcomeNodeIds, []);
  run.mutate((a) => {
    a.tree.selectedOutcomeNodeIds = getCompletedOutcomes(a.tree)
      .filter((o) => ['21', '31', '41', '13', '23', '43'].includes(o.path.join(''))).map((o) => o.nodeId);
  });
  assert.equal(run.check().isCorrect, true);
  run.nextStep();
  run.mutate((a) => { a.count = '6'; });
  run.check();
  run.nextStep();
  const result = run.buildResult();
  assert.equal(result.usedSolution, true);
  assert.equal(classifyQuestionResult(result), 'solution-viewed');
});

test('1つ戻す・リセット：リセットしても誤答回数・ヒント回数は戻らない', () => {
  const run = new QuestionRun(getQuestion('table-001'));
  const k1 = findCellKeyByValues(run.model, 1, 6);
  const k2 = findCellKeyByValues(run.model, 2, 5);
  run.mutate((a) => { a.table.cells[k1].isSelected = true; });
  run.mutate((a) => { a.table.cells[k2].isSelected = true; });
  assert.equal(run.undo(), true);
  assert.equal(run.answer.table.cells[k2].isSelected, false);
  assert.equal(run.answer.table.cells[k1].isSelected, true);
  run.check();
  run.revealNextHint();
  run.revealNextHint();
  assert.equal(run.reset(), true);
  assert.equal(run.answer.table.cells[k1].isSelected, false);
  assert.equal(run.step.incorrectCount, 1);
  assert.equal(run.step.hintLevel, 2);
  // リセットも1つ戻すで取り消せる
  assert.equal(run.undo(), true);
  assert.equal(run.answer.table.cells[k1].isSelected, true);
});

test('ヒント：段階は最大数まで、再確認は使用回数に数えない', () => {
  const run = new QuestionRun(getQuestion('tree-001'));
  assert.equal(run.revealNextHint(), true);
  assert.equal(run.revealNextHint(), true);
  assert.equal(run.revealNextHint(), true);
  assert.equal(run.revealNextHint(), false);
  assert.equal(run.getVisibleHints().length, 3);
  assert.equal(run.step.hintLevel, 3);
});

test('問題切り替え時に状態が初期化される（選択・ヒント・履歴が残らない）', () => {
  const q = getQuestion('table-001');
  const run1 = new QuestionRun(q);
  run1.mutate((a) => { a.table.cells[findCellKeyByValues(run1.model, 1, 6)].isSelected = true; });
  run1.revealNextHint();
  const run2 = new QuestionRun(q);
  assert.equal(run2.history.canUndo(), false);
  assert.equal(run2.step.hintLevel, 0);
  assert.equal(Object.values(run2.answer.table.cells).some((c) => c.isSelected), false);
  // 問題データ自体は変更されない
  assert.deepEqual(q, getQuestion('table-001'));
});

test('ステップが切り替わると操作履歴がクリアされる', () => {
  const run = new QuestionRun(getQuestion('tree-006'));
  buildCorrectTree(run);
  assert.equal(run.canUndo(), true);
  run.check();
  run.nextStep();
  assert.equal(run.canUndo(), false);
});

test('空欄が残っている場合は答え合わせできない（誤答に数えない）', () => {
  const run = new QuestionRun(getQuestion('tree-001'));
  assert.equal(run.getCheckAvailability().ok, false);
  assert.equal(run.check(), null);
  assert.equal(run.step.incorrectCount, 0);
});
