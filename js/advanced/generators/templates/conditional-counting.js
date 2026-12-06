/**
 * 発展学習テンプレート：条件のある場合の数（7種類）。
 * condition-include・condition-exclude・condition-fixed-position・condition-adjacent・condition-not-adjacent・
 * condition-group-selection・condition-complement-or-leading-zero（内部で「反対の場合」「先頭の0」の2つに分ける）
 */
import {
  BOTH, fallingText, pick, randInt,
} from './common.js';

const fixedFeedback = {
  'nr-mismatch': '必ず入る人（入らない人）を先に決めておくと、残りの人数と選ぶ人数はいくつになるかな？',
  'fixed-condition': '必ず入る人（入らない人）を先に決めておくと、残りの人数と選ぶ人数はいくつになるかな？',
};

export const conditionInclude = {
  id: 'condition-include',
  category: 'conditional-counting',
  name: '特定の人・物を必ず含む',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    if (d === 3) {
      const n = randInt(rng, 7, 11);
      const r = randInt(rng, 3, 5);
      return {
        params: { n, r, fixed: 2 },
        question: `${n}人の中から${r}人を選びます。AさんとBさんの2人を必ず含む選び方は、何通りありますか。`,
        expected: `${n - 2}C${r - 2}`,
        tags: ['fixed'],
        feedback: fixedFeedback,
        conditions: [`AさんとBさんは先に選んでおく。残りの${n - 2}人から${r - 2}人を選ぶ。`, `${n - 2}C${r - 2}`],
        hints: ['AさんとBさんは、もう選ばれていると考えよう。', `残りは何人の中から何人を選べばいいかな？`, `残りの${n - 2}人から${r - 2}人を選ぶ組合せだよ。`],
      };
    }
    const n = d === 1 ? randInt(rng, 5, 7) : randInt(rng, 7, 10);
    const r = d === 1 ? randInt(rng, 2, 3) : randInt(rng, 3, 4);
    return {
      params: { n, r, fixed: 1 },
      question: `${n}人の中から${r}人の代表を選びます。Aさんを必ず含む選び方は、何通りありますか。`,
      expected: `${n - 1}C${r - 1}`,
      accepted: [`${n}C${r}-${n - 1}C${r}`],
      tags: ['fixed'],
      feedback: fixedFeedback,
      conditions: [`Aさんを先に選んでおく。残りの${n - 1}人から${r - 1}人を選ぶ。`, `${n - 1}C${r - 1}（別解：全体 ${n}C${r} から Aさんを含まない ${n - 1}C${r} を引く）`],
      hints: ['Aさんは、もう選ばれていると考えよう。', '残りは何人の中から何人を選べばいいかな？', `残りの${n - 1}人から${r - 1}人を選ぶ組合せだよ。`],
      alternatives: [`${n}C${r} − ${n - 1}C${r}（全体から Aさんを含まない選び方を引く）`],
    };
  },
};

export const conditionExclude = {
  id: 'condition-exclude',
  category: 'conditional-counting',
  name: '特定の人・物を含まない',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    if (d === 3) {
      const n = randInt(rng, 7, 11);
      const r = randInt(rng, 3, 4);
      return {
        params: { n, r, excluded: 2 },
        question: `${n}人の中から${r}人を選びます。AさんもBさんも含まない選び方は、何通りありますか。`,
        expected: `${n - 2}C${r}`,
        tags: ['fixed'],
        feedback: fixedFeedback,
        conditions: [`AさんとBさんを除いた${n - 2}人から${r}人を選ぶ。`, `${n - 2}C${r}`],
        hints: ['AさんとBさんは、はじめから候補に入れないで考えよう。', '候補は何人になるかな？', `${n - 2}人から${r}人を選ぶ組合せだよ。`],
      };
    }
    const n = d === 1 ? randInt(rng, 5, 7) : randInt(rng, 7, 10);
    const r = d === 1 ? randInt(rng, 2, 3) : randInt(rng, 3, 4);
    return {
      params: { n, r, excluded: 1 },
      question: `${n}人の中から${r}人の代表を選びます。Aさんを含まない選び方は、何通りありますか。`,
      expected: `${n - 1}C${r}`,
      accepted: [`${n}C${r}-${n - 1}C${r - 1}`],
      tags: ['fixed'],
      feedback: fixedFeedback,
      conditions: [`Aさんを除いた${n - 1}人から${r}人を選ぶ。`, `${n - 1}C${r}`],
      hints: ['Aさんは、はじめから候補に入れないで考えよう。', '候補は何人になるかな？', `${n - 1}人から${r}人を選ぶ組合せだよ。`],
      alternatives: [`${n}C${r} − ${n - 1}C${r - 1}（全体から Aさんを含む選び方を引く）`],
    };
  },
};

