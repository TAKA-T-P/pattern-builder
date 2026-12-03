/**
 * レッスンの図解（共通部品）。SVG・CSS・JavaScript だけで描く（外部のライブラリは使わない）。
 *
 * 図解は「フレーム」（段階）の並びで、「次を表示」「最後まで表示」「もう一度見る」で切り替える（lesson-screen.js）。
 * 一度にすべてを表示せず、考え方の順に少しずつ表示する。新しく出てきた部分は短いアニメーションで示す
 * （prefers-reduced-motion のときはアニメーションしない：css/lesson.css）。
 *
 * 図解の種類（visual.type）
 *   items        … 選ぶもの（パン・飲み物など）の一覧
 *   tree         … 樹形図（既存の TreeView を読み取り専用で使う。枝が順番に増える様子）
 *   table        … 表（既存の TableView を読み取り専用で使う。行・列・マスの強調）
 *   tree-table   … 樹形図と表の対応（一方の結果をタップすると、もう一方の同じ結果が光る）
 *   pair         … 2つの選び方の比較（AB と BA）
 *   cards        … 結果のカード（サイコロの目など）
 *   fraction     … 分母・分子の意味
 *   bag          … 袋と玉（取り出す・戻す）
 *   numberline   … 確率の数直線（0〜1）
 *   roulette     … ルーレット（既存のルーレットの図を使う）
 *   expression   … 分数の式（約分・1から引く）
 *   complement   … 求めたい場合と反対の場合
 *   tree-compare … 2つの樹形図の比較（画面の幅が狭いときはタブで切り替え）
 *
 * renderVisual は { el, frameCount, setFrame(index), destroy() } を返す。タイマーや監視は destroy で止める。
 */
import { TreeView } from '../builders/tree-renderer.js';
import { TableView } from '../builders/table-renderer.js';
import { buildTableModel, createTableState, findCellKeyByValues } from '../builders/table-builder.js';
import { createTreeFromOutcomes, getNodePath, traverse, addNode } from '../builders/tree-builder.js';
import { renderExperiment } from '../ui/experiment-view.js';
import { renderExpression, renderFraction, renderMathText } from '../ui/fraction-view.js';
import { h, s as svg, clearElement } from '../utils/helpers.js';
import { findAllNodesByPath, findNodeByPath, goalPaths } from './lesson-goals.js';
import { sfx } from '../audio/sound-manager.js';

const FIT = Object.freeze({ level: 1, fit: true });

function itemsById(question) {
  return Object.fromEntries((question.items ?? []).map((i) => [i.id, i]));
}

function frameList(visual) {
  return visual.frames?.length ? visual.frames : [{}];
}

/** 大きさが変わったら描き直す（画面の向き・ウィンドウの大きさの変更） */
function observeResize(el, redraw) {
  if (typeof ResizeObserver === 'undefined') return () => {};
  let last = null;
  const ro = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    const k = `${Math.round(width)}x${Math.round(height)}`;
    if (last !== null && k !== last) redraw();
    last = k;
  });
  ro.observe(el);
  return () => ro.disconnect();
}

/** 画面に置かれてから描画する（「全体」の倍率を、実際の大きさで計算するため） */
function afterMount(fn) {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => fn());
  else queueMicrotask(fn);
}

// ---------------------------------------------------------------- 選ぶものの一覧
function itemsVisual(visual) {
  const el = h('div', { class: `lv-items${visual.style === 'card' ? ' lv-items--card' : ''}` },
    visual.groups.map((g) => h('div', { class: 'lv-items__group' },
      h('div', { class: 'lv-items__label' }, g.label),
      h('div', { class: 'lv-items__list' }, g.items.map((label, i) => h('span', { class: 'lv-chip lv-pop', style: { animationDelay: `${i * 60}ms` } }, label))))));
  return { el, frameCount: 1, setFrame() {} };
}

