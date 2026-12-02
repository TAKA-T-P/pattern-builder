/**
 * カテゴリ⑦ コイン（表・裏が同様に確からしいコイン）
 * - coin-single      : 1回投げる
 * - coin-exact-count : 表（裏）がちょうど○回出る（確率0・1の問題も少しだけ作る）
 * - coin-all-same    : すべて同じ面が出る
 * - coin-at-least    : 表（裏）が○回以上出る
 * - coin-position    : 指定した回の表・裏
 * - coin-compound    : 複数の条件
 * 樹形図は1〜3回、表は2回。複数枚を同時に投げるときは「A・B」のように区別できる言い方にする。
 */
import { buildExperimentQuestion } from '../probability-generator.js';
import { pick, randInt } from '../../utils/random.js';

export const COIN_ITEMS = Object.freeze([
  { id: 'H', label: '表', group: 'heads', color: '#D97706' },
  { id: 'T', label: '裏', group: 'tails', color: '#475569' },
]);
const NAMES = { H: '表', T: '裏' };
const NOTE = '表と裏の出方は同様に確からしいものとします。';
/** 確率0・1の問題を作る割合（確率の問題のうち） */
export const EXTREME_RATE = 0.08;

/** 投げ方（1枚を続けて投げる／区別できる複数枚を同時に投げる） */
function tossSetup(rng, n) {
  if (n === 1) return { setup: '1枚のコインを1回投げます。', levels: ['1回目'] };
  if (rng() < 0.5) {
    return { setup: `1枚のコインを${n}回続けて投げます。`, levels: Array.from({ length: n }, (_, i) => `${i + 1}回目`) };
  }
  const names = ['A', 'B', 'C'].slice(0, n);
  return { setup: `${names.join('・')}の${n}枚のコインを同時に1回投げます。`, levels: names.map((x) => `${x}のコイン`) };
}

/** コインの実験の問題 */
export function coinQuestion({
  type, difficulty, rng, learningContent, n, cond, extreme = false, complement, setupOverride,
}) {
  const toss = setupOverride ?? tossSetup(rng, n);
  const levels = toss.levels.map((label) => ({ label, choices: ['H', 'T'] }));
  const isProbability = learningContent === 'probability' || Boolean(complement);
  return buildExperimentQuestion({
    type,
    difficulty,
    rng,
    learningContent,
    items: COIN_ITEMS.map((i) => ({ ...i })),
    levels,
    allowReuse: true,
    condition: cond.condition,
    cond,
    complement,
    extreme,
    noun: '出方',
    setup: toss.setup,
    note: isProbability ? `ただし、${NOTE}` : '',
    resultJoiner: '',
    table: { cellOperation: 'pair', pairJoiner: '', allowFill: difficulty === 2, fillHint: `${levels[0].label}と${levels[1]?.label ?? ''}の面を順に並べよう。` },
    totalExplanation: (total) => (n === 1 ? `表と裏の出方は${total}通りです。` : `表と裏の出方は、${Array(n).fill('2').join('×')}＝${total}（通り）です。`),
  });
}

const count = (face, comparison, value) => ({ operation: 'countItem', item: face, comparison, value });

function sizes(type, list) {
  return type === 'table' ? 2 : list;
}

export const coinSingle = {
  id: 'coin-single',
  categoryGroup: 'coin',
  category: 'coin-toss',
  grades: ['junior2'],
  learningContents: ['counting', 'probability'],
  supports: { tree: [1, 2] },
  generate({ type, difficulty, rng, learningContent }) {
    const face = pick(rng, ['H', 'T']);
    return coinQuestion({
      type, difficulty, rng, learningContent, n: 1,
      cond: {
        text: `${NAMES[face]}が出る`, condition: count(face, 'equal', 1),
        hint1: `${NAMES[face]}が出ている結果を探そう。`, hint2: '1回投げたときの出方は、表か裏のどちらかだね。',
      },
    });
  },
};

export const coinExactCount = {
  id: 'coin-exact-count',
  categoryGroup: 'coin',
  category: 'coin-exact-count',
  grades: ['junior2'],
  learningContents: ['counting', 'probability'],
  supports: { tree: [1, 2, 3], table: [1, 2] },
  generate({ type, difficulty, rng, learningContent }) {
    const n = sizes(type, difficulty === 1 ? 2 : pick(rng, [2, 3]));
    // 確率0・1を学ぶ問題（確率の問題のときだけ、少しの割合で）
    if (learningContent === 'probability' && n === 2 && rng() < EXTREME_RATE) {
      const zero = rng() < 0.5;
      return coinQuestion({
        type, difficulty, rng, learningContent, n, extreme: true,
        cond: zero
          ? { text: '表が3回出る', condition: count('H', 'equal', 3), hint1: '2回しか投げないので、表は多くても2回しか出ないね。', hint2: '条件に合う結果がないときは、何も選ばずに答え合わせをしよう。' }
          : { text: '表と裏が出る回数の合計が2回になる', condition: count('H', 'lessThanOrEqual', 2), hint1: '2回投げると、毎回表か裏のどちらかが出るね。', hint2: 'どの結果でも、表と裏の回数の合計は2回になるね。' },
      });
    }
    const face = pick(rng, ['H', 'T']);
    const k = randInt(rng, 1, n - 1);
    return coinQuestion({
      type, difficulty, rng, learningContent, n,
      cond: {
        text: `${NAMES[face]}がちょうど${k}回出る`, condition: count(face, 'equal', k),
        hint1: `「ちょうど${k}回」なので、${NAMES[face]}がそれより多い結果はふくまないよ。`,
        hint2: `${NAMES[face]}の数を1つずつ数えて確かめよう。`,
      },
    });
  },
};

