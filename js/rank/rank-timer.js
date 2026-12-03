/**
 * 段位認定のタイマー（DOM に依存しない。時刻は呼び出し側が performance.now() などで渡す）。
 *
 * setInterval で 1 ずつ減らすのではなく、開始時刻からの経過時間で残り時間を計算する（描画の遅れで誤差が出ない）。
 * 表示の更新（画面側の requestAnimationFrame / setInterval）と、実際の時間の判定（この時計）は分けている。
 *
 * 通常時間とロスタイムは1本の時計で表す：
 *   通常時間の残り   = normalMs − 経過 − ペナルティ
 *   ロスタイムの残り = 通常時間の残り ＋ overtimeMs
 * そのため、通常時間の残り1秒で不正解（−3秒）なら、通常時間を2秒超過し、ロスタイムは13秒から始まる。
 *
 * 一時停止（pause / resume）は、問題の準備などの技術的な待ち時間だけに使う（生徒の操作では止めない）。
 * タブを切り替えても止めない（戻ったときに経過時間から計算し直す）。
 */
export class RankClock {
  constructor({ normalMs, overtimeMs }) {
    this.normalMs = normalMs;
    this.overtimeMs = overtimeMs;
    this.startedAt = null;
    this.penaltyMs = 0;
    this.pausedMs = 0;
    this.pausedAt = null;
    this.stoppedAt = null;
  }

  get started() {
    return this.startedAt !== null;
  }

  start(now) {
    if (this.startedAt === null) this.startedAt = now;
  }

  /** 技術的な待ち時間の開始（問題の準備など） */
  pause(now) {
    if (this.started && this.pausedAt === null && this.stoppedAt === null) this.pausedAt = now;
  }

  resume(now) {
    if (this.pausedAt !== null) {
      this.pausedMs += Math.max(0, now - this.pausedAt);
      this.pausedAt = null;
    }
  }

  /** 終了（これ以降、時間は進まない） */
  stop(now) {
    if (this.stoppedAt === null) {
      this.resume(now);
      this.stoppedAt = now;
    }
  }

  addPenalty(ms) {
    this.penaltyMs += ms;
  }

  /** 開始からの経過時間（技術的な待ち時間を除く） */
  elapsed(now) {
    if (!this.started) return 0;
    const t = this.stoppedAt ?? now;
    const pausing = this.pausedAt !== null ? Math.max(0, t - this.pausedAt) : 0;
    return Math.max(0, t - this.startedAt - this.pausedMs - pausing);
  }

  /** 通常時間の残り（負の数にもなる。表示では 0 未満を出さない） */
  normalRemaining(now) {
    return this.normalMs - this.elapsed(now) - this.penaltyMs;
  }

  overtimeRemaining(now) {
    return this.normalRemaining(now) + this.overtimeMs;
  }
}

/** 残り時間の表示（mm:ss。負の数は出さない。秒は切り上げ：残り0.4秒なら 00:01） */
export function formatClock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}
