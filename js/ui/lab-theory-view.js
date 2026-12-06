/**
 * 確率実験室「なぜこの確率になるの？」：理論上の確率を、既存の樹形図・表（読み取り専用）で説明する。
 * - コインは樹形図、サイコロ1個は樹形図、サイコロ2個は6×6の表（選んでいる分類で、マスに和・差・積・目の組を表示）
 * - 第7-B段階：玉（1個は樹形図、2個は表。戻さない：対角線×、同時：左下半分は数えない）、くじ（2人は表、1人・3人は樹形図）、
 *   じゃんけん（2人は3×3の表、3人は27通りの樹形図）、ルーレット（1台は区画図、2台は表）。同じ色の玉・区画も番号で区別して並べる
 * - Ver. 0.8.1 追加：コイン4枚は4段・16通りの樹形図。サイコロ3個（216通り）は、サイコロCの目ごとに A×B の6×6の表を6つ並べる（table-set。
 *   樹形図の上限27通り・2方向の表に収まらないため。マスには選んでいる分類の値を表示）
 * - 実験ごとの補足（くじ：前の人の結果で分けて数える、じゃんけん：あいこの2種類 など）を説明に加える
 * - 観察対象に合う経路・マスを青で強調。「少なくとも〜」は反対の場合（オレンジ）を使った求め方も示す
 * - 枝の追加・削除や正誤判定はしない。表示倍率（－・＋・全体）は既存の部品を使う（グラフの拡大とは別）
 */
import { h, clearElement } from '../utils/helpers.js';
import { TreeView } from '../builders/tree-renderer.js';
import { TableView } from '../builders/table-renderer.js';
import { buildTableModel, createTableState } from '../builders/table-builder.js';
import { createTreeFromOutcomes, getLeafNodes, getNodePath } from '../builders/tree-builder.js';
import { renderZoomControl, defaultZoom } from './zoom-control.js';
import { renderExpression, renderFraction, mathifyText } from './fraction-view.js';
import { theoryForDistribution, theoryForTarget } from '../lab/lab-theory.js';
import { renderWheelFigure } from '../lab/visuals/roulette-visual.js';
import { formatRatio } from '../lab/lab-stats.js';

const frac = (p) => ({ numerator: p.numerator, denominator: p.denominator, integer: p.denominator === 1 });

/** 理論の図の材料（問題データと同じ形）を作る：樹形図は経路、表は tableConfig */
export function theoryQuestion(session) {
  const fig = session.experiment.theoryFigure(session.config, session.observation.distributionId);
  if (fig.kind === 'wheel') return { kind: 'wheel', items: fig.items, note: fig.note ?? null };
  if (fig.kind === 'table-set') return { ...fig, note: fig.note ?? null };
  if (fig.kind === 'tree') {
    return {
      kind: 'tree',
      items: fig.items,
      note: fig.note ?? null,
      treeConfig: {
        depth: fig.levelLabels.length,
        levelLabels: fig.levelLabels,
        choicesByLevel: fig.levelLabels.map(() => fig.items.map((i) => String(i.id))),
        resultJoiner: fig.joiner,
        editMode: 'free',
      },
      paths: session.outcomes.map((o) => o.values.map(String)),
    };
  }
  return {
    kind: 'table',
    note: fig.note ?? null,
    question: {
      id: `${session.labId}-theory`,
      items: fig.items ?? [],
      tableConfig: {
        rows: fig.rows,
        columns: fig.columns,
        rowTitle: fig.rowTitle,
        columnTitle: fig.columnTitle,
        cellOperation: fig.cellOperation,
        showCellValues: true,
        invalidCellPolicy: fig.invalidCellPolicy ?? 'none',
        showInvalidCells: fig.invalidCellPolicy === 'diagonal',
        ...(fig.orderMatters === false ? { orderMatters: false, selectionRule: fig.selectionRule ?? 'upper-triangle' } : {}),
      },
    },
  };
}

/**
 * 3方向の場合を、3つ目の値（サイコロC）ごとの表に分けて並べる（読み取り専用）。
 * 強調するマスは、基本結果の値の並び（例：1,2,3）で決める
 */
