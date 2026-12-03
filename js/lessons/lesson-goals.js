/**
 * レッスンの操作体験：操作の目標（goal）の判定、操作の受け付け（誤操作の案内）、操作ガイドの対象。
 * DOM には依存しない（ユニットテストで確かめられるように、解答状態だけから判定する）。
 *
 * 目標の種類（goal.type）
 *   tree-complete     … 樹形図の空欄（？）がなくなった
 *   tree-paths        … 指定した経路（'all' は正解のすべての経路）がすべてある
 *   tree-exact        … 完成した経路が指定した経路とちょうど同じ（余分な枝・足りない枝がない）
 *   outcomes-selected … 選んだ結果が指定した経路とちょうど同じ
 *   cells-selected    … 指定したマス（[行の値, 列の値]）がすべて選ばれている
 *   one-of            … 2つのマス（ABとBAなど）のどちらか一方だけが選ばれている
 *   diagonal          … 「対角線に×」を付けた
 *   probability       … 確率の入力が指定した分数（または整数）になっている。from があるときは、from の分数を入れて
 *                       「約分する」で value にした（例：6/36 → 1/6）
 *   mode              … 確率の入力のしかた（分数・整数）
 *   reduced           … 「約分する」を押して約分した
 *   pad-closed        … 入力パネルを「決定」で閉じた
 *   soft-check        … 答え合わせで「約分が足りない」と判定された
 *   step-resolved     … 答え合わせで正解した（このページの最後のステップまで）
 *
 * 操作ガイドの対象は、画面の座標ではなく論理的な対象（ノードID・マスのキー・ボタンの名前）で返す。
 * 画面上の位置は lesson-guide.js が、描画のたびにその対象の要素から求める。
 */
import { STEP_STATUS, STEP_TYPES } from '../config.js';
import {
  ROOT_ID, getBlankNodeIds, getCompletedOutcomes, getIncompletePaths, getNodePath, traverse,
} from '../builders/tree-builder.js';
import { CELL_KINDS, findCellKeyByValues, getCellDisplay } from '../builders/table-builder.js';
import { reduceFraction } from '../utils/fraction.js';

export const GOAL_TYPES = Object.freeze([
  'tree-complete', 'tree-paths', 'tree-exact', 'outcomes-selected', 'cells-selected', 'one-of',
  'diagonal', 'probability', 'mode', 'reduced', 'pad-closed', 'soft-check', 'step-resolved',
]);

/** 「答え合わせ」で達成する目標（このときは画面下に「答え合わせ」ボタンを出す） */
export const CHECK_GOALS = Object.freeze(['step-resolved', 'soft-check']);

const key = (x) => JSON.stringify(x);

/** 文章の差し込み（{label} など） */
export function fillTemplate(text, vars = {}) {
  return String(text ?? '').replace(/\{(\w+)\}/g, (m, name) => (vars[name] ?? m));
}

/** 目標の経路（'all' は問題の正解の経路すべて） */
export function goalPaths(paths, question) {
  if (paths === 'all') return question.correctOutcomes ?? [];
  return paths ?? [];
}

/** 経路（項目IDの並び）にあたるノード（同じ項目が複数あるときは最初のもの）。[] はスタート */
export function findNodeByPath(tree, path) {
  let current = ROOT_ID;
  for (const itemId of path) {
    const next = tree.nodes[current]?.children.find((cid) => tree.nodes[cid].itemId === itemId);
    if (!next) return null;
    current = next;
  }
  return current;
}

/** 経路にあたるノードをすべて（同じ枝が2本あるときは両方）返す */
export function findAllNodesByPath(tree, path) {
  let level = [ROOT_ID];
  for (const itemId of path) {
    level = level.flatMap((id) => tree.nodes[id].children.filter((cid) => tree.nodes[cid].itemId === itemId));
    if (level.length === 0) return [];
  }
  return level;
}

