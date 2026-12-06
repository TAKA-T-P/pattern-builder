/**
 * 発展学習：数式の構造的な正規化（立式の正誤判定・別解判定に使う）。
 *
 * 最終的な数値に変換して比べることはしない（480 と 6!−5!×2 は別の式）。次の「数学的に同じ構造」だけをそろえる。
 * - かけ算・足し算の項の順番（a×b と b×a、a＋b と b＋a）
 * - 不要な括弧・結合順序（(a×b)×c と a×(b×c)、a−(b＋c) と a−b−c）
 * - わり算と分数（a÷b と a/b、(a/b)/c と a/(b×c)）。わり算・引き算の向きは入れ替えない
 * - 自明な公式の対応：0! = 1! = 1、2! = 2、nP0 = nC0 = nCn = 1、nP1 = nC1 = n、nPn = n!、×1 を省く
 * - symmetricCombination：nCr = nC(n−r)（問題ごとに指定。初期値は認める）
 * - 累乗 a^k は a を k 回かけた積
 *
 * 結果は比較用の文字列（canonicalKey）。同じ文字列なら同じ構造の式とみなす。
 */

const leaf = (key, extra = {}) => ({ k: 'leaf', key, ...extra });
const int = (v) => leaf(`I(${v})`, { int: v });

function normFormula(node, o) {
  const { n, r } = node;
  if (node.type === 'integer') return int(node.value);
  if (node.type === 'factorial') {
    if (n <= 1) return int(1);
    if (n === 2) return int(2);
    return leaf(`F(${n})`);
  }
  if (node.type === 'permutation') {
    if (r === 0) return int(1);
    if (r === 1) return int(n);
    if (r === n) return normFormula({ type: 'factorial', n }, o);
    return leaf(`P(${n},${r})`);
  }
  // combination
  if (r === 0 || r === n) return int(1);
  if (r === 1) return int(n);
  if (o.symmetricCombination !== false) {
    if (n - r === 1) return int(n);
    return leaf(`C(${n},${Math.min(r, n - r)})`);
  }
  return leaf(`C(${n},${r})`);
}

const asProduct = (nf) => (nf.k === 'prod' ? nf : { k: 'prod', num: [nf], den: [] });
const asSum = (nf) => (nf.k === 'sum' ? nf : { k: 'sum', terms: [{ sign: 1, nf }] });

function makeProduct(num, den) {
  const keep = (list) => {
    const out = list.filter((x) => !(x.k === 'leaf' && x.int === 1));
    return out;
  };
  let n = keep(num);
  const d = keep(den);
  if (n.length === 0) n = [int(1)];
  if (n.length === 1 && d.length === 0) return n[0];
  return { k: 'prod', num: n, den: d };
}

function makeSum(terms) {
  if (terms.length === 1 && terms[0].sign === 1) return terms[0].nf;
  return { k: 'sum', terms };
}

/** AST → 正規形（内部の木） */
export function normalizeAst(ast, o = {}) {
  const nz = (node) => {
    switch (node.type) {
      case 'integer': case 'factorial': case 'permutation': case 'combination': return normFormula(node, o);
      case 'group': return nz(node.child);
      case 'add': case 'subtract': {
        const left = asSum(nz(node.left)).terms;
        const sign = node.type === 'add' ? 1 : -1;
        const right = asSum(nz(node.right)).terms.map((t) => ({ sign: t.sign * sign, nf: t.nf }));
        return makeSum([...left, ...right]);
      }
      case 'multiply': {
        const a = asProduct(nz(node.left));
        const b = asProduct(nz(node.right));
        return makeProduct([...a.num, ...b.num], [...a.den, ...b.den]);
      }
      case 'divide': case 'fraction': {
        const a = asProduct(nz(node.type === 'divide' ? node.left : node.numerator));
        const b = asProduct(nz(node.type === 'divide' ? node.right : node.denominator));
        return makeProduct([...a.num, ...b.den], [...a.den, ...b.num]);
      }
      case 'power': {
        const base = nz(node.base);
        if (node.exponent === 0) return int(1);
        return makeProduct(Array.from({ length: node.exponent }, () => base), []);
      }
      default: throw new Error(`未対応のノードです: ${node.type}`);
    }
  };
  return nz(ast);
}

/** 正規形 → 比較用の文字列 */
export function serializeNormal(nf) {
  if (nf.k === 'leaf') return nf.key;
  if (nf.k === 'prod') {
    const num = nf.num.map(serializeNormal).sort();
    const den = nf.den.map(serializeNormal).sort();
    return den.length ? `M[${num.join('*')}/${den.join('*')}]` : `M[${num.join('*')}]`;
  }
  const terms = nf.terms.map((t) => `${t.sign > 0 ? '+' : '-'}${serializeNormal(t.nf)}`).sort();
  return `S[${terms.join(',')}]`;
}

/** AST の比較用の文字列 */
export function canonicalKey(ast, o = {}) {
  return serializeNormal(normalizeAst(ast, o));
}

/** 正規形に使われている公式の種類（P・C・F）。requiredTypes（Pを使おう 等）の確認用 */
export function formulaTypesUsed(ast) {
  const types = new Set();
  const walk = (node) => {
    if (!node) return;
    if (['factorial', 'permutation', 'combination', 'integer'].includes(node.type)) types.add(node.type);
    if (node.type === 'group') walk(node.child);
    else if (node.type === 'fraction') { walk(node.numerator); walk(node.denominator); } else if (node.type === 'power') walk(node.base);
    else { walk(node.left); walk(node.right); }
  };
  walk(ast);
  return types;
}

/** 公式（P・C・!）を1つも使っていない、整数と演算だけの式か */
export function isConstantOnly(ast) {
  const t = formulaTypesUsed(ast);
  return !t.has('factorial') && !t.has('permutation') && !t.has('combination');
}
