/**
 * 1問分の進行（ステップ状態・解答状態・操作履歴）を管理する。DOMには依存しない。
 *
 * 状態の分離
 * - 問題データ　: this.question（変更しない）
 * - 解答状態　　: this.answer = { tree, table, count, counts, probability, probabilities, complementChoice }
 *   count       … いまの「かぞえる」ステップで入力中の数（ステップが変わると空にする）
 *   counts      … 答えが確定した「かぞえる」の数（{ all, target, complement }。後のステップで上書きしない）
 *   probability … いまの「もとめる」ステップで入力中の確率（分数・整数）
 *   probabilities … 答えが確定した確率（{ target, complement }）
 *   complementChoice … 反対の条件を選ぶステップで選んだ選択肢のID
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
import {
  emptyProbabilityInput, expectedProbability, inputFromFraction, judgeProbability,
  parseProbabilityInput,
} from '../utils/probability.js';
import { computeTreeOutcomeSets, createItemContext } from './question-validator.js';
import {
  createTreeFromOutcomes, createTreeFromSpec, getBlankNodeIds, getCompletedOutcomes,
} from '../builders/tree-builder.js';
import {
  buildTableModel, createTableState, getBlankCellKeys, getCanonicalSelection, getUnfilledCellKeys, isCellCrossed,
} from '../builders/table-builder.js';
import { outcomeKey } from '../utils/combinatorics.js';

const RESOLVED = [STEP_STATUS.CORRECT, STEP_STATUS.REVEALED];

function emptyInputs() {
  return {
    count: '',
    counts: {},
    probability: emptyProbabilityInput(),
    probabilities: {},
    complementChoice: null,
  };
}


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
        ...emptyInputs(),
      };
    } else {
      this.model = buildTableModel(question);
      this.answer = { tree: null, table: createTableState(this.model), ...emptyInputs() };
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
      // 誤りの種類ごとの発生回数（答え合わせごとに数える。学習記録の「発生回数」に使う）
      errorCounts: {},
      // 誤答に数えない誤り（約分が足りない など）。苦手分析用に記録する
      softErrors: [],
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
    // locked：レッスンの操作体験で、ページの目標を達成した後に図を固定する（通常のトレーニングでは使わない）
    return !this.locked && !this.isStepResolved && this.completedAt === null;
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
      case STEP_TYPES.CALCULATE_PROBABILITY:
      case STEP_TYPES.CALCULATE_COMPLEMENT: {
        // 未入力・分母が0など、分数として成立しない入力は答え合わせしない（誤答に数えない）
        const parsed = parseProbabilityInput(this.answer.probability);
        return parsed.status === 'ok' ? { ok: true } : { ok: false, reason: parsed.reason };
      }
      case STEP_TYPES.CHOOSE_COMPLEMENT:
        return this.answer.complementChoice ? { ok: true } : { ok: false, reason: '反対の場合を1つ選ぼう。' };
      default:
        return { ok: true };
    }
  }

  getExpectedCount(step = this.step) {
    const target = step.def.countTarget;
    if (target === 'target') return this.question.targetCount;
    if (target === 'complement') return this.question.complementCount;
    return this.question.totalCount;
  }

  /** 「もとめる」ステップの正しい確率（約分した分数） */
  getExpectedProbability(step = this.step) {
    if (step.type === STEP_TYPES.CALCULATE_COMPLEMENT) return expectedProbability(this.question, 'target');
    return expectedProbability(this.question, step.def.probabilityTarget ?? 'target');
  }

  /** 選ぶステップで選ぶもの（反対の場合を選ぶステップでは complement） */
  selectTargetOf(step = this.step) {
    return step.def.selectTarget === 'complement' ? 'complement' : 'target';
  }

  validateCurrent() {
    const { tree, table, count } = this.answer;
    const isComplement = this.selectTargetOf() === 'complement';
    const requireReduced = this.question.probabilityConfig?.requireReduced !== false;
    switch (this.step.type) {
      case STEP_TYPES.BUILD_TREE: return validateTree(tree, this.question);
      case STEP_TYPES.SELECT_OUTCOMES:
        return validateTreeSelection(tree, isComplement ? this.outcomeSets.complement : this.outcomeSets.target, getOutcomeKeyFn(this.question));
      case STEP_TYPES.FILL_TABLE: return validateTableValues(this.model, table);
      case STEP_TYPES.MARK_VALID_CELLS: return validateTableSelection(this.model, table, this.model.validOutcomeKeys);
      case STEP_TYPES.SELECT_CELLS:
        return validateTableSelection(this.model, table, isComplement ? this.model.complementOutcomeKeys : this.model.targetOutcomeKeys);
      case STEP_TYPES.COUNT_OUTCOMES: return validateCount(count, this.getExpectedCount());
      case STEP_TYPES.CALCULATE_PROBABILITY:
        return judgeProbability(this.answer.probability, this.getExpectedProbability(), { requireReduced });
      case STEP_TYPES.CALCULATE_COMPLEMENT:
        // 反対の場合の確率をそのまま答えた（1から引いていない）ときは、それと分かるように判定する
        return judgeProbability(this.answer.probability, this.getExpectedProbability(), {
          requireReduced, complement: expectedProbability(this.question, 'complement'),
        });
      case STEP_TYPES.CHOOSE_COMPLEMENT: {
        const isCorrect = this.answer.complementChoice === this.question.complementChoiceAnswer;
        return {
          isCorrect,
          errors: isCorrect ? [] : [{ type: 'complement-wrong-choice', choiceId: this.answer.complementChoice }],
          summary: {},
        };
      }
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
    if (result.isSoft) {
      // 値は正しく、約分だけが足りない：誤答回数に数えず、初回正解の資格も保つ（記録だけ残す）
      step.status = STEP_STATUS.INCORRECT;
      for (const e of result.errors) step.softErrors.push({ type: e.type });
      return result;
    }
    if (result.isCorrect) {
      step.status = STEP_STATUS.CORRECT;
      step.finalCorrect = true;
      if (step.firstTryCorrect === null) step.firstTryCorrect = true;
    } else {
      step.status = STEP_STATUS.INCORRECT;
      step.incorrectCount += 1;
      step.firstTryCorrect = false;
      const seen = new Set();
      for (const e of result.errors) {
        if (!step.errorTypes.includes(e.type)) step.errorTypes.push(e.type);
        // 同じ答え合わせで同じ種類の誤りが複数あっても、1回として数える
        if (!seen.has(e.type)) step.errorCounts[e.type] = (step.errorCounts[e.type] ?? 0) + 1;
        seen.add(e.type);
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
    if (!this.fillSolution()) return false;
    const step = this.step;
    step.status = STEP_STATUS.REVEALED;
    step.usedSolution = true;
    step.finalCorrect = false;
    this.history.clear();
    return true;
  }

  /**
   * いまのステップを正しい状態にして正解として扱う（レッスンで、説明のために前のステップを済ませた状態から始めるときに使う）。
   * 生徒の成績には使わない（「正解を見る」とは別。誤答回数などは変えない）。
   */
  autoSolve() {
    if (!this.isEditable) return false;
    if (!this.fillSolution()) return false;
    this.step.status = STEP_STATUS.CORRECT;
    this.step.finalCorrect = true;
    this.history.clear();
    return true;
  }

  /** いまのステップの正しい状態を解答状態に書き込む（正解を見る・レッスンの準備で共通） */
  fillSolution() {
    const step = this.step;
    const answer = this.answer;
    switch (step.type) {
      case STEP_TYPES.BUILD_TREE:
        answer.tree = createTreeFromOutcomes(getCorrectTreeOutcomes(this.question), this.question.treeConfig.depth);
        break;
      case STEP_TYPES.SELECT_OUTCOMES: {
        const keyOf = getOutcomeKeyFn(this.question);
        const list = this.selectTargetOf(step) === 'complement' ? this.outcomeSets.complement : this.outcomeSets.target;
        const targets = new Set(list.map(keyOf));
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
        let keys = this.model.validOutcomeKeys;
        if (step.type === STEP_TYPES.SELECT_CELLS) {
          keys = this.selectTargetOf(step) === 'complement' ? this.model.complementOutcomeKeys : this.model.targetOutcomeKeys;
        }
        const selected = new Set(getCanonicalSelection(this.model, keys));
        for (const key of this.model.cellOrder) answer.table.cells[key].isSelected = selected.has(key);
        // 生徒が付けた対角線の×が正解のマスと重なるときは、×を消して正解を見せる
        // （左下の×だけが重なるときは左下の×だけを消し、対角線の×は残す）
        const overlaps = () => [...selected].some((key) => isCellCrossed(this.model, answer.table, key));
        if (overlaps()) answer.table.lowerCrossed = false;
        if (overlaps()) answer.table.diagonalCrossed = false;
        break;
      }
      case STEP_TYPES.COUNT_OUTCOMES:
        answer.count = String(this.getExpectedCount());
        break;
      case STEP_TYPES.CALCULATE_PROBABILITY:
      case STEP_TYPES.CALCULATE_COMPLEMENT:
        answer.probability = inputFromFraction(this.getExpectedProbability());
        break;
      case STEP_TYPES.CHOOSE_COMPLEMENT:
        answer.complementChoice = this.question.complementChoiceAnswer;
        break;
      default:
        return false;
    }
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
    this.saveResolvedInput();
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
    if (type === STEP_TYPES.CALCULATE_PROBABILITY || type === STEP_TYPES.CALCULATE_COMPLEMENT) {
      this.answer.probability = emptyProbabilityInput();
    }
    this.history.clear();
    this.stepStartAnswer = structuredClone(this.answer);
    return 'next';
  }

  /**
   * 数・確率の入力ステップで、入力した値を消す（Ver. 0.6.4：不正解のあとに入れ直してもらう）。
   * 確率の「分数」「整数」の切り替えはそのまま。消したら true
   */
  clearNumericInput() {
    const type = this.step?.type;
    if (type === STEP_TYPES.COUNT_OUTCOMES) {
      if (this.answer.count === '') return false;
      this.answer.count = '';
      return true;
    }
    if (type === STEP_TYPES.CALCULATE_PROBABILITY || type === STEP_TYPES.CALCULATE_COMPLEMENT) {
      this.answer.probability = emptyProbabilityInput(this.answer.probability?.mode === 'integer' ? 'integer' : 'fraction');
      return true;
    }
    return false;
  }

  /**
   * 確定した「かぞえる」の数・確率を残す（同じ問題の中で「かぞえる」が複数あっても上書きしない）。
   * 「もとめる」ステップでは、ここに残した数を参照して表示する。
   */
  saveResolvedInput() {
    const step = this.step;
    if (step.type === STEP_TYPES.COUNT_OUTCOMES) {
      this.answer.counts[step.def.countTarget ?? 'all'] = this.answer.count;
    } else if (step.type === STEP_TYPES.CALCULATE_PROBABILITY) {
      this.answer.probabilities[step.def.probabilityTarget ?? 'target'] = structuredClone(this.answer.probability);
    } else if (step.type === STEP_TYPES.CALCULATE_COMPLEMENT) {
      this.answer.probabilities.answer = structuredClone(this.answer.probability);
    }
  }

  getStepResults() {
    return this.steps.map((s) => ({
      type: s.type,
      target: s.def.countTarget ?? s.def.probabilityTarget ?? s.def.selectTarget ?? null,
      softErrors: s.softErrors.map((e) => ({ ...e })),
      firstTryCorrect: s.firstTryCorrect === true,
      finalCorrect: s.finalCorrect,
      incorrectCount: s.incorrectCount,
      hintCount: s.hintLevel,
      usedSolution: s.usedSolution,
      errors: [...s.errorTypes],
      errorCounts: { ...s.errorCounts },
    }));
  }

  buildResult() {
    const end = this.completedAt ?? this.now();
    return buildQuestionResult(this.question.id, this.getStepResults(), end - this.startedAt);
  }
}
