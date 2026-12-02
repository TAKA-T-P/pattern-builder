/**
 * 第5段階：学習記録の集計（指示書 31-4）・誤りの分類・苦手分析とおすすめ復習。
 * 期待値は、この中で独立に数えた値と比べる。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultSaveData } from '../js/storage/save-schema.js';
import {
  categoryRows, difficultyRows, errorRows, isPerfectResult, localDateKey, masteryOf, overview, recentDays, recentGrowth,
  recordLesson, recordSession, stepRows, sumCells,
} from '../js/records/statistics.js';
import { ERROR_GROUPS, classifyError } from '../js/records/error-groups.js';
import { recommendReview, weakPoints } from '../js/records/review-recommend.js';
import { SAVE_LIMITS, STEP_TYPES } from '../js/config.js';
import {
  loadBank, loadCategories, loadLessonCatalog,
} from './helpers.js';
import { TREE_ERROR_TYPES, TABLE_ERROR_TYPES } from '../js/core/answer-validator.js';
import { PROBABILITY_ERROR_TYPES } from '../js/utils/probability.js';

const groups = loadCategories().groups;
const AT = new Date('2026-12-03T10:00:00');

/** 1問の結果（buildQuestionResult と同じ形） */
function result({
  first = true, final = true, hints = 0, solution = false, steps,
} = {}) {
  return {
    questionId: 'q', isFirstTryCorrect: first, isFinalCorrect: final, usedSolution: solution, hintCount: hints,
    stepResults: steps ?? [{
      type: STEP_TYPES.COUNT_OUTCOMES, target: 'all', firstTryCorrect: first, finalCorrect: final, incorrectCount: first ? 0 : 1, hintCount: hints,
      usedSolution: solution, errors: first ? [] : ['wrong-count'], errorCounts: first ? {} : { 'wrong-count': 1 }, softErrors: [],
    }],
  };
}

function q(group, r, o = {}) {
  return {
    categoryGroup: group, difficulty: o.difficulty ?? 1, type: o.type ?? 'tree', learningContent: o.content ?? 'counting', result: r,
  };
}

function session(id, questions, o = {}) {
  return {
    sessionId: id, playMode: o.mode ?? 'training', grade: o.grade ?? 'junior2', settings: { mode: 'mix', difficulty: 1, learningContent: 'counting' },
    completedAt: o.at ?? AT, elapsedMs: o.elapsed ?? 60000, questions, label: o.label ?? null, notes: o.notes ?? [],
  };
}

test('指示書の例：5問中3問初回正解・1問再挑戦で正解・1問解説確認 → 初回60%・最終80%', () => {
  const d = createDefaultSaveData(AT);
  recordSession(d, session('s1', [
    q('dice', result()), q('dice', result()), q('coin', result()),
    q('coin', result({ first: false, final: true })),
    q('ball', result({ first: false, final: false, solution: true })),
  ]));
  const ov = overview(d, 'junior2');
  assert.deepEqual([ov.sessions, ov.questions, ov.firstRate, ov.finalRate], [1, 5, 60, 80]);
  assert.equal(ov.studyDays, 1);
});

test('同じセッションは二度集計しない（結果画面の再表示など）', () => {
  const d = createDefaultSaveData(AT);
  const s = session('same', [q('dice', result())]);
  assert.equal(recordSession(d, s), true);
  assert.equal(recordSession(d, s), false);
  assert.equal(overview(d, 'all').questions, 1);
});

test('学習モードの区別：復習は理解度の分析に入れず、学習量には入れる。レッスンは通常の成績に入らない', () => {
  const d = createDefaultSaveData(AT);
  recordSession(d, session('t', [q('dice', result({ first: false }))]));
  recordSession(d, session('r', [q('dice', result())], { mode: 'review' }));
  recordLesson(d, {
    sessionId: 'l1', lessonId: 'lesson-07', grade: 'junior2', label: 'LESSON 07', cleared: true, practiceSolved: 1, practiceTotal: 1, completedAt: AT, elapsedMs: 300000,
  });
  const ov = overview(d, 'junior2');
  assert.equal(ov.questions, 2, '解答数：トレーニング＋復習（レッスンは含めない）');
  assert.equal(ov.firstRate, 0, '初回正解率：トレーニングだけ（復習の正解は入らない）');
  assert.equal(sumCells(d.stats, { modes: ['review'] }).q, 1, '復習は別に集計');
  assert.equal(d.lessonProgress['lesson-07'].status, 'cleared');
  assert.equal(d.recentSessions.length, 3);
});

