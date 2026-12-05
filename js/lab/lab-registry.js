/**
 * 確率実験室の実験レジストリ（全6種類）。実験を追加するときは、同じ形の実験の定義（experiments/*.js）を作ってここに登録する
 * （共通のセッション・集計・グラフ・比較実験はそのまま使える）。
 *
 * 実験の定義の形
 *   id・name・icon・intro・configFields・defaultConfig
 *   normalizeConfig(config) / validateConfig(config)
 *   enumerateOutcomes(config)   … すべての基本結果 [{ key, values, label }]（理論値の計算用。実験結果は使わない）
 *   runTrial(config, rng)       … 1回の実験の基本結果（values）。乱数は引数の rng だけを使う
 *   distributions(config)       … 分類 [{ id, label, categoryOf(values) → { id, label, sort }, categoryTarget?, predictQuestion }]
 *   targets(config)             … 観察対象 [{ id, group, label, condition | param + condition(n), complement? }]
 *   defaultObservation(config)  … { distributionId, targetId }
 *   theoryFigure(config, distributionId) … 理論の図（樹形図・表・ルーレットの区画図）の材料
 *   discovery(config, distributionId)    … 発見の文（理論値を表示しているときだけ出す）
 * 第7-B段階で追加した任意の項目
 *   configFields が関数（条件によって入力欄が変わる）・kind: 'stepper' | 'note' | 'roulette' の入力欄
 *   configGuard(config, patch) … 変更できないときの案内（説明なしに別の設定を変えない）
 *   adjustConfig(config, patch) … ほかの設定も合わせて変えるときの変更と、画面に出す知らせ
 *   conditionContext(config)   … 条件判定に渡す項目（項目ID → { group, value }）
 *   conditionGroups(config)    … 条件別比較（くじの引く順番ごとの当たり。排他的ではない）
 *   hints(config)              … 答えを含まない観察のヒント（理論値を隠していても出す）
 *   describeOutcome(config, values, distributionId) … 最後の結果の説明
 *   visual・singleMs・sounds・soundCues … 実験の演出と効果音
 *   devConfigs                 … 開発者確認画面の実験条件
 */
import { coinExperiment } from './experiments/coin-experiment.js';
import { diceExperiment } from './experiments/dice-experiment.js';
import { ballExperiment } from './experiments/ball-experiment.js';
import { lotteryExperiment } from './experiments/lottery-experiment.js';
import { jankenExperiment } from './experiments/janken-experiment.js';
import { rouletteExperiment } from './experiments/roulette-experiment.js';

const REGISTRY = new Map([
  coinExperiment, diceExperiment, ballExperiment, lotteryExperiment, jankenExperiment, rouletteExperiment,
].map((e) => [e.id, e]));

export function getExperiment(id) {
  return REGISTRY.get(id) ?? null;
}

export function listExperiments() {
  return [...REGISTRY.values()];
}
