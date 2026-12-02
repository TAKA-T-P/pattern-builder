/**
 * 第5段階：パーフェクトチャレンジ（指示書 31-1〜31-3）。
 * 判定は既存の QuestionRun で実際に解いた結果から確かめる。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getQuestion, loadBank, loadJson } from './helpers.js';
import { QuestionRun } from '../js/core/game-manager.js';
import { STEP_TYPES } from '../js/config.js';
import { createTreeFromOutcomes, getCompletedOutcomes } from '../js/builders/tree-builder.js';
import { getCorrectTreeOutcomes, getOutcomeKeyFn } from '../js/core/answer-validator.js';
import { getCanonicalSelection } from '../js/builders/table-builder.js';
import { inputFromFraction } from '../js/utils/probability.js';
import { isPerfectResult } from '../js/records/statistics.js';
import { createDefaultSaveData } from '../js/storage/save-schema.js';
import { createRng } from '../js/utils/random.js';
import {
  CHALLENGE_QUESTION_COUNT, buildChallengeQuestions, canStartChallenge, challengeKey, challengeSettings, coursesForGrade,
  createEligibility, loseEligibility, newAttempt, nextTitle, recordChallengeAbandon, recordChallengeResult, recordChallengeStart,
  titleForStreak, titlesFor,
} from '../js/challenge/challenge.js';

const courses = loadJson('data/challenge-courses.json');
const titles = titlesFor(loadJson('data/challenge-titles.json'));

/** いまのステップに正しい答えを入れる */
function fill(run) {
  const q = run.question;
  const a = run.answer;
  switch (run.step.type) {
    case STEP_TYPES.BUILD_TREE: a.tree = createTreeFromOutcomes(getCorrectTreeOutcomes(q), q.treeConfig.depth); break;
    case STEP_TYPES.SELECT_OUTCOMES: {
      const keyOf = getOutcomeKeyFn(q);
      const list = run.selectTargetOf() === 'complement' ? run.outcomeSets.complement : run.outcomeSets.target;
      const keys = new Set(list.map(keyOf));
      a.tree.selectedOutcomeNodeIds = getCompletedOutcomes(a.tree).filter((o) => keys.has(keyOf(o.path))).map((o) => o.nodeId);
      break;
    }
    case STEP_TYPES.FILL_TABLE:
      for (const k of run.model.cellOrder) if (run.model.cells[k].isBlankTarget) a.table.cells[k].inputValue = String(run.model.cells[k].expectedValue);
      break;
    case STEP_TYPES.SELECT_CELLS:
    case STEP_TYPES.MARK_VALID_CELLS: {
      let keys = run.model.validOutcomeKeys;
      if (run.step.type === STEP_TYPES.SELECT_CELLS) keys = run.selectTargetOf() === 'complement' ? run.model.complementOutcomeKeys : run.model.targetOutcomeKeys;
      const sel = new Set(getCanonicalSelection(run.model, keys));
      for (const k of run.model.cellOrder) a.table.cells[k].isSelected = sel.has(k);
      break;
    }
    case STEP_TYPES.COUNT_OUTCOMES: a.count = String(run.getExpectedCount()); break;
    case STEP_TYPES.CHOOSE_COMPLEMENT: a.complementChoice = q.complementChoiceAnswer; break;
    default: a.probability = inputFromFraction(run.getExpectedProbability());
  }
}

/** 最後まで解く。before(run) はステップごとの答え合わせの前の操作 */
function solve(id, before = () => {}) {
  const run = new QuestionRun(getQuestion(id));
  while (!run.isComplete) {
    before(run);
    if (run.isEditable) {
      fill(run);
      run.check();
    }
    run.nextStep();
  }
  return run.buildResult();
}