// ---------------------------------------------------------------- 樹形図
/** フレームの経路（'all' と、わざと重複させた枝 extra）から樹形図を作る */
export function treeForFrame(question, frame) {
  const paths = goalPaths(frame.paths ?? 'all', question);
  const tree = createTreeFromOutcomes(paths, question.treeConfig.depth);
  for (const path of frame.extra ?? []) {
    const parentId = findNodeByPath(tree, path.slice(0, -1));
    if (parentId) addNode(tree, parentId, path[path.length - 1]);
  }
  tree.selectedOutcomeNodeIds = (frame.select ?? []).map((p) => findNodeByPath(tree, p)).filter(Boolean);
  return tree;
}

function hintIds(tree, paths) {
  const set = new Set();
  for (const p of paths ?? []) for (const id of findAllNodesByPath(tree, p)) set.add(id);
  return set;
}

function pathKeys(tree) {
  return new Map(traverse(tree).slice(1).map((id) => [id, JSON.stringify(getNodePath(tree, id))]));
}

function treeVisual(visual, ctx) {
  const question = ctx.questionsById.get(visual.question);
  const frames = frameList(visual);
  const viewport = h('div', { class: 'lv-tree__viewport work-viewport', tabindex: '-1' });
  const el = h('div', { class: 'lv-tree' }, viewport);
  const view = new TreeView(viewport);
  let index = 0;
  let prevKeys = new Set();
  const draw = (animate) => {
    const frame = frames[index];
    const tree = treeForFrame(question, frame);
    view.render(tree, {
      items: itemsById(question), treeConfig: question.treeConfig, mode: 'readonly', zoom: FIT,
      hintNodeIds: hintIds(tree, frame.hint), ariaLabel: '樹形図の図解',
    });
    const keys = pathKeys(tree);
    if (animate) {
      for (const [id, k] of keys) {
        if (prevKeys.has(k)) continue;
        viewport.querySelector(`[data-node="${id}"]`)?.classList.add('lv-new');
        viewport.querySelector(`[data-result="${id}"]`)?.classList.add('lv-new');
      }
    }
    prevKeys = new Set(keys.values());
  };
  const stop = observeResize(viewport, () => draw(false));
  return {
    el,
    frameCount: frames.length,
    setFrame(i) {
      const animate = i > index;
      if (i < index) prevKeys = new Set();
      index = i;
      afterMount(() => draw(animate));
    },
    destroy: stop,
  };
}

// ---------------------------------------------------------------- 表
function tableVisual(visual, ctx) {
  const question = ctx.questionsById.get(visual.question);
  const model = buildTableModel(question);
  const frames = frameList(visual);
  const viewport = h('div', { class: 'lv-table__viewport work-viewport', tabindex: '-1' });
  const el = h('div', { class: 'lv-table' }, viewport);
  const view = new TableView(viewport);
  let index = 0;
  const draw = () => {
    const frame = frames[index];
    const state = createTableState(model);
    const hint = new Set((frame.highlight ?? []).map(([r, c]) => findCellKeyByValues(model, r, c)).filter(Boolean));
    const rowIds = new Set(model.rows.filter((r) => (frame.rows ?? []).includes(r.value)).map((r) => r.id));
    for (const key of model.cellOrder) {
      const cell = model.cells[key];
      if (rowIds.has(cell.rowId)) hint.add(key);
      if ((frame.cols ?? []).includes(cell.columnValue) && !frame.highlight) hint.add(key);
    }
    for (const [r, c] of frame.select ?? []) {
      const k = findCellKeyByValues(model, r, c);
      if (k) state.cells[k].isSelected = true;
    }
    view.render(model, state, {
      mode: 'readonly', hintCellKeys: hint, focusRowIds: rowIds, showSelection: true, revealAll: Boolean(visual.reveal), zoom: { level: 1, fit: false },
    });
    // 列の見出しの強調
    for (const c of model.columns) {
      if ((frame.cols ?? []).includes(c.value)) viewport.querySelector(`[data-col-head="${c.id}"]`)?.classList.add('is-focus');
    }
  };
  const stop = observeResize(viewport, draw);
  return {
    el, frameCount: frames.length, setFrame(i) { index = i; afterMount(draw); }, destroy: stop,
  };
}

