/**
 * 入試チャレンジ：座標平面の判定（傾き・切片・係数は分数 [分子, 分母] で持ち、整数のかけ算で比べる）。
 */
const frac = (v) => (Array.isArray(v) ? v : [v, 1]);

/** 点 (x, y) が直線 y = m x + c の上にあるか（-1: 下、0: 上、1: 上側） */
export function compareWithLine(x, y, m, c) {
  const [mn, md] = frac(m);
  const [cn, cd] = frac(c);
  // y と m x + c を分母 md*cd でそろえて比べる（md, cd は正）
  const lhs = y * md * cd;
  const rhs = mn * x * cd + cn * md;
  return Math.sign(lhs - rhs);
}

/** 点 (x, y) と放物線 y = a x^2 の上下（-1: 下、0: 上、1: 上側） */
export function compareWithParabola(x, y, a) {
  const [an, ad] = frac(a);
  return Math.sign(y * ad - an * x * x);
}

/** 3点の三角形の面積の2倍（O を含む格子点。0 なら三角形にならない） */
export function doubleArea(p, q, r) {
  return Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
}
