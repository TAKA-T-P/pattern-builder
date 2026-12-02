/**
 * 表の問題の組み立て（自動生成・固定問題の作成で共通）。
 * 行・列・マスの演算・無効マスの規則から、難易度に応じた表示設定・空欄・ステップを決めて、
 * 既存の問題データと同じ形式のオブジェクトを返す。
 *
 * 難易度ごとの設定
 * - ★  : マスの内容を表示・有効なマスの20〜40%を空欄・無効マスは × で表示・組み合わせは「右上を使う」
 * - ★★ : マスの内容を表示・有効なマスの30〜60%を空欄・無効マスは × で表示・組み合わせの整理方法は自由
 * - ★★★: マスの内容を表示しない・無効マスも自分で判断する
 * 空欄は1問12個まで。整数のマスはテンキー、組み合わせ（文字）のマスは少数の選択肢で入力する。
 */
import { STEP_TYPES } from '../config.js';
import { buildTableModel, CELL_KINDS } from '../builders/table-builder.js';
import { sample, shuffled } from '../utils/random.js';
import { MAX_BLANKS } from './tree-config-generator.js';

export const TABLE_BLANK_RATIO = Object.freeze({
  1: { min: 0.2, max: 0.4 },
  2: { min: 0.3, max: 0.6 },
});
const MAX_TEXT_BLANKS = 6; // 文字の組み合わせのマスは選択肢が多くなりすぎないように
const MAX_TEXT_CHOICES = 8;

/**
 * @param {object} spec
 *   difficulty, rng, rows, columns, rowTitle, columnTitle, cornerLabel, cellOperation, pairJoiner,
 *   invalidCellPolicy, invalidCellRules, orderMatters, condition, allowFill (既定 true)
 *   text: { question, outcomeNoun, countUnit, explanation, feedback,
 *           fill: { instruction, hints }, mark: { instruction, hints }, select: { instruction, hints }, count: { instruction, hints } }
 */
export function buildTableQuestion(spec) {
  const { difficulty, rng, text } = spec;
  const orderMatters = spec.orderMatters !== false;
  const config = {
    rows: spec.rows,
    columns: spec.columns,
    rowTitle: spec.rowTitle,
    columnTitle: spec.columnTitle,
    cornerLabel: spec.cornerLabel ?? '',
    cellOperation: spec.cellOperation ?? 'none',
    showCellValues: difficulty < 3,
    invalidCellPolicy: spec.invalidCellPolicy ?? 'none',
    showInvalidCells: difficulty < 3,
    orderMatters,
  };
  if (spec.pairJoiner !== undefined) config.pairJoiner = spec.pairJoiner;
  if (spec.invalidCellRules?.length) config.invalidCellRules = spec.invalidCellRules;
  if (!orderMatters) config.selectionRule = difficulty === 1 ? 'upper-triangle' : 'any-orientation';

  // 空欄（★・★★のみ）：有効で、数える側（重複マスでない）のマスから選ぶ
  // 項目（玉・区画など）を使う表では、条件の判定に項目のグループ・値を使う
  const probe = buildTableModel({ id: 'probe', tableConfig: config, condition: spec.condition, items: spec.items });
  const candidates = probe.cellOrder.filter((k) => probe.cells[k].kind === CELL_KINDS.VALID);
  const isNumber = config.cellOperation === 'number';
  const canFill = spec.allowFill !== false && difficulty < 3 && config.cellOperation !== 'none' && candidates.length > 0;
  let blanks = [];
  if (canFill) {
    const ratio = TABLE_BLANK_RATIO[difficulty];
    const r = ratio.min + rng() * (ratio.max - ratio.min);
    const cap = isNumber ? MAX_BLANKS : MAX_TEXT_BLANKS;
    const count = Math.max(Math.min(2, candidates.length), Math.min(Math.round(candidates.length * r), cap, candidates.length));
    blanks = sample(rng, candidates, count).sort((a, b) => probe.cellOrder.indexOf(a) - probe.cellOrder.indexOf(b));
    config.blankCells = blanks.map((k) => [probe.cells[k].rowValue, probe.cells[k].columnValue]);
    if (isNumber) {
      config.fillInput = { type: 'numpad' };
    } else {
      // 空欄の答え＋ほかのマスの値（まぎらわしい選択肢）を合わせて最大8個
      const answers = [...new Set(blanks.map((k) => String(probe.cells[k].expectedValue)))];
      const others = [...new Set(candidates.filter((k) => !blanks.includes(k)).map((k) => String(probe.cells[k].expectedValue)))]
        .filter((v) => !answers.includes(v));
      const extra = shuffled(rng, others).slice(0, Math.max(0, Math.min(2, MAX_TEXT_CHOICES - answers.length)));
      config.fillInput = { choices: [...answers, ...extra] };
    }
  }

  const hasStructure = config.invalidCellPolicy !== 'none' || (config.invalidCellRules?.length ?? 0) > 0 || !orderMatters;
  const steps = [];
  if (blanks.length) steps.push({ type: STEP_TYPES.FILL_TABLE, instruction: text.fill.instruction, hints: text.fill.hints });
  if (spec.condition) {
    steps.push({ type: STEP_TYPES.SELECT_CELLS, instruction: text.select.instruction, hints: text.select.hints });
  } else if (hasStructure) {
    steps.push({ type: STEP_TYPES.MARK_VALID_CELLS, instruction: text.mark.instruction, hints: text.mark.hints });
  }
  steps.push({
    type: STEP_TYPES.COUNT_OUTCOMES,
    countTarget: spec.condition ? 'target' : 'all',
    instruction: text.count.instruction,
    hints: text.count.hints,
  });

  const model = buildTableModel({ id: 'probe', tableConfig: config, condition: spec.condition, items: spec.items });
  const question = {
    type: 'table',
    difficulty,
    question: text.question,
    tableConfig: config,
    steps,
    totalCount: model.validOutcomeKeys.length,
    explanation: text.explanation,
  };
  if (spec.items) question.items = spec.items;
  if (text.outcomeNoun) question.outcomeNoun = text.outcomeNoun;
  if (text.countUnit && text.countUnit !== '通り') question.countUnit = text.countUnit;
  if (spec.condition) {
    question.condition = spec.condition;
    question.targetCount = model.targetOutcomeKeys.length;
  }
  if (text.feedback) question.feedback = text.feedback;
  return question;
}

/** 列挙だけを行う（生成前のチェック用）：有効な場合の数と条件に合う場合の数 */
export function enumerateTable(spec) {
  const config = {
    rows: spec.rows,
    columns: spec.columns,
    cellOperation: spec.cellOperation ?? 'none',
    invalidCellPolicy: spec.invalidCellPolicy ?? 'none',
    invalidCellRules: spec.invalidCellRules ?? [],
    orderMatters: spec.orderMatters !== false,
  };
  const model = buildTableModel({ id: 'probe', tableConfig: config, condition: spec.condition, items: spec.items });
  return { total: model.validOutcomeKeys.length, target: model.targetOutcomeKeys.length, model };
}
