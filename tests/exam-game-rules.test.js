/**
 * 入試チャレンジ（Ver. 0.9.1）：問題独自のルール（コマの移動・カードの取り除き・得点盤面・石の増減・得点）を再現する関数。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  diceScore, moveOnTrack, rectangleCells, rectangleScore, removeCards, stoneChange,
} from '../js/advanced/exam/math/game-rules.js';
import { dicePairs } from '../js/advanced/exam/math/sample-space.js';

test('コマの移動：1周すると元のマス。逆向きのコースも同じ関数で進める', () => {
  const ring = ['A', 'B', 'C', 'D'];
  assert.equal(moveOnTrack(ring, 'A', 5), 'B');
  assert.equal(moveOnTrack(ring, 'A', 4), 'A');
  assert.equal(moveOnTrack(['A', 'D', 'C', 'B'], 'A', 3), 'B');
  assert.throws(() => moveOnTrack(ring, 'Z', 1));
  // 4マスの円で、白は時計回り（大）・黒は反時計回り（小）。同じマス ⇔ a＋b が4の倍数（指示書 38-2：1/4）
  const same = dicePairs().filter(([a, b]) => moveOnTrack(ring, 'A', a) === moveOnTrack(['A', 'D', 'C', 'B'], 'A', b));
  assert.equal(same.length, 9);
  assert.ok(same.every(([a, b]) => (a + b) % 4 === 0));
});

test('カードの取り除き：左から・右から。取り除く枚数が多いときはなくなる', () => {
  const cards = ['1', '2', '3', '4', '5', '6', '7', '8'];
  assert.deepEqual(removeCards(cards, 2, 3), ['3', '4', '5']);
  assert.deepEqual(removeCards(cards, 6, 6), []);
  assert.deepEqual(removeCards(cards, 0, 0), cards);
  // 5 のカードが残る ⇔ 左から4枚以下・右から3枚以下（GM-04 (2) の考え方）
  const remain5 = dicePairs().filter(([a, b]) => removeCards(cards, a, b).includes('5'));
  assert.equal(remain5.length, 12);
});

test('得点盤面：3×3（中央だけ3点）で a 行 b 列の範囲の合計（指示書 38-2：a＝2、b＝3 → 8点）', () => {
  const v = [[1, 1, 1], [1, 3, 1], [1, 1, 1]];
  assert.equal(rectangleScore(v, 2, 3), 8);
  assert.equal(rectangleScore(v, 1, 1), 1);
  assert.equal(rectangleScore(v, 3, 3), 11);
  const table = [1, 2, 3].map((a) => [1, 2, 3].map((b) => rectangleScore(v, a, b)));
  assert.deepEqual(table, [[1, 2, 3], [2, 6, 8], [3, 8, 11]]);
  // 同じ得点でも、a・b の組が異なれば別の場合として数える（偶数は 2・2・6・8・8 の5通り）
  assert.equal(table.flat().filter((x) => x % 2 === 0).length, 5);
  assert.deepEqual(rectangleCells(2, 3), ['1-1', '1-2', '1-3', '2-1', '2-2', '2-3']);
});

test('石の増減（奇数の目は入れる・偶数の目は取り出す）・差と和の得点', () => {
  assert.equal(stoneChange(3), 3);
  assert.equal(stoneChange(4), -4);
  assert.equal(diceScore(5, 2), 3);
  assert.equal(diceScore(2, 5), 7);
  assert.equal(diceScore(4, 4), 0);
});
