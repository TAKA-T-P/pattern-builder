/**
 * 発展学習テンプレート：かけ算で場合の数（product-independent・product-repeated）。
 * 整数と演算記号だけで式を作る（積の法則・和の法則）。
 */
import {
  BOTH, pick, randInt,
} from './common.js';

const PAIRS = [
  { a: 'シャツ', b: 'ズボン', unitA: '種類', unitB: '種類', verb: '1つずつ選んで組み合わせる' },
  { a: 'パン', b: '飲み物', unitA: '種類', unitB: '種類', verb: '1つずつ選ぶ' },
  { a: 'ケーキ', b: '飲み物', unitA: '種類', unitB: '種類', verb: '1つずつ選んでセットにする' },
  { a: 'Tシャツ', b: 'ぼうし', unitA: '種類', unitB: '種類', verb: '1つずつ選んで組み合わせる' },
];
const TRIPLES = [
  ['シャツ', 'ズボン', 'ぼうし'],
  ['パン', '飲み物', 'デザート'],
  ['主食', 'おかず', 'スープ'],
];

export const productIndependent = {
  id: 'product-independent',
  category: 'multiplication',
  name: '複数グループから1つずつ選ぶ',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    if (d === 1) {
      const c = pick(rng, PAIRS);
      const x = randInt(rng, 2, 5);
      const y = randInt(rng, 2, 5);
      return {
        params: { counts: [x, y], context: c.a },
        question: `${c.a}が${x}${c.unitA}、${c.b}が${y}${c.unitB}あります。${c.a}と${c.b}を${c.verb}方法は、何通りありますか。`,
        instruction: '整数と演算記号を使って式を作ろう。',
        expected: `${x}*${y}`,
        conditions: [`${c.a}の選び方は${x}通り。どの${c.a}を選んでも、${c.b}の選び方は${y}通りずつある。`, `だから ${x} × ${y} で求められる（積の法則）。`],
        hints: [`${c.a}を1つ決めると、${c.b}の選び方は何通りあるかな？`, `${c.a}の選び方それぞれに、${c.b}の選び方が同じ数ずつあるよ。`, `（${c.a}の数）×（${c.b}の数）で求めよう。`],
      };
    }
    if (d === 2) {
      const t = pick(rng, TRIPLES);
      const n = [randInt(rng, 2, 6), randInt(rng, 2, 5), randInt(rng, 2, 4)];
      return {
        params: { counts: n, context: t[0] },
        question: `${t[0]}が${n[0]}種類、${t[1]}が${n[1]}種類、${t[2]}が${n[2]}種類あります。それぞれ1つずつ選ぶ方法は、何通りありますか。`,
        instruction: '整数と演算記号を使って式を作ろう。',
        expected: `${n[0]}*${n[1]}*${n[2]}`,
        conditions: [`${t[0]}・${t[1]}・${t[2]}の3段階で選ぶ。各段階の選び方は ${n.join('通り・')}通り。`, `${n.join(' × ')} で求められる。`],
        hints: ['樹形図をかくと、枝が何段になるかな？', '各段階の選び方の数をかけ合わせよう。', `${t[0]}・${t[1]}・${t[2]}の数を順にかけよう。`],
      };
    }
    // ★★★：場合分けして足す（和の法則）
    const p = randInt(rng, 2, 4);
    const q = randInt(rng, 2, 4);
    let a = randInt(rng, 2, 4);
    const b = randInt(rng, 2, 4);
    if (p * a === q * b && a < 4) a += 1;
    return {
      params: {
        bread: p, rice: q, drinks: a, soups: b,
      },
      question: `ランチでは、パンかご飯のどちらか1つを選びます。パンは${p}種類あり、パンを選んだときは飲み物を${a}種類から1つ選びます。ご飯は${q}種類あり、ご飯を選んだときはスープを${b}種類から1つ選びます。ランチの選び方は、何通りありますか。`,
      instruction: '場合分けをして、整数と演算記号で式を作ろう。',
      expected: `${p}*${a}+${q}*${b}`,
      tags: ['sum'],
      conditions: [`パンを選ぶ場合：${p} × ${a} 通り。ご飯を選ぶ場合：${q} × ${b} 通り。`, '2つの場合は重ならないので、足し算で合わせる（和の法則）。'],
      hints: ['パンを選ぶ場合と、ご飯を選ぶ場合に分けて考えよう。', 'それぞれの場合は、かけ算で求められるよ。', '2つの場合は重ならないので、足し算で合わせよう。'],
    };
  },
};

export const productRepeated = {
  id: 'product-repeated',
  category: 'multiplication',
  name: '同じものを繰り返し使う',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    if (d === 3) {
      const m = randInt(rng, 3, 5);
      return {
        params: { digits: m + 1, places: 3, leadingZero: true },
        question: `0から${m}までの${m + 1}種類の数字を使って、3けたの整数を作ります。同じ数字を何回使ってもよいとき、3けたの整数は何個できますか。`,
        instruction: '整数と演算記号を使って式を作ろう。',
        expected: `${m}*${m + 1}*${m + 1}`,
        unit: '個',
        tags: ['repeat'],
        conditions: [`百の位に0は使えないので${m}通り。十の位・一の位は同じ数字を使えるので${m + 1}通りずつ。`, `${m} × ${m + 1} × ${m + 1} で求められる。`],
        hints: ['百の位に0を置くと、3けたの整数にならないよ。', '十の位・一の位は、0も含めてすべての数字を使えるよ。', `百の位は${m}通り、十の位と一の位は${m + 1}通りずつだよ。`],
      };
    }
    if (d === 2 && rng() < 0.35) {
      const k = randInt(rng, 3, 5);
      return {
        params: { choices: 2, places: k },
        question: `○か×で答える問題が${k}問あります。すべての問題に○か×のどちらかで答えるとき、答え方は何通りありますか。`,
        instruction: '整数と演算記号を使って式を作ろう。',
        expected: Array.from({ length: k }, () => '2').join('*'),
        tags: ['repeat'],
        conditions: [`1問ごとに○・×の2通り。${k}問とも同じように2通りずつある。`],
        hints: ['1問目の答え方は何通りかな？', '2問目以降も、答え方は減らないよ。', `2を${k}回かけよう。`],
      };
    }
    const m = d === 1 ? randInt(rng, 3, 5) : randInt(rng, 4, 6);
    const k = d === 1 ? 2 : 3;
    const name = k === 2 ? '2けた' : '3けた';
    return {
      params: { choices: m, places: k },
      question: `1から${m}までの${m}種類の数字を使って、${name}の整数を作ります。同じ数字を何回使ってもよいとき、${name}の整数は何個できますか。`,
      instruction: '整数と演算記号を使って式を作ろう。',
      expected: Array.from({ length: k }, () => String(m)).join('*'),
      unit: '個',
      tags: ['repeat'],
      conditions: [`同じ数字を何回使ってもよいので、どの位も${m}通りずつ選べる。`, `${Array.from({ length: k }, () => m).join(' × ')} で求められる。`],
      hints: ['同じ数字をもう一度使ってもいいかな？', '選ぶたびに、選べる数字の数は減らないよ。', `どの位も${m}通りずつだよ。`],
    };
  },
};

export default [productIndependent, productRepeated];
