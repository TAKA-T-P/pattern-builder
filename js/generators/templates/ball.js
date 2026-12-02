/**
 * カテゴリ⑨ 袋から玉を取り出す
 * - ball-single              : 1個取り出す（樹形図）
 * - ball-without-replacement : 戻さずに1個ずつ2個取り出す
 * - ball-with-replacement    : 戻してからもう1個取り出す
 * - ball-simultaneous        : 同時に2個取り出す（順番を区別しない）
 * - ball-same-different      : 同じ色・異なる色
 * - ball-color-count         : 指定した色の個数・指定した色を含む（3個取り出す・3色の袋）
 * 色は2〜3種類、玉は合わせて3〜6個。樹形図は24通りまで、表は6×6までのものだけを作る。
 */
import { pick, randInt, shuffled } from '../../utils/random.js';
import { BALL_COLORS, drawQuestion, fitsLimits } from './draw.js';

const word = (g) => BALL_COLORS[g].word;

/** 色の組み合わせ（2色または3色、合わせて min〜max 個） */
export function pickBag(rng, { colors = 2, min = 3, max = 5 } = {}) {
  const palette = shuffled(rng, ['red', 'white', 'blue']).slice(0, colors);
  for (let i = 0; i < 30; i += 1) {
    const counts = palette.map(() => randInt(rng, 1, 3));
    const n = counts.reduce((a, b) => a + b, 0);
    if (n >= min && n <= max) return palette.map((group, j) => ({ group, count: counts[j] }));
  }
  return palette.map((group) => ({ group, count: 1 }));
}

function makeTemplate(id, category, supports, generate) {
  return {
    id, categoryGroup: 'ball', category, grades: ['junior2'], learningContents: ['counting', 'probability'], supports, generate,
  };
}

function maxBalls(type, method) {
  for (let n = 6; n >= 3; n -= 1) if (fitsLimits(type, n, method)) return n;
  return 3;
}