// ---------------------------------------------------------------- 樹形図と表の対応
function treeTableVisual(visual, ctx) {
  const treeQ = ctx.questionsById.get(visual.tree);
  const tableQ = ctx.questionsById.get(visual.table);
  const model = buildTableModel(tableQ);
  const outcomes = treeQ.correctOutcomes;
  const items = itemsById(treeQ);
  const joiner = treeQ.treeConfig.resultJoiner ?? '';
  const labelOf = (o) => o.map((id) => items[id]?.label ?? id).join(joiner);
  const treeVp = h('div', { class: 'lv-tree__viewport work-viewport' });
  const tableVp = h('div', { class: 'lv-table__viewport work-viewport' });
  const status = h('p', { class: 'lv-link__status', 'aria-live': 'polite' });
  const el = h('div', { class: 'lv-link' },
    h('div', { class: 'lv-link__panel' }, h('div', { class: 'lv-link__title' }, '樹形図'), treeVp),
    h('div', { class: 'lv-link__panel' }, h('div', { class: 'lv-link__title' }, '表'), tableVp),
    status);
  let selected = null; // 選んでいる結果の番号（null：なし、'all'：すべて）
  const treeView = new TreeView(treeVp, {
    onOutcomeTap: (id) => {
      const path = JSON.stringify(getNodePath(tree, id));
      selected = outcomes.findIndex((o) => JSON.stringify(o) === path);
      sfx('select');
      draw();
      ctx.onInteract?.();
    },
  });
  const tableView = new TableView(tableVp, {
    onCellTap: (key) => {
      const cell = model.cells[key];
      selected = outcomes.findIndex((o) => o[0] === cell.rowValue && o[1] === cell.columnValue);
      sfx('select');
      draw();
      ctx.onInteract?.();
    },
  });
  const tree = createTreeFromOutcomes(outcomes, treeQ.treeConfig.depth);
  const draw = () => {
    const list = selected === 'all' ? outcomes : (selected === null || selected < 0 ? [] : [outcomes[selected]]);
    tree.selectedOutcomeNodeIds = list.map((o) => findNodeByPath(tree, o)).filter(Boolean);
    treeView.render(tree, { items, treeConfig: treeQ.treeConfig, mode: 'select', zoom: FIT, ariaLabel: '樹形図' });
    const state = createTableState(model);
    for (const o of list) {
      const k = findCellKeyByValues(model, o[0], o[1]);
      if (k) state.cells[k].isSelected = true;
    }
    tableView.render(model, state, { mode: 'select', showSelection: true, revealAll: true, zoom: FIT });
    status.textContent = selected === 'all'
      ? `${outcomes.length}通りすべてが、樹形図の経路1本と表のマス1つに対応しているね。`
      : (list.length ? `「${labelOf(list[0])}」は、樹形図の経路1本と、表のマス1つに対応しているね。` : '樹形図の結果か、表のマスをタップしてみよう。');
  };
  const stops = [observeResize(treeVp, draw), observeResize(tableVp, draw)];
  // フレーム：0 … まだ選んでいない ／ 1〜n … 1つずつ対応を示す ／ 最後 … すべて
  const frameCount = outcomes.length + 2;
  return {
    el,
    frameCount,
    frameCaption: (i) => (i === frameCount - 1 ? `表でも樹形図でも、場合の数は同じ${outcomes.length}通り。どちらも、もれなく重なりなく整理できるね。` : null),
    setFrame(i) {
      if (i === 0) selected = null;
      else if (i <= outcomes.length) selected = i - 1;
      else selected = 'all';
      afterMount(draw);
    },
    destroy: () => stops.forEach((f) => f()),
  };
}

// ---------------------------------------------------------------- 2つの選び方の比較
function pairVisual(visual) {
  const box = (lines) => h('div', { class: 'lv-pair__box' }, lines.map((l) => h('div', { class: 'lv-pair__line' }, l)));
  const el = h('figure', { class: 'lv-pair' },
    h('div', { class: 'lv-pair__row' }, box(visual.left),
      h('div', { class: `lv-pair__rel lv-pop ${visual.relation === '＝' ? 'is-equal' : 'is-diff'}`, 'aria-label': visual.relation === '＝' ? '同じ' : 'ちがう' }, visual.relation),
      box(visual.right)),
    visual.caption ? h('figcaption', { class: 'lv-pair__caption' }, visual.caption) : null);
  return { el, frameCount: 1, setFrame() {} };
}

