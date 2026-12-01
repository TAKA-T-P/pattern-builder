/**
 * 問題全体の解説。既存の描画エンジンを読み取り専用で再利用する（画像ファイルは使わない）。
 * 全ステップ終了後にだけ表示する。
 */
import { h, clearElement } from '../utils/helpers.js';
import { createTreeFromOutcomes, getCompletedOutcomes } from '../builders/tree-builder.js';
import { TreeView, formatOutcome } from '../builders/tree-renderer.js';
import { buildTableModel, createTableState, getCanonicalSelection } from '../builders/table-builder.js';
import { TableView } from '../builders/table-renderer.js';
import { defaultZoom, renderZoomControl } from './zoom-control.js';
import { getCorrectTreeOutcomes } from '../core/answer-validator.js';
import { computeTreeOutcomeSets, createItemContext } from '../core/question-validator.js';
import { outcomeKey } from '../utils/combinatorics.js';
import { STEP_TYPES } from '../config.js';

/**
 * 解説の図（樹形図・表）に、プレイ画面と同じ倍率ボタン（－・倍率・＋・全体）を付ける。
 * 倍率は解説を開いている間だけ保持する（初期は100%）。
 * @param {function} draw (zoom) => 表示した倍率
 */
function addZoomableFigure(visual, figure, draw) {
  let zoom = defaultZoom();
  const bar = h('div', { class: 'explain__zoom' });
  const render = () => {
    const scale = draw(zoom);
    clearElement(bar);
    bar.append(renderZoomControl({ zoom, scale, onChange: (z) => { zoom = z; render(); } }));
  };
  visual.append(bar, figure);
  // 図の大きさ（「全体」の倍率）を正しく測るため、画面に置かれてから描画する
  queueMicrotask(render);
}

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
    const view = new TreeView(figure);
    addZoomableFigure(visual, figure, (zoom) => {
      view.render(tree, {
        items, treeConfig: cfg, ariaLabel: '正しい樹形図', mode: 'readonly', zoom,
      });
      return view.scale;
    });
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
    const figure = h('div', { class: 'explain__figure explain__figure--table' });
    const view = new TableView(figure);
    addZoomableFigure(visual, figure, (zoom) => {
      view.render(model, state, { mode: 'readonly', revealAll: true, zoom });
      return view.scale;
    });
    if (usesSelection) {
      visual.append(h('div', { class: 'explain__label' }, question.condition ? '✓ は条件に合うマス' : '✓ は数えるマス'));
    }
  }

  body.append(h('div', { class: 'explain__answer' },
    h('span', { class: 'explain__answer-label' }, '答え'),
    h('span', { class: 'explain__answer-value' }, `${answer}${unit}`)));
  body.append(h('p', { class: 'explain__text' }, question.explanation));
  if (question.comparison) body.append(buildComparison(question.comparison));
  return wrap;
}

/**
 * 並べ方と組み合わせ方の比較解説（比較問題の2問目）。
 * 2つを選ぶ場合だけに使う（同じ2つの並び方は AB・BA の2通り）。公式や記号（nPr・nCr・!）は使わない。
 */
export function buildComparison(c) {
  const [a, b] = c.sample;
  const chip = (label) => h('span', { class: 'cmp__chip' }, label);
  return h('section', { class: 'cmp', 'aria-labelledby': 'cmp-title' },
    h('h3', { class: 'cmp__title', id: 'cmp-title' }, 'どうして答えが半分になるのかな？'),
    h('div', { class: 'cmp__cols' },
      h('div', { class: 'cmp__col' },
        h('div', { class: 'cmp__head' }, `並べ方（${c.orderedTitle}）`),
        h('div', { class: 'cmp__rows' },
          h('div', { class: 'cmp__row' }, chip(a), chip(b)),
          h('div', { class: 'cmp__row' }, chip(b), chip(a))),
        h('div', { class: 'cmp__count' }, '2通り')),
      h('div', { class: 'cmp__col cmp__col--unordered' },
        h('div', { class: 'cmp__head' }, `組み合わせ方（${c.unorderedTitle}）`),
        h('div', { class: 'cmp__rows' }, h('div', { class: 'cmp__row' }, chip(a), chip(b))),
        h('div', { class: 'cmp__count' }, '1通り'))),
    h('p', { class: 'cmp__note' }, c.orderedNote),
    h('p', { class: 'cmp__note' }, c.unorderedNote),
    h('p', { class: 'cmp__note cmp__note--calc' },
      `並べ方は${c.orderedCount}通りでした。組み合わせ方では、同じ2つを2回ずつ数えていたので、${c.division}（通り）になります。`),
    h('p', { class: 'cmp__caution' }, '※ これは2つを選ぶときの考え方だよ。3つを選ぶときは、同じ3つの並び方が6通りずつあるので、わる数が変わるよ。'));
}

export function openExplanation(screens, question) {
  return screens.openModal({
    title: '解説',
    className: 'modal--wide modal--explain',
    body: buildExplanation(question),
    actions: [{ label: 'とじる', variant: 'primary', onClick: (close) => close() }],
  });
}
