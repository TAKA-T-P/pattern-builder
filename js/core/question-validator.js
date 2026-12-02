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
import { reduceFraction } from '../utils/fraction.js';

export const TREE_EDIT_MODES = Object.freeze(['fill-blank', 'free']);
/** 順番を区別しない樹形図の整理方法 */
export const COMBINATION_RULES = Object.freeze(['ascending', 'any-orientation']);
export const QUESTION_SOURCES = Object.freeze(['fixed', 'generated']);

/** 条件に含まれる itemAt の index（入れ子の条件も含む） */
function collectItemAtIndexes(condition, out = []) {
  if (!condition) return out;
  if ('logic' in condition) {
    for (const c of condition.conditions ?? []) collectItemAtIndexes(c, out);
    if (condition.condition) collectItemAtIndexes(condition.condition, out);
  } else if (['itemAt', 'itemGroupAt'].includes(condition.operation)) {
    out.push(condition.index);
  } else if (condition.operation === 'jankenResult') {
    out.push(condition.player);
  }
  return out;
}
const SELECT_STEPS = [STEP_TYPES.SELECT_OUTCOMES, STEP_TYPES.SELECT_CELLS];
const LAST_STEP_TYPES = [STEP_TYPES.COUNT_OUTCOMES, STEP_TYPES.CALCULATE_PROBABILITY, STEP_TYPES.CALCULATE_COMPLEMENT];
export const LEARNING_CONTENT_IDS = Object.freeze(['counting', 'probability']);

export function createItemContext(question) {
  return { itemsById: Object.fromEntries((question.items ?? []).map((item) => [item.id, item])) };
}

/** 樹形図問題の「すべての場合」「条件に合う場合」「反対の場合」 */
export function computeTreeOutcomeSets(question) {
  const all = generateTreeOutcomes(question.treeConfig);
  const context = createItemContext(question);
  const target = question.condition ? filterOutcomes(all, question.condition, context) : all;
  const complement = question.complementCondition ? filterOutcomes(all, question.complementCondition, context) : [];
  return { all, target, complement };
}

/** 表問題の「すべての場合」「条件に合う場合」「反対の場合」（項目を使う表では項目のグループ・値で判定） */
export function computeTableOutcomeSets(question) {
  const all = generateTableOutcomes(question.tableConfig);
  const context = createItemContext(question);
  const match = (condition) => all.filter((o) => filterOutcomes([o.outcome], condition, context).length === 1);
  const target = question.condition ? match(question.condition) : all;
  const complement = question.complementCondition ? match(question.complementCondition) : [];
  return { all, target, complement };
}