export const ballSingle = makeTemplate('ball-single', 'ball-single', { tree: [1, 2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  const bag = pickBag(rng, { colors: difficulty === 1 ? 2 : pick(rng, [2, 3]), min: 3, max: 6 });
  const target = pick(rng, bag).group;
  const not = rng() < 0.3 && bag.length > 1;
  const cond = not
    ? { text: `${word(target)}以外の玉が出る`, condition: { operation: 'countItem', item: target, comparison: 'equal', value: 0 }, hint1: `${word(target)}でない玉をすべて選ぼう。`, hint2: '同じ色の玉も、1つずつ別の結果として選ぶよ。' }
    : { text: `${word(target)}が出る`, condition: { operation: 'countItem', item: target, comparison: 'equal', value: 1 }, hint1: `${word(target)}は何個あるかな？`, hint2: `${word(target)}は番号で区別しているので、1つずつ別の結果として選ぶよ。` };
  return drawQuestion({ type, difficulty, rng, learningContent, kind: 'ball', groups: bag, method: 'single', cond });
});

/** 2個取り出す問題の条件（両方とも○／1個目が○／2個目が○） */
function pairCondition(rng, bag, labels) {
  const g = pick(rng, bag.filter((b) => b.count >= 2).length ? bag.filter((b) => b.count >= 2) : bag).group;
  const kind = pick(rng, ['both', 'first', 'second']);
  if (kind === 'both') {
    return { text: `2個とも${word(g)}になる`, condition: { operation: 'countItem', item: g, comparison: 'equal', value: 2 }, hint1: `${labels[0]}も${labels[1]}も${word(g)}の結果を探そう。`, hint2: '赤①と赤②のように、番号がちがえば別の玉だよ。' };
  }
  const index = kind === 'first' ? 0 : 1;
  return { text: `${labels[index]}が${word(g)}になる`, condition: { operation: 'itemGroupAt', index, comparison: 'equal', value: g }, hint1: `${labels[index]}の玉の色だけに注目しよう。`, hint2: `${labels[index]}が${word(g)}なら、もう一方は何色でもいいよ。` };
}

export const ballWithoutReplacement = makeTemplate('ball-without-replacement', 'ball-without-replacement', { tree: [1, 2, 3], table: [1, 2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  const bag = pickBag(rng, { colors: 2, min: 3, max: maxBalls(type, 'without') });
  return drawQuestion({ type, difficulty, rng, learningContent, kind: 'ball', groups: bag, method: 'without', cond: pairCondition(rng, bag, ['1個目', '2個目']) });
});

export const ballWithReplacement = makeTemplate('ball-with-replacement', 'ball-with-replacement', { tree: [1, 2, 3], table: [1, 2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  const bag = pickBag(rng, { colors: 2, min: 3, max: maxBalls(type, 'with') });
  return drawQuestion({ type, difficulty, rng, learningContent, kind: 'ball', groups: bag, method: 'with', cond: pairCondition(rng, bag, ['1個目', '2個目']) });
});

export const ballSimultaneous = makeTemplate('ball-simultaneous', 'ball-simultaneous', { tree: [1, 2, 3], table: [1, 2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  const bag = pickBag(rng, { colors: 2, min: 4, max: maxBalls(type, 'simultaneous') });
  const [a, b] = bag;
  const kind = pick(rng, ['both', 'mixed']);
  const g = pick(rng, bag.filter((x) => x.count >= 2).length ? bag.filter((x) => x.count >= 2) : bag).group;
  const cond = kind === 'both'
    ? { text: `2個とも${word(g)}になる`, condition: { operation: 'countItem', item: g, comparison: 'equal', value: 2 }, hint1: `${word(g)}どうしの組み合わせを探そう。`, hint2: '同時に取り出すので、取り出す順番は関係ないよ。' }
    : {
      text: `${word(a.group)}と${word(b.group)}が1個ずつになる`,
      condition: { logic: 'and', conditions: [{ operation: 'countItem', item: a.group, comparison: 'equal', value: 1 }, { operation: 'countItem', item: b.group, comparison: 'equal', value: 1 }] },
      hint1: `${word(a.group)}1個と${word(b.group)}1個の組み合わせを探そう。`, hint2: '同時に取り出すので、取り出す順番は関係ないよ。',
    };
  return drawQuestion({ type, difficulty, rng, learningContent, kind: 'ball', groups: bag, method: 'simultaneous', cond });
});

export const ballSameDifferent = makeTemplate('ball-same-different', 'ball-same-different', { tree: [2, 3], table: [2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  const method = pick(rng, ['without', 'with']);
  const bag = pickBag(rng, { colors: 2, min: 3, max: maxBalls(type, method) });
  const same = rng() < 0.5;
  const cond = same
    ? { text: '2個が同じ色になる', condition: { operation: 'sameGroup', comparison: 'equal', value: true }, hint1: '色だけを見て、2個が同じ色の結果を探そう。', hint2: '赤①と赤②は別の玉だけど、色は同じだね。' }
    : { text: '2個が異なる色になる', condition: { operation: 'sameGroup', comparison: 'equal', value: false }, hint1: '色だけを見て、2個の色がちがう結果を探そう。', hint2: '番号がちがっても、同じ色なら「同じ色」だよ。' };
  return drawQuestion({ type, difficulty, rng, learningContent, kind: 'ball', groups: bag, method, cond });
});

export const ballColorCount = makeTemplate('ball-color-count', 'ball-color-count', { tree: [2, 3], table: [2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  // 樹形図：4個の袋から戻さずに3個取り出し、指定した色がちょうど2個／表：3色の袋から2個取り出し、指定した色を含む
  if (type === 'tree' && rng() < 0.5) {
    const bag = pickBag(rng, { colors: 2, min: 4, max: 4 });
    const g = pick(rng, bag).group;
    const k = randInt(rng, 1, 2);
    return drawQuestion({
      type, difficulty, rng, learningContent, kind: 'ball', groups: bag, method: 'without3',
      cond: { text: `${word(g)}がちょうど${k}個になる`, condition: { operation: 'countItem', item: g, comparison: 'equal', value: k }, hint1: `3個のうち${word(g)}の数を数えよう。`, hint2: `「ちょうど${k}個」なので、それより多い結果は選ばないよ。` },
    });
  }
  const method = type === 'tree' ? 'without' : pick(rng, ['without', 'with']);
  const bag = pickBag(rng, { colors: 3, min: 3, max: maxBalls(type, method) });
  const g = pick(rng, bag).group;
  return drawQuestion({
    type, difficulty, rng, learningContent, kind: 'ball', groups: bag, method,
    cond: { text: `${word(g)}が少なくとも1個ふくまれる`, condition: { operation: 'countItem', item: g, comparison: 'greaterThanOrEqual', value: 1 }, hint1: `${word(g)}が1個の場合と2個の場合を合わせて考えよう。`, hint2: `どちらにも${word(g)}がない結果は選ばないよ。` },
  });
});

export const BALL_TEMPLATES = [ballSingle, ballWithoutReplacement, ballWithReplacement, ballSimultaneous, ballSameDifferent, ballColorCount];
