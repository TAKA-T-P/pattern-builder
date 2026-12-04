/**
 * アプリ全体の設定値・定数。
 * 数値の上限などは今後の問題追加に合わせてここで調整する。
 */

export const APP_INFO = Object.freeze({
  name: 'パターン・ビルダー',
  subtitle: '場合の数と確率',
  english: 'PATTERN BUILDER',
  catchCopy: 'つくる！ さがす！ かぞえる！ もとめる！',
  version: '0.7.5',
  credit: '©2026 T.TAKEMOTO / KEC Glows',
});

export const QUESTION_FILES = Object.freeze({
  tree: 'data/tree-questions.json',
  table: 'data/table-questions.json',
  probability: 'data/probability-questions.json',
});

/** 学年・カテゴリの定義と、問題の自動生成で使う素材 */
export const DATA_FILES = Object.freeze({
  categories: 'data/categories.json',
  itemPools: 'data/item-pools.json',
  // 第5段階：パーフェクトチャレンジのコースと称号
  challengeCourses: 'data/challenge-courses.json',
  challengeTitles: 'data/challenge-titles.json',
});

/** 学習モード（成績の集計で区別する。出題形式の mode とは別） */
export const PLAY_MODES = Object.freeze({
  TRAINING: 'training',
  CHALLENGE: 'perfect-challenge',
  REVIEW: 'review',
  LESSON: 'lesson',
  // 開発者確認画面の試し解き（学習記録には一切反映しない）
  DEVELOPER: 'developer-preview',
});

/**
 * 開発者確認画面の試し解き・レッスンプレビューで使う実行コンテキスト。
 * 学習記録への反映は、画面の「DEV MODE」表示ではなく、この属性（セッションの persistResults など）で判断する。
 */
export const DEVELOPER_SESSION = Object.freeze({
  playMode: 'developer-preview',
  isDeveloperMode: true,
  persistResults: false,
  recordStatistics: false,
  recordLessonProgress: false,
  unlockAchievements: false,
});

/** 開発者確認画面（隠し操作・一覧の件数・生成数・検証回数） */
export const DEVELOPER = Object.freeze({
  // タイトル画面の著作権表示を、前回のタップから intervalMs 以内に requiredTaps 回続けてタップすると開く
  requiredTaps: 7,
  intervalMs: 2000,
  pageSize: 20,
  generationCounts: Object.freeze([1, 5, 10, 20]),
  validationRuns: Object.freeze([1, 5, 10, 50]),
  comparisonCounts: Object.freeze([1, 5, 10]),
});

export const PLAY_MODE_LABELS = Object.freeze({
  training: 'トレーニング',
  'perfect-challenge': 'チャレンジ',
  review: '復習',
  lesson: 'レッスン',
  rank: '段位認定',
  quest: 'パターン・クエスト',
});

/** 習熟度の目安（学習記録のカテゴリ別分析）。出題数が minQuestions 未満のときは得意・苦手を判断しない */
export const MASTERY = Object.freeze({
  minQuestions: 5,
  levels: Object.freeze([
    { id: 'strong', label: '得意', minRate: 90 },
    { id: 'good', label: '順調', minRate: 75 },
    { id: 'practice', label: '練習しよう', minRate: 50 },
    { id: 'review', label: '復習しよう', minRate: 0 },
  ]),
  // 「気をつけたいポイント」：異なる3問以上で同じ種類の誤りがあったとき
  weakErrorQuestions: 3,
  // 最近の成長：最近の10問とその前の10問をくらべる
  growthWindow: 10,
});

/** 保存データの上限（肥大化を防ぐ） */
export const SAVE_LIMITS = Object.freeze({
  recentSessions: 100,
  recentQuestions: 200,
  dailyDays: 365,
  processedIds: 300,
  // 引継ぎコードの読み込みの上限
  maxCodeChars: 256 * 1024,
  maxJsonBytes: 1024 * 1024,
});

/** 問題の自動生成・出題の設定 */
export const GENERATION = Object.freeze({
  // 自動生成に対応したカテゴリで固定問題を出題する割合（残りは自動生成）
  fixedRatio: 0.2,
  // 出題可能数を数えるときの乱数のシード（同じ設定なら同じ結果になるように固定）
  availabilitySeed: 20260201,
});

