/**
 * 開発者確認画面（隠し操作・問題の一覧・自動生成の再現・試し解きの準備・データ検証・学習記録との分離）
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTapCounter } from '../js/developer/developer-trigger.js';
import {
  answerInfo, buildQuestionCatalog, defaultFilters, filterEntries, outcomeDetails, paginate, sortEntries, stepSummaries,
} from '../js/developer/developer-question-catalog.js';
import {
  diagnoseGeneration, generateBatch, generateComparisonBatch, generateOne, normalizeForm, parseSeed, seedAt, templateCombos,
} from '../js/developer/developer-generator.js';
import {
  checkQuestion, reportToJson, reportToText, runTemplateValidation, templateJobs, validateFixedQuestions, validateLessonData,
} from '../js/developer/developer-validator.js';
import {
  createDeveloperSession, createPreviewLessonSession, createRunAtStep, fillCurrentStep, lessonStartPage,
} from '../js/developer/developer-preview.js';
import { TEMPLATES, getTemplate } from '../js/generators/template-registry.js';
import { shouldPersistSession, isDeveloperSession, createSession } from '../js/core/session-manager.js';
import { recordLesson, recordSession } from '../js/records/statistics.js';
import { createDefaultSaveData } from '../js/storage/save-schema.js';
import { DEVELOPER, STEP_STATUS } from '../js/config.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const categories = read('data/categories.json');
const pools = read('data/item-pools.json');
const FILES = ['data/tree-questions.json', 'data/table-questions.json', 'data/probability-questions.json'];
const fixedFiles = () => FILES.map((file) => ({ file, list: read(file) }));
const lessonData = read('data/lessons.json');
const lessonQuestions = read('data/lesson-questions.json');

// ---------------------------------------------------------------- 隠し操作
test('隠し操作：7回続けてタップすると開き、6回では開かない', () => {
  let t = 0;
  const c = createTapCounter({ now: () => t });
  for (let i = 0; i < 6; i += 1) {
    assert.equal(c.tap(), false);
    t += 500;
  }
  assert.equal(c.tap(), true);
  assert.equal(c.count, 0, '開いた後は数え直す');
});

test('隠し操作：前回から2秒を超えて空くと数え直す（2秒ちょうどは続き）', () => {
  let t = 0;
  const c = createTapCounter({ now: () => t });
  for (let i = 0; i < 6; i += 1) { c.tap(); t += 2000; }
  assert.equal(c.tap(), true, '2秒以内の間隔なら続けて数える');
  for (let i = 0; i < 6; i += 1) { c.tap(); t += 100; }
  t += 2001;
  assert.equal(c.tap(), false);
  assert.equal(c.count, 1);
});

test('隠し操作：リセットすると0から（別の場所のタップ・画面の移動）', () => {
  let t = 0;
  const c = createTapCounter({ now: () => t });
  for (let i = 0; i < 6; i += 1) { c.tap(); t += 100; }
  c.reset();
  assert.equal(c.count, 0);
  assert.equal(c.tap(), false);
  assert.equal(DEVELOPER.requiredTaps, 7);
  assert.equal(DEVELOPER.intervalMs, 2000);
});

// ---------------------------------------------------------------- 固定問題の一覧
test('固定問題：読み込み元の全問題が一覧に入る（件数は実際のデータから）', () => {
  const files = fixedFiles();
  const raw = files.reduce((n, f) => n + f.list.length, 0);
  const cat = buildQuestionCatalog(files, categories);
  assert.equal(cat.rawCount, raw);
  assert.equal(cat.validCount, raw);
  assert.equal(cat.excluded.length, 0);
});

test('固定問題：検証エラーの問題は除外し、理由と元データを残す', () => {
  const files = fixedFiles();
  const broken = { ...structuredClone(files[0].list[0]), id: 'broken-001', totalCount: 999 };
  const dup = structuredClone(files[0].list[1]);
  files.push({ file: 'test.json', list: [broken, dup] });
  const cat = buildQuestionCatalog(files, categories);
  assert.equal(cat.excluded.length, 2);
  assert.ok(cat.excluded.some((x) => x.question.id === 'broken-001' && x.reasons.length > 0));
  assert.ok(cat.excluded.some((x) => x.reasons.some((r) => r.includes('重複'))));
});

test('固定問題：学年・学習内容・形式・難易度・カテゴリ・キーワードを組み合わせて絞り込める', () => {
  const cat = buildQuestionCatalog(fixedFiles(), categories);
  const f = {
    ...defaultFilters(), grade: 'junior2', content: 'probability', type: 'table', difficulty: '1',
  };
  const list = filterEntries(cat.entries, f, categories);
  assert.ok(list.length > 0);
  for (const e of list) {
    assert.equal(e.question.learningContent, 'probability');
    assert.equal(e.question.type, 'table');
    assert.equal(e.question.difficulty, 1);
  }
  const byId = filterEntries(cat.entries, { ...defaultFilters(), keyword: 'janken3-tree-004' }, categories);
  assert.deepEqual(byId.map((e) => e.question.id), ['janken3-tree-004']);
  const byText = filterEntries(cat.entries, { ...defaultFilters(), keyword: 'あいこ' }, categories);
  assert.ok(byText.length >= 2 && byText.every((e) => e.question.question.includes('あいこ')));
  const byCategoryName = filterEntries(cat.entries, { ...defaultFilters(), keyword: 'じゃんけん' }, categories);
  assert.ok(byCategoryName.some((e) => e.group === 'janken'));
  // 小6以上でも、中2以上の問題を絞り込みで確認できる（学習コースで閲覧範囲を制限しない）
  assert.ok(filterEntries(cat.entries, defaultFilters(), categories).some((e) => !(e.question.grade ?? []).includes('elementary6')));
});

test('固定問題：並べ替え（ID・カテゴリ・難易度）とページ分け', () => {
  const cat = buildQuestionCatalog(fixedFiles(), categories);
  const byDiff = sortEntries(cat.entries, 'difficulty', categories);
  for (let i = 1; i < byDiff.length; i += 1) assert.ok(byDiff[i - 1].question.difficulty <= byDiff[i].question.difficulty);
  const order = categories.groups.map((g) => g.id);
  const byCat = sortEntries(cat.entries, 'category', categories);
  for (let i = 1; i < byCat.length; i += 1) assert.ok(order.indexOf(byCat[i - 1].group) <= order.indexOf(byCat[i].group));
  const p = paginate(byCat, 99, 20);
  assert.equal(p.page, p.pages - 1);
  assert.ok(p.items.length > 0 && p.items.length <= 20);
});

test('正解情報：確率の約分前・約分後・反対の場合（既存のデータと確率計算から求める）', () => {
  const all = fixedFiles().flatMap((f) => f.list);
  const prob = all.find((q) => q.id === 'prob-table-001');
  const a = answerInfo(prob);
  assert.equal(a.totalCount, 36);
  assert.deepEqual(a.probabilityRaw, { numerator: prob.targetCount, denominator: 36 });
  assert.equal(a.finalText, '1/6');
  const comp = all.find((q) => q.complementCondition);
  const c = answerInfo(comp);
  assert.equal(c.complementCount, comp.complementCount);
  assert.equal(c.targetCount + c.complementCount, c.totalCount);
  const counting = all.find((q) => q.learningContent !== 'probability' && !q.condition);
  assert.equal(answerInfo(counting).finalText, `${counting.totalCount}${counting.countUnit ?? '通り'}`);
});

test('正解情報：確率0・1も表示できる（レッスン専用問題）', () => {
  const zero = lessonQuestions.find((q) => q.id === 'lesson-11-zero');
  const one = lessonQuestions.find((q) => q.id === 'lesson-11-one');
  assert.equal(answerInfo(zero).finalText, '0');
  assert.equal(answerInfo(one).finalText, '1');
});

test('学習ステップ：問題データの steps だけを、正解の値とヒントの数とともに返す', () => {
  for (const q of fixedFiles().flatMap((f) => f.list)) {
    const steps = stepSummaries(q);
    assert.equal(steps.length, q.steps.length, q.id);
    steps.forEach((s, i) => {
      assert.equal(s.type, q.steps[i].type);
      assert.equal(s.hints.length, (q.steps[i].hints ?? []).length);
      assert.ok(s.expected, `${q.id} STEP ${i + 1}`);
    });
  }
});

test('経路・マスの一覧：すべて・条件・反対の場合・無効なマスと理由', () => {
  for (const q of fixedFiles().flatMap((f) => f.list)) {
    const d = outcomeDetails(q);
    assert.equal(d.all.length, q.totalCount, q.id);
    if (q.condition) assert.equal(d.target.length, q.targetCount, q.id);
    if (q.complementCondition) assert.equal(d.complement.length, q.complementCount, q.id);
    for (const x of d.invalid) assert.ok(x.reason, q.id);
  }
});

// ---------------------------------------------------------------- 自動生成
test('自動生成：同じテンプレート・条件・シードなら同じ問題になる（シグネチャ・問題文）', () => {
  for (const t of TEMPLATES) {
    const [combo] = templateCombos(t);
    const cond = normalizeForm(t, { ...combo });
    const a = generateOne(cond, 123456, pools);
    const b = generateOne(cond, 123456, pools);
    assert.equal(a.ok, b.ok, t.id);
    if (a.ok) {
      assert.equal(a.question.signature, b.question.signature, t.id);
      assert.equal(a.question.question, b.question.question, t.id);
      assert.equal(a.question.templateId, t.id);
    }
  }
});

test('自動生成：複数問は個別のシードを記録し、その個別のシードで1問ずつ再現できる', () => {
  const t = getTemplate('dice-sum');
  const cond = normalizeForm(t, { learningContent: 'probability', type: 'table', difficulty: 1 });
  const batch = generateBatch(cond, 777, 10, pools);
  assert.equal(batch.results.length, 10);
  assert.equal(batch.results[0].seed, 777);
  batch.results.forEach((r, i) => {
    assert.equal(r.seed, seedAt(777, i));
    assert.equal(r.reproduction.seed, r.seed);
    assert.equal(r.reproduction.templateId, 'dice-sum');
    if (r.ok) assert.equal(generateOne(cond, r.seed, pools).question.signature, r.question.signature);
  });
  const s = batch.summary;
  assert.equal(s.succeeded + s.failed, 10);
  assert.equal(s.distinct + s.duplicates, s.succeeded);
});

test('自動生成：重複した問題も一覧に残し、「重複」と印を付ける', () => {
  const t = getTemplate('permutation-all');
  const cond = normalizeForm(t, { type: 'tree', difficulty: 1 });
  const batch = generateBatch(cond, 1, 20, pools);
  assert.equal(batch.results.length, 20);
  assert.ok(batch.summary.duplicates > 0);
  const dup = batch.results.find((r) => r.duplicateOf);
  assert.equal(batch.results[dup.duplicateOf - 1].question.signature, dup.question.signature);
});

test('自動生成：対応していない形式・難易度・学習内容は、対応する条件に直す', () => {
  const t = getTemplate('permutation-all'); // 樹形図だけ・場合の数だけ
  const f = normalizeForm(t, {
    type: 'table', difficulty: 9, learningContent: 'probability', grade: 'x',
  });
  assert.equal(f.type, 'tree');
  assert.equal(f.learningContent, 'counting');
  assert.ok(t.supports.tree.includes(f.difficulty));
  assert.ok(t.grades.includes(f.grade));
});

test('自動生成：失敗したときは試行ごとの理由を返す（ほかのテンプレートで補わない）', () => {
  const fake = {
    id: 'dev-test-broken', categoryGroup: 'dice', category: 'x', grades: ['junior2'], supports: { tree: [1] }, learningContents: ['probability'],
    generate: () => { throw new Error('boom'); },
  };
  const original = getTemplate('dice-single');
  const saved = original.generate;
  try {
    original.generate = fake.generate;
    const r = generateOne({ templateId: 'dice-single', learningContent: 'probability', type: 'tree', difficulty: 1 }, 5, pools);
    assert.equal(r.ok, false);
    assert.equal(r.question, null);
    assert.ok(r.failure.attempts.every((a) => a.reason === 'exception'));
    assert.match(r.failure.attempts[0].message, /boom/);
  } finally {
    original.generate = saved;
  }
  const d = diagnoseGeneration({ templateId: 'dice-single', learningContent: 'probability', type: 'tree', difficulty: 1 }, 5, pools);
  assert.equal(d.attempts.at(-1).reason, 'ok');
});

test('シード：0〜2^32-1 の整数だけ受け付ける', () => {
  assert.equal(parseSeed('0'), 0);
  assert.equal(parseSeed(' 4294967295 '), 4294967295);
  assert.equal(parseSeed('4294967296'), null);
  assert.equal(parseSeed('-1'), null);
  assert.equal(parseSeed('abc'), null);
});

test('比較問題：並べ方と組み合わせ方をセットで生成し、同じシードで再現できる', () => {
  const cond = { type: 'tree', difficulty: 1, groups: 'both' };
  const a = generateComparisonBatch(cond, 42, 5, pools);
  const b = generateComparisonBatch(cond, 42, 5, pools);
  for (const [i, p] of a.pairs.entries()) {
    assert.ok(p.ok);
    assert.equal(p.ordered.comparisonRole, 'ordered');
    assert.equal(p.unordered.comparisonRole, 'unordered');
    assert.equal(p.unordered.comparison.orderedCount, p.ordered.totalCount);
    assert.equal(p.ordered.totalCount, p.unordered.totalCount * 2);
    assert.equal(p.ordered.signature, b.pairs[i].ordered.signature);
  }
});

// ---------------------------------------------------------------- 試し解き
test('試し解き：開発者用のセッションは保存しない（playMode・persistResults）', () => {
  const q = read('data/tree-questions.json')[0];
  const s = createDeveloperSession(q);
  assert.equal(s.playMode, 'developer-preview');
  assert.equal(s.persistResults, false);
  assert.equal(s.recordStatistics, false);
  assert.equal(s.recordLessonProgress, false);
  assert.equal(s.unlockAchievements, false);
  assert.ok(isDeveloperSession(s));
  assert.equal(shouldPersistSession(s), false);
  const normal = createSession({ grade: 'elementary6' }, [q]);
  assert.equal(shouldPersistSession(normal), true);
  assert.equal(normal.persistResults, true);
});

test('試し解き：途中のステップから始めると、前のステップは正しい状態になっている', () => {
  for (const q of fixedFiles().flatMap((f) => f.list)) {
    const last = q.steps.length - 1;
    const run = createRunAtStep(q, last);
    assert.equal(run.stepIndex, last, q.id);
    for (let i = 0; i < last; i += 1) assert.equal(run.steps[i].status, STEP_STATUS.CORRECT, q.id);
    assert.ok(run.isEditable);
    // 正解状態にして答え合わせすると正解になる（既存の正誤判定）
    assert.ok(fillCurrentStep(run), q.id);
    assert.equal(run.check().isCorrect, true, q.id);
  }
});

test('試し解き：問題データは変更しない', () => {
  const q = read('data/table-questions.json')[0];
  const before = JSON.stringify(q);
  const run = createRunAtStep(q, q.steps.length - 1);
  fillCurrentStep(run);
  run.check();
  assert.equal(JSON.stringify(q), before);
});

// ---------------------------------------------------------------- 学習記録との分離
test('学習記録：開発者用のセッション・レッスンの記録は保存データを変えない', () => {
  const data = createDefaultSaveData();
  const before = JSON.stringify(data);
  const changed = recordSession(data, {
    sessionId: 's-dev', playMode: 'developer-preview', grade: 'junior2', settings: {}, completedAt: Date.now(), elapsedMs: 1000,
    questions: [{ categoryGroup: 'dice', difficulty: 1, type: 'tree', learningContent: 'probability', result: { isFirstTryCorrect: true, isFinalCorrect: true, hintCount: 0, stepResults: [] } }],
  });
  assert.equal(changed, false);
  assert.equal(recordLesson(data, {
    sessionId: 'l-dev', lessonId: 'lesson-01', grade: 'elementary6', cleared: true, completedAt: Date.now(), persistResults: false,
  }), false);
  assert.equal(JSON.stringify(data), before);
  // 通常の記録は今まで通り
  assert.equal(recordLesson(data, {
    sessionId: 'l-1', lessonId: 'lesson-01', grade: 'elementary6', cleared: true, completedAt: Date.now(),
  }), true);
});

// ---------------------------------------------------------------- レッスン
test('レッスンプレビュー：前のページの状態を引き継ぐページは、引き継ぎ元のページから始める', () => {
  const lesson = lessonData.lessons.find((l) => l.pages.some((p) => p.task?.from));
  const index = lesson.pages.findIndex((p) => p.task?.from);
  const start = lessonStartPage(lesson, index);
  assert.equal(start.adjusted, true);
  assert.ok(start.index < index);
  assert.equal(lesson.pages[start.index].task?.from ?? null, null);
  assert.equal(lessonStartPage(lesson, 0).adjusted, false);
  const session = createPreviewLessonSession(lesson, 2);
  assert.equal(session.currentPageIndex, 2);
  assert.deepEqual(session.completedPageIds, lesson.pages.slice(0, 2).map((p) => p.id));
  assert.equal(session.recordLessonProgress, false);
});

// ---------------------------------------------------------------- データ検証
test('データ検証：収録されている固定問題・レッスンは正常と判定する', () => {
  const r = validateFixedQuestions(fixedFiles(), categories);
  assert.equal(r.errors, 0, reportToText(r));
  assert.equal(r.targets, r.succeeded);
  const l = validateLessonData(lessonData, lessonQuestions, categories);
  assert.equal(l.errors, 0, reportToText(l));
  assert.equal(l.lessonCount, l.validLessonCount);
  assert.equal(l.questionCount, l.validQuestionCount);
});

test('データ検証：意図的に不正なデータを検出し、問題IDを特定できる', () => {
  const base = read('data/probability-questions.json');
  const comp = structuredClone(base.find((q) => q.complementCondition));
  const hint = structuredClone(read('data/tree-questions.json')[0]);
  const issues = [];
  // 存在しない経路を参照するヒント
  hint.id = 'bad-hint';
  hint.steps[0].hints = [{ text: 'x', highlightPaths: [['no-such-item']] }];
  issues.push(...checkQuestion(hint, { categories }));
  // 定義されていないカテゴリ・学年
  const cat = { ...structuredClone(base[0]), id: 'bad-category', categoryGroup: 'nope', grade: ['grade9'] };
  issues.push(...checkQuestion(cat, { categories }));
  // 反対の場合の数がずれている
  comp.id = 'bad-complement';
  comp.complementCount += 1;
  issues.push(...checkQuestion(comp, { categories }));
  const ids = new Set(issues.filter((i) => i.level === 'error').map((i) => i.target));
  assert.ok(ids.has('bad-hint'));
  assert.ok(ids.has('bad-category'));
  assert.ok(ids.has('bad-complement'));
  // 読み込み元のファイルに入れたときも、ファイル名つきで報告する
  const r = validateFixedQuestions([{ file: 'bad.json', list: [{ id: 'bad-raw', type: 'tree' }] }], categories);
  assert.ok(r.items.some((i) => i.target === 'bad-raw' && i.file === 'bad.json' && i.level === 'error'));
  assert.ok(r.errors > 0);
});

test('データ検証：レッスンの存在しない問題IDの参照を検出する', () => {
  const data = structuredClone(lessonData);
  data.lessons[0].pages.find((p) => p.type === 'practice').questions = ['no-such-question'];
  const r = validateLessonData(data, lessonQuestions, categories);
  assert.ok(r.items.some((i) => i.level === 'error' && i.target === data.lessons[0].id && i.message.includes('no-such-question')));
});

test('データ検証：テンプレートを出題条件ごとに検証し、進捗・中止・シードの記録ができる', async () => {
  const jobs = templateJobs(['dice-sum', 'coin-toss'].filter((id) => getTemplate(id)), 2, 99);
  assert.ok(jobs.length > 0);
  for (const j of jobs) assert.ok(Number.isInteger(j.seed));
  let progressCalls = 0;
  const r = await runTemplateValidation(jobs, {
    pools, categories, sliceMs: 0, yieldFn: async () => {}, onProgress: () => { progressCalls += 1; },
  });
  assert.equal(r.targets, jobs.length);
  assert.equal(r.errors, 0, reportToText(r));
  assert.ok(progressCalls > 0);
  const signal = { aborted: false };
  const aborted = await runTemplateValidation(templateJobs(TEMPLATES.map((t) => t.id), 1, 1), {
    pools, categories, signal, sliceMs: 0, yieldFn: async () => { signal.aborted = true; },
  });
  assert.equal(aborted.aborted, true);
  assert.ok(aborted.targets < aborted.plannedTargets);
  const json = JSON.parse(reportToJson(r));
  assert.equal(json.kind, 'templates');
  assert.match(reportToText(r), /検証対象数/);
});

test('データ検証：全テンプレートの簡易検証（出題条件ごとに1回）でエラーがない', async () => {
  const jobs = templateJobs(TEMPLATES.map((t) => t.id), 1, 20261203);
  const r = await runTemplateValidation(jobs, { pools, categories, yieldFn: async () => {} });
  assert.equal(r.generationFailures, 0, reportToText(r));
  assert.equal(r.errors, 0, reportToText(r));
  assert.equal(r.templates.length, TEMPLATES.length);
});
