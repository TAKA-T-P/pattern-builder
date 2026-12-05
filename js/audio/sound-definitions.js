/**
 * 効果音の定義（Web Audio API で生成するオリジナルの短い音）。
 *
 * 1つの効果音は「音（トーン）」の並び。トーンは { t: 開始（秒）, d: 長さ（秒）, f: 周波数（Hz）, f2: 終わりの周波数（グライド）,
 * type: 波形, g: 効果音の中での相対音量 }。和音は同じ t のトーンを並べる（1つの効果音の構成要素として扱う）。
 *
 * - gain：効果音ごとの基本音量（指示書の相対音量。実際の出力はさらにマスター音量と余裕の係数をかける）
 * - priority：1（最高）〜5。重要な音（1〜3）を鳴らすときは、直前の操作音（4・5）を止める
 * - level：演出の強さ（1 非常に控えめ 〜 4 特別なジングル）
 *
 * 正誤を事前に知らせないように、枝の追加・マスの選択の音は、内容（正しいか）によって変えない。
 * build だけは、階層（depth）によって少し音程を上げられる（C5・D5・E5 の比）。
 */

// 音名（Hz）
export const NOTE = Object.freeze({
  C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880.0,
  C6: 1046.5, E6: 1318.51, G6: 1567.98, C7: 2093.0,
});
const { C5, E5, G5, A5, C6, E6, G6, C7 } = NOTE;

const tone = (t, d, f, extra = {}) => ({ t, d, f, type: 'sine', g: 1, ...extra });
const tri = (t, d, f, extra = {}) => tone(t, d, f, { type: 'triangle', ...extra });
/** きらめき（高い短い音を小さく） */
const sparkle = (t0, notes, step = 0.045, g = 0.22) => notes.map((f, i) => tone(t0 + i * step, 0.06, f, { g }));

