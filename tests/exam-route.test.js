/**
 * 入試チャレンジ（Ver. 0.9.1）：最短経路の数（動的計画法）を、全列挙・組合せの公式と比べる。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { countRoutes, countRoutesVia, routeKey } from '../js/advanced/exam/math/route-count.js';

const fact = (n) => (n <= 1 ? 1n : BigInt(n) * fact(n - 1));
const C = (n, r) => fact(n) / (fact(r) * fact(n - r));

/** 右・上の並びをすべて試す（通れない点・道に対応） */
function brute(w, hgt, { blockedPoints = [], blockedEdges = [] } = {}) {
  let count = 0n;
  const rec = (x, y) => {
    if (blockedPoints.some(([a, b]) => a === x && b === y)) return;
    if (x === w && y === hgt) { count += 1n; return; }
    const edgeBlocked = (p, q) => blockedEdges.some(([e1, e2]) => (e1[0] === p[0] && e1[1] === p[1] && e2[0] === q[0] && e2[1] === q[1]) || (e2[0] === p[0] && e2[1] === p[1] && e1[0] === q[0] && e1[1] === q[1]));
    if (x < w && !edgeBlocked([x, y], [x + 1, y])) rec(x + 1, y);
    if (y < hgt && !edgeBlocked([x, y], [x, y + 1])) rec(x, y + 1);
  };
  rec(0, 0);
  return count;
}

test('通れない場所がないとき：(右+上)C(上) と一致する', () => {
  for (let w = 0; w <= 6; w += 1) {
    for (let hgt = 0; hgt <= 6; hgt += 1) {
      assert.equal(countRoutes({ from: [0, 0], to: [w, hgt] }).total, C(w + hgt, hgt), `${w}×${hgt}`);
    }
  }
  assert.equal(countRoutes({ from: [0, 0], to: [10, 10] }).total, 184756n);
});

test('通れない道・交差点があるとき：全列挙と一致する', () => {
  const cases = [
    [5, 2, { blockedEdges: [[[2, 1], [3, 1]]] }],
    [4, 3, { blockedEdges: [[[1, 0], [1, 1]], [[3, 2], [3, 3]]] }],
    [5, 4, { blockedPoints: [[2, 2], [3, 1]] }],
    [6, 5, { blockedPoints: [[3, 2], [4, 3]] }],
    [4, 4, { blockedPoints: [[2, 2]], blockedEdges: [[[0, 1], [1, 1]]] }],
  ];
  for (const [w, hgt, o] of cases) {
    assert.equal(countRoutes({ from: [0, 0], to: [w, hgt], ...o }).total, brute(w, hgt, o), JSON.stringify(o));
  }
});

test('地点を順に通る経路：区間ごとの数のかけ算。戻る向きの区間は0', () => {
  assert.equal(countRoutesVia([[0, 0], [2, 1], [4, 3]]), 3n * 6n);
  assert.equal(countRoutesVia([[0, 0], [1, 1], [3, 2], [5, 3]]), 2n * 3n * 3n);
  assert.equal(countRoutesVia([[0, 0], [2, 2], [3, 1], [5, 4]]), 0n);
});

test('交差点ごとの経路の数（解説の図に書きこむ数）', () => {
  const { table } = countRoutes({ from: [0, 0], to: [3, 2] });
  assert.equal(table.get(routeKey(0, 0)), 1n);
  assert.equal(table.get(routeKey(1, 1)), 2n);
  assert.equal(table.get(routeKey(3, 2)), 10n);
  // 通れない交差点は 0
  const t2 = countRoutes({ from: [0, 0], to: [3, 2], blockedPoints: [[1, 1]] }).table;
  assert.equal(t2.get(routeKey(1, 1)), 0n);
});