test('カテゴリ・難易度・形式・学習内容の複合フィルター', () => {
  const d = createDefaultSaveData(AT);
  recordSession(d, session('a', [
    q('dice', result(), { difficulty: 1, type: 'table', content: 'probability' }),
    q('dice', result({ first: false }), { difficulty: 2, type: 'table', content: 'probability' }),
    q('dice', result(), { difficulty: 2, type: 'tree', content: 'counting' }),
    q('coin', result(), { difficulty: 2, type: 'table', content: 'probability' }),
  ]));
  const f = { grade: 'junior2', difficulty: 2, type: 'table', content: 'probability' };
  const dice = categoryRows(d, groups, f).find((r) => r.id === 'dice');
  assert.deepEqual([dice.q, dice.first], [1, 0]);
  assert.equal(sumCells(d.stats, { grade: 'junior2', group: 'dice' }).q, 3);
  assert.equal(sumCells(d.stats, { grade: 'elementary6' }).q, 0, '学年で分ける');
  const diffs = difficultyRows(d, { grade: 'junior2' });
  assert.deepEqual(diffs.map((r) => r.q), [1, 3, 0]);
  assert.equal(diffs[2].firstRate, null, '記録がないときは null（「―」と表示し、0% にしない）');
  assert.equal(categoryRows(d, groups, { grade: 'elementary6' }).some((r) => r.id === 'dice'), false, '小6のカテゴリにサイコロはない');
});

test('習熟度の目安：1〜4問は判断しない。5問以上で 90/75/50 の境目', () => {
  assert.equal(masteryOf(0, 0).id, 'none');
  assert.equal(masteryOf(4, 100).id, 'learning');
  assert.equal(masteryOf(5, 90).id, 'strong');
  assert.equal(masteryOf(5, 89).id, 'good');
  assert.equal(masteryOf(5, 75).id, 'good');
  assert.equal(masteryOf(5, 74).id, 'practice');
  assert.equal(masteryOf(5, 50).id, 'practice');
  assert.equal(masteryOf(5, 49).id, 'review');
});

test('ステップ別：「もとめる」が2回ある問題は別々に数え、小6では「もとめる」を出さない', () => {
  const d = createDefaultSaveData(AT);
  const steps = [
    { type: STEP_TYPES.SELECT_CELLS, target: 'complement', firstTryCorrect: true, finalCorrect: true, incorrectCount: 0, hintCount: 0, errorCounts: {}, softErrors: [] },
    { type: STEP_TYPES.CALCULATE_PROBABILITY, target: 'complement', firstTryCorrect: true, finalCorrect: true, incorrectCount: 0, hintCount: 0, errorCounts: {}, softErrors: [] },
    { type: STEP_TYPES.CALCULATE_COMPLEMENT, target: null, firstTryCorrect: false, finalCorrect: true, incorrectCount: 2, hintCount: 1, errorCounts: { 'complement-not-subtracted': 2 }, softErrors: [] },
  ];
  recordSession(d, session('c', [q('complement', result({ first: false, steps }), { content: 'probability' })]));
  const rows = stepRows(d, { grade: 'junior2' });
  const solve = rows.find((r) => r.id === 'solve');
  assert.deepEqual([solve.n, solve.first, solve.wrong, solve.hint], [2, 1, 1, 1]);
  assert.equal(rows.find((r) => r.id === 'search').n, 1);
  assert.equal(stepRows(d, { grade: 'elementary6' }).some((r) => r.id === 'solve'), false);
});

