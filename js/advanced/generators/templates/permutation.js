/**
 * 発展学習テンプレート：順列（permutation-expand・permutation-formula）。
 */
import {
  BOTH, fallingText, pick, randInt,
} from './common.js';

/** 難易度ごとの n・r（r < n） */
export function permutationNR(rng, d) {
  if (d === 1) { const n = randInt(rng, 4, 6); return { n, r: randInt(rng, 2, 3) }; }
  if (d === 2) { const n = randInt(rng, 5, 10); return { n, r: randInt(rng, 2, Math.min(4, n - 1)) }; }
  const n = randInt(rng, 6, 12);
  return { n, r: randInt(rng, 3, Math.min(5, n - 1)) };
}

export const permutationExpand = {
  id: 'permutation-expand',
  category: 'permutation',
  name: 'nPrをかけ算に展開する',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    const { n, r } = permutationNR(rng, d);
    return {
      params: { n, r },
      question: `${n}P${r} をかけ算の式に直して、計算しよう。`,
      instruction: 'かけ算の式に直そう（立式モードでも、展開式の入力枠に数を入れます）。',
      givenFormula: `${n}P${r}`,
      expected: `${n}P${r}`,
      answerConfig: { expansion: 'always' },
      conditions: [`${n}P${r} は ${n} から始めて、1 ずつ減らしながら ${r} 個の数をかける。`, `${n}P${r} ＝ ${fallingText(n, r)}`],
      hints: [`r（${r}）は、かける数の個数を表しているよ。`, `${n} から始めて、1 ずつ減らそう。`, `最初の数は ${n}、次の数は ${n - 1} だよ。`],
    };
  },
};

const CONTEXTS = [
  (n, r) => ({ text: `異なる${n}枚のカードから${r}枚を選んで、横一列に並べる方法は何通りありますか。`, what: 'カード' }),
  (n, r) => ({ text: `${n}人の中から${r}人を選んで、リレーの走る順番を決める方法は何通りありますか。`, what: '人' }),
  (n, r) => ({ text: `異なる${n}色の中から${r}色を選んで、${r}つの部分に1色ずつぬり分ける方法は何通りありますか（同じ色は使いません）。`, what: '色' }),
];

export const permutationFormula = {
  id: 'permutation-formula',
  category: 'permutation',
  name: '条件からnPrの式を作る',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    const { n, r } = permutationNR(rng, d);
    const c = pick(rng, CONTEXTS)(n, r);
    return {
      params: { n, r },
      question: c.text,
      instruction: '順列の記号 P を使って式を作ろう。',
      expected: `${n}P${r}`,
      requiredTypes: ['permutation'],
      conditions: [`${n}個から${r}個を選び、順番を区別して並べる（順列）。`, `${n}P${r} ＝ ${fallingText(n, r)}`],
      hints: ['選んだものの順番が変わったら、別の場合になるかな？', '順番を区別するので、順列（P）を使うよ。', `${n}個の中から${r}個を選んで並べる式を考えよう。`],
      feedback: { 'required-type': '計算結果は一致しているよ。今回は順列の記号 P を使って式を作ってみよう。' },
    };
  },
};

export default [permutationExpand, permutationFormula];
