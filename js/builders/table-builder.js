/**
 * テーブルビルダーのデータモデル。
 *
 * - buildTableModel(question): 問題データから表の構造・正解情報を算出する（読み取り専用）
 * - createTableState(model):   生徒の解答状態（入力値・選択状態）を作る
 *
 * 正解情報（expectedValue・マスの種類・対象の場合）は model に、
 * 生徒の操作結果は tableState に分けて管理する。
 *
 * マスの種類（kind）
 * - valid:     有効なマス
 * - invalid:   無効マス（そもそも存在しない場合。例：同じ人を2回選ぶ）
 * - duplicate: 重複マス（場合としては存在するが、別のマスで数える。例：右上を使う指定がある組み合わせの左下）
 */
import { filterOutcomes, getTableInvalidReason, tableOutcomeKey } from '../utils/combinatorics.js';

export const CELL_KINDS = Object.freeze({
  VALID: 'valid',
  INVALID: 'invalid',
  DUPLICATE: 'duplicate',
});

export const CELL_OPERATIONS = Object.freeze({
  sum: { symbol: '＋', compute: (r, c) => r.value + c.value },
  difference: { symbol: '－', compute: (r, c) => Math.abs(r.value - c.value) },
  product: { symbol: '×', compute: (r, c) => r.value * c.value },
  max: { symbol: null, compute: (r, c) => Math.max(r.value, c.value) },
  min: { symbol: null, compute: (r, c) => Math.min(r.value, c.value) },
  pair: { symbol: null, compute: (r, c, cfg) => `${r.label}${cfg.pairJoiner ?? ''}${c.label}` },
  tuple: { symbol: null, compute: (r, c) => `${r.label},${c.label}` },
  // 数字を順に並べて整数を作る（行＝十の位、列＝一の位）。行が2・列が3 → 23
  number: { symbol: null, compute: (r, c) => Number(`${r.value}${c.value}`) },
  none: { symbol: null, compute: () => null },
});

export function cellKey(rowId, columnId) {
  return `${rowId}:${columnId}`;
}

function normalizeAxis(entries, prefix) {
  return entries.map((entry, index) => {
    if (entry !== null && typeof entry === 'object') {
      const value = entry.value ?? entry.id;
      return { id: `${prefix}${index + 1}`, label: entry.label ?? String(value), value, index };
    }
    return { id: `${prefix}${index + 1}`, label: String(entry), value: entry, index };
  });
}

/** [行の値, 列の値] の参照からマスのキーを得る */
export function findCellKeyByValues(model, rowValue, columnValue) {
  const row = model.rows.find((r) => r.value === rowValue);
  const column = model.columns.find((c) => c.value === columnValue);
  return row && column ? cellKey(row.id, column.id) : null;
}

export function buildTableModel(question) {
  const cfg = question.tableConfig;
  const rows = normalizeAxis(cfg.rows, 'r');
  const columns = normalizeAxis(cfg.columns, 'c');
  const orderMatters = cfg.orderMatters !== false;
  const selectionRule = cfg.selectionRule ?? 'any-orientation';
  const operation = CELL_OPERATIONS[cfg.cellOperation ?? 'none'];
  if (!operation) throw new Error(`未対応のマスの演算: ${cfg.cellOperation}`);

  const blankRefs = new Set((cfg.blankCells ?? []).map((ref) => JSON.stringify(ref)));
  const cells = {};
  const cellOrder = [];

  for (const row of rows) {
    for (const column of columns) {
      const key = cellKey(row.id, column.id);
      const invalidReason = getTableInvalidReason(cfg, row.value, column.value);
      let kind = CELL_KINDS.VALID;
      if (invalidReason) {
        kind = CELL_KINDS.INVALID;
      } else if (!orderMatters && selectionRule === 'upper-triangle' && row.index > column.index) {
        kind = CELL_KINDS.DUPLICATE;
      }
      cells[key] = {
        key,
        rowId: row.id,
        columnId: column.id,
        rowValue: row.value,
        columnValue: column.value,
        outcome: [row.value, column.value],
        outcomeKey: tableOutcomeKey(row.value, column.value, orderMatters),
        kind,
        invalidReason,
        expectedValue: kind === CELL_KINDS.INVALID ? null : operation.compute(row, column, cfg),
        // 無効マスを × で示さない問題で表示する内容。整数づくりでは「03」「22」のように、
        // 先頭の0が消えて1けたの数に見えないよう、数字をそのまま並べた文字列にする
        displayValue: kind === CELL_KINDS.INVALID && cfg.cellOperation === 'number'
          ? `${row.label}${column.label}` : null,
        isBlankTarget: blankRefs.has(JSON.stringify([row.value, column.value])),
      };
      cellOrder.push(key);
    }
  }

  // 有効な場合（重複を1つにまとめる）
  const validOutcomes = [];
  const canonicalCellByOutcome = {};
  for (const key of cellOrder) {
    const cell = cells[key];
    if (cell.kind !== CELL_KINDS.VALID) continue;
    if (canonicalCellByOutcome[cell.outcomeKey]) continue;
    canonicalCellByOutcome[cell.outcomeKey] = key;
    validOutcomes.push({ key: cell.outcomeKey, outcome: cell.outcome });
  }
  const targetOutcomes = question.condition
    ? filterOutcomesWithKeys(validOutcomes, question.condition)
    : validOutcomes;

  return {
    questionId: question.id,
    config: cfg,
    rows,
    columns,
    cells,
    cellOrder,
    orderMatters,
    selectionRule,
    operationSymbol: operation.symbol,
    validOutcomeKeys: validOutcomes.map((o) => o.key),
    targetOutcomeKeys: targetOutcomes.map((o) => o.key),
    canonicalCellByOutcome,
  };
}

