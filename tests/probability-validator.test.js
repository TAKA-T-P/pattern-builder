/**
 * 確率の正誤判定（指示書 9・28-2）と、QuestionRun での「もとめる」ステップの進行
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getQuestion } from './helpers.js';
import { judgeProbability, parseProbabilityInput, inputFromFraction } from '../js/utils/probability.js';
import { QuestionRun } from '../js/core/game-manager.js';
import { STEP_TYPES } from '../js/config.js';
import { createTreeFromOutcomes, getCompletedOutcomes } from '../js/builders/tree-builder.js';
import { getCanonicalSelection } from '../js/builders/table-builder.js';
import { getCorrectTreeOutcomes, getOutcomeKeyFn } from '../js/core/answer-validator.js';

const frac = (numerator, denominator) => ({ mode: 'fraction', numerator: String(numerator), denominator: String(denominator), integer: '' });
const int = (n) => ({ mode: 'integer', numerator: '', denominator: '', integer: String(n) });
const types = (r) => r.errors.map((e) => e.type);
const ONE_SIXTH = { numerator: 1, denominator: 6 };

test('正解 1/6 の判定表（6/36・2/12・3/18 は約分を促し、6/1・1/36・0/6 は不正解）', () => {
  assert.equal(judgeProbability(frac(1, 6), ONE_SIXTH).isCorrect, true);
  for (const [n, d] of [[6, 36], [2, 12], [3, 18]]) {
    const r = judgeProbability(frac(n, d), ONE_SIXTH);
    assert.equal(r.isCorrect, false);
    assert.equal(r.isSoft, true, `${n}/${d} は誤答に数えない`);
    assert.deepEqual(types(r), ['not-reduced']);
  }
  assert.deepEqual(types(judgeProbability(frac(6, 1), ONE_SIXTH)), ['probability-reversed']);
  assert.deepEqual(types(judgeProbability(frac(1, 36), ONE_SIXTH)), ['probability-wrong-value']);
  assert.deepEqual(types(judgeProbability(frac(0, 6), ONE_SIXTH)), ['probability-wrong-value']);
  assert.deepEqual(types(judgeProbability(frac(7, 6), { numerator: 1, denominator: 3 })), ['probability-out-of-range']);
});

test('確率0・1：整数の0・1、0/1・1/1は正解。0/36・36/36は約分を促す', () => {
  const zero = { numerator: 0, denominator: 36 };
  const one = { numerator: 36, denominator: 36 };
  assert.equal(judgeProbability(int(0), zero).isCorrect, true);
  assert.equal(judgeProbability(frac(0, 1), zero).isCorrect, true);
  assert.equal(judgeProbability(frac(0, 36), zero).isSoft, true);
  assert.equal(judgeProbability(int(1), one).isCorrect, true);
  assert.equal(judgeProbability(frac(1, 1), one).isCorrect, true);
  assert.equal(judgeProbability(frac(36, 36), one).isSoft, true);
  assert.deepEqual(types(judgeProbability(int(2), one)), ['probability-out-of-range']);
  assert.deepEqual(inputFromFraction({ numerator: 0, denominator: 36 }), int(0), '正解の表示は整数');
});

test('入力の形式：未入力と0を区別し、分母0は確定できない（誤答に数えない）', () => {
  assert.equal(parseProbabilityInput(frac('', '')).status, 'empty');
  assert.equal(parseProbabilityInput({ ...frac('', ''), numerator: '0', denominator: '' }).status, 'empty');
  assert.equal(parseProbabilityInput(frac(0, 6)).status, 'ok');
  assert.equal(parseProbabilityInput(frac(1, 0)).status, 'invalid');
  assert.equal(judgeProbability(frac(1, 0), ONE_SIXTH).isInvalid, true);
  assert.equal(parseProbabilityInput(int('')).status, 'empty');
});

test('反対の場合の確率をそのまま答えると complement-not-subtracted', () => {
  const r = judgeProbability(frac(1, 8), { numerator: 7, denominator: 8 }, { complement: { numerator: 1, denominator: 8 } });
  assert.deepEqual(types(r), ['complement-not-subtracted']);
});

/** 「もとめる」の前までを正しく進める */
function advanceToProbability(run) {
  while (![STEP_TYPES.CALCULATE_PROBABILITY, STEP_TYPES.CALCULATE_COMPLEMENT].includes(run.step.type)) {
    solve(run);
    assert.equal(run.check().isCorrect, true, run.step.type);
    run.nextStep();
  }
}

