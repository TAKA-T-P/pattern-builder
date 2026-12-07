/**
 * 入試チャレンジ：問題の図（visual.type ごとの描画。SVG・HTML。外部ライブラリなし）。
 *
 * renderExamVisual(visual, o)
 *   o.overlay   … 解説・操作体験・正解の確認で重ねる表示（強調するマス・点、直線、三角形、経路の数 など）
 *   o.select    … { ids: string[], onToggle(id), disabled } 図・表のマスや点をタップして選ぶ（選択の小問）
 *   o.large     … 拡大表示（文字を大きく）
 * 図は問題データ（params）と純粋関数（math/*.js）だけから描く。画面の座標から答えを求めない。
 */
import { h, s } from '../../utils/helpers.js';
import { countRoutes, routeKey } from '../../advanced/exam/math/route-count.js';
import { rectangleScore } from '../../advanced/exam/math/game-rules.js';

const COLORS = {
  red: '#e0524f', blue: '#3b6fd8', white: '#ffffff', black: '#2b2f3a', green: '#2e9e6a', yellow: '#f0b429',
};
const val = (v) => (Array.isArray(v) ? v[0] / v[1] : v);
const has = (list, id) => (list ?? []).includes(id);

function svgRoot(width, height, label, cls) {
  return s('svg', {
    class: `exv-svg ${cls}`, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': label, preserveAspectRatio: 'xMidYMid meet',
  });
}

/** 選択できる要素の共通の属性 */
function selectable(o, id, label) {
  if (!o.select) return {};
  const on = has(o.select.ids, id);
  return {
    role: 'button',
    tabindex: o.select.disabled ? '-1' : '0',
    'aria-pressed': String(on),
    'aria-label': `${label}${on ? '（選択中）' : ''}`,
    dataset: { examSelect: id },
    onClick: () => { if (!o.select.disabled) o.select.onToggle(id); },
    onKeydown: (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && !o.select.disabled) { e.preventDefault(); o.select.onToggle(id); }
    },
  };
}

// ---------------------------------------------------------------- 大小のサイコロの表
function diceTable(p, o) {
  const ov = o.overlay ?? {};
  const range = [1, 2, 3, 4, 5, 6];
  const cell = (a, b) => {
    const id = `${a}-${b}`;
    const selected = has(o.select?.ids, id);
    const text = ov.cellText ? ov.cellText(a, b) : '';
    const cls = ['exv-dice__cell', has(ov.highlight, id) ? 'is-hl' : '', selected ? 'is-selected' : '', o.select ? 'is-selectable' : ''].join(' ');
    if (o.select) {
      return h('td', { class: cls },
        h('button', {
          type: 'button',
          class: 'exv-dice__btn',
          disabled: o.select.disabled,
          'aria-pressed': String(selected),
          'aria-label': `${p.rowLabel ?? 'a'}＝${a}、${p.colLabel ?? 'b'}＝${b}${selected ? '（選択中）' : ''}`,
          dataset: { examSelect: id, sfx: 'tap' },
          onClick: () => o.select.onToggle(id),
        }, text || (selected ? '✓' : '')));
    }
    return h('td', { class: cls, dataset: { examCell: id } }, text);
  };
  return h('div', { class: 'exv-dice' },
    h('table', { class: 'exv-dice__table', 'aria-label': `${p.rowLabel ?? 'a'} と ${p.colLabel ?? 'b'} の表（36通り）` },
      h('thead', {}, h('tr', {},
        h('th', { class: 'exv-dice__corner', scope: 'col' }, h('span', {}, p.rowLabel ?? 'a'), '＼', h('span', {}, p.colLabel ?? 'b')),
        range.map((b) => h('th', { scope: 'col' }, String(b))))),
      h('tbody', {}, range.map((a) => h('tr', {},
        h('th', { scope: 'row' }, String(a)),
        range.map((b) => cell(a, b)))))));
}

