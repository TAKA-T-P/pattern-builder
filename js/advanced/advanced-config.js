/**
 * 発展学習（ADVANCED LEARNING・第8-A段階 Ver. 0.9.0）の設定値。
 * 「計算で求めよう！ ～順列・組合せ～」（PERMUTATION & COMBINATION）のカテゴリ・難易度・解答方式・問題数。
 * 通常の問題（data/categories.json の13カテゴリ）とは別に管理する。カテゴリIDは発展学習の名前空間 'pc:' を付けて使う
 * （例：pc:multiplication）。結果は保存しない（学習記録・保存データ・引継ぎコードは変えない）。
 */

export const ADVANCED_INFO = Object.freeze({
  name: '発展学習',
  english: 'ADVANCED LEARNING',
  intro: 'もう一歩先の数学にチャレンジ！',
});

export const PC_INFO = Object.freeze({
  name: '計算で求めよう！',
  subtitle: '～順列・組合せ～',
  english: 'PERMUTATION & COMBINATION',
  catchCopy: '数式を組み立てて、場合の数を求めよう！',
  intro: '樹形図や表にすべて書き出さなくても、数式を組み立てて場合の数を求めよう！',
});

/** 発展学習を使える学習コース（小学6年生以上・中学2年生以上の両方） */
export const ADVANCED_GRADES = Object.freeze(['elementary6', 'junior2']);
export const isAdvancedAvailable = (grade) => ADVANCED_GRADES.includes(grade);

export const PC_NAMESPACE = 'pc:';
export const pcCategoryKey = (id) => `${PC_NAMESPACE}${id}`;

/** 出題カテゴリ（全8カテゴリ。pc-probability は中学2年生以上だけ） */
export const PC_CATEGORIES = Object.freeze([
  { id: 'multiplication', label: 'かけ算で場合の数', icon: '✖️', grades: ['elementary6', 'junior2'] },
  { id: 'factorial', label: '階乗の学習', icon: '❗', grades: ['elementary6', 'junior2'] },
  { id: 'permutation', label: '順列の学習', icon: '🅿️', grades: ['elementary6', 'junior2'] },
  { id: 'combination', label: '組合せの学習', icon: '©️', grades: ['elementary6', 'junior2'] },
  { id: 'pc-choice', label: 'PとCの使い分け', icon: '⚖️', grades: ['elementary6', 'junior2'] },
  { id: 'counting-word', label: '場合の数の文章題', icon: '📝', grades: ['elementary6', 'junior2'] },
  { id: 'conditional-counting', label: '条件のある場合の数', icon: '🔒', grades: ['elementary6', 'junior2'] },
  { id: 'pc-probability', label: '順列・組合せと確率', icon: '🎯', grades: ['junior2'] },
]);

export const categoriesForGrade = (grade) => PC_CATEGORIES.filter((c) => c.grades.includes(grade));
export const findCategory = (id) => PC_CATEGORIES.find((c) => c.id === id) ?? null;

/** 解答方式（じっくりモードが初期設定） */
export const ANSWER_MODES = Object.freeze([
  { id: 'jikkuri', label: 'じっくりモード', short: 'じっくり', icon: '🐢', catch: '公式を作り、かけ算や分数の式に直そう！' },
  { id: 'formula', label: '立式モード', short: '立式', icon: '⚡', catch: '正しい式を作ることに集中しよう！' },
]);
export const answerModeLabel = (id) => ANSWER_MODES.find((m) => m.id === id)?.label ?? id;

export const PC_DIFFICULTIES = Object.freeze([
  { id: 1, label: '★', name: '入門' },
  { id: 2, label: '★★', name: '基本' },
  { id: 3, label: '★★★', name: '応用' },
]);

export const QUESTION_COUNTS = Object.freeze([3, 5, 10]);

export const DEFAULT_PRACTICE_SETTINGS = Object.freeze({
  questionCount: 5,
  mode: 'jikkuri',
  difficulty: 1,
  categories: 'all',
});

/** 問題生成の再試行の上限（無限ループにしない） */
export const GENERATION_LIMITS = Object.freeze({ attemptsPerQuestion: 40 });