test('誤りの種類：発生回数と問題数を分け、同じ問題の同じ分類は1問と数える。約分不足は誤答に入れない', () => {
  const d = createDefaultSaveData(AT);
  const missing = (n) => ({
    type: STEP_TYPES.BUILD_TREE, target: null, firstTryCorrect: false, finalCorrect: true, incorrectCount: n, hintCount: 0,
    errorCounts: { 'missing-outcome': n }, softErrors: [],
  });
  // 1問の中で数え忘れが3回（同じ答え合わせの「missing-outcome」「missing-cell」も同じ分類）
  recordSession(d, session('e1', [q('permutation', result({ first: false, steps: [{ ...missing(3), errorCounts: { 'missing-outcome': 3 } }] }))]));
  let row = errorRows(d, { grade: 'junior2' }).find((e) => e.group === 'missing');
  assert.deepEqual([row.occurrences, row.questions], [3, 1]);
  const soft = {
    type: STEP_TYPES.CALCULATE_PROBABILITY, target: 'target', firstTryCorrect: true, finalCorrect: true, incorrectCount: 0, hintCount: 0, errorCounts: {},
    softErrors: [{ type: 'not-reduced' }, { type: 'not-reduced' }],
  };
  recordSession(d, session('e2', [q('dice', result({ steps: [soft] }), { content: 'probability' })]));
  row = errorRows(d, { grade: 'junior2' }).find((e) => e.group === 'not-reduced');
  assert.deepEqual([row.occurrences, row.questions], [2, 1]);
  assert.equal(overview(d, 'junior2').firstRate, 50, '約分不足は初回正解のまま（誤答に数えない）');
  // 1問だけの誤りでは「気をつけたいポイント」にしない（3問以上）
  assert.equal(weakPoints(d, 'junior2').length, 0);
  recordSession(d, session('e3', [q('people', result({ first: false, steps: [missing(1)] })), q('number', result({ first: false, steps: [missing(1)] }))]));
  assert.deepEqual(weakPoints(d, 'junior2').map((p) => p.group), ['missing']);
});

test('誤りの分類：既存のすべてのエラーIDを分類できる。ステップで意味を変える。未分類は other', () => {
  for (const id of [...TREE_ERROR_TYPES, ...TABLE_ERROR_TYPES, ...PROBABILITY_ERROR_TYPES, 'wrong-count', 'blank-count', 'complement-wrong-choice']) {
    const g = classifyError(id, STEP_TYPES.BUILD_TREE);
    if (id === 'invalid-fraction') assert.equal(g, null, '分母0などは数えない');
    else {
      assert.ok(ERROR_GROUPS[g], `${id} → ${g}`);
      assert.notEqual(g, 'other', `${id} は分類済み`);
    }
  }
  assert.equal(classifyError('missing-outcome', STEP_TYPES.BUILD_TREE), 'missing');
  assert.equal(classifyError('missing-outcome', STEP_TYPES.SELECT_OUTCOMES), 'condition');
  assert.equal(classifyError('extra-cell', STEP_TYPES.SELECT_CELLS), 'condition');
  assert.equal(classifyError('extra-cell', STEP_TYPES.MARK_VALID_CELLS), 'invalid-outcome');
  assert.equal(classifyError('who-knows', STEP_TYPES.BUILD_TREE), 'other');
});

test('履歴・最近の問題・日別の記録は上限まで。古いものを消しても累計は残る', () => {
  const d = createDefaultSaveData(AT);
  for (let i = 0; i < 130; i += 1) {
    const at = new Date(2024, 0, 1 + i * 4, 10);
    recordSession(d, session(`s${i}`, [q('dice', result()), q('coin', result({ first: false }))], { at }));
  }
  assert.equal(d.recentSessions.length, SAVE_LIMITS.recentSessions);
  assert.equal(d.recentQuestions.length, SAVE_LIMITS.recentQuestions);
  assert.ok(Object.keys(d.daily).length <= SAVE_LIMITS.dailyDays);
  assert.equal(d.studyDays.length, 130, '学習した日はすべて残る');
  const ov = overview(d, 'junior2');
  assert.deepEqual([ov.sessions, ov.questions, ov.firstRate], [130, 260, 50], '累計は消えない');
  assert.ok(JSON.stringify(d).length < 200000, '保存データが肥大化しない');
});

test('学習した日はローカルの日付で、同じ日は1日。直近7日・最近の成長', () => {
  const d = createDefaultSaveData(AT);
  recordSession(d, session('a', [q('dice', result())], { at: new Date(2026, 11, 3, 9) }));
  recordSession(d, session('b', [q('dice', result())], { at: new Date(2026, 11, 3, 21) }));
  recordSession(d, session('c', [q('dice', result({ first: false }))], { at: new Date(2026, 11, 1, 9) }));
  assert.equal(localDateKey(new Date(2026, 11, 3, 23, 59)), '2026-12-03');
  assert.deepEqual(d.studyDays.sort(), ['2026-12-01', '2026-12-03']);
  const w = recentDays(d, 7, new Date(2026, 11, 3, 12));
  assert.deepEqual([w.studyDays, w.questions, w.sessions, w.firstRate], [2, 3, 3, 67]);
  assert.equal(recentGrowth(d, 'junior2'), null, '比べる問題が足りないときは出さない');
  const g = createDefaultSaveData(AT);
  recordSession(g, session('old', Array.from({ length: 10 }, (_, i) => q('dice', result({ first: i < 7 })))));
  recordSession(g, session('new', Array.from({ length: 10 }, (_, i) => q('dice', result({ first: i < 9 })))));
  assert.deepEqual(recentGrowth(g, 'junior2'), {
    n: 10, recentRate: 90, previousRate: 70, diff: 20,
  });
});

