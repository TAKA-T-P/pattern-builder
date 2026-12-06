/**
 * 発展学習：トークン列 → AST（演算の優先順位に従う）と、入力の検証。
 *
 * 文法（再帰下降。入力順に左から計算する方式にはしない）
 *   式   := 項 (('+' | '-') 項)*
 *   項   := 因子 (('*' | '/') 因子)*
 *   因子 := 公式（整数・n!・nPr・nCr） | '(' 式 ')' | 分数
 * 同じ優先順位の演算は左から（左結合）。暗黙のかけ算（8C3 5C2 のように並べるだけ）は「演算記号が足りない」。
 *
 * AST のノード
 *   { type: 'integer', id, value } / { type: 'factorial', id, n } / { type: 'permutation' | 'combination', id, n, r }
 *   { type: 'add' | 'subtract' | 'multiply' | 'divide', id, left, right }
 *   { type: 'group', id, child }（括弧）  { type: 'fraction', id, numerator, denominator }
 *   { type: 'power', id, base, exponent }（累乗。今回の入力パネルには出さない。評価・表示・正規化は対応）
 *
 * 空欄・構文エラーは誤答ではない：errors に { code, message, tokenId } を入れて返し、計算・答え合わせはしない。
 */
import { FORMULA_LIMITS, checkFormula } from '../math/combinatorics.js';

const MESSAGES = Object.freeze({
  empty: '式を入力しよう。',
  'empty-numerator': '分数の分子（上）に式を入力しよう。',
  'empty-denominator': '分数の分母（下）に式を入力しよう。',
  'leading-operator': '式の最初に演算記号は置けないよ。',
  'consecutive-operators': '演算記号が続いているよ。間に数や公式を入れよう。',
  'trailing-operator': '式が演算記号で終わっているよ。続きを入力しよう。',
  'missing-operator': '数や公式の間に演算記号（＋・−・×・÷）を入れよう。',
  'unclosed-paren': '閉じていない括弧があるよ。「）」を入れよう。',
  'unmatched-paren': '対応する「（」がない「）」があるよ。',
  'empty-paren': '括弧の中が空だよ。',
  'missing-n': 'n を入力しよう。',
  'missing-r': 'r を入力しよう。',
  'missing-value': '整数を入力しよう。',
  'r-greater-than-n': 'r は n 以下にしよう。',
  'n-too-large': `n は ${FORMULA_LIMITS.maxN} 以下にしよう。`,
  'integer-too-large': `整数は ${FORMULA_LIMITS.maxInteger.toLocaleString('ja-JP')} 以下にしよう。`,
  'not-integer': '0以上の整数を入力しよう。',
  negative: '0以上の整数を入力しよう。',
  'nested-fraction': '分数の中に分数は入れられないよ。',
});

export const parseMessage = (code) => MESSAGES[code] ?? '式を確かめよう。';

class ParseIssue extends Error {
  constructor(code, tokenId = null) {
    super(parseMessage(code));
    this.code = code;
    this.tokenId = tokenId;
  }
}

const isNumberLike = (v) => typeof v === 'number' && Number.isInteger(v);

/** 公式のトークン1つの検証（空欄・範囲）。問題がなければ null */
export function checkFormulaToken(t) {
  if (t.type === 'integer') {
    if (!isNumberLike(t.value)) return 'missing-value';
    if (t.value < 0) return 'negative';
    if (t.value > FORMULA_LIMITS.maxInteger) return 'integer-too-large';
    return null;
  }
  if (!isNumberLike(t.n)) return 'missing-n';
  if (t.type !== 'factorial' && !isNumberLike(t.r)) return 'missing-r';
  const res = checkFormula(t.type, t.n, t.r);
  return res.ok ? null : res.code;
}

/** トークン列の要素の検証（空欄の公式・空の分数・分数の入れ子） */
function collectTokenIssues(tokens, issues, inFraction = false) {
  for (const t of tokens) {
    if (t.kind === 'formula') {
      const code = checkFormulaToken(t);
      if (code) issues.push({ code, message: parseMessage(code), tokenId: t.id });
    } else if (t.kind === 'fraction') {
      if (inFraction) issues.push({ code: 'nested-fraction', message: parseMessage('nested-fraction'), tokenId: t.id });
      if (!t.numerator.length) issues.push({ code: 'empty-numerator', message: parseMessage('empty-numerator'), tokenId: t.id });
      if (!t.denominator.length) issues.push({ code: 'empty-denominator', message: parseMessage('empty-denominator'), tokenId: t.id });
      collectTokenIssues(t.numerator, issues, true);
      collectTokenIssues(t.denominator, issues, true);
    }
  }
}

