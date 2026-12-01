/**
 * 問題データの検証。
 * 読み込み時に実行し、不正な問題は出題しない。ユニットテストでも使用する。
 */
import {
  MAX_HINT_LEVEL, STEP_TYPES, STEP_TYPES_BY_QUESTION_TYPE, TABLE_LIMITS, TREE_LIMITS,
} from '../config.js';
import { validateCondition } from '../utils/conditions.js';
import {
  filterOutcomes, generateTableOutcomes, generateTreeOutcomes, outcomeKey,
} from '../utils/combinatorics.js';
import { sameMultiset } from '../utils/helpers.js';
import { CELL_OPERATIONS } from '../builders/table-builder.js';

export const TREE_EDIT_MODES = Object.freeze(['fill-blank', 'free']);
/** 順番を区別しない樹形図の整理方法 */
export const COMBINATION_RULES = Object.freeze(['ascending', 'any-orientation']);
export const QUESTION_SOURCES = Object.freeze(['fixed', 'generated']);

/** 条件に含まれる itemAt の index（入れ子の条件も含む） */
function collectItemAtIndexes(condition, out = []) {
  if (!condition) return out;
  if ('logic' in condition) {
    for (const c of condition.conditions ?? []) collectItemAtIndexes(c, out);
  } else if (condition.operation === 'itemAt') {
    out.push(condition.index);
  }
  return out;
}
const SELECT_STEPS = [STEP_TYPES.SELECT_OUTCOMES, STEP_TYPES.SELECT_CELLS];

export function createItemContext(question) {
  return { itemsById: Object.fromEntries((question.items ?? []).map((item) => [item.id, item])) };
}

/** 樹形図問題の「すべての場合」と「条件に合う場合」 */
export function computeTreeOutcomeSets(question) {
  const all = generateTreeOutcomes(question.treeConfig);
  const target = question.condition
    ? filterOutcomes(all, question.condition, createItemContext(question))
    : all;
  return { all, target };
}

/** 表問題の「すべての場合」と「条件に合う場合」 */
export function computeTableOutcomeSets(question) {
  const all = generateTableOutcomes(question.tableConfig);
  const target = question.condition
    ? all.filter((o) => filterOutcomes([o.outcome], question.condition).length === 1)
    : all;
  return { all, target };
}

export function validateQuestion(question) {
  const errors = [];
  const err = (msg) => errors.push(`${question?.id ?? '(idなし)'}: ${msg}`);

  if (!question || typeof question !== 'object') return ['問題データがオブジェクトではありません'];
  if (typeof question.id !== 'string' || !question.id) err('id がありません');
  if (!['tree', 'table'].includes(question.type)) err(`未対応の type "${question.type}"`);
  if (![1, 2, 3].includes(question.difficulty)) err(`difficulty が不正です: ${question.difficulty}`);
  if (typeof question.question !== 'string' || !question.question) err('question（問題文）がありません');
  if (!Number.isInteger(question.totalCount)) err('totalCount がありません');
  if (!Array.isArray(question.steps) || question.steps.length === 0) {
    err('steps がありません');
    return errors;
  }

  const allowedSteps = STEP_TYPES_BY_QUESTION_TYPE[question.type] ?? [];
  question.steps.forEach((step, i) => {
    if (!allowedSteps.includes(step.type)) err(`steps[${i}]: ${question.type} では使用できないステップ "${step.type}"`);
    if (typeof step.instruction !== 'string') err(`steps[${i}]: instruction がありません`);
    if (!Array.isArray(step.hints) || step.hints.length === 0) err(`steps[${i}]: hints がありません`);
    else if (step.hints.length > MAX_HINT_LEVEL) err(`steps[${i}]: ヒントは${MAX_HINT_LEVEL}段階までです`);
    if (step.type === STEP_TYPES.COUNT_OUTCOMES && !['all', 'target'].includes(step.countTarget)) {
      err(`steps[${i}]: countTarget は all / target のいずれかです`);
    }
    if (step.type === STEP_TYPES.COUNT_OUTCOMES && step.countTarget === 'target' && !Number.isInteger(question.targetCount)) {
      err(`steps[${i}]: countTarget が target ですが targetCount がありません`);
    }
    if (SELECT_STEPS.includes(step.type) && !question.condition) {
      err(`steps[${i}]: 条件を選ぶステップには condition が必要です`);
    }
  });
  const last = question.steps[question.steps.length - 1];
  if (last.type !== STEP_TYPES.COUNT_OUTCOMES) err('最後のステップは count-outcomes にしてください');

  if (question.condition) {
    for (const e of validateCondition(question.condition)) err(e);
    const length = question.type === 'tree' ? question.treeConfig?.depth : 2;
    for (const index of collectItemAtIndexes(question.condition)) {
      if (Number.isInteger(index) && index >= (length ?? 0)) err(`condition の itemAt の index ${index} が範囲外です`);
    }
  }
  if (question.source !== undefined && !QUESTION_SOURCES.includes(question.source)) err(`未対応の source "${question.source}"`);
  if (question.grade !== undefined && (!Array.isArray(question.grade) || question.grade.length === 0)) err('grade は学年の配列です');
  if (question.categoryGroup !== undefined && typeof question.categoryGroup !== 'string') err('categoryGroup が不正です');
  if (question.comparisonRole !== undefined && !['ordered', 'unordered'].includes(question.comparisonRole)) {
    err(`未対応の comparisonRole "${question.comparisonRole}"`);
  }
  if (errors.length > 0) return errors;

  try {
    if (question.type === 'tree') validateTreeQuestion(question, err);
    else validateTableQuestion(question, err);
  } catch (e) {
    err(`検証中にエラーが発生しました: ${e.message}`);
  }
  return errors;
}

