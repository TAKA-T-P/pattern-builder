/**
 * 確率実験室：グラフの変化を見せるための計算（Ver. 0.8.1 追加。DOM に依存しない）。
 *
 * - グラフのアニメーション：一括実験（10回・100回・1,000回）を少しずつ実際に行い、そのたびにグラフを描き直す。
 *   batchPlan は「何回ずつ進めるか」の分け方だけを決める（結果は各回で乱数により決まり、調整はしない）
 * - 1回目からの変化：折れ線グラフ用の履歴（history-sampler.js。各時点の基本結果ごとの累計度数）を順に見せる。
 *   記録していない時点を補間して作ることはしない（最初の100回は1回ごと、それ以降は記録した時点だけ）
 */

/** 一括実験をアニメーションで見せるときの全体の長さ（ミリ秒） */
/**
 * グラフの変化をアニメーションで見せるか（Ver. 0.8.1 追加。Ver. 0.8.3 で比較実験と共有するためにここへ移した）。
 * 確率実験室の中では実験を変えても引き継ぐ（保存はしない。初期はオン）
 */
export const graphPrefs = { animate: true };

export function graphDuration(count) {
  if (count <= 10) return 1000;
  if (count <= 100) return 2000;
  return 3000;
}

/**
 * count 回を frames 回以下に分ける（なるべく同じ回数ずつ。合計は必ず count）。
 * @returns {number[]} 1コマごとに行う実験回数（すべて1以上）
 */
export function batchPlan(count, frames) {
  const n = Math.max(0, Math.floor(count));
  const f = Math.max(1, Math.min(n, Math.floor(frames)));
  if (n === 0) return [];
  const plan = [];
  for (let i = 0; i < f; i += 1) plan.push(Math.floor(((i + 1) * n) / f) - Math.floor((i * n) / f));
  return plan;
}

/**
 * 1回目からの変化を見せるコマ（履歴の時点）。履歴の点が多いときは、最初と最後を含めて等間隔に選ぶ。
 * @returns {{ trials: number, counts: number[] }[]}
 */
export function replayFrames(session, maxFrames) {
  const points = session.sampler.points(session.totalTrials, session.counts).filter((p) => p.trials > 0);
  const max = Math.max(2, Math.floor(maxFrames));
  if (points.length <= max) return points;
  const picked = [];
  let prev = -1;
  for (let i = 0; i < max; i += 1) {
    const index = Math.round((i * (points.length - 1)) / (max - 1));
    if (index !== prev) picked.push(points[index]);
    prev = index;
  }
  return picked;
}

/** 1コマの長さ（コマ数が少ないときは1コマを長く、多いときは短くして、全体を同じくらいの長さにする） */
export function replayFrameMs(frameCount, totalMs, range) {
  const ms = totalMs / Math.max(1, frameCount);
  return Math.round(Math.min(range.max, Math.max(range.min, ms)));
}

/**
 * ある時点（コマ）の実験結果として集計するための読み取り専用の見方。
 * 実験条件・観察する分類と条件・理論値の表示はいまのセッションのまま、度数・実験回数・履歴だけをその時点にする。
 * （集計の関数 distributionStats・targetStats・lineSeries をそのまま使える）
 */
export function sessionAt(session, frame) {
  const view = Object.create(session);
  view.counts = frame.counts;
  view.totalTrials = frame.trials;
  const points = session.sampler.points(session.totalTrials, session.counts).filter((p) => p.trials <= frame.trials);
  view.sampler = { points: () => points };
  return view;
}