// ---------------------------------------------------------------- カード
function cardEl(c, o, extraCls = '') {
  const ov = o.overlay ?? {};
  return h('span', {
    class: ['exv-card', c.color ? `is-${c.color}` : '', has(ov.highlight, c.id) ? 'is-hl' : '', extraCls].join(' '),
    dataset: { examCard: c.id },
  }, c.label);
}

function numberCards(p, o) {
  const ov = o.overlay ?? {};
  const groups = p.groups ?? [{ label: null, cards: p.cards }];
  return h('div', { class: 'exv-cards' },
    groups.map((g) => h('div', { class: 'exv-cards__group' },
      g.label ? h('p', { class: 'exv-cards__label' }, g.label) : null,
      h('div', { class: 'exv-cards__row' }, g.cards.map((c) => cardEl(c, o))))),
    ov.rect ? rectFigure(ov.rect) : null);
}

/** 縦 x・横 y の長方形（数字カードで作る長方形） */
function rectFigure([x, y]) {
  const u = 22;
  const w = y * u;
  const hh = x * u;
  const svg = svgRoot(w + 70, hh + 40, `縦${x}・横${y}の長方形`, 'exv-rect');
  svg.append(s('rect', {
    x: 40, y: 10, width: w, height: hh, class: 'exv-rect__shape',
  }));
  svg.append(s('text', { x: 40 + w / 2, y: hh + 30, 'text-anchor': 'middle', class: 'exv-label' }, `横 ${y}`));
  svg.append(s('text', { x: 32, y: 10 + hh / 2, 'text-anchor': 'end', 'dominant-baseline': 'central', class: 'exv-label' }, `縦 ${x}`));
  return svg;
}

function arrangementSlots(p, o) {
  const ov = o.overlay ?? {};
  const slots = ov.slots ?? p.slots;
  return h('div', { class: 'exv-arrange' },
    h('div', { class: 'exv-cards__row exv-arrange__cards' }, p.cards.map((c) => cardEl(typeof c === 'string' ? { id: c, label: c } : c, o))),
    h('div', { class: 'exv-arrange__arrow', 'aria-hidden': 'true' }, '▼'),
    h('ol', { class: `exv-arrange__slots${ov.slots ? ' is-overlay' : ''}`, 'aria-label': '並べる場所' },
      slots.map((t) => h('li', { class: `exv-slot${t === '□' ? ' is-gap' : ''}` }, ov.slots ? t : h('span', { class: 'exv-slot__label' }, t)))));
}

function numberedBalls(p, o) {
  const ov = o.overlay ?? {};
  const byId = Object.fromEntries(p.balls.map((b) => [b.id, b]));
  const ball = (b) => h('span', { class: `exv-ball is-${b.color}${has(ov.highlight, b.id) ? ' is-hl' : ''}`, dataset: { examBall: b.id } }, b.label);
  return h('div', { class: 'exv-balls' },
    h('div', { class: 'exv-balls__bag', 'aria-label': `袋の中の玉（${p.balls.length}個）` }, p.balls.map(ball)),
    ov.groups ? h('ul', { class: 'exv-balls__groups', 'aria-label': '条件に合う組' },
      ov.groups.map((g) => h('li', {}, g.map((id) => ball(byId[id]))))) : null);
}

function groupedPeople(p, o) {
  const ov = o.overlay ?? {};
  return h('div', { class: 'exv-people' }, p.groups.map((g) => h('div', { class: 'exv-people__group' },
    h('p', { class: 'exv-cards__label' }, g.label),
    h('div', { class: `exv-people__row${g.members.length > 12 ? ' is-many' : ''}` },
      g.members.map((m) => h('span', { class: `exv-person${g.color ? ` is-${g.color}` : ''}${has(ov.highlight, m) ? ' is-hl' : ''}` }, m))))));
}