export const coinAllSame = {
  id: 'coin-all-same',
  categoryGroup: 'coin',
  category: 'coin-all-same',
  grades: ['junior2'],
  learningContents: ['counting', 'probability'],
  supports: { tree: [2, 3], table: [2] },
  generate({ type, difficulty, rng, learningContent }) {
    const n = sizes(type, pick(rng, [2, 3]));
    const same = rng() < 0.6;
    return coinQuestion({
      type, difficulty, rng, learningContent, n,
      cond: same
        ? { text: 'すべて同じ面が出る', condition: { operation: 'sameGroup', comparison: 'equal', value: true }, hint1: 'すべて表か、すべて裏のどちらかだね。', hint2: '表と裏が混ざっている結果は選ばないよ。' }
        : { text: '表と裏の両方が出る', condition: { operation: 'sameGroup', comparison: 'equal', value: false }, hint1: '表と裏が混ざっている結果を探そう。', hint2: 'すべて表、すべて裏の結果は選ばないよ。' },
    });
  },
};

export const coinAtLeast = {
  id: 'coin-at-least',
  categoryGroup: 'coin',
  category: 'coin-at-least',
  grades: ['junior2'],
  learningContents: ['counting', 'probability'],
  supports: { tree: [2, 3], table: [2, 3] },
  generate({ type, difficulty, rng, learningContent }) {
    const n = sizes(type, 3);
    const face = pick(rng, ['H', 'T']);
    const k = n === 2 ? 1 : pick(rng, [1, 2]);
    return coinQuestion({
      type, difficulty, rng, learningContent, n,
      cond: {
        text: k === 1 ? `少なくとも1回は${NAMES[face]}が出る` : `${NAMES[face]}が${k}回以上出る`,
        condition: count(face, 'greaterThanOrEqual', k),
        hint1: `${NAMES[face]}が${k}回の場合と、それより多い場合を合わせて考えよう。`,
        hint2: `${NAMES[face]}の数が${k}回より少ない結果は選ばないよ。`,
      },
    });
  },
};

export const coinPosition = {
  id: 'coin-position',
  categoryGroup: 'coin',
  category: 'coin-position',
  grades: ['junior2'],
  learningContents: ['counting', 'probability'],
  supports: { tree: [1, 2, 3], table: [1, 2] },
  generate({ type, difficulty, rng, learningContent }) {
    const n = sizes(type, difficulty === 1 ? 2 : pick(rng, [2, 3]));
    const toss = tossSetup(rng, n);
    const face = pick(rng, ['H', 'T']);
    const index = randInt(rng, 0, n - 1);
    return coinQuestion({
      type, difficulty, rng, learningContent, n, setupOverride: toss,
      cond: {
        text: `${toss.levels[index]}が${NAMES[face]}になる`,
        condition: { operation: 'itemAt', index, comparison: 'equal', value: face },
        hint1: `${toss.levels[index]}だけに注目しよう。`,
        hint2: `${toss.levels[index]}が${NAMES[face]}なら、ほかは表でも裏でもいいね。`,
      },
    });
  },
};

export const coinCompound = {
  id: 'coin-compound',
  categoryGroup: 'coin',
  category: 'coin-compound',
  grades: ['junior2'],
  learningContents: ['counting', 'probability'],
  supports: { tree: [3], table: [3] },
  generate({ type, difficulty, rng, learningContent }) {
    const n = sizes(type, 3);
    const toss = tossSetup(rng, n);
    const kind = n === 3 ? pick(rng, ['first-and-count', 'ends-same']) : 'first-or-second';
    let cond;
    if (kind === 'first-and-count') {
      cond = {
        text: `${toss.levels[0]}が表で、表がちょうど2回出る`,
        condition: { logic: 'and', conditions: [{ operation: 'itemAt', index: 0, comparison: 'equal', value: 'H' }, count('H', 'equal', 2)] },
        hint1: `まず、${toss.levels[0]}が表の結果だけを見よう。`,
        hint2: 'その中から、表がちょうど2回の結果を選ぼう。',
      };
    } else if (kind === 'ends-same') {
      cond = {
        text: `${toss.levels[0]}と${toss.levels[2]}が同じ面になる`,
        condition: {
          logic: 'or',
          conditions: [
            { logic: 'and', conditions: [{ operation: 'itemAt', index: 0, comparison: 'equal', value: 'H' }, { operation: 'itemAt', index: 2, comparison: 'equal', value: 'H' }] },
            { logic: 'and', conditions: [{ operation: 'itemAt', index: 0, comparison: 'equal', value: 'T' }, { operation: 'itemAt', index: 2, comparison: 'equal', value: 'T' }] },
          ],
        },
        hint1: `${toss.levels[0]}と${toss.levels[2]}だけに注目しよう。${toss.levels[1]}は何でもいいよ。`,
        hint2: '「表と表」と「裏と裏」の2つの場合があるね。',
      };
    } else {
      cond = {
        text: `${toss.levels[0]}か${toss.levels[1]}の少なくとも一方が表になる`,
        condition: { logic: 'or', conditions: [{ operation: 'itemAt', index: 0, comparison: 'equal', value: 'H' }, { operation: 'itemAt', index: 1, comparison: 'equal', value: 'H' }] },
        hint1: `${toss.levels[0]}が表の場合と、${toss.levels[1]}が表の場合を合わせよう。`,
        hint2: '両方とも表の場合を2回数えないように注意しよう。',
      };
    }
    return coinQuestion({ type, difficulty, rng, learningContent, n, setupOverride: toss, cond });
  },
};

export const COIN_TEMPLATES = [coinSingle, coinExactCount, coinAllSame, coinAtLeast, coinPosition, coinCompound];