/** 問題の「すべての場合」などを、形式によらず outcome の配列で返す */
export function computeOutcomeSets(question) {
  if (question.type === 'tree') return computeTreeOutcomeSets(question);
  const sets = computeTableOutcomeSets(question);
  const strip = (list) => list.map((o) => o.outcome);
  return { all: strip(sets.all), target: strip(sets.target), complement: strip(sets.complement) };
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
    if (step.type === STEP_TYPES.COUNT_OUTCOMES && !['all', 'target', 'complement'].includes(step.countTarget)) {
      err(`steps[${i}]: countTarget は all / target / complement のいずれかです`);
    }
    if (step.type === STEP_TYPES.COUNT_OUTCOMES && step.countTarget === 'target' && !Number.isInteger(question.targetCount)) {
      err(`steps[${i}]: countTarget が target ですが targetCount がありません`);
    }
    if (step.type === STEP_TYPES.COUNT_OUTCOMES && step.countTarget === 'complement' && !Number.isInteger(question.complementCount)) {
      err(`steps[${i}]: countTarget が complement ですが complementCount がありません`);
    }
    if (SELECT_STEPS.includes(step.type)) {
      if (step.selectTarget === 'complement') {
        if (!question.complementCondition) err(`steps[${i}]: 反対の場合を選ぶステップには complementCondition が必要です`);
      } else if (!question.condition) {
        err(`steps[${i}]: 条件を選ぶステップには condition が必要です`);
      }
    }
    if (step.type === STEP_TYPES.CALCULATE_PROBABILITY) {
      const target = step.probabilityTarget ?? 'target';
      if (!['target', 'complement'].includes(target)) err(`steps[${i}]: probabilityTarget は target / complement のいずれかです`);
      if (target === 'target' && !Number.isInteger(question.targetCount)) err(`steps[${i}]: 確率を求めるには targetCount が必要です`);
      if (target === 'complement' && !Number.isInteger(question.complementCount)) err(`steps[${i}]: 反対の場合の確率には complementCount が必要です`);
    }
    if (step.type === STEP_TYPES.CALCULATE_COMPLEMENT) {
      const before = question.steps.slice(0, i);
      if (!before.some((s) => s.type === STEP_TYPES.CALCULATE_PROBABILITY && s.probabilityTarget === 'complement')) {
        err(`steps[${i}]: 1から引くステップの前に、反対の場合の確率を求めるステップが必要です`);
      }
    }
    if (step.type === STEP_TYPES.CHOOSE_COMPLEMENT && !Array.isArray(question.complementChoices)) {
      err(`steps[${i}]: 反対の条件を選ぶステップには complementChoices が必要です`);
    }
  });
  const last = question.steps[question.steps.length - 1];
  if (!LAST_STEP_TYPES.includes(last.type)) err('最後のステップは count-outcomes または確率を求めるステップにしてください');
  if (question.learningContent !== undefined && !LEARNING_CONTENT_IDS.includes(question.learningContent)) {
    err(`未対応の learningContent "${question.learningContent}"`);
  }
  validateProbabilityFields(question, err);

  const length = question.type === 'tree' ? question.treeConfig?.depth : 2;
  for (const key of ['condition', 'complementCondition']) {
    if (!question[key]) continue;
    for (const e of validateCondition(question[key], key)) err(e);
    for (const index of collectItemAtIndexes(question[key])) {
      if (Number.isInteger(index) && index >= (length ?? 0)) err(`${key} の itemAt などの位置 ${index} が範囲外です`);
    }
  }
  for (const [i, choice] of (question.complementChoices ?? []).entries()) {
    if (typeof choice.id !== 'string' || typeof choice.label !== 'string') err(`complementChoices[${i}] に id・label がありません`);
    for (const e of validateCondition(choice.condition, `complementChoices[${i}].condition`)) err(e);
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
    validateComplement(question, err);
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

/**
 * 確率の問題：学習内容・確率のステップ・正しい確率（totalCount と targetCount から算出した値と一致するか）
 */
function validateProbabilityFields(question, err) {
  const hasProbabilityStep = question.steps.some((s) => s.type === STEP_TYPES.CALCULATE_PROBABILITY);
  if (question.learningContent === 'probability') {
    if (!hasProbabilityStep) err('確率の問題には calculate-probability ステップが必要です');
    if (!question.condition) err('確率の問題には condition（求める場合）が必要です');
    if (!Number.isInteger(question.targetCount)) err('確率の問題には targetCount が必要です');
  } else if (hasProbabilityStep) {
    err('calculate-probability ステップは learningContent: "probability" の問題で使います');
  }
  if (question.learningContent !== 'probability') return;
  if (!Number.isInteger(question.totalCount) || question.totalCount <= 0 || !Number.isInteger(question.targetCount)) return;
  const expected = reduceFraction(question.targetCount, question.totalCount);
  const cp = question.correctProbability;
  if (!cp || cp.numerator !== expected.numerator || cp.denominator !== expected.denominator) {
    err(`correctProbability が ${expected.numerator}/${expected.denominator}（targetCount ÷ totalCount を約分した値）と一致しません`);
  }
  const extreme = question.targetCount === 0 || question.targetCount === question.totalCount;
  if (extreme && !question.probabilityConfig?.allowExtremeProbability) {
    err('確率が0または1になる問題には probabilityConfig.allowExtremeProbability: true が必要です');
  }
}

/**
 * 反対の場合（余事象）：求めたい場合と反対の場合が、1つ1つの場合について重ならず、合わせるとすべての場合になるか。
 * 反対の条件を選ぶ選択肢は、正しいものがちょうど1つで、意味が同じ（同じ場合を表す）選択肢がないこと。
 */
function validateComplement(question, err) {
  if (!question.complementCondition && !question.complementChoices) return;
  const sets = computeOutcomeSets(question);
  const key = (o) => JSON.stringify(o);
  if (question.complementCondition) {
    const targetKeys = new Set(sets.target.map(key));
    const complementKeys = new Set(sets.complement.map(key));
    for (const o of sets.all) {
      const inTarget = targetKeys.has(key(o));
      const inComplement = complementKeys.has(key(o));
      if (inTarget === inComplement) {
        err(`求めたい場合と反対の場合が補い合っていません: ${key(o)}（${inTarget ? '両方に入る' : 'どちらにも入らない'}）`);
        break;
      }
    }
    if (question.complementCount !== sets.complement.length) {
      err(`complementCount ${question.complementCount} が反対の条件の判定結果 ${sets.complement.length} と一致しません`);
    }
    if (question.targetCount + question.complementCount !== question.totalCount) err('targetCount + complementCount が totalCount になりません');
    if (question.type === 'tree' && question.complementOutcomes && !sameMultiset(question.complementOutcomes, sets.complement)) {
      err('complementOutcomes が反対の条件の判定結果と一致しません');
    }
  }
  if (question.complementChoices) {
    const context = createItemContext(question);
    const signature = (condition) => JSON.stringify(filterOutcomes(sets.all, condition, context).map(key).sort());
    const correct = signature(question.complementCondition);
    const sigs = question.complementChoices.map((c) => signature(c.condition));
    const ids = question.complementChoices.map((c) => c.id);
    if (new Set(ids).size !== ids.length) err('complementChoices の id が重複しています');
    if (sigs.filter((s) => s === correct).length !== 1) err('complementChoices に正しい反対の条件がちょうど1つありません');
    if (new Set(sigs).size !== sigs.length) err('complementChoices に意味が同じ（同じ場合を表す）選択肢があります');
    const answer = question.complementChoices.find((c) => signature(c.condition) === correct);
    if (answer && question.complementChoiceAnswer !== answer.id) err('complementChoiceAnswer が正しい選択肢の id と一致しません');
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
