/**
 * 発展学習テンプレート：順列・組合せと確率（中学2年生以上）。
 * probability-simultaneous-draw・probability-ordered-draw・probability-group-selection・probability-complement
 * すべて無作為に選び、同じものを重複して選ばない。分数は [分子|分母] で書く。
 */
import { JUNIOR, randInt, pick } from './common.js';

const EQUAL = 'どの選び方も同様に確からしいものとします。';
const probHints = (whole, part) => [
  `すべての場合の数（分母）は、${whole}`,
  `条件に合う場合の数（分子）は、${part}`,
  '確率は（条件に合う場合の数）÷（すべての場合の数）。分子と分母を同じ数え方（組合せどうし・順列どうし）にそろえよう。',
];

export const probabilitySimultaneousDraw = {
  id: 'probability-simultaneous-draw',
  category: 'pc-probability',
  name: '玉・カードを同時に取り出す',
  grades: JUNIOR,
  difficulties: [2, 3],
  generate(rng, d) {
    const a = randInt(rng, 3, 6);
    const b = randInt(rng, 2, 5);
    if (d === 2) {
      return {
        kind: 'probability',
        params: { red: a, white: b, draw: 2 },
        question: `赤玉${a}個、白玉${b}個が入った袋から、同時に2個の玉を取り出します。2個とも赤玉である確率を求めなさい。${EQUAL}`,
        expected: `[${a}C2|${a + b}C2]`,
        accepted: [`[${a}P2|${a + b}P2]`],
        conditions: [`すべての取り出し方：${a + b}個から2個 → ${a + b}C2。`, `2個とも赤玉：赤玉${a}個から2個 → ${a}C2。`],
        hints: probHints(`${a + b}個から2個を取り出す組合せだよ。`, `赤玉${a}個から2個を取り出す組合せだよ。`),
      };
    }
    const k = 3;
    const x = randInt(rng, 1, 2);
    return {
      kind: 'probability',
      params: {
        red: a, white: b, draw: k, x,
      },
      question: `赤玉${a}個、白玉${b}個が入った袋から、同時に${k}個の玉を取り出します。赤玉がちょうど${x}個である確率を求めなさい。${EQUAL}`,
      expected: `[${a}C${x}*${b}C${k - x}|${a + b}C${k}]`,
      conditions: [`すべての取り出し方：${a + b}C${k}。`, `赤玉${x}個・白玉${k - x}個：${a}C${x} × ${b}C${k - x}。`],
      hints: probHints(`${a + b}個から${k}個を取り出す組合せだよ。`, `赤玉${x}個の選び方と、白玉${k - x}個の選び方をかけ合わせよう。`),
    };
  },
};

export const probabilityOrderedDraw = {
  id: 'probability-ordered-draw',
  category: 'pc-probability',
  name: '順番を区別した取り出し',
  grades: JUNIOR,
  difficulties: [2, 3],
  generate(rng, d) {
    const m = d === 2 ? randInt(rng, 5, 7) : randInt(rng, 7, 9);
    const even = Math.floor(m / 2);
    const odd = m - even;
    const kind = d === 2 ? pick(rng, ['eo', 'oe']) : pick(rng, ['eo', 'oe', 'oo']);
    let cond;
    let num;
    if (kind === 'eo') { cond = '十の位が偶数、一の位が奇数'; num = `${even}*${odd}`; }
    if (kind === 'oe') { cond = '十の位が奇数、一の位が偶数'; num = `${odd}*${even}`; }
    if (kind === 'oo') { cond = '十の位も一の位も奇数'; num = `${odd}P2`; }
    return {
      kind: 'probability',
      params: {
        cards: m, even, odd, pattern: kind,
      },
      question: `1から${m}までの数字を1つずつ書いた${m}枚のカードから、2枚を続けて取り出し、1枚目を十の位、2枚目を一の位として2けたの整数を作ります（取り出したカードは戻しません）。${cond}になる確率を求めなさい。${EQUAL}`,
      expected: `[${num}|${m}P2]`,
      accepted: kind === 'oo' ? [`[${odd}*${odd - 1}|${m}P2]`] : [],
      conditions: [`すべての場合：十の位と一の位は順番を区別するので ${m}P2。`, `条件に合う場合：奇数は${odd}枚、偶数は${even}枚。`],
      hints: probHints(`${m}枚から2枚を選んで並べる順列だよ。`, '十の位と一の位に置けるカードの枚数をかけ合わせよう。'),
      feedback: { 'sample-space': '十の位と一の位は順番があるので、分母は順列で数えたね。分子も順番を区別して数えよう。' },
    };
  },
};