// ---------------------------------------------------------------- 座標平面
function coordinatePlane(p, o) {
  const ov = o.overlay ?? {};
  const W = 300;
  const H = 300;
  const M = 34;
  const sx = W / p.xMax;
  const sy = H / p.yMax;
  const X = (x) => M + x * sx;
  const Y = (y) => M + H - y * sy;
  const svg = svgRoot(W + M * 2, H + M * 2, '座標平面', 'exv-plane');
  const yStep = p.yStep ?? 1;
  const defs = s('defs', {}, s('clipPath', { id: 'exv-plane-clip' }, s('rect', {
    x: M, y: M, width: W, height: H,
  })));
  svg.append(defs);
  for (let x = 0; x <= p.xMax; x += 1) svg.append(s('line', { class: 'exv-grid', x1: X(x), y1: Y(0), x2: X(x), y2: Y(p.yMax) }));
  for (let y = 0; y <= p.yMax; y += 1) svg.append(s('line', { class: `exv-grid${y % yStep ? ' is-minor' : ''}`, x1: X(0), y1: Y(y), x2: X(p.xMax), y2: Y(y) }));
  svg.append(s('line', { class: 'exv-axis', x1: X(0), y1: Y(0), x2: X(p.xMax) + 12, y2: Y(0) }));
  svg.append(s('line', { class: 'exv-axis', x1: X(0), y1: Y(0), x2: X(0), y2: Y(p.yMax) - 12 }));
  svg.append(s('text', { class: 'exv-label', x: X(p.xMax) + 14, y: Y(0) + 4 }, 'x'));
  svg.append(s('text', { class: 'exv-label', x: X(0) - 4, y: Y(p.yMax) - 16, 'text-anchor': 'middle' }, 'y'));
  svg.append(s('text', { class: 'exv-tick', x: X(0) - 6, y: Y(0) + 14, 'text-anchor': 'end' }, 'O'));
  for (let x = 1; x < p.xMax; x += 1) svg.append(s('text', { class: 'exv-tick', x: X(x), y: Y(0) + 16, 'text-anchor': 'middle' }, String(x)));
  for (let y = yStep; y < p.yMax; y += yStep) svg.append(s('text', { class: 'exv-tick', x: X(0) - 6, y: Y(y) + 4, 'text-anchor': 'end' }, String(y)));

  const g = s('g', { 'clip-path': 'url(#exv-plane-clip)' });
  svg.append(g);
  const drawLine = (l, cls) => {
    const m = val(l.m);
    const c = val(l.c);
    g.append(s('line', { class: cls, x1: X(0), y1: Y(c), x2: X(p.xMax), y2: Y(m * p.xMax + c) }));
    // ラベルは図の中に入る位置へ
    // 右上がりは上の方、右下がりは y 軸の近く（格子点と重なりにくい位置）
    const lx = Math.min(p.xMax - 0.3, Math.max(0.15, m !== 0 ? (p.yMax * 0.88 - c) / m : p.xMax * 0.75));
    const ly = m * lx + c;
    if (l.label && ly >= 0 && ly <= p.yMax) svg.append(s('text', { class: `exv-line-label ${cls}`, x: X(lx) + 8, y: Y(ly) + (m < 0 ? 14 : -6) }, l.label));
  };
  for (const l of p.lines ?? []) drawLine(l, 'exv-line');
  for (const l of ov.lines ?? []) drawLine(l, 'exv-line is-overlay');
  for (const v of p.vlines ?? []) {
    g.append(s('line', { class: 'exv-line is-v', x1: X(v.x), y1: Y(0), x2: X(v.x), y2: Y(p.yMax) }));
    if (v.label) svg.append(s('text', { class: 'exv-line-label', x: X(v.x) + 4, y: Y(p.yMax) + 14 }, v.label));
  }
  for (const pb of p.parabolas ?? []) {
    const a = val(pb.a);
    const pts = [];
    for (let i = 0; i <= 60; i += 1) {
      const x = (p.xMax * i) / 60;
      pts.push(`${X(x).toFixed(1)},${Y(a * x * x).toFixed(1)}`);
    }
    g.append(s('polyline', { class: 'exv-line is-curve', points: pts.join(' ') }));
    const lx = Math.sqrt((p.yMax * 0.9) / a);
    if (pb.label) svg.append(s('text', { class: 'exv-line-label', x: X(Math.min(lx, p.xMax - 0.5)) + 6, y: Y(Math.min(a * lx * lx, p.yMax * 0.9)) + 4 }, pb.label));
  }
  for (const poly of ov.polygons ?? []) g.append(s('polygon', { class: 'exv-poly', points: poly.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ') }));
  for (const [[x1, y1], [x2, y2]] of ov.segments ?? []) g.append(s('line', { class: 'exv-seg', x1: X(x1), y1: Y(y1), x2: X(x2), y2: Y(y2) }));
  for (const c of ov.circles ?? []) g.append(s('ellipse', { class: 'exv-circle', cx: X(c.cx), cy: Y(c.cy), rx: c.r * sx, ry: c.r * sy }));
  for (const pt of p.points ?? []) {
    const on = has(o.select?.ids, pt.id);
    const hl = has(ov.highlight, pt.id);
    const r = o.select ? 7 : 4.5;
    const grp = s('g', { class: `exv-pt${hl ? ' is-hl' : ''}${on ? ' is-selected' : ''}${o.select ? ' is-selectable' : ''}`, ...selectable(o, pt.id, `点(${pt.x}, ${pt.y})`) });
    if (o.select) grp.append(s('circle', { class: 'exv-pt__hit', cx: X(pt.x), cy: Y(pt.y), r: Math.min(sx, sy) / 2 }));
    grp.append(s('circle', { class: 'exv-pt__dot', cx: X(pt.x), cy: Y(pt.y), r }));
    svg.append(grp);
  }
  for (const mk of ov.marks ?? []) {
    svg.append(s('circle', { class: 'exv-mark', cx: X(mk.x), cy: Y(mk.y), r: 7 }));
    svg.append(s('text', { class: 'exv-mark-label', x: X(mk.x) + 9, y: Y(mk.y) - 9 }, mk.label));
  }
  return h('div', { class: 'exv-plane-wrap' }, svg);
}

// ---------------------------------------------------------------- 図形（格子点・正多角形・円周上の点）
function polygonFigure(p, o) {
  const ov = o.overlay ?? {};
  let pts;
  const W = 280;
  let width = W;
  let height = W;
  let center = null;
  if (p.regular) {
    const r = 110;
    center = [W / 2, W / 2];
    pts = p.labels.map((id, i) => {
      const t = -Math.PI / 2 + (2 * Math.PI * i) / p.regular;
      return { id, x: center[0] + r * Math.cos(t), y: center[1] + r * Math.sin(t) };
    });
  } else {
    const xs = p.vertices.map((v) => v.x);
    const ys = p.vertices.map((v) => v.y);
    const u = 100;
    const maxX = Math.max(...xs);
    const maxY = Math.max(...ys);
    width = maxX * u + 100;
    height = maxY * u + 100;
    pts = p.vertices.map((v) => ({ id: v.id, x: 50 + v.x * u, y: 50 + (maxY - v.y) * u }));
  }
  const byId = Object.fromEntries(pts.map((q) => [q.id, q]));
  const svg = svgRoot(width, height, '図形', 'exv-figure');
  if (p.circle && center) svg.append(s('circle', { class: 'exv-fig__circle', cx: center[0], cy: center[1], r: 110 }));
  if (!p.noOutline) svg.append(s('polygon', { class: 'exv-fig__outline', points: pts.map((q) => `${q.x},${q.y}`).join(' ') }));
  if (ov.diameter) {
    const [a, b] = ov.diameter.map((id) => byId[id]);
    svg.append(s('line', { class: 'exv-fig__diameter', x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
  }
  if (ov.triangle) svg.append(s('polygon', { class: 'exv-poly', points: ov.triangle.map((id) => `${byId[id].x},${byId[id].y}`).join(' ') }));
  if (ov.segment) {
    const list = ov.segment.map((id) => byId[id]);
    svg.append(s('polyline', { class: 'exv-seg', points: list.map((q) => `${q.x},${q.y}`).join(' ') }));
  }
  if (ov.rightAngleAt && ov.triangle) {
    const at = byId[ov.rightAngleAt];
    const others = ov.triangle.filter((id) => id !== ov.rightAngleAt).map((id) => byId[id]);
    const unit = (q) => {
      const dx = q.x - at.x;
      const dy = q.y - at.y;
      const d = Math.hypot(dx, dy);
      return [dx / d * 14, dy / d * 14];
    };
    const [u1, u2] = others.map(unit);
    svg.append(s('polyline', { class: 'exv-fig__right', points: `${at.x + u1[0]},${at.y + u1[1]} ${at.x + u1[0] + u2[0]},${at.y + u1[1] + u2[1]} ${at.x + u2[0]},${at.y + u2[1]}` }));
  }
  if (p.grid) for (const q of pts) svg.append(s('circle', { class: 'exv-fig__lattice', cx: q.x, cy: q.y, r: 3 }));
  for (const q of pts) {
    svg.append(s('circle', { class: `exv-fig__vertex${has(ov.triangle, q.id) ? ' is-hl' : ''}`, cx: q.x, cy: q.y, r: 5 }));
    const dx = center ? (q.x - center[0]) * 0.16 : (q.x < width / 2 ? -16 : 16);
    const dy = center ? (q.y - center[1]) * 0.16 : (q.y < height / 2 ? -14 : 20);
    svg.append(s('text', { class: 'exv-fig__label', x: q.x + dx, y: q.y + dy, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, q.id));
  }
  return h('div', { class: 'exv-figure-wrap' }, svg);
}

// ---------------------------------------------------------------- 格子状の道
function routeGrid(p, o) {
  const ov = o.overlay ?? {};
  const u = Math.min(52, 300 / Math.max(p.width, p.height));
  const M = 30;
  const X = (x) => M + x * u;
  const Y = (y) => M + (p.height - y) * u;
  const svg = svgRoot(p.width * u + M * 2, p.height * u + M * 2, `格子状の道（右に${p.width}回・上に${p.height}回）`, 'exv-route');
  for (let x = 0; x <= p.width; x += 1) svg.append(s('line', { class: 'exv-road', x1: X(x), y1: Y(0), x2: X(x), y2: Y(p.height) }));
  for (let y = 0; y <= p.height; y += 1) svg.append(s('line', { class: 'exv-road', x1: X(0), y1: Y(y), x2: X(p.width), y2: Y(y) }));
  const blockedEdges = ov.ignoreBlocked ? [] : (p.blockedEdges ?? []);
  for (const [[x1, y1], [x2, y2]] of p.blockedEdges ?? []) {
    const mx = (X(x1) + X(x2)) / 2;
    const my = (Y(y1) + Y(y2)) / 2;
    svg.append(s('text', { class: `exv-blocked${ov.ignoreBlocked ? ' is-ignored' : ''}`, x: mx, y: my, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, '×'));
  }
  for (const [x, y] of ov.blockedOverlay ?? []) {
    svg.append(s('text', { class: 'exv-blocked is-point', x: X(x), y: Y(y), 'text-anchor': 'middle', 'dominant-baseline': 'central' }, '×'));
  }
  const pointById = Object.fromEntries((p.points ?? []).map((q) => [q.id, q]));
  if (ov.counts) {
    const start = ov.from ?? [pointById.A.x, pointById.A.y];
    const end = [pointById.B.x, pointById.B.y];
    const stops = [start, ...(ov.via ?? []).map((id) => [pointById[id].x, pointById[id].y]), end];
    const labels = new Map();
    for (let i = 0; i + 1 < stops.length; i += 1) {
      const { table } = countRoutes({
        from: stops[i], to: stops[i + 1], blockedEdges, blockedPoints: ov.blockedOverlay ?? [],
      });
      for (const [k, v] of table) if (!labels.has(k)) labels.set(k, v);
    }
    for (const [k, v] of labels) {
      const [x, y] = k.split(',').map(Number);
      svg.append(s('text', { class: 'exv-count', x: X(x) + 4, y: Y(y) - 5, dataset: { examCount: routeKey(x, y) } }, String(v)));
    }
  }
  const allPoints = [...(p.points ?? []), ...(ov.markPoints ?? [])];
  for (const q of allPoints) {
    const hl = has(ov.via, q.id);
    svg.append(s('circle', { class: `exv-route__pt${hl ? ' is-hl' : ''}`, cx: X(q.x), cy: Y(q.y), r: 6 }));
    svg.append(s('text', { class: 'exv-route__label', x: X(q.x) - 8, y: Y(q.y) + 16, 'text-anchor': 'end' }, q.id));
  }
  return h('div', { class: 'exv-route-wrap' }, svg);
}

// ---------------------------------------------------------------- マスとコマ
function movementNetwork(p, o) {
  const ov = o.overlay ?? {};
  const W = 280;
  let nodes;
  if (p.ring) {
    const r = 95;
    nodes = p.ring.map((id, i) => {
      const t = -Math.PI / 2 + (2 * Math.PI * i) / p.ring.length;
      return { id, x: W / 2 + r * Math.cos(t), y: W / 2 + r * Math.sin(t) };
    });
  } else {
    const u = 110;
    nodes = p.nodes.map((n) => ({ id: n.id, x: 30 + n.x * u, y: 30 + n.y * u }));
  }
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const width = Math.max(...nodes.map((n) => n.x)) + 40;
  const height = Math.max(...nodes.map((n) => n.y)) + 40;
  const svg = svgRoot(Math.max(width, W), Math.max(height, W), 'マスとコマの進み方', 'exv-network');
  const defs = s('defs');
  for (const t of p.tracks) {
    defs.append(s('marker', {
      id: `exv-arrow-${t.id}`, viewBox: '0 0 10 10', refX: 6, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse',
    }, s('path', { d: 'M0,0 L10,5 L0,10 z', fill: t.color === 'white' ? '#6b7280' : COLORS[t.color] ?? '#555' })));
  }
  svg.append(defs);
  p.tracks.forEach((t, ti) => {
    const off = (ti === 0 ? 1 : -1) * 10;
    t.path.forEach((id, i) => {
      const a = byId[id];
      const b = byId[t.path[(i + 1) % t.path.length]];
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      const cx = mx - (dy / d) * off;
      const cy = my + (dx / d) * off;
      const shrink = (q, toward) => {
        const ex = toward.x - q.x;
        const ey = toward.y - q.y;
        const e = Math.hypot(ex, ey) || 1;
        return [q.x + (ex / e) * 20, q.y + (ey / e) * 20];
      };
      const [sx1, sy1] = shrink(a, { x: cx, y: cy });
      const [sx2, sy2] = shrink(b, { x: cx, y: cy });
      svg.append(s('path', {
        class: `exv-track is-${t.color}`, d: `M${sx1},${sy1} Q${cx},${cy} ${sx2},${sy2}`, 'marker-end': `url(#exv-arrow-${t.id})`,
      }));
    });
  });
  for (const n of nodes) {
    svg.append(s('circle', { class: 'exv-node', cx: n.x, cy: n.y, r: 17 }));
    svg.append(s('text', { class: 'exv-node__label', x: n.x, y: n.y, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, n.id));
  }
  const at = Object.fromEntries((p.pieces ?? []).map((pc) => [pc.id, pc.at]));
  for (const pc of ov.pieces ?? []) at[pc.id] = pc.at;
  (p.pieces ?? []).forEach((pc, i) => {
    const n = byId[at[pc.id]];
    if (!n) return;
    const ox = (i === 0 ? -1 : 1) * 20;
    svg.append(s('circle', { class: `exv-piece is-${pc.color}${ov.pieces ? ' is-moved' : ''}`, cx: n.x + ox, cy: n.y - 22, r: 11, dataset: { examPiece: pc.id, examPieceAt: at[pc.id] } }));
    svg.append(s('text', { class: `exv-piece__label is-${pc.color}`, x: n.x + ox, y: n.y - 22, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, pc.label));
  });
  return h('div', { class: 'exv-network-wrap' },
    svg,
    h('ul', { class: 'exv-legend' }, p.tracks.map((t) => h('li', { class: `is-${t.color}` }, `${t.label}：${t.path.join('→')}→${t.path[0]}`))));
}

function cardRemoval(p, o) {
  const ov = o.overlay ?? {};
  const n = p.cards.length;
  const left = ov.removeLeft ?? 0;
  const right = ov.removeRight ?? 0;
  return h('div', { class: 'exv-removal' },
    h('div', { class: 'exv-cards__row' }, p.cards.map((c, i) => {
      const removed = i < left || i >= n - right;
      return cardEl({ id: c, label: c }, o, removed ? 'is-removed' : '');
    })),
    h('div', { class: 'exv-removal__dirs', 'aria-hidden': 'true' }, h('span', {}, '← 左から'), h('span', {}, '右から →')));
}

function scoreGrid(p, o) {
  const ov = o.overlay ?? {};
  const rows = p.values.length;
  const cols = p.values[0].length;
  const grid = h('table', { class: 'exv-score', 'aria-label': 'マス目の点数' },
    h('thead', {}, h('tr', {}, h('th', {}, ''), Array.from({ length: cols }, (_, j) => h('th', { scope: 'col' }, `${j + 1}列`)))),
    h('tbody', {}, p.values.map((row, i) => h('tr', {},
      h('th', { scope: 'row' }, `${i + 1}行`),
      row.map((v, j) => h('td', { class: `exv-score__cell${has(ov.highlight, `${i + 1}-${j + 1}`) ? ' is-hl' : ''}${v > 1 ? ' is-big' : ''}`, dataset: { examCell: `${i + 1}-${j + 1}` } }, `${v}点`))))));
  const table = ov.scoreTable ? h('table', { class: 'exv-dice__table exv-score__table', 'aria-label': '得点表' },
    h('thead', {}, h('tr', {}, h('th', { class: 'exv-dice__corner' }, 'a＼b'), Array.from({ length: cols }, (_, j) => h('th', {}, String(j + 1))))),
    h('tbody', {}, Array.from({ length: rows }, (_, i) => h('tr', {}, h('th', {}, String(i + 1)),
      Array.from({ length: cols }, (_, j) => h('td', {}, String(rectangleScore(p.values, i + 1, j + 1)))))))) : null;
  return h('div', { class: 'exv-score-wrap' }, grid, table);
}

/** 図の種類ごとの描画（exam-question-validator.js の VISUAL_TYPES と対応） */
export const VISUAL_RENDERERS = Object.freeze({
  'dice-pair': diceTable,
  'number-cards': numberCards,
  'arrangement-slots': arrangementSlots,
  'coordinate-plane': coordinatePlane,
  polygon: polygonFigure,
  'route-grid': routeGrid,
  'movement-network': movementNetwork,
  'card-removal': cardRemoval,
  'score-grid': scoreGrid,
  'numbered-balls': numberedBalls,
  'grouped-people': groupedPeople,
});

/** 選択の小問で、図のマス・点をタップして選べる図か */
export const isSelectableVisual = (type) => type === 'dice-pair' || type === 'coordinate-plane';

export function renderExamVisual(visual, o = {}) {
  const fn = VISUAL_RENDERERS[visual?.type];
  if (!fn) return h('p', { class: 'hatten-note' }, '（図はありません）');
  return h('figure', { class: `exv exv--${visual.type}${o.large ? ' is-large' : ''}${o.overlay ? ' has-overlay' : ''}`, dataset: { examVisual: visual.type } },
    fn(visual.params ?? {}, o));
}
