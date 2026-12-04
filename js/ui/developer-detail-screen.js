/**
 * 開発者確認画面：問題詳細（固定問題・自動生成問題・レッスン専用問題で共通）。
 *
 * 基本情報・問題文・図（出題時／完成／条件／反対の場合／ヒントの強調）・正解情報・学習ステップ・ヒントと解説・JSON を表示する。
 * 図・ヒント・解説・分数は、通常のプレイ画面・解説画面と同じ描画部品を読み取り専用で使う。
 * 問題オブジェクトは変更しない。ヒントを見ても使用回数・学習記録には反映しない（QuestionRun を使わずに表示する）。
 */
import {
  DIFFICULTIES, LEARNING_CONTENTS, MODES, learningContentOf,
} from '../config.js';
import { h, clearElement } from '../utils/helpers.js';
import { renderQuestionText } from '../utils/question-text.js';
import { createTreeFromOutcomes, createTreeFromSpec, getCompletedOutcomes } from '../builders/tree-builder.js';
import { TreeView, findNodesByPaths } from '../builders/tree-renderer.js';
import {
  buildTableModel, createTableState, findCellKeyByValues, getCanonicalSelection,
} from '../builders/table-builder.js';
import { TableView } from '../builders/table-renderer.js';
import { getCorrectTreeOutcomes, getOutcomeKeyFn } from '../core/answer-validator.js';
import { computeTreeOutcomeSets, createItemContext } from '../core/question-validator.js';
import { defaultZoom, renderZoomControl } from './zoom-control.js';
import { renderFraction, renderMathText } from './fraction-view.js';
import { renderExperiment } from './experiment-view.js';
import { renderHintCard } from './hint-manager.js';
import { openExplanation } from './explanation-view.js';
import {
  GRADE_LABELS, QUESTION_KINDS, answerInfo, gradesOf, itemsSummary, outcomeDetails, stepSummaries,
} from '../developer/developer-question-catalog.js';
import { copyWithToast, downloadText, safeFileName } from '../developer/developer-io.js';
import { checkQuestion } from '../developer/developer-validator.js';

export const FIGURE_MODES = Object.freeze({
  initial: '出題時の状態',
  complete: '完成状態',
  target: '条件に合う場合',
  complement: '反対の場合',
  hint: 'ヒントの強調',
});

/** ヒントの強調（経路・マス）がある一覧 */
function highlightHints(q) {
  const list = [];
  q.steps.forEach((step, si) => (step.hints ?? []).forEach((hint, hi) => {
    if (hint.highlightPaths?.length || hint.highlightCells?.length) list.push({ si, hi, hint, label: `STEP ${si + 1} ヒント${hi + 1}` });
  }));
  return list;
}

/** 表示できる図のモード（該当しないものは出さない） */
export function figureModes(q) {
  const modes = ['initial', 'complete'];
  if (q.condition) modes.push('target');
  if (q.complementCondition) modes.push('complement');
  if (highlightHints(q).length) modes.push('hint');
  return modes;
}

/**
 * 図を描く（読み取り専用。問題データ・プレイの状態は変更しない）。
 * @returns {number} 表示した倍率
 */
function drawFigure(figure, q, mode, zoom, hintIndex) {
  const hints = highlightHints(q);
  const hint = mode === 'hint' ? hints[hintIndex] ?? hints[0] : null;
  figure.classList.toggle('is-complement', mode === 'complement');
  if (q.type === 'tree') {
    const cfg = q.treeConfig;
    const items = createItemContext(q).itemsById;
    const tree = mode === 'initial'
      ? createTreeFromSpec(cfg.initialTree, cfg.depth)
      : createTreeFromOutcomes(getCorrectTreeOutcomes(q), cfg.depth);
    if (mode === 'target' || mode === 'complement') {
      const sets = computeTreeOutcomeSets(q);
      const keyOf = getOutcomeKeyFn(q);
      const keys = new Set((mode === 'target' ? sets.target : sets.complement).map(keyOf));
      tree.selectedOutcomeNodeIds = getCompletedOutcomes(tree).filter((o) => keys.has(keyOf(o.path))).map((o) => o.nodeId);
    }
    const view = figure.__view ?? new TreeView(figure);
    figure.__view = view;
    view.render(tree, {
      items,
      treeConfig: cfg,
      mode: 'readonly',
      zoom,
      hintNodeIds: new Set(hint ? findNodesByPaths(tree, hint.hint.highlightPaths ?? []) : []),
      ariaLabel: `${FIGURE_MODES[mode]}の樹形図`,
    });
    return view.scale;
  }
  const model = buildTableModel(q);
  const state = createTableState(model);
  if (mode === 'target' || mode === 'complement') {
    const keys = mode === 'target' ? model.targetOutcomeKeys : model.complementOutcomeKeys;
    for (const k of getCanonicalSelection(model, keys)) state.cells[k].isSelected = true;
  }
  const view = figure.__view ?? new TableView(figure);
  figure.__view = view;
  view.render(model, state, {
    mode: 'readonly',
    revealAll: mode !== 'initial',
    showSelection: true,
    zoom,
    hintCellKeys: new Set(hint ? (hint.hint.highlightCells ?? []).map(([r, c]) => findCellKeyByValues(model, r, c)).filter(Boolean) : []),
  });
  return view.scale;
}

