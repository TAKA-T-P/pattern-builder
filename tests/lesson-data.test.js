/**
 * 第4段階：レッスンのデータの検証（指示書 18-1）と、数学的な期待値の照合（指示書 18-2）。
 * 期待値は、判定エンジンを使わない素朴な列挙（この中に書いた独立した計算）でも確かめる。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBank, loadEveryQuestion, loadJson, loadLessonCatalog } from './helpers.js';
import { PAGE_TYPES, VISUAL_TYPES, lessonsForGrade, nextLessonFor, validateLessons } from '../js/lessons/lesson-data.js';
import { GOAL_TYPES } from '../js/lessons/lesson-goals.js';
import { buildRecommendedSettings } from '../js/lessons/lesson-recommend.js';
import { reduceFraction } from '../js/utils/fraction.js';

const catalog = await loadLessonCatalog();
const byId = (id) => catalog.questionsById.get(id);

test('12レッスン・4チャプターがあり、データの検証でエラーがない', () => {
  assert.deepEqual(catalog.errors, []);
  assert.equal(catalog.lessons.length, 12);
  assert.equal(catalog.chapters.length, 4);
  const ids = catalog.lessons.map((l) => l.id);
  assert.deepEqual(ids, Array.from({ length: 12 }, (_, i) => `lesson-${String(i + 1).padStart(2, '0')}`));
  assert.equal(new Set(ids).size, 12, 'レッスンIDが重複していない');
});

test('学習コース：小学6年生以上は LESSON 01〜06、中学2年生以上は 01〜12', () => {
  assert.deepEqual(lessonsForGrade(catalog, 'elementary6').map((l) => l.lessonNumber), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(lessonsForGrade(catalog, 'junior2').map((l) => l.lessonNumber), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  for (const l of catalog.lessons) {
    assert.ok(l.grades.includes('junior2'), `${l.id} は中2以上でも表示`);
    assert.equal(l.grades.includes('elementary6'), l.lessonNumber <= 6, `${l.id} の小6以上での表示`);
    assert.ok(l.estimatedMinutes >= 3 && l.estimatedMinutes <= 6, `${l.id} の学習時間の目安は3〜6分`);
  }
  assert.equal(nextLessonFor(catalog, 'lesson-06', 'elementary6'), null, '小6以上の最後');
  assert.equal(nextLessonFor(catalog, 'lesson-06', 'junior2').id, 'lesson-07');
  assert.equal(nextLessonFor(catalog, 'lesson-12', 'junior2'), null, '中2以上の最後');
});

test('指示書のページ構成（ページ数・種類の順）', () => {
  const expected = {
    'lesson-01': ['intro', 'explain', 'demonstration', 'guided-action', 'interactive-task', 'practice', 'summary'],
    'lesson-02': ['intro', 'explain', 'guided-action', 'guided-action', 'interactive-task', 'interactive-task', 'practice', 'summary'],
    'lesson-03': ['intro', 'explain', 'guided-action', 'interactive-task', 'demonstration', 'practice', 'summary'],
    'lesson-04': ['intro', 'demonstration', 'guided-action', 'demonstration', 'guided-action', 'interactive-task', 'practice', 'summary'],
    'lesson-05': ['intro', 'explain', 'demonstration', 'explain', 'guided-action', 'interactive-task', 'choice', 'practice', 'summary'],
    'lesson-06': ['intro', 'explain', 'choice', 'interactive-task', 'demonstration', 'guided-action', 'practice', 'summary'],
    'lesson-07': ['intro', 'explain', 'demonstration', 'guided-action', 'demonstration', 'guided-action', 'practice', 'summary'],
    // Ver. 0.5.1：6/36 を入れて「約分する」で 1/6 にする1ページにまとめた（約分の説明・「約分が足りない」の答え合わせは削除）
    'lesson-08': ['intro', 'explain', 'interactive-task', 'guided-action', 'practice', 'summary'],
    'lesson-09': ['intro', 'choice', 'demonstration', 'guided-action', 'interactive-task', 'demonstration', 'practice', 'summary'],
    'lesson-10': ['intro', 'demonstration', 'guided-action', 'demonstration', 'guided-action', 'explain', 'choice', 'practice', 'summary'],
    'lesson-11': ['intro', 'explain', 'guided-action', 'guided-action', 'interactive-task', 'choice', 'practice', 'summary'],
    'lesson-12': ['intro', 'choice', 'interactive-task', 'choice', 'interactive-task', 'interactive-task', 'demonstration', 'guided-action', 'practice', 'summary'],
  };
  for (const l of catalog.lessons) assert.deepEqual(l.pages.map((p) => p.type), expected[l.id], l.id);
});

test('ページの種類・図解・目標の種類は対応済みのもの。ページIDは重複しない', () => {
  for (const l of catalog.lessons) {
    assert.equal(new Set(l.pages.map((p) => p.id)).size, l.pages.length, `${l.id} のページID`);
    for (const p of l.pages) {
      assert.ok(PAGE_TYPES.includes(p.type), `${l.id}/${p.id}`);
      if (p.visual) assert.ok(VISUAL_TYPES.includes(p.visual.type), `${l.id}/${p.id} visual`);
      for (const g of p.task?.goals ?? []) assert.ok(GOAL_TYPES.includes(g.type), `${l.id}/${p.id} ${g.type}`);
    }
  }
});

test('選択問題の正解は選択肢にあり、指示書の答えと一致する', () => {
  const answerOf = (lessonId, pageId) => catalog.lessons.find((l) => l.id === lessonId).pages.find((p) => p.id === pageId).questions;
  const l5 = answerOf('lesson-05', 'quiz');
  assert.equal(l5.length, 3, 'LESSON 05 は3問');
  assert.deepEqual(l5.map((q) => [q.prompt, q.answer]), [
    ['3人から委員長と副委員長を選ぶ', 'yes'],
    ['5種類の果物から2種類を選ぶ', 'no'],
    ['5人の中からリレーの第1走者と第2走者を選ぶ', 'yes'],
  ]);
  const l12 = answerOf('lesson-12', 'opposite')[0];
  assert.equal(l12.options.find((o) => o.id === l12.answer).label, '3回とも裏が出る');
  assert.equal(l12.options.length, 4);
  const l9 = answerOf('lesson-09', 'predict')[0];
  assert.equal(l9.mode, 'predict', '予想は誤答として扱わない');
  assert.deepEqual(l9.options.map((o) => o.label), ['1/2', '1/3', '2/3']);
});

test('データの検証：存在しない問題・不正な操作対象・誤った正解はエラーになる', () => {
  const data = structuredClone(loadJson('data/lessons.json'));
  const l2 = data.lessons.find((l) => l.id === 'lesson-02');
  l2.pages.find((p) => p.id === 'first-level').task.goals[0].paths = [['Z']];
  data.lessons.find((l) => l.id === 'lesson-05').pages.find((p) => p.id === 'quiz').questions[0].answer = 'maybe';
  data.lessons.find((l) => l.id === 'lesson-03').pages.find((p) => p.id === 'find-cell').task.goals[0].cells = [['parka', 'socks']];
  data.lessons.find((l) => l.id === 'lesson-01').pages.find((p) => p.id === 'practice').questions = ['no-such-question'];
  data.lessons[1].chapterId = 'chapter-99';
  const errors = validateLessons(data, catalog.questionsById);
  assert.ok(errors.some((e) => e.includes('["Z"]')), 'ありえない経路');
  assert.ok(errors.some((e) => e.includes('正解 "maybe"')), '選択肢にない正解');
  assert.ok(errors.some((e) => e.includes('socks')), '表にないマス');
  assert.ok(errors.some((e) => e.includes('no-such-question')), '存在しない確認問題');
  assert.ok(errors.some((e) => e.includes('chapter-99')), '存在しないチャプター');
});

test('レッスン専用の問題は通常のトレーニングの問題と分かれている（固定問題78問はそのまま）', async () => {
  const training = loadEveryQuestion();
  assert.equal(training.length, 78, '既存の固定問題78問');
  const trainingIds = new Set(training.map((q) => q.id));
  for (const id of catalog.questionsById.keys()) {
    assert.ok(id.startsWith('lesson-'), id);
    assert.ok(!trainingIds.has(id), `${id} はトレーニングの問題にない`);
  }
  assert.equal(catalog.questionsById.size, 33, 'レッスン専用の問題は33問');
  const bank = await loadBank();
  // 通常の出題：レッスン専用の問題は候補に入らない
  for (const grade of ['elementary6', 'junior2']) {
    for (const learningContent of grade === 'junior2' ? ['counting', 'probability'] : ['counting']) {
      const list = bank.buildSessionQuestions({
        grade, mode: 'mix', categories: 'all', difficulty: 1, questionCount: 10, learningContent, includeComparison: false,
      });
      assert.ok(list.every((q) => !String(q.id).startsWith('lesson-')), `${grade} ${learningContent}`);
    }
  }
});

// ---------------------------------------------------------------- 数学的な検証（独立した列挙）
function perms(list, k, reuse) {
  if (k === 0) return [[]];
  const out = [];
  for (const x of list) {
    for (const rest of perms(reuse ? list : list.filter((y) => y !== x), k - 1, reuse)) out.push([x, ...rest]);
  }
  return out;
}
const combos = (list) => list.flatMap((a, i) => list.slice(i + 1).map((b) => [a, b]));
const D = [1, 2, 3, 4, 5, 6];
const frac = (n, d) => reduceFraction(n, d);

test('指示書 18-2：レッスンの題材の期待値（独立した列挙と、レッスン専用の問題の値の両方）', () => {
  const checks = [
    // [問題ID, 独立に数えた全場合, 該当（なければ全場合）, 確率（なければ null）, 指示書の期待値]
    ['lesson-01-menu', 2 * 3, null, null, 6],
    ['lesson-02-cards', perms(['A', 'B', 'C'], 2, false).length, null, null, 6],
    ['lesson-02-practice', perms([1, 2, 3, 4], 2, false).length, null, null, 12],
    ['lesson-03-clothes', 3 * 2, null, null, 6],
    ['lesson-04-cards', perms(['A', 'B', 'C'], 2, false).length, null, null, 6],
    ['lesson-05-roles', perms(['A', 'B', 'C', 'D'], 2, false).length, null, null, 12],
    ['lesson-05-pairs', combos(['A', 'B', 'C', 'D']).length, null, null, 6],
    ['lesson-05-practice', combos(['A', 'B', 'C', 'D', 'E']).length, null, null, 10],
  ];
  for (const [id, independent, , , expected] of checks) {
    const q = byId(id);
    assert.equal(independent, expected, `${id} 独立した列挙`);
    assert.equal(q.totalCount, expected, `${id} 問題データ`);
  }
  // LESSON 06：1・2・3で偶数 → 2通り、0・1・2・3で偶数 → 5通り
  const even123 = perms([1, 2, 3], 2, false).map(([a, b]) => a * 10 + b).filter((n) => n % 2 === 0);
  assert.deepEqual(even123.sort(), [12, 32]);
  assert.equal(byId('lesson-06-even').targetCount, 2);
  const even0123 = perms([0, 1, 2, 3], 2, false).filter(([a]) => a !== 0).map(([a, b]) => a * 10 + b).filter((n) => n % 2 === 0);
  assert.deepEqual(even0123.sort((a, b) => a - b), [10, 12, 20, 30, 32]);
  assert.equal(byId('lesson-06-practice').targetCount, 5);
  assert.equal(byId('lesson-06-practice').totalCount, 9);
  assert.equal(byId('lesson-06-zero').totalCount, 9);
});

test('指示書 18-2：確率の期待値（独立した計算と、レッスン専用の問題の correctProbability）', () => {
  const balls = (red, white) => [...Array(red).fill('r').map((x, i) => `${x}${i}`), ...Array(white).fill('w').map((x, i) => `${x}${i}`)];
  const isRed = (b) => b.startsWith('r');
  const cases = [
    ['lesson-07-three', D.length, D.filter((d) => d === 3).length, [1, 6]],
    ['lesson-07-practice', D.length, D.filter((d) => d % 2 === 0).length, [1, 2]],
    ['lesson-08-sum7', 36, D.flatMap((a) => D.map((b) => a + b)).filter((s) => s === 7).length, [1, 6]],
    ['lesson-08-practice', 36, D.flatMap((a) => D.map((b) => a === b)).filter(Boolean).length, [1, 6]],
    ['lesson-09-ball', balls(2, 1).length, balls(2, 1).filter(isRed).length, [2, 3]],
    ['lesson-09-practice', balls(3, 2).length, balls(3, 2).filter(isRed).length, [3, 5]],
    ['lesson-10-without', perms(balls(2, 2), 2, false).length, perms(balls(2, 2), 2, false).filter((p) => p.every(isRed)).length, [1, 6]],
    ['lesson-10-with', perms(balls(2, 2), 2, true).length, perms(balls(2, 2), 2, true).filter((p) => p.every(isRed)).length, [1, 4]],
    ['lesson-10-practice', perms(balls(2, 1), 2, true).length, perms(balls(2, 1), 2, true).filter((p) => p.every(isRed)).length, [4, 9]],
    ['lesson-11-zero', 6, D.filter((d) => d === 7).length, [0, 1]],
    ['lesson-11-one', 6, D.filter((d) => d <= 6).length, [1, 1]],
    ['lesson-11-practice-zero', 36, D.flatMap((a) => D.map((b) => a + b)).filter((s) => s === 13).length, [0, 1]],
    ['lesson-11-practice-one', 36, D.flatMap((a) => D.map((b) => a + b)).filter((s) => s <= 12).length, [1, 1]],
    ['lesson-12-direct', 8, perms(['H', 'T'], 3, true).filter((p) => p.includes('H')).length, [7, 8]],
    ['lesson-12-coin', 8, perms(['H', 'T'], 3, true).filter((p) => p.includes('H')).length, [7, 8]],
    // Ver. 0.5.1：少なくとも一方の目が偶数（反対の場合：2個とも奇数 9通り → 1/4、求める確率 3/4）
    ['lesson-12-practice', 36, D.flatMap((a) => D.map((b) => [a, b])).filter(([a, b]) => a % 2 === 0 || b % 2 === 0).length, [3, 4]],
  ];
  for (const [id, total, target, [n, d]] of cases) {
    const q = byId(id);
    assert.equal(q.totalCount, total, `${id} すべての場合`);
    assert.equal(q.targetCount, target, `${id} 条件に合う場合`);
    assert.deepEqual(frac(target, total), { numerator: n, denominator: d }, `${id} 独立した確率`);
    assert.deepEqual(q.correctProbability, { numerator: n, denominator: d }, `${id} 問題データの確率`);
  }
  // 反対の場合：1 − 1/8 ＝ 7/8、1 − 9/36（＝1/4） ＝ 3/4
  assert.equal(byId('lesson-12-coin').complementCount, 1);
  assert.equal(byId('lesson-12-practice').complementCount, D.flatMap((a) => D.map((b) => a % 2 === 1 && b % 2 === 1)).filter(Boolean).length);
  assert.equal(byId('lesson-12-practice').complementCount, 9);
});

test('おすすめのトレーニング設定は、既存の出題管理で出題できる（指示書 11-2）', async () => {
  const bank = await loadBank();
  const expected = {
    'lesson-01': ['tree', 1, ['menu'], 'counting'],
    'lesson-02': ['tree', 2, ['permutation'], 'counting'],
    'lesson-03': ['table', 1, ['menu'], 'counting'],
    'lesson-04': ['mix', 2, ['permutation', 'people'], 'counting'],
    'lesson-05': ['table', 1, ['people', 'combination'], 'counting'],
    'lesson-06': ['mix', 2, ['number'], 'counting'],
    'lesson-07': ['tree', 1, ['dice', 'coin'], 'probability'],
    'lesson-08': ['table', 1, ['dice'], 'probability'],
    'lesson-09': ['tree', 1, ['ball', 'roulette'], 'probability'],
    'lesson-10': ['tree', 2, ['ball'], 'probability'],
    'lesson-11': ['mix', 1, ['coin', 'dice'], 'probability'],
    'lesson-12': ['mix', 2, ['complement'], 'probability'],
  };
  for (const lesson of catalog.lessons) {
    const rec = lesson.recommendedTraining;
    const [mode, difficulty, categories, content] = expected[lesson.id];
    assert.deepEqual([rec.mode, rec.difficulty, rec.categories, rec.learningContent, rec.questionCount], [mode, difficulty, categories, content, 3], lesson.id);
    for (const grade of lesson.grades) {
      const r = buildRecommendedSettings(bank, lesson, grade);
      assert.ok(r, `${lesson.id} ${grade} 出題できる`);
      assert.deepEqual(r.settings.categories, categories, `${lesson.id} ${grade} カテゴリ`);
      assert.equal(r.settings.mode, mode, `${lesson.id} ${grade} 出題形式`);
      assert.equal(r.settings.questionCount, 3);
      assert.equal(r.settings.grade, grade);
      assert.deepEqual(r.notes, [], `${lesson.id} ${grade} 調整なし`);
      const list = bank.buildSessionQuestions(r.settings);
      assert.equal(list.length, 3, `${lesson.id} ${grade} 3問を用意できる`);
    }
  }
  assert.equal(catalog.lessons.find((l) => l.id === 'lesson-05').recommendedTraining.includeComparison, true, 'LESSON 05 は比較問題 ON');
});

test('おすすめ設定で出題できないときは、出題形式・カテゴリ・問題数を調整して理由を返す', async () => {
  const bank = await loadBank();
  const lesson = structuredClone(catalog.lessons.find((l) => l.id === 'lesson-08'));
  // サイコロは樹形図★★★では1個だけ。表のつもりで「試合の組み合わせ」を足すと確率では出題できない
  lesson.recommendedTraining = { ...lesson.recommendedTraining, mode: 'tree', categories: ['dice', 'match'] };
  const r = buildRecommendedSettings(bank, lesson, 'junior2');
  assert.ok(r);
  assert.deepEqual(r.settings.categories, ['dice']);
  assert.ok(r.notes.some((n) => n.includes('試合の組み合わせ')), r.notes.join());
  const none = structuredClone(lesson);
  none.recommendedTraining.categories = ['match'];
  assert.equal(buildRecommendedSettings(bank, none, 'junior2'), null, '出題できない設定は渡さない');
});