function solve(run) {
  const q = run.question;
  const a = run.answer;
  switch (run.step.type) {
    case STEP_TYPES.BUILD_TREE: a.tree = createTreeFromOutcomes(getCorrectTreeOutcomes(q), q.treeConfig.depth); break;
    case STEP_TYPES.SELECT_OUTCOMES: {
      const keyOf = getOutcomeKeyFn(q);
      const list = run.selectTargetOf() === 'complement' ? run.outcomeSets.complement : run.outcomeSets.target;
      const keys = new Set(list.map(keyOf));
      a.tree.selectedOutcomeNodeIds = getCompletedOutcomes(a.tree).filter((o) => keys.has(keyOf(o.path))).map((o) => o.nodeId);
      break;
    }
    case STEP_TYPES.FILL_TABLE:
      for (const k of run.model.cellOrder) if (run.model.cells[k].isBlankTarget) a.table.cells[k].inputValue = String(run.model.cells[k].expectedValue);
      break;
    case STEP_TYPES.SELECT_CELLS:
    case STEP_TYPES.MARK_VALID_CELLS: {
      let keys = run.model.validOutcomeKeys;
      if (run.step.type === STEP_TYPES.SELECT_CELLS) keys = run.selectTargetOf() === 'complement' ? run.model.complementOutcomeKeys : run.model.targetOutcomeKeys;
      const sel = new Set(getCanonicalSelection(run.model, keys));
      for (const k of run.model.cellOrder) a.table.cells[k].isSelected = sel.has(k);
      break;
    }
    case STEP_TYPES.COUNT_OUTCOMES: a.count = String(run.getExpectedCount()); break;
    case STEP_TYPES.CHOOSE_COMPLEMENT: a.complementChoice = q.complementChoiceAnswer; break;
    default: a.probability = inputFromFraction(run.getExpectedProbability());
  }
}

test('QuestionRun：さがすの次は確率（分数）の入力だけ。約分を直すだけなら初回正解を保つ', () => {
  const run = new QuestionRun(getQuestion('prob-table-001'));
  assert.deepEqual(run.question.steps.map((s) => s.type), [STEP_TYPES.SELECT_CELLS, STEP_TYPES.CALCULATE_PROBABILITY]);
  advanceToProbability(run);
  assert.equal(run.step.type, STEP_TYPES.CALCULATE_PROBABILITY);
  assert.deepEqual(run.getCheckAvailability().ok, false, '数値未入力では答え合わせ不可');
  run.answer.probability = frac(6, 36);
  const soft = run.check();
  assert.equal(soft.isSoft, true);
  assert.equal(run.step.incorrectCount, 0);
  assert.deepEqual(run.step.softErrors, [{ type: 'not-reduced' }]);
  run.answer.probability = frac(1, 6);
  assert.equal(run.check().isCorrect, true);
  run.nextStep();
  const result = run.buildResult();
  assert.equal(result.isFirstTryCorrect, true);
  assert.deepEqual(result.stepResults.at(-1).softErrors, [{ type: 'not-reduced' }]);
});

test('約分するボタン：4/10 → 2/5。約分できないとき（既約分数・未入力・分母0・整数）は押せない', async () => {
  const { canReduceInput, reduceInput } = await import('../js/ui/fraction-pad.js');
  assert.deepEqual(reduceInput(frac(4, 10)), frac(2, 5));
  assert.deepEqual(reduceInput(frac(6, 36)), frac(1, 6));
  assert.deepEqual(reduceInput(frac(0, 36)), frac(0, 1));
  assert.deepEqual(reduceInput(frac(36, 36)), frac(1, 1));
  assert.equal(canReduceInput(frac(4, 10)), true);
  for (const x of [frac(2, 5), frac(1, 1), frac(0, 1), frac('', 10), frac(4, ''), frac(4, 0), int(1)]) {
    assert.equal(canReduceInput(x), false, JSON.stringify(x));
    assert.deepEqual(reduceInput(x), x);
  }
});