const dl = (rows) => h('dl', { class: 'dev-dl' }, rows.filter((r) => r && r[1] !== null && r[1] !== undefined && r[1] !== '')
  .map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));

const fracView = (f) => renderFraction(f, { size: 'sm', integerWhenWhole: true });
/** 約分前の分数（0・1 にしない） */
const rawFrac = (f) => h('span', { class: 'dev-raw-frac' }, renderFraction(f, { size: 'sm', integerWhenWhole: false }), h('span', { class: 'dev-mono' }, ` (${f.numerator}/${f.denominator})`));

/** 正解・解説をコピーするときのテキスト */
export function answerText(q) {
  const a = answerInfo(q);
  const lines = [`問題ID: ${q.id}`, `問題文: ${q.question}`, `すべての場合の数: ${a.totalCount}${a.unit}`];
  if (a.targetCount !== null) lines.push(`条件に合う場合の数: ${a.targetCount}${a.unit}`);
  if (a.complementCount !== null) lines.push(`反対の場合の数: ${a.complementCount}${a.unit}`);
  if (a.probabilityRaw) lines.push(`確率（約分前）: ${a.probabilityRaw.numerator}/${a.probabilityRaw.denominator}`);
  if (a.probability) lines.push(`確率（約分後）: ${a.finalText}`);
  if (a.complementRaw) lines.push(`反対の場合の確率: ${a.complementRaw.numerator}/${a.complementRaw.denominator}`);
  lines.push(`最終的な正解: ${a.finalText}`);
  lines.push(`解説: ${q.explanation ?? ''}`);
  return lines.join('\n');
}

/**
 * @param {HTMLElement} el
 * @param {object} o { entry, nav: { list, index }, categories, lessonUsage, onBack, onTry(startStep), onOpen(entry), screens, version }
 */