/** タイトル画面で選ぶ学習コース（小学6年生以上：場合の数だけ／中学2年生以上：場合の数と確率） */
export const TITLE_COURSES = Object.freeze([
  { id: 'elementary6', label: '小学6年生以上', subtitle: '場合の数', steps: ['つくる！', 'さがす！', 'かぞえる！'] },
  { id: 'junior2', label: '中学2年生以上', subtitle: '場合の数と確率', steps: ['つくる！', 'さがす！', 'かぞえる！', 'もとめる！'] },
]);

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
  // 第3段階：確率
  CHOOSE_COMPLEMENT: 'choose-complement-condition', // 反対の場合の条件を選ぶ（表示は「さがす」）
  CALCULATE_PROBABILITY: 'calculate-probability', // 確率を分数で求める（もとめる）
  CALCULATE_COMPLEMENT: 'calculate-complement', // 1 から反対の場合の確率を引く（もとめる）
});

/** 確率を答えるステップ（分数の入力パネルを使う） */
export const PROBABILITY_STEPS = Object.freeze(['calculate-probability', 'calculate-complement']);

/** 学習内容（場合の数／確率／ミックス） */
export const LEARNING_CONTENTS = Object.freeze({
  counting: { id: 'counting', label: '場合の数', icon: '🔢', description: '何通りあるかを求める' },
  probability: { id: 'probability', label: '確率', icon: '🎯', description: '場合の数から確率を求める' },
  mix: { id: 'mix', label: 'ミックス', icon: '🔀', description: '場合の数と確率の両方' },
});

/** 学習コースごとに選べる学習内容と初期値（小学6年生は場合の数だけ） */
export const LEARNING_CONTENTS_BY_GRADE = Object.freeze({
  elementary6: { options: ['counting'], default: 'counting' },
  junior2: { options: ['counting', 'probability', 'mix'], default: 'probability' },
  all: { options: ['counting', 'probability', 'mix'], default: 'mix' },
});

/** 問題の学習内容（省略時は場合の数） */
export function learningContentOf(question) {
  return question?.learningContent ?? 'counting';
}

export const STEP_STATUS = Object.freeze({
  ANSWERING: 'answering',
  INCORRECT: 'incorrect',
  CORRECT: 'correct',
  REVEALED: 'revealed',
});

/** 出題形式ごとに使用できるステップ */
export const STEP_TYPES_BY_QUESTION_TYPE = Object.freeze({
  tree: [STEP_TYPES.BUILD_TREE, STEP_TYPES.SELECT_OUTCOMES, STEP_TYPES.COUNT_OUTCOMES,
    STEP_TYPES.CHOOSE_COMPLEMENT, STEP_TYPES.CALCULATE_PROBABILITY, STEP_TYPES.CALCULATE_COMPLEMENT],
  table: [STEP_TYPES.FILL_TABLE, STEP_TYPES.MARK_VALID_CELLS, STEP_TYPES.SELECT_CELLS, STEP_TYPES.COUNT_OUTCOMES,
    STEP_TYPES.CHOOSE_COMPLEMENT, STEP_TYPES.CALCULATE_PROBABILITY, STEP_TYPES.CALCULATE_COMPLEMENT],
});

/** 学習ステップ（つくる・さがす・かぞえる・もとめる）と内部ステップの対応 */
export const LEARNING_PHASES = Object.freeze([
  { id: 'build', label: 'つくる', steps: [STEP_TYPES.BUILD_TREE, STEP_TYPES.FILL_TABLE, STEP_TYPES.MARK_VALID_CELLS] },
  { id: 'search', label: 'さがす', steps: [STEP_TYPES.SELECT_OUTCOMES, STEP_TYPES.SELECT_CELLS, STEP_TYPES.CHOOSE_COMPLEMENT] },
  { id: 'count', label: 'かぞえる', steps: [STEP_TYPES.COUNT_OUTCOMES] },
  { id: 'solve', label: 'もとめる', steps: [STEP_TYPES.CALCULATE_PROBABILITY, STEP_TYPES.CALCULATE_COMPLEMENT] },
]);

export const TREE_LIMITS = Object.freeze({
  // 樹形図の完成結果数（正しい結果の数）の上限。3人のじゃんけん（3×3×3＝27通り）まで
  maxOutcomes: 27,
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
  // 学習内容（counting：場合の数／probability：確率／mix）。学習コースを変えると、そのコースの初期値になる
  learningContent: 'counting',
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
