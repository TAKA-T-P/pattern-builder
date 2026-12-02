/**
 * 3人のじゃんけんと、樹形図の完成結果数の上限（27通り）の検証（追加実装指示書 11章）
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getQuestion, loadProbabilityQuestions } from './helpers.js';
import { solveAll } from './run-helpers.js';
import { evaluateCondition, jankenOutcome } from '../js/utils/conditions.js';
import { TREE_LIMITS, STEP_TYPES } from '../js/config.js';
import { isWithinBuilderLimits, GENERATION_LIMITS } from '../js/generators/question-generator.js';
import { validateQuestion, computeOutcomeSets } from '../js/core/question-validator.js';
import { validateTree } from '../js/core/answer-validator.js';
import { createTreeFromOutcomes, addNode, removeNode, ROOT_ID } from '../js/builders/tree-builder.js';
import { QuestionRun } from '../js/core/game-manager.js';
import { reduceFraction } from '../js/utils/fraction.js';

// ---------------------------------------------------------------- 独立した列挙と勝敗（エンジンを使わない）
const HANDS = ['rock', 'scissors', 'paper'];
const BEATS = { rock: 'scissors', scissors: 'paper', paper: 'rock' };
const ALL = HANDS.flatMap((a) => HANDS.flatMap((b) => HANDS.map((c) => [a, b, c])));
/** 素朴な判定：勝つ手（2種類だけ出たとき、相手に勝てる方の手） */
function naive(hands) {
  const kinds = [...new Set(hands)];
  if (kinds.length !== 2) return { winners: [], losers: [] };
  const win = BEATS[kinds[0]] === kinds[1] ? kinds[0] : kinds[1];
  return {
    win,
    winners: [0, 1, 2].filter((i) => hands[i] === win),
    losers: [0, 1, 2].filter((i) => hands[i] !== win),
  };
}
const count = (pred) => ALL.filter(pred).length;

const MATH = [
  ['すべての場合', () => true, 27],
  ['3人とも同じ手', (h) => new Set(h).size === 1, 3],
  ['3人とも異なる手', (h) => new Set(h).size === 3, 6],
  ['あいこ', (h) => naive(h).winners.length === 0, 9],
  ['勝負がつく', (h) => naive(h).winners.length > 0, 18],
  ['1人だけが勝つ', (h) => naive(h).winners.length === 1, 9],
  ['2人が勝つ', (h) => naive(h).winners.length === 2, 9],
  ['Aさんが勝つ', (h) => naive(h).winners.includes(0), 9],
  ['Aさんが負ける', (h) => naive(h).losers.includes(0), 9],
  ['Aさんだけが勝つ', (h) => naive(h).winners.join() === '0', 3],
  ['Aさんだけが負ける', (h) => naive(h).losers.join() === '0', 3],
  ['AさんとBさんだけが勝つ', (h) => naive(h).winners.join() === '0,1', 3],
  ['Aさんが負けない', (h) => !naive(h).losers.includes(0), 18],
  ['Aさんだけがグーを出して勝つ', (h) => h[0] === 'rock' && naive(h).winners.join() === '0', 1],
  ['Aさんがグーを出して勝つ', (h) => h[0] === 'rock' && naive(h).winners.includes(0), 3],
  ['グーを出した人が勝つ', (h) => naive(h).win === 'rock', 6],
  ['ちょうど1人がグーを出す', (h) => h.filter((x) => x === 'rock').length === 1, 12],
  ['少なくとも1人がグーを出す', (h) => h.includes('rock'), 19],
];

test('3人のじゃんけん：指示書 11-2 の期待値（独立した列挙）', () => {
  for (const [name, pred, expected] of MATH) assert.equal(count(pred), expected, name);
});

// ---------------------------------------------------------------- 条件判定エンジン
const ctx = { itemsById: Object.fromEntries(HANDS.map((h) => [h, { id: h, group: h }])) };
const ev = (condition) => ALL.filter((o) => evaluateCondition(condition, o, ctx)).length;
const jr = (player, comparison, value) => ({ operation: 'jankenResult', player, comparison, value });
const jw = (comparison, value) => ({ operation: 'jankenWinnerCount', comparison, value });
const jl = (comparison, value) => ({ operation: 'jankenLoserCount', comparison, value });
const and = (...conditions) => ({ logic: 'and', conditions });
const at = (index, value) => ({ operation: 'itemAt', index, comparison: 'equal', value });

