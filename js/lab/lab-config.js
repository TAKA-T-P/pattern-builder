/**
 * 確率実験室（PROBABILITY LAB・第7-A段階 Ver. 0.8.0／第7-B段階 Ver. 0.8.1）の定数。
 * 実験回数の上限・履歴の点の数・演出の長さ・実験の一覧（全6種類：コイン・サイコロ・玉・くじ・じゃんけん・ルーレット）。
 * 確率実験室の結果は保存しない（セッション中だけ）。スコア・称号・解放条件はない。
 */

export const LAB_LIMITS = Object.freeze({
  // 1つの実験セッションの累計実験回数の上限（リセットで再び実験できる）
  maxTrials: 1_000_000,
  // 画面に並べる直近の結果の数
  recentCount: 12,
  // 折れ線グラフ用の集計スナップショットの最大数（最初の fineUntil 回は1回ごと、それ以降は間引く）
  maxSnapshots: 600,
  fineUntil: 100,
  // 通常の実験ボタン（実験回数を追加する）
  batchSizes: Object.freeze([1, 10, 100, 1000]),
  // 開発者確認画面の大量実験
  developerBatchSizes: Object.freeze([100, 1000, 10000, 100000, 1000000]),
  // 大量実験を分割するときの1回の処理の回数（画面の応答性を保つ）
  chunkSize: 50000,
});

/** 演出の長さ（ミリ秒）。prefers-reduced-motion では短くする。実験ごとの1回の演出は experiment.singleMs で変えられる */
export const LAB_TIMING = Object.freeze({
  singleMs: 600,
  batchMs: 320,
  reducedMs: 120,
  // グラフの変化のアニメーション（Ver. 0.8.1 追加）：一括実験を少しずつ進めて、そのたびにグラフを描き直す
  graphFrames: 60,
  // 1回目からの変化の再生：最大のコマ数・全体の長さの目安・1コマの長さの範囲
  replayFrames: 120,
  replayMs: 6000,
  replayFrameMs: Object.freeze({ min: 40, max: 300 }),
});

/** 確率実験室を表示する学習コース（Ver. 0.8.3 から小学6年生以上でも表示する） */
export const LAB_GRADES = Object.freeze(['elementary6', 'junior2']);

/** 実験選択画面のカード（全6種類。解放条件はない）。theme は実験ごとの色（確率実験室のシアン系と合わせて使う） */
export const LAB_EXPERIMENTS = Object.freeze([
  { id: 'lab-coin', name: 'コイン実験', icon: '🪙', desc: '表と裏は本当に半分ずつ？', theme: 'gold' },
  { id: 'lab-dice', name: 'サイコロ実験', icon: '🎲', desc: 'どの結果が出やすいかな？', theme: 'blue' },
  { id: 'lab-ball', name: '玉の取り出し実験', icon: '🔴', desc: '玉を戻すと確率はどう変わる？', theme: 'red' },
  { id: 'lab-lottery', name: 'くじ引き実験', icon: '🎫', desc: '先に引く方が当たりやすい？', theme: 'orange' },
  { id: 'lab-janken', name: 'じゃんけん実験', icon: '✊', desc: '何人でじゃんけんするとあいこが多い？', theme: 'green' },
  { id: 'lab-roulette', name: 'ルーレット実験', icon: '🎯', desc: '色や数字によって確率は変わる？', theme: 'purple' },
]);

export function isLabAvailable(grade) {
  return LAB_GRADES.includes(grade);
}
