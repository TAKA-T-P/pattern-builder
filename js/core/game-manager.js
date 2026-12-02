/**
 * 1問分の進行（ステップ状態・解答状態・操作履歴）を管理する。DOMには依存しない。
 *
 * 状態の分離
 * - 問題データ　: this.question（変更しない）
 * - 解答状態　　: this.answer = { tree, table, count }
 * - ステップ状態: this.steps[i] = { status, incorrectCount, hintLevel, ... }
 * - 操作履歴　　: this.history（ステップごとにクリア）
 * 描画状態（座標・スクロール・選択中の対象）は UI 側で保持する。
 */
import { REVEAL_AFTER_INCORRECT, STEP_STATUS, STEP_TYPES } from '../config.js';
import { HistoryManager } from './history-manager.js';
import {
  validateCount, validateTableSelection, validateTableValues, validateTree, validateTreeSelection,
  getCorrectTreeOutcomes, getOutcomeKeyFn,
} from './answer-validator.js';
import { buildQuestionResult } from './session-manager.js';
import { computeTreeOutcomeSets, createItemContext } from './question-validator.js';
import {
  createTreeFromOutcomes, createTreeFromSpec, getBlankNodeIds, getCompletedOutcomes,
} from '../builders/tree-builder.js';
import {
  buildTableModel, createTableState, getBlankCellKeys, getCanonicalSelection, getUnfilledCellKeys, isCellCrossed,
} from '../builders/table-builder.js';
import { outcomeKey } from '../utils/combinatorics.js';

const RESOLVED = [STEP_STATUS.CORRECT, STEP_STATUS.REVEALED];

export class QuestionRun {
  constructor(question, { now = Date.now } = {}) {
    this.question = question;
    this.now = now;
    this.startedAt = now();
    this.completedAt = null;
    this.itemContext = createItemContext(question);

    if (question.type === 'tree') {
      this.outcomeSets = computeTreeOutcomeSets(question);
      this.answer = {
        tree: createTreeFromSpec(question.treeConfig.initialTree, question.treeConfig.depth),
        table: null,
        count: '',
      };
    } else {
      this.model = buildTableModel(question);
      this.answer = { tree: null, table: createTableState(this.model), count: '' };
    }

    this.steps = question.steps.map((def) => ({
      def,
      type: def.type,
      status: STEP_STATUS.ANSWERING,
      incorrectCount: 0,
      hintLevel: 0,
      usedSolution: false,
      firstTryCorrect: null,
      finalCorrect: false,
      errorTypes: [],
      lastResult: null,
    }));
    this.stepIndex = 0;
    this.history = new HistoryManager();
    this.stepStartAnswer = structuredClone(this.answer);
  }

  get step() {
    return this.steps[this.stepIndex];
  }

  get isLastStep() {
    return this.stepIndex === this.steps.length - 1;
  }

  get isStepResolved() {
    return RESOLVED.includes(this.step.status);
  }

  get isEditable() {
    return !this.isStepResolved && this.completedAt === null;
  }

  get isComplete() {
    return this.completedAt !== null;
  }

  labelOf(itemId) {
    return this.itemContext.itemsById[itemId]?.label ?? null;
  }

  /** 操作を記録して解答状態を変更する。fn が false を返した場合は履歴に残さない */
  mutate(fn) {
    if (!this.isEditable) return false;
    const before = structuredClone(this.answer);
    const changed = fn(this.answer);
    if (changed === false) return false;
    this.history.push(before);
    return true;
  }

  canUndo() {
    return this.isEditable && this.history.canUndo();
  }

  undo() {
    if (!this.canUndo()) return false;
    this.answer = this.history.undo();
    return true;
  }

  isAtStepStart() {
    return JSON.stringify(this.answer) === JSON.stringify(this.stepStartAnswer);
  }

  /** 現在のステップ開始時の状態に戻す（誤答回数・ヒント回数は戻さない） */
  reset() {
    if (!this.isEditable) return false;
    if (this.isAtStepStart()) return false;
    this.history.push(this.answer);
    this.answer = structuredClone(this.stepStartAnswer);
    return true;
  }

  /** 答え合わせを実行できるか（未入力がある場合は不可） */
  getCheckAvailability() {
    switch (this.step.type) {
      case STEP_TYPES.BUILD_TREE: {
        const blanks = getBlankNodeIds(this.answer.tree).length;
        return blanks > 0 ? { ok: false, reason: `空欄（？）があと${blanks}個あるよ。` } : { ok: true };
      }
      case STEP_TYPES.FILL_TABLE: {
        const blanks = getUnfilledCellKeys(this.model, this.answer.table).length;
        return blanks > 0 ? { ok: false, reason: `空欄のマスがあと${blanks}個あるよ。` } : { ok: true };
      }
      case STEP_TYPES.COUNT_OUTCOMES:
        return this.answer.count === '' ? { ok: false, reason: '数を入力しよう。' } : { ok: true };
      default:
        return { ok: true };
    }
  }

  getExpectedCount(step = this.step) {
    return step.def.countTarget === 'target' ? this.question.targetCount : this.question.totalCount;
  }

