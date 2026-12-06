/**
 * 発展学習：自動計算（途中式・約分の過程・結果）。正誤判定はしない（答え合わせとは別の処理）。
 *
 * buildCalculation(ast, { mode, expansions }) が返すもの
 *   sections: [
 *     { kind: 'formula', ast }                         入力した式
 *     { kind: 'expansion', node, entry, auto, cancellation, value, special }
 *         立式モード（auto）：公式 ＝ 自動で展開した式 ＝ 値（定義どおりなので等号で結んでよい）
 *         じっくりモード：入力した展開式の計算（公式と等号で結ばない。誤っていても自動で直さない）
 *     { kind: 'arithmetic', lines: [ast, …] }          公式を値に置き換えた式から、1段ずつ計算した式
 *     { kind: 'result', value }                         最終結果（既約分数・整数。範囲外でも直さない）
 *   ]
 * 0 による除算などで計算できないときは { ok: false, code, message }。
 */
import { cancelFactors } from '../math/cancellation.js';
import {
  DivisionByZeroError, addFraction, divideFraction, fromInteger, multiplyFraction, reduceFraction, subtractFraction,
} from '../math/exact-fraction.js';
import { collectFormulaNodes } from './expression-parser.js';
import { autoExpansions, expansionValue, isExpansionComplete } from './expansion.js';
import { evaluateAst } from './expression-evaluator.js';
import { astToText } from './expression-text.js';

const lit = (node) => node.type === 'integer' || (node.type === 'value' && !hasUnreduced(node));
const litValue = (node) => (node.type === 'integer' ? fromInteger(node.value) : node.value);
const valueNode = (value, raw = null) => ({ type: 'value', value, raw });
function hasUnreduced(node) {
  return node.type === 'value' && node.raw
    && !(node.raw.numerator === node.value.numerator && node.raw.denominator === node.value.denominator);
}

/** 公式を値（または入力した展開式の値）に置き換えた AST */
function substitute(node, leafValue) {
  switch (node.type) {
    case 'factorial': case 'permutation': case 'combination': return valueNode(leafValue(node));
    case 'integer': case 'value': return node;
    case 'group': return { ...node, child: substitute(node.child, leafValue) };
    case 'fraction': return { ...node, numerator: substitute(node.numerator, leafValue), denominator: substitute(node.denominator, leafValue) };
    case 'power': return { ...node, base: substitute(node.base, leafValue) };
    default: return { ...node, left: substitute(node.left, leafValue), right: substitute(node.right, leafValue) };
  }
}

const OPS = {
  add: addFraction, subtract: subtractFraction, multiply: multiplyFraction, divide: divideFraction,
};

/** 同じ優先順位の演算だけがつながり、葉がすべて数のまとまりか */
function chainLiteral(node, types) {
  if (lit(node)) return true;
  if (!types.includes(node.type)) return false;
  return chainLiteral(node.left, types) && chainLiteral(node.right, types);
}
function chainValue(node) {
  if (lit(node)) return litValue(node);
  return OPS[node.type](chainValue(node.left), chainValue(node.right));
}

function containsUnreduced(node) {
  if (!node) return false;
  if (node.type === 'value') return hasUnreduced(node);
  return containsUnreduced(node.child) || containsUnreduced(node.left) || containsUnreduced(node.right)
    || containsUnreduced(node.numerator) || containsUnreduced(node.denominator);
}

function reduceRaws(node) {
  if (!node) return node;
  if (node.type === 'value') return hasUnreduced(node) ? valueNode(node.value) : node;
  const out = { ...node };
  for (const k of ['child', 'left', 'right', 'numerator', 'denominator']) if (node[k]) out[k] = reduceRaws(node[k]);
  return out;
}

