/**
 * 確率実験室：テーマ実験の進行（第7-C段階 Ver. 0.8.2。DOM に依存しない）。
 *
 * - 状態：intro（疑問・予想）→ experiment（実験・観察）→ discovery（発見・理解確認）→ complete（まとめ）→ disposed
 * - 実験は既存の LabSession・ComparisonSession をそのまま使う（テーマ専用の乱数・確率の計算はしない）。
 *   テーマの各実験（experiments）は別々のセッションで、テーマを終えるまで結果を残す（自由実験の結果とは混ぜない）
 * - 予想は任意。外れても減点しない。実験を始めたら変えない（同じ問いを二度聞かない：自由実験の予想欄は使わない）
 * - 発見の画面へは、すべての実験を1回以上行えば進める（理論値に近づいたかどうかは条件にしない）
 * - 理解確認クイズは何度でも答え直せる。「解説を見る」で答えを確かめても先へ進める。成績は保存しない
 * - 何も保存しない（学習記録・レッスンのクリア状況・称号には加えない）
 */
import { getExperiment } from '../lab-registry.js';
import { createLabSession } from '../lab-session.js';
import { createComparison } from '../comparison-session.js';
import { applyPresetToSession, normalizeLabPreset } from '../lab-preset.js';
import { formatRatio, targetStats } from '../lab-stats.js';
import { createRng, randomSeed } from '../../utils/random.js';
import { createStreakObserver } from './streak-observer.js';

function defaultRngFactory() {
  const seed = randomSeed();
  return { seed, rng: createRng(seed) };
}

const fracText = (p) => (p.denominator === 1 ? String(p.numerator) : `${p.numerator}/${p.denominator}`);

/**
 * 実験結果に合わせたコメント（実際の差で言い方を変える。結果に関係なく「近づいた」とは言わない）。
 * @param {number|null} relative 相対度数（実験回数0なら null）
 * @param {object} probability 理論上の確率（reduceFraction の結果と value）
 */
export function resultComment(relative, probability, trials) {
  if (!trials || relative === null) return 'まだ実験していません。';
  const p = probability.value;
  const rel = formatRatio(relative);
  if (p === 0) {
    return relative === 0
      ? `${trials.toLocaleString('ja-JP')}回のうち、条件に合う結果は一度も出なかったね。`
      : `条件に合う結果が${rel}出ているよ。実験の条件を確かめよう。`;
  }
  if (p === 1) {
    return relative === 1
      ? `${trials.toLocaleString('ja-JP')}回すべてで、条件に合う結果になったね。`
      : `条件に合わない結果が出ているよ。実験の条件を確かめよう。`;
  }
  const diff = Math.abs(relative - p) * 100;
  const theory = formatRatio(p);
  if (diff < 3) return `今回の実験では、相対度数（${rel}）は理論上の確率（約${theory}）に近かったね。`;
  if (diff < 8) return `今回の実験では、相対度数（${rel}）と理論上の確率（約${theory}）の差は${diff.toFixed(1)}ポイントだったね。`;
  return `今回は、相対度数（${rel}）と理論上の確率（約${theory}）の差が${diff.toFixed(1)}ポイントあるね。実験では、このようなばらつきが起こることもあるよ。${trials < 200 ? '実験回数を増やして、もう一度比べてみよう。' : ''}`;
}

export class ThemeSession {
  /**
   * @param {object} theme テーマの定義（theme-data.js）
   * @param {object} [o] { rngFactory() → { seed, rng } }
   */
  constructor(theme, o = {}) {
    this.theme = theme;
    this.phase = 'intro';
    this.prediction = null;
    this.predicted = false;
    this.activeStep = 0;
    this.startedAt = Date.now();
    this.developer = false;
    this.rngFactory = o.rngFactory ?? defaultRngFactory;
    this.quiz = theme.quiz.map(() => ({ selected: null, correct: false, attempts: 0, revealed: false }));
    this.steps = theme.experiments.map((def, i) => this.buildStep(def, i));
  }

