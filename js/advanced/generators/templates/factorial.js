/**
 * 発展学習テンプレート：階乗（factorial-expand・factorial-arrangement）。
 */
import { BOTH, fallingText, inRange, pick } from './common.js';

const N_RANGE = { 1: [3, 5], 2: [4, 7], 3: [5, 8] };

export const factorialExpand = {
  id: 'factorial-expand',
  category: 'factorial',
  name: '階乗をかけ算に展開する',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    const n = inRange(rng, N_RANGE, d);
    return {
      params: { n },
      question: `${n}! をかけ算の式に直して、計算しよう。`,
      instruction: 'かけ算の式に直そう（立式モードでも、展開式の入力枠に数を入れます）。',
      givenFormula: `${n}!`,
      expected: `${n}!`,
      answerConfig: { expansion: 'always' },
      conditions: [`${n}! は「${n}の階乗」。${n} から 1 ずつ減らしながら 1 までかける。`, `${n}! ＝ ${fallingText(n, n)}`],
      hints: ['n! は、n から 1 までの整数をすべてかけたものだよ。', `${n} から始めて、1 ずつ減らそう。`, `入力枠は ${n} 個。最後の数は 1 だよ。`],
    };
  },
};

const ARRANGE = [
  (n) => ({ text: `${n}人が横一列に並ぶとき、並び方は何通りありますか。`, what: `${n}人` }),
  (n) => ({ text: `異なる${n}冊の本を、本棚に横一列に並べる方法は何通りありますか。`, what: `${n}冊の本` }),
  (n) => ({ text: `異なる${n}枚のカードを、横一列にすべて並べる方法は何通りありますか。`, what: `${n}枚のカード` }),
];

export const factorialArrangement = {
  id: 'factorial-arrangement',
  category: 'factorial',
  name: '異なるn個のものをすべて並べる',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    const n = inRange(rng, N_RANGE, d);
    const c = pick(rng, ARRANGE)(n);
    return {
      params: { n },
      question: c.text,
      instruction: '階乗の記号（n!）を使って式を作ろう。',
      expected: `${n}!`,
      accepted: [`${n}P${n}`],
      requiredTypes: ['factorial'],
      conditions: [`${c.what}をすべて並べる。1番目は${n}通り、2番目は${n - 1}通り、…と1つずつ減る。`, `${fallingText(n, n)} ＝ ${n}!`],
      hints: ['1番目に置けるのは何通りかな？ 2番目は？', '置くたびに選べる数が1つずつ減るよ。', `異なる${n}個をすべて並べるので、${n}! だよ。`],
      feedback: { 'required-type': '計算結果は一致しているよ。今回は階乗の記号（!）を使って式を作ってみよう。' },
    };
  },
};

export default [factorialExpand, factorialArrangement];
