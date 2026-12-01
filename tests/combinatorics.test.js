import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createOutcomeFrequencyMap, filterOutcomes, generateCartesianProduct, generateCombinations,
  generatePermutations, generateTableOutcomes, generateTreeOutcomes,
} from '../js/utils/combinatorics.js';
import { evaluateCondition, validateCondition } from '../js/utils/conditions.js';

test('順列：異なるカードを並べる', () => {
  assert.equal(generatePermutations(['A', 'B', 'C'], 2).length, 6);
  assert.equal(generatePermutations(['A', 'B', 'C', 'D'], 3).length, 24);
  assert.equal(generatePermutations(['A', 'B'], 3).length, 0);
  const keys = generatePermutations(['A', 'B', 'C'], 2).map((x) => x.join(''));
  assert.deepEqual(keys, ['AB', 'AC', 'BA', 'BC', 'CA', 'CB']);
});

test('組み合わせ：順番を区別せずに選ぶ', () => {
  assert.equal(generateCombinations(['A', 'B', 'C', 'D'], 2).length, 6);
  assert.equal(generateCombinations(['A', 'B', 'C', 'D', 'E'], 2).length, 10);
  assert.deepEqual(generateCombinations(['A', 'B', 'C'], 2).map((x) => x.join('')), ['AB', 'AC', 'BC']);
});

test('直積：コインを繰り返し投げる・異なる種類から1つずつ選ぶ', () => {
  assert.equal(generateCartesianProduct([['H', 'T'], ['H', 'T'], ['H', 'T']]).length, 8);
  assert.equal(generateCartesianProduct([['a', 'b', 'c'], ['x', 'y']]).length, 6);
});

test('樹形図の経路：同じ項目の使用可否・先頭0の禁止', () => {
  const digits = ['0', '1', '2', '3'];
  const base = { depth: 2, choicesByLevel: [digits, digits] };
  assert.equal(generateTreeOutcomes({ ...base, allowReuse: true }).length, 16);
  assert.equal(generateTreeOutcomes({ ...base, allowReuse: false }).length, 12);
  const noZero = { ...base, allowReuse: false, positionRules: [{ level: 0, disallowItems: ['0'] }] };
  assert.equal(generateTreeOutcomes(noZero).length, 9);
  const three = { depth: 3, choicesByLevel: [digits, digits, digits], allowReuse: false, positionRules: noZero.positionRules };
  assert.equal(generateTreeOutcomes(three).length, 18);
  // 順番を区別しない場合
  const combo = { depth: 2, choicesByLevel: [['A', 'B', 'C', 'D'], ['A', 'B', 'C', 'D']], allowReuse: false, orderMatters: false };
  assert.equal(generateTreeOutcomes(combo).length, 6);
});

test('同じ見た目でも内部IDが異なる項目は別の場合として数える', () => {
  const balls = ['red-1', 'red-2', 'white-1'];
  const outcomes = generateTreeOutcomes({ depth: 2, choicesByLevel: [balls, balls], allowReuse: false });
  assert.equal(outcomes.length, 6);
  const ctx = { itemsById: { 'red-1': { group: 'red' }, 'red-2': { group: 'red' }, 'white-1': { group: 'white' } } };
  const bothRed = filterOutcomes(outcomes, { operation: 'countItem', item: 'red', comparison: 'equal', value: 2 }, ctx);
  assert.equal(bothRed.length, 2);
});

test('表の場合：全マス有効／対角線除外／順番を区別しない', () => {
  const dice = [1, 2, 3, 4, 5, 6];
  assert.equal(generateTableOutcomes({ rows: dice, columns: dice }).length, 36);
  const people = ['A', 'B', 'C', 'D'];
  assert.equal(generateTableOutcomes({ rows: people, columns: people, invalidCellPolicy: 'diagonal' }).length, 12);
  assert.equal(generateTableOutcomes({
    rows: people, columns: people, invalidCellPolicy: 'diagonal', orderMatters: false,
  }).length, 6);
});

test('出現回数の Map は重複を消さない', () => {
  const map = createOutcomeFrequencyMap([['A', 'B'], ['A', 'B'], ['B', 'A']]);
  assert.equal(map.get(JSON.stringify(['A', 'B'])), 2);
  assert.equal(map.size, 2);
});

