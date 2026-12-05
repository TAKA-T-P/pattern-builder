import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getQuestion } from './helpers.js';
import {
  buildTableModel, createTableState, findCellKeyByValues, getBlankCellKeys, setCellInput, toggleCellSelection,
  CELL_KINDS, getCanonicalSelection, isCellSelectable,
} from '../js/builders/table-builder.js';
import {
  validateTableSelection, validateTableValidity, validateTableValues,
} from '../js/core/answer-validator.js';

function setup(id) {
  const q = getQuestion(id);
  const model = buildTableModel(q);
  const state = createTableState(model);
  return { q, model, state };
}

function select(model, state, refs) {
  for (const [r, c] of refs) {
    const key = findCellKeyByValues(model, r, c);
    assert.ok(key, `cell ${r},${c}`);
    state.cells[key].isSelected = true;
  }
}

const SUM7 = [[1, 6], [2, 5], [3, 4], [4, 3], [5, 2], [6, 1]];

test('正しいマスをすべて選択 → 正解', () => {
  const { model, state } = setup('table-001');
  select(model, state, SUM7);
  assert.equal(validateTableSelection(model, state, model.targetOutcomeKeys).isCorrect, true);
});

test('正しいマスを異なる順番で選択 → 正解', () => {
  const { model, state } = setup('table-001');
  select(model, state, SUM7.slice().reverse());
  assert.equal(validateTableSelection(model, state, model.targetOutcomeKeys).isCorrect, true);
});

test('一部の正解マスを選択し忘れる → 不正解', () => {
  const { model, state } = setup('table-001');
  select(model, state, SUM7.slice(0, 4));
  const r = validateTableSelection(model, state, model.targetOutcomeKeys);
  assert.equal(r.isCorrect, false);
  assert.equal(r.summary.missingCount, 2);
});

test('余分なマスを選択 → 不正解', () => {
  const { model, state } = setup('table-001');
  select(model, state, [...SUM7, [3, 3]]);
  const r = validateTableSelection(model, state, model.targetOutcomeKeys);
  assert.equal(r.isCorrect, false);
  assert.equal(r.summary.extraCount, 1);
});

test('空欄の値がすべて正しい → 正解／誤った値 → 不正解', () => {
  const { model, state } = setup('table-002');
  for (const key of getBlankCellKeys(model)) {
    setCellInput(model, state, key, model.cells[key].expectedValue);
  }
  assert.equal(validateTableValues(model, state).isCorrect, true);

  const key = findCellKeyByValues(model, 3, 4);
  setCellInput(model, state, key, 6);
  const r = validateTableValues(model, state);
  assert.equal(r.isCorrect, false);
  assert.equal(r.summary.wrongCount, 1);
  assert.equal(r.errors[0].cellKey, key);
});

test('未入力の空欄 → 不正解（blank-cell）／固定マスには入力できない', () => {
  const { model, state } = setup('table-002');
  const r = validateTableValues(model, state);
  assert.equal(r.isCorrect, false);
  assert.equal(r.summary.blankCount, 6);
  const fixedKey = findCellKeyByValues(model, 1, 1);
  assert.equal(setCellInput(model, state, fixedKey, 5), false);
});

test('組み合わせの文字列の空欄補充（table-004）', () => {
  const { model, state } = setup('table-004');
  const key = findCellKeyByValues(model, 'curry', 'tea');
  assert.equal(model.cells[key].expectedValue, 'カレー・お茶');
  for (const k of getBlankCellKeys(model)) setCellInput(model, state, k, model.cells[k].expectedValue);
  assert.equal(validateTableValues(model, state).isCorrect, true);
});

test('同一人物を2回選択（対角線の無効マス） → 不正解', () => {
  const { model, state } = setup('table-010');
  const diag = findCellKeyByValues(model, 'A', 'A');
  assert.equal(model.cells[diag].kind, CELL_KINDS.INVALID);
  assert.equal(isCellSelectable(model, diag), true); // ★★では生徒が判断する
  for (const key of model.cellOrder) state.cells[key].isSelected = true;
  const r = validateTableSelection(model, state, model.validOutcomeKeys);
  assert.equal(r.isCorrect, false);
  assert.equal(r.summary.invalidCount, 4);
  state.cells[findCellKeyByValues(model, 'A', 'A')].isSelected = false;
  state.cells[findCellKeyByValues(model, 'B', 'B')].isSelected = false;
  state.cells[findCellKeyByValues(model, 'C', 'C')].isSelected = false;
  state.cells[findCellKeyByValues(model, 'D', 'D')].isSelected = false;
  assert.equal(validateTableSelection(model, state, model.validOutcomeKeys).isCorrect, true);
});

