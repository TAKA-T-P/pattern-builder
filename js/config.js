/**
 * アプリ全体の設定値・定数。
 * 数値の上限などは今後の問題追加に合わせてここで調整する。
 */

export const APP_INFO = Object.freeze({
  name: 'パターン・ビルダー',
  subtitle: '場合の数と確率',
  english: 'PATTERN BUILDER',
  catchCopy: 'つくる！ さがす！ かぞえる！',
  version: '0.2.4',
  credit: 'KEC数学科ラボ',
});

export const QUESTION_FILES = Object.freeze({
  tree: 'data/tree-questions.json',
  table: 'data/table-questions.json',
});

/** 学年・カテゴリの定義と、問題の自動生成で使う素材 */
export const DATA_FILES = Object.freeze({
  categories: 'data/categories.json',
  itemPools: 'data/item-pools.json',
});

/** 問題の自動生成・出題の設定 */
export const GENERATION = Object.freeze({
  // 自動生成に対応したカテゴリで固定問題を出題する割合（残りは自動生成）
  fixedRatio: 0.2,
  // 出題可能数を数えるときの乱数のシード（同じ設定なら同じ結果になるように固定）
  availabilitySeed: 20260201,
});

export const GRADES = Object.freeze({
  ELEMENTARY6: 'elementary6',
  JUNIOR2: 'junior2',
  ALL: 'all',
});

export const STEP_TYPES = Object.freeze({
  BUILD_TREE: 'build-tree',
  FILL_TABLE: 'fill-table',
  MARK_VALID_CELLS: 'mark-valid-cells',
  SELECT_OUTCOMES: 'select-outcomes',
  SELECT_CELLS: 'select-cells',
  COUNT_OUTCOMES: 'count-outcomes',
});

export const STEP_STATUS = Object.freeze({
  ANSWERING: 'answering',
  INCORRECT: 'incorrect',
  CORRECT: 'correct',
  REVEALED: 'revealed',
});

/** 出題形式ごとに使用できるステップ */
export const STEP_TYPES_BY_QUESTION_TYPE = Object.freeze({
  tree: [STEP_TYPES.BUILD_TREE, STEP_TYPES.SELECT_OUTCOMES, STEP_TYPES.COUNT_OUTCOMES],
  table: [STEP_TYPES.FILL_TABLE, STEP_TYPES.MARK_VALID_CELLS, STEP_TYPES.SELECT_CELLS, STEP_TYPES.COUNT_OUTCOMES],
});

/** 学習ステップ（つくる・さがす・かぞえる）と内部ステップの対応 */
export const LEARNING_PHASES = Object.freeze([
  { id: 'build', label: 'つくる', steps: [STEP_TYPES.BUILD_TREE, STEP_TYPES.FILL_TABLE, STEP_TYPES.MARK_VALID_CELLS] },
  { id: 'search', label: 'さがす', steps: [STEP_TYPES.SELECT_OUTCOMES, STEP_TYPES.SELECT_CELLS] },
  { id: 'count', label: 'かぞえる', steps: [STEP_TYPES.COUNT_OUTCOMES] },
]);

export const TREE_LIMITS = Object.freeze({
  maxDepth: 3,
  maxChildrenPerNode: 6,
  maxTotalNodes: 100,
});

export const TABLE_LIMITS = Object.freeze({
  maxRows: 6,
  maxColumns: 6,
});

/**
 * 樹形図・表の表示倍率。levels の段階を「－」「＋」で切り替え、「全体」は作業エリアに収まる倍率（最大 1）。
 * どの倍率でも操作できる。
 */
export const ZOOM = Object.freeze({
  levels: Object.freeze([0.5, 0.75, 1, 1.25]),
  defaultLevel: 1,
  minFitScale: 0.1,
});

export const HISTORY_LIMIT = 50;

export const NUMBER_INPUT = Object.freeze({
  min: 0,
  max: 999,
  maxDigits: 3,
});

export const MAX_HINT_LEVEL = 3;

/** この回数目の不正解から「正解を見る」を表示する */
export const REVEAL_AFTER_INCORRECT = 3;

export const ANIMATION = Object.freeze({
  completeMs: 900,
});

export const MODES = Object.freeze({
  tree: { id: 'tree', label: '樹形図ビルダー', short: '樹形図', icon: '🌳' },
  table: { id: 'table', label: 'テーブルビルダー', short: '表', icon: '▦' },
  mix: { id: 'mix', label: 'ミックス', short: 'ミックス', icon: '🔀' },
});

export const DIFFICULTIES = Object.freeze({
  1: { id: 1, stars: '★', label: '入門' },
  2: { id: 2, stars: '★★', label: '基本' },
  3: { id: 3, stars: '★★★', label: '応用' },
});

export const QUESTION_COUNT_OPTIONS = Object.freeze([1, 3, 5, 10]);

export const DEFAULT_SETTINGS = Object.freeze({
  grade: 'elementary6',
  mode: 'mix',
  // 'all' は、選んだ学習コース・出題形式・難易度で出題できるカテゴリをすべて選ぶことを表す
  categories: 'all',
  difficulty: 1,
  questionCount: 5,
  // 並べ方と組み合わせ方の比較問題を含める（条件がそろったときだけ表示・使用）
  includeComparison: true,
});

export const RESULT_CLASSIFICATION = Object.freeze({
  FIRST_TRY: 'first-try',
  RETRY_CORRECT: 'retry-correct',
  SOLUTION_VIEWED: 'solution-viewed',
});

export const RESULT_LABELS = Object.freeze({
  'first-try': '初回正解',
  'retry-correct': '再挑戦で正解',
  'solution-viewed': '解説確認',
});