/** 同じ親の下に同じ項目のノードがもう1つある（重複している）ノード */
export function duplicateNodeIds(tree) {
  const result = [];
  for (const id of traverse(tree)) {
    const seen = new Set();
    for (const cid of tree.nodes[id].children) {
      const itemId = tree.nodes[cid].itemId;
      if (itemId !== null && seen.has(itemId)) result.push(cid);
      seen.add(itemId);
    }
  }
  return result;
}

function sameMultiset(a, b) {
  if (a.length !== b.length) return false;
  const count = new Map();
  for (const x of a) count.set(key(x), (count.get(key(x)) ?? 0) + 1);
  for (const x of b) {
    const k = key(x);
    if (!count.get(k)) return false;
    count.set(k, count.get(k) - 1);
  }
  return true;
}

function selectedLeafPaths(tree) {
  return tree.selectedOutcomeNodeIds.filter((id) => tree.nodes[id]).map((id) => getNodePath(tree, id));
}

function cellKeyOf(run, ref) {
  return findCellKeyByValues(run.model, ref[0], ref[1]);
}

function isCellSelected(run, ref) {
  const k = cellKeyOf(run, ref);
  return Boolean(k && run.answer.table.cells[k].isSelected);
}

function inputEquals(input, value) {
  if (value.integer !== undefined) return input.mode === 'integer' && input.integer === String(value.integer);
  return input.mode === 'fraction' && input.numerator === String(value.numerator) && input.denominator === String(value.denominator);
}

/** 確率のステップで、約分した値になっているか */
function isReducedInput(input) {
  if (input.mode !== 'fraction' || input.numerator === '' || input.denominator === '') return false;
  const n = Number(input.numerator);
  const d = Number(input.denominator);
  if (!(d > 0)) return false;
  const r = reduceFraction(n, d);
  return r.numerator === n && r.denominator === d;
}

/**
 * 目標を達成しているか。
 * @param {object} goal
 * @param {object} ctx { run, question, ui: { countPadOpen }, flags: { reduced, softChecked }, endStep }
 */
export function evaluateGoal(goal, ctx) {
  const { run, question } = ctx;
  const tree = run.answer.tree;
  switch (goal.type) {
    case 'tree-complete':
      return getBlankNodeIds(tree).length === 0;
    case 'tree-paths':
      return goalPaths(goal.paths, question).every((p) => findNodeByPath(tree, p) !== null);
    case 'tree-exact':
      return getBlankNodeIds(tree).length === 0 && getIncompletePaths(tree).length === 0
        && sameMultiset(getCompletedOutcomes(tree).map((o) => o.path), goalPaths(goal.paths, question));
    case 'outcomes-selected':
      return sameMultiset(selectedLeafPaths(tree), goal.paths);
    case 'cells-selected':
      return goal.cells.every((ref) => isCellSelected(run, ref));
    case 'one-of':
      return goal.cells.filter((ref) => isCellSelected(run, ref)).length === 1;
    case 'diagonal':
      return Boolean(run.answer.table?.diagonalCrossed);
    case 'probability':
      if (goal.from) {
        // from の分数を入れてから「約分する」で value にしたか
        const f = ctx.flags?.reducedFrom;
        return inputEquals(run.answer.probability, goal.value) && Boolean(f)
          && String(f.numerator) === String(goal.from.numerator) && String(f.denominator) === String(goal.from.denominator);
      }
      return inputEquals(run.answer.probability, goal.value);
    case 'mode':
      return run.answer.probability.mode === goal.mode;
    case 'reduced':
      return Boolean(ctx.flags?.reduced) && isReducedInput(run.answer.probability);
    case 'pad-closed':
      return !ctx.ui?.countPadOpen;
    case 'soft-check':
      return Boolean(ctx.flags?.softChecked);
    case 'step-resolved': {
      const end = ctx.endStep ?? run.steps.length - 1;
      if (run.isComplete) return true;
      return run.stepIndex >= end && [STEP_STATUS.CORRECT, STEP_STATUS.REVEALED].includes(run.step.status);
    }
    default:
      return false;
  }
}