test('無効マスを表示する問題では無効マスを選択できない', () => {
  const { model, state } = setup('table-005');
  const diag = findCellKeyByValues(model, 'B', 'B');
  assert.equal(isCellSelectable(model, diag), false);
  assert.equal(toggleCellSelection(model, state, diag), false);
});

test('サイコロの(2,6)と(6,2)は別々の場合として扱う', () => {
  const q = getQuestion('table-002');
  const model = buildTableModel(q);
  const a = model.cells[findCellKeyByValues(model, 2, 6)];
  const b = model.cells[findCellKeyByValues(model, 6, 2)];
  assert.notEqual(a.outcomeKey, b.outcomeKey);
  const state = createTableState(model);
  select(model, state, [[2, 6], [6, 2]]);
  assert.equal(validateTableValidity(model, state).isCorrect, true);
});

test('順序を区別しない問題でABとBAを選択 → 重複として扱う', () => {
  const { model, state } = setup('table-009');
  const all = [['A', 'B'], ['A', 'C'], ['A', 'D'], ['A', 'E'], ['B', 'C'], ['B', 'D'], ['B', 'E'], ['C', 'D'], ['C', 'E'], ['D', 'E']];
  select(model, state, [...all, ['B', 'A']]);
  const r = validateTableSelection(model, state, model.validOutcomeKeys);
  assert.equal(r.isCorrect, false);
  assert.equal(r.summary.duplicateCount, 1);
  assert.equal(r.summary.extraCount, 0);
});

test('順序を区別しない問題でABの代わりにBAを選択 → 整理方法の指定がなければ正解', () => {
  const { model, state } = setup('table-009');
  select(model, state, [['B', 'A'], ['A', 'C'], ['D', 'A'], ['A', 'E'], ['C', 'B'], ['B', 'D'], ['B', 'E'], ['C', 'D'], ['E', 'C'], ['D', 'E']]);
  assert.equal(validateTableSelection(model, state, model.validOutcomeKeys).isCorrect, true);
});

test('右上を使う指定がある問題では、左下のマスは不正解（outside-area）', () => {
  const { model, state } = setup('table-005');
  select(model, state, [['A', 'B'], ['A', 'C'], ['A', 'D'], ['B', 'C'], ['B', 'D'], ['C', 'D']]);
  assert.equal(validateTableSelection(model, state, model.validOutcomeKeys).isCorrect, true);
  state.cells[findCellKeyByValues(model, 'A', 'B')].isSelected = false;
  select(model, state, [['B', 'A']]);
  const r = validateTableSelection(model, state, model.validOutcomeKeys);
  assert.equal(r.isCorrect, false);
  assert.equal(r.summary.outsideCount, 1);
  assert.equal(model.cells[findCellKeyByValues(model, 'B', 'A')].kind, CELL_KINDS.DUPLICATE);
});

test('無効マスと重複マスを別の種類として扱う', () => {
  const { model } = setup('table-005');
  const kinds = model.cellOrder.map((k) => model.cells[k].kind);
  assert.equal(kinds.filter((k) => k === CELL_KINDS.INVALID).length, 4);
  assert.equal(kinds.filter((k) => k === CELL_KINDS.DUPLICATE).length, 6);
  assert.equal(kinds.filter((k) => k === CELL_KINDS.VALID).length, 6);
});

test('正解数が0のテストデータで何も選択しない → 正解', () => {
  const q = getQuestion('table-001');
  q.condition = { operation: 'sum', comparison: 'equal', value: 13 };
  const model = buildTableModel(q);
  assert.equal(model.targetOutcomeKeys.length, 0);
  const state = createTableState(model);
  assert.equal(validateTableSelection(model, state, model.targetOutcomeKeys).isCorrect, true);
});

test('正解の選択（正解を見る用）は判定でも正解になる', () => {
  for (const id of ['table-001', 'table-005', 'table-009', 'table-010', 'table-015']) {
    const { model, state } = setup(id);
    const markValid = ['table-005', 'table-009', 'table-010'].includes(id);
    const keys = markValid ? model.validOutcomeKeys : model.targetOutcomeKeys;
    for (const k of getCanonicalSelection(model, keys)) state.cells[k].isSelected = true;
    assert.equal(validateTableSelection(model, state, keys).isCorrect, true, id);
  }
});

