/**
 * 発展学習（Ver. 0.9.0）：判定（立式と展開式を別々に判定・数値の偶然の一致を正解にしない・構文エラーを誤答にしない）、
 * チュートリアルのデータ、演習のセッション（◎○△・初回正解・自動計算は影響しない）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JUDGE_CASES, runJudgeCase } from '../js/advanced/validation/judge-cases.js';
import { judgeAnswer } from '../js/advanced/validation/formula-answer-validator.js';
import { buildQuestion, expansionRequired, validateQuestion } from '../js/advanced/advanced-question.js';
import { tokensFromSpec } from '../js/advanced/expression/expression-schema.js';
import { parseTokens } from '../js/advanced/expression/expression-parser.js';
import { autoExpansions } from '../js/advanced/expression/expansion.js';
import { PC_LESSONS, lessonsForGrade } from '../js/advanced/lessons/pc-lesson-registry.js';
import { generateByTemplate } from '../js/advanced/generators/pc-generator.js';
import {
  advance, createPracticeSession, entryMark, recordAutoCalc, recordExplanation, recordHint, recordJudgement, summarizeSession,
} from '../js/advanced/advanced-session.js';

const HINTS = ['1', '2', '3'];

for (const c of JUDGE_CASES) {
  test(`判定ケース ${c.id}：${c.label}`, () => {
    const r = runJudgeCase(c);
    assert.deepEqual(r.problems, [], JSON.stringify(r.result.messages ?? r.result.errors));
  });
}

test('P・Cの取り違えでも、展開が正しければ先にそれを伝える（立式の誤りと展開の誤りを混ぜない）', () => {
  const r = runJudgeCase(JUDGE_CASES.find((x) => x.id === 'J2'));
  assert.equal(r.result.formula.correct, false);
  assert.equal(r.result.expansion.correct, true);
  assert.match(r.result.messages[0], /展開は正しくできている/);
});

test('展開式の誤りは「どの公式の分子・分母か」を伝える', () => {
  const r = runJudgeCase(JUDGE_CASES.find((x) => x.id === 'J3'));
  assert.match(r.result.messages[0], /組合せを使った式は正しい/);
  assert.match(r.result.messages[0], /8C3 の分子/);
});

test('立式モードでは展開式は不要、じっくりモードでは必要（指定がある問題は立式モードでも必要）', () => {
  const q = buildQuestion({ id: 'x', category: 'combination', question: 'q', expected: '8C3', hints: HINTS });
  assert.equal(expansionRequired(q, 'jikkuri'), true);
  assert.equal(expansionRequired(q, 'formula'), false);
  const expand = generateByTemplate('permutation-expand', 1, 1);
  assert.equal(expansionRequired(expand, 'formula'), true);
  // じっくりモードで展開しないまま答え合わせ → 入力の途中（誤答にしない）
  const tokens = tokensFromSpec('8C3');
  const res = judgeAnswer(q, { tokens, expansions: {}, mode: 'jikkuri' });
  assert.equal(res.status, 'incomplete');
  assert.equal(res.errors[0].code, 'expansion-missing');
});

test('許容する数式（別解）を正解にする：隣り合わない＝全体−隣り合う、すき間に入れる', () => {
  const q = generateByTemplate('condition-not-adjacent', 3, 5);
  const n = q.params.n;
  for (const alt of [`${n}!-${n - 1}!*2`, `${n}!-2*${n - 1}!`, `${n - 2}!*${n - 1}P2`]) {
    const res = judgeAnswer(q, { tokens: tokensFromSpec(alt), mode: 'formula' });
    assert.equal(res.verdict, 'correct', alt);
  }
  // 値だけ同じ別の形（登録していない）→ 断定しない
  const plain = judgeAnswer(q, { tokens: tokensFromSpec(q.answer.value), mode: 'formula' });
  assert.equal(plain.verdict, 'unverified');
});

test('必須の公式を使っていない式は正解にしない（「Pを使って」の問題を 8*7*6 で答える）', () => {
  const q = generateByTemplate('permutation-formula', 1, 3);
  const { n, r } = q.params;
  const product = Array.from({ length: r }, (_, i) => n - i).join('*');
  const res = judgeAnswer(q, { tokens: tokensFromSpec(product), mode: 'formula' });
  assert.equal(res.correct, false);
  assert.equal(res.formula.code, 'required-type');
});

test('P・C・どちらでもない の3択（★の使い分け）', () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    const q = generateByTemplate('identify-combination', 1, seed);
    if (q.answerType !== 'pc-choice') continue;
    assert.equal(judgeAnswer(q, { choice: q.choice.answer }).verdict, 'correct');
    const wrong = ['P', 'C', 'neither'].find((x) => x !== q.choice.answer);
    assert.equal(judgeAnswer(q, { choice: wrong }).verdict, 'incorrect');
    assert.equal(judgeAnswer(q, { choice: null }).status, 'incomplete');
  }
});

test('すべての自動生成問題：模範解答を正しく展開して答えると正解（じっくり・立式の両方）', () => {
  for (const id of ['factorial-expand', 'permutation-formula', 'combination-formula', 'word-round-robin', 'condition-adjacent', 'condition-complement-or-leading-zero', 'probability-complement']) {
    for (const d of [1, 2, 3]) {
      for (let seed = 1; seed <= 15; seed += 1) {
        let q;
        try { q = generateByTemplate(id, d, seed); } catch { continue; }
        if (q.answerType !== 'formula') continue;
        if (!q.grades.includes('junior2')) continue;
        for (const mode of ['jikkuri', 'formula']) {
          const tokens = tokensFromSpec(q.expected);
          const ast = parseTokens(tokens).ast;
          const res = judgeAnswer(q, { tokens, expansions: autoExpansions(ast), mode });
          assert.equal(res.verdict, 'correct', `${id} ★${d} seed ${seed} ${mode}: ${q.expected} ${JSON.stringify(res.messages ?? res.errors)}`);
        }
      }
    }
  }
});

// ---------------------------------------------------------------- チュートリアル
test('チュートリアル：PC-01〜PC-08、各4〜8ページ、PC-08 は中学2年生以上だけ', () => {
  assert.deepEqual(PC_LESSONS.map((l) => l.id), ['PC-01', 'PC-02', 'PC-03', 'PC-04', 'PC-05', 'PC-06', 'PC-07', 'PC-08']);
  for (const l of PC_LESSONS) {
    assert.ok(l.pages.length >= 4 && l.pages.length <= 8, `${l.id} ${l.pages.length}ページ`);
    assert.ok(l.title && l.goal && l.summary.length && l.formulas.length && l.practiceCategory, l.id);
  }
  assert.deepEqual(PC_LESSONS.find((l) => l.id === 'PC-08').grades, ['junior2']);
  assert.equal(lessonsForGrade('elementary6').length, 7);
  assert.equal(lessonsForGrade('junior2').length, 8);
});

test('チュートリアルの確認問題：すべて問題データの検証を通り、模範解答で正解になる', () => {
  let n = 0;
  for (const l of PC_LESSONS) {
    l.pages.forEach((p, pi) => (p.exercises ?? []).forEach((spec, qi) => {
      const q = buildQuestion({
        ...spec, id: `${l.id}-${pi}-${qi}`, templateId: `${l.id}-p${pi + 1}`, category: 'lesson', difficulty: 1,
      });
      assert.deepEqual(validateQuestion(q), [], `${l.id} ${pi + 1}ページ`);
      if (q.answerType === 'formula') {
        const tokens = tokensFromSpec(q.expected);
        const res = judgeAnswer(q, { tokens, expansions: autoExpansions(parseTokens(tokens).ast), mode: 'jikkuri' });
        assert.equal(res.verdict, 'correct', `${l.id} ${pi + 1}ページ ${q.expected}`);
      }
      n += 1;
    }));
  }
  assert.ok(n >= 8, `確認問題 ${n}問`);
});

// ---------------------------------------------------------------- セッション
test('演習のセッション：◎（初回正解）・○（再挑戦で正解）・△（解説を見た）と集計', () => {
  const qs = [1, 2, 3].map((seed) => generateByTemplate('combination-formula', 1, seed));
  const s = createPracticeSession({
    questions: qs, settings: { mode: 'jikkuri' }, grade: 'junior2', now: 0,
  });
  const ok = { status: 'judged', verdict: 'correct', correct: true, formula: { correct: true }, expansion: { correct: true } };
  const ng = { status: 'judged', verdict: 'incorrect', correct: false, formula: { correct: true }, expansion: { correct: false } };
  const incomplete = { status: 'incomplete', errors: [] };
  // 1問目：構文エラー（数えない）→ 自動計算 → 正解 ＝ ◎
  recordJudgement(s, incomplete, {});
  recordAutoCalc(s);
  recordAutoCalc(s);
  recordJudgement(s, ok, {});
  advance(s);
  // 2問目：誤答 → ヒント → 正解 ＝ ○
  recordJudgement(s, ng, {});
  recordHint(s);
  recordJudgement(s, ok, {});
  advance(s);
  // 3問目：解説を見てから正解 ＝ △
  recordExplanation(s);
  recordJudgement(s, ok, {});
  const sum = summarizeSession(s, 60000);
  assert.deepEqual(s.questions.map(entryMark), ['◎', '○', '△']);
  assert.equal(sum.total, 3);
  assert.equal(sum.firstCorrect, 1);
  assert.equal(sum.hintsUsed, 1);
  assert.equal(sum.explanationViewed, 1);
  assert.equal(sum.formulaFirstCorrect, 2);
  assert.equal(sum.expansionFirstCorrect, 1);
  assert.deepEqual(sum.marks, ['◎', '○', '△']);
  assert.equal(sum.retryTargets.length, 2);
});