function validateTreeQuestion(question, err) {
  const cfg = question.treeConfig;
  if (!cfg) {
    err('treeConfig がありません');
    return;
  }
  const itemIds = new Set((question.items ?? []).map((item) => item.id));
  if (itemIds.size !== (question.items ?? []).length) err('items の id が重複しています');
  for (const item of question.items ?? []) {
    if (typeof item.label !== 'string' || !item.label) err(`項目 ${item.id} に label がありません`);
  }
  if (!Number.isInteger(cfg.depth) || cfg.depth < 1 || cfg.depth > TREE_LIMITS.maxDepth) {
    err(`treeConfig.depth が不正です（1〜${TREE_LIMITS.maxDepth}）: ${cfg.depth}`);
    return;
  }
  if (!TREE_EDIT_MODES.includes(cfg.editMode)) err(`未対応の editMode "${cfg.editMode}"`);
  if (cfg.combinationRule !== undefined) {
    if (!COMBINATION_RULES.includes(cfg.combinationRule)) err(`未対応の combinationRule "${cfg.combinationRule}"`);
    if (cfg.orderMatters !== false) err('combinationRule は orderMatters: false の問題でのみ使用できます');
  }
  if (!Array.isArray(cfg.choicesByLevel) || cfg.choicesByLevel.length !== cfg.depth) {
    err('choicesByLevel の階層数が depth と一致しません');
    return;
  }
  if (!Array.isArray(cfg.levelLabels) || cfg.levelLabels.length !== cfg.depth) {
    err('levelLabels の数が depth と一致しません');
  }
  cfg.choicesByLevel.forEach((choices, level) => {
    if (choices.length > TREE_LIMITS.maxChildrenPerNode) err(`choicesByLevel[${level}] が多すぎます`);
    for (const id of choices) if (!itemIds.has(id)) err(`choicesByLevel[${level}] に存在しない項目ID "${id}"`);
  });
  for (const rule of cfg.positionRules ?? []) {
    if (!Number.isInteger(rule.level) || rule.level < 0 || rule.level >= cfg.depth) err('positionRules の level が不正です');
    for (const id of rule.disallowItems ?? []) if (!itemIds.has(id)) err(`positionRules に存在しない項目ID "${id}"`);
  }

  const { all, target } = computeTreeOutcomeSets(question);
  if (all.length !== question.totalCount) err(`totalCount ${question.totalCount} が列挙結果 ${all.length} と一致しません`);
  if (!Array.isArray(question.correctOutcomes)) {
    err('correctOutcomes がありません');
  } else {
    if (!sameMultiset(question.correctOutcomes, all)) err('correctOutcomes が設定から列挙した経路と一致しません');
    for (const o of question.correctOutcomes) {
      if (o.length !== cfg.depth) err(`correctOutcomes の経路の長さが不正です: ${JSON.stringify(o)}`);
    }
  }
  if (question.condition) {
    if (target.length !== question.targetCount) err(`targetCount ${question.targetCount} が条件の判定結果 ${target.length} と一致しません`);
    if (!Array.isArray(question.targetOutcomes) || !sameMultiset(question.targetOutcomes, target)) {
      err('targetOutcomes が条件の判定結果と一致しません');
    }
  }
  const total = TREE_LIMITS.maxTotalNodes;
  const nodeCount = countTreeNodes(all);
  if (nodeCount > total) err(`正解の樹形図のノード数 ${nodeCount} が上限 ${total} を超えます`);

  // 初期樹形図の検証：階層数・項目ID・固定ノードが正解の経路上にあるか
  const correctPrefixes = new Set();
  for (const o of all) for (let i = 1; i <= o.length; i += 1) correctPrefixes.add(outcomeKey(o.slice(0, i)));
  const walk = (specs, prefix, depth) => {
    for (const spec of specs ?? []) {
      if (depth > cfg.depth) {
        err(`initialTree の階層が depth を超えています: ${JSON.stringify(prefix)}`);
        return;
      }
      if (spec.itemId !== null && spec.itemId !== undefined && !itemIds.has(spec.itemId)) {
        err(`initialTree に存在しない項目ID "${spec.itemId}"`);
      }
      const path = [...prefix, spec.itemId ?? null];
      if (spec.fixed && path.every((x) => x !== null) && !correctPrefixes.has(outcomeKey(path))) {
        err(`initialTree の固定ノードが正解の経路にありません: ${JSON.stringify(path)}`);
      }
      if (spec.fixed && spec.itemId == null) err('initialTree の空欄ノードは fixed にできません');
      walk(spec.children, path, depth + 1);
    }
  };
  walk(cfg.initialTree, [], 1);
  if (cfg.editMode === 'fill-blank') {
    const leafCount = countInitialLeaves(cfg.initialTree, 1, cfg.depth);
    if (leafCount !== all.length) err(`空欄補充型の initialTree の経路数 ${leafCount} が正解数 ${all.length} と一致しません`);
  }
  // ヒントで強調する経路は、正しい樹形図に実際にある経路（またはその途中まで）であること
  for (const step of question.steps) {
    for (const hint of step.hints ?? []) {
      for (const path of hint.highlightPaths ?? []) {
        if (!correctPrefixes.has(outcomeKey(path))) err(`highlightPaths に正しい樹形図にない経路 ${JSON.stringify(path)}`);
      }
    }
  }
}

