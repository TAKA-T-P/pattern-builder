/**
 * 入試チャレンジ（第8-B段階）：標本空間の列挙と数え上げ（小規模な問題の検証用）。
 * 同様に確からしい基本結果（大小のサイコロ・番号の付いたカード・同時に取り出す組）を列挙し、条件に合う数を数える。
 * 大きな場合の数（数百通り以上）は、プレイ中には列挙しない（問題データの検証・テストだけで使う）。
 */
import { reduceFraction } from '../../math/exact-fraction.js';

export const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
export const DIE = Object.freeze(range(1, 6));

/** 直積（大小のサイコロ・異なる袋からの取り出しなど。順番を区別する） */
export function product(...lists) {
  return lists.reduce((acc, list) => acc.flatMap((t) => list.map((x) => [...t, x])), [[]]);
}

/** 大小2個のサイコロ（36通り） */
export const dicePairs = () => product(DIE, DIE);

/** k 個を同時に取り出す組（順番を区別しない。もとの並び順で返す） */
export function combinations(list, k) {
  const out = [];
  const rec = (start, picked) => {
    if (picked.length === k) { out.push(picked); return; }
    for (let i = start; i < list.length; i += 1) rec(i + 1, [...picked, list[i]]);
  };
  rec(0, []);
  return out;
}

/** k 個を順に並べる（同じものは使わない） */
export function permutations(list, k = list.length) {
  if (k === 0) return [[]];
  return list.flatMap((x, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)], k - 1).map((rest) => [x, ...rest]));
}

export const count = (outcomes, pred) => outcomes.reduce((n, o) => n + (pred(o) ? 1 : 0), 0);

/** 約分した分数の文字列（'1/4'。整数なら '0'・'1'） */
export function ratio(numerator, denominator) {
  const f = reduceFraction(BigInt(numerator), BigInt(denominator));
  return f.denominator === 1n ? String(f.numerator) : `${f.numerator}/${f.denominator}`;
}

/** 条件に合う確率（文字列） */
export const probability = (outcomes, pred) => ratio(count(outcomes, pred), outcomes.length);