test('条件判定エンジン：3人のじゃんけんの勝敗（あいこの2つのパターン・勝者と敗者の人数・指定した人）', () => {
  assert.deepEqual(jankenOutcome(['rock', 'rock', 'rock']), { isDraw: true, winners: [], losers: [], winnerCount: 0, loserCount: 0, winningHand: null });
  assert.equal(jankenOutcome(['rock', 'scissors', 'paper']).isDraw, true);
  assert.deepEqual(jankenOutcome(['rock', 'scissors', 'scissors']).winners, [0]);
  assert.deepEqual(jankenOutcome(['rock', 'rock', 'scissors']).winners, [0, 1]);
  assert.deepEqual(jankenOutcome(['rock', 'paper', 'paper']).losers, [0]);
  assert.deepEqual(jankenOutcome(['rock', 'paper', 'rock']).winners, [1]);
  // エンジンの条件で、11-2 の期待値と一致する
  assert.equal(ev(jw('equal', 0)), 9);
  assert.equal(ev(jw('greaterThanOrEqual', 1)), 18);
  assert.equal(ev(jw('equal', 1)), 9);
  assert.equal(ev(jw('equal', 2)), 9);
  assert.equal(ev(jr(0, 'equal', 'win')), 9);
  assert.equal(ev(jr(0, 'equal', 'lose')), 9);
  assert.equal(ev(and(jr(0, 'equal', 'win'), jw('equal', 1))), 3);
  assert.equal(ev(and(jr(0, 'equal', 'lose'), jl('equal', 1))), 3);
  assert.equal(ev(and(jr(0, 'equal', 'win'), jr(1, 'equal', 'win'), jw('equal', 2))), 3);
  assert.equal(ev(jr(0, 'notEqual', 'lose')), 18);
  assert.equal(ev(and(at(0, 'rock'), jr(0, 'equal', 'win'), jw('equal', 1))), 1);
  assert.equal(ev(and(at(0, 'rock'), jr(0, 'equal', 'win'))), 3);
  assert.equal(ev({ operation: 'jankenWinningHand', comparison: 'equal', value: 'rock' }), 6);
  assert.equal(ev({ operation: 'countItem', item: 'rock', comparison: 'equal', value: 1 }), 12);
  assert.equal(ev({ operation: 'countItem', item: 'rock', comparison: 'greaterThanOrEqual', value: 1 }), 19);
  // 2人のじゃんけんの判定は変わらない
  const two = HANDS.flatMap((a) => HANDS.map((b) => [a, b]));
  assert.equal(two.filter((o) => evaluateCondition(jr(0, 'equal', 'win'), o, ctx)).length, 3);
  assert.equal(two.filter((o) => evaluateCondition(jr(0, 'equal', 'draw'), o, ctx)).length, 3);
});

test('対称性：人（A・B・C）や手（グー・チョキ・パー）を入れ替えても、対応する条件の場合の数は等しい', () => {
  for (const p of [0, 1, 2]) {
    assert.equal(ev(jr(p, 'equal', 'win')), 9);
    assert.equal(ev(jr(p, 'equal', 'lose')), 9);
    assert.equal(ev(and(jr(p, 'equal', 'win'), jw('equal', 1))), 3);
    assert.equal(ev(and(jr(p, 'equal', 'lose'), jl('equal', 1))), 3);
    for (const h of HANDS) {
      assert.equal(ev(and(at(p, h), jr(p, 'equal', 'win'))), 3, `${p} ${h}`);
      assert.equal(ev(and(at(p, h), jr(p, 'equal', 'win'), jw('equal', 1))), 1, `${p} ${h}`);
    }
  }
  for (const h of HANDS) {
    assert.equal(ev({ operation: 'jankenWinningHand', comparison: 'equal', value: h }), 6, h);
    assert.equal(ev({ operation: 'countItem', item: h, comparison: 'equal', value: 1 }), 12, h);
    assert.equal(ev({ operation: 'countItem', item: h, comparison: 'greaterThanOrEqual', value: 1 }), 19, h);
  }
});

// ---------------------------------------------------------------- 樹形図の上限（11-1）
function fakeTree(outcomes) {
  return { type: 'tree', totalCount: outcomes, correctOutcomes: Array.from({ length: outcomes }, (_, i) => [`x${i}`]), treeConfig: { depth: 1, choicesByLevel: [['a']], initialTree: [] } };
}

test('樹形図の完成結果数の上限は27通り（共通の定数）。24通り・25〜27通りは使え、28通りは使えない', () => {
  assert.equal(TREE_LIMITS.maxOutcomes, 27);
  assert.equal(GENERATION_LIMITS.maxTreeOutcomes, TREE_LIMITS.maxOutcomes);
  assert.equal(isWithinBuilderLimits(fakeTree(24)), true);
  assert.equal(isWithinBuilderLimits(fakeTree(27)), true);
  assert.equal(isWithinBuilderLimits(fakeTree(28)), false);
});