function countTreeNodes(outcomes) {
  const prefixes = new Set();
  for (const o of outcomes) for (let i = 1; i <= o.length; i += 1) prefixes.add(JSON.stringify(o.slice(0, i)));
  return prefixes.size;
}

function countInitialLeaves(specs, depth, maxDepth) {
  let count = 0;
  for (const spec of specs ?? []) {
    if (depth === maxDepth) count += 1;
    else count += countInitialLeaves(spec.children, depth + 1, maxDepth);
  }
  return count;
}

function validateTableQuestion(question, err) {
  const cfg = question.tableConfig;
  if (!cfg) {
    err('tableConfig がありません');
    return;
  }
  if (!Array.isArray(cfg.rows) || cfg.rows.length < 1 || cfg.rows.length > TABLE_LIMITS.maxRows) {
    err(`行数は1〜${TABLE_LIMITS.maxRows}です`);
  }
  if (!Array.isArray(cfg.columns) || cfg.columns.length < 1 || cfg.columns.length > TABLE_LIMITS.maxColumns) {
    err(`列数は1〜${TABLE_LIMITS.maxColumns}です`);
  }
  if (!Object.hasOwn(CELL_OPERATIONS, cfg.cellOperation ?? 'none')) err(`未対応の cellOperation "${cfg.cellOperation}"`);
  if (!['none', 'diagonal'].includes(cfg.invalidCellPolicy ?? 'none')) err(`未対応の invalidCellPolicy "${cfg.invalidCellPolicy}"`);
  if (cfg.invalidCellRules !== undefined && !Array.isArray(cfg.invalidCellRules)) err('invalidCellRules は配列です');
  if (!['any-orientation', 'upper-triangle'].includes(cfg.selectionRule ?? 'any-orientation')) {
    err(`未対応の selectionRule "${cfg.selectionRule}"`);
  }
  const rowValues = cfg.rows.map((r) => (typeof r === 'object' ? r.value ?? r.id : r));
  const colValues = cfg.columns.map((c) => (typeof c === 'object' ? c.value ?? c.id : c));
  if (new Set(rowValues).size !== rowValues.length) err('行の値が重複しています');
  if (new Set(colValues).size !== colValues.length) err('列の値が重複しています');
  for (const rule of cfg.invalidCellRules ?? []) {
    if (!['row', 'column'].includes(rule.axis)) err(`invalidCellRules の axis が不正です: ${rule.axis}`);
    const axisValues = rule.axis === 'row' ? rowValues : colValues;
    if (!Array.isArray(rule.disallowValues) || rule.disallowValues.length === 0) err('invalidCellRules に disallowValues がありません');
    for (const v of rule.disallowValues ?? []) {
      if (!axisValues.includes(v)) err(`invalidCellRules に存在しない${rule.axis === 'row' ? '行' : '列'}の値 ${JSON.stringify(v)}`);
    }
  }
  const invalidRef = (ref) => {
    const r = ref[0];
    const c = ref[1];
    return (cfg.invalidCellPolicy === 'diagonal' && r === c)
      || (cfg.invalidCellRules ?? []).some((rule) => (rule.disallowValues ?? []).includes(rule.axis === 'row' ? r : c));
  };
  for (const ref of cfg.blankCells ?? []) {
    if (!rowValues.includes(ref[0]) || !colValues.includes(ref[1])) err(`blankCells に存在しないマス ${JSON.stringify(ref)}`);
    else if (invalidRef(ref)) err(`blankCells に無効マス ${JSON.stringify(ref)} が含まれています`);
  }
  const hasFill = question.steps.some((s) => s.type === STEP_TYPES.FILL_TABLE);
  if (hasFill && !(cfg.blankCells ?? []).length) err('fill-table ステップには blankCells が必要です');
  if (hasFill && (cfg.cellOperation ?? 'none') === 'none') err('fill-table ステップには cellOperation が必要です');
  for (const step of question.steps) {
    for (const hint of step.hints ?? []) {
      for (const ref of hint.highlightCells ?? []) {
        if (!rowValues.includes(ref[0]) || !colValues.includes(ref[1])) err(`highlightCells に存在しないマス ${JSON.stringify(ref)}`);
      }
    }
  }
  const { all, target } = computeTableOutcomeSets(question);
  if (all.length !== question.totalCount) err(`totalCount ${question.totalCount} が表の場合の数 ${all.length} と一致しません`);
  if (question.condition && target.length !== question.targetCount) {
    err(`targetCount ${question.targetCount} が条件の判定結果 ${target.length} と一致しません`);
  }
}

/** 問題の集合を検証する（ID重複を含む） */
export function validateQuestionSet(questions) {
  const errors = [];
  const validQuestions = [];
  const seen = new Set();
  for (const q of questions) {
    const qErrors = validateQuestion(q);
    if (seen.has(q?.id)) qErrors.push(`${q.id}: 問題IDが重複しています`);
    seen.add(q?.id);
    if (qErrors.length) errors.push(...qErrors);
    else validQuestions.push(q);
  }
  return { validQuestions, errors };
}
