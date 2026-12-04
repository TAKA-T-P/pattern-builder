/**
 * パターン・クエスト（第6-B段階）の定数。DOM には依存しない。
 *
 * ワールド・ステージ・敵キャラクターの定義は data/quest-*.json に置く（画面の処理には書かない）。
 * ここには、ミッションの種類・バトルの初期値・スターの条件・保存データのキーなど、データ全体で共通の決まりだけを置く。
 */

export const QUEST_DATA_FILES = Object.freeze({
  worlds: 'data/quest-worlds.json',
  stages: 'data/quest-stages.json',
  enemies: 'data/quest-enemies.json',
});

/** 学習記録での学習モード（トレーニングなどの playMode とは別に集計する） */
export const QUEST_PLAY_MODE = 'quest';

/**
 * ミッションの種類。
 *   kind: 'run'   … 既存の QuestionRun・PlayScreen（樹形図・表・テンキー・分数の入力・正誤判定・ヒント）で解く
 *         'judge' … 段位認定の3択（rank-question-generator.js）で解く
 *   phases … 元の問題のどのステップを使うか（quest-missions.js の missionStepRange が解釈する）
 *   pair   … 1つの出題定義から2問（並べ方と組み合わせ方の比較問題）を作る
 */
export const MISSIONS = Object.freeze({
  build: Object.freeze({
    id: 'build', kind: 'run', label: 'ビルドミッション', english: 'BUILD MISSION', verb: 'つくる！', icon: '🔨',
    description: '樹形図・表を完成させる',
  }),
  search: Object.freeze({
    id: 'search', kind: 'run', label: 'サーチミッション', english: 'SEARCH MISSION', verb: 'さがす！', icon: '🔍',
    description: '完成した図から、条件に合う場合をすべて選ぶ',
  }),
  judge: Object.freeze({
    id: 'judge', kind: 'judge', label: 'ジャッジミッション', english: 'JUDGE MISSION', verb: 'みきわめる！', icon: '⚖️',
    description: '正しい樹形図・表を3つの中から選ぶ',
  }),
  answer: Object.freeze({
    id: 'answer', kind: 'run', label: 'アンサーミッション', english: 'ANSWER MISSION', verb: 'かぞえる！／もとめる！', icon: '🔢',
    description: '完成した図から、場合の数・確率を求める',
  }),
  'full-build': Object.freeze({
    id: 'full-build', kind: 'run', label: 'フルビルドミッション', english: 'FULL BUILD MISSION', verb: 'すべての力を使おう！', icon: '🏗️',
    description: 'つくる・さがす・かぞえる（もとめる）を順に行う',
  }),
  'judge-answer': Object.freeze({
    id: 'judge-answer', kind: 'judge', label: 'ジャッジ＆アンサー', english: 'JUDGE & ANSWER MISSION', verb: 'みきわめて、もとめる！', icon: '🎯',
    description: '正しい図を選んでから、場合の数・確率を求める',
  }),
  reverse: Object.freeze({
    id: 'reverse', kind: 'run', label: 'リバースミッション', english: 'REVERSE MISSION', verb: '反対の場合を考えよう！', icon: '🔄',
    description: '反対の場合を使って確率を求める（中学2年生以上）',
  }),
  comparison: Object.freeze({
    id: 'comparison', kind: 'run', pair: true, label: 'コンビネーションミッション', english: 'COMBINATION MISSION', verb: '順番を区別する？', icon: '🤝',
    description: '並べ方と組み合わせ方を2問続けてくらべる',
  }),
});

export const MISSION_IDS = Object.freeze(Object.keys(MISSIONS));

/** ステージの見出しに出すミッション名（複数のミッションを組み合わせたステージは「総合」） */
export const MIXED_MISSION = Object.freeze({
  id: 'mixed', label: '総合ミッション', english: 'MIXED MISSION', verb: 'これまでの力を使おう！', icon: '⭐',
});

/** バトルの初期値（ステージのデータで playerHp を指定しないとき） */
export const QUEST_DEFAULTS = Object.freeze({
  playerHp: 3,
  maxPlayerHp: 10,
  // 1ステージの問題数の上限（敵のHPの上限）
  maxQuestions: 10,
});

/** スターの数（初期HPが変わっても、誤答の回数とヒントの有無で決める） */
export const STAR_RULES = Object.freeze({
  max: 3,
  // 誤答0回・ヒントなし：★3、誤答1回・ヒントなし：★2、それ以外のクリア：★1、失敗・途中終了：0
  threeStarsMaxWrong: 0,
  twoStarsMaxWrong: 1,
});

/** 問題の生成の上限（無限ループにしない） */
export const QUEST_GENERATION = Object.freeze({
  // 1つの出題定義で、同じテンプレートを作り直す回数
  attemptsPerDefinition: 24,
  // 題材（テーマ）がステージ内でかぶらないように作り直す回数（かぶっても出題はできる）
  themeRetries: 4,
});

/** 演出の長さ（ミリ秒）。prefers-reduced-motion では短くする */
export const QUEST_TIMING = Object.freeze({
  introMs: 1000,
  bossIntroMs: 1500,
  reducedIntroMs: 400,
});

export const QUEST_STATUS = Object.freeze({
  PREPARING: 'preparing',
  INTRO: 'intro',
  PLAYING: 'playing',
  TRANSITIONING: 'transitioning',
  CLEARED: 'cleared',
  FAILED: 'failed',
  ABANDONED: 'abandoned',
  REVIEW: 'review',
});

/** 問題ごとの結果の印（結果画面・ふりかえり） */
export const QUEST_RESULT = Object.freeze({
  FIRST_TRY: 'first-try',
  RETRY: 'retry-correct',
  INCOMPLETE: 'incomplete',
  NOT_REACHED: 'not-reached',
});

export const QUEST_RESULT_MARKS = Object.freeze({
  'first-try': '◎', 'retry-correct': '○', incomplete: '△', 'not-reached': '―',
});

export const QUEST_RESULT_LABELS = Object.freeze({
  'first-try': '初回正解でクリア', 'retry-correct': '誤答後にクリア', incomplete: 'ハートがなくなり未完了', 'not-reached': '未挑戦',
});

/** ふりかえりで、苦手そうな内容からすすめるレッスン（WORLD 01：メニュー・服装） */
export const QUEST_LESSON_HINTS = Object.freeze([
  { id: 'tree-basic', lessonId: 'lesson-01', label: '樹形図の基本' },
  { id: 'tree-build', lessonId: 'lesson-02', label: '樹形図の作成' },
  { id: 'table', lessonId: 'lesson-03', label: '表を使った整理' },
  { id: 'missing', lessonId: 'lesson-04', label: 'もれ・重なり' },
  { id: 'condition', lessonId: 'lesson-06', label: '条件に合う場合の選択' },
]);