export const probabilityGroupSelection = {
  id: 'probability-group-selection',
  category: 'pc-probability',
  name: 'グループ別の個数を条件とする',
  grades: JUNIOR,
  difficulties: [2, 3],
  generate(rng, d) {
    const a = randInt(rng, 3, 6);
    const b = randInt(rng, 3, 5);
    if (d === 2) {
      return {
        kind: 'probability',
        params: { boys: a, girls: b, draw: 2 },
        question: `男子${a}人、女子${b}人の中から、くじびきで2人の代表を選びます。男子1人、女子1人が選ばれる確率を求めなさい。${EQUAL}`,
        expected: `[${a}*${b}|${a + b}C2]`,
        accepted: [`[${a}C1*${b}C1|${a + b}C2]`],
        conditions: [`すべての選び方：${a + b}C2。`, `男子1人・女子1人：${a} × ${b}。`],
        hints: probHints(`${a + b}人から2人を選ぶ組合せだよ。`, '男子の選び方と女子の選び方をかけ合わせよう。'),
      };
    }
    const x = randInt(rng, 1, 2);
    return {
      kind: 'probability',
      params: {
        boys: a, girls: b, draw: 3, x,
      },
      question: `男子${a}人、女子${b}人の中から、くじびきで3人の代表を選びます。男子${x}人、女子${3 - x}人が選ばれる確率を求めなさい。${EQUAL}`,
      expected: `[${a}C${x}*${b}C${3 - x}|${a + b}C3]`,
      conditions: [`すべての選び方：${a + b}C3。`, `男子${x}人・女子${3 - x}人：${a}C${x} × ${b}C${3 - x}。`],
      hints: probHints(`${a + b}人から3人を選ぶ組合せだよ。`, `男子${x}人の選び方と女子${3 - x}人の選び方をかけ合わせよう。`),
    };
  },
};

export const probabilityComplement = {
  id: 'probability-complement',
  category: 'pc-probability',
  name: '反対の場合を利用する',
  grades: JUNIOR,
  difficulties: [2, 3],
  generate(rng, d) {
    const k = d === 2 ? 2 : 3;
    const a = randInt(rng, 3, 6);
    const b = randInt(rng, k, 5);
    return {
      kind: 'probability',
      params: { red: a, white: b, draw: k },
      question: `赤玉${a}個、白玉${b}個が入った袋から、同時に${k}個の玉を取り出します。少なくとも1個が赤玉である確率を求めなさい。${EQUAL}`,
      expected: `1-[${b}C${k}|${a + b}C${k}]`,
      accepted: [`[${a + b}C${k}-${b}C${k}|${a + b}C${k}]`],
      tags: ['complement'],
      conditions: [`「少なくとも1個が赤玉」の反対は「すべて白玉」。`, `すべて白玉の確率は ${b}C${k} / ${a + b}C${k}。1 からこれを引く。`],
      hints: ['「少なくとも1個が赤玉」の反対は、どんな場合かな？', `すべて白玉になる確率は、${b}C${k} ÷ ${a + b}C${k} だよ。`, '1 から反対の場合の確率を引こう（1 と − は入力パネルで入れられるよ）。'],
      feedback: { 'complement-missing': '「すべて白玉」の確率を求めたなら、1 から引くのを忘れていないかな？' },
    };
  },
};

export default [probabilitySimultaneousDraw, probabilityOrderedDraw, probabilityGroupSelection, probabilityComplement];
