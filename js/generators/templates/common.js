/**
 * 問題テンプレートの共通部品（項目の作成・文章の組み立て・条件の確認）。
 */
import { pick, sampleInOrder } from '../../utils/random.js';
import { firstBranchPaths } from '../hint-generator.js';

export const LEVEL_WORDS = {
  card: (i) => `${i + 1}枚目`,
  person: (i) => `${i + 1}人目`,
  thing: (i) => `${i + 1}つ目`,
  order: (i) => `${i + 1}番目`,
};

export function listText(labels) {
  return labels.join('、');
}

/** 1文字のラベルだけなら結果を「AB」、それ以外は「ねこ・いぬ」のようにつなぐ */
export function joinerFor(labels) {
  return labels.every((l) => [...String(l)].length === 1) ? '' : '・';
}

/** 文字ラベルの項目（ID＝ラベル） */
export function labelItems(labels, pools) {
  return labels.map((label, i) => ({ id: label, label, color: pools.colors[i % pools.colors.length] }));
}

/** 数字カードの項目 */
export function digitItems(digits, pools) {
  return digits.map((d) => ({ id: String(d), label: String(d), value: d, color: pools.digitColor }));
}

/** 人物の項目（表示は「A」、文章では「Aさん」） */
export function personItems(labels, pools) {
  return labelItems(labels, pools);
}

export function san(label) {
  return `${label}さん`;
}

/**
 * 第2段階のテンプレート・玉やくじの樹形図で使う、教育上の結果数の上限（24通り）。
 * 樹形図そのものの上限（TREE_LIMITS.maxOutcomes：27通り）とは別に、これまでの出題の大きさを保つ。
 */
export const TEMPLATE_TREE_OUTCOMES = 24;

/** 条件に合う場合が1通り以上あり、すべてではないか（通常トレーニングの出題条件） */
export function isGoodTarget(total, target) {
  return target >= 1 && target < total;
}

/** n 個から k 個を元の順番のまま選ぶ */
export function chooseInOrder(rng, list, k) {
  return sampleInOrder(rng, list, k);
}

export { pick };

/** 樹形図の作成ヒント3：最初の項目から伸びる正解の枝 */
export function firstBranchHint(outcomes, labelOf, levelLabel) {
  const paths = firstBranchPaths(outcomes, 3);
  return {
    text: `${levelLabel}が${labelOf(paths[0][0])}の枝はこうなるよ。ほかの枝も同じように考えよう。`,
    highlightPaths: paths,
  };
}

/** 条件を選ぶステップのヒント3：条件に合う結果の例 */
export function targetExampleHint(targets, labelOf, joiner, max = 2) {
  const examples = targets.slice(0, max);
  return {
    text: `例えば、${examples.map((p) => p.map(labelOf).join(joiner)).join('や')}は条件に合うね。`,
    highlightPaths: examples,
  };
}

/** 結果の一覧の文章 */
export function outcomeLabels(outcomes, labelOf, joiner) {
  return outcomes.map((p) => p.map(labelOf).join(joiner));
}