/** まだ達成していない最初の目標の番号（すべて達成していれば -1） */
export function currentGoalIndex(goals, ctx) {
  return goals.findIndex((g) => !evaluateGoal(g, ctx));
}

/** すべての目標を達成したか */
export function allGoalsMet(goals, ctx) {
  return currentGoalIndex(goals, ctx) === -1;
}

/** 入力パネル（テンキー・分数）を開いているときの「決定」ボタン */
const PANEL_CLOSE = { kind: 'panel-action', id: 'close' };

/**
 * 操作ガイドの対象（論理的な対象）。
 * @returns {Array<object>} { kind: 'tree-plus'|'tree-node'|'tree-result'|'choice'|'panel-action'|'cell'|'row'|'col'|'action'|'fraction-field'|'fraction-mode', ... }
 */
export function goalTargets(goal, ctx) {
  const { run, question, ui = {} } = ctx;
  const tree = run.answer.tree;
  const padOpen = Boolean(ui.countPadOpen);
  const isPadStep = [STEP_TYPES.COUNT_OUTCOMES, STEP_TYPES.CALCULATE_PROBABILITY, STEP_TYPES.CALCULATE_COMPLEMENT].includes(run.step.type);
  switch (goal.type) {
    case 'tree-complete': {
      const blank = getBlankNodeIds(tree)[0];
      return blank ? [{ kind: 'tree-node', nodeId: blank }] : [];
    }
    case 'tree-paths': {
      for (const path of goalPaths(goal.paths, question)) {
        let k = 0;
        while (k < path.length && findNodeByPath(tree, path.slice(0, k + 1))) k += 1;
        if (k === path.length) continue;
        const parentId = findNodeByPath(tree, path.slice(0, k));
        if (ui.activeParentId === parentId) return [{ kind: 'choice', itemId: path[k] }];
        return [{ kind: 'tree-plus', nodeId: parentId }];
      }
      return [];
    }
    case 'tree-exact': {
      const dup = duplicateNodeIds(tree)[0];
      if (dup) {
        if (ui.activeNodeId === dup) return [{ kind: 'panel-action', id: 'delete' }];
        return [{ kind: 'tree-node', nodeId: dup }];
      }
      return goalTargets({ ...goal, type: 'tree-paths' }, ctx);
    }
    case 'outcomes-selected': {
      const selected = new Set(selectedLeafPaths(tree).map(key));
      const missing = goal.paths.find((p) => !selected.has(key(p)));
      if (missing) {
        const id = findNodeByPath(tree, missing);
        return id ? [{ kind: 'tree-result', nodeId: id }] : [];
      }
      const wanted = new Set(goal.paths.map(key));
      return tree.selectedOutcomeNodeIds.filter((id) => !wanted.has(key(getNodePath(tree, id)))).map((id) => ({ kind: 'tree-result', nodeId: id }));
    }
    case 'cells-selected': {
      const targets = (goal.ref ?? []).map((ref) => ({ kind: 'cell', key: cellKeyOf(run, ref), style: 'ref' }));
      const next = goal.cells.find((ref) => !isCellSelected(run, ref));
      if (!next) return targets;
      const k = cellKeyOf(run, next);
      const cell = run.model.cells[k];
      const assist = goal.assist ?? 'cell';
      if (assist === 'cell' || assist === 'lines') targets.push({ kind: 'row', rowId: cell.rowId }, { kind: 'col', colId: cell.columnId });
      if (assist === 'cell') targets.push({ kind: 'cell', key: k, style: 'ring' });
      return targets;
    }
    case 'one-of':
      return goal.cells.map((ref) => ({ kind: 'cell', key: cellKeyOf(run, ref), style: 'ring' }));
    case 'diagonal':
      return [{ kind: 'action', action: 'diagonal-cross' }];
    case 'probability': {
      if (!padOpen) return [{ kind: 'action', action: 'probability-open' }];
      const input = run.answer.probability;
      if (goal.value.integer !== undefined) {
        return input.mode === 'integer' ? [] : [{ kind: 'fraction-mode', mode: 'integer' }];
      }
      // from があるとき：まず from の分数を入れ、入れたら「約分する」
      const target = goal.from ?? goal.value;
      if (input.mode !== 'fraction') return [{ kind: 'fraction-mode', mode: 'fraction' }];
      if (goal.from && inputEquals(input, goal.from)) return [{ kind: 'action', action: 'fraction-reduce' }];
      if (input.numerator !== String(target.numerator)) return [{ kind: 'fraction-field', field: 'numerator' }];
      return [{ kind: 'fraction-field', field: 'denominator' }];
    }
    case 'mode':
      return padOpen ? [{ kind: 'fraction-mode', mode: goal.mode }] : [{ kind: 'action', action: 'probability-open' }];
    case 'reduced':
      return padOpen ? [{ kind: 'action', action: 'fraction-reduce' }] : [{ kind: 'action', action: 'probability-open' }];
    case 'pad-closed':
      return [PANEL_CLOSE];
    case 'soft-check':
    case 'step-resolved': {
      if (run.isEditable && isPadStep && padOpen) return [PANEL_CLOSE];
      if (run.isEditable) return [{ kind: 'action', action: 'check' }];
      if (!run.isComplete && run.isStepResolved) return [{ kind: 'action', action: 'next-step' }];
      return [];
    }
    default:
      return [];
  }
}

