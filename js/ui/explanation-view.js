/**
 * 問題全体の解説。既存の描画エンジンを読み取り専用で再利用する（画像ファイルは使わない）。
 * 全ステップ終了後にだけ表示する。
 */
import { h, clearElement } from '../utils/helpers.js';
import { renderQuestionText } from '../utils/question-text.js';
import { createTreeFromOutcomes, getCompletedOutcomes } from '../builders/tree-builder.js';
import { TreeView, formatOutcome } from '../builders/tree-renderer.js';
import { buildTableModel, createTableState, getCanonicalSelection } from '../builders/table-builder.js';
import { TableView } from '../builders/table-renderer.js';
import { defaultZoom, renderZoomControl } from './zoom-control.js';
import { getCorrectTreeOutcomes } from '../core/answer-validator.js';
import { computeTreeOutcomeSets, createItemContext } from '../core/question-validator.js';
import { outcomeKey } from '../utils/combinatorics.js';
import { STEP_TYPES, learningContentOf } from '../config.js';
import { complementOf, reduceFraction } from '../utils/fraction.js';
import { renderExpression, renderFraction } from './fraction-view.js';
import { renderExperiment } from './experiment-view.js';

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
  return bar;
}

/**
 * 確率の計算の説明（すべての場合 → 条件に合う場合 → 確率の式 → 約分）。
 * 反対の場合を使う問題では「求めたい確率 ＝ 1 − 反対の場合の確率」と、1を分母の等しい分数に直して引く過程を示す。
 */
export function buildProbabilityBlock(question) {
  const unit = question.countUnit ?? '通り';
  const total = question.totalCount;
  const target = question.targetCount;
  const line = (...parts) => h('div', { class: 'explain__prob-line' }, ...parts);
  const frac = (n, d) => ({ numerator: n, denominator: d });
  const reduced = reduceFraction(target, total);
  const block = h('section', { class: 'explain__prob', 'aria-label': '確率の求め方' },
    h('div', { class: 'explain__prob-title' }, '確率の求め方'));
  block.append(line(`すべての場合：${total}${unit}`));
  if (question.complementCondition) {
    const c = question.complementCount;
    const cr = reduceFraction(c, total);
    const d = cr.denominator;
    block.append(line(`反対の場合：${c}${unit}`));
    block.append(line('反対の場合の確率 ＝ ', renderExpression(cr.denominator !== total ? [frac(c, total), '＝', cr] : [frac(c, total)], { size: 'sm' })));
    block.append(line('求めたい確率 ＝ 1 − 反対の場合の確率'));
    block.append(line(renderExpression(['＝ 1 −', cr, '＝', frac(d, d), '−', cr, '＝', { ...complementOf(cr), integer: true }], { size: 'sm' })));
    block.append(h('p', { class: 'explain__prob-note' }, `直接数えると、条件に合う場合は${target}${unit}なので、${target}/${total}${reduced.denominator !== total ? `＝${reduced.numerator}/${reduced.denominator}` : ''} となり、同じ答えになります。`));
  } else {
    block.append(line(`条件に合う場合：${target}${unit}`));
    const parts = ['確率 ＝', frac(target, total)];
    if (reduced.denominator !== total || reduced.numerator !== target) parts.push('＝', { ...reduced, integer: true });
    block.append(line(renderExpression(parts, { size: 'sm', integerWhenWhole: false })));
    block.append(h('p', { class: 'explain__prob-note' }, 'それぞれの場合が同様に確からしいので、（条件に合う場合の数）÷（すべての場合の数）で求めます。'));
  }
  return block;
}

