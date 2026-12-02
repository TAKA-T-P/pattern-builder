/**
 * テスト用：QuestionRun の各ステップに正しい答えを入れる（生成した問題が最後まで解けるかの確認に使う）
 */
import { STEP_TYPES } from '../js/config.js';
import { createTreeFromOutcomes, getCompletedOutcomes } from '../js/builders/tree-builder.js';
import { getCanonicalSelection } from '../js/builders/table-builder.js';
import { getCorrectTreeOutcomes, getOutcomeKeyFn } from '../js/core/answer-validator.js';
import { inputFromFraction } from '../js/utils/probability.js';

export function solveStep(run) {
  const q = run.question;
  const a = run.answer;
  switch (run.step.type) {
    case STEP_TYPES.BUILD_TREE:
      a.tree = createTreeFromOutcomes(getCorrectTreeOutcomes(q), q.treeConfig.depth);
      break;
    case STEP_TYPES.SELECT_OUTCOMES: {
      const keyOf = getOutcomeKeyFn(q);
      const list = run.selectTargetOf() === 'complement' ? run.outcomeSets.complement : run.outcomeSets.target;
      const keys = new Set(list.map(keyOf));
      a.tree.selectedOutcomeNodeIds = getCompletedOutcomes(a.tree).filter((o) => keys.has(keyOf(o.path))).map((o) => o.nodeId);
      break;
    }
    case STEP_TYPES.FILL_TABLE:
      for (const k of run.model.cellOrder) if (run.model.cells[k].isBlankTarget) a.table.cells[k].inputValue = String(run.model.cells[k].expectedValue);
      break;
    case STEP_TYPES.SELECT_CELLS:
    case STEP_TYPES.MARK_VALID_CELLS: {
      let keys = run.model.validOutcomeKeys;
      if (run.step.type === STEP_TYPES.SELECT_CELLS) keys = run.selectTargetOf() === 'complement' ? run.model.complementOutcomeKeys : run.model.targetOutcomeKeys;
      const sel = new Set(getCanonicalSelection(run.model, keys));
      for (const k of run.model.cellOrder) a.table.cells[k].isSelected = sel.has(k);
      break;
    }
    case STEP_TYPES.COUNT_OUTCOMES: a.count = String(run.getExpectedCount()); break;
    case STEP_TYPES.CHOOSE_COMPLEMENT: a.complementChoice = q.complementChoiceAnswer; break;
    default: a.probability = inputFromFraction(run.getExpectedProbability());
  }
}

/** 最後まで解く。答え合わせで正解にならなかったステップの種類を返す（すべて正解なら空） */
export function solveAll(run) {
  const failures = [];
  let guard = 0;
  while (!run.isComplete && guard < 20) {
    guard += 1;
    solveStep(run);
    const r = run.check();
    if (!r?.isCorrect) failures.push(run.step.type);
    if (!r?.isCorrect) break;
    run.nextStep();
  }
  return failures;
}

