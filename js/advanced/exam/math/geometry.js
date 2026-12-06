/**
 * 入試チャレンジ：図形の判定（ピクセル座標ではなく、数学的な値で判定する）。
 * - 格子点の図形：整数座標のベクトルの内積・外積（誤差なし）
 * - 円周上の等間隔の点・正多角形：頂点の番号の差（弧の長さ）で判定する（三角関数の小数を使わない）
 */

/** 外積の2倍（0 なら一直線上） */
export const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
export const dot = (o, a, b) => (a[0] - o[0]) * (b[0] - o[0]) + (a[1] - o[1]) * (b[1] - o[1]);
export const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

/** 格子点の三角形の種類（null は三角形にならない） */
export function latticeTriangle(a, b, c) {
  if (cross(a, b, c) === 0) return null;
  const right = dot(a, b, c) === 0 || dot(b, a, c) === 0 || dot(c, a, b) === 0;
  const d = [dist2(a, b), dist2(b, c), dist2(c, a)].sort((x, y) => x - y);
  return {
    right,
    isosceles: d[0] === d[1] || d[1] === d[2],
    equilateral: d[0] === d[2],
    doubleArea: Math.abs(cross(a, b, c)),
  };
}

/**
 * 円周上に等間隔に並んだ n 個の点（正 n 角形の頂点）から選んだ3点の三角形。
 * 3点の間の弧（点の数で数える）を a, b, c（a + b + c = n）とすると、
 * 弧が n/2 の辺は直径なので直角、n/2 より大きい弧があれば鈍角、すべて n/2 より小さければ鋭角（円周角の定理）。
 */
export function circleTriangle(n, i, j, k) {
  const [p, q, r] = [i, j, k].sort((x, y) => x - y);
  const arcs = [q - p, r - q, n - (r - p)];
  const half = n / 2;
  const chord = (arc) => Math.min(arc, n - arc); // 弦の長さは弧の短い方で決まる
  const lengths = arcs.map(chord).sort((x, y) => x - y);
  return {
    arcs,
    right: arcs.some((a) => a === half),
    obtuse: arcs.some((a) => a > half),
    acute: arcs.every((a) => a < half),
    isosceles: lengths[0] === lengths[1] || lengths[1] === lengths[2],
    equilateral: lengths[0] === lengths[2],
  };
}
