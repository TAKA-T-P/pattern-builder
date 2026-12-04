/**
 * 第5段階：パーフェクトチャレンジ（指示書 31-1〜31-3）。Ver. 0.6.3：称号は累計回数と★の数、記録はコースごと。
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
import { createDefaultSaveData, migrateSaveData, validateSaveData } from '../js/storage/save-schema.js';
import { createRng } from '../js/utils/random.js';
import {
  CHALLENGE_QUESTION_COUNT, buildChallengeQuestions, canStartChallenge, challengeKey, challengeSettings, coursesForGrade,
  bestForGrade, createEligibility, loseEligibility, newAttempt, nextTitle, recordChallengeAbandon, recordChallengeResult, recordChallengeStart,
  titleConditionText, titleForRecord, titleShortfall, titlesFor,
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

/** 記録をつけるための小さな道具 */
function player(d) {
  return (key, perfect, difficulty = 1) => {
    const a = newAttempt(key);
    recordChallengeStart(d, a);
    return recordChallengeResult(d, {
      attemptId: a.attemptId, challengeKey: key, perfect, difficulty, completedAt: new Date(),
    }, titles);
  };
}

test('称号の条件：パーフェクトの累計回数と★の累計（10段階）', () => {
  assert.equal(titles.length, 10);
  assert.deepEqual(titles.map((t) => [t.perfects, t.stars]), [
    [1, 0], [2, 0], [3, 0], [4, 0], [5, 8], [6, 10], [7, 12], [8, 16], [9, 20], [10, 24],
  ]);
  const at = (perfectCount, starCount) => titleForRecord(titles, { perfectCount, starCount })?.id ?? null;
  assert.equal(at(0, 0), null);
  assert.equal(at(4, 4), 'perfect-title-04');
  assert.equal(at(7, 7), 'perfect-title-04', '★が足りなければ上がらない');
  assert.equal(at(5, 8), 'perfect-title-05');
  assert.equal(at(10, 23), 'perfect-title-09');
  assert.equal(at(10, 24), 'perfect-title-10');
  assert.equal(at(8, 24), 'perfect-title-08', '回数が足りなければ上がらない');
  assert.deepEqual(titleShortfall(nextTitle(titles, { perfectCount: 6, starCount: 9 }), { perfectCount: 6, starCount: 9 }), { perfects: 0, stars: 1 });
  assert.equal(titleConditionText(titles[4]), 'パーフェクト累計5回・★8個以上');
  assert.equal(nextTitle(titles, { perfectCount: 30, starCount: 90 }), null);
});

test('★1だけなら、最高の称号まで24回のパーフェクトが必要。★3なら10回', () => {
  const d = createDefaultSaveData();
  const play = player(d);
  const key = challengeKey('junior2', 'all-mixed');
  let n = 0;
  while (!d.challengeRecords[key] || titleForRecord(titles, d.challengeRecords[key])?.id !== 'perfect-title-10') {
    play(key, true, 1);
    n += 1;
  }
  assert.equal(n, 24);
  const d3 = createDefaultSaveData();
  const play3 = player(d3);
  let m = 0;
  let last;
  do { last = play3(key, true, 3); m += 1; } while (titleForRecord(titles, last.record)?.id !== 'perfect-title-10');
  assert.equal(m, 10);
  assert.equal(last.record.starCount, 30);
});

test('記録：パーフェクトで累計・★（難易度の数）・連続が増える。失敗で連続だけ0。称号は失わない', () => {
  const d = createDefaultSaveData();
  const play = player(d);
  const key = challengeKey('junior2', 'all-mixed');
  const first = play(key, true, 2);
  assert.deepEqual([first.record.perfectCount, first.record.starCount, first.record.currentStreak, first.starsEarned], [1, 2, 1, 2]);
  assert.deepEqual(first.newTitles.map((t) => t.id), ['perfect-title-01']);
  assert.equal(first.newRecord, true);
  play(key, true, 3);
  play(key, true, 1);
  const fail = play(key, false, 3);
  assert.deepEqual([fail.record.perfectCount, fail.record.starCount, fail.record.currentStreak, fail.record.bestStreak, fail.starsEarned], [3, 6, 0, 3, 0]);
  assert.equal(fail.newTitles.length, 0);
  assert.equal(titleForRecord(titles, fail.record).id, 'perfect-title-03', '失敗しても称号は失わない');
  const fourth = play(key, true, 2);
  assert.deepEqual(fourth.newTitles.map((t) => t.id), ['perfect-title-04'], '連続でなくても累計で上がる');
  assert.equal(fourth.newRecord, false, '連続の最高記録は3回のまま');
  // 5回目：★8以上で「パターンマスター」
  const fifth = play(key, true, 1);
  assert.deepEqual([fifth.record.perfectCount, fifth.record.starCount], [5, 9]);
  assert.deepEqual(fifth.newTitles.map((t) => t.id), ['perfect-title-05']);
  assert.ok(fifth.record.unlockedTitles.includes('perfect-title-05'));
  const r = d.challengeRecords[key];
  assert.deepEqual([r.attempts, r.completedAttempts, r.perfectCount], [6, 6, 5]);
});