test('パーフェクトの判定（問題単位）：初回正解・ヒントなし・正解を見ていない', () => {
  assert.equal(isPerfectResult(solve('tree-001')), true, '初回正解');
  // 答え合わせの前に直す・1つ戻す・リセットは資格を保つ
  assert.equal(isPerfectResult(solve('tree-006', (run) => {
    if (run.step.type !== STEP_TYPES.BUILD_TREE || !run.isEditable) return;
    run.mutate((a) => { a.tree = createTreeFromOutcomes([['A', 'A']], 2, { fixed: false }); });
    run.undo();
    run.mutate((a) => { a.tree = createTreeFromOutcomes([['B', 'B']], 2, { fixed: false }); });
    run.reset();
  })), true, '答え合わせ前の修正・1つ戻す・リセット');
  // 1ステップだけ誤答
  assert.equal(isPerfectResult(solve('tree-009', (run) => {
    if (run.step.type === STEP_TYPES.COUNT_OUTCOMES && run.step.incorrectCount === 0) {
      run.answer.count = '99';
      run.check();
    }
  })), false, '不正解のあとで正解');
  // ヒントを使って初回正解
  const hinted = solve('tree-002', (run) => { if (run.stepIndex === 0 && run.step.hintLevel === 0) run.revealNextHint(); });
  assert.equal(hinted.isFirstTryCorrect, true, '通常の初回正解');
  assert.equal(isPerfectResult(hinted), false, 'パーフェクトではない');
  // 約分不足を直して正解・「約分する」を使っても資格を保つ
  assert.equal(isPerfectResult(solve('prob-table-001', (run) => {
    if (run.step.type === STEP_TYPES.CALCULATE_PROBABILITY && run.step.softErrors.length === 0) {
      run.answer.probability = {
        mode: 'fraction', numerator: '6', denominator: '36', integer: '',
      };
      assert.equal(run.check().isSoft, true);
      run.answer.probability = {
        mode: 'fraction', numerator: '3', denominator: '0', integer: '',
      };
      assert.equal(run.check(), null, '分母0は答え合わせできない');
    }
  })), true, '約分不足・分母0では資格を失わない');
  // 正解を見る
  const revealed = solve('table-004', (run) => {
    if (run.stepIndex !== 0 || !run.isEditable) return;
    for (let i = 0; i < 3; i += 1) {
      for (const k of run.model.cellOrder) if (run.model.cells[k].isBlankTarget) run.answer.table.cells[k].inputValue = 'まちがい';
      assert.equal(run.check().isCorrect, false);
    }
    run.revealSolution();
  });
  assert.equal(isPerfectResult(revealed), false);
  // 条件に合う場合が0通り
  assert.equal(isPerfectResult(solve('prob-tree-012')), true, '何も選ばずに正解');
});

test('資格は一度失うと戻らない。最初に失った理由と場所を残す', () => {
  const e = createEligibility();
  assert.equal(loseEligibility(e, { questionIndex: 2, stepIndex: 1, reason: 'incorrect' }), true);
  assert.equal(loseEligibility(e, { questionIndex: 4, stepIndex: 0, reason: 'hint-used' }), false);
  assert.deepEqual(e, { perfectEligible: false, firstFailure: { questionIndex: 2, stepIndex: 1, reason: 'incorrect' } });
});

test('連続記録：パーフェクトで1増え、失敗で0。最高記録は減らない。10回を超えても伸びる。称号は失わない', () => {
  const d = createDefaultSaveData();
  const key = challengeKey('junior2', 'all-mixed', 2);
  const play = (perfect) => {
    const a = newAttempt(key);
    recordChallengeStart(d, a);
    return recordChallengeResult(d, {
      attemptId: a.attemptId, challengeKey: key, perfect, completedAt: new Date(),
    }, titles);
  };
  const first = play(true);
  assert.equal(first.record.currentStreak, 1);
  assert.deepEqual(first.newTitles.map((t) => t.id), ['perfect-title-01']);
  assert.equal(first.newRecord, true);
  for (let i = 0; i < 4; i += 1) play(true);
  const fail = play(false);
  assert.deepEqual([fail.record.currentStreak, fail.record.bestStreak], [0, 5]);
  assert.equal(fail.newTitles.length, 0);
  assert.ok(fail.record.unlockedTitles.includes('perfect-title-05'), '称号は失わない');
  let last;
  for (let i = 0; i < 12; i += 1) last = play(true);
  assert.deepEqual([last.record.currentStreak, last.record.bestStreak], [12, 12], '10回を超えても伸びる');
  assert.equal(last.record.unlockedTitles.length, 10);
  assert.equal(nextTitle(titles, 12), null, '最高の称号のあとは次の称号なし');
  assert.equal(titleForStreak(titles, 12).id, 'perfect-title-10');
  const r = d.challengeRecords[key];
  assert.deepEqual([r.attempts, r.completedAttempts, r.perfectCount], [18, 18, 17]);
});

test('記録は学習コース・チャレンジコース・難易度ごとに独立。ほかのコースを遊んでもリセットしない', () => {
  const d = createDefaultSaveData();
  const win = (key) => {
    const a = newAttempt(key);
    recordChallengeStart(d, a);
    recordChallengeResult(d, {
      attemptId: a.attemptId, challengeKey: key, perfect: true, completedAt: new Date(),
    }, titles);
  };
  const lose = (key) => {
    const a = newAttempt(key);
    recordChallengeStart(d, a);
    recordChallengeResult(d, {
      attemptId: a.attemptId, challengeKey: key, perfect: false, completedAt: new Date(),
    }, titles);
  };
  win('junior2:counting-tree:1');
  win('junior2:counting-tree:1');
  lose('junior2:counting-tree:2');
  lose('elementary6:counting-tree:1');
  win('junior2:probability-mixed:1');
  assert.equal(d.challengeRecords['junior2:counting-tree:1'].currentStreak, 2);
  assert.equal(d.challengeRecords['junior2:counting-tree:2'].currentStreak, 0);
  assert.equal(d.challengeRecords['elementary6:counting-tree:1'].bestStreak, 0);
});