export function renderTableSet(fig, keys) {
  return h('div', { class: 'lab-tset', dataset: { labTableSet: '' }, role: 'img', 'aria-label': `${fig.setTitle}の目ごとの${fig.rowTitle}と${fig.columnTitle}の表` },
    fig.sets.map((c) => h('table', { class: 'lab-tset__table', dataset: { labTableSetPart: String(c) } },
      h('caption', {}, `${fig.setTitle}が ${c}`),
      h('thead', {}, h('tr', {},
        h('th', { class: 'lab-tset__corner', scope: 'col' }, h('span', {}, `${fig.rowTitle.replace('サイコロ', '')}＼${fig.columnTitle.replace('サイコロ', '')}`)),
        fig.columns.map((b) => h('th', { scope: 'col' }, String(b))))),
      h('tbody', {}, fig.rows.map((a) => h('tr', {},
        h('th', { scope: 'row' }, String(a)),
        fig.columns.map((b) => {
          const values = [a, b, c];
          const on = keys.has(values.join(','));
          return h('td', { class: on ? 'is-match' : '', dataset: on ? { labTsetMatch: '' } : {} }, fig.cellText(values));
        })))))));
}

/** 基本結果の番号 → 樹形図の結果（葉）のノード */
function leafIdsFor(tree, outcomes, indices) {
  const wanted = new Set(indices.map((i) => outcomes[i].values.map(String).join(',')));
  return getLeafNodes(tree).filter((id) => wanted.has(getNodePath(tree, id).join(',')));
}

/**
 * 理論の説明を開く。開いた時点で理論値の表示を ON にする（理論値の確認を始める操作）。
 * @param {object} o { screens, session, onTheoryShown() }
 */