// ---------------------------------------------------------------- 結果のカード（サイコロの目など）
const PIPS = {
  1: [[50, 50]], 2: [[28, 28], [72, 72]], 3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]], 5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

export function dieFace(n, o = {}) {
  const el = svg('svg', { class: 'lv-die', viewBox: '0 0 100 100', role: 'img', 'aria-label': `サイコロの${n}の目` });
  el.append(svg('rect', { class: 'lv-die__body', x: 4, y: 4, width: 92, height: 92, rx: 18 }));
  for (const [x, y] of PIPS[n] ?? []) el.append(svg('circle', { class: `lv-die__pip${n === 1 && !o.plain ? ' is-red' : ''}`, cx: x, cy: y, r: n === 1 ? 12 : 9 }));
  return el;
}

function card(item, kind, cls) {
  const content = kind === 'dice' ? dieFace(Number(item.label ?? item)) : h('span', { class: 'lv-card__label' }, item.label ?? item);
  return h('div', { class: `lv-card ${cls}`, dataset: { cardId: item.id ?? item } }, content,
    cls.includes('is-target') ? h('span', { class: 'lv-card__mark', 'aria-hidden': 'true' }, '✓') : null,
    cls.includes('is-complement') ? h('span', { class: 'lv-card__mark is-complement', 'aria-hidden': 'true' }, '反') : null);
}

function cardsVisual(visual) {
  const frames = frameList(visual);
  const list = h('div', { class: 'lv-cards' });
  const el = h('div', { class: 'lv-cards-wrap' }, list);
  return {
    el,
    frameCount: frames.length,
    setFrame(i) {
      const f = frames[i];
      clearElement(list);
      visual.items.forEach((item) => {
        const id = item.id ?? item;
        const cls = [(f.highlight ?? []).includes(id) ? 'is-target lv-pop' : '', (f.complement ?? []).includes(id) ? 'is-complement lv-pop' : ''].join(' ');
        list.append(card(item, visual.kind, cls));
      });
    },
  };
}

// ---------------------------------------------------------------- 分母・分子の意味
function fractionVisual(visual) {
  const frames = frameList(visual);
  const target = new Set(visual.target);
  const total = visual.items.length;
  const count = visual.target.length;
  const cards = h('div', { class: 'lv-cards' });
  const allLabel = h('div', { class: 'lv-frac__bracket' });
  const fracBox = h('div', { class: 'lv-frac__result' });
  const el = h('div', { class: 'lv-frac' }, cards, allLabel, fracBox);
  const order = ['den', 'num', 'result'];
  return {
    el,
    frameCount: frames.length,
    setFrame(i) {
      const stage = order.indexOf(frames[i].show ?? 'result');
      clearElement(cards);
      visual.items.forEach((item) => {
        const id = item.id ?? item;
        const isT = target.has(id) && stage >= 1;
        cards.append(card(item, visual.kind, `${stage >= 0 ? 'is-all' : ''} ${isT ? 'is-target lv-pop' : ''}`));
      });
      clearElement(allLabel);
      allLabel.append(...[
        h('span', { class: 'lv-frac__tag is-den lv-pop' }, `すべての場合 ${total}通り → 分母`),
        stage >= 1 ? h('span', { class: 'lv-frac__tag is-num lv-pop' }, `条件に合う場合 ${count}通り → 分子`) : null,
      ].filter(Boolean));
      clearElement(fracBox);
      const f = h('span', { class: 'frac frac--lg lv-frac__fraction', role: 'img', 'aria-label': `${total}分の${stage >= 1 ? count : '？'}` },
        h('span', { class: `frac__num${stage >= 1 ? ' is-on lv-pop' : ''}`, 'aria-hidden': 'true' }, stage >= 1 ? String(count) : '？'),
        h('span', { class: 'frac__bar', 'aria-hidden': 'true' }),
        h('span', { class: 'frac__den is-on', 'aria-hidden': 'true' }, String(total)));
      fracBox.append(h('span', { class: 'lv-frac__label' }, '確率 ＝'), f);
      if (stage >= 2) fracBox.append(h('span', { class: 'lv-frac__formula lv-pop' }, '条件に合う場合の数 ÷ すべての場合の数'));
    },
  };
}

