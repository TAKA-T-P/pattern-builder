/**
 * 折れ線グラフ用の集計スナップショット（間引き）。
 * - 最初の fineUntil 回は1回ごとに記録する
 * - それ以降は interval 回ごとに記録し、点が maxSnapshots を超えたら fineUntil より後の点を半分にして interval を2倍にする
 * - 各スナップショットには、その時点の基本結果ごとの累計度数を持つ（観察対象を変えても同じ履歴から求め直せる）
 * 記録していない時点を補間して、観測した結果として扱うことはしない（最後の点は、いまの累計そのもの）。
 * 100万回実験しても、保持するのは最大 maxSnapshots 点（× 基本結果の数）だけ。
 */
import { LAB_LIMITS } from './lab-config.js';

export class HistorySampler {
  constructor({ maxSnapshots = LAB_LIMITS.maxSnapshots, fineUntil = LAB_LIMITS.fineUntil } = {}) {
    this.maxSnapshots = Math.max(fineUntil + 4, maxSnapshots);
    this.fineUntil = fineUntil;
    this.reset();
  }

  reset() {
    this.snapshots = [];
    this.interval = 1;
  }

  /** 1回の実験のあとに呼ぶ（記録する時点だけ度数を写す） */
  record(trials, counts) {
    if (trials > this.fineUntil && trials % this.interval !== 0) return;
    this.snapshots.push({ trials, counts: counts.slice() });
    if (this.snapshots.length > this.maxSnapshots) this.thin();
  }

  thin() {
    this.interval *= 2;
    this.snapshots = this.snapshots.filter((s) => s.trials <= this.fineUntil || s.trials % this.interval === 0);
  }

  /**
   * 描画用の点。最後に、いまの累計（記録の間の時点でも観測した値そのもの）を加える。
   * @param {number} trials いまの累計実験回数
   * @param {number[]} counts いまの基本結果ごとの累計度数
   */
  points(trials, counts) {
    const last = this.snapshots[this.snapshots.length - 1];
    if (trials > 0 && (!last || last.trials !== trials)) return [...this.snapshots, { trials, counts }];
    return this.snapshots;
  }

  get size() {
    return this.snapshots.length;
  }
}