export function renderDeveloperDetail(el, o) {
  const { entry } = o;
  const q = entry.question;
  const a = answerInfo(q);
  const categories = o.categories;
  const groupId = entry.group ?? q.categoryGroup;
  const group = categories?.groups?.find((g) => g.id === groupId);
  const nav = o.nav ?? { list: [entry], index: 0 };
  const prev = nav.list[nav.index - 1] ?? null;
  const next = nav.list[nav.index + 1] ?? null;
  const steps = stepSummaries(q);
  const checks = checkQuestion(q, { categories, kind: entry.kind });

  // ---------------------------------------------------------------- 見出し
  const stepSelect = h('select', { class: 'dev-select', 'aria-label': '開始するステップ', dataset: { devField: 'start-step' } },
    steps.map((s) => h('option', { value: String(s.index) }, `STEP ${s.number} ${s.phase}：${s.typeLabel}`)));
  const header = h('header', { class: 'dev-header' },
    h('button', { type: 'button', class: 'btn btn--ghost btn--small', dataset: { action: 'dev-detail-back' }, onClick: o.onBack }, '‹ 一覧へ戻る'),
    h('h1', { class: 'dev-header__title', 'data-autofocus': '' }, '問題詳細'),
    h('span', { class: 'dev-badge' }, 'DEV MODE'),
    h('span', { class: 'dev-header__ver' }, `Ver. ${o.version}`));
  const navBar = h('div', { class: 'dev-detail__nav' },
    h('button', {
      type: 'button', class: 'btn btn--secondary btn--small', disabled: !prev, dataset: { action: 'dev-prev' }, onClick: () => prev && o.onOpen(prev, nav.index - 1),
    }, '‹ 前の問題'),
    h('span', { class: 'dev-detail__pos' }, `${nav.index + 1} / ${nav.list.length}`),
    h('button', {
      type: 'button', class: 'btn btn--secondary btn--small', disabled: !next, dataset: { action: 'dev-next' }, onClick: () => next && o.onOpen(next, nav.index + 1),
    }, '次の問題 ›'),
    h('span', { class: 'dev-detail__spacer' }),
    h('button', { type: 'button', class: 'btn btn--primary btn--small', dataset: { action: 'dev-try' }, onClick: () => o.onTry(0) }, '▶ 試し解き'),
    h('label', { class: 'dev-inline' }, stepSelect,
      h('button', {
        type: 'button', class: 'btn btn--secondary btn--small', dataset: { action: 'dev-try-step' }, onClick: () => o.onTry(Number(stepSelect.value)),
      }, 'このステップから')));

  // ---------------------------------------------------------------- 5-1 基本情報
  const basicRows = [
    ['問題ID', h('code', { class: 'dev-mono', dataset: { devQuestionId: q.id } }, q.id)],
    ['問題の種類', QUESTION_KINDS[entry.kind] ?? entry.kind],
    ['読み込み元', entry.file ?? null],
    ['学習コース', gradesOf(q).map((g) => GRADE_LABELS[g] ?? g).join('・')],
    ['学習内容', LEARNING_CONTENTS[learningContentOf(q)]?.label],
    ['出題形式', `${MODES[q.type]?.icon ?? ''} ${MODES[q.type]?.label ?? q.type}`],
    ['難易度', `${DIFFICULTIES[q.difficulty]?.stars ?? q.difficulty} ${DIFFICULTIES[q.difficulty]?.label ?? ''}`],
    ['大カテゴリ（categoryGroup）', `${group?.icon ?? ''} ${group?.label ?? groupId}（${groupId}）`],
    ['個別カテゴリ（category）', q.category ?? null],
    ['使用するカード・数字・人物など', itemsSummary(q)],
    ['比較問題', q.comparisonRole ? `${q.comparisonRole === 'ordered' ? '1/2 並べ方' : '2/2 組み合わせ方'}（${q.comparisonGroupId}）` : null],
  ];
  if (entry.kind === 'generated') {
    basicRows.push(
      ['テンプレートID', h('code', { class: 'dev-mono' }, q.templateId)],
      ['乱数シード', h('code', { class: 'dev-mono', dataset: { devSeed: String(entry.seed) } }, String(entry.seed))],
      ['生成パラメータ', h('code', { class: 'dev-mono dev-wrap' }, JSON.stringify(entry.reproduction ?? entry.condition))],
      ['シグネチャ', h('code', { class: 'dev-mono dev-wrap' }, q.signature)],
    );
  }
  if (o.lessonUsage?.length) basicRows.push(['使用しているレッスン', o.lessonUsage.join('、')]);
  const basic = card('基本情報', 'basic', dl(basicRows),
    entry.kind === 'generated' ? h('div', { class: 'dev-actions' },
      h('button', { type: 'button', class: 'btn btn--small btn--secondary', onClick: () => copyWithToast(String(entry.seed), 'シードをコピーしました') }, 'シードをコピー'),
      h('button', {
        type: 'button', class: 'btn btn--small btn--secondary', dataset: { action: 'dev-copy-condition' }, onClick: () => copyWithToast(JSON.stringify(entry.reproduction, null, 2), '生成条件をコピーしました'),
      }, '生成条件をコピー')) : null,
    checks.length ? h('ul', { class: 'dev-issues' }, checks.map((c) => h('li', { class: `dev-issue is-${c.level}` }, `${c.level === 'error' ? 'エラー' : '警告'}：${c.message}`))) : null);

  // ---------------------------------------------------------------- 5-2 問題文
  const statement = card('問題文', 'statement',
    h('p', { class: 'dev-statement', dataset: { devStatement: '' } }, renderQuestionText(q.question)),
    q.experimentConfig ? renderExperiment(q, { size: 'sm' }) : null);

  // ---------------------------------------------------------------- 5-3 図
  const modes = figureModes(q);
  const hints = highlightHints(q);
  let mode = 'complete';
  let hintIndex = 0;
  let zoom = defaultZoom();
  const figure = h('div', { class: `dev-figure dev-figure--${q.type}`, dataset: { devFigure: '' } });
  const zoomBar = h('div', { class: 'dev-figure__zoom' });
  const modeBar = h('div', { class: 'dev-seg', role: 'group', 'aria-label': '図の表示' });
  const hintSelect = hints.length ? h('select', {
    class: 'dev-select', 'aria-label': '強調するヒント', hidden: true, onChange: (e) => { hintIndex = Number(e.target.value); draw(); },
  }, hints.map((x, i) => h('option', { value: String(i) }, x.label))) : null;
  const draw = () => {
    const scale = drawFigure(figure, q, mode, zoom, hintIndex);
    clearElement(zoomBar);
    zoomBar.append(renderZoomControl({ zoom, scale, onChange: (z) => { zoom = z; draw(); } }));
    for (const b of modeBar.querySelectorAll('button')) {
      const on = b.dataset.mode === mode;
      b.classList.toggle('btn--primary', on);
      b.classList.toggle('btn--secondary', !on);
      b.setAttribute('aria-pressed', String(on));
    }
    if (hintSelect) hintSelect.hidden = mode !== 'hint';
    figure.dataset.devFigure = mode;
  };
  modeBar.append(...modes.map((m) => h('button', {
    type: 'button', class: 'btn btn--small btn--secondary', dataset: { mode: m, action: `dev-figure-${m}` }, onClick: () => { mode = m; draw(); },
  }, FIGURE_MODES[m])));
  const figureCard = card('初期状態と完成状態', 'figure',
    h('div', { class: 'dev-figure__bar' }, modeBar, hintSelect, zoomBar), figure);

  // ---------------------------------------------------------------- 5-4 正解情報
  const unit = a.unit;
  const answerRows = [
    ['すべての場合の数', `${a.totalCount}${unit}`],
    ['条件に合う場合の数', a.targetCount === null ? null : `${a.targetCount}${unit}`],
    ['確率（約分前）', a.probabilityRaw ? rawFrac(a.probabilityRaw) : null],
    ['確率（約分後）', a.probability ? fracView(a.probability) : null],
    ['反対の場合の数', a.complementCount === null ? null : `${a.complementCount}${unit}`],
    ['反対の場合の確率', a.complementRaw ? rawFrac(a.complementRaw) : null],
    ['最終的な正解', h('strong', { dataset: { devAnswer: a.finalText } }, a.finalProbability ? fracView(a.finalProbability) : a.finalText)],
  ];
  const od = outcomeDetails(q);
  let showIds = false;
  const outcomeBox = h('div', { class: 'dev-outcomes' });
  const drawOutcomes = () => {
    clearElement(outcomeBox);
    const list = (title, items, cls = '') => (items.length ? h('details', { class: 'dev-details' },
      h('summary', {}, `${title}（${items.length}）`),
      h('ul', { class: `dev-chips ${cls}` }, items.map((x) => h('li', { class: 'dev-chip' },
        x.label, showIds ? h('code', { class: 'dev-mono dev-chip__id' }, ` ${JSON.stringify(x.ids)}`) : null,
        x.reason ? h('span', { class: 'dev-chip__reason' }, `：${x.reason}`) : null)))) : null);
    outcomeBox.append(...[
      list(q.type === 'tree' ? 'すべての正しい経路' : 'すべての正しいマス（場合）', od.all),
      list('条件に合う経路・マス', od.target, 'is-target'),
      list('反対の場合の経路・マス', od.complement, 'is-complement'),
      list('無効なマスとその理由', od.invalid),
      list('重複するマス（順番を区別しない）', od.duplicates),
    ].filter(Boolean));
  };
  drawOutcomes();
  const answer = card('正解情報', 'answer', dl(answerRows),
    dl([['順番を区別するか', od.orderMatters ? '区別する' : '区別しない'], ['同じものを再使用できるか', od.reuse ? 'できる' : 'できない']]),
    h('label', { class: 'dev-check' }, h('input', {
      type: 'checkbox', onChange: (e) => { showIds = e.target.checked; drawOutcomes(); },
    }), ' 内部IDも表示する'),
    outcomeBox);

  // ---------------------------------------------------------------- 5-5 学習ステップ
  const stepCard = card('学習ステップ', 'steps', h('ol', { class: 'dev-steps' }, steps.map((s) => h('li', { class: 'dev-step', dataset: { devStep: String(s.number) } },
    h('div', { class: 'dev-step__head' }, h('strong', {}, `STEP ${s.number}`), ` ${s.phase}：${s.typeLabel}`, h('code', { class: 'dev-mono dev-step__type' }, s.type)),
    dl([
      ['操作指示', s.instruction],
      ['正解となる値・状態', s.expected],
      ['対象', s.target],
      ['ヒント', s.hints.length ? `${s.hints.length}段階` : 'なし'],
    ])))));

  // ---------------------------------------------------------------- 5-6 ヒント・解説
  const itemsById = createItemContext(q).itemsById;
  const hintCard = card('ヒント・解説', 'hints',
    h('p', { class: 'dev-note' }, 'ヒントを見ても、ヒントの使用回数・学習記録には反映されません。強調する経路・マスは「初期状態と完成状態」の「ヒントの強調」でも確認できます。'),
    steps.map((s) => h('div', { class: 'dev-hintset' },
      h('div', { class: 'dev-hintset__title' }, `STEP ${s.number} ${s.phase}：${s.typeLabel}`),
      s.hints.length ? renderHintCard({
        hints: s.hints, total: s.hints.length, itemsById, treeConfig: q.treeConfig, onNext: () => {}, onClose: () => {},
      }) : h('p', { class: 'dev-note' }, 'ヒントはありません'),
      s.hints.some((x) => x.highlightCells?.length) ? h('p', { class: 'dev-note' }, `強調するマス：${s.hints.flatMap((x) => x.highlightCells ?? []).map((c) => JSON.stringify(c)).join(' ')}`) : null)),
    h('div', { class: 'dev-sub' }, '正解表示'),
    h('p', {}, `最終的な正解：${a.finalText}`),
    h('div', { class: 'dev-sub' }, '最終解説（データの文字列）'),
    h('p', { class: 'dev-explain-text' }, renderMathText(q.explanation ?? '（なし）')),
    h('div', { class: 'dev-actions' },
      h('button', {
        type: 'button', class: 'btn btn--small btn--primary', dataset: { action: 'dev-explain' }, onClick: () => openExplanation(o.screens, q),
      }, '📖 生徒向けの解説画面で見る')));

  // ---------------------------------------------------------------- 5-7 JSON
  const json = JSON.stringify(q, null, 2);
  const pre = h('pre', { class: 'dev-json', tabindex: '0', hidden: true, dataset: { devJson: '' } }, json);
  const jsonToggle = h('button', {
    type: 'button', class: 'btn btn--small btn--secondary', 'aria-expanded': 'false', dataset: { action: 'dev-json-toggle' },
    onClick: () => {
      pre.hidden = !pre.hidden;
      jsonToggle.setAttribute('aria-expanded', String(!pre.hidden));
      jsonToggle.textContent = pre.hidden ? 'JSONを表示' : 'JSONを隠す';
    },
  }, 'JSONを表示');
  const jsonCard = card('問題データ（JSON・読み取り専用）', 'json',
    h('div', { class: 'dev-actions' },
      jsonToggle,
      h('button', { type: 'button', class: 'btn btn--small btn--secondary', dataset: { action: 'dev-copy-json' }, onClick: () => copyWithToast(json, 'JSONをコピーしました') }, 'JSONをコピー'),
      h('button', { type: 'button', class: 'btn btn--small btn--secondary', onClick: () => copyWithToast(q.question, '問題文をコピーしました') }, '問題文をコピー'),
      h('button', { type: 'button', class: 'btn btn--small btn--secondary', onClick: () => copyWithToast(answerText(q), '正解・解説をコピーしました') }, '正解・解説をコピー'),
      h('button', {
        type: 'button', class: 'btn btn--small btn--secondary', dataset: { action: 'dev-save-json' },
        onClick: () => downloadText(`${safeFileName(q.id)}${entry.seed !== undefined ? `-seed${entry.seed}` : ''}.json`, json),
      }, 'JSONファイルを保存')),
    pre);

  el.append(h('div', { class: 'dev dev--detail' },
    header,
    h('main', { class: 'dev-main' },
      navBar,
      h('div', { class: 'dev-detail__grid' },
        h('div', { class: 'dev-detail__col' }, basic, statement, answer, stepCard),
        h('div', { class: 'dev-detail__col' }, figureCard, hintCard, jsonCard)))));
  // 図の大きさ（「全体」の倍率）を正しく測るため、画面に置かれてから描く
  queueMicrotask(draw);
}

function card(title, id, ...children) {
  return h('section', { class: 'dev-card', dataset: { devSection: id }, 'aria-label': title },
    h('h2', { class: 'dev-card__title' }, title), ...children);
}