export function buildExplanation(question) {
  const unit = question.countUnit ?? '通り';
  const countStep = [...question.steps].reverse().find((s) => s.type === STEP_TYPES.COUNT_OUTCOMES) ?? question.steps[question.steps.length - 1];
  const isProbability = learningContentOf(question) === 'probability';
  const isComplement = Boolean(question.complementCondition);
  const answer = countStep.countTarget === 'target' ? question.targetCount : question.totalCount;
  // 左に図（樹形図・表）、右に問題文・すべての場合・答え・解説文（幅の狭い縦長の画面では上下に並べる）
  const visual = h('div', { class: 'explain__visual' });
  const body = h('div', { class: 'explain__body' });
  const wrap = h('div', { class: 'explain' }, visual, body);
  body.append(h('p', { class: 'explain__question' }, renderQuestionText(question.question)));
  if (question.experimentConfig) body.append(renderExperiment(question, { size: 'sm' }));

  if (question.type === 'tree') {
    const items = createItemContext(question).itemsById;
    const cfg = question.treeConfig;
    const tree = createTreeFromOutcomes(getCorrectTreeOutcomes(question), cfg.depth);
    const { target, complement } = computeTreeOutcomeSets(question);
    const hasCondition = Boolean(question.condition);
    if (hasCondition) {
      // 反対の場合を使う問題では、図には反対の場合（オレンジ色）を示す
      const keys = new Set((isComplement ? complement : target).map(outcomeKey));
      tree.selectedOutcomeNodeIds = getCompletedOutcomes(tree).filter((o) => keys.has(outcomeKey(o.path))).map((o) => o.nodeId);
    }
    const figure = h('div', { class: ['explain__figure', 'explain__figure--tree', isComplement ? 'is-complement' : ''].join(' ') });
    const view = new TreeView(figure);
    wrap.zoomBar = addZoomableFigure(visual, figure, (zoom) => {
      view.render(tree, {
        items, treeConfig: cfg, ariaLabel: '正しい樹形図', mode: 'readonly', zoom,
      });
      return view.scale;
    });
    const outcomes = getCompletedOutcomes(tree);
    const targetKeys = new Set(target.map(outcomeKey));
    const complementKeys = new Set(complement.map(outcomeKey));
    body.append(h('div', { class: 'explain__label' }, isComplement
      ? `すべての場合（${question.totalCount}通り）：✓は求めたい場合、反は反対の場合（オレンジ色）`
      : (hasCondition ? `すべての場合（${question.totalCount}通り）と、条件に合う場合（✓）` : `すべての場合（${question.totalCount}通り）`)));
    body.append(h('ul', { class: 'outcome-chips' }, outcomes.map((o) => {
      const hit = hasCondition && targetKeys.has(outcomeKey(o.path));
      const opposite = isComplement && complementKeys.has(outcomeKey(o.path));
      return h('li', { class: ['outcome-chip', hit ? 'is-target' : '', opposite ? 'is-complement' : ''].join(' ') },
        hit ? '✓ ' : '', opposite ? '反 ' : '', formatOutcome(o.path, items, cfg.resultJoiner ?? ''));
    })));
  } else {
    const model = buildTableModel(question);
    const state = createTableState(model);
    const usesSelection = question.markCellsSkipped || question.steps.some((s) => [STEP_TYPES.SELECT_CELLS, STEP_TYPES.MARK_VALID_CELLS].includes(s.type));
    if (usesSelection) {
      let keys = question.condition ? model.targetOutcomeKeys : model.validOutcomeKeys;
      if (isComplement) keys = model.complementOutcomeKeys;
      for (const k of getCanonicalSelection(model, keys)) state.cells[k].isSelected = true;
    }
    const figure = h('div', { class: ['explain__figure', 'explain__figure--table', isComplement ? 'is-complement' : ''].join(' ') });
    const view = new TableView(figure);
    wrap.zoomBar = addZoomableFigure(visual, figure, (zoom) => {
      view.render(model, state, { mode: 'readonly', revealAll: true, zoom });
      return view.scale;
    });
    if (usesSelection) {
      visual.append(h('div', { class: 'explain__label' }, isComplement
        ? '✓（オレンジ色）は反対の場合のマス'
        : (question.condition ? '✓ は条件に合うマス' : '✓ は数えるマス')));
    }
  }

  // 答え：確率の問題は分数（0・1は整数）で表示する
  const correct = isProbability ? reduceFraction(question.targetCount, question.totalCount) : null;
  body.append(h('div', { class: 'explain__answer' },
    h('span', { class: 'explain__answer-label' }, '答え'),
    h('span', { class: 'explain__answer-value', dataset: { answer: correct ? `${correct.numerator}/${correct.denominator}` : String(answer) } },
      correct ? renderFraction(correct, { size: 'lg', integerWhenWhole: true }) : `${answer}${unit}`)));
  if (isProbability) body.append(buildProbabilityBlock(question));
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
  const body = buildExplanation(question);
  // 倍率ボタン（－・＋・全体）と「とじる」は「解説」の見出しと同じ行に置き、図と解説文の表示領域を広げる
  return screens.openModal({
    title: '解説',
    className: 'modal--wide modal--explain',
    body,
    headerContent: body.zoomBar ?? null,
    actionsInHeader: true,
    actions: [{
      label: 'とじる', variant: 'primary', sfx: 'cancel', onClick: (close) => close(),
    }],
  });
}
