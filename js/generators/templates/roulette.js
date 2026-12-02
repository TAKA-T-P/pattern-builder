/**
 * カテゴリ⑫ ルーレット（等しい大きさの区画に分けたルーレット）
 * - roulette-single      : 1回回す（色・数字）
 * - roulette-number-pair : 2台（または1台を2回）回して、数字の和・差・積
 * - roulette-color-pair  : 1台を2回回して、色が同じ・異なる・指定した色
 * 各区画に止まることは同様に確からしく、2回回すときの結果は互いに関係ないものとする。
 * 同じ色・同じ数字の区画は内部IDを分け、番号付きのラベル（赤①・赤②、1①・1② など）で区別する。
 * 面積の異なる区画（重み付きの確率）は扱わない。
 */
import { buildExperimentQuestion, CIRCLED } from '../probability-generator.js';
import { pick, randInt, shuffled } from '../../utils/random.js';

export const SECTOR_COLORS = Object.freeze({
  red: { name: '赤', color: '#EF4444' },
  blue: { name: '青', color: '#2563EB' },
  yellow: { name: '黄', color: '#CA8A04' },
});
const NUMBER_COLORS = ['#0F766E', '#7C3AED', '#C2410C', '#0369A1', '#BE123C', '#4D7C0F'];

/** 色のルーレット（例：赤3・青2・黄1） */
export function colorSectors(rng, prefix, n) {
  const colors = shuffled(rng, ['red', 'blue', 'yellow']).slice(0, n >= 4 ? 3 : 2);
  const counts = colors.map(() => 1);
  for (let i = colors.length; i < n; i += 1) counts[randInt(rng, 0, colors.length - 1)] += 1;
  const items = [];
  colors.forEach((c, j) => {
    for (let i = 0; i < counts[j]; i += 1) {
      items.push({ id: `${prefix}${c}-${i + 1}`, label: `${SECTOR_COLORS[c].name}${CIRCLED[i]}`, group: c, color: SECTOR_COLORS[c].color });
    }
  });
  return items;
}

/** 数字のルーレット（同じ数字が複数あってもよい。同じ数字には①・②を付ける） */
export function numberSectors(rng, prefix, numbers) {
  const seen = {};
  const totals = {};
  for (const v of numbers) totals[v] = (totals[v] ?? 0) + 1;
  return numbers.map((v, i) => {
    seen[v] = (seen[v] ?? 0) + 1;
    return {
      id: `${prefix}n${i + 1}`,
      label: totals[v] > 1 ? `${v}${CIRCLED[seen[v] - 1]}` : String(v),
      value: v,
      group: `n${v}`,
      color: NUMBER_COLORS[i % NUMBER_COLORS.length],
    };
  });
}

function colorText(items) {
  const counts = {};
  for (const it of items) counts[it.group] = (counts[it.group] ?? 0) + 1;
  return Object.entries(counts).map(([g, c]) => `${SECTOR_COLORS[g].name}${c}区画`).join('、');
}

const NOTE = 'どの区画に止まることも同様に確からしいものとします。また、針が区画の境目に止まることはないものとします。';

function makeTemplate(id, category, supports, generate) {
  return {
    id, categoryGroup: 'roulette', category, grades: ['junior2'], learningContents: ['counting', 'probability'], supports, generate,
  };
}

/** ルーレットの問題（1回または2回） */
export function rouletteQuestion({
  type, difficulty, rng, learningContent, wheels, setup, levels, cond, cellOperation = 'none', complement,
}) {
  const items = [];
  for (const w of wheels) for (const it of w.items) if (!items.some((x) => x.id === it.id)) items.push(it);
  const isProbability = learningContent === 'probability' || Boolean(complement);
  return buildExperimentQuestion({
    type, difficulty, rng, learningContent,
    items,
    levels,
    allowReuse: true,
    condition: cond.condition,
    cond,
    complement,
    noun: '止まり方',
    setup,
    note: isProbability ? `ただし、${NOTE}` : '',
    resultJoiner: '・',
    table: { cellOperation, allowFill: cellOperation !== 'none' && difficulty === 2, fillHint: '行と列の区画の数字を計算しよう。' },
    experimentConfig: { kind: 'roulette', wheels: wheels.map((w) => ({ name: w.name, itemIds: w.items.map((i) => i.id) })) },
    totalExplanation: (total) => (levels.length === 1
      ? `区画は${total}つあり、どの区画に止まることも同様に確からしいので、すべての場合は${total}通りです。`
      : `${levels[0].label}が${levels[0].choices.length}通り、${levels[1].label}が${levels[1].choices.length}通りなので、すべての場合は ${levels[0].choices.length}×${levels[1].choices.length}＝${total}（通り）です。`),
  });
}

