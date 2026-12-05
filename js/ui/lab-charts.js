/**
 * 確率実験室のグラフ（SVG・外部ライブラリなし）。第7-B段階の実験でもそのまま使える共通部品。
 *
 * - 棒グラフ：青＝実験結果、オレンジ（斜線）＝理論上の確率（理論値を表示しているときだけ）。縦軸は0から
 * - 折れ線グラフ：青の実線＝実験結果の相対度数、オレンジの点線＝理論上の確率、灰色の点線＝予想
 * - 複数系列（第7-B段階）：比較実験は 実験A＝青・実験B＝緑（実験結果は実線、理論値は同じ色の点線）、
 *   くじの引く順番は Aさん・Bさん・Cさんの3系列（線の終わりに名前を付ける）
 * 色だけに頼らず、凡例・実線と点線・斜線・線の名前・数値の表（度数表）でも区別できるようにする。
 */
import { h, s } from '../utils/helpers.js';

const BLUE = '#2563EB';
const ORANGE = '#D97706';

/** 複数系列の色（比較：A＝青・B＝緑。くじの3人目は紫）。線の形（実線・破線）と名前でも区別する */
export const SERIES_COLORS = Object.freeze(['#2563EB', '#15803D', '#7C3AED']);
export const SERIES_DASH = Object.freeze([null, '10 3', '2 3']);

/** 0 から max までの見やすい目盛り（4〜6本） */
export function niceTicks(max, count = 5) {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((st) => st >= raw) ?? 10 * mag;
  const ticks = [];
  for (let v = 0; v <= max + step * 1e-9; v += step) ticks.push(Math.round(v * 1e9) / 1e9);
  if (ticks[ticks.length - 1] < max - 1e-9) ticks.push(Math.round((ticks[ticks.length - 1] + step) * 1e9) / 1e9);
  return ticks;
}

