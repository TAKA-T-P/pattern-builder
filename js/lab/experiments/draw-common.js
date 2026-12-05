/**
 * 確率実験室：玉の取り出し・くじ引きの共通処理（抽選・基本結果の列挙）。
 *
 * - 玉・くじは色・当たりはずれでまとめず、既存の問題生成と同じ内部ID（red-1, win-2 …）と番号付きのラベル（赤①・当たり② …）で
 *   1つずつ区別する（generators/probability-generator.js の numberedItems を使う）
 * - 抽選は「残っているものから1つを等確率で選ぶ」を繰り返す。戻さないときは選んだものを取り除く
 * - 同時に取り出す：異なる2個を順に選んでから、項目の並び順で組を正規化する（AB と BA を別の結果にしない）
 * - 1回の実験が終わるたびに、袋・くじはもとに戻す（実験回数が増えても中身は減らない）
 * 乱数は引数の rng だけを使う。結果を理論値に近づける調整はしない。
 */
import { numberedItems } from '../../generators/probability-generator.js';

/** 取り出し方 */
export const DRAW_MODES = Object.freeze({
  with: { replace: true, ordered: true, label: '戻す' },
  without: { replace: false, ordered: true, label: '戻さない' },
  simultaneous: { replace: false, ordered: false, label: '同時に取り出す' },
});

/**
 * 番号付きの項目を作る。
 * @param {object} defs グループの定義（group → { name, color, textColor }）
 * @param {{ group: string, count: number }[]} groups
 */
export function buildDrawItems(defs, groups) {
  return numberedItems(groups.filter((g) => g.count > 0).map((g) => ({ ...defs[g.group], group: g.group, count: g.count })));
}

/** 項目IDの並び順で組を正規化する（同時に取り出すとき） */
export function normalizeUnordered(values, ids) {
  const order = new Map(ids.map((id, i) => [id, i]));
  return [...values].sort((a, b) => order.get(a) - order.get(b));
}

/**
 * すべての基本結果（同様に確からしい）。
 * - 順番を区別する：戻す n^k 通り、戻さない n(n−1)… 通り
 * - 同時（順番を区別しない）：異なる k 個の組（項目の並び順で並べたもの）
 * @param {string[]} ids 項目ID
 * @param {number} k 取り出す個数（引く人数）
 * @param {'with'|'without'|'simultaneous'} mode
 */
export function enumerateDraws(ids, k, mode) {
  const m = DRAW_MODES[mode];
  if (!m) throw new Error(`未対応の取り出し方: ${mode}`);
  if (!m.ordered) {
    const out = [];
    const rec = (start, path) => {
      if (path.length === k) { out.push(path); return; }
      for (let i = start; i < ids.length; i += 1) rec(i + 1, [...path, ids[i]]);
    };
    rec(0, []);
    return out;
  }
  let list = [[]];
  for (let step = 0; step < k; step += 1) {
    list = list.flatMap((p) => ids.filter((id) => m.replace || !p.includes(id)).map((id) => [...p, id]));
  }
  return list;
}

/**
 * 1回の実験の抽選。残っているものから1つずつ等確率で選ぶ。
 * @returns {string[]} 選んだ項目ID（同時なら項目の並び順に正規化）
 */
export function drawOnce(ids, k, mode, rng) {
  const m = DRAW_MODES[mode];
  const pool = ids.slice();
  const out = new Array(k);
  for (let i = 0; i < k; i += 1) {
    const index = Math.floor(rng() * pool.length);
    out[i] = pool[index];
    if (!m.replace) pool.splice(index, 1);
  }
  return m.ordered ? out : normalizeUnordered(out, ids);
}

/** 項目の集計（グループごとの個数） */
export function countGroups(items) {
  const counts = {};
  for (const it of items) counts[it.group] = (counts[it.group] ?? 0) + 1;
  return counts;
}

/** 条件判定に渡す項目の対応（項目ID → { group, value, label }） */
export function itemsContext(items) {
  return { itemsById: Object.fromEntries(items.map((i) => [i.id, i])) };
}
