/**
 * 確率実験室：比較実験の共通基盤（第7-B段階 Ver. 0.8.1）。
 *
 * 条件の異なる2つの実験（実験A・実験B）を、それぞれ独立した LabSession として並べて行う。
 * - 玉：戻す・戻さない（共通：色数・各色の個数、取り出す個数は2個）
 * - じゃんけん：2人・3人（共通して意味を持つ条件：あいこ・勝負がつく・Aさんが勝つ）
 * くじの「引く順番ごとの当たり」は、同じ実験の中の条件別比較なので、ここでは扱わない（実験の conditionGroups）。
 *
 * - 両方に同じ回数の実験を加える（片側だけ増えることはない）。上限は各セッションに適用し、少ない方の残りに合わせる
 * - 乱数・度数・履歴はセッションごとに別（同じ乱数結果を流用しない）
 * - 比較モードの開始時に新しい実験A・Bを作る。自由実験の結果とは混ぜない（自由実験のセッションには触れない）
 * - 比較の定義は外から指定できる（第7-C段階のテーマ実験から、同じ比較画面を開ける）
 */
import { createLabSession } from './lab-session.js';
import { resolveTarget } from './lab-theory.js';
import { targetStats } from './lab-stats.js';

/** 比較の種類 */
export const COMPARISON_TYPES = Object.freeze({
  replacement: {
    id: 'replacement',
    labId: 'lab-ball',
    button: '戻す・戻さないを比べる',
    title: '戻す・戻さないを比べる',
    sides: [
      { key: 'A', label: '戻す', patch: { draws: 2, method: 'with' } },
      { key: 'B', label: '戻さない', patch: { draws: 2, method: 'without' } },
    ],
    commonFields: ['colorCount', 'red', 'white', 'blue'],
    defaultTarget: 'same',
    predictQuestion: (target) => `「${target}」になりやすいのは、戻す場合と戻さない場合のどちらだと思う？`,
    discoveries: [
      '玉を戻さない場合は、1個目に取り出した色の玉が1個減るね。',
      '1個目の玉を戻すかどうかによって、2個目の玉を取り出すときの条件が変わるんだ。',
      '戻さない場合と同時に取り出す場合では、順番に関係しない条件については同じ確率になるよ。',
    ],
  },
  players: {
    id: 'players',
    labId: 'lab-janken',
    button: '2人と3人を比べる',
    title: '2人と3人のじゃんけんを比べる',
    sides: [
      { key: 'A', label: '2人', patch: { players: 2 } },
      { key: 'B', label: '3人', patch: { players: 3 } },
    ],
    commonFields: [],
    // 2人・3人のどちらにも共通して意味を持つ条件だけ
    targetIds: ['draw', 'decided', 'a-win'],
    defaultTarget: 'draw',
    predictQuestion: (target) => `「${target}」の確率が高いのは、2人と3人のどちらだと思う？`,
    discoveries: [
      '2人のじゃんけんのあいこは 3/9＝1/3、3人のじゃんけんのあいこは 9/27＝1/3。人数が増えても、あいこの確率は同じだね。',
      '3人のじゃんけんでは、あいこになるパターンが2種類（全員同じ手・全員異なる手）あるよ。',
    ],
  },
});

/** 実験ごとの比較の種類 */
export function comparisonTypesFor(labId) {
  return Object.values(COMPARISON_TYPES).filter((c) => c.labId === labId);
}

export class ComparisonSession {
  /**
   * @param {object} type COMPARISON_TYPES のどれか
   * @param {object} experiment 実験の定義
   * @param {object} o { baseConfig（共通条件の元になる条件）, rngs: [rngA, rngB], seeds, targetId, theory: { get(), set(v) } }
   */
  constructor(type, experiment, o = {}) {
    this.type = type;
    this.experiment = experiment;
    this.theory = o.theory ?? { value: false, get() { return this.value; }, set(v) { this.value = v; } };
    const base = experiment.normalizeConfig({ ...(o.baseConfig ?? experiment.defaultConfig) });
    this.sides = type.sides.map((side, i) => createLabSession(experiment, {
      config: this.sideConfig(base, side),
      rng: o.rngs[i],
      seed: o.seeds?.[i] ?? null,
    }));
    this.predictions = { higher: null };
    this.targetId = this.validTarget(o.targetId) ? o.targetId : type.defaultTarget;
    if (!this.validTarget(this.targetId)) this.targetId = this.targetDefs()[0] && this.firstTargetId();
  }