test('条件判定：すべての演算', () => {
  const o = [2, 6];
  const eq = (operation, value) => evaluateCondition({ operation, comparison: 'equal', value }, o);
  assert.ok(eq('sum', 8));
  assert.ok(eq('difference', 4));
  assert.ok(evaluateCondition({ operation: 'difference', comparison: 'equal', value: 4 }, [6, 2]));
  assert.ok(eq('product', 12));
  assert.ok(eq('max', 6));
  assert.ok(eq('min', 2));
  assert.ok(eq('number', 26));
  assert.ok(eq('same', false));
  assert.ok(evaluateCondition({ operation: 'same', comparison: 'equal', value: true }, [3, 3]));
  const ctx = { itemsById: { 1: { value: 1 }, 2: { value: 2 }, H: { group: 'heads' } } };
  assert.ok(evaluateCondition({ operation: 'number', comparison: 'equal', value: 12 }, ['1', '2'], ctx));
  assert.ok(evaluateCondition({ operation: 'countItem', item: 'H', comparison: 'equal', value: 2 }, ['H', 'T', 'H'], ctx));
});

test('条件判定：すべての比較', () => {
  const c = (comparison, value, x) => evaluateCondition({ operation: 'sum', comparison, value }, [x, 0]);
  assert.ok(c('equal', 5, 5));
  assert.ok(c('notEqual', 5, 4));
  assert.ok(c('greaterThan', 5, 6) && !c('greaterThan', 5, 5));
  assert.ok(c('greaterThanOrEqual', 5, 5));
  assert.ok(c('lessThan', 5, 4) && !c('lessThan', 5, 5));
  assert.ok(c('lessThanOrEqual', 5, 5));
  assert.ok(c('multipleOf', 6, 12) && !c('multipleOf', 6, 8));
  assert.ok(c('isEven', undefined, 4) && !c('isEven', undefined, 3));
  assert.ok(c('isOdd', undefined, 3) && !c('isOdd', undefined, 4));
  const primes = [];
  for (let n = 0; n <= 12; n += 1) if (c('isPrime', undefined, n)) primes.push(n);
  assert.deepEqual(primes, [2, 3, 5, 7, 11]);
  const squares = [];
  for (let n = 0; n <= 36; n += 1) if (c('isPerfectSquare', undefined, n)) squares.push(n);
  assert.deepEqual(squares, [0, 1, 4, 9, 16, 25, 36]);
});

test('複数条件の AND・OR', () => {
  const and = {
    logic: 'and',
    conditions: [{ operation: 'sum', comparison: 'isEven' }, { operation: 'same', comparison: 'equal', value: false }],
  };
  assert.ok(evaluateCondition(and, [1, 3]));
  assert.ok(!evaluateCondition(and, [2, 2]));
  assert.ok(!evaluateCondition(and, [1, 2]));
  const or = { logic: 'or', conditions: [{ operation: 'sum', comparison: 'equal', value: 2 }, { operation: 'sum', comparison: 'equal', value: 12 }] };
  assert.ok(evaluateCondition(or, [6, 6]) && evaluateCondition(or, [1, 1]) && !evaluateCondition(or, [1, 2]));
});

test('未対応の演算・比較は検証でエラーとして検出し、判定でも黙って誤判定しない', () => {
  assert.ok(validateCondition({ operation: 'average', comparison: 'equal', value: 3 }).length > 0);
  assert.ok(validateCondition({ operation: 'sum', comparison: 'isHuge' }).length > 0);
  assert.ok(validateCondition({ operation: 'sum', comparison: 'equal' }).length > 0);
  assert.ok(validateCondition({ logic: 'xor', conditions: [] }).length > 0);
  assert.ok(validateCondition({ operation: 'countItem', comparison: 'equal', value: 1 }).length > 0);
  assert.deepEqual(validateCondition({ operation: 'sum', comparison: 'equal', value: 7 }), []);
  assert.throws(() => evaluateCondition({ operation: 'average', comparison: 'equal', value: 3 }, [1, 2]));
  assert.throws(() => evaluateCondition({ operation: 'sum', comparison: 'isHuge' }, [1, 2]));
  assert.throws(() => evaluateCondition({ operation: 'sum', comparison: 'isEven' }, ['A', 'B']));
});
