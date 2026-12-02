/**
 * 苦手分析とおすすめ復習（学習記録画面）。
 * - 気をつけたいポイント：異なる3問以上で同じ種類の誤りがあったもの（上位3つ）。1問だけの誤りでは苦手と決めつけない
 * - 復習したいカテゴリ：5問以上出題し、初回正解率が75%未満のカテゴリ（正解率の低い順）
 * - おすすめのレッスン：誤りの種類・カテゴリ・形式に関係するレッスン（学習コースで受けられるものだけ）
 * - おすすめのトレーニング：苦手なカテゴリ・形式・難易度で3問（出題できるかを確かめ、自動では始めない）
 * 記録が少ないときは、苦手を作り出さず、まずは問題を解くよう案内する。
 */
import { MASTERY } from '../config.js';
import { ERROR_GROUPS } from './error-groups.js';
import {
  ANALYSIS_MODES, categoryRows, errorRows, rate, sumCells,
} from './statistics.js';
import { buildTrainingSettings } from '../lessons/lesson-recommend.js';

/** カテゴリ・形式に関係するレッスン（誤りの種類だけで原因を決められないときに案内する） */
const CATEGORY_LESSONS = {
  permutation: ['lesson-02', 'lesson-05'],
  number: ['lesson-06'],
  people: ['lesson-05'],
  menu: ['lesson-01', 'lesson-03'],
  combination: ['lesson-05'],
  match: ['lesson-05'],
  coin: ['lesson-07'],
  dice: ['lesson-08'],
  ball: ['lesson-09', 'lesson-10'],
  lottery: ['lesson-09', 'lesson-10'],
  janken: ['lesson-07'],
  roulette: ['lesson-09'],
  complement: ['lesson-12'],
};
const FORMAT_LESSONS = { tree: ['lesson-01', 'lesson-02'], table: ['lesson-03'] };

/** 気をつけたいポイント（誤りの種類） */
export function weakPoints(data, grade, limit = 3) {
  return errorRows(data, { grade })
    .filter((e) => e.questions >= MASTERY.weakErrorQuestions && ERROR_GROUPS[e.group])
    .slice(0, limit)
    .map((e) => ({ ...e, ...ERROR_GROUPS[e.group] }));
}

/** 復習したいカテゴリ（初回正解率の低い順） */
export function weakCategories(data, groupDefs, grade, limit = 3) {
  return categoryRows(data, groupDefs, { grade })
    .filter((r) => r.q >= MASTERY.minQuestions && r.firstRate < 75)
    .sort((a, b) => a.firstRate - b.firstRate || b.q - a.q)
    .slice(0, limit);
}

/** カテゴリの中で、誤りが多かった難易度・形式・学習内容 */
function weakestAxis(data, grade, group, axis, values) {
  let best = null;
  for (const v of values) {
    const s = sumCells(data.stats, { grade, group, modes: ANALYSIS_MODES, [axis]: v });
    if (!s.q) continue;
    const miss = s.q - s.first;
    if (!best || miss > best.miss || (miss === best.miss && s.q > best.q)) best = { value: v, miss, q: s.q, rate: rate(s.first, s.q) };
  }
  return best;
}

/**
 * おすすめの復習。
 * @returns {{ enough: boolean, points, categories, lessons: string[], training: { settings, notes, category } | null }}
 */
export function recommendReview({ data, groupDefs, grade, bank, lessonsForGrade = [] }) {
  const total = sumCells(data.stats, { grade, modes: ANALYSIS_MODES }).q;
  const points = weakPoints(data, grade);
  const categories = weakCategories(data, groupDefs, grade);
  const enough = total >= MASTERY.minQuestions * 2 && (points.length > 0 || categories.length > 0);
  if (!enough) {
    return {
      enough: false, total, points: [], categories: [], lessons: [], training: null,
    };
  }
  const available = new Set(lessonsForGrade.map((l) => l.id));
  const lessons = [];
  const add = (ids) => ids.forEach((id) => { if (available.has(id) && !lessons.includes(id)) lessons.push(id); });
  points.forEach((p) => add(p.lessons));
  for (const c of categories) {
    add(CATEGORY_LESSONS[c.id] ?? []);
    const fmt = weakestAxis(data, grade, c.id, 'type', ['tree', 'table']);
    if (fmt) add(FORMAT_LESSONS[fmt.value] ?? []);
  }
  let training = null;
  const target = categories[0];
  if (target && bank) {
    const diff = weakestAxis(data, grade, target.id, 'difficulty', [1, 2, 3]);
    const tree = sumCells(data.stats, { grade, group: target.id, type: 'tree', modes: ANALYSIS_MODES });
    const table = sumCells(data.stats, { grade, group: target.id, type: 'table', modes: ANALYSIS_MODES });
    // 形式：両方とも3問以上あって、初回正解率に15ポイント以上の差があれば苦手な形式、そうでなければミックス
    let mode = 'mix';
    if (tree.q >= 3 && table.q >= 3) {
      const d = rate(tree.first, tree.q) - rate(table.first, table.q);
      if (d <= -15) mode = 'tree';
      if (d >= 15) mode = 'table';
    }
    const content = grade === 'elementary6' ? { value: 'counting' } : weakestAxis(data, grade, target.id, 'content', ['counting', 'probability']);
    const built = buildTrainingSettings(bank, {
      mode, difficulty: diff?.value ?? 1, categories: [target.id], learningContent: content?.value ?? 'counting', questionCount: 3,
    }, grade);
    if (built) training = { ...built, category: target };
  }
  return {
    enough: true, total, points, categories, lessons, training,
  };
}
