/**
 * 確率実験室の実験セッション（1つの実験画面の状態。保存しない）。
 *
 * - 基本結果ごとの累計度数（counts）を正本にする。和・差・積などの分類・観察対象の度数は、ここから求め直す
 * - 各試行は実際に乱数で決める（理論値に近づけるような調整はしない）。乱数は外から受け取る（通常は毎回新しいシード）
 * - 実験ボタンを押すたびに、これまでの結果に加算する。累計の上限は LAB_LIMITS.maxTrials（100万回）
 * - 1回ごとの結果をすべて保持しない（直近の結果・連続出現・間引いた履歴だけ）
 * - 状態：idle（操作できる）/ running（実験の処理中）/ animating（演出中）/ disposed（画面を閉じた）
 */
import { LAB_LIMITS } from './lab-config.js';
import { HistorySampler } from './history-sampler.js';
import { resolveTarget } from './lab-theory.js';

export class LabSession {
  /**
   * @param {object} experiment 実験の定義（lab-registry.js）
   * @param {object} o { config, rng, seed, maxTrials, sampler }
   */
  constructor(experiment, o = {}) {
    this.experiment = experiment;
    this.rng = o.rng;
    if (typeof this.rng !== 'function') throw new Error('乱数の関数が必要です');
    this.seed = o.seed ?? null;
    this.maxTrials = o.maxTrials ?? LAB_LIMITS.maxTrials;
    this.sampler = new HistorySampler(o.sampler);
    this.status = 'idle';
    this.generation = 0;
    this.showTheory = false;
    // 1回ごとの結果を見る観測者（Ver. 0.8.2：テーマ実験の「表が3回続いた直後」の集計など）。乱数・度数には影響しない
    this.observers = [];
    this.applyConfig(experiment.normalizeConfig(o.config ?? experiment.defaultConfig));
  }

  get labId() {
    return this.experiment.id;
  }

  /** 実験条件（標本空間）を変える。これまでの結果はリセットする */
  applyConfig(config) {
    const errors = this.experiment.validateConfig(config);
    if (errors.length) throw new Error(errors.join(' / '));
    this.config = { ...config };
    this.outcomes = this.experiment.enumerateOutcomes(this.config);
    this.indexByKey = new Map(this.outcomes.map((o, i) => [o.key, i]));
    this.observation = { ...this.experiment.defaultObservation(this.config) };
    this.reset();
  }

  /** 実験結果のリセット（実験条件・理論値の表示・観察する分類はそのまま） */
  reset() {
    this.counts = new Array(this.outcomes.length).fill(0);
    this.totalTrials = 0;
    this.lastOutcome = null;
    this.recent = [];
    this.streak = { key: null, length: 0 };
    this.sampler.reset();
    this.predictions = { ratio: {}, mode: {}, group: {} };
    this.synthetic = false;
    this.generation += 1;
    for (const ob of this.observers ?? []) ob.reset?.();
  }

  /**
   * 1回ごとの結果を受け取る観測者を加える（Ver. 0.8.2）。observer = { onOutcome(values, key), reset() }。
   * 実際に実験した各試行（一括実験の途中・ボタンの押下をまたいでも）で呼ぶ。履歴の再生では呼ばない。
   * @returns {() => void} 外す関数
   */
  addObserver(observer) {
    this.observers.push(observer);
    return () => { this.observers = this.observers.filter((o) => o !== observer); };
  }

  get remaining() {
    return Math.max(0, this.maxTrials - this.totalTrials);
  }

  /** 1回の結果を加える（乱数で決めた結果・開発者のテスト用データで共通の処理） */
  addOutcome(values) {
    const key = values.join(',');
    const index = this.indexByKey.get(key);
    if (index === undefined) throw new Error(`存在しない基本結果: ${key}`);
    this.counts[index] += 1;
    this.totalTrials += 1;
    if (this.streak.key === key) this.streak.length += 1;
    else this.streak = { key, length: 1 };
    this.recent.push(index);
    if (this.recent.length > LAB_LIMITS.recentCount) this.recent.shift();
    this.lastOutcome = this.outcomes[index];
    this.sampler.record(this.totalTrials, this.counts);
    for (const ob of this.observers) ob.onOutcome?.(values, key);
  }

