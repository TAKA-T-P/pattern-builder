/**
 * 袋から玉を取り出す・くじを引く問題の共通処理（数学的な構造が同じなので共通化する）。
 * - 同じ色の玉・同じ種類のくじも、内部ID（red-1, red-2 …）と番号付きのラベル（赤①・赤② …）で1つずつ区別する
 * - 戻さない：同じ玉（同じ内部ID）は2回出ない（樹形図は allowReuse: false、表は対角線のマスが起こらない場合）
 * - 戻す　　：同じ玉が2回出てもよい（allowReuse: true）。赤①と赤②は別の玉として扱う
 * - 同時に取り出す：順番を区別しない（orderMatters: false）
 * 樹形図は結果24通りまで、表は6×6までに収まるものだけを作る。
 */
import { buildExperimentQuestion, numberedItems } from '../probability-generator.js';
import { TEMPLATE_TREE_OUTCOMES } from './common.js';

export const BALL_COLORS = Object.freeze({
  red: { group: 'red', name: '赤', word: '赤玉', color: '#EF4444' },
  white: { group: 'white', name: '白', word: '白玉', color: '#E5E7EB', textColor: '#334155' },
  blue: { group: 'blue', name: '青', word: '青玉', color: '#2563EB' },
  yellow: { group: 'yellow', name: '黄', word: '黄玉', color: '#EAB308', textColor: '#422006' },
});

export const LOTS = Object.freeze({
  win: { group: 'win', name: '当', word: '当たり', color: '#DC2626' },
  lose: { group: 'lose', name: 'はずれ', word: 'はずれ', color: '#64748B' },
});

/** 取り出し方 */
export const METHODS = Object.freeze({
  single: { k: 1, replace: true, ordered: true },
  without: { k: 2, replace: false, ordered: true },
  with: { k: 2, replace: true, ordered: true },
  simultaneous: { k: 2, replace: false, ordered: false },
  without3: { k: 3, replace: false, ordered: true },
});

/** 樹形図・表の上限に収まるか */
export function fitsLimits(type, n, method) {
  const m = METHODS[method];
  if (type === 'table') return m.k === 2 && n <= 6;
  let total = 1;
  if (!m.ordered) total = (n * (n - 1)) / 2;
  else for (let i = 0; i < m.k; i += 1) total *= m.replace ? n : n - i;
  return total <= TEMPLATE_TREE_OUTCOMES;
}

function ballText(groups, method) {
  const list = groups.map((g) => `${BALL_COLORS[g.group].word}${g.count}個`).join('、');
  const n = groups.reduce((s, g) => s + g.count, 0);
  const head = `袋の中に、${list}の合わせて${n}個の玉が入っています。`;
  const action = {
    single: 'この袋から玉を1個取り出します。',
    without: 'この袋から玉を1個ずつ続けて2個取り出します。ただし、取り出した玉はもとに戻しません。',
    with: 'この袋から玉を1個取り出し、色を調べてから袋に戻して、もう1個取り出します。',
    simultaneous: 'この袋から同時に2個の玉を取り出します。',
    without3: 'この袋から玉を1個ずつ続けて3個取り出します。ただし、取り出した玉はもとに戻しません。',
  }[method];
  return `${head}${action}同じ色の玉も、赤①・赤②のように番号をつけて区別して考えます。`;
}

function lotteryText(groups, method, people) {
  const win = groups.find((g) => g.group === 'win')?.count ?? 0;
  const lose = groups.find((g) => g.group === 'lose')?.count ?? 0;
  const head = `当たりくじ${win}本、はずれくじ${lose}本の合わせて${win + lose}本のくじがあります。`;
  const action = {
    single: 'この中から1本引きます。',
    without: people ? 'Aさんが1本引き、引いたくじをもとに戻さずに、続けてBさんが1本引きます。' : 'この中から1本ずつ続けて2本引きます。ただし、引いたくじはもとに戻しません。',
    with: 'この中から1本引き、くじをもとに戻してから、もう1本引きます。',
    simultaneous: 'この中から同時に2本引きます。',
    without3: 'この中から1本ずつ続けて3本引きます。ただし、引いたくじはもとに戻しません。',
  }[method];
  return `${head}${action}当たりくじ・はずれくじにも①・②のように番号をつけて区別して考えます。`;
}

function levelLabels(kind, method, people) {
  const m = METHODS[method];
  if (kind === 'lottery' && people && m.k === 2) return ['Aさん', 'Bさん'];
  const unit = kind === 'ball' ? '個目' : '本目';
  return Array.from({ length: m.k }, (_, i) => `${i + 1}${unit}`);
}

/**
 * @param {object} p
 *   type, difficulty, rng, learningContent, kind ('ball' | 'lottery'), groups: [{ group, count }], method,
 *   cond: { text, condition, hint1, hint2 }, complement, people（くじ：AさんとBさんが引く）
 */
export function drawQuestion(p) {
  const {
    type, difficulty, rng, learningContent, kind, groups, method, cond, complement, people,
  } = p;
  const defs = kind === 'ball' ? BALL_COLORS : LOTS;
  const items = numberedItems(groups.map((g) => ({ ...defs[g.group], count: g.count })));
  const ids = items.map((i) => i.id);
  const m = METHODS[method];
  if (!fitsLimits(type, ids.length, method)) return null;
  const labels = levelLabels(kind, method, people);
  const isProbability = learningContent === 'probability' || Boolean(complement);
  const word = kind === 'ball' ? '玉' : 'くじ';
  return buildExperimentQuestion({
    type, difficulty, rng, learningContent,
    items,
    levels: labels.map((label) => ({ label, choices: ids.slice() })),
    allowReuse: m.replace,
    orderMatters: m.ordered,
    condition: cond.condition,
    cond,
    complement,
    noun: kind === 'ball' ? '取り出し方' : '引き方',
    setup: kind === 'ball' ? ballText(groups, method) : lotteryText(groups, method, people),
    note: isProbability ? `ただし、どの${word}が${kind === 'ball' ? '取り出される' : '引かれる'}ことも同様に確からしいものとします。` : '',
    resultJoiner: '',
    table: { cellOperation: 'none', allowFill: false },
    experimentConfig: { kind, itemIds: ids },
    totalExplanation: (total) => {
      const n = ids.length;
      if (m.k === 1) return `${word}は${n}${kind === 'ball' ? '個' : '本'}あるので、すべての場合は${total}通りです。`;
      if (!m.ordered) return `順番を区別すると ${n}×${n - 1}＝${n * (n - 1)}（通り）ですが、同時に取り出すので同じ組み合わせを2回ずつ数えています。すべての場合は ${n * (n - 1)}÷2＝${total}（通り）です。`;
      if (m.replace) return `毎回${n}通りずつあるので、すべての場合は ${Array(m.k).fill(n).join('×')}＝${total}（通り）です。`;
      return `取り出したものは戻さないので、すべての場合は ${Array.from({ length: m.k }, (_, i) => n - i).join('×')}＝${total}（通り）です。`;
    },
  });
}

/** 色・当たりはずれの条件の言い方 */
export function wordOf(kind, group) {
  return (kind === 'ball' ? BALL_COLORS : LOTS)[group].word;
}