// ---------------------------------------------------------------- 袋と玉
function bagVisual(visual, ctx) {
  const frames = frameList(visual);
  const bag = h('div', { class: 'exp__bag lv-bag__bag' });
  const outside = h('div', { class: 'lv-bag__out', 'aria-label': '取り出した玉' });
  const el = h('div', { class: 'lv-bag' },
    h('div', { class: 'lv-bag__area' }, h('div', { class: 'lv-bag__title' }, '袋の中'), bag),
    h('div', { class: 'lv-bag__area' }, h('div', { class: 'lv-bag__title' }, '取り出した玉'), outside));
  let index = 0;
  const ball = (item, f, place) => {
    const numbered = f.numbered ?? visual.numbered ?? true;
    const label = numbered ? item.label : (item.name ?? item.label);
    const tappable = place === 'in' && f.tap === item.id;
    const cls = ['exp__ball', 'lv-ball',
      (f.highlight ?? []).includes(item.id) ? 'is-target' : '',
      place === 'in' && f.highlightInside ? 'is-target' : '',
      tappable ? 'is-tap guide-target' : '',
      (f.returned ?? []).includes(item.id) ? 'lv-return' : '',
      place === 'out' ? 'lv-take' : ''].join(' ');
    const attrs = {
      class: cls, style: { '--ball': item.color ?? '#94A3B8', '--ball-text': item.textColor ?? '#fff' },
    };
    if (tappable) {
      return h('button', {
        ...attrs, type: 'button', 'aria-label': `${item.label}を取り出す`, dataset: { bagBall: item.id, sfx: 'select' },
        onClick: () => ctx.requestNext?.(),
      }, label);
    }
    return h('span', { ...attrs, 'aria-label': label, dataset: { bagBall: item.id } }, label);
  };
  return {
    el,
    frameCount: frames.length,
    // tap のフレームでは、玉をタップすると次のフレームに進む（「次を表示」でも進める）
    waitsForTap: (i) => Boolean(frames[i]?.tap),
    setFrame(i) {
      index = i;
      const f = frames[index];
      const out = new Set(f.outside ?? []);
      clearElement(bag);
      clearElement(outside);
      for (const item of visual.items) {
        if (out.has(item.id)) outside.append(ball(item, f, 'out'));
        else bag.append(ball(item, f, 'in'));
      }
      if (!out.size) outside.append(h('span', { class: 'lv-bag__empty' }, 'まだないよ'));
      el.setAttribute('aria-label', `袋の中の玉：${visual.items.filter((x) => !out.has(x.id)).map((x) => x.label).join('、')}`);
    },
  };
}

// ---------------------------------------------------------------- 確率の数直線
function numberLineVisual(visual) {
  const W = 320;
  const pad = 24;
  const x = (v) => pad + ((W - pad * 2) * v[0]) / v[1];
  const el = svg('svg', { class: 'lv-line', viewBox: `0 0 ${W} 96`, role: 'img', 'aria-label': '確率の大きさを表す数直線（0から1まで）' });
  el.append(svg('line', { class: 'lv-line__axis', x1: pad, y1: 50, x2: W - pad, y2: 50 }));
  el.append(svg('rect', { class: 'lv-line__band', x: pad, y: 44, width: W - pad * 2, height: 12, rx: 6 }));
  visual.marks.forEach((m, i) => {
    const g = svg('g', { class: 'lv-line__mark lv-new', style: `animation-delay:${i * 90}ms` });
    g.append(svg('line', { x1: x(m.value), y1: 38, x2: x(m.value), y2: 62 }));
    const frac = /^(\d+)\/(\d+)$/.exec(m.label);
    if (frac) {
      // 分数の目盛りは縦型（分子・横線・分母）で書く
      const cx = x(m.value);
      const num = svg('text', { class: 'lv-line__label lv-line__label--frac', x: cx, y: 13, 'text-anchor': 'middle' });
      num.textContent = frac[1];
      const den = svg('text', { class: 'lv-line__label lv-line__label--frac', x: cx, y: 31, 'text-anchor': 'middle' });
      den.textContent = frac[2];
      const w = Math.max(frac[1].length, frac[2].length) * 7 + 6;
      g.append(num, svg('line', { class: 'lv-line__frac-bar', x1: cx - w / 2, y1: 18, x2: cx + w / 2, y2: 18 }), den);
    } else {
      const t = svg('text', { class: 'lv-line__label', x: x(m.value), y: 30, 'text-anchor': 'middle' });
      t.textContent = m.label;
      g.append(t);
    }
    el.append(g);
  });
  const t1 = svg('text', { class: 'lv-line__hint', x: pad, y: 84 });
  t1.textContent = '← 起こりにくい';
  const t2 = svg('text', { class: 'lv-line__hint', x: W - pad, y: 84, 'text-anchor': 'end' });
  t2.textContent = '起こりやすい →';
  el.append(t1, t2);
  const legend = h('ul', { class: 'lv-line__legend' }, visual.marks.filter((m) => m.note).map((m) => h('li', {}, h('strong', {}, renderMathText(m.label)), `：${m.note}`)));
  return { el: h('div', { class: 'lv-linebox' }, el, legend), frameCount: 1, setFrame() {} };
}