export const rouletteSingle = makeTemplate('roulette-single', 'roulette-single', { tree: [1, 2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  const n = randInt(rng, difficulty === 1 ? 3 : 4, 6);
  if (rng() < 0.5) {
    const items = colorSectors(rng, '', n);
    const g = pick(rng, [...new Set(items.map((i) => i.group))]);
    return rouletteQuestion({
      type, difficulty, rng, learningContent,
      wheels: [{ name: null, items }],
      setup: `${n}等分されたルーレットがあり、${colorText(items)}にぬり分けられています。このルーレットを1回回します。`,
      levels: [{ label: '止まる区画', choices: items.map((i) => i.id) }],
      cond: { text: `${SECTOR_COLORS[g].name}の区画に止まる`, condition: { operation: 'countItem', item: g, comparison: 'equal', value: 1 }, hint1: `${SECTOR_COLORS[g].name}の区画はいくつあるかな？`, hint2: '同じ色の区画も、1つずつ別の結果として選ぶよ。' },
    });
  }
  const numbers = Array.from({ length: n }, (_, i) => i + 1);
  const items = numberSectors(rng, '', numbers);
  const kind = pick(rng, ['even', 'atLeast']);
  const k = randInt(rng, 2, n - 1);
  return rouletteQuestion({
    type, difficulty, rng, learningContent,
    wheels: [{ name: null, items }],
    setup: `${n}等分され、1から${n}までの数字が1つずつ書かれたルーレットを1回回します。`,
    levels: [{ label: '止まる区画', choices: items.map((i) => i.id) }],
    cond: kind === 'even'
      ? { text: '偶数の区画に止まる', condition: { operation: 'sum', comparison: 'isEven' }, hint1: '偶数は2でわり切れる数だよ。', hint2: '書かれている数字を1つずつ確かめよう。' }
      : { text: `${k}以上の数の区画に止まる`, condition: { operation: 'sum', comparison: 'greaterThanOrEqual', value: k }, hint1: `「${k}以上」は${k}もふくむよ。`, hint2: '書かれている数字を1つずつ確かめよう。' },
  });
});

export const rouletteNumberPair = makeTemplate('roulette-number-pair', 'roulette-number-pair', { tree: [2, 3], table: [2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  // 2台のルーレット（区画の数は樹形図なら合わせて24通りまで）。★★★では同じ数字の区画をふくむ
  const sizes = type === 'tree' ? pick(rng, [[3, 3], [4, 3], [3, 4], [4, 4]]) : [randInt(rng, 3, 6), randInt(rng, 3, 6)];
  const make = (prefix, size) => {
    if (difficulty === 3 && size >= 4 && rng() < 0.6) {
      const nums = Array.from({ length: size }, (_, i) => Math.min(i + 1, size - 1));
      nums[1] = 1;
      return numberSectors(rng, prefix, nums.sort((a, b) => a - b));
    }
    return numberSectors(rng, prefix, Array.from({ length: size }, (_, i) => i + 1));
  };
  const a = make('a', sizes[0]);
  const b = make('b', sizes[1]);
  const desc = (items) => items.map((i) => i.value).join('、');
  const op = pick(rng, ['sum', 'product', 'difference']);
  const values = [];
  for (const x of a) for (const y of b) values.push(op === 'sum' ? x.value + y.value : op === 'product' ? x.value * y.value : Math.abs(x.value - y.value));
  const target = pick(rng, values);
  const word = { sum: '和', product: '積', difference: '差' }[op];
  return rouletteQuestion({
    type, difficulty, rng, learningContent,
    wheels: [{ name: 'ルーレットA', items: a }, { name: 'ルーレットB', items: b }],
    setup: `数字が書かれた等しい大きさの区画に分けられたルーレットA（${desc(a)}）とルーレットB（${desc(b)}）を1回ずつ回します。`,
    levels: [{ label: 'ルーレットA', choices: a.map((i) => i.id) }, { label: 'ルーレットB', choices: b.map((i) => i.id) }],
    cellOperation: op,
    cond: {
      text: `止まった区画の数の${word}が${target}になる`,
      condition: { operation: op, comparison: 'equal', value: target },
      hint1: op === 'difference' ? '差は「大きい方の数 − 小さい方の数」だよ。' : `2つの数の${word}を1つずつ計算しよう。`,
      hint2: '同じ数字の区画も、別の区画として数えるよ。',
    },
  });
});

export const rouletteColorPair = makeTemplate('roulette-color-pair', 'roulette-color-pair', { tree: [2, 3], table: [2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  const n = type === 'tree' ? randInt(rng, 3, 4) : randInt(rng, 3, 6);
  const items = colorSectors(rng, '', n);
  const ids = items.map((i) => i.id);
  const g = pick(rng, [...new Set(items.map((i) => i.group))]);
  const kind = pick(rng, ['same', 'different', 'both']);
  const cond = {
    same: { text: '2回とも同じ色に止まる', condition: { operation: 'sameGroup', comparison: 'equal', value: true }, hint1: '色だけを見て、2回が同じ色の結果を探そう。', hint2: '赤①と赤②は別の区画だけど、色は同じだね。' },
    different: { text: '2回で異なる色に止まる', condition: { operation: 'sameGroup', comparison: 'equal', value: false }, hint1: '色だけを見て、2回の色がちがう結果を探そう。', hint2: '番号がちがっても、同じ色なら「同じ色」だよ。' },
    both: { text: `2回とも${SECTOR_COLORS[g].name}に止まる`, condition: { operation: 'countItem', item: g, comparison: 'equal', value: 2 }, hint1: `1回目も2回目も${SECTOR_COLORS[g].name}の結果を探そう。`, hint2: '同じ区画に2回止まることもあるね。' },
  }[kind];
  return rouletteQuestion({
    type, difficulty, rng, learningContent,
    wheels: [{ name: null, items }],
    setup: `${n}等分されたルーレットがあり、${colorText(items)}にぬり分けられています。このルーレットを2回続けて回します。`,
    levels: [{ label: '1回目', choices: ids.slice() }, { label: '2回目', choices: ids.slice() }],
    cond,
  });
});

export const ROULETTE_TEMPLATES = [rouletteSingle, rouletteNumberPair, rouletteColorPair];
