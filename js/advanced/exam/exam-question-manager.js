/**
 * 入試チャレンジ：出題する問題の絞り込みと選び方（純粋関数）。
 *
 * 絞り込み（すべて満たす問題だけ）
 *   - 学習範囲：問題の minGrade が、選んだ学習範囲までに入る（小6まで ＜ 中2まで ＜ 中3まで）
 *   - 学習コース：小学6年生コースは場合の数だけ（確率の問題は出さない）
 *   - 学習内容：場合の数・確率・ミックス（中学2年生コースだけ選べる）
 *   - 順列・組合せの発展問題を含める：OFF なら requiresCombinatorics の問題を出さない
 *   - 難易度：★・★★・★★★ はその難易度だけ、ミックスはすべて
 *   - 出題方式：カテゴリ別なら選んだカテゴリだけ
 * 選び方：開始時にシード付き乱数で決める（同じシードなら同じ問題・同じ順番）。
 *   カテゴリが偏らないように、カテゴリを順番に回して1問ずつ選ぶ。ミックスでは難易度もなるべく散らす。
 *   「同じ設定で別の問題」では、前回の問題（excludeIds）をできるだけ避ける。
 *   条件に合う問題が足りないときは、ほかの条件の問題で補わない（出せる数だけ出す）。
 */
import { createRng, shuffled } from '../../utils/random.js';
import { EXAM_QUESTIONS } from './exam-question-registry.js';
import {
  EXAM_CATEGORIES, defaultExamSettings, scopeRank, scopesForGrade,
} from './exam-config.js';

/** 学習コースに合わせて設定を整える（選べない値は初期値にもどす） */
export function normalizeExamSettings(settings, grade) {
  const base = defaultExamSettings(grade);
  const s = { ...base, ...(settings ?? {}) };
  if (![1, 3, 5].includes(s.questionCount)) s.questionCount = base.questionCount;
  if (!['learning', 'practice'].includes(s.mode)) s.mode = base.mode;
  if (!scopesForGrade(grade).includes(s.scope)) s.scope = base.scope;
  if (grade === 'elementary6') s.content = 'counting';
  else if (!['counting', 'probability', 'mix'].includes(s.content)) s.content = base.content;
  s.includeCombinatorics = Boolean(s.includeCombinatorics);
  if (![1, 2, 3, 'mix'].includes(s.difficulty)) s.difficulty = base.difficulty;
  if (!['random', 'category'].includes(s.method)) s.method = base.method;
  if (s.categories !== 'all') {
    const ids = EXAM_CATEGORIES.map((c) => c.id);
    s.categories = Array.isArray(s.categories) ? ids.filter((id) => s.categories.includes(id)) : 'all';
  }
  return s;
}

/** 選んだカテゴリ（ランダム演習はすべて） */
export function selectedCategories(settings) {
  if (settings.method !== 'category' || settings.categories === 'all') return EXAM_CATEGORIES.map((c) => c.id);
  return settings.categories;
}

/** 問題が設定（difficulty・categories 以外）に合うか */
export function matchesBase(q, settings, grade) {
  if (scopeRank(q.minGrade) > scopeRank(settings.scope)) return false;
  if (grade === 'elementary6' && q.learningContent !== 'counting') return false;
  const content = grade === 'elementary6' ? 'counting' : settings.content;
  if (content !== 'mix' && q.learningContent !== content) return false;
  if (!settings.includeCombinatorics && q.requiresCombinatorics) return false;
  return true;
}

export function matchesSettings(q, settings, grade) {
  if (!matchesBase(q, settings, grade)) return false;
  if (settings.difficulty !== 'mix' && q.difficulty !== settings.difficulty) return false;
  return selectedCategories(settings).includes(q.category);
}

/** 条件に合う問題 */
export function filterExamQuestions(settings, grade, pool = EXAM_QUESTIONS) {
  return pool.filter((q) => matchesSettings(q, settings, grade));
}

/** 出題できる問題数（設定画面の表示用） */
export function availableCount(settings, grade, pool = EXAM_QUESTIONS) {
  return filterExamQuestions(settings, grade, pool).length;
}

/** カテゴリごとの出題できる問題数（カテゴリ別演習のボタンの表示用。難易度の条件はふくむ） */
export function availableByCategory(settings, grade, pool = EXAM_QUESTIONS) {
  const out = {};
  for (const c of EXAM_CATEGORIES) {
    out[c.id] = pool.filter((q) => q.category === c.id && matchesBase(q, settings, grade)
      && (settings.difficulty === 'mix' || q.difficulty === settings.difficulty)).length;
  }
  return out;
}

/**
 * 出題する問題を選ぶ
 * @returns {{ questions: object[], requested: number, available: number, shortage: boolean, reused: number }}
 *   reused：excludeIds の問題を使った数（別の問題が足りないとき）
 */
export function pickExamQuestions(settings, grade, { seed = 1, excludeIds = [], pool = EXAM_QUESTIONS } = {}) {
  const rng = createRng(seed);
  const candidates = filterExamQuestions(settings, grade, pool);
  const requested = settings.questionCount;
  const count = Math.min(requested, candidates.length);
  const exclude = new Set(excludeIds);
  const fresh = candidates.filter((q) => !exclude.has(q.id));
  const old = candidates.filter((q) => exclude.has(q.id));

  const chosen = [];
  const usedCats = new Map();
  const usedDiff = new Map();
  const pickFrom = (list) => {
    const remaining = list.filter((q) => !chosen.includes(q));
    if (!remaining.length) return null;
    // カテゴリの使用回数が少ないもの → 難易度の使用回数が少ないもの → 乱数
    const order = shuffled(rng, remaining);
    order.sort((a, b) => (usedCats.get(a.category) ?? 0) - (usedCats.get(b.category) ?? 0)
      || (usedDiff.get(a.difficulty) ?? 0) - (usedDiff.get(b.difficulty) ?? 0));
    return order[0];
  };
  while (chosen.length < count) {
    const q = pickFrom(fresh) ?? pickFrom(old);
    if (!q) break;
    chosen.push(q);
    usedCats.set(q.category, (usedCats.get(q.category) ?? 0) + 1);
    usedDiff.set(q.difficulty, (usedDiff.get(q.difficulty) ?? 0) + 1);
  }
  return {
    questions: chosen,
    requested,
    available: candidates.length,
    shortage: candidates.length < requested,
    reused: chosen.filter((q) => exclude.has(q.id)).length,
  };
}