test('「対角線に×」：行と列が同じ表だけで使え、×のマスは選べない', async () => {
  const { canCrossDiagonal, getDiagonalCellKeys, isCellCrossed, setDiagonalCross } = await import('../js/builders/table-builder.js');
  // 最初から対角線に×がある問題・行と列が違う表では使わない
  assert.equal(canCrossDiagonal(setup('table-005').model), false);
  assert.equal(canCrossDiagonal(setup('table-004').model), false);
  // サイコロ・コインの表は対角線のマスも正しい場合なので出さない
  assert.equal(canCrossDiagonal(setup('table-001').model), false);
  assert.equal(canCrossDiagonal(setup('table-003').model), false);
  assert.equal(canCrossDiagonal(setup('table-018').model), false);
  assert.equal(canCrossDiagonal(setup('table-022').model), true, '整数づくり（同じ数字を2回使えない）');

  const { model, state } = setup('table-010');
  assert.equal(canCrossDiagonal(model), true);
  const diag = getDiagonalCellKeys(model);
  assert.equal(diag.length, 4);
  toggleCellSelection(model, state, diag[0]);
  assert.equal(setDiagonalCross(model, state, true), true);
  assert.ok(diag.every((k) => isCellCrossed(model, state, k)));
  assert.equal(state.cells[diag[0]].isSelected, false, '×を付けると選択を解除');
  assert.equal(toggleCellSelection(model, state, diag[1]), false, '×のマスは選べない');
  assert.equal(setDiagonalCross(model, state, true), false, '変化なし');
  assert.equal(setDiagonalCross(model, state, false), true);
  assert.equal(toggleCellSelection(model, state, diag[1]), true, '×を消すと選べる');
});

test('「対角線に×」→「下半分に×」→「×を消す」：3つの段階（Ver. 0.7.7）', async () => {
  const {
    CROSS_BUTTON_LABELS, getCrossStage, getDiagonalCellKeys, getLowerCellKeys, isCellCrossed, nextCrossStage, setCrossStage,
  } = await import('../js/builders/table-builder.js');
  assert.equal(nextCrossStage('none'), 'diagonal');
  assert.equal(nextCrossStage('diagonal'), 'lower');
  assert.equal(nextCrossStage('lower'), 'none');
  assert.deepEqual(CROSS_BUTTON_LABELS, { none: '対角線に×', diagonal: '下半分に×', lower: '×を消す' });

  const { model, state } = setup('table-010'); // 4×4
  const diag = getDiagonalCellKeys(model);
  const lower = getLowerCellKeys(model);
  assert.equal(lower.length, 6, '4×4 の対角線より左下は6マス');
  const upper = model.cellOrder.filter((k) => !diag.includes(k) && !lower.includes(k));
  assert.equal(upper.length, 6);
  // 左下のマス（行の番号 ＞ 列の番号）
  for (const k of lower) {
    const c = model.cells[k];
    assert.ok(model.rows.findIndex((r) => r.id === c.rowId) > model.columns.findIndex((col) => col.id === c.columnId), k);
  }
  toggleCellSelection(model, state, lower[0]);
  toggleCellSelection(model, state, upper[0]);
  assert.equal(getCrossStage(state), 'none');
  assert.equal(setCrossStage(model, state, 'diagonal'), true);
  assert.ok(diag.every((k) => isCellCrossed(model, state, k)));
  assert.ok(lower.every((k) => !isCellCrossed(model, state, k)), '対角線だけ');
  assert.equal(state.cells[lower[0]].isSelected, true, '左下のマスはまだ選べる');
  assert.equal(setCrossStage(model, state, 'lower'), true);
  assert.equal(getCrossStage(state), 'lower');
  assert.ok([...diag, ...lower].every((k) => isCellCrossed(model, state, k)), '対角線と左下に×');
  assert.ok(upper.every((k) => !isCellCrossed(model, state, k)), '右上には付けない');
  assert.equal(state.cells[lower[0]].isSelected, false, '×を付けたマスの選択は解除');
  assert.equal(state.cells[upper[0]].isSelected, true, '右上の選択はそのまま');
  assert.equal(toggleCellSelection(model, state, lower[1]), false, '左下の×のマスは選べない');
  assert.equal(setCrossStage(model, state, 'none'), true);
  assert.ok(model.cellOrder.every((k) => !isCellCrossed(model, state, k)), 'すべての×が消える');
  assert.equal(state.diagonalCrossed, false);
  assert.equal(state.lowerCrossed, false);
  // 対角線に×を付けられない表では何もしない
  const dice = setup('table-001');
  assert.equal(setCrossStage(dice.model, dice.state, 'lower'), false);
  assert.deepEqual(getLowerCellKeys(setup('table-004').model), [], '行と列が違う表には左下がない');
});