test('途中終了：そのコースの連続記録だけを0にし、同じ中断を二度数えない。結果も二度集計しない', () => {
  const d = createDefaultSaveData();
  const key = 'junior2:counting-mixed:1';
  const other = 'junior2:counting-tree:1';
  for (const k of [key, other]) {
    const a = newAttempt(k);
    recordChallengeStart(d, a);
    recordChallengeResult(d, {
      attemptId: a.attemptId, challengeKey: k, perfect: true, completedAt: new Date(),
    }, titles);
  }
  const a = newAttempt(key);
  recordChallengeStart(d, a);
  assert.equal(d.activeChallenge.attemptId, a.attemptId, '始めた時点で進行中として残す');
  assert.equal(recordChallengeAbandon(d, a.attemptId, key), true);
  assert.equal(recordChallengeAbandon(d, a.attemptId, key), false, '同じ中断は一度だけ');
  assert.equal(d.activeChallenge, null);
  const r = d.challengeRecords[key];
  assert.deepEqual([r.currentStreak, r.bestStreak, r.abandonedAttempts, r.attempts], [0, 1, 1, 2]);
  assert.equal(d.challengeRecords[other].currentStreak, 1, 'ほかのコースはそのまま');
  // 完了した結果の再表示で二重に数えない
  const b = newAttempt(key);
  recordChallengeStart(d, b);
  const args = { attemptId: b.attemptId, challengeKey: key, perfect: true, completedAt: new Date() };
  assert.ok(recordChallengeResult(d, args, titles));
  assert.equal(recordChallengeResult(d, args, titles), false);
  assert.equal(d.challengeRecords[key].perfectCount, 2);
});

test('コース：小6は3コース、中2は7コース', () => {
  assert.deepEqual(coursesForGrade(courses, 'elementary6').map((c) => c.id), ['counting-tree', 'counting-table', 'counting-mixed']);
  assert.equal(coursesForGrade(courses, 'junior2').length, 7);
});

test('出題：5問・指定の学年と難易度・コースの範囲・重複なし・5種類以上なら別々のカテゴリ・ミックスは3問と2問', async () => {
  const bank = await loadBank();
  for (const grade of ['elementary6', 'junior2']) {
    for (const course of coursesForGrade(courses, grade)) {
      for (const difficulty of [1, 2, 3]) {
        const settings = challengeSettings(course, grade, difficulty);
        if (!canStartChallenge(bank, settings)) {
          assert.equal(buildChallengeQuestions(bank, settings, createRng(1)), null, `${grade} ${course.id} ★${difficulty} は始められない`);
          continue;
        }
        for (const seed of [1, 2, 3]) {
          const list = buildChallengeQuestions(bank, settings, createRng(seed * 31 + difficulty));
          const tag = `${grade} ${course.id} ★${difficulty} seed${seed}`;
          assert.equal(list.length, CHALLENGE_QUESTION_COUNT, tag);
          assert.ok(list.every((q) => q.difficulty === difficulty), `${tag} 難易度`);
          assert.ok(list.every((q) => (q.grade ?? ['elementary6', 'junior2']).includes(grade)), `${tag} 学年`);
          if (course.mode !== 'mix') assert.ok(list.every((q) => q.type === course.mode), `${tag} 形式`);
          if (course.learningContent !== 'mix') assert.ok(list.every((q) => (q.learningContent ?? 'counting') === course.learningContent), `${tag} 学習内容`);
          assert.ok(list.every((q) => !q.comparisonRole), `${tag} 比較問題は出さない`);
          const sigs = list.map((q) => q.signature ?? bank.signatures.get(q.id));
          assert.equal(new Set(sigs).size, 5, `${tag} 重複なし`);
          const groups = new Set(list.map((q) => bank.groupOf(q)));
          const available = bank.getAvailableGroups(settings).length;
          if (available >= 5) assert.equal(groups.size, 5, `${tag} 5つのカテゴリ`);
          else assert.ok(groups.size >= Math.min(available, 2), `${tag} 複数のカテゴリ`);
          if (course.mode === 'mix' && groups.size >= 2) {
            const trees = list.filter((q) => q.type === 'tree').length;
            assert.ok([2, 3].includes(trees) || available < 3, `${tag} 樹形図${trees}問`);
          }
        }
      }
    }
  }
});

test('もう一度チャレンジ：直前の5問と同じ問題はできるだけ続けない', async () => {
  const bank = await loadBank();
  const course = coursesForGrade(courses, 'junior2').find((c) => c.id === 'all-mixed');
  const settings = challengeSettings(course, 'junior2', 2);
  const first = buildChallengeQuestions(bank, settings, createRng(5));
  const prev = first.map((q) => q.signature ?? bank.signatures.get(q.id));
  const second = buildChallengeQuestions(bank, settings, createRng(5), prev);
  const again = second.map((q) => q.signature ?? bank.signatures.get(q.id));
  assert.equal(again.filter((s) => prev.includes(s)).length, 0);
});
