/**
 * 正誤判定。
 * 見た目や表示順ではなく、作成された構造・経路・選択内容を比較して判定する。
 * 正誤だけでなく、誤りの詳細（errors）と集計（summary）を返す。
 */
import {
  ROOT_ID, traverse, getNodePath, getCompletedOutcomes, getIncompletePaths,
} from '../builders/tree-builder.js';
import { CELL_KINDS, getBlankCellKeys } from '../builders/table-builder.js';
import {
  combinationKey, createItemOrder, generateTreeOutcomes, isAscendingPath, isItemAllowedAtLevel, outcomeKey,
} from '../utils/combinatorics.js';

export const TREE_ERROR_TYPES = Object.freeze([
  'missing-outcome', 'extra-outcome', 'duplicate-outcome', 'duplicate-sibling',
  'incomplete-path', 'blank-node', 'invalid-reuse', 'invalid-position', 'invalid-structure',
  // 順番を区別しない樹形図
  'duplicate-combination', // 同じ組み合わせを別の順番で2回以上作った（AB と BA）
  'order-violation', // 指定された整理方法（項目の並び順どおり）に従っていない（ascending の問題で BA と作った）
]);

/**
 * 経路を比較するときのキーを作る関数。
 * - 順番を区別する問題、または ascending（並び順どおりに整理）の問題：経路そのもの
 * - any-orientation（どの順番で作ってもよい）の問題：項目の並び順に並べ替えたキー（AB と BA は同じ）
 */
export function getOutcomeKeyFn(question) {
  const cfg = question.treeConfig;
  if (!cfg || cfg.orderMatters !== false || (cfg.combinationRule ?? 'ascending') !== 'any-orientation') return outcomeKey;
  const itemOrder = createItemOrder(cfg);
  return (path) => combinationKey(path, itemOrder);
}

export const TABLE_ERROR_TYPES = Object.freeze([
  'blank-cell', 'wrong-value', 'missing-cell', 'extra-cell', 'invalid-cell', 'duplicate-cell', 'outside-area',
]);

/** 問題の正解経路（データに記載があればそれを、なければ設定から生成） */
export function getCorrectTreeOutcomes(question) {
  return question.correctOutcomes ?? generateTreeOutcomes(question.treeConfig);
}

/**
 * 樹形図の構造と経路を判定する。
 */
