/**
 * 搭載問題の検証。
 * 判定エンジンによる列挙だけでなく、実装指示書15章の期待値や、
 * エンジンとは独立した素朴な計算とも比較する。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAllQuestions, loadQuestions } from './helpers.js';
import {
  computeTableOutcomeSets, computeTreeOutcomeSets, validateQuestion, validateQuestionSet,
} from '../js/core/question-validator.js';
import { generateTreeOutcomes, filterOutcomes } from '../js/utils/combinatorics.js';
import { buildTableModel } from '../js/builders/table-builder.js';
import { createTreeFromSpec, getBlankNodeIds } from '../js/builders/tree-builder.js';

// 実装指示書 15章の表（全場合・答え）
const SPEC = {
  'tree-001': [6, 6], 'tree-002': [6, 6], 'tree-003': [4, 4], 'tree-004': [6, 6], 'tree-005': [6, 6],
  'tree-006': [6, 6], 'tree-007': [12, 12], 'tree-008': [8, 8], 'tree-009': [6, 2], 'tree-010': [9, 9],
  'tree-011': [9, 9], 'tree-012': [12, 6], 'tree-013': [24, 24], 'tree-014': [8, 3], 'tree-015': [18, 18],
  'table-001': [36, 6], 'table-002': [36, 5], 'table-003': [36, 6], 'table-004': [6, 6], 'table-005': [6, 6],
  'table-006': [36, 8], 'table-007': [36, 27], 'table-008': [36, 6], 'table-009': [10, 10], 'table-010': [12, 12],
  'table-011': [36, 15], 'table-012': [36, 15], 'table-013': [36, 7], 'table-014': [36, 8], 'table-015': [36, 12],
};

const all = loadAllQuestions();

test('固定問題30問（各形式・各難易度5問ずつ）が搭載されている', () => {
  assert.equal(all.length, 30);
  for (const type of ['tree', 'table']) {
    for (const d of [1, 2, 3]) {
      assert.equal(all.filter((q) => q.type === type && q.difficulty === d).length, 5, `${type} ★${d}`);
    }
  }
  assert.deepEqual(all.map((q) => q.id).sort(), Object.keys(SPEC).sort());
});

test('問題IDが重複していない・全問題がデータ検証を通過する', () => {
  assert.equal(new Set(all.map((q) => q.id)).size, all.length);
  const { validQuestions, errors } = validateQuestionSet(all);
  assert.deepEqual(errors, []);
  assert.equal(validQuestions.length, 30);
});

test('全場合の数・答えが実装指示書15章の値と一致する', () => {
  for (const q of all) {
    const [total, answer] = SPEC[q.id];
    assert.equal(q.totalCount, total, `${q.id} totalCount`);
    const countStep = q.steps[q.steps.length - 1];
    const expected = countStep.countTarget === 'target' ? q.targetCount : q.totalCount;
    assert.equal(expected, answer, `${q.id} 答え`);
  }
});

test('樹形図：設定からの列挙が totalCount・correctOutcomes と一致する', () => {
  for (const q of loadQuestions('tree')) {
    assert.equal(generateTreeOutcomes(q.treeConfig).length, q.totalCount, q.id);
    assert.equal(q.correctOutcomes.length, q.totalCount, q.id);
    assert.equal(new Set(q.correctOutcomes.map((o) => JSON.stringify(o))).size, q.totalCount, `${q.id} 重複なし`);
    const { all: outcomes, target } = computeTreeOutcomeSets(q);
    if (q.condition) {
      assert.equal(target.length, q.targetCount, q.id);
      assert.equal(filterOutcomes(outcomes, q.condition, {
        itemsById: Object.fromEntries(q.items.map((i) => [i.id, i])),
      }).length, q.targetCount);
    }
  }
});

test('樹形図：独立した計算（積の法則・素朴なループ）による検証', () => {
  const byId = Object.fromEntries(all.map((q) => [q.id, q]));
  // 積の法則
  assert.equal(3 * 2, byId['tree-001'].totalCount);
  assert.equal(3 * 2 * 1, byId['tree-006'].totalCount);
  assert.equal(4 * 3, byId['tree-007'].totalCount);
  assert.equal(2 ** 3, byId['tree-008'].totalCount);
  assert.equal(3 * 3, byId['tree-011'].totalCount);
  assert.equal(4 * 3 * 2, byId['tree-013'].totalCount);
  assert.equal(3 * 3 * 2, byId['tree-015'].totalCount);
  // 素朴なループ：1〜4の2けたの奇数
  let odd = 0;
  for (let a = 1; a <= 4; a += 1) for (let b = 1; b <= 4; b += 1) if (a !== b && (10 * a + b) % 2 === 1) odd += 1;
  assert.equal(odd, byId['tree-012'].targetCount);
  // コイン3回で表がちょうど2回
  let two = 0;
  for (let m = 0; m < 8; m += 1) if ([0, 1, 2].filter((i) => (m >> i) & 1).length === 2) two += 1;
  assert.equal(two, byId['tree-014'].targetCount);
  // 0〜3の3けたの整数
  let three = 0;
  for (let a = 1; a <= 3; a += 1) for (let b = 0; b <= 3; b += 1) for (let c = 0; c <= 3; c += 1) {
    if (a !== b && b !== c && a !== c) three += 1;
  }
  assert.equal(three, byId['tree-015'].totalCount);
  // 正解経路の中身：先頭が0の経路・同じカードの再使用がない
  for (const id of ['tree-011', 'tree-015']) {
    assert.ok(byId[id].correctOutcomes.every((o) => o[0] !== '0'), id);
  }
  for (const q of loadQuestions('tree').filter((x) => !x.treeConfig.allowReuse)) {
    assert.ok(q.correctOutcomes.every((o) => new Set(o).size === o.length), q.id);
  }
});

test('表：独立した素朴な計算による検証（サイコロ）', () => {
  const pairs = [];
  for (let a = 1; a <= 6; a += 1) for (let b = 1; b <= 6; b += 1) pairs.push([a, b]);
  const isPrime = (n) => [2, 3, 5, 7, 11].includes(n);
  const expected = {
    'table-001': pairs.filter(([a, b]) => a + b === 7).length,
    'table-002': pairs.filter(([a, b]) => a + b === 8).length,
    'table-003': pairs.filter(([a, b]) => a === b).length,
    'table-006': pairs.filter(([a, b]) => Math.abs(a - b) === 2).length,
    'table-007': pairs.filter(([a, b]) => (a * b) % 2 === 0).length,
    'table-008': pairs.filter(([a, b]) => a + b >= 10).length,
    'table-011': pairs.filter(([a, b]) => (a * b) % 6 === 0).length,
    'table-012': pairs.filter(([a, b]) => isPrime(a + b)).length,
    'table-013': pairs.filter(([a, b]) => Math.max(a, b) === 4).length,
    'table-014': pairs.filter(([a, b]) => [1, 4, 9, 16, 25, 36].includes(a * b)).length,
    'table-015': pairs.filter(([a, b]) => (a + b) % 2 === 0 && a !== b).length,
  };
  for (const [id, count] of Object.entries(expected)) {
    const q = all.find((x) => x.id === id);
    assert.equal(count, q.targetCount, id);
    assert.equal(computeTableOutcomeSets(q).target.length, count, `${id} engine`);
    assert.equal(buildTableModel(q).targetOutcomeKeys.length, count, `${id} model`);
  }
  // 人の選び方
  const byId = Object.fromEntries(all.map((q) => [q.id, q]));
  assert.equal((4 * 3) / 2, byId['table-005'].totalCount);
  assert.equal((5 * 4) / 2, byId['table-009'].totalCount);
  assert.equal(4 * 3, byId['table-010'].totalCount);
  assert.equal(3 * 2, byId['table-004'].totalCount);
  for (const id of ['table-004', 'table-005', 'table-009', 'table-010']) {
    assert.equal(buildTableModel(byId[id]).validOutcomeKeys.length, byId[id].totalCount, id);
  }
});

test('表：最大6行×6列・空欄の正解値が算出できる', () => {
  for (const q of loadQuestions('table')) {
    assert.ok(q.tableConfig.rows.length <= 6 && q.tableConfig.columns.length <= 6, q.id);
    const model = buildTableModel(q);
    for (const key of model.cellOrder) {
      const cell = model.cells[key];
      if (cell.isBlankTarget) assert.notEqual(cell.expectedValue, null, `${q.id} ${key}`);
    }
  }
  const t2 = buildTableModel(all.find((q) => q.id === 'table-006'));
  const key = t2.cellOrder.find((k) => t2.cells[k].rowValue === 3 && t2.cells[k].columnValue === 5);
  assert.equal(t2.cells[key].expectedValue, 2, '差は大きい方から小さい方をひく');
});

test('★の樹形図は空欄補充型で、空欄の選択肢がすべて1択にはならない', () => {
  for (const q of loadQuestions('tree').filter((x) => x.difficulty === 1)) {
    assert.equal(q.treeConfig.editMode, 'fill-blank', q.id);
    const state = createTreeFromSpec(q.treeConfig.initialTree, q.treeConfig.depth);
    assert.ok(getBlankNodeIds(state).length >= 2, q.id);
  }
  for (const q of loadQuestions('tree').filter((x) => x.difficulty === 2)) {
    assert.equal(q.treeConfig.editMode, 'free', q.id);
    assert.ok(q.treeConfig.initialTree.length > 0, `${q.id} 第1階層あり`);
  }
  for (const q of loadQuestions('tree').filter((x) => x.difficulty === 3)) {
    assert.equal(q.treeConfig.initialTree.length, 0, `${q.id} ルートのみ`);
  }
});

test('★★★の表問題はマス内の計算結果を表示しない', () => {
  for (const q of loadQuestions('table').filter((x) => x.difficulty === 3)) {
    assert.equal(q.tableConfig.showCellValues, false, q.id);
  }
});

test('データ検証：不正なデータを検出できる', () => {
  const base = all.find((q) => q.id === 'tree-001');
  const broken = (fn) => {
    const q = structuredClone(base);
    fn(q);
    return validateQuestion(q);
  };
  assert.ok(broken((q) => { q.totalCount = 7; }).length > 0, 'totalCount の不一致');
  assert.ok(broken((q) => { q.treeConfig.choicesByLevel[0].push('Z'); }).length > 0, '存在しない項目ID');
  assert.ok(broken((q) => { q.treeConfig.depth = 4; }).length > 0, '不正な階層数');
  assert.ok(broken((q) => { q.treeConfig.initialTree[0].children[0].itemId = 'A'; }).length > 0, '初期樹形図と正解経路の不整合');
  assert.ok(broken((q) => { q.correctOutcomes.pop(); }).length > 0, '正解経路の不足');
  assert.ok(broken((q) => {
    q.condition = { operation: 'average', comparison: 'equal', value: 1 };
    q.targetCount = 1;
  }).length > 0, '未対応の条件');
  assert.ok(broken((q) => { q.steps[0].type = 'select-cells'; }).length > 0, '形式に合わないステップ');
  const dup = validateQuestionSet([base, structuredClone(base)]);
  assert.ok(dup.errors.some((e) => e.includes('重複')), '問題IDの重複');

  const table = all.find((q) => q.id === 'table-001');
  const t = structuredClone(table);
  t.targetCount = 5;
  assert.ok(validateQuestion(t).length > 0, 'targetCount の不一致');
  const t2 = structuredClone(table);
  t2.tableConfig.rows = [1, 2, 3, 4, 5, 6, 7];
  assert.ok(validateQuestion(t2).length > 0, '7行は上限超過');
});

test('問題文の表記：サイコロは大小で区別・同じカードの使用可否を明記', () => {
  for (const q of all) {
    if (q.question.includes('サイコロ')) assert.ok(q.question.includes('大小2個'), q.id);
    if (q.question.includes('カード') && !q.question.includes('すべて使って')) {
      assert.ok(q.question.includes('同じカードを2回使うことはできません'), q.id);
    }
    if (q.question.includes('コイン')) assert.ok(q.question.includes('区別'), q.id);
  }
});