  buildStep(def, index) {
    const { preset, errors } = normalizeLabPreset(def.preset);
    if (!preset) throw new Error(`${this.theme.id}：実験の設定が正しくありません（${errors.join(' / ')}）`);
    const experiment = getExperiment(preset.labId);
    if (preset.mode === 'comparison') {
      const r = [this.rngFactory(), this.rngFactory()];
      const comparison = createComparison(preset.comparisonType, {
        experiment, baseConfig: preset.config, rngs: r.map((x) => x.rng), seeds: r.map((x) => x.seed), targetId: preset.targetId,
      });
      return {
        def, index, kind: 'comparison', preset, experiment, comparison, session: null, observer: null,
      };
    }
    const { seed, rng } = this.rngFactory();
    const session = createLabSession(experiment, { config: preset.config, rng, seed });
    applyPresetToSession(session, preset);
    const step = {
      def, index, kind: 'free', preset, experiment, comparison: null, session, observer: null,
    };
    const streak = this.theme.streak;
    if (streak && streak.step === index) {
      step.observer = createStreakObserver(streak);
      session.addObserver(step.observer);
    }
    // リセットすると自由実験の予想（棒グラフの印）も消えるので、テーマの予想をもう一度当てはめる
    session.addObserver({ reset: () => this.applyPredictionTo(step) });
    return step;
  }

  // ---------------------------------------------------------------- 予想
  get predictionOption() {
    return this.theme.prediction.options.find((o) => o.id === this.prediction) ?? null;
  }

  /** 予想を選ぶ（疑問・予想の画面だけ。null で取り消す） */
  setPrediction(optionId) {
    if (this.phase !== 'intro') return false;
    if (optionId !== null && !this.theme.prediction.options.some((o) => o.id === optionId)) return false;
    this.prediction = optionId;
    return true;
  }

  /** テーマの予想を、実験画面の棒グラフの印（最も出やすい結果）・比較の予想にも当てはめる（同じ問いを二度聞かない） */
  applyPredictionTo(step) {
    const opt = this.predicted ? this.predictionOption : null;
    if (!opt) return;
    if (step.kind === 'free' && opt.mode !== undefined && step.session.canPredict) {
      step.session.setModePrediction(step.session.observation.distributionId, opt.mode);
    }
    if (step.kind === 'comparison' && opt.higher !== undefined && step.comparison.canPredict) step.comparison.setPrediction(opt.higher);
  }

  /**
   * 実験を始める。
   * @param {boolean} withPrediction 「予想して実験する」なら true（予想を選んでいないときは予想なし）
   */
  startExperiment(withPrediction) {
    if (this.phase !== 'intro') return false;
    this.predicted = Boolean(withPrediction && this.prediction !== null);
    if (!this.predicted) this.prediction = null;
    this.phase = 'experiment';
    for (const step of this.steps) this.applyPredictionTo(step);
    return true;
  }

  // ---------------------------------------------------------------- 実験
  trialsOf(index) {
    const step = this.steps[index];
    return step.kind === 'comparison' ? step.comparison.totalTrials : step.session.totalTrials;
  }

  get totalTrials() {
    return this.steps.reduce((sum, _, i) => sum + this.trialsOf(i), 0);
  }

  get busy() {
    return this.steps.some((s) => (s.kind === 'comparison' ? s.comparison.busy : s.session.status !== 'idle'));
  }

  stepReady(index) {
    return this.trialsOf(index) >= (this.steps[index].def.minimumTrials ?? 1);
  }

  /** まだ実験していない条件（発見の画面に進む前に、すべての条件を1回以上） */
  get missingSteps() {
    return this.steps.filter((_, i) => !this.stepReady(i));
  }

  get canDiscover() {
    return this.missingSteps.length === 0 && !this.busy;
  }

