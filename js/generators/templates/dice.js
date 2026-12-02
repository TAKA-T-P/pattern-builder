/**
 * カテゴリ⑧ サイコロ（1〜6の目が同様に確からしいサイコロ）
 * - dice-single       : 1個のサイコロ（樹形図。確率0・1の問題も少しだけ作る）
 * - dice-sum          : 2個の目の和（表。確率0・1の問題も少しだけ作る）
 * - dice-difference   : 2個の目の差（大きい方 − 小さい方）
 * - dice-product      : 2個の目の積
 * - dice-same         : 同じ目・異なる目
 * - dice-max-min      : 大きい方の目・小さい方の目
 * - dice-prime-square : 和が素数・積が平方数など
 * - dice-compound     : 複数の条件
 * 2個のサイコロは36通りで樹形図の上限（24通り）を超えるので、表で出題する。
 * 2個のサイコロは「大小」「赤と青」のように区別できる言い方にする。表の対角線（同じ目）も起こる場合。
 */
import { buildExperimentQuestion } from '../probability-generator.js';
import { pick, randInt } from '../../utils/random.js';
import { EXTREME_RATE } from './coin.js';

const FACES = [1, 2, 3, 4, 5, 6];
const NOTE = 'どの目が出ることも同様に確からしいものとします。';
const PAIRS = [
  { setup: '大小2個のサイコロを同時に投げます。', row: '大きいサイコロ', col: '小さいサイコロ' },
  { setup: '赤と青の2個のサイコロを同時に投げます。', row: '赤のサイコロ', col: '青のサイコロ' },
];

const v = (operation, comparison, value) => (value === undefined ? { operation, comparison } : { operation, comparison, value });

/** 1個のサイコロ（樹形図・1階層） */
function singleQuestion({ type, difficulty, rng, learningContent, cond, extreme = false }) {
  const items = FACES.map((f) => ({ id: String(f), label: String(f), value: f, color: '#0F766E' }));
  return buildExperimentQuestion({
    type, difficulty, rng, learningContent,
    items,
    levels: [{ label: '出る目', choices: items.map((i) => i.id) }],
    allowReuse: true,
    condition: cond.condition,
    cond,
    extreme,
    noun: '目の出方',
    setup: '1個のサイコロを1回投げます。',
    note: learningContent === 'probability' ? `ただし、${NOTE}` : '',
    totalExplanation: (total) => `目の出方は1〜6の${total}通りです。`,
  });
}

/** 2個のサイコロ（表） */
export function pairQuestion({
  type, difficulty, rng, learningContent, cond, cellOperation, extreme = false, complement, allowFill,
}) {
  const p = pick(rng, PAIRS);
  return buildExperimentQuestion({
    type, difficulty, rng, learningContent,
    items: [],
    levels: [{ label: p.row, choices: FACES.slice() }, { label: p.col, choices: FACES.slice() }],
    allowReuse: true,
    condition: cond.condition,
    cond,
    complement,
    extreme,
    noun: '目の出方',
    setup: p.setup,
    note: learningContent === 'probability' || complement ? `ただし、${NOTE}` : '',
    table: {
      rowTitle: p.row, columnTitle: p.col, cornerLabel: '', cellOperation,
      allowFill: allowFill ?? difficulty === 2,
      fillHint: { sum: '行の目と列の目をたそう。', difference: '大きい方の目から小さい方の目を引こう。', product: '行の目と列の目をかけよう。', max: '大きい方の目を書こう。', min: '小さい方の目を書こう。' }[cellOperation],
    },
    totalExplanation: (total) => `目の出方は、6×6＝${total}（通り）です。`,
  });
}

function makeTemplate(id, category, supports, generate) {
  return {
    id, categoryGroup: 'dice', category, grades: ['junior2'], learningContents: ['counting', 'probability'], supports, generate,
  };
}