test('レッスン：クリアは再受講で正解を見ても保つ。受講回数とクリア回数は別。共通レッスンは1つとして数える', () => {
  const d = createDefaultSaveData(AT);
  const done = (id, cleared, sid) => recordLesson(d, {
    sessionId: sid, lessonId: id, grade: 'elementary6', cleared, completedAt: AT, elapsedMs: 1000,
  });
  done('lesson-05', true, 'a');
  done('lesson-05', false, 'b');
  assert.equal(done('lesson-05', false, 'b'), false, '同じ受講は二度記録しない');
  const p = d.lessonProgress['lesson-05'];
  assert.deepEqual([p.status, p.completedCount, p.clearedCount, p.lastResult], ['cleared', 2, 1, 'completed']);
  assert.ok(p.firstCompletedAt && p.firstClearedAt && p.lastCompletedAt);
  const ids = Object.keys(d.lessonProgress);
  assert.deepEqual(ids, ['lesson-05'], '学習コースが違っても同じレッスンIDで共有');
});

test('パーフェクト対象の正解：初回正解・ヒントなし・正解を見ていない', () => {
  assert.equal(isPerfectResult(result()), true);
  assert.equal(isPerfectResult(result({ hints: 1 })), false, 'ヒントを使った初回正解は、通常の初回正解だがパーフェクトではない');
  assert.equal(isPerfectResult(result({ first: false })), false);
  assert.equal(isPerfectResult(result({ solution: true })), false);
  const d = createDefaultSaveData(AT);
  recordSession(d, session('h', [q('dice', result({ hints: 1 }))]));
  assert.equal(overview(d, 'junior2').firstRate, 100, '通常の初回正解率は既存の判定のまま');
});

test('おすすめ復習：記録が少ないときは苦手を作らない。苦手なカテゴリ・難易度・形式で3問の設定を作る', async () => {
  const bank = await loadBank();
  const catalog = await loadLessonCatalog();
  const lessons = catalog.lessons.filter((l) => l.grades.includes('junior2'));
  const d = createDefaultSaveData(AT);
  recordSession(d, session('one', [q('dice', result({ first: false }))]));
  assert.equal(recommendReview({ data: d, groupDefs: groups, grade: 'junior2', bank, lessonsForGrade: lessons }).enough, false);
  const fails = Array.from({ length: 6 }, () => q('ball', result({ first: false }), { difficulty: 2, type: 'tree', content: 'probability' }));
  const goods = Array.from({ length: 6 }, () => q('coin', result(), { difficulty: 1, type: 'table', content: 'probability' }));
  recordSession(d, session('many', [...fails, ...goods]));
  const rec = recommendReview({ data: d, groupDefs: groups, grade: 'junior2', bank, lessonsForGrade: lessons });
  assert.equal(rec.enough, true);
  assert.equal(rec.categories[0].id, 'ball');
  assert.ok(rec.lessons.includes('lesson-09') && rec.lessons.includes('lesson-10'), rec.lessons.join());
  assert.deepEqual(rec.training.settings.categories, ['ball']);
  assert.equal(rec.training.settings.difficulty, 2);
  assert.equal(rec.training.settings.learningContent, 'probability');
  assert.equal(rec.training.settings.questionCount, 3);
  assert.ok(bank.buildSessionQuestions(rec.training.settings).length === 3, '出題できる');
  // 小6のコースでは、中2のレッスン（07〜12）をすすめない
  const e = createDefaultSaveData(AT);
  recordSession(e, session('m6', Array.from({ length: 10 }, () => q('number', result({ first: false }))), { grade: 'elementary6' }));
  const rec6 = recommendReview({
    data: e, groupDefs: groups, grade: 'elementary6', bank, lessonsForGrade: catalog.lessons.filter((l) => l.grades.includes('elementary6')),
  });
  assert.ok(rec6.lessons.every((id) => Number(id.slice(-2)) <= 6), rec6.lessons.join());
  assert.equal(rec6.training.settings.learningContent, 'counting');
});