  selectStep(index) {
    if (this.phase !== 'experiment' || index < 0 || index >= this.steps.length || this.busy) return false;
    this.activeStep = index;
    return true;
  }

  /** いまの観察のポイント（累計の実験回数に合わせる。実験回数の多い・少ないで先へ進めなくすることはしない） */
  guideFor(index = this.activeStep) {
    const trials = this.trialsOf(index);
    const guides = this.steps[index].def.guides ?? [];
    let text = guides[0]?.text ?? '';
    for (const g of guides) if (trials >= g.at) text = g.text;
    return text;
  }

  /** 発見の画面に進む（すべての条件を1回以上実験していて、演出中でないとき） */
  goDiscovery() {
    if (this.phase !== 'experiment' || !this.canDiscover) return false;
    this.phase = 'discovery';
    return true;
  }

  backToExperiment() {
    if (this.phase !== 'discovery' && this.phase !== 'complete') return false;
    this.phase = 'experiment';
    return true;
  }

  complete() {
    if (this.phase !== 'discovery') return false;
    this.phase = 'complete';
    return true;
  }

  // ---------------------------------------------------------------- 集計（発見の画面）
  sessionFor(stepIndex, side) {
    const step = this.steps[stepIndex];
    if (!step) return null;
    return step.kind === 'comparison' ? step.comparison.sides[side ?? 0] : step.session;
  }

  stepLabel(stepIndex, side) {
    const step = this.steps[stepIndex];
    if (step.kind === 'comparison') return step.comparison.labels[side ?? 0];
    return this.steps.length > 1 ? step.def.label : '';
  }

  /** 観察対象ごとの実験結果と理論上の確率（理論値は既存の標本空間・条件判定から求める） */
  observationRows() {
    return (this.theme.observe ?? []).map((o) => {
      const session = this.sessionFor(o.step, o.side);
      const st = targetStats(session, o.targetId);
      return {
        ...o,
        where: this.stepLabel(o.step, o.side),
        label: o.label ?? st.target.label,
        trials: st.trials,
        hits: st.hits,
        relative: st.relative,
        theory: st.theory.probability,
        theoryText: fracText(st.theory.probability),
        complement: st.theory.complement,
        diffPoints: st.diffPoints,
        comment: resultComment(st.relative, st.theory.probability, st.trials),
      };
    });
  }

  /** THEME 02：直前に同じ面が続いた試行の集計 */
  streakStats() {
    const ob = this.steps.find((s) => s.observer)?.observer;
    return ob ? ob.stats() : null;
  }

  // ---------------------------------------------------------------- 理解確認クイズ
  /** @returns {{ correct: boolean }|null} */
  answerQuiz(index, optionId) {
    const q = this.theme.quiz[index];
    const st = this.quiz[index];
    if (!q || !st || this.phase !== 'discovery') return null;
    if (!q.options.some((o) => o.id === optionId)) return null;
    st.selected = optionId;
    st.attempts += 1;
    st.correct = optionId === q.answer;
    return { correct: st.correct };
  }

  revealQuiz(index) {
    const st = this.quiz[index];
    if (!st || this.phase !== 'discovery') return false;
    st.revealed = true;
    return true;
  }

  /** 自由実験で同じ条件を試すときの設定データ（新しいセッションで開く。テーマの度数・履歴は渡さない） */
  freePreset(index = this.activeStep) {
    const step = this.steps[index];
    const base = { ...step.preset };
    if (step.kind === 'comparison') return { ...base, targetId: step.comparison.targetId };
    return { ...base, distributionId: step.session.observation.distributionId, targetId: step.session.observation.targetId };
  }

  dispose() {
    for (const step of this.steps) {
      if (step.kind === 'comparison') step.comparison.dispose();
      else step.session.dispose();
    }
    this.phase = 'disposed';
  }
}

export function createThemeSession(theme, o) {
  return new ThemeSession(theme, o);
}