// ---------------------------------------------------------------- ルーレット（既存の図を使う）
function rouletteVisual(visual) {
  const frames = frameList(visual);
  const holder = h('div', { class: 'lv-roulette' });
  const counts = h('ul', { class: 'lv-roulette__counts' });
  const el = h('div', { class: 'lv-roulette-wrap' }, holder, counts);
  const groups = [...new Set(visual.items.map((i) => i.group))];
  const groupName = (g) => visual.items.find((i) => i.group === g)?.label.replace(/[①-⑨]/g, '') ?? g;
  return {
    el,
    frameCount: frames.length,
    setFrame(i) {
      const f = frames[i];
      clearElement(holder);
      const fig = renderExperiment({
        items: visual.items,
        experimentConfig: { kind: 'roulette', wheels: [{ name: null, itemIds: visual.items.map((x) => x.id) }] },
      }, { size: 'md' });
      // 区画の順に path・ラベルが並んでいるので、強調する色以外を薄くする
      const paths = [...fig.querySelectorAll('path:not(.exp__needle)')];
      const labels = [...fig.querySelectorAll('.exp__wheel-label')];
      visual.items.forEach((item, k) => {
        const dim = f.highlightGroup && item.group !== f.highlightGroup;
        paths[k]?.classList.toggle('lv-dim', Boolean(dim));
        labels[k]?.classList.toggle('lv-dim', Boolean(dim));
      });
      holder.append(fig);
      clearElement(counts);
      for (const g of groups) {
        const n = visual.items.filter((x) => x.group === g).length;
        counts.append(h('li', { class: `lv-roulette__count${f.highlightGroup === g ? ' is-on lv-pop' : ''}` },
          h('span', { class: 'lv-roulette__swatch', style: { background: visual.items.find((x) => x.group === g).color } }),
          `${groupName(g)}：${n}区画`));
      }
    },
  };
}

// ---------------------------------------------------------------- 分数の式
function expressionVisual(visual) {
  const frames = frameList(visual);
  const box = h('div', { class: 'lv-expr' });
  return {
    el: box,
    frameCount: frames.length,
    setFrame(i) {
      clearElement(box);
      box.append(h('div', { class: 'lv-expr__line lv-pop' }, renderExpression(frames[i].parts ?? [], { size: 'lg' })));
    },
  };
}