function parseSequence(tokens) {
  let pos = 0;
  const peek = () => tokens[pos];
  const isOperand = (t) => t && (t.kind === 'formula' || t.kind === 'fraction' || (t.kind === 'paren' && t.paren === '('));

  const parseFactor = () => {
    const t = peek();
    if (!t) throw new ParseIssue(pos === 0 ? 'empty' : 'trailing-operator', tokens[pos - 1]?.id);
    if (t.kind === 'op') {
      const prev = tokens[pos - 1];
      if (!prev || (prev.kind === 'paren' && prev.paren === '(')) throw new ParseIssue('leading-operator', t.id);
      throw new ParseIssue('consecutive-operators', t.id);
    }
    if (t.kind === 'paren') {
      if (t.paren === ')') {
        const prev = tokens[pos - 1];
        throw new ParseIssue(prev && prev.kind === 'paren' && prev.paren === '(' ? 'empty-paren' : (prev?.kind === 'op' ? 'trailing-operator' : 'unmatched-paren'), t.id);
      }
      pos += 1;
      const child = parseExpr();
      const close = peek();
      if (!close || close.kind !== 'paren' || close.paren !== ')') throw new ParseIssue(close ? 'missing-operator' : 'unclosed-paren', close?.id ?? t.id);
      pos += 1;
      return { type: 'group', id: t.id, child };
    }
    pos += 1;
    if (t.kind === 'fraction') {
      return {
        type: 'fraction', id: t.id, numerator: parseSequence(t.numerator), denominator: parseSequence(t.denominator),
      };
    }
    if (t.type === 'integer') return { type: 'integer', id: t.id, value: t.value };
    if (t.type === 'factorial') return { type: 'factorial', id: t.id, n: t.n };
    return {
      type: t.type, id: t.id, n: t.n, r: t.r,
    };
  };
  const parseTerm = () => {
    let left = parseFactor();
    for (;;) {
      const t = peek();
      if (t && t.kind === 'op' && (t.op === '*' || t.op === '/')) {
        pos += 1;
        left = {
          type: t.op === '*' ? 'multiply' : 'divide', id: t.id, left, right: parseFactor(),
        };
      } else if (isOperand(t)) {
        throw new ParseIssue('missing-operator', t.id);
      } else {
        return left;
      }
    }
  };
  const parseExpr = () => {
    let left = parseTerm();
    for (;;) {
      const t = peek();
      if (t && t.kind === 'op' && (t.op === '+' || t.op === '-')) {
        pos += 1;
        left = {
          type: t.op === '+' ? 'add' : 'subtract', id: t.id, left, right: parseTerm(),
        };
      } else {
        return left;
      }
    }
  };
  if (!tokens.length) throw new ParseIssue('empty');
  const ast = parseExpr();
  if (pos < tokens.length) {
    const t = tokens[pos];
    throw new ParseIssue(t.kind === 'paren' && t.paren === ')' ? 'unmatched-paren' : 'missing-operator', t.id);
  }
  return ast;
}

/**
 * トークン列を AST にする。
 * @returns {{ ok: boolean, ast: object|null, errors: Array<{code, message, tokenId}> }}
 */
export function parseTokens(tokens) {
  const errors = [];
  if (!tokens || tokens.length === 0) {
    return { ok: false, ast: null, errors: [{ code: 'empty', message: parseMessage('empty'), tokenId: null }] };
  }
  collectTokenIssues(tokens, errors);
  // 分数の中の空欄はここで報告済み。構文（並び）の誤りは最初の1つ
  let ast = null;
  try {
    ast = parseSequence(tokens);
  } catch (e) {
    if (!(e instanceof ParseIssue)) throw e;
    if (!errors.some((x) => x.code === e.code && x.tokenId === e.tokenId)
      && !(e.code === 'empty' && errors.some((x) => x.code.startsWith('empty-')))) {
      errors.push({ code: e.code, message: e.message, tokenId: e.tokenId });
    }
  }
  if (errors.length) return { ok: false, ast: null, errors };
  return { ok: true, ast, errors: [] };
}

/** AST の中の公式（n!・nPr・nCr）の葉を、数式の左から右の順に集める（integer も含めるときは includeIntegers） */
export function collectFormulaNodes(ast, { includeIntegers = false } = {}) {
  const out = [];
  const walk = (node) => {
    if (!node) return;
    switch (node.type) {
      case 'integer': if (includeIntegers) out.push(node); break;
      case 'factorial': case 'permutation': case 'combination': out.push(node); break;
      case 'group': walk(node.child); break;
      case 'fraction': walk(node.numerator); walk(node.denominator); break;
      case 'power': walk(node.base); break;
      default: walk(node.left); walk(node.right);
    }
  };
  walk(ast);
  return out;
}