/** マスの表示（組み合わせの文字・整数など） */
function cellText(run, cellKey) {
  const model = run.model;
  const cell = model.cells[cellKey];
  if (cell.displayValue) return cell.displayValue;
  const shown = getCellDisplay(model, run.answer.table, cellKey, { revealAll: true });
  if (shown !== null && shown !== undefined) return String(shown);
  const row = model.rows.find((r) => r.id === cell.rowId);
  const col = model.columns.find((c) => c.id === cell.columnId);
  return `${row.label}${col.label}`;
}

function axisLabel(run, axis, value) {
  const list = axis === 'row' ? run.model.rows : run.model.columns;
  return list.find((x) => x.value === value)?.label ?? String(value);
}

function outcomeLabel(run, question, path) {
  const joiner = question.treeConfig?.resultJoiner ?? '';
  return path.map((id) => run.labelOf(id) ?? String(id)).join(joiner);
}

const NG = (message) => ({ ok: false, message });

/**
 * 操作を受け付けるか（レッスンで、いま必要な操作を中心に体験させる）。受け付けないときは具体的な案内を返す。
 * @param {object} event { type: 'plus'|'add'|'fill'|'delete'|'change'|'outcome'|'cell'|'diagonal'|'mode'|'reduce', ... }
 * @param {object} task ページの task（goals・rules）
 * @param {object} ctx evaluateGoal と同じ
 * @returns {null | { ok: false, message }}
 */