export const SOUNDS = Object.freeze({
  // ---------------------------------------------------------------- 基本操作音（Level 1）
  tap: { gain: 0.25, priority: 5, level: 1, label: 'ボタン', tones: [tone(0, 0.045, 520)] },
  select: { gain: 0.30, priority: 5, level: 1, label: '選択', tones: [tri(0, 0.07, 660, { f2: 880 })] },
  deselect: { gain: 0.30, priority: 5, level: 1, label: '選択解除', tones: [tone(0, 0.07, 660, { f2: 440 })] },
  confirm: { gain: 0.30, priority: 5, level: 1, label: '決定', tones: [tri(0, 0.05, 660), tri(0.055, 0.065, 880)] },
  cancel: { gain: 0.25, priority: 5, level: 1, label: '閉じる・戻る', tones: [tone(0, 0.075, 440, { f2: 330 })] },
  input: { gain: 0.20, priority: 5, level: 1, label: '数字入力', tones: [tone(0, 0.035, 600)] },
  erase: { gain: 0.25, priority: 5, level: 1, label: '削除', tones: [tri(0, 0.09, 500, { f2: 250 })] },
  undo: { gain: 0.28, priority: 5, level: 1, label: '1つ戻す', tones: [tone(0, 0.06, 650, { f2: 450 }), tone(0.07, 0.07, 550)] },
  reset: { gain: 0.30, priority: 5, level: 1, label: 'リセット', tones: [tone(0, 0.08, 520), tri(0.1, 0.1, 390)] },

  // ---------------------------------------------------------------- 学習操作音（Level 2）
  build: { gain: 0.35, priority: 4, level: 2, label: '枝の追加', tones: [tone(0, 0.09, 500, { f2: 700 })] },
  reduce: { gain: 0.40, priority: 4, level: 2, label: '約分', tones: [tri(0, 0.06, C5), tri(0.065, 0.06, E5), tri(0.13, 0.08, G5)] },
  hint: { gain: 0.40, priority: 4, level: 2, label: 'ヒント', tones: [tone(0, 0.1, E5), tone(0.1, 0.15, G5)] },
  page: { gain: 0.28, priority: 5, level: 2, label: 'ページ', tones: [tone(0, 0.09, 450, { f2: 620 })] },

  // ---------------------------------------------------------------- 正誤判定音（Level 3）
  stepCorrect: { gain: 0.65, priority: 3, level: 3, label: 'ステップ正解', tones: [tri(0, 0.1, C5), tri(0.1, 0.2, G5)] },
  questionCorrect: {
    gain: 0.75, priority: 3, level: 3, label: '1問正解',
    tones: [tri(0, 0.08, C5), tri(0.085, 0.08, E5), tri(0.17, 0.08, G5), tri(0.255, 0.2, C6)],
  },
  incorrect: { gain: 0.40, priority: 3, level: 3, label: '不正解', tones: [tone(0, 0.09, 390), tone(0.1, 0.1, 280)] },
  softError: { gain: 0.40, priority: 3, level: 3, label: '注意', tones: [tone(0, 0.08, 440), tone(0.09, 0.09, 392)] },

  // ---------------------------------------------------------------- 達成・演出音（Level 3〜4）
  start: { gain: 0.55, priority: 4, level: 3, label: '開始', tones: [tri(0, 0.08, C5), tri(0.09, 0.08, E5), tri(0.18, 0.2, G5)] },
  lessonClear: {
    gain: 0.75, priority: 2, level: 3, label: 'レッスンクリア',
    tones: [tri(0, 0.1, C5), tri(0.1, 0.1, E5), tri(0.2, 0.1, G5), tri(0.3, 0.4, C6), tone(0.3, 0.4, G5, { g: 0.5 }), ...sparkle(0.42, [E6, G6], 0.06, 0.18)],
  },
  lessonComplete: {
    gain: 0.70, priority: 2, level: 3, label: 'レッスン完了',
    tones: [tone(0, 0.13, C5), tone(0.13, 0.13, E5), tone(0.26, 0.24, G5), tone(0.26, 0.24, C5, { g: 0.4 })],
  },
  trainingComplete: {
    gain: 0.75, priority: 2, level: 3, label: 'トレーニング完了',
    tones: [tri(0, 0.1, C5), tri(0.1, 0.1, E5), tri(0.2, 0.1, G5), tri(0.3, 0.1, E5), tri(0.42, 0.38, C6), tone(0.42, 0.38, G5, { g: 0.45 })],
  },
  perfect: {
    gain: 1.0, priority: 1, level: 4, label: 'パーフェクト',
    tones: [
      tri(0, 0.09, C5), tri(0.09, 0.09, E5), tri(0.18, 0.09, G5), tri(0.27, 0.09, C6), tri(0.36, 0.12, E6),
      // 最後に短いメジャーコード（C6・E6・G6）
      tri(0.52, 0.62, C6, { g: 0.6 }), tone(0.52, 0.62, E6, { g: 0.45 }), tone(0.52, 0.62, G6, { g: 0.35 }),
      ...sparkle(0.62, [G6, C7, G6, C7], 0.07, 0.14),
    ],
  },
  newRecord: {
    gain: 0.85, priority: 1, level: 4, label: '自己ベスト',
    tones: [tone(0, 0.07, G5), tone(0.075, 0.07, A5), tone(0.15, 0.07, C6), tone(0.225, 0.22, E6), ...sparkle(0.3, [G6, C7], 0.07, 0.16)],
  },
  titleUnlock: {
    gain: 0.85, priority: 1, level: 4, label: '称号獲得',
    tones: [
      tri(0, 0.1, E5), tri(0.1, 0.1, G5), tri(0.2, 0.1, C6), tri(0.3, 0.1, E6), tri(0.4, 0.45, G6, { g: 0.7 }),
      tone(0.4, 0.45, C6, { g: 0.4 }), tone(0.4, 0.45, E6, { g: 0.3 }), ...sparkle(0.5, [C7, G6, C7], 0.08, 0.12),
    ],
  },

  // ---------------------------------------------------------------- 段位認定（Ver. 0.6.0）
  countdown: { gain: 0.40, priority: 4, level: 2, label: 'カウントダウン', tones: [tri(0, 0.08, 660)] },
  timeTick: { gain: 0.22, priority: 5, level: 1, label: '残り時間', tones: [tone(0, 0.05, 880)] },
  levelUp: { gain: 0.50, priority: 3, level: 3, label: 'レベルアップ', tones: [tri(0, 0.16, G5, { f2: C6 }), tri(0.16, 0.12, E6)] },
  rankUp: {
    gain: 0.70, priority: 2, level: 3, label: '昇級・昇段',
    tones: [tri(0, 0.07, E5), tri(0.075, 0.07, G5), tri(0.15, 0.22, C6), tone(0.15, 0.22, G5, { g: 0.4 })],
  },
  lastChance: { gain: 0.60, priority: 2, level: 3, label: 'LAST CHANCE!', tones: [tri(0, 0.09, G5), tri(0.1, 0.09, E5), tri(0.2, 0.18, G5)] },
  finish: {
    gain: 0.70, priority: 2, level: 3, label: 'FINISH!',
    tones: [tri(0, 0.12, C6), tri(0.13, 0.4, G5), tone(0.13, 0.4, C5, { g: 0.45 }), tone(0.13, 0.4, E5, { g: 0.35 })],
  },
  master: {
    gain: 1.0, priority: 1, level: 4, label: '皆伝',
    tones: [
      tri(0, 0.1, G5), tri(0.1, 0.1, C6), tri(0.2, 0.1, E6), tri(0.3, 0.14, G6),
      tri(0.48, 0.18, E6), tri(0.66, 0.6, C6, { g: 0.7 }), tone(0.66, 0.6, E6, { g: 0.45 }), tone(0.66, 0.6, G6, { g: 0.35 }),
      ...sparkle(0.8, [C7, G6, C7, G6], 0.08, 0.12),
    ],
  },

  // ---------------------------------------------------------------- パターン・クエスト（Ver. 0.7.0）
  // バトルの音も、柔らかい波形・短い音にする（BGM は使わない）。ダメージの音は怖くしすぎない
  questStart: { gain: 0.55, priority: 3, level: 3, label: 'バトル開始', tones: [tri(0, 0.07, G5), tri(0.08, 0.07, C6), tri(0.16, 0.18, E6)] },
  enemyAppear: { gain: 0.45, priority: 3, level: 2, label: 'モンスター出現', tones: [tone(0, 0.12, 330, { f2: 440 }), tri(0.13, 0.16, 523.25)] },
  bossAppear: {
    gain: 0.60, priority: 2, level: 3, label: 'ボス出現',
    tones: [tri(0, 0.16, 262, { f2: 294 }), tri(0.18, 0.16, 330, { f2: 349 }), tri(0.36, 0.34, 392), tone(0.36, 0.34, 262, { g: 0.45 })],
  },
  questHit: { gain: 0.65, priority: 3, level: 3, label: '攻撃', tones: [tri(0, 0.05, E5), tri(0.05, 0.05, G5), tri(0.1, 0.16, C6, { f2: E6 })] },
  questDamage: { gain: 0.42, priority: 3, level: 3, label: 'ダメージ', tones: [tone(0, 0.08, 440, { f2: 330 }), tone(0.1, 0.12, 294, { f2: 262 })] },
  lastHeart: { gain: 0.45, priority: 2, level: 3, label: 'あと1つ', tones: [tri(0, 0.1, E5), tri(0.14, 0.1, E5), tri(0.28, 0.16, G5)] },
  enemyDefeat: {
    gain: 0.75, priority: 2, level: 3, label: 'モンスター撃破',
    tones: [tri(0, 0.07, C6), tri(0.07, 0.07, G5), tri(0.14, 0.07, E5), tri(0.24, 0.3, C6), tone(0.24, 0.3, E6, { g: 0.4 }), ...sparkle(0.36, [G6, C7], 0.06, 0.15)],
  },
  bossDefeat: {
    gain: 0.95, priority: 1, level: 4, label: 'ボス撃破',
    tones: [
      tri(0, 0.09, G5), tri(0.09, 0.09, C6), tri(0.18, 0.09, E6), tri(0.27, 0.12, G6),
      tri(0.42, 0.12, E6), tri(0.56, 0.6, C6, { g: 0.7 }), tone(0.56, 0.6, E6, { g: 0.45 }), tone(0.56, 0.6, G6, { g: 0.35 }),
      ...sparkle(0.7, [C7, G6, C7], 0.08, 0.12),
    ],
  },
  questStar: { gain: 0.45, priority: 3, level: 2, label: 'スター', tones: [tone(0, 0.08, E6), tone(0.05, 0.1, G6, { g: 0.5 })] },
  questBest: {
    gain: 0.75, priority: 2, level: 3, label: '最高記録の更新',
    tones: [tone(0, 0.07, C6), tone(0.075, 0.07, E6), tone(0.15, 0.22, G6), ...sparkle(0.24, [C7, G6], 0.07, 0.14)],
  },
  stageUnlock: { gain: 0.55, priority: 2, level: 3, label: 'ステージ解放', tones: [tri(0, 0.08, G5), tri(0.09, 0.08, A5), tri(0.18, 0.24, E6)] },
  worldClear: {
    gain: 0.95, priority: 1, level: 4, label: 'ワールドクリア',
    tones: [
      tri(0, 0.1, C5), tri(0.1, 0.1, E5), tri(0.2, 0.1, G5), tri(0.3, 0.1, C6), tri(0.4, 0.1, E6),
      tri(0.55, 0.62, G6, { g: 0.6 }), tone(0.55, 0.62, C6, { g: 0.5 }), tone(0.55, 0.62, E6, { g: 0.4 }),
      ...sparkle(0.68, [C7, G6, C7], 0.08, 0.12),
    ],
  },
  questFail: { gain: 0.45, priority: 2, level: 3, label: 'クエスト失敗', tones: [tri(0, 0.14, G5), tri(0.16, 0.14, E5), tri(0.32, 0.3, C5)] },

  // ---------------------------------------------------------------- 全ワールド・モンスター図鑑（Ver. 0.7.4）
  // 達成が重なったときは、結果画面でいちばん大きな達成の音を1つだけ鳴らす（quest-flow.js の resultSound）
  monsterNew: {
    gain: 0.55, priority: 2, level: 3, label: '図鑑登録',
    tones: [tri(0, 0.07, G5), tri(0.08, 0.07, C6), tri(0.16, 0.2, E6), ...sparkle(0.24, [G6, C7], 0.06, 0.14)],
  },
  collectionComplete: {
    gain: 0.85, priority: 1, level: 4, label: '図鑑完成',
    tones: [
      tri(0, 0.09, E5), tri(0.09, 0.09, G5), tri(0.18, 0.09, C6), tri(0.27, 0.09, E6), tri(0.36, 0.09, G6),
      tri(0.5, 0.5, E6, { g: 0.6 }), tone(0.5, 0.5, C6, { g: 0.45 }), tone(0.5, 0.5, G6, { g: 0.3 }),
      ...sparkle(0.6, [C7, G6, C7], 0.07, 0.12),
    ],
  },
  chapterClear: {
    gain: 0.95, priority: 1, level: 4, label: 'チャプタークリア',
    tones: [
      tri(0, 0.12, C5), tri(0.12, 0.12, E5), tri(0.24, 0.12, G5), tri(0.36, 0.3, C6),
      tri(0.7, 0.1, A5), tri(0.8, 0.1, C6), tri(0.9, 0.1, E6),
      tri(1.02, 0.7, G6, { g: 0.6 }), tone(1.02, 0.7, C6, { g: 0.5 }), tone(1.02, 0.7, E6, { g: 0.4 }),
      ...sparkle(1.12, [C7, G6, C7], 0.08, 0.12),
    ],
  },
  allWorldClear: {
    gain: 1.0, priority: 1, level: 4, label: '全ワールド攻略',
    tones: [
      tri(0, 0.1, G5), tri(0.1, 0.1, C6), tri(0.2, 0.1, E6), tri(0.3, 0.3, G6),
      tri(0.64, 0.1, E6), tri(0.74, 0.1, G6), tri(0.84, 0.1, C7, { g: 0.6 }),
      tri(1.0, 0.8, C6, { g: 0.7 }), tone(1.0, 0.8, E6, { g: 0.5 }), tone(1.0, 0.8, G6, { g: 0.4 }), tone(1.0, 0.8, C5, { g: 0.4 }),
      ...sparkle(1.1, [C7, G6, C7, G6, C7], 0.08, 0.12),
    ],
  },
  perfectQuest: {
    gain: 1.0, priority: 1, level: 4, label: '全ステージ完全攻略',
    tones: [
      tri(0, 0.09, C5), tri(0.09, 0.09, E5), tri(0.18, 0.09, G5), tri(0.27, 0.09, C6), tri(0.36, 0.09, E6), tri(0.45, 0.24, G6),
      tri(0.74, 0.12, E6), tri(0.86, 0.12, G6), tri(0.98, 0.16, C7, { g: 0.6 }),
      tri(1.18, 1.0, C6, { g: 0.7 }), tone(1.18, 1.0, E6, { g: 0.5 }), tone(1.18, 1.0, G6, { g: 0.45 }), tone(1.18, 1.0, C5, { g: 0.4 }),
      ...sparkle(1.25, [C7, G6, C7, G6, C7, G6], 0.09, 0.12),
    ],
  },

  // ---------------------------------------------------------------- 確率実験室（Ver. 0.8.0）
  // 特定の結果を「当たり」として扱う音・不正解の音はない。一括実験では開始と完了の2回だけ鳴らす
  labCoinToss: { gain: 0.28, priority: 4, level: 2, label: 'コインを投げる', tones: [tri(0, 0.05, 1800, { g: 0.6 }), tri(0.05, 0.05, 2200, { g: 0.4 }), tri(0.11, 0.05, 1900, { g: 0.3 })] },
  labCoinLand: { gain: 0.30, priority: 4, level: 2, label: 'コインの着地', tones: [tri(0, 0.06, 1500), tone(0.07, 0.08, 1200, { g: 0.5 })] },
  labDiceRoll: { gain: 0.26, priority: 4, level: 2, label: 'サイコロを振る', tones: [tone(0, 0.04, 300), tone(0.07, 0.04, 360), tone(0.14, 0.04, 320), tone(0.21, 0.04, 380)] },
  labDiceLand: { gain: 0.30, priority: 4, level: 2, label: 'サイコロが止まる', tones: [tone(0, 0.06, 420), tone(0.08, 0.08, 330, { g: 0.6 })] },
  labBatch: { gain: 0.22, priority: 4, level: 1, label: '一括実験', tones: [tone(0, 0.12, 440, { f2: 660 })] },
  labBatchDone: { gain: 0.32, priority: 4, level: 2, label: '一括実験の完了', tones: [tri(0, 0.06, E5), tri(0.07, 0.1, G5)] },

  // ---------------------------------------------------------------- 確率実験室：玉・くじ・じゃんけん・ルーレット（Ver. 0.8.1）
  // 当たり・はずれ、勝ち・負けで音を変えない（景品の獲得や不正解のように扱わない）。比較実験でも1組だけ鳴らす
  labBallDraw: { gain: 0.28, priority: 4, level: 2, label: '玉を取り出す', tones: [tri(0, 0.05, 700, { f2: 1050 }), tone(0.05, 0.04, 900, { g: 0.4 })] },
  labBallReturn: { gain: 0.24, priority: 4, level: 2, label: '玉を袋に戻す', tones: [tone(0, 0.06, 620, { f2: 360 }), tone(0.07, 0.05, 300, { g: 0.5 })] },
  labLotShuffle: { gain: 0.22, priority: 4, level: 2, label: 'くじを混ぜる', tones: [tone(0, 0.03, 1300, { g: 0.5 }), tone(0.05, 0.03, 1100, { g: 0.5 }), tone(0.1, 0.03, 1250, { g: 0.5 }), tone(0.15, 0.03, 1050, { g: 0.4 })] },
  labLotDraw: { gain: 0.24, priority: 4, level: 2, label: 'くじを引く', tones: [tone(0, 0.07, 1400, { f2: 900, g: 0.6 })] },
  labJankenStart: { gain: 0.26, priority: 4, level: 2, label: 'じゃんけん', tones: [tri(0, 0.07, E5), tri(0.12, 0.07, E5), tri(0.24, 0.07, G5)] },
  labJankenShow: { gain: 0.30, priority: 4, level: 2, label: '手を出す', tones: [tri(0, 0.1, C5, { f2: G5 })] },
  labRouletteSpin: { gain: 0.18, priority: 4, level: 2, label: 'ルーレットが回る', tones: [tone(0, 0.03, 900), tone(0.09, 0.03, 900), tone(0.2, 0.03, 900), tone(0.34, 0.03, 900), tone(0.52, 0.03, 900, { g: 0.6 })] },
  labRouletteStop: { gain: 0.28, priority: 4, level: 2, label: 'ルーレットが止まる', tones: [tri(0, 0.05, 880), tone(0.06, 0.08, 660, { g: 0.5 })] },
});

export const SOUND_IDS = Object.freeze(Object.keys(SOUNDS));

/** 設定画面の試聴の選択肢 */
export const PREVIEW_SOUNDS = Object.freeze([
  { id: 'tap', label: '操作音' },
  { id: 'questionCorrect', label: '正解音' },
  { id: 'incorrect', label: '不正解音' },
  { id: 'lessonClear', label: 'クリア音' },
  { id: 'perfect', label: 'パーフェクト音' },
  { id: 'titleUnlock', label: '称号獲得音' },
]);

/** 枝の追加音の階層ごとの音程の比（第1階層 C5・第2階層 D5・第3階層 E5 の比） */
export const BUILD_DEPTH_RATIO = Object.freeze([1, 587.33 / 523.25, 659.25 / 523.25]);

/** 効果音の長さ（秒）。tempo（1 より小さいと速く短く）を反映 */
export function soundDuration(id, tempo = 1) {
  const def = SOUNDS[id];
  if (!def) return 0;
  return Math.max(...def.tones.map((x) => (x.t + x.d) * tempo));
}
