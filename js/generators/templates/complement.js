/**
 * カテゴリ⑬ 反対の場合を考える（余事象）
 * - complement-coin     : コインを2〜3回投げて「少なくとも1回は表（裏）」
 * - complement-dice     : 2個のサイコロで「少なくとも一方が6」など
 * - complement-ball     : 戻さずに2個取り出して「少なくとも1個は赤玉」
 * - complement-lottery  : 戻さずに2本引いて「少なくとも1本は当たり」
 * - complement-roulette : 2回回して「少なくとも1回は赤」
 * ★★：反対の条件を問題の中で示す ／ ★★★：選択肢から正しい反対の条件を選ぶ（まぎらわしい選択肢を含む）
 * 確率の問題としてだけ出題する（学習内容「確率」「ミックス」）。
 */
import { pick, randInt } from '../../utils/random.js';
import { atLeastOneChoices } from '../complement-generator.js';
import { coinQuestion } from './coin.js';
import { pairQuestion } from './dice.js';
import { BALL_COLORS, drawQuestion, fitsLimits } from './draw.js';
import { pickBag } from './ball.js';
import { pickLots } from './lottery.js';
import { colorSectors, rouletteQuestion, SECTOR_COLORS } from './roulette.js';

function makeTemplate(id, category, supports, generate) {
  return {
    id, categoryGroup: 'complement', category, grades: ['junior2'], learningContents: ['probability'], supports, generate,
  };
}

const NAMES = { H: '表', T: '裏' };

export const complementCoin = makeTemplate('complement-coin', 'complement-coin', { tree: [2, 3], table: [2, 3] }, ({ type, difficulty, rng }) => {
  const n = type === 'table' ? 2 : pick(rng, [2, 3]);
  const face = pick(rng, ['H', 'T']);
  const other = face === 'H' ? 'T' : 'H';
  const times = n === 2 ? '2回' : '3回';
  return coinQuestion({
    type, difficulty, rng, learningContent: 'probability', n,
    setupOverride: { setup: `1枚のコインを${n}回続けて投げます。`, levels: Array.from({ length: n }, (_, i) => `${i + 1}回目`) },
    cond: { text: `少なくとも1回は${NAMES[face]}が出る`, condition: { operation: 'countItem', item: face, comparison: 'greaterThanOrEqual', value: 1 }, hint1: '', hint2: '' },
    complement: {
      condition: { operation: 'countItem', item: face, comparison: 'equal', value: 0 },
      text: `${times}とも${NAMES[other]}が出る`,
      hint: `${NAMES[face]}が1回も出ない結果を探そう。`,
      choices: atLeastOneChoices({
        item: face, k: n,
        words: {
          correct: `${times}とも${NAMES[other]}が出る`,
          exactlyOne: `${NAMES[face]}がちょうど1回出る`,
          otherAtLeastOne: `少なくとも1回は${NAMES[other]}が出る`,
          all: `${times}とも${NAMES[face]}が出る`,
        },
      }),
    },
  });
});

export const complementDice = makeTemplate('complement-dice', 'complement-dice', { table: [2, 3] }, ({ type, difficulty, rng }) => {
  const kind = pick(rng, ['six', 'one', 'even']);
  const v = (operation, comparison, value) => (value === undefined ? { operation, comparison } : { operation, comparison, value });
  let cond;
  let complement;
  if (kind === 'six' || kind === 'one') {
    const n = kind === 'six' ? 6 : 1;
    const op = kind === 'six' ? 'max' : 'min';
    const cmp = kind === 'six' ? 'lessThanOrEqual' : 'greaterThanOrEqual';
    const val = kind === 'six' ? 5 : 2;
    cond = { text: `少なくとも一方のサイコロで${n}の目が出る`, condition: v(op, 'equal', n), hint1: '', hint2: '' };
    complement = {
      condition: v(op, cmp, val),
      text: `2個とも${n}以外の目が出る`,
      hint: `${n}の行と${n}の列を除いたマスだね。`,
      choiceHint: '「少なくとも一方が〜」の反対は「どちらも〜でない」だよ。',
      choices: [
        { id: 'c-none', label: `2個とも${n}以外の目が出る`, condition: v(op, cmp, val) },
        { id: 'c-both', label: `2個とも${n}の目が出る`, condition: v(kind === 'six' ? 'min' : 'max', 'equal', n) },
        { id: 'c-one', label: `一方だけ${n}の目が出る`, condition: { logic: 'and', conditions: [v(op, 'equal', n), v(kind === 'six' ? 'min' : 'max', kind === 'six' ? 'lessThanOrEqual' : 'greaterThanOrEqual', val)] } },
        { id: 'c-other', label: `少なくとも一方は${n}以外の目が出る`, condition: v(kind === 'six' ? 'min' : 'max', kind === 'six' ? 'lessThanOrEqual' : 'greaterThanOrEqual', val) },
      ],
    };
  } else {
    cond = { text: '少なくとも一方のサイコロで偶数の目が出る', condition: v('product', 'isEven'), hint1: '', hint2: '' };
    complement = {
      condition: v('product', 'isOdd'),
      text: '2個とも奇数の目が出る',
      hint: '奇数の目（1、3、5）どうしのマスを探そう。',
      choiceHint: '「少なくとも一方が偶数」の反対は「どちらも偶数でない（どちらも奇数）」だよ。',
      choices: [
        { id: 'c-none', label: '2個とも奇数の目が出る', condition: v('product', 'isOdd') },
        { id: 'c-both', label: '2個とも偶数の目が出る', condition: { logic: 'and', conditions: [v('min', 'isEven'), v('max', 'isEven')] } },
        { id: 'c-sum', label: '出る目の和が奇数になる', condition: v('sum', 'isOdd') },
        { id: 'c-other', label: '少なくとも一方のサイコロで奇数の目が出る', condition: { logic: 'not', condition: { logic: 'and', conditions: [v('min', 'isEven'), v('max', 'isEven')] } } },
      ],
    };
  }
  return pairQuestion({ type, difficulty, rng, learningContent: 'probability', cellOperation: kind === 'even' ? 'product' : 'tuple', cond, complement, allowFill: false });
});

