/**
 * レッスンのデータ（data/lessons.json）とレッスン専用の問題（data/lesson-questions.json）の読み込み・検証。
 *
 * レッスン専用の問題は、通常のトレーニングの問題（QuestionBank）とは別に読み込み、出題の候補には入れない。
 * 問題の形式は既存の問題データと同じで、既存の問題データ検証（question-validator.js）をそのまま使う。
 * 新しいレッスンは、data/lessons.json にレッスンを追加するだけで表示できる（画面の処理を書き足す必要はない）。
 */
import { LEARNING_CONTENTS, MODES, STEP_TYPES } from '../config.js';
import { validateQuestionSet } from '../core/question-validator.js';
import { buildTableModel, findCellKeyByValues } from '../builders/table-builder.js';
import { GOAL_TYPES, goalPaths } from './lesson-goals.js';
import { BUILDER_PAGE_TYPES } from './lesson-session.js';

export const LESSON_FILES = Object.freeze({
  lessons: 'data/lessons.json',
  questions: 'data/lesson-questions.json',
});

export const PAGE_TYPES = Object.freeze([
  'intro', 'explain', 'demonstration', 'guided-action', 'choice', 'interactive-task', 'practice', 'summary',
]);

export const VISUAL_TYPES = Object.freeze([
  'items', 'tree', 'table', 'tree-table', 'pair', 'cards', 'fraction', 'bag', 'numberline', 'roulette',
  'expression', 'complement', 'tree-compare',
]);

export const LESSON_GRADES = Object.freeze(['elementary6', 'junior2']);

const TREE_GOALS = ['tree-complete', 'tree-paths', 'tree-exact', 'outcomes-selected'];
const TABLE_GOALS = ['cells-selected', 'one-of', 'diagonal'];

/** 樹形図の経路（途中まででもよい）が、問題の正しい経路にあるか */
function isPrefixOfCorrect(question, path) {
  return (question.correctOutcomes ?? []).some((o) => path.every((x, i) => o[i] === x));
}

function visualQuestionRefs(visual) {
  if (!visual) return [];
  const refs = [visual.question, visual.tree, visual.table, ...(visual.panels ?? []).map((p) => p.question)];
  return refs.filter(Boolean);
}

/**
 * レッスンデータの検証。
 * @param {object} data { chapters, lessons }
 * @param {Map<string, object>} questionsById レッスン専用の問題
 * @returns {string[]} エラーの一覧
 */
export function validateLessons(data, questionsById) {
  const errors = [];
  const chapters = new Set((data.chapters ?? []).map((c) => c.id));
  const ids = new Set();
  for (const lesson of data.lessons ?? []) {
    const err = (msg) => errors.push(`${lesson.id ?? '(idなし)'}: ${msg}`);
    if (!lesson.id) err('id がありません');
    if (ids.has(lesson.id)) err('レッスンIDが重複しています');
    ids.add(lesson.id);
    if (!chapters.has(lesson.chapterId)) err(`存在しないチャプター "${lesson.chapterId}"`);
    if (!Number.isInteger(lesson.lessonNumber)) err('lessonNumber がありません');
    if (!lesson.title) err('title がありません');
    if (!Array.isArray(lesson.grades) || lesson.grades.length === 0 || lesson.grades.some((g) => !LESSON_GRADES.includes(g))) {
      err(`grades が不正です: ${JSON.stringify(lesson.grades)}`);
    }
    if (!Number.isInteger(lesson.estimatedMinutes) || lesson.estimatedMinutes < 1) err('estimatedMinutes が不正です');
    if (!Array.isArray(lesson.pages) || lesson.pages.length === 0) {
      err('pages がありません');
      continue;
    }
    if (lesson.pages[0].type !== 'intro') err('最初のページは intro にしてください');
    if (lesson.pages.at(-1).type !== 'summary') err('最後のページは summary にしてください');
    if (!lesson.pages.some((p) => p.type === 'practice')) err('確認問題（practice）のページがありません');
    const pageIds = new Set();
    lesson.pages.forEach((page, index) => {
      const perr = (msg) => err(`pages[${index}] ${page.id}: ${msg}`);
      if (!page.id) perr('id がありません');
      if (pageIds.has(page.id)) perr('ページIDが重複しています');
      pageIds.add(page.id);
      if (!PAGE_TYPES.includes(page.type)) perr(`未対応のページの種類 "${page.type}"`);
      if (page.visual) {
        if (!VISUAL_TYPES.includes(page.visual.type)) perr(`未対応の図解 "${page.visual.type}"`);
        for (const ref of visualQuestionRefs(page.visual)) if (!questionsById.has(ref)) perr(`図解の問題 "${ref}" がありません`);
      }
      if (page.type === 'demonstration' && !page.visual) perr('demonstration には visual が必要です');
      if (page.type === 'summary' && !(page.points?.length)) perr('まとめ（points）がありません');
      if (page.type === 'practice') {
        if (!page.questions?.length) perr('確認問題（questions）がありません');
        for (const q of page.questions ?? []) if (!questionsById.has(q)) perr(`確認問題 "${q}" がありません`);
      }
      if (page.type === 'choice') validateChoice(page, perr);
      if (BUILDER_PAGE_TYPES.includes(page.type)) validateTask(page, lesson.pages.slice(0, index), questionsById, perr);
    });
    validateRecommended(lesson.recommendedTraining, err);
  }
  return errors;
}

