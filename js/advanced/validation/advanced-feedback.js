/**
 * 発展学習：誤りの分類と案内の文章（立式・展開式）。
 * 誤答から複数の原因が考えられるときは断定しない（「〜かな？」「見直そう」の言い方にする）。
 * 問題ごとの専用の案内（question.feedback[code]）があれば、そちらを使う。
 */
import { canonicalKey, formulaTypesUsed } from '../expression/expression-normalizer.js';
import { evaluateExpression } from '../expression/expression-evaluator.js';
import { fractionEquals } from '../math/exact-fraction.js';
import { acceptedKeys, answerFraction, expectedAst } from '../advanced-question.js';

export const FORMULA_MESSAGES = Object.freeze({
  'pc-confusion': '選んだ人や物の順番（役割）を区別するかどうか、もう一度考えてみよう。順番を区別するなら P、区別しないなら C だよ。',
  'nr-mismatch': '使う記号は合っていそうだよ。n（もとの個数）と r（選ぶ個数）の数を問題文で確かめよう。',
  'reuse-confusion': '同じものを繰り返し使えるかどうか、問題文を確かめよう。使えるなら選べる数は減らないよ。',
  'sum-product': '「どちらか一方の場合」を合わせるなら足し算、「続けて選ぶ」ならかけ算だよ。場合分けを見直そう。',
  'complement-missing': '「少なくとも」の問題は、全体から反対の場合を引く考え方が使えるよ。引き忘れていないかな？',
  'probability-numerator': '確率の分母（すべての場合）は合っていそうだよ。分子（条件に合う場合）の数え方を見直そう。',
  'probability-denominator': '確率の分子は合っていそうだよ。分母（すべての場合の数）の数え方を見直そう。',
  'sample-space': '分子と分母で、数え方（順番を区別する P／区別しない C）がそろっているか確かめよう。',
  'fixed-condition': '必ず入る人や、場所が決まっている人を先に固定して、残りで考えよう。',
  generic: '問題の条件をもう一度整理して、式を考え直してみよう。ヒントも使ってみてね。',
  'value-only': '計算結果は一致しているよ。この問題で学習する考え方に沿った式も作ってみよう。',
  'constant-only': '計算した答えの数だけでなく、考え方が分かる式（P・C・! やかけ算の式）を作ろう。',
  'required-type': '計算結果は一致しているよ。今回は問題で指定された記号を使って式を作ってみよう。',
});

const TYPE_NAMES = { permutation: '順列', combination: '組合せ', factorial: '階乗' };

function swapPC(node) {
  if (!node || typeof node !== 'object') return node;
  if (node.type === 'permutation') return { ...node, type: 'combination' };
  if (node.type === 'combination') return { ...node, type: 'permutation' };
  const out = { ...node };
  for (const k of ['child', 'left', 'right', 'numerator', 'denominator', 'base']) if (node[k]) out[k] = swapPC(node[k]);
  return out;
}

/** 数を取り除いた式の形（使っている記号と演算の並び） */
function shapeKey(ast, q) {
  return canonicalKey(ast, q).replace(/\d+/g, '#');
}

const topOf = (ast) => (ast.type === 'group' ? topOf(ast.child) : ast);
const valueOf = (ast) => {
  const v = evaluateExpression(ast);
  return v.ok ? v.value : null;
};

/** 確率の式の分子・分母（分数またはわり算がいちばん上にあるとき） */
function fractionParts(ast) {
  const t = topOf(ast);
  if (t.type === 'fraction') return { num: t.numerator, den: t.denominator };
  if (t.type === 'divide') return { num: t.left, den: t.right };
  return null;
}

/**
 * 立式の誤りを分類する。
 * @returns {{ code: string, message: string }}
 */
