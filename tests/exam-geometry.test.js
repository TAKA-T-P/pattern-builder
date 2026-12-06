/**
 * 入試チャレンジ（Ver. 0.9.1）：図形・座標の計算（画面の座標ではなく、整数の計算で判定する）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  circleTriangle, cross, dist2, dot, latticeTriangle,
} from '../js/advanced/exam/math/geometry.js';
import { compareWithLine, compareWithParabola, doubleArea } from '../js/advanced/exam/math/coordinates.js';
import { combinations, range } from '../js/advanced/exam/math/sample-space.js';

test('外積・内積・距離の2乗', () => {
  assert.equal(cross([0, 0], [1, 0], [0, 1]), 1);
  assert.equal(cross([0, 0], [1, 1], [2, 2]), 0);
  assert.equal(dot([0, 0], [1, 0], [0, 1]), 0);
  assert.equal(dist2([0, 0], [3, 4]), 25);
});

test('格子点の三角形：一直線なら null、直角・二等辺・面積（2倍）', () => {
  assert.equal(latticeTriangle([0, 0], [1, 0], [2, 0]), null);
  const t = latticeTriangle([0, 0], [1, 0], [0, 1]);
  assert.deepEqual(t, { right: true, isosceles: true, equilateral: false, doubleArea: 1 });
  const u = latticeTriangle([0, 0], [2, 0], [1, 2]);
  assert.equal(u.right, false);
  assert.equal(u.isosceles, true);
  assert.equal(u.doubleArea, 4);
});

test('正方形の頂点（単位正方形）：4点から3点の三角形はすべて直角二等辺三角形', () => {
  const sq = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (const [a, b, c] of combinations(sq, 3)) {
    const t = latticeTriangle(a, b, c);
    assert.ok(t.right && t.isosceles);
  }
});

test('円周上の n 等分点：直角 ⇔ 直径をふくむ（タレスの定理）・個数が公式と一致する', () => {
  for (const n of [6, 8, 10, 12]) {
    const tris = combinations(range(0, n - 1), 3).map(([i, j, k]) => circleTriangle(n, i, j, k));
    // 直角三角形：直径 n/2 本 × 残りの n−2 点
    assert.equal(tris.filter((t) => t.right).length, (n / 2) * (n - 2), `n=${n} 直角`);
    // 鋭角・直角・鈍角で全体を分ける
    assert.equal(tris.filter((t) => t.right).length + tris.filter((t) => t.obtuse).length + tris.filter((t) => t.acute).length, tris.length);
  }
  // 正六角形：正三角形は2個
  assert.equal(combinations(range(0, 5), 3).filter(([i, j, k]) => circleTriangle(6, i, j, k).equilateral).length, 2);
  // 8等分点：二等辺三角形（正三角形はない）
  const iso8 = combinations(range(0, 7), 3).filter(([i, j, k]) => circleTriangle(8, i, j, k).isosceles).length;
  assert.equal(iso8, 8 * 3); // 頂角の頂点 8 通り × 底辺の選び方 3 通り
});

test('直線・放物線との位置関係（分数の係数も整数の計算で比べる）', () => {
  assert.equal(compareWithLine(1, 1, 2, -1), 0); // y＝2x−1 上
  assert.equal(compareWithLine(2, 4, 2, -1), 1); // 上側
  assert.equal(compareWithLine(1, 5, -1, 6), 0);
  assert.equal(compareWithLine(1, 4, -1, 6), -1);
  assert.equal(compareWithLine(3, 1, [1, 3], 0), 0); // y＝⅓x
  assert.equal(compareWithParabola(2, 2, [1, 2]), 0); // y＝½x²
  assert.equal(compareWithParabola(2, 3, [1, 2]), 1);
  assert.equal(compareWithParabola(4, 7, [1, 2]), -1);
});

test('三角形の面積（2倍の値）', () => {
  assert.equal(doubleArea([0, 0], [4, 2], [2, 4]), 12);
  assert.equal(doubleArea([0, 0], [1, 2], [2, 1]), 3);
  assert.equal(doubleArea([0, 0], [1, 1], [2, 2]), 0);
});