function validateChoice(page, perr) {
  if (!page.questions?.length) {
    perr('選択問題（questions）がありません');
    return;
  }
  for (const q of page.questions) {
    const optionIds = (q.options ?? []).map((o) => o.id);
    if (optionIds.length < 2) perr(`${q.id}: 選択肢が2つ以上必要です`);
    if (new Set(optionIds).size !== optionIds.length) perr(`${q.id}: 選択肢のIDが重複しています`);
    if (!optionIds.includes(q.answer)) perr(`${q.id}: 正解 "${q.answer}" が選択肢にありません`);
    if (!q.prompt) perr(`${q.id}: 問い（prompt）がありません`);
  }
}

function validateTask(page, before, questionsById, perr) {
  const task = page.task;
  if (!task) {
    perr('task がありません');
    return;
  }
  const question = questionsById.get(task.question);
  if (!question) {
    perr(`問題 "${task.question}" がありません`);
    return;
  }
  const startStep = task.startStep ?? 0;
  if (!Number.isInteger(startStep) || startStep < 0 || startStep >= question.steps.length) perr(`startStep ${startStep} が範囲外です`);
  if (task.from) {
    const source = before.find((p) => p.id === task.from);
    if (!source) perr(`from "${task.from}" は前のページにありません`);
    else if (source.task?.question !== task.question) perr(`from "${task.from}" の問題が同じではありません`);
  }
  if (!Array.isArray(task.goals) || task.goals.length === 0) perr('goals がありません');
  const model = question.type === 'table' ? buildTableModel(question) : null;
  for (const goal of task.goals ?? []) {
    if (!GOAL_TYPES.includes(goal.type)) perr(`未対応の目標 "${goal.type}"`);
    if (!goal.instruction) perr(`目標 ${goal.type} に instruction がありません`);
    if (TREE_GOALS.includes(goal.type) && question.type !== 'tree') perr(`${goal.type} は樹形図の問題で使います`);
    if (TABLE_GOALS.includes(goal.type) && question.type !== 'table') perr(`${goal.type} は表の問題で使います`);
    if (['tree-paths', 'tree-exact', 'outcomes-selected'].includes(goal.type)) {
      for (const p of goalPaths(goal.paths, question)) if (!isPrefixOfCorrect(question, p)) perr(`経路 ${JSON.stringify(p)} が正しい樹形図にありません`);
    }
    if (['cells-selected', 'one-of'].includes(goal.type)) {
      for (const ref of [...(goal.cells ?? []), ...(goal.ref ?? [])]) {
        if (!findCellKeyByValues(model, ref[0], ref[1])) perr(`マス ${JSON.stringify(ref)} が表にありません`);
      }
    }
    if (goal.type === 'probability' && !(goal.value && (goal.value.integer !== undefined || (goal.value.numerator !== undefined && goal.value.denominator > 0)))) {
      perr('probability の value が不正です');
    }
    if (goal.type === 'probability' && goal.from !== undefined && !(goal.from.numerator !== undefined && goal.from.denominator > 0)) {
      perr('probability の from が不正です');
    }
    if (['probability', 'mode', 'reduced', 'soft-check'].includes(goal.type)) {
      const steps = question.steps.slice(startStep).map((s) => s.type);
      if (!steps.includes(STEP_TYPES.CALCULATE_PROBABILITY) && !steps.includes(STEP_TYPES.CALCULATE_COMPLEMENT)) perr(`${goal.type} には確率のステップが必要です`);
    }
    if (goal.type === 'diagonal' && model && !model.cellOrder.length) perr('表がありません');
  }
  if (task.initial && question.type !== 'tree') perr('initial は樹形図の問題で使います');
  if (task.initial?.paths) {
    for (const p of [...goalPaths(task.initial.paths, question), ...(task.initial.extra ?? [])]) {
      if (!isPrefixOfCorrect(question, p)) perr(`initial の経路 ${JSON.stringify(p)} が正しい樹形図にありません`);
    }
  }
}

