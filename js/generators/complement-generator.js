/**
 * 反対の場合（余事象）を利用する確率の問題。
 *
 * ステップ
 *   つくる（樹形図・表）→ [さがす：反対の条件を選ぶ（★★★のみ）] → さがす：反対の場合の結果を選ぶ（オレンジ色）
 *   → かぞえる：すべての場合 → かぞえる：反対の場合 → もとめる：反対の場合の確率 → もとめる：1 − 反対の場合の確率
 * ★★では反対の条件を問題（さがすの指示）の中で示し、★★★では選択肢から正しい反対の条件を選ばせる。
 *
 * 求めたい条件（condition）と反対の条件（complementCondition）は別々に持ち、
 * 問題データの検証で、1つ1つの場合について重ならず、合わせるとすべての場合になることを確かめる。
 */
import { STEP_TYPES } from '../config.js';
import { complementOf, reduceFraction } from '../utils/fraction.js';
import { filterOutcomes } from '../utils/combinatorics.js';
import { shuffled } from '../utils/random.js';
import { targetCellRefs } from './hint-generator.js';
import { targetExampleHint } from './templates/common.js';
import { buildTableModel } from '../builders/table-builder.js';

function fracText(f) {
  return f.denominator === 1 ? String(f.numerator) : `${f.numerator}/${f.denominator}`;
}

/**
 * 「少なくとも1回は X」型の問題の、反対の条件の選択肢（★★★）。
 * 正しいもの：X が 0 回 ／ まぎらわしいもの：X がちょうど1回、X 以外が少なくとも1回、すべて X
 * @param {object} o { item（項目IDまたはグループ）, k（回数）, words: { correct, exactlyOne, otherAtLeastOne, all } }
 */
export function atLeastOneChoices({ item, k, words }) {
  return [
    { id: 'c-none', label: words.correct, condition: { operation: 'countItem', item, comparison: 'equal', value: 0 } },
    { id: 'c-one', label: words.exactlyOne, condition: { operation: 'countItem', item, comparison: 'equal', value: 1 } },
    { id: 'c-other', label: words.otherAtLeastOne, condition: { operation: 'countItem', item, comparison: 'lessThanOrEqual', value: k - 1 } },
    { id: 'c-all', label: words.all, condition: { operation: 'countItem', item, comparison: 'equal', value: k } },
  ];
}

/**
 * 場合の数の問題（条件つき）を、反対の場合を利用する確率の問題にする。
 * @param {object} base buildTreeQuestion / buildTableQuestion の問題（condition つき）
 * @param {object} spec
 *   complement: { condition, text（反対の場合の言い方。例：3回とも裏が出る）, hint（反対の場合の見つけ方）, choices（★★★の選択肢） }
 *   cond: { text（求めたい場合。例：少なくとも1回は表が出る） }, total, targetCount, rng, labelOf, resultWord
 */