test('27通りの樹形図：正しければ正解、26通りでは不足、重複や誤った枝があれば不正解', () => {
  const q = getQuestion('janken3-tree-002');
  assert.equal(q.totalCount, 27);
  const full = createTreeFromOutcomes(q.correctOutcomes, 3);
  assert.equal(validateTree(full, q).isCorrect, true);
  assert.equal(Object.keys(full.nodes).length, 40, 'ルート1＋3＋9＋27');
  const missing = createTreeFromOutcomes(q.correctOutcomes.slice(1), 3);
  const m = validateTree(missing, q);
  assert.equal(m.isCorrect, false);
  assert.equal(m.summary.missingCount, 1);
  // 同じ親の下に同じ手を2回追加すると重複
  const dup = createTreeFromOutcomes(q.correctOutcomes, 3);
  const a = dup.nodes[ROOT_ID].children[0];
  const b = dup.nodes[a].children[0];
  addNode(dup, b, 'rock');
  assert.ok(validateTree(dup, q).errors.some((e) => e.type === 'duplicate-sibling'));
  // 27本あっても、1本を誤った手に入れ替えると不正解
  const wrong = createTreeFromOutcomes(q.correctOutcomes, 3);
  const leafParent = wrong.nodes[wrong.nodes[wrong.nodes[ROOT_ID].children[0]].children[0]];
  removeNode(wrong, leafParent.children[0]);
  addNode(wrong, leafParent.id, 'paper');
  assert.equal(validateTree(wrong, q).isCorrect, false);
});

// ---------------------------------------------------------------- 固定問題6問（10章）
const FIXED = {
  'janken3-tree-001': [2, 'counting', 9, null],
  'janken3-tree-002': [2, 'probability', 9, '1/3'],
  'janken3-tree-003': [2, 'probability', 18, '2/3'],
  'janken3-tree-004': [3, 'probability', 3, '1/9'],
  'janken3-tree-005': [3, 'probability', 9, '1/3'],
  'janken3-tree-006': [3, 'probability', 3, '1/9'],
};

test('固定問題：3人のじゃんけん6問（樹形図・3階層・27通り）', () => {
  const list = loadProbabilityQuestions().filter((q) => q.id.startsWith('janken3-'));
  assert.deepEqual(list.map((q) => q.id).sort(), Object.keys(FIXED));
  for (const q of list) {
    const [difficulty, content, target, p] = FIXED[q.id];
    assert.deepEqual(validateQuestion(q), [], q.id);
    assert.equal(q.type, 'tree');
    assert.equal(q.difficulty, difficulty, q.id);
    assert.equal(q.learningContent, content, q.id);
    assert.equal(q.categoryGroup, 'janken');
    assert.deepEqual(q.grade, ['junior2']);
    assert.equal(q.treeConfig.depth, 3);
    assert.deepEqual(q.treeConfig.levelLabels, ['Aさん', 'Bさん', 'Cさん']);
    assert.equal(q.treeConfig.allowReuse, true);
    assert.equal(computeOutcomeSets(q).all.length, 27);
    assert.equal(q.targetCount, target, q.id);
    if (p) {
      const r = reduceFraction(q.targetCount, q.totalCount);
      assert.equal(`${r.numerator}/${r.denominator}`, p, q.id);
      assert.ok(q.question.includes('同じ確からしさ'), `${q.id}: 前提を明記`);
      assert.deepEqual(q.steps.map((s) => s.type), [STEP_TYPES.BUILD_TREE, STEP_TYPES.SELECT_OUTCOMES, STEP_TYPES.CALCULATE_PROBABILITY]);
    } else {
      assert.deepEqual(q.steps.map((s) => s.type), [STEP_TYPES.BUILD_TREE, STEP_TYPES.SELECT_OUTCOMES, STEP_TYPES.COUNT_OUTCOMES]);
    }
    // ★★は第1階層を固定、★★★はスタートのみ
    assert.equal(q.treeConfig.initialTree.length, difficulty === 2 ? 3 : 0, q.id);
    assert.deepEqual(solveAll(new QuestionRun(q)), [], `${q.id}: 最後まで解ける`);
  }
  // あいこ：2つのパターンを説明し、ヒント3でグー・グー・グーとグー・チョキ・パーを補助表示する
  const draw = getQuestion('janken3-tree-002');
  assert.ok(draw.explanation.includes('3＋6＝9') && draw.explanation.includes('9/27＝1/3'));
  const hint3 = draw.steps[1].hints[2];
  assert.deepEqual(hint3.highlightPaths, [['rock', 'rock', 'rock'], ['rock', 'scissors', 'paper']]);
  // Aさんだけが勝つ：3通りの説明
  assert.ok(getQuestion('janken3-tree-004').explanation.includes('BさんとCさんが同じ手'));
});
