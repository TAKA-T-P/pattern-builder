/**
 * 反対の場合（余事象）の検証（指示書 17・28-5）
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getQuestion, loadProbabilityQuestions } from './helpers.js';
import { validateQuestion, computeOutcomeSets } from '../js/core/question-validator.js';
import { complementOf, reduceFraction, isEquivalentFraction } from '../js/utils/fraction.js';
import { STEP_TYPES } from '../js/config.js';

const complementQuestions = () => loadProbabilityQuestions().filter((q) => q.complementCondition);

test('固定問題の反対の場合：重ならず、合わせるとすべての場合。確率の和は1、直接数えた答えと一致', () => {
  const list = complementQuestions();
  assert.deepEqual(list.map((q) => q.id).sort(), ['prob-table-010', 'prob-table-011', 'prob-tree-011']);
  for (const q of list) {
    const sets = computeOutcomeSets(q);
    const key = (o) => JSON.stringify(o);
    const t = new Set(sets.target.map(key));
    const c = new Set(sets.complement.map(key));
    assert.ok([...c].every((k) => !t.has(k)), `${q.id}: 重ならない`);
    assert.equal(t.size + c.size, sets.all.length, `${q.id}: 合わせてすべて`);
    const pTarget = reduceFraction(q.targetCount, q.totalCount);
    const pComp = reduceFraction(q.complementCount, q.totalCount);
    assert.ok(isEquivalentFraction(complementOf(pComp), pTarget), `${q.id}: 1 − 反対の場合の確率 ＝ 直接求めた確率`);
    assert.equal(q.steps.at(-1).type, STEP_TYPES.CALCULATE_COMPLEMENT);
  }
});

test('反対の条件が補い合っていない・数が合わない問題はデータ検証でエラー', () => {
  const q = getQuestion('prob-tree-011');
  const overlap = { ...q, complementCondition: { operation: 'countItem', item: 'H', comparison: 'lessThanOrEqual', value: 1 } };
  assert.ok(validateQuestion(overlap).some((e) => e.includes('補い合っていません')));
  const wrongCount = { ...q, complementCount: 2 };
  assert.ok(validateQuestion(wrongCount).some((e) => e.includes('complementCount')));
});

test('反対の条件の選択肢：正しいものがちょうど1つ、意味が同じ選択肢はエラー', () => {
  const q = getQuestion('prob-tree-011');
  assert.deepEqual(validateQuestion(q), []);
  assert.equal(q.complementChoices.length, 4);
  // 意味が同じ選択肢（「1回も表が出ない」は「3回とも裏」と同じ場合）
  const dup = {
    ...q,
    complementChoices: [
      ...q.complementChoices.filter((c) => c.id !== 'c-one'),
      { id: 'c-same', label: '1回も表が出ない', condition: { operation: 'countItem', item: 'T', comparison: 'equal', value: 3 } },
    ],
  };
  assert.ok(validateQuestion(dup).some((e) => e.includes('ちょうど1つ') || e.includes('意味が同じ')));
  const noAnswer = { ...q, complementChoices: q.complementChoices.filter((c) => c.id !== q.complementChoiceAnswer) };
  assert.ok(validateQuestion(noAnswer).some((e) => e.includes('ちょうど1つ')));
});

test('★★では反対の条件を問題の中で示し（選択肢なし）、★★★では選択肢から選ぶ', () => {
  for (const q of complementQuestions()) {
    const choose = q.steps.some((s) => s.type === STEP_TYPES.CHOOSE_COMPLEMENT);
    assert.equal(choose, q.difficulty === 3, q.id);
    const select = q.steps.find((s) => s.selectTarget === 'complement');
    assert.ok(select, `${q.id}: 反対の場合を選ぶステップ`);
    assert.ok(q.steps.every((s) => s.type !== STEP_TYPES.COUNT_OUTCOMES), `${q.id}: 「かぞえる」ステップなし`);
    assert.ok(q.steps.some((s) => s.probabilityTarget === 'complement'), `${q.id}: 反対の場合の確率`);
  }
});