export function validateTree(treeState, question) {
  const cfg = question.treeConfig;
  const depth = cfg.depth;
  const errors = [];
  const nodes = treeState.nodes;

  // 構造・空欄・位置・再使用・兄弟の重複をノード単位で確認する
  for (const id of traverse(treeState)) {
    const node = nodes[id];
    if (id !== ROOT_ID) {
      const parent = nodes[node.parentId];
      const path = getNodePath(treeState, id);
      const levelIndex = node.depth - 1;
      if (!parent || node.depth !== parent.depth + 1 || node.depth > depth) {
        errors.push({ type: 'invalid-structure', nodeId: id, path });
        continue;
      }
      if (node.itemId === null) {
        errors.push({ type: 'blank-node', nodeId: id, path });
      } else {
        if (!(cfg.choicesByLevel[levelIndex] ?? []).includes(node.itemId)) {
          errors.push({ type: 'invalid-structure', nodeId: id, path });
        }
        const ancestors = path.slice(0, -1);
        if (!cfg.allowReuse && ancestors.includes(node.itemId)) {
          errors.push({ type: 'invalid-reuse', nodeId: id, path });
        }
        if (!isItemAllowedAtLevel(cfg, levelIndex, node.itemId)) {
          errors.push({ type: 'invalid-position', nodeId: id, path });
        }
      }
    }
    // 同じ親の下に同一内容のノード
    const groups = new Map();
    for (const cid of node.children) {
      const itemId = nodes[cid].itemId;
      if (itemId === null) continue;
      if (!groups.has(itemId)) groups.set(itemId, []);
      groups.get(itemId).push(cid);
    }
    for (const [itemId, ids] of groups) {
      if (ids.length > 1) {
        errors.push({
          type: 'duplicate-sibling',
          parentId: id,
          nodeIds: ids,
          path: [...getNodePath(treeState, id), itemId],
        });
      }
    }
  }

  // 最終階層に到達していない枝
  for (const { nodeId, path } of getIncompletePaths(treeState)) {
    errors.push({ type: 'incomplete-path', nodeId, path });
  }

  // 完成した経路を出現回数で比較する（Setだけでは重複が消えるため Map を使う）
  // 順番を区別しない any-orientation の問題では、経路を正規化したキーで数える（AB と BA は同じ組み合わせ）
  const keyOf = getOutcomeKeyFn(question);
  const unordered = cfg.orderMatters === false;
  const ascendingRule = unordered && (cfg.combinationRule ?? 'ascending') === 'ascending';
  const itemOrder = unordered ? createItemOrder(cfg) : null;
  const correctOutcomes = getCorrectTreeOutcomes(question);
  const correctKeys = new Set(correctOutcomes.map(keyOf));
  const correctCombinationKeys = unordered ? new Set(correctOutcomes.map((o) => combinationKey(o, itemOrder))) : null;
  const completed = getCompletedOutcomes(treeState);
  const frequency = new Map();
  const pathsByKey = new Map();
  const nodeIdsByKey = new Map();
  for (const { nodeId, path } of completed) {
    const key = keyOf(path);
    frequency.set(key, (frequency.get(key) ?? 0) + 1);
    if (!pathsByKey.has(key)) pathsByKey.set(key, []);
    pathsByKey.get(key).push(path);
    if (!nodeIdsByKey.has(key)) nodeIdsByKey.set(key, []);
    nodeIdsByKey.get(key).push(nodeId);
  }

  const wrongOutcomeKeys = [];
  for (const [key, count] of frequency) {
    const paths = pathsByKey.get(key);
    const path = paths[0];
    const nodeIds = nodeIdsByKey.get(key);
    if (correctKeys.has(key)) {
      if (count > 1) {
        // 同じ経路を2回なら duplicate-outcome、AB と BA のように順番違いなら duplicate-combination
        const sameOrder = paths.every((p) => outcomeKey(p) === outcomeKey(path));
        errors.push({ type: sameOrder ? 'duplicate-outcome' : 'duplicate-combination', path, paths, count, nodeIds });
      }
    } else {
      wrongOutcomeKeys.push(key);
      // 再使用・位置違反として既に報告済みの経路は extra-outcome として二重に数えない
      const explained = (!cfg.allowReuse && new Set(path).size !== path.length)
        || path.some((itemId, level) => !isItemAllowedAtLevel(cfg, level, itemId));
      if (explained) continue;
      if (ascendingRule && correctCombinationKeys.has(combinationKey(path, itemOrder)) && !isAscendingPath(path, itemOrder)) {
        // 組み合わせとしては正しいが、指定された順番（A・B・C…の順）で整理されていない
        errors.push({ type: 'order-violation', path, count, nodeIds });
      } else {
        errors.push({ type: 'extra-outcome', path, count, nodeIds });
      }
    }
  }
  for (const outcome of correctOutcomes) {
    if (!frequency.has(keyOf(outcome))) {
      errors.push({ type: 'missing-outcome', path: outcome });
    }
  }

  const count = (type) => errors.filter((e) => e.type === type).length;
  const summary = {
    missingCount: count('missing-outcome'),
    // 余分な結果：正解にない完成経路の種類数（再使用・位置違反を含む）
    extraCount: wrongOutcomeKeys.length,
    duplicateCount: errors
      .filter((e) => e.type === 'duplicate-outcome' || e.type === 'duplicate-combination')
      .reduce((sum, e) => sum + e.count - 1, 0),
    duplicateCombinationCount: count('duplicate-combination'),
    orderViolationCount: count('order-violation'),
    duplicateSiblingCount: count('duplicate-sibling'),
    incompleteCount: count('incomplete-path'),
    blankCount: count('blank-node'),
    reuseCount: count('invalid-reuse'),
    positionCount: count('invalid-position'),
    structureCount: count('invalid-structure'),
    completedCount: completed.length,
  };

  return { isCorrect: errors.length === 0, errors, summary };
}

/**
 * 条件に合う結果の選択を判定する（選択順は無関係）。
 */