export const conditionFixedPosition = {
  id: 'condition-fixed-position',
  category: 'conditional-counting',
  name: '位置を固定する',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    if (d === 3) {
      const n = randInt(rng, 6, 8);
      return {
        params: { n, fixed: 2 },
        question: `${n}人が横一列に並びます。Aさんが左はし、Bさんが右はしに並ぶ並び方は、何通りありますか。`,
        expected: `${n - 2}!`,
        tags: ['fixed'],
        conditions: [`両はしのAさん・Bさんは決まっている。残りの${n - 2}人を間に並べる。`, `${n - 2}! ＝ ${fallingText(n - 2, n - 2)}`],
        hints: ['AさんとBさんの場所は、もう決まっているね。', '残りの人を、残りの場所に並べよう。', `残りの${n - 2}人をすべて並べる式だよ。`],
      };
    }
    const n = d === 1 ? randInt(rng, 4, 6) : randInt(rng, 5, 8);
    const pos = pick(rng, ['左はし', '右はし']);
    return {
      params: { n, fixed: 1 },
      question: `${n}人が横一列に並びます。Aさんが${pos}に並ぶ並び方は、何通りありますか。`,
      expected: `${n - 1}!`,
      tags: ['fixed'],
      conditions: [`Aさんの場所は決まっている。残りの${n - 1}人を残りの場所に並べる。`, `${n - 1}! ＝ ${fallingText(n - 1, n - 1)}`],
      hints: ['Aさんの場所は、もう決まっているね。', '残りの人を、残りの場所に並べよう。', `残りの${n - 1}人をすべて並べる式だよ。`],
    };
  },
};

export const conditionAdjacent = {
  id: 'condition-adjacent',
  category: 'conditional-counting',
  name: '隣り合う',
  grades: BOTH,
  difficulties: [2, 3],
  generate(rng, d) {
    if (d === 3 && rng() < 0.5) {
      const n = randInt(rng, 6, 8);
      return {
        params: { n, together: 3 },
        question: `${n}人が横一列に並びます。Aさん・Bさん・Cさんの3人が続けて並ぶ並び方は、何通りありますか。`,
        expected: `${n - 2}!*3!`,
        accepted: [`3!*${n - 2}!`],
        conditions: [`3人を1つのまとまりと考えると、並べるものは${n - 2}個 → ${n - 2}!。`, 'まとまりの中の3人の並び方 → 3!。', `${n - 2}! × 3!`],
        hints: ['A・B・Cの3人を1つのまとまりと考えよう。', 'まとまりと残りの人を合わせると、いくつ並べるかな？', 'まとまりの中の3人の並び方もかけよう。'],
      };
    }
    const n = d === 2 ? randInt(rng, 5, 7) : randInt(rng, 7, 8);
    return {
      params: { n, together: 2 },
      question: `${n}人が横一列に並びます。AさんとBさんが隣り合う並び方は、何通りありますか。`,
      expected: `${n - 1}!*2`,
      accepted: [`2*${n - 1}!`, `${n - 1}!*2!`],
      conditions: [`AさんとBさんを1つのまとまりと考えると、並べるものは${n - 1}個 → ${n - 1}!。`, 'まとまりの中の並び方（AB・BA）→ 2通り。', `${n - 1}! × 2`],
      hints: ['AさんとBさんを1つのまとまりと考えよう。', 'まとまりと残りの人を合わせると、いくつ並べるかな？', 'まとまりの中の並び方（AB と BA）もかけよう。'],
      feedback: { 'nr-mismatch': 'AさんとBさんのまとまりを1つと数えると、並べるものはいくつになるかな？' },
    };
  },
};

export const conditionNotAdjacent = {
  id: 'condition-not-adjacent',
  category: 'conditional-counting',
  name: '隣り合わない',
  grades: BOTH,
  difficulties: [3],
  generate(rng) {
    const n = randInt(rng, 5, 7);
    const m = n - 1;
    return {
      params: { n },
      question: `${n}人が横一列に並びます。AさんとBさんが隣り合わない並び方は、何通りありますか。`,
      expected: `${n}!-${m}!*2`,
      accepted: [`${n}!-2*${m}!`, `${n}!-${m}!*2!`, `${n - 2}!*${m}P2`, `${n - 2}!*${m}C2*2!`, `${n - 2}!*${m}C2*2`],
      tags: ['complement'],
      conditions: [`すべての並び方 ${n}! から、隣り合う並び方 ${m}! × 2 を引く。`, `（別解）A・B以外の${n - 2}人を並べて（${n - 2}!）、間と両はしの${m}か所から2か所を選んでA・Bを並べる（${m}P2）。`],
      hints: ['「隣り合わない」の反対は「隣り合う」だよ。', 'すべての並び方から、隣り合う並び方を引こう。', `隣り合う並び方は、2人をまとめて ${m}! × 2 だよ。`],
      alternatives: [`${n - 2}! × ${m}P2（ほかの人を並べてから、すき間に A・B を入れる）`],
    };
  },
};