// ---------------------------------------------------------------- 求めたい場合と反対の場合
function complementVisual(visual, ctx) {
  const q = ctx.questionsById.get(visual.question);
  const items = itemsById(q);
  const joiner = q.treeConfig?.resultJoiner ?? '';
  const label = (o) => o.map((id) => items[id]?.label ?? id).join(joiner);
  const targetKeys = new Set((q.targetOutcomes ?? []).map((o) => JSON.stringify(o)));
  const complementKeys = new Set((q.complementOutcomes ?? []).map((o) => JSON.stringify(o)));
  const frames = frameList(visual);
  const cards = h('div', { class: 'lv-cards lv-cards--outcomes' });
  const legend = h('div', { class: 'lv-comp__legend' },
    h('span', { class: 'lv-comp__key is-target' }, `✓ 求めたい場合 ${targetKeys.size}通り`),
    h('span', { class: 'lv-comp__key is-complement' }, `反 反対の場合 ${complementKeys.size}通り`));
  const expr = h('div', { class: 'lv-expr' });
  const el = h('div', { class: 'lv-comp' }, cards, legend, expr);
  return {
    el,
    frameCount: frames.length,
    setFrame(i) {
      clearElement(cards);
      for (const o of q.correctOutcomes) {
        const k = JSON.stringify(o);
        const cls = targetKeys.has(k) ? 'is-target' : complementKeys.has(k) ? 'is-complement' : '';
        cards.append(card({ id: k, label: label(o) }, 'plain', cls));
      }
      clearElement(expr);
      if (frames[i].parts) expr.append(h('div', { class: 'lv-expr__line lv-pop' }, renderExpression(frames[i].parts, { size: 'lg' })));
    },
  };
}

// ---------------------------------------------------------------- 2つの樹形図の比較
function treeCompareVisual(visual, ctx) {
  let active = 0;
  const tabs = h('div', { class: 'lv-compare__tabs', role: 'tablist' });
  const panels = visual.panels.map((p) => {
    const q = ctx.questionsById.get(p.question);
    const viewport = h('div', { class: 'lv-tree__viewport work-viewport' });
    const view = new TreeView(viewport);
    const tree = createTreeFromOutcomes(q.correctOutcomes, q.treeConfig.depth);
    const hint = new Set();
    for (const path of p.hint ?? []) for (const id of findAllNodesByPath(tree, path)) if (getNodePath(tree, id).length === path.length) hint.add(id);
    const draw = () => view.render(tree, {
      items: itemsById(q), treeConfig: q.treeConfig, mode: 'readonly', zoom: FIT, hintNodeIds: hint, ariaLabel: p.title,
    });
    const el = h('section', { class: 'lv-compare__panel', 'aria-label': p.title }, h('div', { class: 'lv-link__title' }, p.title), viewport);
    return { el, viewport, draw };
  });
  const el = h('div', { class: 'lv-compare' }, tabs, h('div', { class: 'lv-compare__panels' }, panels.map((p) => p.el)));
  const renderTabs = () => {
    clearElement(tabs);
    visual.panels.forEach((p, i) => tabs.append(h('button', {
      type: 'button', role: 'tab', class: `btn btn--small ${i === active ? 'btn--primary' : 'btn--secondary'}`,
      'aria-selected': String(i === active), dataset: { compareTab: String(i) },
      onClick: () => { active = i; renderTabs(); afterMount(drawAll); },
    }, p.title)));
    panels.forEach((p, i) => p.el.classList.toggle('is-active', i === active));
  };
  const drawAll = () => panels.forEach((p) => p.draw());
  const stops = panels.map((p) => observeResize(p.viewport, p.draw));
  renderTabs();
  return {
    el, frameCount: 1, setFrame() { afterMount(drawAll); }, destroy: () => stops.forEach((f) => f()),
  };
}

const RENDERERS = {
  items: itemsVisual,
  tree: treeVisual,
  table: tableVisual,
  'tree-table': treeTableVisual,
  pair: pairVisual,
  cards: cardsVisual,
  fraction: fractionVisual,
  bag: bagVisual,
  numberline: numberLineVisual,
  roulette: rouletteVisual,
  expression: expressionVisual,
  complement: complementVisual,
  'tree-compare': treeCompareVisual,
};

/**
 * @param {object} visual ページの visual
 * @param {object} ctx { questionsById, onInteract（図をタップした）, requestNext（タップで次のフレームへ） }
 */
export function renderVisual(visual, ctx) {
  const make = RENDERERS[visual.type];
  if (!make) return { el: h('div'), frameCount: 1, setFrame() {} };
  const v = make(visual, ctx);
  return {
    destroy() {},
    waitsForTap: () => false,
    frameCaption: () => null,
    ...v,
    el: h('div', { class: `lv lv--${visual.type}` }, v.el),
    frameCount: v.frameCount ?? 1,
  };
}
