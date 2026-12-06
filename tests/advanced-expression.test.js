/**
 * 発展学習（Ver. 0.9.0）：構造化された数式（トークン → AST）・評価・正規化・展開式の入力枠・計算過程。
 * eval・new Function を使っていないことも確かめる。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  combinationToken, factorialToken, fractionToken, integerToken, opToken, parenToken, permutationToken, specFromTokens, tokensFromSpec,
} from '../js/advanced/expression/expression-schema.js';
import { collectFormulaNodes, parseTokens } from '../js/advanced/expression/expression-parser.js';
import { evaluateExpression } from '../js/advanced/expression/expression-evaluator.js';
import { canonicalKey, formulaTypesUsed, isConstantOnly } from '../js/advanced/expression/expression-normalizer.js';
import {
  autoExpansions, blankExpansion, emptySlotCount, isExpansionComplete, reconcileExpansions, validateExpansion,
} from '../js/advanced/expression/expansion.js';
import { buildCalculation, calculationToText } from '../js/advanced/expression/calculation-steps.js';
import { astToText } from '../js/advanced/expression/expression-text.js';
import { fractionToString } from '../js/advanced/math/exact-fraction.js';

const parse = (spec) => parseTokens(tokensFromSpec(spec));
const value = (spec) => {
  const p = parse(spec);
  assert.ok(p.ok, `${spec}: ${JSON.stringify(p.errors)}`);
  const v = evaluateExpression(p.ast);
  return v.ok ? fractionToString(v.value) : v.code;
};
const key = (spec, o) => canonicalKey(parse(spec).ast, o);
const calcText = (spec, mode = 'formula') => {
  const ast = parse(spec).ast;
  return calculationToText(buildCalculation(ast, { mode, expansions: autoExpansions(ast) }));
};

test('トークンから AST：演算の優先順位（× ÷ が先、括弧が最優先、左から）', () => {
  assert.equal(value('2+3*4'), '14');
  assert.equal(value('(2+3)*4'), '20');
  assert.equal(value('10-4-3'), '3');
  assert.equal(value('12/3/2'), '2');
  assert.equal(value('6!-5!*2'), '480');
  assert.equal(value('8C3'), '56');
  assert.equal(value('8P3'), '336');
  assert.equal(value('[3C2|7C2]'), '1/7');
  assert.equal(value('1-[4C2|9C2]'), '5/6');
  assert.equal(value('[10*3|8C3]'), '15/28');
  assert.equal(value('5P0'), '1');
  assert.equal(value('0!'), '1');
});

test('トークンを直接組み立てても同じ（記法を通さない）', () => {
  const tokens = [factorialToken(6), opToken('-'), factorialToken(5), opToken('*'), integerToken(2)];
  const p = parseTokens(tokens);
  assert.ok(p.ok);
  assert.equal(fractionToString(evaluateExpression(p.ast).value), '480');
  const frac = [fractionToken([combinationToken(3, 2)], [combinationToken(7, 2)])];
  assert.equal(fractionToString(evaluateExpression(parseTokens(frac).ast).value), '1/7');
  const paren = [parenToken('('), permutationToken(5, 2), opToken('+'), integerToken(1), parenToken(')'), opToken('*'), integerToken(2)];
  assert.equal(fractionToString(evaluateExpression(parseTokens(paren).ast).value), '42');
  assert.equal(specFromTokens(tokensFromSpec('6!-5!*2')), '6!-5!*2');
});

test('構文エラーを分類する（誤答ではなく入力の途中として扱う）', () => {
  const code = (spec) => parse(spec).errors?.[0]?.code;
  assert.equal(code(''), 'empty');
  assert.equal(code('2+*3'), 'consecutive-operators');
  assert.equal(code('8C3+'), 'trailing-operator');
  assert.equal(code('*3'), 'leading-operator');
  assert.equal(code('(2+3'), 'unclosed-paren');
  assert.equal(code('2+3)'), 'unmatched-paren');
  assert.equal(code('()'), 'empty-paren');
  assert.equal(code('2 3'.replace(' ', '')) ?? null, null); // 「23」は1つの整数
  const missing = parseTokens([integerToken(2), integerToken(3)]);
  assert.equal(missing.errors[0].code, 'missing-operator');
  const rBig = parseTokens([permutationToken(3, 5)]);
  assert.equal(rBig.errors[0].code, 'r-greater-than-n');
  const noR = parseTokens([combinationToken(8, null)]);
  assert.equal(noR.ok, false);
  const emptyNum = parseTokens([fractionToken([], [integerToken(3)])]);
  assert.equal(emptyNum.errors[0].code, 'empty-numerator');
});

test('0でわる式は計算できない（例外ではなく分類して返す）', () => {
  assert.equal(value('5/(3-3)'), 'division-by-zero');
  assert.equal(value('[2|5P0-1]'), 'division-by-zero');
});

test('eval・new Function を発展学習のコードで使っていない', () => {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith('.js')) files.push(p);
    }
  };
  walk('js/advanced');
  walk('js/ui/advanced');
  assert.ok(files.length > 10);
  for (const f of files) {
    const src = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.ok(!/\beval\s*\(/.test(src), `${f} で eval`);
    assert.ok(!/new\s+Function\s*\(/.test(src), `${f} で new Function`);
  }
});

test('正規化：かける順番・交換・同じ値の公式・割り算と分数を同じとみなす', () => {
  assert.equal(key('3*2'), key('2*3'));
  assert.equal(key('8C3'), key('8C5'));
  assert.notEqual(key('8C3', { symmetricCombination: false }), key('8C5', { symmetricCombination: false }));
  assert.equal(key('5!'), key('5P5'));
  assert.equal(key('7!*2'), key('2*7!'));
  assert.equal(key('[3C2|7C2]'), key('3C2/7C2'));
  assert.equal(key('8P1'), key('8'));
  assert.notEqual(key('8C3'), key('8P3'));
  assert.notEqual(key('8C3'), key('56'));
  assert.notEqual(key('8P2'), key('8C3'));
  assert.deepEqual([...formulaTypesUsed(parse('6!-5P2').ast)].sort(), ['factorial', 'permutation']);
  assert.equal(isConstantOnly(parse('56').ast), true);
  assert.equal(isConstantOnly(parse('8C3').ast), false);
});

test('展開式の入力枠：生徒の式から作る（n! は n 枠、nPr は r 枠、nCr は r／r 枠、0個は特別な場合）', () => {
  const ast = parse('5!+8P3+8C3+5P0').ast;
  const nodes = collectFormulaNodes(ast);
  assert.equal(nodes.length, 4);
  const shapes = nodes.map((n) => { const b = blankExpansion(n); return [b.numerator.length, b.denominator.length, b.special]; });
  assert.deepEqual(shapes, [[5, 0, false], [3, 0, false], [3, 3, false], [0, 0, true]]);
  const blank = reconcileExpansions(ast, {});
  assert.equal(emptySlotCount(blank), 14);
  assert.equal(isExpansionComplete(blank), false);
  assert.equal(isExpansionComplete(autoExpansions(ast)), true);
});

test('展開式の入力枠：同じ公式のままなら入力を残し、変わった公式だけ作り直す', () => {
  const tokens = tokensFromSpec('8C3+5!');
  const ast1 = parseTokens(tokens).ast;
  const exp1 = reconcileExpansions(ast1, {});
  const [c, f] = collectFormulaNodes(ast1);
  exp1[c.id].numerator = ['8', '7', '6'];
  exp1[f.id].numerator = ['5', '4', '', '', ''];
  // 5! を 4! に変える（同じトークンの n だけ変える）
  const t2 = structuredClone(tokens);
  t2.find((t) => t.id === f.id).n = 4;
  const ast2 = parseTokens(t2).ast;
  const exp2 = reconcileExpansions(ast2, exp1);
  assert.deepEqual(exp2[c.id].numerator, ['8', '7', '6'], '変わっていない 8C3 の入力は残す');
  assert.deepEqual(exp2[f.id].numerator, ['', '', '', ''], '変わった 4! は作り直す');
});

test('展開式の判定：かける順番は問わない（指定があるときだけ順番も見る）・誤りの分類', () => {
  const node = collectFormulaNodes(parse('8C3').ast)[0];
  const e = blankExpansion(node);
  e.numerator = ['8', '7', '6'];
  e.denominator = ['1', '2', '3'];
  assert.equal(validateExpansion(e).correct, true);
  assert.equal(validateExpansion(e, { ordered: true }).correct, false);
  e.numerator = ['8', '7', '5'];
  const v = validateExpansion(e);
  assert.equal(v.correct, false);
  assert.equal(v.numeratorOk, false);
  assert.equal(v.denominatorOk, true);
  assert.equal(v.code, 'combination-numerator');
  const p = blankExpansion(collectFormulaNodes(parse('8P3').ast)[0]);
  p.numerator = ['7', '6', '5'];
  assert.equal(validateExpansion(p).code, 'permutation-start');
  const f = blankExpansion(collectFormulaNodes(parse('4!').ast)[0]);
  f.numerator = ['4', '3', '2', '2'];
  assert.equal(validateExpansion(f).code, 'factorial-expand');
});

test('計算過程：指示書の例と同じ値・同じ流れ', () => {
  assert.deepEqual(calcText('6!-5!*2'), [
    '入力した式：6! − 5! × 2',
    '6! ＝ 6 × 5 × 4 × 3 × 2 × 1 ＝ 720',
    '5! ＝ 5 × 4 × 3 × 2 × 1 ＝ 120',
    '720 − 120 × 2 ＝ 720 − 240 ＝ 480',
    '結果：480',
  ]);
  const t2 = calcText('[10*3|8C3]');
  assert.equal(t2.at(-1), '結果：15/28');
  assert.ok(t2.some((l) => l.includes('30/56')), '約分する前の分数も表示する');
  assert.equal(calcText('1-[4|9C3]').at(-1), '結果：20/21');
  assert.equal(calcText('8C3').at(-1), '結果：56');
});

test('計算過程：じっくりモードでは生徒の展開式を使い、正しい値に直さない', () => {
  const ast = parse('8C3').ast;
  const node = collectFormulaNodes(ast)[0];
  const wrong = { [node.id]: { ...blankExpansion(node), numerator: ['8', '7', '5'], denominator: ['3', '2', '1'] } };
  const calc = buildCalculation(ast, { mode: 'jikkuri', expansions: wrong });
  assert.equal(calc.ok, true);
  assert.equal(fractionToString(calc.value), '140/3', '生徒の展開式 8×7×5／3×2×1 の値');
  const text = calculationToText(calc).join('\n');
  assert.ok(!/8C3 ＝ 8 × 7 × 5/.test(text), '誤った展開式を「8C3 ＝」で結ばない');
  assert.equal(buildCalculation(ast, { mode: 'jikkuri', expansions: {} }).code, 'expansion-missing');
  const half = { [node.id]: { ...blankExpansion(node), numerator: ['8', '', ''] } };
  assert.equal(buildCalculation(ast, { mode: 'jikkuri', expansions: half }).code, 'expansion-incomplete');
});

test('読み上げ用の文字', () => {
  assert.equal(astToText(parse('6!-5!*2').ast), '6! − 5! × 2');
  assert.ok(astToText(parse('[3C2|7C2]').ast).includes('3C2'));
});
