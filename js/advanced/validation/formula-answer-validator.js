/**
 * 発展学習：答え合わせ（立式・展開式を別々に判定する）。自動計算とは別の処理。
 *
 * judgeAnswer(question, { tokens, expansions, mode, choice })
 *   → { status: 'incomplete', errors }                      空欄・構文エラー（誤答にしない）
 *   → { status: 'judged', verdict, correct, formula, expansion, value, messages }
 *       verdict: 'correct'    立式（と必要なら展開式）がすべて正しい
 *                'incorrect'  立式または展開式に誤りがある
 *                'unverified' 数値は一致するが、登録した考え方の式ではない（誤りと断定しない。正解にもしない）
 *       formula:   { correct, code, message, matched }
 *       expansion: { required, correct, nodes: { nodeId: validation }, messages } | null
 *
 * - 数値だけの一致は正解にしない（8人から3人の代表で 8P2 = 56 は正解にしない）
 * - 展開式は生徒が入力した公式に対して判定する（立式が誤りでも、その公式の展開が正しければ展開は正解）
 * - かけ算の因数の順番は問わない（question.orderedExpansion のときだけ順番も見る）
 */
import { parseTokens, collectFormulaNodes } from '../expression/expression-parser.js';
import { canonicalKey, formulaTypesUsed, isConstantOnly } from '../expression/expression-normalizer.js';
import { evaluateExpression } from '../expression/expression-evaluator.js';
import { isExpansionComplete, validateExpansion } from '../expression/expansion.js';
import { acceptedKeys, expansionRequired, expectedAst } from '../advanced-question.js';
import {
  FORMULA_MESSAGES, diagnoseFormula, expansionMessage, sameValueAsAnswer, typeName,
} from './advanced-feedback.js';

/**
 * 公式1つだけの式（8P2 など）。数値が偶然一致しても、別の考え方の式とはみなさず、誤りとして分類する（29-5）
 */
const isSingleFormula = (ast) => ['factorial', 'permutation', 'combination'].includes(ast.type)
  || (ast.type === 'group' && isSingleFormula(ast.child));

const CHOICE_LABELS ={ P: '順列（P）', C: '組合せ（C）', neither: 'どちらでもない' };

/** P・C・どちらでもない の3択の判定 */
export function judgeChoice(q, choice) {
  if (!choice) return { status: 'incomplete', errors: [{ code: 'no-choice', message: '答えを1つ選ぼう。' }] };
  const correct = choice === q.choice.answer;
  return {
    status: 'judged',
    verdict: correct ? 'correct' : 'incorrect',
    correct,
    formula: {
      correct, code: correct ? null : 'pc-confusion', message: correct ? null : (q.feedback?.choice ?? FORMULA_MESSAGES['pc-confusion']), matched: correct,
    },
    expansion: null,
    messages: correct ? [`${CHOICE_LABELS[choice]}で正解！`] : [q.feedback?.choice ?? FORMULA_MESSAGES['pc-confusion']],
  };
}

/**
 * @param {object} q buildQuestion の問題
 * @param {object} input { tokens, expansions: nodeId → 入力枠, mode: 'jikkuri' | 'formula', choice }
 */
export function judgeAnswer(q, input) {
  if (q.answerType === 'pc-choice') return judgeChoice(q, input.choice);
  const parsed = parseTokens(input.tokens ?? []);
  if (!parsed.ok) return { status: 'incomplete', errors: parsed.errors };
  const ast = parsed.ast;
  const calc = evaluateExpression(ast);
  if (!calc.ok) return { status: 'incomplete', errors: [{ code: calc.code, message: calc.message }] };
  const needExpansion = expansionRequired(q, input.mode) && collectFormulaNodes(ast).length > 0;
  const entries = input.expansions ?? {};
  if (needExpansion) {
    const missing = collectFormulaNodes(ast).some((n) => !entries[n.id]);
    if (missing) return { status: 'incomplete', errors: [{ code: 'expansion-missing', message: '「式をひろげる」を押して、展開式の入力枠を出そう。' }] };
    if (!isExpansionComplete(Object.fromEntries(collectFormulaNodes(ast).map((n) => [n.id, entries[n.id]])))) {
      return { status: 'incomplete', errors: [{ code: 'expansion-incomplete', message: '展開式の空欄に数を入れよう。' }] };
    }
  }

  // ---- 立式
  const key = canonicalKey(ast, q);
  const typesOk = q.requiredTypes.every((t) => formulaTypesUsed(ast).has(t));
  const matched = acceptedKeys(q).has(key);
  let formula;
  let verdictHint = null;
  if (matched && typesOk) {
    formula = {
      correct: true, code: null, message: null, matched: true,
    };
  } else if (sameValueAsAnswer(q, ast) && !isSingleFormula(ast)) {
    // 数値は一致：断定せずに、考え方に沿った式を作るよう案内する
    let code = 'value-only';
    if (!typesOk && q.requiredTypes.length) code = 'required-type';
    else if (isConstantOnly(ast) && !isConstantOnly(expectedAst(q)) && ast.type === 'integer') code = 'constant-only';
    else if (ast.type === 'integer') code = 'constant-only';
    formula = {
      correct: false, code, message: q.feedback?.[code] ?? FORMULA_MESSAGES[code], matched: false,
    };
    verdictHint = 'unverified';
  } else {
    const d = diagnoseFormula(q, ast);
    formula = {
      correct: false, code: d.code, message: d.message, matched: false,
    };
  }

  // ---- 展開式（生徒が入力した公式に対して）
  let expansion = null;
  if (needExpansion) {
    const nodes = {};
    const messages = [];
    for (const node of collectFormulaNodes(ast)) {
      const v = validateExpansion(entries[node.id], { ordered: q.orderedExpansion });
      nodes[node.id] = v;
      if (!v.correct) messages.push(expansionMessage(entries[node.id], v));
    }
    expansion = {
      required: true, correct: Object.values(nodes).every((v) => v.correct), nodes, messages,
    };
  }

  const correct = formula.correct && (!expansion || expansion.correct);
  let verdict = correct ? 'correct' : 'incorrect';
  if (!correct && verdictHint === 'unverified' && (!expansion || expansion.correct)) verdict = 'unverified';
  const messages = [];
  if (!correct) {
    if (!formula.correct) {
      // 立式が誤りでも展開が正しければ、まずそれを伝える（29-3）
      if (expansion?.correct && collectFormulaNodes(ast).length) {
        const types = [...new Set(collectFormulaNodes(ast).map((n) => typeName(n.type)))].join('・');
        messages.push(`${types}の展開は正しくできているよ！`);
      }
      messages.push(formula.message);
    } else if (expansion && !expansion.correct) {
      const types = [...new Set(collectFormulaNodes(ast).map((n) => typeName(n.type)))].join('・');
      messages.push(`${q.givenFormula ? '' : `${types}を使った式は正しいよ！ `}${expansion.messages[0]}`);
      messages.push(...expansion.messages.slice(1));
    }
  }
  return {
    status: 'judged', verdict, correct, formula, expansion, value: calc.value, messages, canonical: key,
  };
}
