/**
 * 確率実験室の実験レジストリ。第7-B段階で玉・くじ・じゃんけん・ルーレットを追加するときは、
 * 同じ形の実験の定義（experiments/*.js）を作ってここに登録する（共通のセッション・集計・グラフはそのまま使える）。
 *
 * 実験の定義の形
 *   id・name・icon・intro・configFields・defaultConfig
 *   normalizeConfig(config) / validateConfig(config)
 *   enumerateOutcomes(config)   … すべての基本結果 [{ key, values, label }]（理論値の計算用。実験結果は使わない）
 *   runTrial(config, rng)       … 1回の実験の基本結果（values）。乱数は引数の rng だけを使う
 *   distributions(config)       … 分類 [{ id, label, categoryOf(values) → { id, label, sort }, categoryTarget?, predictQuestion }]
 *   targets(config)             … 観察対象 [{ id, group, label, condition | param + condition(n), complement? }]
 *   defaultObservation(config)  … { distributionId, targetId }
 *   theoryFigure(config, distributionId) … 理論の図（樹形図・表）の材料
 *   discovery(config, distributionId)    … 発見の文（理論値を表示しているときだけ出す）
 */
import { coinExperiment } from './experiments/coin-experiment.js';
import { diceExperiment } from './experiments/dice-experiment.js';

const REGISTRY = new Map([coinExperiment, diceExperiment].map((e) => [e.id, e]));

export function getExperiment(id) {
  return REGISTRY.get(id) ?? null;
}

export function listExperiments() {
  return [...REGISTRY.values()];
}
