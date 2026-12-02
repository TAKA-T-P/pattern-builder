/**
 * カテゴリ⑩ くじ引き（当たりくじ・はずれくじ）
 * - lottery-single      : 1本引く
 * - lottery-multiple    : 2本引く（戻さない・戻す、2人が順に引く）。指定した回・人が当たる
 * - lottery-exact-count : 当たりの本数がちょうど○本
 * - lottery-at-least    : 少なくとも1本当たる
 * くじは合わせて3〜6本、当たりは1〜3本。玉の問題と同じ共通処理（draw.js）を使う。
 */
import { pick, randInt } from '../../utils/random.js';
import { drawQuestion, fitsLimits } from './draw.js';

/** 当たり・はずれの本数（合わせて min〜max 本） */
export function pickLots(rng, { min = 3, max = 5, maxWin = 3 } = {}) {
  for (let i = 0; i < 30; i += 1) {
    const win = randInt(rng, 1, maxWin);
    const lose = randInt(rng, 1, 4);
    if (win + lose >= min && win + lose <= max) return [{ group: 'win', count: win }, { group: 'lose', count: lose }];
  }
  return [{ group: 'win', count: 1 }, { group: 'lose', count: 2 }];
}

function maxLots(type, method) {
  for (let n = 6; n >= 3; n -= 1) if (fitsLimits(type, n, method)) return n;
  return 3;
}

function makeTemplate(id, category, supports, generate) {
  return {
    id, categoryGroup: 'lottery', category, grades: ['junior2'], learningContents: ['counting', 'probability'], supports, generate,
  };
}

const win = (comparison, value) => ({ operation: 'countItem', item: 'win', comparison, value });

export const lotterySingle = makeTemplate('lottery-single', 'lottery-single', { tree: [1, 2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  const lots = pickLots(rng, { min: 3, max: 6 });
  const hit = rng() < 0.6;
  const cond = hit
    ? { text: '当たりくじを引く', condition: win('equal', 1), hint1: '当たりくじは何本あるかな？', hint2: '当①、当②…のように、当たりくじも1本ずつ別の結果として選ぶよ。' }
    : { text: 'はずれくじを引く', condition: win('equal', 0), hint1: 'はずれくじは何本あるかな？', hint2: 'はずれくじも1本ずつ別の結果として選ぶよ。' };
  return drawQuestion({ type, difficulty, rng, learningContent, kind: 'lottery', groups: lots, method: 'single', cond });
});

export const lotteryMultiple = makeTemplate('lottery-multiple', 'lottery-multiple', { tree: [1, 2, 3], table: [1, 2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  const people = rng() < 0.5;
  const method = people ? 'without' : pick(rng, ['without', 'with']);
  const lots = pickLots(rng, { min: 3, max: maxLots(type, method) });
  const labels = people ? ['Aさん', 'Bさん'] : ['1本目', '2本目'];
  const index = randInt(rng, 0, 1);
  const cond = {
    text: people ? `${labels[index]}が当たりくじを引く` : `${labels[index]}が当たりになる`,
    condition: { operation: 'itemGroupAt', index, comparison: 'equal', value: 'win' },
    hint1: `${labels[index]}のくじだけに注目しよう。`,
    hint2: index === 1 ? '先に引いた人（くじ）が当たりかはずれかで、残りのくじが変わることに注意しよう。' : 'もう一方のくじは、当たりでもはずれでもいいよ。',
  };
  return drawQuestion({ type, difficulty, rng, learningContent, kind: 'lottery', groups: lots, method, cond, people });
});

export const lotteryExactCount = makeTemplate('lottery-exact-count', 'lottery-exact-count', { tree: [1, 2, 3], table: [1, 2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  const method = difficulty === 1 ? 'without' : pick(rng, ['without', 'with', 'simultaneous']);
  const lots = pickLots(rng, { min: 4, max: maxLots(type, method) });
  const k = pick(rng, [0, 1, 2]);
  const text = k === 0 ? '2本ともはずれになる' : k === 1 ? '当たりがちょうど1本になる' : '2本とも当たりになる';
  const cond = {
    text, condition: win('equal', k),
    hint1: '2本の中に当たりが何本あるか数えよう。',
    hint2: k === 1 ? '「当たりとはずれ」と「はずれと当たり」のどちらもあるね。' : '当①と当②のように、番号がちがえば別のくじだよ。',
  };
  return drawQuestion({ type, difficulty, rng, learningContent, kind: 'lottery', groups: lots, method, cond });
});

export const lotteryAtLeast = makeTemplate('lottery-at-least', 'lottery-at-least', { tree: [2, 3], table: [2, 3] }, ({ type, difficulty, rng, learningContent }) => {
  const method = pick(rng, ['without', 'with']);
  const lots = pickLots(rng, { min: 4, max: maxLots(type, method) });
  return drawQuestion({
    type, difficulty, rng, learningContent, kind: 'lottery', groups: lots, method,
    cond: { text: '少なくとも1本は当たりになる', condition: win('greaterThanOrEqual', 1), hint1: '当たりが1本の場合と2本の場合を合わせて考えよう。', hint2: '2本ともはずれの結果だけは選ばないよ。' },
  });
});

export const LOTTERY_TEMPLATES = [lotterySingle, lotteryMultiple, lotteryExactCount, lotteryAtLeast];
