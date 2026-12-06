/**
 * 入試チャレンジ：問題独自のルールの計算（純粋関数）。画面のアニメーションから答えを逆算しない。
 */

/** 環状のコースを進む：track はマスの名前の並び（進む向き）、start から steps マス進んだマス */
export function moveOnTrack(track, start, steps) {
  const i = track.indexOf(start);
  if (i < 0) throw new Error(`コースにないマス: ${start}`);
  return track[(i + steps) % track.length];
}

/** 並んだカードを左から left 枚、右から right 枚取り除いた残り（足りなければすべて取り除く） */
export function removeCards(cards, left, right) {
  const l = Math.min(left, cards.length);
  const r = Math.min(right, cards.length - l);
  return cards.slice(l, cards.length - r);
}

/** 得点盤面：上から a 行・左から b 列の長方形の範囲のマスの点数の合計 */
export function rectangleScore(values, a, b) {
  let sum = 0;
  for (let r = 0; r < a; r += 1) for (let c = 0; c < b; c += 1) sum += values[r][c];
  return sum;
}

/** 長方形の範囲に入るマスの ID（'r-c'。1 始まり） */
export function rectangleCells(a, b) {
  const out = [];
  for (let r = 1; r <= a; r += 1) for (let c = 1; c <= b; c += 1) out.push(`${r}-${c}`);
  return out;
}

/** 出た目が奇数ならその数だけ増やし、偶数ならその数だけ減らす */
export const stoneChange = (die) => (die % 2 === 1 ? die : -die);

/** 1回目と2回目の目による得点（1回目が大きいとき差、小さいとき和、等しいとき0） */
export function diceScore(first, second) {
  if (first > second) return first - second;
  if (first < second) return first + second;
  return 0;
}