  validateCurrent() {
    const { tree, table, count } = this.answer;
    switch (this.step.type) {
      case STEP_TYPES.BUILD_TREE: return validateTree(tree, this.question);
      case STEP_TYPES.SELECT_OUTCOMES: return validateTreeSelection(tree, this.outcomeSets.target, getOutcomeKeyFn(this.question));
      case STEP_TYPES.FILL_TABLE: return validateTableValues(this.model, table);
      case STEP_TYPES.MARK_VALID_CELLS: return validateTableSelection(this.model, table, this.model.validOutcomeKeys);
      case STEP_TYPES.SELECT_CELLS: return validateTableSelection(this.model, table, this.model.targetOutcomeKeys);
      case STEP_TYPES.COUNT_OUTCOMES: return validateCount(count, this.getExpectedCount());
      default: throw new Error(`未対応のステップ: ${this.step.type}`);
    }
  }

  /** 答え合わせ。正解・不正解をステップ状態に反映する */
  check() {
    if (!this.isEditable) return null;
    if (!this.getCheckAvailability().ok) return null;
    const step = this.step;
    const result = this.validateCurrent();
    step.lastResult = result;
    if (result.isCorrect) {
      step.status = STEP_STATUS.CORRECT;
      step.finalCorrect = true;
      if (step.firstTryCorrect === null) step.firstTryCorrect = true;
    } else {
      step.status = STEP_STATUS.INCORRECT;
      step.incorrectCount += 1;
      step.firstTryCorrect = false;
      for (const e of result.errors) {
        if (!step.errorTypes.includes(e.type)) step.errorTypes.push(e.type);
      }
    }
    return result;
  }

  canRevealSolution() {
    return this.isEditable && this.step.incorrectCount >= REVEAL_AFTER_INCORRECT;
  }

  /** 正解を見る：正しい状態を表示し、その状態を次のステップへ引き継ぐ */
  revealSolution() {
    if (!this.canRevealSolution()) return false;
    const step = this.step;
    const answer = this.answer;
    switch (step.type) {
      case STEP_TYPES.BUILD_TREE:
        answer.tree = createTreeFromOutcomes(getCorrectTreeOutcomes(this.question), this.question.treeConfig.depth);
        break;
      case STEP_TYPES.SELECT_OUTCOMES: {
        const keyOf = getOutcomeKeyFn(this.question);
        const targets = new Set(this.outcomeSets.target.map(keyOf));
        answer.tree.selectedOutcomeNodeIds = getCompletedOutcomes(answer.tree)
          .filter((o) => targets.has(keyOf(o.path)))
          .map((o) => o.nodeId);
        break;
      }
      case STEP_TYPES.FILL_TABLE:
        for (const key of getBlankCellKeys(this.model)) {
          answer.table.cells[key].inputValue = String(this.model.cells[key].expectedValue);
        }
        break;
      case STEP_TYPES.MARK_VALID_CELLS:
      case STEP_TYPES.SELECT_CELLS: {
        const keys = step.type === STEP_TYPES.MARK_VALID_CELLS
          ? this.model.validOutcomeKeys : this.model.targetOutcomeKeys;
        const selected = new Set(getCanonicalSelection(this.model, keys));
        for (const key of this.model.cellOrder) answer.table.cells[key].isSelected = selected.has(key);
        // 生徒が付けた対角線の×が正解のマスと重なるときは、×を消して正解を見せる
        if ([...selected].some((key) => isCellCrossed(this.model, answer.table, key))) answer.table.diagonalCrossed = false;
        break;
      }
      case STEP_TYPES.COUNT_OUTCOMES:
        answer.count = String(this.getExpectedCount());
        break;
      default:
        return false;
    }
    step.status = STEP_STATUS.REVEALED;
    step.usedSolution = true;
    step.finalCorrect = false;
    this.history.clear();
    return true;
  }

  /** ヒントを1段階進める。新たに表示した場合だけ true（使用回数に数える） */
  revealNextHint() {
    const hints = this.step.def.hints ?? [];
    if (this.step.hintLevel >= hints.length) return false;
    this.step.hintLevel += 1;
    return true;
  }

  getVisibleHints() {
    return (this.step.def.hints ?? []).slice(0, this.step.hintLevel);
  }

  /** 次のステップへ。最後のステップなら問題を完了する */
  nextStep() {
    if (!this.isStepResolved || this.isComplete) return null;
    if (this.isLastStep) {
      this.completedAt = this.now();
      return 'complete';
    }
    this.stepIndex += 1;
    const type = this.step.type;
    if (type === STEP_TYPES.SELECT_OUTCOMES && this.answer.tree) this.answer.tree.selectedOutcomeNodeIds = [];
    if ((type === STEP_TYPES.SELECT_CELLS || type === STEP_TYPES.MARK_VALID_CELLS) && this.answer.table) {
      for (const key of this.model.cellOrder) this.answer.table.cells[key].isSelected = false;
    }
    if (type === STEP_TYPES.COUNT_OUTCOMES) this.answer.count = '';
    this.history.clear();
    this.stepStartAnswer = structuredClone(this.answer);
    return 'next';
  }

  getStepResults() {
    return this.steps.map((s) => ({
      type: s.type,
      firstTryCorrect: s.firstTryCorrect === true,
      finalCorrect: s.finalCorrect,
      incorrectCount: s.incorrectCount,
      hintCount: s.hintLevel,
      usedSolution: s.usedSolution,
      errors: [...s.errorTypes],
    }));
  }

  buildResult() {
    const end = this.completedAt ?? this.now();
    return buildQuestionResult(this.question.id, this.getStepResults(), end - this.startedAt);
  }
}