function drawComplement({ type, difficulty, rng, kind }) {
  const method = 'without';
  const maxN = (() => { for (let n = 6; n >= 3; n -= 1) if (fitsLimits(type, n, method)) return n; return 3; })();
  if (kind === 'ball') {
    const bag = pickBag(rng, { colors: 2, min: 4, max: maxN });
    const g = pick(rng, bag).group;
    const other = bag.find((b) => b.group !== g).group;
    const word = BALL_COLORS[g].word;
    return drawQuestion({
      type, difficulty, rng, learningContent: 'probability', kind: 'ball', groups: bag, method,
      cond: { text: `少なくとも1個は${word}になる`, condition: { operation: 'countItem', item: g, comparison: 'greaterThanOrEqual', value: 1 }, hint1: '', hint2: '' },
      complement: {
        condition: { operation: 'countItem', item: g, comparison: 'equal', value: 0 },
        text: `2個とも${BALL_COLORS[other].word}になる`,
        hint: `${word}が1個もない結果を探そう。`,
        choiceHint: '「少なくとも1個は〜」の反対は「1個も〜でない」だよ。',
        choices: atLeastOneChoices({
          item: g, k: 2,
          words: {
            correct: `2個とも${BALL_COLORS[other].word}になる`,
            exactlyOne: `${word}がちょうど1個になる`,
            otherAtLeastOne: `少なくとも1個は${BALL_COLORS[other].word}になる`,
            all: `2個とも${word}になる`,
          },
        }),
      },
    });
  }
  const lots = pickLots(rng, { min: 4, max: maxN });
  return drawQuestion({
    type, difficulty, rng, learningContent: 'probability', kind: 'lottery', groups: lots, method,
    cond: { text: '少なくとも1本は当たりになる', condition: { operation: 'countItem', item: 'win', comparison: 'greaterThanOrEqual', value: 1 }, hint1: '', hint2: '' },
    complement: {
      condition: { operation: 'countItem', item: 'win', comparison: 'equal', value: 0 },
      text: '2本ともはずれになる',
      hint: '当たりが1本もない結果を探そう。',
      choiceHint: '「少なくとも1本は〜」の反対は「1本も〜でない」だよ。',
      choices: atLeastOneChoices({
        item: 'win', k: 2,
        words: { correct: '2本ともはずれになる', exactlyOne: '当たりがちょうど1本になる', otherAtLeastOne: '少なくとも1本ははずれになる', all: '2本とも当たりになる' },
      }),
    },
  });
}

export const complementBall = makeTemplate('complement-ball', 'complement-ball', { tree: [2, 3], table: [2, 3] }, ({ type, difficulty, rng }) => drawComplement({ type, difficulty, rng, kind: 'ball' }));

export const complementLottery = makeTemplate('complement-lottery', 'complement-lottery', { tree: [2, 3], table: [2, 3] }, ({ type, difficulty, rng }) => drawComplement({ type, difficulty, rng, kind: 'lottery' }));

export const complementRoulette = makeTemplate('complement-roulette', 'complement-roulette', { tree: [2, 3], table: [2, 3] }, ({ type, difficulty, rng }) => {
  const n = type === 'tree' ? randInt(rng, 3, 4) : randInt(rng, 4, 6);
  const items = colorSectors(rng, '', n);
  const ids = items.map((i) => i.id);
  const g = pick(rng, [...new Set(items.map((i) => i.group))]);
  const name = SECTOR_COLORS[g].name;
  const counts = {};
  for (const it of items) counts[it.group] = (counts[it.group] ?? 0) + 1;
  const colorText = Object.entries(counts).map(([c, k]) => `${SECTOR_COLORS[c].name}${k}区画`).join('、');
  return rouletteQuestion({
    type, difficulty, rng, learningContent: 'probability',
    wheels: [{ name: null, items }],
    setup: `${n}等分されたルーレットがあり、${colorText}にぬり分けられています。このルーレットを2回続けて回します。`,
    levels: [{ label: '1回目', choices: ids.slice() }, { label: '2回目', choices: ids.slice() }],
    cond: { text: `少なくとも1回は${name}に止まる`, condition: { operation: 'countItem', item: g, comparison: 'greaterThanOrEqual', value: 1 }, hint1: '', hint2: '' },
    complement: {
      condition: { operation: 'countItem', item: g, comparison: 'equal', value: 0 },
      text: `2回とも${name}以外に止まる`,
      hint: `${name}の区画が1回も出てこない結果を探そう。`,
      choiceHint: '「少なくとも1回は〜」の反対は「1回も〜でない」だよ。',
      choices: atLeastOneChoices({
        item: g, k: 2,
        words: { correct: `2回とも${name}以外に止まる`, exactlyOne: `${name}にちょうど1回止まる`, otherAtLeastOne: `少なくとも1回は${name}以外に止まる`, all: `2回とも${name}に止まる` },
      }),
    },
  });
});

export const COMPLEMENT_TEMPLATES = [complementCoin, complementDice, complementBall, complementLottery, complementRoulette];
