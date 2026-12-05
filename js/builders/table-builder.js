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
import { jankenResult } from '../utils/conditions.js';

const JANKEN_LABELS = { win: '勝ち', lose: '負け', draw: 'あいこ' };

export const CELL_KINDS = Object.freeze({
  VALID: 'valid',
  INVALID: 'invalid',
  DUPLICATE: 'duplicate',
});

export const CELL_OPERATIONS = Object.freeze({
  // r.num / c.num：行・列の数値（項目を使う表では項目の value。同じ数字の区画などは内部IDで区別し、計算には数値を使う）
  sum: { symbol: '＋', compute: (r, c) => r.num + c.num },
  difference: { symbol: '－', compute: (r, c) => Math.abs(r.num - c.num) },
  product: { symbol: '×', compute: (r, c) => r.num * c.num },
  max: { symbol: null, compute: (r, c) => Math.max(r.num, c.num) },
  min: { symbol: null, compute: (r, c) => Math.min(r.num, c.num) },
  pair: { symbol: null, compute: (r, c, cfg) => `${r.label}${cfg.pairJoiner ?? ''}${c.label}` },
  tuple: { symbol: null, compute: (r, c) => `${r.label},${c.label}` },
  // 数字を順に並べて整数を作る（行＝十の位、列＝一の位）。行が2・列が3 → 23
  number: { symbol: null, compute: (r, c) => Number(`${r.num}${c.num}`) },
  // じゃんけん（行の人から見た結果）。手は項目のグループ（rock / scissors / paper）
  janken: { symbol: null, compute: (r, c) => JANKEN_LABELS[jankenResult([r.group, c.group], 0)] },
  none: { symbol: null, compute: () => null },
});

export function cellKey(rowId, columnId) {
  return `${rowId}:${columnId}`;
}

/**
 * 行・列の見出し。value は場合を区別するための値（項目を使う表では項目ID）。
 * 項目（question.items）を使う表では、表示ラベル・計算に使う数値（num）・グループを項目から取る。
 */
function normalizeAxis(entries, prefix, itemsById = {}) {
  return entries.map((entry, index) => {
    const isObject = entry !== null && typeof entry === 'object';
    const value = isObject ? (entry.value ?? entry.id) : entry;
    const item = itemsById[value];
    const label = (isObject ? entry.label : null) ?? item?.label ?? String(value);
    const num = item && item.value !== undefined ? item.value : value;
    return {
      id: `${prefix}${index + 1}`, label, value, num, group: item?.group ?? value, index,
    };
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
  const itemsById = Object.fromEntries((question.items ?? []).map((i) => [i.id, i]));
  const rows = normalizeAxis(cfg.rows, 'r', itemsById);
  const columns = normalizeAxis(cfg.columns, 'c', itemsById);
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
  const context = { itemsById };
  const targetOutcomes = question.condition
    ? filterOutcomesWithKeys(validOutcomes, question.condition, context)
    : validOutcomes;
  // 反対の場合（余事象の問題）
  const complementOutcomes = question.complementCondition
    ? filterOutcomesWithKeys(validOutcomes, question.complementCondition, context)
    : [];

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
    complementOutcomeKeys: complementOutcomes.map((o) => o.key),
    canonicalCellByOutcome,
    itemsById,
  };
}

function filterOutcomesWithKeys(list, condition, context) {
  const matched = new Set(filterOutcomes(list.map((o) => o.outcome), condition, context).map((o) => JSON.stringify(o)));
  return list.filter((o) => matched.has(JSON.stringify(o.outcome)));
}

export function createTableState(model) {
  const cells = {};
  for (const key of model.cellOrder) {
    cells[key] = { inputValue: null, isSelected: false };
  }
  // diagonalCrossed：生徒が「対角線に×」で、対角線のマス（左上から右下）に×を付けたか
  // lowerCrossed：さらに「下半分に×」で、対角線より左下のマスにも×を付けたか（Ver. 0.7.7）
  return { cells, diagonalCrossed: false, lowerCrossed: false };
}

/** 対角線（左上から右下）のマス。行と列が同じ並びの正方形の表だけ */
export function getDiagonalCellKeys(model) {
  const { rows, columns } = model;
  if (rows.length !== columns.length) return [];
  if (rows.some((r, i) => r.value !== columns[i].value)) return [];
  return rows.map((r, i) => cellKey(r.id, columns[i].id));
}

/**
 * 「対角線に×」ボタンを出せるか。行と列が同じ並びの表で、対角線のマスが「同じものどうし」で
 * 場合として存在しない表（人・カード・数字など）だけ。
 * - サイコロ・コインのように対角線のマス（1と1、表と表）も正しい場合になる表では出さない
 * - 対角線のマスに最初から×が付いている問題（無効マスを×で表示する問題）では出さない
 */
export function canCrossDiagonal(model) {
  const keys = getDiagonalCellKeys(model);
  if (keys.length === 0) return false;
  if (model.config.showInvalidCells) return false;
  return keys.every((k) => model.cells[k].kind === CELL_KINDS.INVALID);
}

/**
 * 「対角線に×」ボタンの段階（Ver. 0.7.7）
 *   none（×なし。ボタンは「対角線に×」）→ diagonal（対角線に×。ボタンは「下半分に×」）
 *   → lower（対角線とその左下のマスに×。ボタンは「×を消す」）→ none
 */
export const CROSS_STAGES = Object.freeze(['none', 'diagonal', 'lower']);
export const CROSS_BUTTON_LABELS = Object.freeze({ none: '対角線に×', diagonal: '下半分に×', lower: '×を消す' });

export function getCrossStage(state) {
  if (!state?.diagonalCrossed) return 'none';
  return state.lowerCrossed ? 'lower' : 'diagonal';
}

/** ボタンを押したときの次の段階 */
export function nextCrossStage(stage) {
  return CROSS_STAGES[(CROSS_STAGES.indexOf(stage) + 1) % CROSS_STAGES.length];
}

/** 対角線より左下（行の番号 ＞ 列の番号）のマス。対角線のある表だけ */
export function getLowerCellKeys(model) {
  if (getDiagonalCellKeys(model).length === 0) return [];
  const keys = [];
  model.rows.forEach((r, ri) => model.columns.forEach((c, ci) => { if (ri > ci) keys.push(cellKey(r.id, c.id)); }));
  return keys;
}

/** 生徒が付けた×のマスか（空欄補充の対象のマスには×を付けない） */
export function isCellCrossed(model, state, key) {
  const stage = getCrossStage(state);
  if (stage === 'none') return false;
  const cell = model.cells[key];
  if (!cell || cell.isBlankTarget) return false;
  if (getDiagonalCellKeys(model).includes(key)) return true;
  return stage === 'lower' && getLowerCellKeys(model).includes(key);
}

/** ×の段階を変える。×を付けたマスで選択中のものは選択を解除する */
export function setCrossStage(model, state, stage) {
  if (!canCrossDiagonal(model) || !CROSS_STAGES.includes(stage) || getCrossStage(state) === stage) return false;
  state.diagonalCrossed = stage !== 'none';
  state.lowerCrossed = stage === 'lower';
  for (const key of model.cellOrder) {
    if (state.cells[key].isSelected && isCellCrossed(model, state, key)) state.cells[key].isSelected = false;
  }
  return true;
}

/** 対角線の×を付ける・消す（付けるときは「対角線に×」の段階、消すときはすべての×を消す） */
export function setDiagonalCross(model, state, on) {
  return setCrossStage(model, state, on ? 'diagonal' : 'none');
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
  if (!isCellSelectable(model, key) || isCellCrossed(model, state, key)) return false;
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