function hatchDefs(id) {
  const pattern = s('pattern', { id, width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
  pattern.append(s('rect', { width: 6, height: 6, fill: '#FDE7C2' }), s('line', { x1: 0, y1: 0, x2: 0, y2: 6, stroke: ORANGE, 'stroke-width': 3 }));
  const defs = s('defs');
  defs.append(pattern);
  return defs;
}

let uid = 0;

/**
 * 棒グラフ。
 * @param {object} o
 *   items: [{ id, label, value, theory }]（value・theory は表示する単位の値。value が null なら棒を描かない）
 *   yMax, formatTick(v), showTheory, selectedId, predictedId, onSelect(id), ariaLabel, xTitle, yTitle
 */
export function renderBarChart(o) {
  uid += 1;
  const hatchId = `lab-hatch-${uid}`;
  const n = o.items.length;
  // 区間の幅：ラベル（「勝つ人が1人」など）が重ならないよう、最も長いラベルの文字数に合わせて広げる
  const longest = Math.max(0, ...o.items.map((it) => String(it.label ?? '').length));
  const slot = Math.max(n > 12 ? 40 : n > 6 ? 48 : 64, longest * 12 + 8);
  const left = 52;
  const right = 12;
  const top = 24;
  const bottom = 44;
  const plotH = 190;
  const width = Math.max(300, left + right + n * slot);
  const height = top + plotH + bottom;
  const ticks = niceTicks(o.yMax);
  const max = ticks[ticks.length - 1] || 1;
  const y = (v) => top + plotH - (Math.min(v, max) / max) * plotH;
  const svg = s('svg', {
    class: 'lab-chart__svg lab-bar', viewBox: `0 0 ${width} ${height}`, width, height, role: 'img', 'aria-label': o.ariaLabel ?? '棒グラフ',
  });
  svg.append(hatchDefs(hatchId));
  // 目盛りと格子（控えめ）
  for (const t of ticks) {
    svg.append(
      s('line', { class: 'lab-chart__grid', x1: left, x2: width - right, y1: y(t), y2: y(t) }),
      s('text', { class: 'lab-chart__tick', x: left - 6, y: y(t), 'text-anchor': 'end', 'dominant-baseline': 'central' }, o.formatTick(t)),
    );
  }
  svg.append(s('line', { class: 'lab-chart__axis', x1: left, x2: width - right, y1: y(0), y2: y(0) }));
  if (o.yTitle) svg.append(s('text', { class: 'lab-chart__axis-title', x: 4, y: 11 }, o.yTitle));
  const barW = o.showTheory ? Math.min(20, (slot - 10) / 2) : Math.min(30, slot - 14);
  o.items.forEach((item, i) => {
    const cx = left + slot * (i + 0.5);
    const g = s('g', {
      class: `lab-bar__group${item.id === o.selectedId ? ' is-selected' : ''}`,
      role: 'button',
      tabindex: '0',
      'aria-label': item.aria ?? item.label,
      'aria-pressed': String(item.id === o.selectedId),
      dataset: { bar: item.id },
    });
    // 当たり判定は棒より大きく（項目の幅全体）
    g.append(s('rect', { class: 'lab-bar__hit', x: cx - slot / 2, y: top, width: slot, height: plotH + 30 }));
    const obsX = o.showTheory ? cx - barW - 1 : cx - barW / 2;
    if (item.value !== null && item.value > 0) {
      const top0 = y(item.value);
      g.append(s('rect', {
        class: 'lab-bar__obs', x: obsX, y: top0, width: barW, height: Math.max(1, y(0) - top0), rx: 3, fill: item.color ?? BLUE,
      }));
    }
    if (o.showTheory && item.theory !== null && item.theory !== undefined) {
      const top1 = y(item.theory);
      g.append(s('rect', {
        class: 'lab-bar__theory', x: cx + 1, y: top1, width: barW, height: Math.max(1, y(0) - top1), rx: 3, fill: `url(#${hatchId})`, stroke: ORANGE, 'stroke-width': 1.5,
      }));
    }
    if (item.id === o.predictedId) {
      g.append(s('text', { class: 'lab-bar__predict', x: cx, y: top + 2, 'text-anchor': 'middle' }, '予想'));
    }
    g.append(s('text', { class: 'lab-chart__label', x: cx, y: y(0) + 16, 'text-anchor': 'middle' }, item.label));
    g.addEventListener('click', () => o.onSelect?.(item.id));
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        o.onSelect?.(item.id);
      }
    });
    svg.append(g);
  });
  if (o.xTitle) svg.append(s('text', { class: 'lab-chart__axis-title', x: width - right, y: height - 6, 'text-anchor': 'end' }, o.xTitle));
  return svg;
}

/**
 * 折れ線グラフ（横軸：累計実験回数、縦軸：相対度数 0〜1）。
 * @param {object} o { points: [{ trials, value }], theory: 0〜1 | null, prediction: 0〜1 | null, formatTick(v), ariaLabel }
 */
