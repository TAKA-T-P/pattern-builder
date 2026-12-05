/**
 * 確率実験室（PROBABILITY LAB・第7-A段階 Ver. 0.8.0）の定数。
 * 実験回数の上限・履歴の点の数・演出の長さ・実験の一覧（コイン・サイコロは実装済み、ほかの4つは第7-B段階）。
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

/** 演出の長さ（ミリ秒）。prefers-reduced-motion では短くする */
export const LAB_TIMING = Object.freeze({
  singleMs: 600,
  batchMs: 320,
  reducedMs: 120,
});

/** 確率実験室を表示する学習コース（小学6年生以上では表示しない） */
export const LAB_GRADES = Object.freeze(['junior2']);

/** 実験選択画面のカード（implemented: false は COMING SOON。開けない） */
export const LAB_EXPERIMENTS = Object.freeze([
  { id: 'lab-coin', name: 'コイン実験', icon: '🪙', desc: '表と裏の出方を調べよう！', implemented: true },
  { id: 'lab-dice', name: 'サイコロ実験', icon: '🎲', desc: '出た目や2つの目の和を調べよう！', implemented: true },
  { id: 'lab-ball', name: '玉の取り出し実験', icon: '🔴', desc: '玉の色や取り出し方を変えてみよう！', implemented: false },
  { id: 'lab-lottery', name: 'くじ引き実験', icon: '🎫', desc: '当たりが出る確率を調べよう！', implemented: false },
  { id: 'lab-janken', name: 'じゃんけん実験', icon: '✊', desc: '勝ち・負け・あいこを調べよう！', implemented: false },
  { id: 'lab-roulette', name: 'ルーレット実験', icon: '🎯', desc: '色や数字の出方を調べよう！', implemented: false },
]);

export function isLabAvailable(grade) {
  return LAB_GRADES.includes(grade);
}