export function checkAction(event, task, ctx) {
  const rules = task.rules ?? {};
  const { run, question } = ctx;
  const goals = task.goals ?? [];
  const goal = goals[currentGoalIndex(goals, ctx)] ?? null;
  const tree = run.answer.tree;

  // 答え合わせは、いまの目標が答え合わせで達成するものになってから（Enter キーでの答え合わせも含む）
  if (event.type === 'check' && goal && !CHECK_GOALS.includes(goal.type)) {
    return NG('先に、上の指示どおりに操作してみよう。');
  }
  if (event.type === 'plus' || event.type === 'add') {
    if (rules.blockAdd) return NG(rules.blockAdd);
    const parentPath = event.type === 'plus' ? event.path : event.parentPath;
    if (rules.allowParents && !rules.allowParents.some((p) => key(p) === key(parentPath))) {
      return NG(rules.parentMessage ?? 'まずは、指示された場所の「＋」を押してみよう。');
    }
  }
  if (event.type === 'add' || event.type === 'fill') {
    const label = run.labelOf(event.itemId) ?? String(event.itemId);
    if (rules.noReuse && event.parentPath.includes(event.itemId)) {
      return NG(fillTemplate(rules.reuseMessage ?? '同じものを2回使うことはできないよ。', { label }));
    }
    if (event.type === 'add' && rules.noDuplicateSibling) {
      const parentId = findNodeByPath(tree, event.parentPath);
      if (parentId && tree.nodes[parentId].children.some((cid) => tree.nodes[cid].itemId === event.itemId)) {
        return NG(fillTemplate(rules.duplicateMessage ?? '{label}の枝はもうあるよ。ほかのものを選ぼう。', { label }));
      }
    }
  }
  if (event.type === 'change' && rules.blockChange) return NG(rules.blockChange);
  if (event.type === 'delete' && rules.deleteDuplicatesOnly && !duplicateNodeIds(tree).some((id) => {
    const node = tree.nodes[id];
    const target = tree.nodes[event.nodeId];
    return node.parentId === target?.parentId && node.itemId === target?.itemId;
  })) {
    return NG(rules.deleteMessage ?? 'その枝は必要な枝だよ。');
  }
  if (event.type === 'outcome' && event.selecting) {
    const label = outcomeLabel(run, question, event.path);
    if (rules.noSelect) return NG(fillTemplate(rules.noSelect, { label }));
    if (rules.onlyGoalOutcomes && goal?.type === 'outcomes-selected' && !goal.paths.some((p) => key(p) === key(event.path))) {
      return NG(fillTemplate(rules.outcomeMessage ?? '今回は、指示された結果を選ぼう。', { label }));
    }
  }
  if (event.type === 'cell' && event.selecting) {
    const model = run.model;
    const cellKey = model.cells[event.key] ? event.key : findCellKeyByValues(model, event.row, event.column);
    const cell = model.cells[cellKey];
    const value = cellText(run, cellKey);
    if (rules.invalidMessages && cell.kind === CELL_KINDS.INVALID && rules.invalidMessages[cell.invalidReason]) {
      return NG(fillTemplate(rules.invalidMessages[cell.invalidReason], { value }));
    }
    if (rules.pairExclusive) {
      const mirror = findCellKeyByValues(model, event.column, event.row);
      if (mirror && mirror !== cellKey && run.answer.table.cells[mirror].isSelected) {
        return NG(fillTemplate(rules.pairMessage ?? '「{a}」と「{b}」は同じ組み合わせだよ。', { a: value, b: cellText(run, mirror) }));
      }
    }
    if (rules.onlyGoalCells && goal?.type === 'cells-selected' && !goal.cells.some((ref) => key(ref) === key([event.row, event.column]))) {
      const next = goal.cells.find((ref) => !isCellSelected(run, ref)) ?? goal.cells[0];
      const ref = goal.ref?.[0];
      const vars = {
        row: axisLabel(run, 'row', event.row),
        col: axisLabel(run, 'col', event.column),
        value,
        goalRow: axisLabel(run, 'row', next[0]),
        goalCol: axisLabel(run, 'col', next[1]),
        refValue: ref ? cellText(run, cellKeyOf(run, ref)) : '',
      };
      if (ref && goal.ref.some((r) => key(r) === key([event.row, event.column])) && rules.refMessage) {
        return NG(fillTemplate(rules.refMessage, vars));
      }
      return NG(fillTemplate(rules.cellMessage ?? '今回は、指示されたマスを選ぼう。', vars));
    }
  }
  return null;
}

/** 操作のあとの声かけ（例：空欄をうめて組み合わせができたとき） */
export function announceAction(event, task, ctx) {
  const { run, question } = ctx;
  if (event.type === 'fill' && task.announceFill) {
    const tree = run.answer.tree;
    const path = event.path;
    if (path.length === tree.maxDepth && path.every((x) => x !== null)) {
      return fillTemplate(task.announceFill, { result: outcomeLabel(run, question, path) });
    }
  }
  return null;
}