  sideConfig(base, side) {
    return this.experiment.normalizeConfig({ ...base, ...side.patch });
  }

  get labels() {
    return this.type.sides.map((s) => s.label);
  }

  get showTheory() {
    return this.theory.get();
  }

  set showTheory(v) {
    this.theory.set(Boolean(v));
  }

  get totalTrials() {
    return this.sides[0].totalTrials;
  }

  get remaining() {
    return Math.min(...this.sides.map((s) => s.remaining));
  }

  get busy() {
    return this.sides.some((s) => s.status !== 'idle');
  }

  get disposed() {
    return this.sides.some((s) => s.status === 'disposed');
  }

  /** 共通条件（実験Aの条件のうち、共通の項目） */
  get commonConfig() {
    return Object.fromEntries(this.type.commonFields.map((f) => [f, this.sides[0].config[f]]));
  }

  /** 観察対象（両方の実験にある対象だけ。比較の種類で指定があれば、その対象だけ） */
  targetDefs() {
    const [a, b] = this.sides.map((s) => this.experiment.targets(s.config));
    const ids = new Set(b.map((d) => d.id));
    return a.filter((d) => ids.has(d.id) && !d.hidden && (!this.type.targetIds || this.type.targetIds.includes(d.id)));
  }

  firstTargetId() {
    const d = this.targetDefs()[0];
    return d.param ? `${d.id}:${d.param.default}` : d.id;
  }

  validTarget(id) {
    if (typeof id !== 'string' || id.startsWith('cat:')) return false;
    const base = id.split(':')[0];
    if (!this.targetDefs().some((d) => d.id === base)) return false;
    return this.sides.every((s) => resolveTarget(this.experiment, s.config, id));
  }

  setTarget(id) {
    if (!this.validTarget(id)) return false;
    this.targetId = id;
    for (const s of this.sides) s.setObservation({ targetId: id });
    return true;
  }

  get canPredict() {
    return this.totalTrials === 0 && !this.disposed;
  }

  /** 予想：'A' | 'B' | 'same' | null（外れても減点しない） */
  setPrediction(value) {
    if (!this.canPredict) return false;
    this.predictions.higher = value;
    return true;
  }

  /**
   * 両方の実験に同じ回数を加える。どちらかが処理中・上限に達しているときは何もしない
   * @returns {{ added: number }}
   */
  run(n) {
    if (this.busy) return { added: 0 };
    const count = Math.min(Math.max(0, Math.floor(n)), this.remaining);
    if (count === 0) return { added: 0 };
    const results = this.sides.map((s) => s.run(count).added);
    if (results[0] !== results[1]) throw new Error('比較実験の実験回数が左右で一致しません');
    return { added: count };
  }

  /** 共通条件を変える（両方の実験をリセットする） */
  applyCommon(patch) {
    const base = { ...this.sides[0].config, ...patch };
    const configs = this.type.sides.map((side) => this.sideConfig(base, side));
    const errors = configs.flatMap((c) => this.experiment.validateConfig(c));
    if (errors.length) return errors;
    this.sides.forEach((s, i) => s.applyConfig(configs[i]));
    this.predictions = { higher: null };
    if (!this.validTarget(this.targetId)) this.targetId = this.firstTargetId();
    this.setTarget(this.targetId);
    return [];
  }

  reset() {
    for (const s of this.sides) s.reset();
    this.predictions = { higher: null };
  }

  setStatus(status) {
    for (const s of this.sides) s.setStatus(status);
  }

  /** 左右の集計（実験回数・条件に合った回数・相対度数・理論値・差） */
  stats() {
    return this.sides.map((s) => targetStats(s, this.targetId));
  }

  dispose() {
    for (const s of this.sides) s.dispose();
  }
}

/**
 * 比較実験を作る。
 * @param {string} typeId COMPARISON_TYPES のキー
 * @param {object} o { experiment, baseConfig, rngs, seeds, targetId, theory }
 */
export function createComparison(typeId, o) {
  const type = COMPARISON_TYPES[typeId];
  if (!type) throw new Error(`未対応の比較: ${typeId}`);
  const c = new ComparisonSession(type, o.experiment, o);
  c.setTarget(c.targetId);
  return c;
}
