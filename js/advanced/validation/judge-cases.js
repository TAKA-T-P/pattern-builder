/**
 * 発展学習：判定の確認用ケース（開発者確認画面の「判定ケース」と単体テストで共通に使う）。
 * 立式・展開式を別々に判定できているか、数値の偶然の一致を正解にしていないか、構文エラーを誤答にしていないか を確かめる。
 * 問題・数式はすべて固定（乱数を使わない）。結果は保存しない。
 */
import { buildQuestion } from '../advanced-question.js';
import { tokensFromSpec } from '../expression/expression-schema.js';
import { parseTokens } from '../expression/expression-parser.js';
import { autoExpansions } from '../expression/expansion.js';
import { judgeAnswer } from './formula-answer-validator.js';

const HINTS = ['ヒント1', 'ヒント2', 'ヒント3'];

const Q_DAIHYO = {
  id: 'judge-daihyo', category: 'counting-word', question: '8人の中から3人の代表を選ぶ方法は何通りありますか。', expected: '8C3', hints: HINTS,
};
const Q_NARABI = {
  id: 'judge-narabi', category: 'factorial', question: '5人を横一列に並べる方法は何通りありますか。', expected: '5!', accepted: ['5P5'], hints: HINTS,
};
const Q_PROB = {
  id: 'judge-prob',
  category: 'pc-probability',
  kind: 'probability',
  grades: ['junior2'],
  question: '赤玉3個・白玉4個から同時に2個取り出すとき、2個とも赤玉である確率を求めなさい。',
  expected: '[3C2|7C2]',
  hints: HINTS,
};

/**
 * expansions：'auto'（正しく展開）／ 関数（自動展開を受け取って書きかえる）／ null（展開しない）
 * expect：verdict（correct・incorrect・unverified・incomplete）、formula（立式の正誤）、expansion（展開の正誤）、code（立式の分類）
 */
export const JUDGE_CASES = Object.freeze([
  {
    id: 'J1', label: '組合せの問題に 8C3（展開も正しい）', question: Q_DAIHYO, formula: '8C3', mode: 'jikkuri', expansions: 'auto',
    expect: { verdict: 'correct', formula: true, expansion: true },
  },
  {
    id: 'J2', label: '組合せの問題に 8P3（展開は正しい）＝P・Cの取り違え', question: Q_DAIHYO, formula: '8P3', mode: 'jikkuri', expansions: 'auto',
    expect: {
      verdict: 'incorrect', formula: false, expansion: true, code: 'pc-confusion',
    },
  },
  {
    id: 'J3', label: '8C3 の分子を 8×7×5 と展開した＝展開の誤り',
    question: Q_DAIHYO,
    formula: '8C3',
    mode: 'jikkuri',
    expansions: (e) => { e.numerator = ['8', '7', '5']; return e; },
    expect: { verdict: 'incorrect', formula: true, expansion: false },
  },
  {
    id: 'J4', label: '8C5（8C3 と同じ組合せ）を許容', question: Q_DAIHYO, formula: '8C5', mode: 'formula', expansions: null,
    expect: { verdict: 'correct', formula: true },
  },
  {
    id: 'J5', label: '8P2（値は56で偶然一致）は正解にしない', question: Q_DAIHYO, formula: '8P2', mode: 'formula', expansions: null,
    expect: { verdict: 'incorrect', formula: false },
  },
  {
    id: 'J6', label: '数値 56 だけ＝誤答と断定しない', question: Q_DAIHYO, formula: '56', mode: 'formula', expansions: null,
    expect: { verdict: 'unverified', formula: false, code: 'constant-only' },
  },
  {
    id: 'J7', label: '式の途中（8C3 ＋）＝構文エラーは誤答にしない', question: Q_DAIHYO, formula: '8C3+', mode: 'formula', expansions: null,
    expect: { verdict: 'incomplete' },
  },
  {
    id: 'J8', label: '5人の並び方に 5P5（5! と同じ）を許容', question: Q_NARABI, formula: '5P5', mode: 'jikkuri', expansions: 'auto',
    expect: { verdict: 'correct', formula: true, expansion: true },
  },
  {
    id: 'J9', label: '確率：3C2／7C2（展開も正しい）', question: Q_PROB, formula: '[3C2|7C2]', mode: 'jikkuri', expansions: 'auto',
    expect: { verdict: 'correct', formula: true, expansion: true },
  },
]);

/** 1つのケースを判定する */
export function runJudgeCase(c) {
  const q = buildQuestion(c.question);
  const tokens = tokensFromSpec(c.formula, { idPrefix: `${c.id}-` });
  let expansions = {};
  if (c.expansions) {
    const parsed = parseTokens(tokens);
    if (parsed.ok) {
      expansions = autoExpansions(parsed.ast);
      if (typeof c.expansions === 'function') {
        for (const [id, e] of Object.entries(expansions)) expansions[id] = c.expansions({ ...e, auto: false });
      } else {
        for (const e of Object.values(expansions)) e.auto = false;
      }
    }
  }
  const result = judgeAnswer(q, { tokens, expansions, mode: c.mode });
  const verdict = result.status === 'incomplete' ? 'incomplete' : result.verdict;
  const problems = [];
  if (verdict !== c.expect.verdict) problems.push(`判定 ${verdict}（期待 ${c.expect.verdict}）`);
  if (result.status === 'judged') {
    if ('formula' in c.expect && result.formula.correct !== c.expect.formula) problems.push(`立式 ${result.formula.correct}（期待 ${c.expect.formula}）`);
    if ('expansion' in c.expect && Boolean(result.expansion?.correct) !== c.expect.expansion) problems.push(`展開 ${result.expansion?.correct}（期待 ${c.expect.expansion}）`);
    if (c.expect.code && result.formula.code !== c.expect.code) problems.push(`分類 ${result.formula.code}（期待 ${c.expect.code}）`);
  }
  return {
    case: c, question: q, result, verdict, ok: problems.length === 0, problems,
  };
}

export const runAllJudgeCases = () => JUDGE_CASES.map(runJudgeCase);
