/**
 * 発展学習テンプレート：組合せ（combination-expand・combination-formula）。
 */
import {
  BOTH, fallingText, pick,
} from './common.js';
import { permutationNR } from './permutation.js';

export const combinationExpand = {
  id: 'combination-expand',
  category: 'combination',
  name: 'nCrを分数の形に展開する',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    const { n, r } = permutationNR(rng, d);
    return {
      params: { n, r },
      question: `${n}C${r} を分数の形の式に直して、計算しよう。`,
      instruction: 'まずは約分する前の式を入力しよう！（立式モードでも、展開式の入力枠に数を入れます）',
      givenFormula: `${n}C${r}`,
      expected: `${n}C${r}`,
      symmetricCombination: false,
      answerConfig: { expansion: 'always' },
      conditions: [`${n}C${r} の分子は ${n}P${r}（${fallingText(n, r)}）、分母は ${r}!（${fallingText(r, r)}）。`],
      hints: ['分子は順列と同じ考え方だよ。', `分母は選んだ ${r} 個の並べ方を表しているよ。`, `分母は ${fallingText(r, r)} になるよ。`],
    };
  },
};

const CONTEXTS = [
  (n, r) => ({ text: `${n}種類のお菓子の中から、${r}種類を選ぶ方法は何通りありますか。`, what: 'お菓子' }),
  (n, r) => ({ text: `${n}人の中から、${r}人の当番を選ぶ方法は何通りありますか。`, what: '人' }),
  (n, r) => ({ text: `異なる${n}枚のカードの中から、${r}枚を同時に取り出す方法は何通りありますか。`, what: 'カード' }),
];

export const combinationFormula = {
  id: 'combination-formula',
  category: 'combination',
  name: '条件からnCrの式を作る',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    const { n, r } = permutationNR(rng, d);
    const c = pick(rng, CONTEXTS)(n, r);
    return {
      params: { n, r },
      question: c.text,
      instruction: '組合せの記号 C を使って式を作ろう。',
      expected: `${n}C${r}`,
      requiredTypes: ['combination'],
      conditions: [`${n}個から${r}個を選ぶだけで、順番は区別しない（組合せ）。`, `${n}C${r} ＝ (${fallingText(n, r)})/(${fallingText(r, r)})`],
      hints: ['選んだものの順番を入れかえても、同じ選び方かな？', '順番を区別しないので、組合せ（C）を使うよ。', `${n}個の中から${r}個を選ぶ式を考えよう。`],
      feedback: { 'required-type': '計算結果は一致しているよ。今回は組合せの記号 C を使って式を作ってみよう。' },
    };
  },
};

export default [combinationExpand, combinationFormula];
