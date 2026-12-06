/**
 * 入試チャレンジ：格子状の道の最短経路（右・上だけに進む）の数。
 * 各交差点までの経路の数を足し合わせる方法（動的計画法）。通れない交差点・通れない道に対応する。
 * 座標は左下が (0, 0)、右が x、上が y。答えは BigInt（大きな格子でも正確）。
 */

const key = (x, y) => `${x},${y}`;
const edgeKey = (a, b) => {
  const [p, q] = [a, b].sort((u, v) => u[0] - v[0] || u[1] - v[1]);
  return `${p[0]},${p[1]}-${q[0]},${q[1]}`;
};

/**
 * @param {object} o { from: [x, y], to: [x, y], blockedPoints: [[x, y]], blockedEdges: [[[x, y], [x, y]]] }
 * @returns {{ total: bigint, table: Map<string, bigint> }} table は各交差点までの経路の数（解説の図に使う）
 */
export function countRoutes(o) {
  const [x0, y0] = o.from;
  const [x1, y1] = o.to;
  const blockedP = new Set((o.blockedPoints ?? []).map(([x, y]) => key(x, y)));
  const blockedE = new Set((o.blockedEdges ?? []).map(([a, b]) => edgeKey(a, b)));
  const table = new Map();
  for (let x = x0; x <= x1; x += 1) {
    for (let y = y0; y <= y1; y += 1) {
      let v = 0n;
      if (blockedP.has(key(x, y))) v = 0n;
      else if (x === x0 && y === y0) v = 1n;
      else {
        if (x > x0 && !blockedE.has(edgeKey([x - 1, y], [x, y]))) v += table.get(key(x - 1, y));
        if (y > y0 && !blockedE.has(edgeKey([x, y - 1], [x, y]))) v += table.get(key(x, y - 1));
      }
      table.set(key(x, y), v);
    }
  }
  return { total: table.get(key(x1, y1)) ?? 0n, table };
}

/** 指定した地点を順に通る経路の数（区間ごとの経路の数のかけ算） */
export function countRoutesVia(points, o = {}) {
  let total = 1n;
  for (let i = 0; i + 1 < points.length; i += 1) {
    const [a, b] = [points[i], points[i + 1]];
    if (b[0] < a[0] || b[1] < a[1]) return 0n;
    total *= countRoutes({ ...o, from: a, to: b }).total;
  }
  return total;
}

export const routeKey = key;
