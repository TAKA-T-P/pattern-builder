/**
 * 問題全体の解説。既存の描画エンジンを読み取り専用で再利用する（画像ファイルは使わない）。
 * 全ステップ終了後にだけ表示する。
 */
import { h } from '../utils/helpers.js';
import { createTreeFromOutcomes, getCompletedOutcomes } from '../builders/tree-builder.js';
import { renderStaticTree, formatOutcome } from '../builders/tree-renderer.js';
import { buildTableModel, createTableState, getCanonicalSelection } from '../builders/table-builder.js';
import { buildTable } from '../builders/table-renderer.js';
import { getCorrectTreeOutcomes } from '../core/answer-validator.js';
import { computeTreeOutcomeSets, createItemContext } from '../core/question-validator.js';
import { outcomeKey } from '../utils/combinatorics.js';
import { STEP_TYPES } from '../config.js';

export function buildExplanation(question) {
  const unit = question.countUnit ?? '通り';
  const countStep = question.steps[question.steps.length - 1];
  const answer = countStep.countTarget === 'target' ? question.targetCount : question.totalCount;
  // 左に図（樹形図・表）、右に問題文・すべての場合・答え・解説文（幅の狭い縦長の画面では上下に並べる）
  const visual = h('div', { class: 'explain__visual' });
  const body = h('div', { class: 'explain__body' });
  const wrap = h('div', { class: 'explain' }, visual, body);
  body.append(h('p', { class: 'explain__question' }, question.question));

  if (question.type === 'tree') {
    const items = createItemContext(question).itemsById;
    const cfg = question.treeConfig;
    const tree = createTreeFromOutcomes(getCorrectTreeOutcomes(question), cfg.depth);
    const { target } = computeTreeOutcomeSets(question);
    const hasCondition = Boolean(question.condition);
    if (hasCondition) {
      const keys = new Set(target.map(outcomeKey));
      tree.selectedOutcomeNodeIds = getCompletedOutcomes(tree).filter((o) => keys.has(outcomeKey(o.path))).map((o) => o.nodeId);
    }
    const figure = h('div', { class: 'explain__figure explain__figure--tree' });
    visual.append(figure);
    queueMicrotask(() => renderStaticTree(figure, tree, { items, treeConfig: cfg, ariaLabel: '正しい樹形図' }));
    const outcomes = getCompletedOutcomes(tree);
    const targetKeys = new Set(target.map(outcomeKey));
    body.append(h('div', { class: 'explain__label' }, hasCondition ? `すべての場合（${question.totalCount}通り）と、条件に合う場合（✓）` : `すべての場合（${question.totalCount}通り）`));
    body.append(h('ul', { class: 'outcome-chips' }, outcomes.map((o) => {
      const hit = hasCondition && targetKeys.has(outcomeKey(o.path));
      return h('li', { class: ['outcome-chip', hit ? 'is-target' : ''].join(' ') },
        hit ? '✓ ' : '', formatOutcome(o.path, items, cfg.resultJoiner ?? ''));
    })));
  } else {
    const model = buildTableModel(question);
    const state = createTableState(model);
    const usesSelection = question.steps.some((s) => [STEP_TYPES.SELECT_CELLS, STEP_TYPES.MARK_VALID_CELLS].includes(s.type));
    if (usesSelection) {
      const keys = question.condition ? model.targetOutcomeKeys : model.validOutcomeKeys;
      for (const k of getCanonicalSelection(model, keys)) state.cells[k].isSelected = true;
    }
    visual.append(h('div', { class: 'explain__figure explain__figure--table' }, buildTable(model, state, { mode: 'readonly', revealAll: true })));
    if (usesSelection) {
      visual.append(h('div', { class: 'explain__label' }, question.condition ? '✓ は条件に合うマス' : '✓ は数えるマス'));
    }
  }

  body.append(h('div', { class: 'explain__answer' },
    h('span', { class: 'explain__answer-label' }, '答え'),
    h('span', { class: 'explain__answer-value' }, `${answer}${unit}`)));
  body.append(h('p', { class: 'explain__text' }, question.explanation));
  return wrap;
}

export function openExplanation(screens, question) {
  return screens.openModal({
    title: '解説',
    className: 'modal--wide modal--explain',
    body: buildExplanation(question),
    actions: [{ label: 'とじる', variant: 'primary', onClick: (close) => close() }],
  });
}
