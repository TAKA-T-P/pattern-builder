/**
 * 発展学習テンプレート：PとCの使い分け（identify-permutation・identify-combination・identify-product）。
 * ★：P・C・どちらでもない の3択だけで終わる短い問題（answerType 'pc-choice'）
 * ★★・★★★：具体的な n・r（または整数のかけ算）で式を作る問題
 */
import {
  BOTH, fallingText, pick, randInt,
} from './common.js';

const CHOICE_PROMPT = 'この場合の数を求めるときに使う考え方はどれかな？';

const ROLE_CONTEXTS = [
  (n) => ({ r: 2, text: `${n}人の中から、委員長と副委員長を1人ずつ選ぶ`, why: '委員長と副委員長は役割がちがう' }),
  (n) => ({ r: 3, text: `${n}人の中から、委員長・副委員長・書記を1人ずつ選ぶ`, why: '3つの役割がちがう' }),
  (n) => ({ r: 3, text: `${n}人で競走したときの、1位・2位・3位の決まり方`, why: '1位・2位・3位は順番がある' }),
  (n) => ({ r: 3, text: `${n}人の中から3人を選んで、リレーの走る順番を決める`, why: '走る順番を区別する' }),
];
const SELECT_CONTEXTS = [
  (n, r) => ({ text: `${n}人の中から、${r}人の代表を選ぶ`, why: '代表は同じ役割で、選ぶ順番は関係ない' }),
  (n, r) => ({ text: `${n}種類のお菓子の中から、${r}種類を選ぶ`, why: '選んだお菓子の順番は関係ない' }),
  (n, r) => ({ text: `異なる${n}個の玉が入った袋から、${r}個を同時に取り出す`, why: '同時に取り出すので順番はない' }),
  (n, r) => ({ text: `${n}人の中から、${r}人の掃除当番を選ぶ`, why: '当番は同じ役割' }),
];

const choiceHints = [
  '選んだものの順番（役割）を入れかえると、別の場合になるかな？',
  '同じものを何回も使えるかどうかも確かめよう。',
  '順番を区別する → P、区別しない → C、繰り返し使える → どちらでもない、だよ。',
];

export const identifyPermutation = {
  id: 'identify-permutation',
  category: 'pc-choice',
  name: '順番・役割を区別する問題',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    const n = d === 1 ? randInt(rng, 5, 8) : d === 2 ? randInt(rng, 6, 10) : randInt(rng, 8, 12);
    const c = pick(rng, ROLE_CONTEXTS)(n);
    if (d === 1) {
      return {
        params: { n, r: c.r },
        answerType: 'pc-choice',
        choice: { answer: 'P' },
        question: `「${c.text}」方法の数。${CHOICE_PROMPT}`,
        expected: `${n}P${c.r}`,
        conditions: [`${c.why}ので、順番を区別する → 順列（P）。式は ${n}P${c.r}。`],
        hints: choiceHints,
        feedback: { choice: `${c.why}よ。順番（役割）を区別するときは P を使うよ。` },
      };
    }
    return {
      params: { n, r: c.r },
      question: `${c.text}方法は、何通りありますか。`,
      expected: `${n}P${c.r}`,
      conditions: [`${c.why}ので、順番を区別する（順列）。`, `${n}P${c.r} ＝ ${fallingText(n, c.r)}`],
      hints: ['選ばれた人の役割（順番）を入れかえたら、別の選び方になるかな？', '役割がちがうので、順列（P）を使うよ。', `${n}人の中から${c.r}人を選んで並べる式を考えよう。`],
    };
  },
};

export const identifyCombination = {
  id: 'identify-combination',
  category: 'pc-choice',
  name: '順番・役割を区別しない問題',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    const n = d === 1 ? randInt(rng, 5, 8) : d === 2 ? randInt(rng, 6, 10) : randInt(rng, 8, 12);
    const r = d === 3 ? randInt(rng, 3, 4) : randInt(rng, 2, 3);
    const c = pick(rng, SELECT_CONTEXTS)(n, r);
    if (d === 1) {
      return {
        params: { n, r },
        answerType: 'pc-choice',
        choice: { answer: 'C' },
        question: `「${c.text}」方法の数。${CHOICE_PROMPT}`,
        expected: `${n}C${r}`,
        conditions: [`${c.why}ので、順番を区別しない → 組合せ（C）。式は ${n}C${r}。`],
        hints: choiceHints,
        feedback: { choice: `${c.why}よ。順番を区別しないときは C を使うよ。` },
      };
    }
    return {
      params: { n, r },
      question: `${c.text}方法は、何通りありますか。`,
      expected: `${n}C${r}`,
      conditions: [`${c.why}ので、順番を区別しない（組合せ）。`, `${n}C${r} ＝ (${fallingText(n, r)})/(${fallingText(r, r)})`],
      hints: ['選んだものの順番を入れかえても、同じ選び方かな？', '順番を区別しないので、組合せ（C）を使うよ。', `${n}個の中から${r}個を選ぶ式を考えよう。`],
    };
  },
};

const REPEAT_CONTEXTS = [
  (m, k) => ({ text: `1から${m}までの数字を何回使ってもよいとして、${k}けたの整数を作る`, choices: m, places: k, unit: '個' }),
  (m, k) => ({ text: `${m}種類の色から1色を選んで、${k}個の箱にそれぞれぬる（同じ色を何回使ってもよい）`, choices: m, places: k, unit: '通り' }),
  (_m, k) => ({ text: `○か×で答える問題${k + 1}問に、すべて答える`, choices: 2, places: k + 1, unit: '通り' }),
];

export const identifyProduct = {
  id: 'identify-product',
  category: 'pc-choice',
  name: 'P・Cを直接利用できない問題',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    const m = d === 1 ? randInt(rng, 3, 5) : randInt(rng, 3, 6);
    const k = d === 3 ? 3 : 2 + (d === 2 && rng() < 0.5 ? 1 : 0);
    const c = pick(rng, REPEAT_CONTEXTS)(m, k);
    const expected = Array.from({ length: c.places }, () => String(c.choices)).join('*');
    const base = {
      params: { choices: c.choices, places: c.places },
      expected,
      tags: ['repeat'],
      unit: c.unit,
      conditions: [`同じものを何回も使えるので、どの段階でも${c.choices}通りずつ選べる。`, `P・Cではなく、${Array.from({ length: c.places }, () => c.choices).join(' × ')} で求める。`],
    };
    if (d === 1) {
      return {
        ...base,
        answerType: 'pc-choice',
        choice: { answer: 'neither' },
        question: `「${c.text}」ときの場合の数。${CHOICE_PROMPT}`,
        hints: choiceHints,
        feedback: { choice: '同じものを何回も使えるときは、選べる数が減らないので、P でも C でもないよ（かけ算で求める）。' },
      };
    }
    return {
      ...base,
      question: `${c.text}とき、${c.unit === '個' ? '整数は何個できますか' : '方法は何通りありますか'}。`,
      instruction: 'P・C を使うかどうかも考えて、式を作ろう。',
      hints: ['同じものをもう一度使ってもいいかな？', '選ぶたびに、選べる数は減るかな？', `どの段階も${c.choices}通りずつだよ。`],
    };
  },
};

export default [identifyPermutation, identifyCombination, identifyProduct];