test('記録は学習コース・チャレンジコースごとに1つ（難易度はまとめる）。ほかのコースを遊んでもリセットしない', () => {
  const d = createDefaultSaveData();
  const play = player(d);
  play('junior2:counting-mixed', true, 1);
  play('junior2:counting-mixed', true, 3);
  play('elementary6:counting-mixed', false, 1);
  play('junior2:probability-mixed', true, 2);
  assert.deepEqual(Object.keys(d.challengeRecords).sort(), ['elementary6:counting-mixed', 'junior2:counting-mixed', 'junior2:probability-mixed']);
  const r = d.challengeRecords['junior2:counting-mixed'];
  assert.deepEqual([r.perfectCount, r.starCount, r.currentStreak], [2, 4, 2]);
  assert.equal(d.challengeRecords['elementary6:counting-mixed'].bestStreak, 0);
  const best = bestForGrade(d, 'junior2', titles);
  assert.deepEqual([best.perfectCount, best.starCount, best.title.id], [3, 6, 'perfect-title-02']);
  // いまは遊べないコースの古い記録は、タイトル画面のまとめに数えない
  play('junior2:counting-tree', true, 3);
  assert.equal(bestForGrade(d, 'junior2', titles).perfectCount, 4);
  assert.equal(bestForGrade(d, 'junior2', titles, ['counting-mixed', 'probability-mixed']).perfectCount, 3);
});

test('途中終了：連続記録は0に戻さない。同じ中断を二度数えない。結果も二度集計しない', () => {
  const d = createDefaultSaveData();
  const play = player(d);
  const key = 'junior2:counting-mixed';
  play(key, true, 1);
  play(key, true, 1);
  const a = newAttempt(key);
  recordChallengeStart(d, a);
  assert.equal(d.activeChallenge.attemptId, a.attemptId, '始めた時点で進行中として残す');
  assert.equal(recordChallengeAbandon(d, a.attemptId, key), true);
  assert.equal(recordChallengeAbandon(d, a.attemptId, key), false, '同じ中断は一度だけ');
  assert.equal(d.activeChallenge, null);
  const r = d.challengeRecords[key];
  assert.deepEqual([r.currentStreak, r.bestStreak, r.abandonedAttempts, r.attempts], [2, 2, 1, 3], '中断しても連続記録はそのまま');
  const next = play(key, true, 1);
  assert.equal(next.record.currentStreak, 3, '中断のあとも連続記録が続く');
  // 完了した結果の再表示で二重に数えない
  const b = newAttempt(key);
  recordChallengeStart(d, b);
  const args = {
    attemptId: b.attemptId, challengeKey: key, perfect: true, difficulty: 2, completedAt: new Date(),
  };
  assert.ok(recordChallengeResult(d, args, titles));
  assert.equal(recordChallengeResult(d, args, titles), false);
  assert.deepEqual([d.challengeRecords[key].perfectCount, d.challengeRecords[key].starCount], [4, 5]);
});

test('古い記録（難易度ごと）の移行：コースごとにまとめ、★はパーフェクト回数 × 難易度', () => {
  const old = createDefaultSaveData();
  const rec = (attempts, perfectCount, currentStreak, bestStreak, extra = {}) => ({
    attempts, completedAttempts: attempts, abandonedAttempts: 0, perfectCount, currentStreak, bestStreak,
    lastPlayedAt: null, lastPerfectAt: null, unlockedTitles: ['perfect-title-01'], ...extra,
  });
  old.challengeRecords = {
    'junior2:all-mixed:1': rec(4, 3, 1, 2, { lastPlayedAt: '2026-11-01T00:00:00.000Z' }),
    'junior2:all-mixed:3': rec(3, 2, 2, 2, { lastPlayedAt: '2026-11-20T00:00:00.000Z' }),
    'elementary6:counting-tree:2': rec(1, 1, 1, 1),
  };
  old.activeChallenge = { attemptId: 'x', challengeKey: 'junior2:all-mixed:3', startedAt: '2026-11-20T00:00:00.000Z' };
  const d = migrateSaveData(old);
  assert.deepEqual(Object.keys(d.challengeRecords).sort(), ['elementary6:counting-tree', 'junior2:all-mixed']);
  const r = d.challengeRecords['junior2:all-mixed'];
  assert.deepEqual([r.attempts, r.perfectCount, r.starCount, r.currentStreak, r.bestStreak], [7, 5, 9, 2, 2]);
  assert.equal(r.lastPlayedAt, '2026-11-20T00:00:00.000Z');
  assert.equal(titleForRecord(titles, r).id, 'perfect-title-05', '新しい条件で称号を求める');
  assert.equal(d.challengeRecords['elementary6:counting-tree'].starCount, 2);
  assert.equal(d.activeChallenge.challengeKey, 'junior2:all-mixed');
  assert.deepEqual(validateSaveData(d, { titleIds: titles.map((t) => t.id) }), []);
  assert.deepEqual(migrateSaveData(d).challengeRecords, d.challengeRecords, '2回移行しても変わらない');
});

test('コース：小6は場合の数 総合チャレンジだけ、中2は場合の数・確率の総合チャレンジの2コース', () => {
  assert.deepEqual(coursesForGrade(courses, 'elementary6').map((c) => c.id), ['counting-mixed']);
  assert.deepEqual(coursesForGrade(courses, 'junior2').map((c) => c.id), ['counting-mixed', 'probability-mixed']);
  assert.ok(courses.courses.every((c) => c.mode === 'mix'));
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
  const course = coursesForGrade(courses, 'junior2').find((c) => c.id === 'probability-mixed');
  const settings = challengeSettings(course, 'junior2', 2);
  const first = buildChallengeQuestions(bank, settings, createRng(5));
  const prev = first.map((q) => q.signature ?? bank.signatures.get(q.id));
  const second = buildChallengeQuestions(bank, settings, createRng(5), prev);
  const again = second.map((q) => q.signature ?? bank.signatures.get(q.id));
  assert.equal(again.filter((s) => prev.includes(s)).length, 0);
});