export const diceSingle = makeTemplate('dice-single', 'dice-single', { tree: [1, 2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  if (learningContent === 'probability' && rng() < EXTREME_RATE) {
    const zero = rng() < 0.5;
    return singleQuestion({
      type, difficulty, rng, learningContent, extreme: true,
      cond: zero
        ? { text: '7の目が出る', condition: v('sum', 'equal', 7), hint1: 'サイコロの目は1から6までだね。', hint2: '条件に合う結果がないときは、何も選ばずに答え合わせをしよう。' }
        : { text: '6以下の目が出る', condition: v('sum', 'lessThanOrEqual', 6), hint1: 'サイコロの目は1から6までだね。', hint2: 'どの目も6以下だね。' },
    });
  }
  const kinds = difficulty === 1 ? ['number', 'even', 'odd'] : ['even', 'odd', 'multiple', 'atLeast', 'prime'];
  const kind = pick(rng, kinds);
  const n = randInt(rng, 1, 6);
  const atLeast = randInt(rng, 3, 5);
  const cond = {
    number: { text: `${n}の目が出る`, condition: v('sum', 'equal', n), hint1: `${n}の目だけを探そう。`, hint2: '目は1から6まで1つずつあるね。' },
    even: { text: '偶数の目が出る', condition: v('sum', 'isEven'), hint1: '偶数は2でわり切れる数だよ。', hint2: '2、4、6が偶数だね。' },
    odd: { text: '奇数の目が出る', condition: v('sum', 'isOdd'), hint1: '奇数は2でわり切れない数だよ。', hint2: '1、3、5が奇数だね。' },
    multiple: { text: '3の倍数の目が出る', condition: v('sum', 'multipleOf', 3), hint1: '3の倍数は3でわり切れる数だよ。', hint2: '1から6の中では3と6だね。' },
    atLeast: { text: `${atLeast}以上の目が出る`, condition: v('sum', 'greaterThanOrEqual', atLeast), hint1: `「${atLeast}以上」は${atLeast}もふくむよ。`, hint2: `${atLeast}から6までの目を選ぼう。` },
    prime: { text: '素数の目が出る', condition: v('sum', 'isPrime'), hint1: '素数は、1とその数自身でしかわり切れない2以上の数だよ。', hint2: '1は素数ではないよ。2、3、5が素数だね。' },
  }[kind];
  return singleQuestion({ type, difficulty, rng, learningContent, cond });
});

export const diceSum = makeTemplate('dice-sum', 'dice-sum', { table: [1, 2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  if (learningContent === 'probability' && rng() < EXTREME_RATE) {
    const zero = rng() < 0.5;
    return pairQuestion({
      type, difficulty, rng, learningContent, cellOperation: 'sum', extreme: true,
      cond: zero
        ? { text: '出る目の和が13になる', condition: v('sum', 'equal', 13), hint1: '和がいちばん大きくなるのは6と6のときだね。', hint2: '条件に合うマスがないときは、何も選ばずに答え合わせをしよう。' }
        : { text: '出る目の和が12以下になる', condition: v('sum', 'lessThanOrEqual', 12), hint1: '和がいちばん大きくなるのは6と6のときだね。', hint2: 'どのマスの和も12以下だね。' },
    });
  }
  const kind = pick(rng, difficulty === 1 ? ['equal'] : ['equal', 'atLeast', 'atMost', 'multiple']);
  let cond;
  if (kind === 'equal') {
    const s = randInt(rng, 3, 11);
    cond = { text: `出る目の和が${s}になる`, condition: v('sum', 'equal', s), hint1: `和が${s}になるマスを探そう。`, hint2: '和が同じマスは、ななめに並んでいるね。' };
  } else if (kind === 'atLeast') {
    const s = randInt(rng, 8, 11);
    cond = { text: `出る目の和が${s}以上になる`, condition: v('sum', 'greaterThanOrEqual', s), hint1: `「${s}以上」は${s}もふくむよ。`, hint2: '表の右下のあたりを見てみよう。' };
  } else if (kind === 'atMost') {
    const s = randInt(rng, 3, 6);
    cond = { text: `出る目の和が${s}以下になる`, condition: v('sum', 'lessThanOrEqual', s), hint1: `「${s}以下」は${s}もふくむよ。`, hint2: '表の左上のあたりを見てみよう。' };
  } else {
    const m = pick(rng, [3, 4, 5]);
    cond = { text: `出る目の和が${m}の倍数になる`, condition: v('sum', 'multipleOf', m), hint1: `${m}の倍数は${m}でわり切れる数だよ。`, hint2: `和が${m}、${m * 2}${m * 3 <= 12 ? `、${m * 3}` : ''}になるマスを探そう。` };
  }
  return pairQuestion({ type, difficulty, rng, learningContent, cellOperation: 'sum', cond });
});

export const diceDifference = makeTemplate('dice-difference', 'dice-difference', { table: [1, 2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  const kind = pick(rng, difficulty === 1 ? ['equal'] : ['equal', 'atLeast', 'atMost']);
  let cond;
  if (kind === 'equal') {
    const d = randInt(rng, 1, 4);
    cond = { text: `出る目の差が${d}になる`, condition: v('difference', 'equal', d), hint1: '差は「大きい方の目 − 小さい方の目」だよ。', hint2: `差が${d}になるマスは、ななめに並んでいるね。` };
  } else if (kind === 'atLeast') {
    const d = randInt(rng, 3, 4);
    cond = { text: `出る目の差が${d}以上になる`, condition: v('difference', 'greaterThanOrEqual', d), hint1: '差は「大きい方の目 − 小さい方の目」だよ。', hint2: `「${d}以上」は${d}もふくむよ。` };
  } else {
    cond = { text: '出る目の差が1以下になる', condition: v('difference', 'lessThanOrEqual', 1), hint1: '差が0（同じ目）の場合もふくむよ。', hint2: '対角線とそのとなりのマスを見てみよう。' };
  }
  return pairQuestion({ type, difficulty, rng, learningContent, cellOperation: 'difference', cond });
});

export const diceProduct = makeTemplate('dice-product', 'dice-product', { table: [1, 2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  const kind = pick(rng, difficulty === 1 ? ['even', 'odd'] : ['even', 'odd', 'multiple', 'atLeast']);
  let cond;
  if (kind === 'even') cond = { text: '出る目の積が偶数になる', condition: v('product', 'isEven'), hint1: 'どちらか一方でも偶数なら、積は偶数になるよ。', hint2: '両方とも奇数のときだけ、積は奇数になるね。' };
  else if (kind === 'odd') cond = { text: '出る目の積が奇数になる', condition: v('product', 'isOdd'), hint1: '両方とも奇数のときだけ、積は奇数になるよ。', hint2: '奇数の目は1、3、5だね。' };
  else if (kind === 'multiple') {
    const m = pick(rng, [3, 4, 6]);
    cond = { text: `出る目の積が${m}の倍数になる`, condition: v('product', 'multipleOf', m), hint1: `${m}の倍数は${m}でわり切れる数だよ。`, hint2: '1行ずつ、積を計算して確かめよう。' };
  } else {
    const s = pick(rng, [12, 15, 18, 20]);
    cond = { text: `出る目の積が${s}以上になる`, condition: v('product', 'greaterThanOrEqual', s), hint1: `「${s}以上」は${s}もふくむよ。`, hint2: '表の右下のあたりを見てみよう。' };
  }
  return pairQuestion({ type, difficulty, rng, learningContent, cellOperation: 'product', cond });
});

export const diceSame = makeTemplate('dice-same', 'dice-same', { table: [1, 2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  const same = rng() < 0.6;
  const cond = same
    ? { text: '2個とも同じ目が出る', condition: v('same', 'equal', true), hint1: '(1,1)のように、同じ目が並ぶマスを探そう。', hint2: '左上から右下への対角線のマスだね。' }
    : { text: '2個が異なる目になる', condition: v('same', 'equal', false), hint1: '同じ目のマス以外を選ぼう。', hint2: '左上から右下への対角線以外のマスだね。' };
  return pairQuestion({ type, difficulty, rng, learningContent, cellOperation: 'tuple', cond, allowFill: false });
});

export const diceMaxMin = makeTemplate('dice-max-min', 'dice-max-min', { table: [2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  const kind = pick(rng, ['max', 'min', 'maxAtMost']);
  let cond;
  let op;
  if (kind === 'max') {
    const n = randInt(rng, 2, 6);
    op = 'max';
    cond = { text: `大きい方の目が${n}になる`, condition: v('max', 'equal', n), hint1: '同じ目のときは、その目が「大きい方の目」だよ。', hint2: `${n}の行と${n}の列の、${n}以下の目のマスを見てみよう。` };
  } else if (kind === 'min') {
    const n = randInt(rng, 1, 5);
    op = 'min';
    cond = { text: `小さい方の目が${n}になる`, condition: v('min', 'equal', n), hint1: '同じ目のときは、その目が「小さい方の目」だよ。', hint2: `${n}の行と${n}の列の、${n}以上の目のマスを見てみよう。` };
  } else {
    const n = randInt(rng, 2, 4);
    op = 'max';
    cond = { text: `大きい方の目が${n}以下になる`, condition: v('max', 'lessThanOrEqual', n), hint1: '2個とも、その数以下の目になる場合だよ。', hint2: '表の左上の正方形の部分を見てみよう。' };
  }
  return pairQuestion({ type, difficulty, rng, learningContent, cellOperation: op, cond });
});

export const dicePrimeSquare = makeTemplate('dice-prime-square', 'dice-prime-square', { table: [2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  const kind = pick(rng, ['sumPrime', 'productSquare', 'sumSquare']);
  const table = {
    sumPrime: ['sum', { text: '出る目の和が素数になる', condition: v('sum', 'isPrime'), hint1: '素数は、1とその数自身でしかわり切れない2以上の数だよ。', hint2: '2から12の中の素数は、2、3、5、7、11だね。' }],
    productSquare: ['product', { text: '出る目の積が平方数になる', condition: v('product', 'isPerfectSquare'), hint1: '平方数は、同じ数を2回かけてできる数（1、4、9…）だよ。', hint2: '1から36の中の平方数は、1、4、9、16、25、36だね。' }],
    sumSquare: ['sum', { text: '出る目の和が平方数になる', condition: v('sum', 'isPerfectSquare'), hint1: '平方数は、同じ数を2回かけてできる数（1、4、9…）だよ。', hint2: '2から12の中の平方数は、4と9だね。' }],
  }[kind];
  return pairQuestion({ type, difficulty, rng, learningContent, cellOperation: table[0], cond: table[1] });
});

export const diceCompound = makeTemplate('dice-compound', 'dice-compound', { table: [2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  const kind = pick(rng, ['evenDifferent', 'sumAndSame', 'productOr']);
  let cond;
  let op = 'sum';
  if (kind === 'evenDifferent') {
    cond = {
      text: '出る目の和が偶数で、2個が異なる目になる',
      condition: { logic: 'and', conditions: [v('sum', 'isEven'), v('same', 'equal', false)] },
      hint1: 'まず、和が偶数になるマスを考えよう。', hint2: 'その中から、同じ目のマス（対角線）を除こう。',
    };
  } else if (kind === 'sumAndSame') {
    const s = pick(rng, [6, 8]);
    cond = {
      text: `出る目の和が${s}以上で、2個が同じ目になる`,
      condition: { logic: 'and', conditions: [v('sum', 'greaterThanOrEqual', s), v('same', 'equal', true)] },
      hint1: '同じ目のマス（対角線）だけを見よう。', hint2: `その中で、和が${s}以上のマスを選ぼう。`,
    };
  } else {
    op = 'product';
    cond = {
      text: '出る目の積が6の倍数か、2個が同じ目になる',
      condition: { logic: 'or', conditions: [v('product', 'multipleOf', 6), v('same', 'equal', true)] },
      hint1: '「または」なので、どちらか一方に当てはまればいいよ。', hint2: '両方に当てはまるマスを2回数えないように注意しよう。',
    };
  }
  return pairQuestion({ type, difficulty, rng, learningContent, cellOperation: op, cond });
});

export const DICE_TEMPLATES = [diceSingle, diceSum, diceDifference, diceProduct, diceSame, diceMaxMin, dicePrimeSquare, diceCompound];