export function openTheoryView({ screens, session, onTheoryShown }) {
  session.showTheory = true;
  onTheoryShown?.();
  const target = session.target();
  const dist = session.distribution();
  const theory = theoryForTarget(session.outcomes, target);
  const material = theoryQuestion(session);
  let useComplement = false;
  let zoom = { ...defaultZoom(), fit: true };
  const viewport = h('div', { class: 'lab-theory__viewport work-viewport', tabindex: '-1', dataset: { labTheoryFigure: material.kind } });
  const figureWrap = h('div', { class: 'lab-theory__figure' }, viewport);
  const zoomBox = h('div', { class: 'lab-theory__zoom' });
  const explain = h('div', { class: 'lab-theory__explain' });
  const switcher = h('div', { class: 'lab-theory__switch' });
  let treeView = null;
  let tableView = null;

  const drawFigure = () => {
    const indices = useComplement ? theory.complement.indices : theory.matchedIndices;
    figureWrap.classList.toggle('is-complement', useComplement);
    if (material.kind === 'table-set') {
      const keys = new Set(indices.map((i) => session.outcomes[i].values.join(',')));
      viewport.replaceChildren(h('p', { class: 'lab-tset__legend' }, `表の見方：左に並ぶ数が${material.rowTitle}、上に並ぶ数が${material.columnTitle}の目。マスには「${material.cellLabel}」を書いたよ`), renderTableSet(material, keys));
      zoomBox.replaceChildren();
      return;
    }
    if (material.kind === 'wheel') {
      viewport.replaceChildren(renderWheelFigure(material.items, session.config.kind, indices.map((i) => session.outcomes[i].values[0])));
      zoomBox.replaceChildren();
      return;
    }
    if (material.kind === 'tree') {
      treeView ??= new TreeView(viewport);
      const tree = createTreeFromOutcomes(material.paths, material.treeConfig.depth, { fixed: false });
      tree.selectedOutcomeNodeIds = leafIdsFor(tree, session.outcomes, indices);
      treeView.render(tree, {
        items: Object.fromEntries(material.items.map((i) => [i.id, i])), treeConfig: material.treeConfig, mode: 'readonly', zoom, ariaLabel: 'すべての場合の樹形図',
      });
    } else {
      tableView ??= new TableView(viewport);
      const model = buildTableModel(material.question);
      const state = createTableState(model);
      const keys = new Set(indices.map((i) => session.outcomes[i].values.join(',')));
      for (const key of model.cellOrder) {
        if (keys.has(model.cells[key].outcome.join(','))) state.cells[key].isSelected = true;
      }
      tableView.render(model, state, { mode: 'readonly', showSelection: true, revealAll: true, zoom });
    }
    const scale = (treeView ?? tableView)?.scale ?? zoom.level;
    zoomBox.replaceChildren(renderZoomControl({ zoom, scale, onChange: (z) => { zoom = z; drawFigure(); } }));
  };

  const drawExplain = () => {
    const p = theory.probability;
    const total = session.outcomes.length;
    const rows = [
      h('p', {}, `すべての場合：${total}通り（どの場合も同じように起こる＝同様に確からしい）`),
    ];
    if (!useComplement) {
      rows.push(
        h('p', {}, `「${target.label}」になる場合：`, h('strong', { dataset: { labTheoryCount: '' } }, `${p.count}通り`), { wheel: '（強調した区画）', 'table-set': '（青のマス）' }[material.kind] ?? '（青で表示）'),
        h('p', { class: 'lab-theory__formula' }, '確率 ＝ ',
          renderExpression(p.count === p.numerator && total === p.denominator
            ? [frac({ numerator: p.count, denominator: total })]
            : [{ numerator: p.count, denominator: total }, '＝', frac(p)], { size: 'md' }),
          `（約${formatRatio(p.value)}）`),
      );
    } else {
      const c = theory.complement.probability;
      rows.push(
        h('p', {}, `反対の場合「${theory.complement.label}」：`, h('strong', {}, `${c.count}通り`), '（オレンジで表示）'),
        h('p', { class: 'lab-theory__formula' }, '反対の場合の確率 ＝ ', renderFraction(frac(c), { size: 'md', integerWhenWhole: true })),
        h('p', { class: 'lab-theory__formula' }, '求めたい確率 ＝ 1 − 反対の場合の確率 ＝ ',
          renderExpression(['1 −', frac(c), '＝', frac(p)], { size: 'md' })),
        h('p', { class: 'lab-theory__note' }, `直接数えても、${p.count}通り ÷ ${total}通りで同じ答えになるよ。`),
      );
    }
    // 実験ごとの補足（図の見方・場合の分け方）
    if (material.note) rows.push(h('p', { class: 'lab-theory__note', dataset: { labTheoryNote: '' } }, material.note));
    for (const line of target.notes?.(session.outcomes) ?? []) rows.push(h('p', { class: 'lab-theory__extra', dataset: { labTheoryExtra: '' } }, line));
    // 分類ごとの場合の数（棒グラフの理論値と、図の場合の数を結びつける）
    const cats = theoryForDistribution(session.outcomes, dist);
    rows.push(h('details', { class: 'lab-theory__dist', open: cats.length <= 12 },
      h('summary', {}, `「${dist.label}」ごとの場合の数と理論上の確率`),
      h('table', { class: 'lab-theory__table' },
        h('thead', {}, h('tr', {}, h('th', {}, dist.label), h('th', {}, '場合の数'), h('th', {}, '理論上の確率'))),
        h('tbody', {}, cats.map((cat) => h('tr', {},
          h('th', {}, cat.label),
          h('td', {}, `${cat.theory.count}通り`),
          h('td', {}, renderFraction(frac(cat.theory), { size: 'sm', integerWhenWhole: true }))))))));
    explain.replaceChildren(...rows);
    mathifyText(explain);
  };

  const drawSwitch = () => {
    clearElement(switcher);
    if (!theory.complement) return;
    const btn = (on, label) => h('button', {
      type: 'button',
      class: `btn btn--small ${useComplement === on ? 'btn--primary' : 'btn--secondary'}`,
      'aria-pressed': String(useComplement === on),
      dataset: { labTheoryMode: on ? 'complement' : 'direct', sfx: 'select' },
      onClick: () => {
        if (useComplement === on) return;
        useComplement = on;
        drawAll();
      },
    }, label);
    switcher.append(btn(false, '直接数える'), btn(true, '反対の場合を使う'));
  };

  const drawAll = () => {
    drawSwitch();
    drawExplain();
    drawFigure();
  };

  const body = h('div', { class: 'lab-theory', dataset: { labTheory: '' } },
    h('p', { class: 'lab-theory__lead' }, `「${target.label}」の確率を、${{ tree: '樹形図', table: '表', wheel: 'ルーレットの区画', 'table-set': '表' }[material.kind]}ですべての場合を整理して求めよう。`),
    switcher,
    h('div', { class: 'lab-theory__main' },
      h('div', { class: 'lab-theory__figure-col' }, zoomBox, figureWrap),
      explain));
  const modal = screens.openModal({
    title: 'なぜこの確率になるの？',
    className: 'modal--lab-theory',
    body,
    actionsInHeader: true,
    actions: [{ label: 'とじる', id: 'close-theory', sfx: 'cancel', onClick: (close) => close() }],
  });
  drawSwitch();
  drawExplain();
  // 大きさが決まってから図を描く（「全体」の倍率を求めるため）
  requestAnimationFrame(() => drawFigure());
  return modal;
}