  /**
   * n 回の実験を加える（上限を超える分は行わない）。処理中・破棄後は何もしない。
   * @returns {{ added: number, last: object|null }}
   */
  run(n) {
    if (this.status !== 'idle') return { added: 0, last: null };
    const count = Math.min(Math.max(0, Math.floor(n)), this.remaining);
    if (count === 0) return { added: 0, last: null };
    this.status = 'running';
    try {
      for (let i = 0; i < count; i += 1) this.addOutcome(this.experiment.runTrial(this.config, this.rng));
    } finally {
      if (this.status === 'running') this.status = 'idle';
    }
    return { added: count, last: this.lastOutcome };
  }

  /**
   * 大量の実験を少しずつ行う（開発者確認の大量実験。画面を止めない）。
   * @param {number} n
   * @param {object} o { chunk, onProgress(done), shouldStop() }
   */
  async runChunked(n, o = {}) {
    const chunk = o.chunk ?? LAB_LIMITS.chunkSize;
    let done = 0;
    const target = Math.min(n, this.remaining);
    const generation = this.generation;
    while (done < target) {
      if (this.status === 'disposed' || generation !== this.generation || o.shouldStop?.()) break;
      const { added } = this.run(Math.min(chunk, target - done));
      if (added === 0) break;
      done += added;
      o.onProgress?.(done, target);
      // 画面の操作を受け付けるために、いったん処理を返す
      await new Promise((resolve) => { setTimeout(resolve, 0); });
    }
    return done;
  }

  /** 開発者確認用：決めた結果を加える（通常の実験結果とは区別する印を付ける） */
  injectOutcomes(list) {
    this.synthetic = true;
    for (const values of list) {
      if (this.remaining === 0) break;
      this.addOutcome(values);
    }
  }

  setStatus(status) {
    if (this.status === 'disposed') return;
    this.status = status;
  }

  dispose() {
    this.status = 'disposed';
    this.generation += 1;
    this.observers = [];
  }

  // ---------------------------------------------------------------- 観察
  distributions() {
    return this.experiment.distributions(this.config);
  }

  distribution(id = this.observation.distributionId) {
    return this.distributions().find((d) => d.id === id) ?? this.distributions()[0];
  }

  target(id = this.observation.targetId) {
    return resolveTarget(this.experiment, this.config, id);
  }

  /** 観察する分類・対象を変える（実験結果はそのまま。同じ基本結果の度数から求め直す） */
  setObservation(patch) {
    const next = { ...this.observation, ...patch };
    if (patch.distributionId && !this.distributions().some((d) => d.id === patch.distributionId)) return false;
    if (patch.targetId && !resolveTarget(this.experiment, this.config, patch.targetId)) return false;
    this.observation = next;
    return true;
  }

  // ---------------------------------------------------------------- 予想（任意。外れても減点しない）
  /** 予想を変えられるのは、最初の実験の前だけ */
  get canPredict() {
    return this.totalTrials === 0 && this.status !== 'disposed';
  }

  /** 割合の予想（0〜100％）。null で取り消す */
  setRatioPrediction(targetId, percent) {
    if (!this.canPredict) return false;
    if (percent === null) delete this.predictions.ratio[targetId];
    else this.predictions.ratio[targetId] = Math.min(100, Math.max(0, Math.round(Number(percent))));
    return true;
  }

  /** 最も出やすい結果の予想（分類の項目ID、'same' = どれも同じくらい）。null で取り消す */
  setModePrediction(distributionId, value) {
    if (!this.canPredict) return false;
    if (value === null) delete this.predictions.mode[distributionId];
    else this.predictions.mode[distributionId] = value;
    return true;
  }

  /** 条件別比較の予想（くじ：どの順番で引く人が当たりやすいか。'same' = どの順番でも同じ）。null で取り消す */
  setGroupPrediction(groupId, value) {
    if (!this.canPredict) return false;
    if (value === null) delete this.predictions.group[groupId];
    else this.predictions.group[groupId] = value;
    return true;
  }

  /** いまの観察対象の予想（実験を始めてから選んだ観察対象には予想はない） */
  ratioPrediction(targetId = this.observation.targetId) {
    return this.predictions.ratio[targetId] ?? null;
  }

  modePrediction(distributionId = this.observation.distributionId) {
    return this.predictions.mode[distributionId] ?? null;
  }
}

export function createLabSession(experiment, o) {
  return new LabSession(experiment, o);
}