export function diagnoseFormula(q, studentAst) {
  const msg = (code) => ({ code, message: q.feedback?.[code] ?? FORMULA_MESSAGES[code] });
  const keys = acceptedKeys(q);
  const expected = expectedAst(q);
  if (keys.has(canonicalKey(swapPC(studentAst), q))) return msg('pc-confusion');
  const st = topOf(studentAst);
  const ex = topOf(expected);
  // 確率：分子・分母を別々に比べる
  const ef = fractionParts(expected);
  const sf = fractionParts(studentAst);
  if (q.kind === 'probability' && ef && sf) {
    const numOk = canonicalKey(sf.num, q) === canonicalKey(ef.num, q) || fractionEquals(valueOf(sf.num) ?? { numerator: -1n, denominator: 1n }, valueOf(ef.num));
    const denOk = canonicalKey(sf.den, q) === canonicalKey(ef.den, q) || fractionEquals(valueOf(sf.den) ?? { numerator: -1n, denominator: 1n }, valueOf(ef.den));
    const tn = formulaTypesUsed(sf.num);
    const td = formulaTypesUsed(sf.den);
    const mixed = (tn.has('permutation') && td.has('combination')) || (tn.has('combination') && td.has('permutation'));
    if (mixed) return msg('sample-space');
    if (denOk && !numOk) return msg('probability-numerator');
    if (numOk && !denOk) return msg('probability-denominator');
  }
  if (ex.type === 'subtract' && !JSON.stringify(studentAst).includes('"subtract"')) return msg('complement-missing');
  if (q.tags.includes('repeat') || q.tags.includes('no-repeat')) {
    const types = formulaTypesUsed(studentAst);
    const usesPC = types.has('permutation') || types.has('factorial');
    if (q.tags.includes('repeat') && usesPC) return msg('reuse-confusion');
    const sv = valueOf(studentAst);
    if (q.tags.includes('repeat') && sv && q.params.choices && q.params.places) {
      // 選ぶたびに1つずつ減らした積（5×4×3）になっていれば、繰り返し使えることを見落としている
      let p = 1n;
      for (let i = 0; i < q.params.places; i += 1) p *= BigInt(q.params.choices - i);
      if (sv.numerator === p && sv.denominator === 1n) return msg('reuse-confusion');
    }
    if (q.tags.includes('no-repeat') && sv && q.params.choices && q.params.places) {
      const p = BigInt(q.params.choices) ** BigInt(q.params.places);
      if (sv.numerator === p && sv.denominator === 1n) return msg('reuse-confusion');
    }
  }
  if ((ex.type === 'add' && st.type === 'multiply') || (ex.type === 'multiply' && st.type === 'add')) return msg('sum-product');
  if (shapeKey(studentAst, q) === shapeKey(expected, q)) return msg(q.tags.includes('fixed') ? 'fixed-condition' : 'nr-mismatch');
  return msg('generic');
}

/** 正解の値と同じ値になっているか（数値だけの一致） */
export function sameValueAsAnswer(q, studentAst) {
  const v = valueOf(studentAst);
  return Boolean(v && fractionEquals(v, answerFraction(q)));
}

/** 展開式の案内（公式1つ） */
export function expansionMessage(entry, validation) {
  const { n, r } = entry;
  switch (validation.code) {
    case 'factorial-expand': return `${n}! は、${n} から 1 ずつ減らしながら 1 までの ${n} 個の数をかけるよ。`;
    case 'permutation-start': return `${n}P${r} は、${n} から始めて、1 ずつ減らしながら ${r} 個の数をかけよう。`;
    case 'permutation-step': return `${n}P${r} は、1 ずつ減らしながら ${r} 個の数をかけるよ（r はかける数の個数）。`;
    case 'combination-numerator': return `${n}C${r} の分子は、${n} から始めて、1 ずつ減らしながら ${r} 個の数をかけよう。`;
    case 'combination-denominator': return `${n}C${r} の分母は、選んだ ${r} 個の並べ方（${r}!）だよ。${r} から 1 までかけよう。`;
    case 'combination-both': return `${n}C${r} は、分子が ${n} から ${r} 個、分母が ${r} から 1 までの積だよ。`;
    default: return '';
  }
}

/** 展開のヒント（3段階。生徒が入力した公式に合わせる） */
export function expansionHints(entry) {
  const { n, r, type } = entry;
  if (type === 'factorial') {
    return [
      `${n}! は、異なる ${n} 個のものをすべて並べる場合の数だよ。`,
      `${n} から始めて、1 ずつ減らそう。最後は 1 だよ。`,
      `最初の数は ${n}、次の数は ${Math.max(n - 1, 1)} だよ。`,
    ];
  }
  if (type === 'permutation') {
    return [
      `r（${r}）は、かける数の個数を表しているよ。`,
      `${n} から始めて、1 ずつ減らそう。`,
      `最初の数は ${n}、次の数は ${n - 1} だよ。`,
    ];
  }
  return [
    '分子は順列と同じ考え方だよ。',
    `分母は選んだ ${r} 個の並べ方を表しているよ。`,
    `分母は ${Array.from({ length: r }, (_, i) => r - i).join('×') || '1'} になるよ。`,
  ];
}

export const typeName = (type) => TYPE_NAMES[type] ?? type;
