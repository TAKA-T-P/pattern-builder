/**
 * 発展学習：展開式の入力枠（じっくりモード）。生成・入力状態・値・正誤判定。
 *
 * - 入力枠は「生徒が入力した公式」の n・r から作る（正解の n・r は見ない）
 *     n! → n 個、nPr → r 個、nCr → 分子 r 個・分母 r 個（8C5 なら 5 個ずつ。内部の計算で 8C3 にしても枠は 5 個）
 *     0!・nP0・nC0 は 0 個（空の積は 1。special: true）
 * - 入力枠には正しい数を入れない（空欄から始める）。入力途中には正誤を示さない
 * - 公式ごとに nodeId（数式の部品の ID）と対応付ける。公式の種類・n・r が変わった公式だけ作り直し、
 *   変わっていない公式の入力は残す（reconcileExpansions）
 * - 展開式の判定は、生徒が入力した公式に対して行う（立式が誤っていても、その公式の展開が正しければ正解）。
 *   かけ算の因数の順番は問わない（分子・分母それぞれの因数の集まりで比べる）。ordered: true なら順番も見る
 */
import { expansionFactors } from '../math/combinatorics.js';
import { DivisionByZeroError, reduceFraction } from '../math/exact-fraction.js';
import { collectFormulaNodes } from './expression-parser.js';

/** 展開式の入力枠の数（公式1つ） */
export function slotShape(type, n, r) {
  const f = expansionFactors(type, n, r);
  return { numerator: f.numerator.length, denominator: f.denominator.length, special: f.numerator.length === 0 };
}

/** 正しい展開式（その公式の定義どおり） */
export function expectedExpansion(type, n, r) {
  return expansionFactors(type, n, r);
}

/** 空の入力枠（公式1つ分） */
export function blankExpansion(node) {
  const shape = slotShape(node.type, node.n, node.r);
  return {
    nodeId: node.id,
    type: node.type,
    n: node.n,
    r: node.r ?? null,
    numerator: Array.from({ length: shape.numerator }, () => ''),
    denominator: Array.from({ length: shape.denominator }, () => ''),
    special: shape.special,
  };
}

/**
 * AST の公式に合わせて入力枠を作り直す。
 * @param {object} ast
 * @param {object} previous nodeId → 前の入力枠
 * @returns {object} nodeId → 入力枠（数式の左から右の順）
 */
export function reconcileExpansions(ast, previous = {}) {
  const next = {};
  for (const node of collectFormulaNodes(ast)) {
    const old = previous[node.id];
    next[node.id] = old && old.type === node.type && old.n === node.n && (old.r ?? null) === (node.r ?? null)
      ? old
      : blankExpansion(node);
  }
  return next;
}

/** 入力枠の並び（数式の左から右、公式ごとに分子の左から右・分母の左から右）。キーボードの移動・「次の枠へ」に使う */
export function slotOrder(entries) {
  const out = [];
  for (const e of Object.values(entries)) {
    e.numerator.forEach((_, i) => out.push({ nodeId: e.nodeId, side: 'numerator', index: i }));
    e.denominator.forEach((_, i) => out.push({ nodeId: e.nodeId, side: 'denominator', index: i }));
  }
  return out;
}

export const isFilled = (v) => typeof v === 'string' && /^\d+$/.test(v);

/** すべての入力枠が埋まっているか */
export function isExpansionComplete(entries) {
  return Object.values(entries).every((e) => [...e.numerator, ...e.denominator].every(isFilled));
}

/** 空欄の入力枠の数 */
export function emptySlotCount(entries) {
  return Object.values(entries).reduce((a, e) => a + [...e.numerator, ...e.denominator].filter((v) => !isFilled(v)).length, 0);
}

/** 入力した展開式の値（分子の積 / 分母の積）。分母に 0 があれば DivisionByZeroError */
export function expansionValue(entry) {
  const num = entry.numerator.reduce((a, v) => a * BigInt(v), 1n);
  const den = entry.denominator.reduce((a, v) => a * BigInt(v), 1n);
  if (den === 0n) throw new DivisionByZeroError();
  return reduceFraction(num, den);
}

/** 入力した展開式の値の表（evaluateAst の leafValues） */
export function expansionLeafValues(entries) {
  const map = new Map();
  for (const e of Object.values(entries)) map.set(e.nodeId, expansionValue(e));
  return map;
}

/** 多重集合として一致しない入力枠の位置 */
function unmatchedSlots(values, expected, ordered) {
  if (ordered) return values.map((v, i) => (Number(v) === expected[i] ? -1 : i)).filter((i) => i >= 0);
  const counts = new Map();
  for (const x of expected) counts.set(x, (counts.get(x) ?? 0) + 1);
  const wrong = [];
  values.forEach((v, i) => {
    const x = Number(v);
    if (counts.get(x)) counts.set(x, counts.get(x) - 1);
    else wrong.push(i);
  });
  return wrong;
}

/**
 * 公式1つの展開式の判定（生徒が入力した公式に対して）。
 * @returns {{ correct, numeratorOk, denominatorOk, wrong: {numerator: number[], denominator: number[]}, code: string|null, expected }}
 */
export function validateExpansion(entry, o = {}) {
  const expected = expectedExpansion(entry.type, entry.n, entry.r);
  const wrongNum = unmatchedSlots(entry.numerator, expected.numerator, o.ordered);
  const wrongDen = unmatchedSlots(entry.denominator, expected.denominator, o.ordered);
  const numeratorOk = wrongNum.length === 0;
  const denominatorOk = wrongDen.length === 0;
  let code = null;
  if (!numeratorOk || !denominatorOk) {
    if (entry.type === 'factorial') code = 'factorial-expand';
    else if (entry.type === 'permutation') code = Number(entry.numerator[0]) !== entry.n && !entry.numerator.map(Number).includes(entry.n) ? 'permutation-start' : 'permutation-step';
    else if (!numeratorOk && !denominatorOk) code = 'combination-both';
    else code = numeratorOk ? 'combination-denominator' : 'combination-numerator';
  }
  return {
    correct: numeratorOk && denominatorOk,
    numeratorOk,
    denominatorOk,
    wrong: { numerator: wrongNum, denominator: wrongDen },
    code,
    expected,
  };
}

/** 立式モードの自動展開（正しい展開式の入力枠を埋めたもの） */
export function autoExpansion(node) {
  const f = expectedExpansion(node.type, node.n, node.r);
  return {
    nodeId: node.id,
    type: node.type,
    n: node.n,
    r: node.r ?? null,
    numerator: f.numerator.map(String),
    denominator: f.denominator.map(String),
    special: f.numerator.length === 0,
    auto: true,
  };
}

/** AST のすべての公式を自動展開した入力枠 */
export function autoExpansions(ast) {
  const out = {};
  for (const node of collectFormulaNodes(ast)) out[node.id] = autoExpansion(node);
  return out;
}