function filterOutcomesWithKeys(list, condition) {
  const matched = new Set(filterOutcomes(list.map((o) => o.outcome), condition).map((o) => JSON.stringify(o)));
  return list.filter((o) => matched.has(JSON.stringify(o.outcome)));
}

export function createTableState(model) {
  const cells = {};
  for (const key of model.cellOrder) {
    cells[key] = { inputValue: null, isSelected: false };
  }
  return { cells };
}

export function getBlankCellKeys(model) {
  return model.cellOrder.filter((key) => model.cells[key].isBlankTarget);
}

export function getUnfilledCellKeys(model, state) {
  return getBlankCellKeys(model).filter((key) => state.cells[key].inputValue === null);
}

export function getSelectedCellKeys(model, state) {
  return model.cellOrder.filter((key) => state.cells[key].isSelected);
}

export function isCellSelectable(model, key) {
  const cell = model.cells[key];
  if (!cell) return false;
  if (cell.kind === CELL_KINDS.INVALID && model.config.showInvalidCells) return false;
  return true;
}

export function toggleCellSelection(model, state, key) {
  if (!isCellSelectable(model, key)) return false;
  state.cells[key].isSelected = !state.cells[key].isSelected;
  return true;
}

export function setCellInput(model, state, key, value) {
  if (!model.cells[key]?.isBlankTarget) return false;
  state.cells[key].inputValue = value === null ? null : String(value);
  return true;
}

/** 空欄補充で使う選択肢（指定がなければ正解値から自動生成） */
export function getFillChoices(model) {
  const input = model.config.fillInput ?? {};
  if (Array.isArray(input.choices)) return input.choices.map(String);
  const values = new Set();
  for (const key of model.cellOrder) {
    const v = model.cells[key].expectedValue;
    if (v !== null && v !== undefined) values.add(v);
  }
  return [...values]
    .sort((a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'ja')))
    .map(String);
}

export function getFillInputType(model) {
  return model.config.fillInput?.type === 'numpad' ? 'numpad' : 'choices';
}

/** マスに表示する文字列（生徒の入力 → 固定表示の値の順） */
export function getCellDisplay(model, state, key, { revealAll = false } = {}) {
  const cell = model.cells[key];
  if (cell.kind === CELL_KINDS.INVALID) {
    // 無効マスを × で示さない問題では、整数づくりのマスは「03」のように並べた数字を表示する
    if (!revealAll && !model.config.showInvalidCells && model.config.showCellValues) return cell.displayValue;
    return null;
  }
  if (cell.isBlankTarget) {
    if (revealAll) return cell.expectedValue === null ? null : String(cell.expectedValue);
    return state.cells[key].inputValue;
  }
  if (revealAll || model.config.showCellValues) {
    return cell.expectedValue === null ? null : String(cell.expectedValue);
  }
  return null;
}

/** 正解の選択状態（正解を見る・解説用） */
export function getCanonicalSelection(model, outcomeKeys) {
  return outcomeKeys.map((k) => model.canonicalCellByOutcome[k]).filter(Boolean);
}