/** 1段だけ計算を進める（括弧の中・かけ算わり算のまとまり・足し算引き算のまとまり） */
function round(node) {
  if (lit(node)) return node;
  switch (node.type) {
    case 'group': return lit(node.child) ? node.child : { ...node, child: round(node.child) };
    case 'fraction': {
      if (lit(node.numerator) && lit(node.denominator)) {
        const a = litValue(node.numerator);
        const b = litValue(node.denominator);
        // 分子・分母が整数なら、約分する前の分数（30/56）を一度見せる
        if (a.denominator === 1n && b.denominator === 1n) {
          if (b.numerator === 0n) throw new DivisionByZeroError();
          return valueNode(reduceFraction(a.numerator, b.numerator), { numerator: a.numerator, denominator: b.numerator });
        }
        return valueNode(divideFraction(a, b));
      }
      return { ...node, numerator: round(node.numerator), denominator: round(node.denominator) };
    }
    case 'multiply': case 'divide':
      if (chainLiteral(node, ['multiply', 'divide'])) return valueNode(chainValue(node));
      return { ...node, left: round(node.left), right: round(node.right) };
    case 'add': case 'subtract':
      if (chainLiteral(node, ['add', 'subtract'])) return valueNode(chainValue(node));
      return { ...node, left: round(node.left), right: round(node.right) };
    case 'power': return valueNode(evaluateAst(node));
    default: return node;
  }
}

/** 置き換えた式から最終結果までの式の列（同じ見た目の式は省く） */
export function arithmeticLines(substituted) {
  const lines = [substituted];
  let cur = substituted;
  for (let guard = 0; guard < 40 && !(lit(cur) && !containsUnreduced(cur)); guard += 1) {
    cur = containsUnreduced(cur) ? reduceRaws(cur) : round(cur);
    if (astToText(cur) !== astToText(lines.at(-1))) lines.push(cur);
  }
  return lines;
}

/**
 * @param {object} ast 入力した式
 * @param {object} o { mode: 'jikkuri' | 'formula', expansions: nodeId → 入力枠（じっくりモード） }
 */
export function buildCalculation(ast, o = {}) {
  const auto = o.mode !== 'jikkuri';
  const entries = auto ? autoExpansions(ast) : (o.expansions ?? {});
  if (!auto && !isExpansionComplete(entries)) return { ok: false, code: 'expansion-incomplete', message: '展開式の空欄に数を入れよう。' };
  try {
    const sections = [{ kind: 'formula', ast }];
    const values = new Map();
    const formulaNodes = collectFormulaNodes(ast);
    for (const node of formulaNodes) {
      const entry = entries[node.id];
      if (!entry) return { ok: false, code: 'expansion-missing', message: '「式をひろげる」を押して、展開式を作り直そう。' };
      const value = expansionValue(entry);
      values.set(node.id, value);
      const cancellation = entry.denominator.length ? cancelFactors(entry.numerator.map(BigInt), entry.denominator.map(BigInt)) : null;
      sections.push({
        kind: 'expansion', node, entry, auto, cancellation, value, special: entry.special,
      });
    }
    const single = formulaNodes.length === 1 && ['factorial', 'permutation', 'combination'].includes(ast.type);
    const substituted = substitute(ast, (node) => values.get(node.id));
    const lines = single ? [substituted] : arithmeticLines(substituted);
    const value = evaluateAst(ast, { leafValues: values });
    if (!single && lines.length) sections.push({ kind: 'arithmetic', lines });
    sections.push({ kind: 'result', value });
    return {
      ok: true, value, sections, mode: auto ? 'formula' : 'jikkuri',
    };
  } catch (e) {
    if (e instanceof DivisionByZeroError) return { ok: false, code: 'division-by-zero', message: '0でわる式になっているので、計算できないよ。' };
    throw e;
  }
}

/** 計算結果を文字の行にする（テスト・開発者確認・読み上げ用） */
export function calculationToText(calc) {
  if (!calc.ok) return [calc.message];
  const out = [];
  for (const s of calc.sections) {
    if (s.kind === 'formula') out.push(`入力した式：${astToText(s.ast)}`);
    else if (s.kind === 'expansion') {
      const f = astToText(s.node);
      const expr = s.entry.denominator.length
        ? `(${s.entry.numerator.join(' × ') || '1'})/(${s.entry.denominator.join(' × ') || '1'})`
        : (s.entry.numerator.join(' × ') || '1');
      const v = s.value.denominator === 1n ? s.value.numerator.toString() : `${s.value.numerator}/${s.value.denominator}`;
      if (s.special) out.push(`${f} ＝ 1`);
      else if (s.auto) out.push(`${f} ＝ ${expr} ＝ ${v}`);
      else out.push(`${f} の展開式として入力した式の計算：${expr} ＝ ${v}`);
    } else if (s.kind === 'arithmetic') out.push(s.lines.map(astToText).join(' ＝ '));
    else if (s.kind === 'result') out.push(`結果：${s.value.denominator === 1n ? s.value.numerator : `${s.value.numerator}/${s.value.denominator}`}`);
  }
  return out;
}
