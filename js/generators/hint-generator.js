/**
 * ヒントの共通部品。
 * ヒント3で強調する経路・マスは、必ず正解に実際に存在するものから選ぶ。
 */

/** 最初の項目から始まる正解の経路（最大 max 本） */
export function firstBranchPaths(outcomes, max = 3) {
  if (!outcomes.length) return [];
  const first = outcomes[0][0];
  return outcomes.filter((o) => o[0] === first).slice(0, max);
}

/** 指定した先頭項目から始まる正解の経路（最大 max 本） */
export function branchPaths(outcomes, firstItemId, max = 3) {
  return outcomes.filter((o) => o[0] === firstItemId).slice(0, max);
}

/** 経路を表示用の文字列にする（例：A→B） */
export function pathText(path, labelOf, joiner = '') {
  return path.map(labelOf).join(joiner);
}

/** 表のヒント：指定した行の値から、数える側のマス（最大 max 個）の参照 [行の値, 列の値] */
export function rowCellRefs(model, rowValue, max = 4) {
  return model.cellOrder
    .map((k) => model.cells[k])
    .filter((c) => c.rowValue === rowValue && c.kind === 'valid')
    .slice(0, max)
    .map((c) => [c.rowValue, c.columnValue]);
}

/** 表のヒント：条件に合うマス（最大 max 個） */
export function targetCellRefs(model, max = 2) {
  const keys = new Set(model.targetOutcomeKeys);
  return model.cellOrder
    .map((k) => model.cells[k])
    .filter((c) => c.kind === 'valid' && keys.has(c.outcomeKey) && model.canonicalCellByOutcome[c.outcomeKey] === c.key)
    .slice(0, max)
    .map((c) => [c.rowValue, c.columnValue]);
}