export function toComplementQuestion(base, spec) {
  const { complement, cond, total, targetCount, difficulty } = spec;
  const q = { ...base, complementCondition: complement.condition };
  const unit = base.countUnit ?? '通り';
  let complementOutcomes;
  let complementCount;
  let exampleHint;
  if (base.type === 'tree') {
    complementOutcomes = filterOutcomes(base.correctOutcomes, complement.condition, { itemsById: Object.fromEntries(base.items.map((i) => [i.id, i])) });
    complementCount = complementOutcomes.length;
    q.complementOutcomes = complementOutcomes;
    exampleHint = complementOutcomes.length
      ? targetExampleHint(complementOutcomes, spec.labelOf, base.treeConfig.resultJoiner ?? '', 1)
      : { text: '反対の場合が1つもないときは、何も選ばずに答え合わせをしよう。' };
    exampleHint.text = exampleHint.text.replace('条件に合うね。', '反対の場合だね。');
  } else {
    const model = buildTableModel(q);
    complementCount = model.complementOutcomeKeys.length;
    const fake = { ...model, targetOutcomeKeys: model.complementOutcomeKeys };
    exampleHint = { text: '例えば、このマスは反対の場合だね。', highlightCells: targetCellRefs(fake, 1) };
  }
  if (complementCount === 0 || complementCount === total) return null;
  q.complementCount = complementCount;
  const complementProb = reduceFraction(complementCount, total);
  const targetProb = complementOf(complementProb);

  const keep = base.steps.filter((s) => [STEP_TYPES.BUILD_TREE, STEP_TYPES.FILL_TABLE, STEP_TYPES.MARK_VALID_CELLS].includes(s.type));
  const steps = [...keep];
  const useChoice = difficulty === 3 && Array.isArray(complement.choices);
  if (useChoice) {
    steps.push({
      type: STEP_TYPES.CHOOSE_COMPLEMENT,
      instruction: `「${cond.text}」の反対の場合はどれかな？`,
      hints: [
        { text: `「${cond.text}」の反対の場合を考えよう。` },
        { text: '求めたい場合に入らない結果は、どんな結果かな？' },
        { text: complement.choiceHint ?? '「少なくとも1回は〜」の反対は「1回も〜ない」だよ。' },
      ],
    });
    // 選択肢の先頭が正しい反対の条件。表示する順番はシャッフルする
    q.complementChoices = shuffled(spec.rng, complement.choices).map((c) => ({ id: c.id, label: c.label, condition: c.condition }));
    q.complementChoiceAnswer = complement.choices[0].id;
  }
  const resultWord = spec.resultWord ?? '結果';
  steps.push({
    type: base.type === 'tree' ? STEP_TYPES.SELECT_OUTCOMES : STEP_TYPES.SELECT_CELLS,
    selectTarget: 'complement',
    instruction: useChoice
      ? `反対の場合（${complement.text}）の${resultWord}をすべてタップして選ぼう。`
      : `「${cond.text}」の反対は「${complement.text}」だね。反対の場合の${resultWord}をすべてタップして選ぼう。`,
    hints: [
      { text: `「${cond.text}」の反対は「${complement.text}」だよ。` },
      { text: complement.hint ?? `${complement.text}${resultWord}を探そう。` },
      exampleHint,
    ],
  });
  steps.push({
    type: STEP_TYPES.COUNT_OUTCOMES,
    countTarget: 'all',
    instruction: 'すべての場合は何通りあるかな？',
    hints: [
      { text: base.type === 'tree' ? '樹形図の右はしにある結果を、すべて数えよう。' : '表の、起こりうるマスをすべて数えよう。' },
      { text: base.type === 'tree' ? `${base.treeConfig.levelLabels[0]}ごとに分けて数え、たし合わせよう。` : '1行ずつ数えて、たし合わせよう。' },
    ],
  });
  steps.push({
    type: STEP_TYPES.COUNT_OUTCOMES,
    countTarget: 'complement',
    instruction: `反対の場合（${complement.text}）は何通りあるかな？`,
    hints: [{ text: `「さがす」で選んだ、反対の場合の${resultWord}を数えよう。` }, { text: '1つずつ数え、数えもれがないようにしよう。' }],
  });
  steps.push({
    type: STEP_TYPES.CALCULATE_PROBABILITY,
    probabilityTarget: 'complement',
    instruction: '反対の場合の確率を求めよう。約分できるときは約分しよう。',
    hints: [
      { text: '反対の場合の確率は、反対の場合の数を、すべての場合の数で割って求めるよ。' },
      { text: `すべての場合は${total}${unit}、反対の場合は${complementCount}${unit}だったね。` },
      { text: `${complementCount}/${total}という分数になるね。約分できるか確かめよう。`, expression: [{ numerator: complementCount, denominator: total }] },
    ],
  });
  steps.push({
    type: STEP_TYPES.CALCULATE_COMPLEMENT,
    instruction: `1から反対の場合の確率を引いて、${cond.text}確率を求めよう。`,
    hints: [
      { text: 'あることが起こる確率と、そのことが起こらない確率をたすと1になるよ。' },
      { text: '求めたい確率 ＝ 1 − 反対の場合の確率 だね。' },
      {
        text: `1を、分母が${complementProb.denominator}の分数に直してから引こう。`,
        expression: ['1 −', complementProb],
      },
    ],
  });
  q.steps = steps;
  q.learningContent = 'probability';
  q.correctProbability = reduceFraction(targetCount, total);
  q.probabilityConfig = { requireReduced: true, allowExtremeProbability: false, useComplement: true };
  q.sampleSpaceModel = { kind: 'equiprobable', basis: spec.basis ?? 'それぞれの場合が同様に確からしい' };
  const d = complementProb.denominator;
  q.explanation = `${spec.totalText}`
    + `「${cond.text}」の反対は「${complement.text}」で、${complementCount}${unit}あります。`
    + `反対の場合の確率は ${complementCount}/${total}${complementProb.denominator !== total ? `＝${fracText(complementProb)}` : ''} なので、`
    + `求める確率は 1 − ${fracText(complementProb)} ＝ ${d}/${d} − ${fracText(complementProb)} ＝ ${fracText(targetProb)} です。`
    + `直接数えても、${targetCount}/${total}${reduceFraction(targetCount, total).denominator !== total ? `＝${fracText(targetProb)}` : ''} となり、同じ答えになります。`;
  return q;
}