export function validateTreeSelection(treeState, targetOutcomes, keyOf = outcomeKey) {
  const targetKeys = new Set(targetOutcomes.map(keyOf));
  const selectedKeys = new Map();
  for (const leafId of treeState.selectedOutcomeNodeIds) {
    if (!treeState.nodes[leafId]) continue;
    selectedKeys.set(keyOf(getNodePath(treeState, leafId)), leafId);
  }
  const errors = [];
  for (const [key, nodeId] of selectedKeys) {
    if (!targetKeys.has(key)) errors.push({ type: 'extra-outcome', path: JSON.parse(key), nodeId });
  }
  const leafByKey = new Map(getCompletedOutcomes(treeState).map((o) => [keyOf(o.path), o.nodeId]));
  for (const key of targetKeys) {
    if (!selectedKeys.has(key)) {
      errors.push({ type: 'missing-outcome', path: JSON.parse(key), nodeId: leafByKey.get(key) ?? null });
    }
  }
  return {
    isCorrect: errors.length === 0,
    errors,
    summary: {
      missingCount: errors.filter((e) => e.type === 'missing-outcome').length,
      extraCount: errors.filter((e) => e.type === 'extra-outcome').length,
      selectedCount: selectedKeys.size,
    },
  };
}

/**
 * 表の空欄に入力された値を判定する。
 */
export function validateTableValues(model, tableState) {
  const errors = [];
  for (const key of getBlankCellKeys(model)) {
    const input = tableState.cells[key].inputValue;
    const expected = model.cells[key].expectedValue;
    if (input === null || input === '') {
      errors.push({ type: 'blank-cell', cellKey: key });
    } else if (String(input) !== String(expected)) {
      errors.push({ type: 'wrong-value', cellKey: key, input, expected });
    }
  }
  return {
    isCorrect: errors.length === 0,
    errors,
    summary: {
      blankCount: errors.filter((e) => e.type === 'blank-cell').length,
      wrongCount: errors.filter((e) => e.type === 'wrong-value').length,
    },
  };
}

/**
 * 選択されたマスが「存在する場合」を正しく表しているかを判定する。
 * - 無効マスを選んでいないか
 * - 指定された整理方法（右上のみ等）以外のマスを選んでいないか
 * - 順番を区別しない場合に、同じ組み合わせを2回選んでいないか
 */
export function validateTableValidity(model, tableState) {
  const errors = [];
  const byOutcome = new Map();
  for (const key of model.cellOrder) {
    if (!tableState.cells[key].isSelected) continue;
    const cell = model.cells[key];
    if (cell.kind === CELL_KINDS.INVALID) {
      errors.push({ type: 'invalid-cell', cellKey: key });
    } else if (cell.kind === CELL_KINDS.DUPLICATE) {
      errors.push({ type: 'outside-area', cellKey: key });
    } else {
      if (!byOutcome.has(cell.outcomeKey)) byOutcome.set(cell.outcomeKey, []);
      byOutcome.get(cell.outcomeKey).push(key);
    }
  }
  for (const [outcome, cellKeys] of byOutcome) {
    if (cellKeys.length > 1) errors.push({ type: 'duplicate-cell', outcomeKey: outcome, cellKeys });
  }
  return { isCorrect: errors.length === 0, errors, selectedByOutcome: byOutcome };
}

/**
 * 条件に合うマス（または有効なマス）の選択を判定する。
 * targetOutcomeKeys: 選ぶべき場合のキー
 */
export function validateTableSelection(model, tableState, targetOutcomeKeys) {
  const validity = validateTableValidity(model, tableState);
  const errors = [...validity.errors];
  const targets = new Set(targetOutcomeKeys);
  for (const [key, cellKeys] of validity.selectedByOutcome) {
    if (!targets.has(key)) {
      for (const cellKey of cellKeys) errors.push({ type: 'extra-cell', cellKey, outcomeKey: key });
    }
  }
  for (const key of targets) {
    if (!validity.selectedByOutcome.has(key)) {
      errors.push({ type: 'missing-cell', outcomeKey: key, cellKey: model.canonicalCellByOutcome[key] ?? null });
    }
  }
  const count = (type) => errors.filter((e) => e.type === type).length;
  return {
    isCorrect: errors.length === 0,
    errors,
    summary: {
      missingCount: count('missing-cell'),
      extraCount: count('extra-cell'),
      invalidCount: count('invalid-cell'),
      duplicateCount: count('duplicate-cell'),
      outsideCount: count('outside-area'),
    },
  };
}

/** 場合の数の入力を判定する */
export function validateCount(input, expected) {
  if (input === '' || input === null || input === undefined) {
    return { isCorrect: false, errors: [{ type: 'blank-count' }], summary: {} };
  }
  const value = Number(input);
  const isCorrect = value === expected;
  return {
    isCorrect,
    errors: isCorrect ? [] : [{ type: 'wrong-count', input: value, direction: value < expected ? 'more' : 'less' }],
    summary: { input: value },
  };
}