export const conditionGroupSelection = {
  id: 'condition-group-selection',
  category: 'conditional-counting',
  name: 'グループごとに選ぶ',
  grades: BOTH,
  difficulties: [2, 3],
  generate(rng, d) {
    const a = d === 2 ? randInt(rng, 4, 6) : randInt(rng, 5, 8);
    const b = d === 2 ? randInt(rng, 3, 5) : randInt(rng, 4, 7);
    const x = d === 2 ? randInt(rng, 1, 2) : randInt(rng, 2, 3);
    let y = d === 2 ? (x === 1 ? 2 : 1) : randInt(rng, 1, 3);
    if (y > b) y = b;
    return {
      params: {
        boys: a, girls: b, x, y,
      },
      question: `男子${a}人、女子${b}人の中から、男子${x}人と女子${y}人を選びます。選び方は何通りありますか。`,
      expected: `${a}C${x}*${b}C${y}`,
      conditions: [`男子の選び方 ${a}C${x} 通りのそれぞれに、女子の選び方 ${b}C${y} 通りがある。`, `${a}C${x} × ${b}C${y}`],
      hints: ['男子の選び方と女子の選び方に分けて考えよう。', 'それぞれは組合せで求められるよ。', '男子の選び方と女子の選び方をかけ合わせよう。'],
      feedback: { 'sum-product': '男子を選んで、さらに女子も選ぶので、足し算ではなくかけ算だよ。' },
    };
  },
};

export const conditionComplementOrLeadingZero = {
  id: 'condition-complement-or-leading-zero',
  category: 'conditional-counting',
  name: '反対の場合・先頭の0',
  grades: BOTH,
  difficulties: [2, 3],
  /** 内部で2つのサブテンプレートに分ける */
  subTemplates: ['complement', 'leading-zero'],
  generate(rng, d) {
    const sub = d === 2 ? 'leading-zero' : pick(rng, ['complement', 'leading-zero']);
    if (sub === 'complement') {
      const a = randInt(rng, 4, 6);
      const b = randInt(rng, 3, 5);
      const r = 3;
      return {
        params: {
          sub, boys: a, girls: b, r,
        },
        question: `男子${a}人、女子${b}人の中から${r}人を選びます。女子を少なくとも1人含む選び方は、何通りありますか。`,
        expected: `${a + b}C${r}-${a}C${r}`,
        tags: ['complement'],
        conditions: [`「女子を少なくとも1人含む」の反対は「女子を1人も含まない（男子だけ）」。`, `全体 ${a + b}C${r} から、男子だけの ${a}C${r} を引く。`],
        hints: ['「少なくとも1人」の反対は、どんな場合かな？', '女子が1人もいない選び方は、男子だけから選ぶ場合だよ。', '全体の選び方から、男子だけの選び方を引こう。'],
      };
    }
    const m = randInt(rng, 4, 6);
    if (d === 2) {
      return {
        params: { sub, cards: m + 1, digits: 2 },
        question: `0から${m}までの${m + 1}枚のカードから異なる2枚を選んで並べ、2けたの整数を作ります。2けたの整数は何個できますか。`,
        expected: `${m}*${m}`,
        accepted: [`${m + 1}P2-${m}`, `${m + 1}P2-${m}P1`],
        unit: '個',
        tags: ['leading-zero'],
        conditions: [`十の位には0を置けないので${m}通り。一の位は残りの${m}枚（0を含む）から選ぶので${m}通り。`, `${m} × ${m}（別解：${m + 1}P2 から十の位が0の${m}個を引く）`],
        hints: ['十の位に0を置くと、2けたの整数にならないね。', '十の位を先に決めよう。一の位は何通り残るかな？', `十の位は${m}通り、一の位も${m}通りだよ。`],
        feedback: { 'pc-confusion': '十の位に0は置けないよ。順列をそのまま使うと、先頭が0の場合も入ってしまうね。' },
      };
    }
    return {
      params: { sub, cards: m + 1, digits: 3 },
      question: `0から${m}までの${m + 1}枚のカードから異なる3枚を選んで並べ、3けたの整数を作ります。3けたの整数は何個できますか。`,
      expected: `${m}*${m}*${m - 1}`,
      accepted: [`${m}*${m}P2`, `${m + 1}P3-${m}P2`],
      unit: '個',
      tags: ['leading-zero'],
      conditions: [`百の位には0を置けないので${m}通り。十の位は残りの${m}枚から、一の位は残りの${m - 1}枚から。`, `${m} × ${m} × ${m - 1}（別解：${m + 1}P3 から百の位が0の ${m}P2 個を引く）`],
      hints: ['百の位に0を置くと、3けたの整数にならないね。', '百の位を先に決めよう。0は十の位・一の位には置けるよ。', `百の位は${m}通り、十の位は${m}通り、一の位は${m - 1}通りだよ。`],
      alternatives: [`${m + 1}P3 − ${m}P2（先頭が0のものを引く）`],
      feedback: { 'pc-confusion': '百の位に0は置けないよ。順列をそのまま使うと、先頭が0の場合も入ってしまうね。' },
    };
  },
};

export default [
  conditionInclude, conditionExclude, conditionFixedPosition, conditionAdjacent, conditionNotAdjacent,
  conditionGroupSelection, conditionComplementOrLeadingZero,
];
