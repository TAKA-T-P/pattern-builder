/**
 * 発展学習：数式の部品（トークン）の定義。
 *
 * 生徒は許可された部品だけをタップで並べて数式を作る（自由記述の文字列や JavaScript は実行しない）。
 * 並べた部品の列（トークン列）を expression-parser.js が演算の優先順位に従って AST（抽象構文木）にする。
 *
 * トークン
 *   { kind: 'formula', id, type: 'integer', value }               整数（0以上）
 *   { kind: 'formula', id, type: 'factorial', n }                  n!
 *   { kind: 'formula', id, type: 'permutation', n, r }             nPr
 *   { kind: 'formula', id, type: 'combination', n, r }             nCr
 *   { kind: 'op', id, op: '+' | '-' | '*' | '/' }                  ＋ − × ÷
 *   { kind: 'paren', id, paren: '(' | ')' }                        括弧
 *   { kind: 'fraction', id, numerator: Token[], denominator: Token[] }  分数（分子・分母に別々の数式。分数の中に分数は入れない）
 * id は数式の部品ごとに安定した値で、展開式の入力枠（expansion-state.js）との対応付けに使う。
 *
 * 問題データ・チュートリアル・開発者確認では、数式を短い文字列（仕様文字列）で書いて tokensFromSpec でトークン列にする。
 *   例）'8C3'、'5C2*4C1'、'6!-5!*2'、'[5C2*3C1|8C3]'（[分子|分母] は分数）、'1-[4C3|9C3]'
 * 仕様文字列は開発者が書くもので、決められた記号以外はエラーにする（eval は使わない）。
 */

let counter = 0;
/** 数式の部品の ID（画面の中で一意。保存はしない） */
export function createNodeId(prefix = 'node') {
  counter += 1;
  return `${prefix}-${counter.toString(36)}`;
}

export const FORMULA_TYPES = Object.freeze(['integer', 'factorial', 'permutation', 'combination']);
export const OPS = Object.freeze(['+', '-', '*', '/']);
/** 画面に表示する演算記号 */
export const OP_LABELS = Object.freeze({
  '+': '＋', '-': '−', '*': '×', '/': '÷',
});
export const FORMULA_LABELS = Object.freeze({
  integer: '整数', factorial: '階乗', permutation: '順列', combination: '組合せ',
});

export const integerToken = (value, id = createNodeId()) => ({ kind: 'formula', id, type: 'integer', value });
export const factorialToken = (n, id = createNodeId()) => ({ kind: 'formula', id, type: 'factorial', n });
export const permutationToken = (n, r, id = createNodeId()) => ({ kind: 'formula', id, type: 'permutation', n, r });
export const combinationToken = (n, r, id = createNodeId()) => ({ kind: 'formula', id, type: 'combination', n, r });
export const opToken = (op, id = createNodeId()) => ({ kind: 'op', id, op });
export const parenToken = (paren, id = createNodeId()) => ({ kind: 'paren', id, paren });
export const fractionToken = (numerator = [], denominator = [], id = createNodeId()) => ({
  kind: 'fraction', id, numerator, denominator,
});

/** 公式のトークンを作る（type と n・r・value から） */
export function formulaToken(type, { n, r, value } = {}, id = createNodeId()) {
  if (type === 'integer') return integerToken(value, id);
  if (type === 'factorial') return factorialToken(n, id);
  if (type === 'permutation') return permutationToken(n, r, id);
  if (type === 'combination') return combinationToken(n, r, id);
  throw new Error(`未対応の部品です: ${type}`);
}

export const isExpandableType = (type) => type === 'factorial' || type === 'permutation' || type === 'combination';

/** トークン列を深くコピーする（元に戻す・やり直すの履歴用） */
export const cloneTokens = (tokens) => structuredClone(tokens);

/** トークン列の中のすべてのトークン（分数の中も。並び順は数式の左から右） */
export function walkTokens(tokens, fn, part = null) {
  for (const t of tokens) {
    fn(t, part);
    if (t.kind === 'fraction') {
      walkTokens(t.numerator, fn, { fractionId: t.id, side: 'numerator' });
      walkTokens(t.denominator, fn, { fractionId: t.id, side: 'denominator' });
    }
  }
}

/** ID からトークンを探す */
export function findToken(tokens, id) {
  let found = null;
  walkTokens(tokens, (t) => { if (t.id === id) found = t; });
  return found;
}

// ---------------------------------------------------------------- 仕様文字列
/**
 * 仕様文字列をトークン列にする。
 * @param {string} spec
 * @param {object} [o] { idPrefix: ID の接頭辞（同じ問題の中で ID を再現できる） }
 */
export function tokensFromSpec(spec, o = {}) {
  let local = 0;
  const nextId = o.idPrefix ? () => `${o.idPrefix}-${(local += 1)}` : () => createNodeId();
  const src = String(spec).replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/[−－]/g, '-')
    .replace(/＋/g, '+');
  let i = 0;
  const readInt = () => {
    const m = src.slice(i).match(/^\d+/);
    if (!m) return null;
    i += m[0].length;
    return Number(m[0]);
  };
  const parseSeq = (stop) => {
    const out = [];
    while (i < src.length && !stop.includes(src[i])) {
      const ch = src[i];
      if (/\d/.test(ch)) {
        const n = readInt();
        if (src[i] === 'P' || src[i] === 'C') {
          const type = src[i] === 'P' ? 'permutation' : 'combination';
          i += 1;
          const r = readInt();
          if (r === null) throw new SyntaxError(`r がありません: ${spec}`);
          out.push(formulaToken(type, { n, r }, nextId()));
        } else if (src[i] === '!') {
          i += 1;
          out.push(factorialToken(n, nextId()));
        } else {
          out.push(integerToken(n, nextId()));
        }
      } else if (OPS.includes(ch)) {
        i += 1;
        out.push(opToken(ch, nextId()));
      } else if (ch === '(' || ch === ')') {
        i += 1;
        out.push(parenToken(ch, nextId()));
      } else if (ch === '[') {
        i += 1;
        const id = nextId();
        const numerator = parseSeq(['|']);
        if (src[i] !== '|') throw new SyntaxError(`分数の | がありません: ${spec}`);
        i += 1;
        const denominator = parseSeq([']']);
        if (src[i] !== ']') throw new SyntaxError(`分数の ] がありません: ${spec}`);
        i += 1;
        out.push(fractionToken(numerator, denominator, id));
      } else {
        throw new SyntaxError(`使えない記号です「${ch}」: ${spec}`);
      }
    }
    return out;
  };
  const tokens = parseSeq([]);
  if (i !== src.length) throw new SyntaxError(`読めない部分があります: ${spec}`);
  return tokens;
}

/** トークン列を仕様文字列にする（tokensFromSpec の逆。比較・記録・開発者確認用） */
export function specFromTokens(tokens) {
  return tokens.map((t) => {
    if (t.kind === 'op') return t.op;
    if (t.kind === 'paren') return t.paren;
    if (t.kind === 'fraction') return `[${specFromTokens(t.numerator)}|${specFromTokens(t.denominator)}]`;
    return formulaSpec(t);
  }).join('');
}

export function formulaSpec(t) {
  if (t.type === 'integer') return String(t.value ?? '');
  if (t.type === 'factorial') return `${t.n ?? ''}!`;
  return `${t.n ?? ''}${t.type === 'permutation' ? 'P' : 'C'}${t.r ?? ''}`;
}