function validateRecommended(rec, err) {
  if (!rec) {
    err('recommendedTraining がありません');
    return;
  }
  if (!MODES[rec.mode]) err(`おすすめ設定の出題形式 "${rec.mode}" が不正です`);
  if (![1, 2, 3].includes(rec.difficulty)) err(`おすすめ設定の難易度 ${rec.difficulty} が不正です`);
  if (!LEARNING_CONTENTS[rec.learningContent] || rec.learningContent === 'mix') err(`おすすめ設定の学習内容 "${rec.learningContent}" が不正です`);
  if (!Array.isArray(rec.categories) || rec.categories.length === 0) err('おすすめ設定のカテゴリがありません');
  if (!Number.isInteger(rec.questionCount) || rec.questionCount < 1) err('おすすめ設定の問題数が不正です');
}

/**
 * 読み込んだデータからレッスンの一覧を作る（検証に通らないレッスン・問題は使わない）。
 */
export function createLessonCatalog(data, questionList) {
  const { validQuestions, errors: questionErrors } = validateQuestionSet(questionList);
  const questionsById = new Map(validQuestions.map((q) => [q.id, q]));
  const lessonErrors = validateLessons(data, questionsById);
  const broken = new Set(lessonErrors.map((e) => e.split(':')[0]));
  const lessons = (data.lessons ?? []).filter((l) => !broken.has(l.id))
    .slice()
    .sort((a, b) => a.lessonNumber - b.lessonNumber);
  return {
    chapters: data.chapters ?? [],
    lessons,
    questionsById,
    errors: [...questionErrors, ...lessonErrors],
  };
}

/** 学習コースで表示するレッスン（小学6年生以上：LESSON 01〜06、中学2年生以上：01〜12） */
export function lessonsForGrade(catalog, grade) {
  return catalog.lessons.filter((l) => l.grades.includes(grade));
}

export function findLesson(catalog, lessonId) {
  return catalog.lessons.find((l) => l.id === lessonId) ?? null;
}

/** 同じ学習コースの中で、次のレッスン（最後のレッスンなら null） */
export function nextLessonFor(catalog, lessonId, grade) {
  const list = lessonsForGrade(catalog, grade);
  const index = list.findIndex((l) => l.id === lessonId);
  return index >= 0 && index < list.length - 1 ? list[index + 1] : null;
}

export async function loadLessons(fetchImpl = fetch) {
  const getJson = async (path) => {
    const response = await fetchImpl(path, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`データを読み込めませんでした: ${path}`);
    return response.json();
  };
  const [data, questions] = await Promise.all([getJson(LESSON_FILES.lessons), getJson(LESSON_FILES.questions)]);
  const catalog = createLessonCatalog(data, questions);
  if (catalog.errors.length) console.error('レッスンのデータに誤りがあります', catalog.errors);
  return catalog;
}