test('QuestionRun：最初に誤った確率を入れると初回正解にならない／分母0は誤答に数えない', () => {
  const run = new QuestionRun(getQuestion('prob-tree-005'));
  advanceToProbability(run);
  run.answer.probability = frac(3, 0);
  assert.equal(run.getCheckAvailability().ok, false);
  assert.equal(run.check(), null);
  assert.equal(run.step.incorrectCount, 0);
  run.answer.probability = frac(8, 3);
  assert.deepEqual(types(run.check()), ['probability-reversed']);
  assert.equal(run.step.incorrectCount, 1);
  run.answer.probability = frac(3, 8);
  assert.equal(run.check().isCorrect, true);
  run.nextStep();
  assert.equal(run.buildResult().isFirstTryCorrect, false);
  assert.deepEqual(run.buildResult().stepResults.at(-1).errors, ['probability-reversed']);
});

test('QuestionRun.clearNumericInput：数・確率の入力を消す（分数／整数の切り替えは残す）', () => {
  const run = new QuestionRun(getQuestion('prob-tree-005'));
  advanceToProbability(run);
  run.answer.probability = frac(8, 3);
  assert.equal(run.clearNumericInput(), true);
  assert.deepEqual(run.answer.probability, frac('', ''));
  assert.equal(run.getCheckAvailability().ok, false, '消したあとは答え合わせできない');
  run.answer.probability = int(2);
  run.clearNumericInput();
  assert.deepEqual(run.answer.probability, int(''));

  const count = new QuestionRun(getQuestion('tree-001'));
  while (count.step.type !== STEP_TYPES.COUNT_OUTCOMES) { solve(count); count.check(); count.nextStep(); }
  count.answer.count = '7';
  assert.equal(count.clearNumericInput(), true);
  assert.equal(count.answer.count, '');
  assert.equal(count.clearNumericInput(), false, '未入力なら何もしない');

  const build = new QuestionRun(getQuestion('tree-001'));
  assert.equal(build.clearNumericInput(), false, '数の入力でないステップでは何もしない');
});

test('QuestionRun：条件に合う場合が0通りのとき、何も選ばない状態が正解。確率0は整数で答えられる', () => {
  const run = new QuestionRun(getQuestion('prob-tree-012'));
  solve(run); run.check(); run.nextStep(); // つくる
  assert.equal(run.step.type, STEP_TYPES.SELECT_OUTCOMES);
  assert.equal(run.check().isCorrect, true, '0個選択は未解答ではない');
  run.nextStep();
  assert.equal(run.step.type, STEP_TYPES.CALCULATE_PROBABILITY);
  assert.equal(run.getCheckAvailability().ok, false, '未入力と0を区別');
  run.answer.probability = frac(0, 6);
  assert.equal(run.check().isSoft, true, '0/6 は約分を促す');
  run.answer.probability = int(0);
  assert.equal(run.check().isCorrect, true);
});

test('QuestionRun：反対の場合の途中で「正解を見る」を使っても、以降のステップを続けられる', () => {
  const run = new QuestionRun(getQuestion('prob-table-011'));
  const seen = [];
  while (!run.isComplete) {
    seen.push(run.step.type);
    if (run.step.type === STEP_TYPES.CALCULATE_PROBABILITY && run.step.def.probabilityTarget === 'complement') {
      for (let i = 0; i < 3; i += 1) { run.answer.probability = frac(1, 2); run.check(); }
      assert.equal(run.revealSolution(), true);
      assert.deepEqual(run.answer.probability, inputFromFraction({ numerator: run.question.complementCount, denominator: run.question.totalCount }));
    } else {
      solve(run);
      assert.equal(run.check().isCorrect, true, run.step.type);
    }
    run.nextStep();
  }
  assert.ok(seen.includes(STEP_TYPES.CHOOSE_COMPLEMENT) && seen.at(-1) === STEP_TYPES.CALCULATE_COMPLEMENT, seen.join(','));
  assert.deepEqual(run.answer.probabilities.answer, inputFromFraction({ numerator: 7, denominator: 10 }));
});