export function renderLineChart(o) {
  const left = 52;
  const right = 16;
  const top = 14;
  const bottom = 40;
  const plotW = o.width ?? 520;
  const plotH = 190;
  const width = left + plotW + right;
  const height = top + plotH + bottom;
  const series = o.series ?? [{ points: o.points ?? [], color: BLUE, key: 'observed' }];
  const points = series.flatMap((sr) => sr.points);
  const xMax = Math.max(1, ...points.map((p) => p.trials));
  const xTicks = niceTicks(xMax, 4).filter((t) => t <= xMax);
  const x = (t) => left + (t / xMax) * plotW;
  const y = (v) => top + plotH - v * plotH;
  const svg = s('svg', {
    class: 'lab-chart__svg lab-line', viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': o.ariaLabel ?? '相対度数の変化',
  });
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    svg.append(
      s('line', { class: 'lab-chart__grid', x1: left, x2: left + plotW, y1: y(t), y2: y(t) }),
      s('text', { class: 'lab-chart__tick', x: left - 6, y: y(t), 'text-anchor': 'end', 'dominant-baseline': 'central' }, o.formatTick(t)),
    );
  }
  for (const t of xTicks) {
    svg.append(s('text', { class: 'lab-chart__tick', x: x(t), y: top + plotH + 14, 'text-anchor': t === 0 ? 'start' : 'middle' }, t.toLocaleString('ja-JP')));
  }
  svg.append(
    s('line', { class: 'lab-chart__axis', x1: left, x2: left + plotW, y1: y(0), y2: y(0) }),
    s('text', { class: 'lab-chart__axis-title', x: left + plotW, y: height - 6, 'text-anchor': 'end' }, '実験回数（回）'),
  );
  if (o.prediction !== null && o.prediction !== undefined) {
    svg.append(s('line', {
      class: 'lab-line__predict', x1: left, x2: left + plotW, y1: y(o.prediction), y2: y(o.prediction), dataset: { line: 'prediction' },
    }));
  }
  const theories = o.theories ?? (o.theory !== null && o.theory !== undefined ? [{ value: o.theory, color: ORANGE, key: 'theory' }] : []);
  for (const th of theories) {
    svg.append(s('line', {
      class: 'lab-line__theory', x1: left, x2: left + plotW, y1: y(th.value), y2: y(th.value), stroke: th.color ?? ORANGE, dataset: { line: th.key ?? 'theory' },
    }));
  }
  series.forEach((sr, si) => {
    const pts = sr.points;
    const color = sr.color ?? BLUE;
    const key = sr.key ?? (si === 0 ? 'observed' : `observed-${si}`);
    if (pts.length === 1) {
      svg.append(s('circle', { class: 'lab-line__dot', cx: x(pts[0].trials), cy: y(pts[0].value), r: 4, fill: color }));
    } else if (pts.length > 1) {
      const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.trials).toFixed(1)} ${y(p.value).toFixed(1)}`).join('');
      svg.append(s('path', {
        class: 'lab-line__obs', d, stroke: color, ...(sr.dash ? { 'stroke-dasharray': sr.dash } : {}), dataset: { line: key, points: String(pts.length) },
      }));
      const last = pts[pts.length - 1];
      svg.append(s('circle', { class: 'lab-line__dot', cx: x(last.trials), cy: y(last.value), r: 4, fill: color }));
    }
    // 複数系列では、線の終わりに名前を付ける（色だけで区別しない）
    if (sr.label && pts.length && series.length > 1) {
      const last = pts[pts.length - 1];
      svg.append(s('text', {
        class: 'lab-line__name', x: Math.min(x(last.trials) + 6, left + plotW - 2), y: y(last.value) - 6 - si * 2, 'text-anchor': x(last.trials) > left + plotW - 40 ? 'end' : 'start', fill: color,
      }, sr.label));
    }
  });
  if (!points.length) {
    svg.append(s('text', { class: 'lab-chart__empty', x: left + plotW / 2, y: top + plotH / 2, 'text-anchor': 'middle' }, 'まだ実験していません'));
  }
  return svg;
}

/** 凡例（実験結果・理論上の確率・予想） */
export function renderLegend({ theory, prediction, line = false }) {
  const key = (cls, label) => h('span', { class: 'lab-legend__item' }, h('span', { class: `lab-legend__key ${cls}`, 'aria-hidden': 'true' }), label);
  return h('div', { class: 'lab-legend' },
    key(line ? 'is-obs-line' : 'is-obs', '実験結果'),
    theory ? key(line ? 'is-theory-line' : 'is-theory', '理論上の確率') : null,
    prediction ? key('is-predict-line', 'あなたの予想') : null);
}

/** 複数系列の凡例（実験A・実験B・理論値A・理論値B など。線の形も見本に出す） */
export function renderSeriesLegend(entries) {
  return h('div', { class: 'lab-legend lab-legend--series' }, entries.map((e) => h('span', { class: 'lab-legend__item', dataset: { legend: e.key ?? '' } },
    h('span', {
      class: `lab-legend__key ${e.kind === 'bar' ? 'is-bar' : e.theory ? 'is-series-theory' : 'is-series-line'}`,
      'aria-hidden': 'true',
      style: e.kind === 'bar' ? { background: e.color } : { borderTopColor: e.color, borderTopStyle: e.theory ? 'dashed' : (e.dash ? 'dotted' : 'solid') },
    }),
    e.label)));
}
