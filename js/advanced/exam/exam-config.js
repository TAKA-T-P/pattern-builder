/**
 * 発展学習：入試チャレンジ（EXAM CHALLENGE・第8-B段階 Ver. 0.9.1）の設定値。
 * 高校入試を想定したオリジナルの固定問題（大問48問・8カテゴリ・3難易度）。結果は保存しない。
 * 難易度（考える過程の難しさ）と学習範囲（必要な数学の知識）は別に管理する。
 */

export const EXAM_INFO = Object.freeze({
  name: '入試チャレンジ',
  english: 'EXAM CHALLENGE',
  icon: '🎓',
  catchCopy: '学んだ知識を組み合わせて、入試レベルの問題に挑戦しよう！',
  sourceLabel: '高校入試を想定したオリジナル問題',
});

/** 学習範囲（選んだ範囲までの知識で解ける問題だけを出す） */
export const EXAM_SCOPES = Object.freeze([
  { id: 'elementary6', label: '小学6年生まで', short: '小6まで', rank: 1 },
  { id: 'junior2', label: '中学2年生まで', short: '中2まで', rank: 2 },
  { id: 'junior3', label: '中学3年生まで', short: '中3まで', rank: 3 },
]);
export const scopeRank = (id) => EXAM_SCOPES.find((s) => s.id === id)?.rank ?? 99;
export const scopeLabel = (id) => EXAM_SCOPES.find((s) => s.id === id)?.label ?? id;

/** タイトル画面の学習コースで選べる学習範囲 */
export function scopesForGrade(grade) {
  return grade === 'elementary6' ? ['elementary6'] : ['junior2', 'junior3'];
}
export const defaultScopeForGrade = (grade) => (grade === 'elementary6' ? 'elementary6' : 'junior2');

/** 出題カテゴリ（8カテゴリ。通常の問題・計算で求めよう！のカテゴリとは別） */
export const EXAM_CATEGORIES = Object.freeze([
  { id: 'exam-integer', label: '整数・数字カード', icon: '🔢', code: 'IN' },
  { id: 'exam-function', label: '関数・座標', icon: '📈', code: 'FN' },
  { id: 'exam-geometry', label: '図形・面積', icon: '📐', code: 'GE' },
  { id: 'exam-route', label: '道順・最短経路', icon: '🛤️', code: 'RT' },
  { id: 'exam-game', label: 'ゲーム・規則性', icon: '🎮', code: 'GM' },
  { id: 'exam-multi-condition', label: '複数条件の確率', icon: '🎯', code: 'MC' },
  { id: 'exam-combinatorics', label: '順列・組合せの応用', icon: '🧮', code: 'PC' },
  { id: 'exam-large-count', label: '大きな場合の数・確率', icon: '🚀', code: 'LC' },
]);
export const findExamCategory = (id) => EXAM_CATEGORIES.find((c) => c.id === id) ?? null;

export const EXAM_DIFFICULTIES = Object.freeze([
  { id: 1, label: '★', name: '標準' },
  { id: 2, label: '★★', name: '発展' },
  { id: 3, label: '★★★', name: '難関' },
]);
export const difficultyLabel = (d) => EXAM_DIFFICULTIES.find((x) => x.id === d)?.label ?? '';

/** 必要な数学の知識のタグ */
export const KNOWLEDGE = Object.freeze({
  counting: '場合の数',
  probability: '確率',
  'integer-properties': '整数の性質',
  algebra: '文字式',
  'linear-equation': '一次方程式',
  coordinates: '座標',
  'linear-function': '一次関数',
  'basic-geometry': '基本図形',
  congruence: '合同',
  'square-root': '平方根',
  'quadratic-equation': '二次方程式',
  'quadratic-function': '二次関数',
  similarity: '相似',
  'inscribed-angle': '円周角',
  'pythagorean-theorem': '三平方の定理',
  permutation: '順列',
  combination: '組合せ',
  factorial: '階乗',
});
export const knowledgeLabel = (id) => KNOWLEDGE[id] ?? id;

/** 解答方式（学習モードが初期設定） */
export const EXAM_MODES = Object.freeze([
  { id: 'learning', label: '学習モード', icon: '📘', catch: 'ヒント・図・自動計算を使って考え方を学ぼう！' },
  { id: 'practice', label: '実戦モード', icon: '✍️', catch: 'ノートで考えて、答えだけを入力しよう！' },
]);
export const examModeLabel = (id) => EXAM_MODES.find((m) => m.id === id)?.label ?? id;

export const EXAM_CONTENTS = Object.freeze([
  { id: 'counting', label: '場合の数', icon: '🔢' },
  { id: 'probability', label: '確率', icon: '🎯' },
  { id: 'mix', label: 'ミックス', icon: '🔀' },
]);

export const EXAM_METHODS = Object.freeze([
  { id: 'random', label: 'ランダム演習', desc: 'いろいろなカテゴリから出題' },
  { id: 'category', label: 'カテゴリ別演習', desc: '選んだカテゴリから出題' },
]);

export const EXAM_QUESTION_COUNTS = Object.freeze([1, 3, 5]);

/** 解答形式 */
export const ANSWER_TYPES = Object.freeze({
  integer: '整数', fraction: '分数', select: '図表の選択', choice: '選択肢', linear: '一次式', formula: '立式',
});

export function defaultExamSettings(grade) {
  return {
    questionCount: 3,
    mode: 'learning',
    scope: defaultScopeForGrade(grade),
    content: grade === 'elementary6' ? 'counting' : 'mix',
    includeCombinatorics: false,
    difficulty: 1,
    method: 'random',
    categories: 'all',
  };
}

/** 整数の入力の上限（入試チャレンジだけ。通常モードの上限は変えない） */
export const EXAM_INPUT = Object.freeze({ maxDigits: 8 });
