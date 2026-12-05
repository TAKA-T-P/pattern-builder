/**
 * ルーレット実験の図（SVG）。区画はすべて同じ中心角（360°÷区画数）。針は上に固定し、円盤が回る。
 *
 * - 結果は先に乱数で決めてある。演出は、選ばれた区画の中央が針の位置に来るように回転させるだけ
 *   （止まった位置から結果を判定し直すことはしない）。境目に止まらないよう、ずれは区画の中央付近（±3割以内）
 * - 回転の角度は画面の状態（ui.wheels）に持たせ、画面を描き直しても同じ位置に止まったままにする
 * - 一括実験では長く回さず、最後の結果の位置に置くだけ
 * - 色だけでなく「赤」「青」などの文字と区画の番号（①・②…）を表示する
 */
import { h, s } from '../../utils/helpers.js';
import { CIRCLED } from '../../generators/probability-generator.js';
import { ROULETTE_COLORS, WHEEL_NAMES, wheelItems } from '../experiments/roulette-experiment.js';

const R = 96;
const SPIN_MS = 860;

const point = (deg, r) => {
  const rad = (deg * Math.PI) / 180;
  return [r * Math.sin(rad), -r * Math.cos(rad)];
};

/** 扇形の path（上を0°として時計回り） */
export function sectorPath(a0, a1, r = R) {
  const [x0, y0] = point(a0, r);
  const [x1, y1] = point(a1, r);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M0 0 L${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}Z`;
}

/** 区画 index の中心が針（上）に来る回転角（度。時計回り） */
export function restAngle(index, count) {
  return -((index + 0.5) * 360) / count;
}

/**
 * 1回の実験のあとの回転角を決める（演出の状態だけ。結果は変えない）。
 * @param {object} prev 前の状態 { generation, wheels: [{ from, to }] }
 * @param {object} session 実験セッション（lastOutcome が今回の結果）
 * @param {boolean} spin 1回の実験（回す）か、一括実験（置くだけ）か
 */
export function nextWheelState(prev, session, spin) {
  const cfg = session.config;
  const same = prev?.generation === session.generation;
  const values = session.lastOutcome?.values ?? [];
  const wheels = values.map((id, w) => {
    const count = w === 0 ? cfg.a.length : cfg.b.length;
    const index = Number(id.slice(1)) - 1;
    const before = same ? (prev.wheels?.[w]?.to ?? 0) : 0;
    const half = 180 / count;
    // 区画の中央からのずれ（演出だけ。実験回数から決める。区画の幅の±3割以内なので境目には止まらない）
    const jitter = ((((session.totalTrials * 7 + w * 5) % 9) - 4) / 4) * 0.3 * half;
    // 角度が大きくなり続けないよう、前の角度を 0〜360° にそろえる（見た目は同じ）
    const from = before - 360 * Math.floor(before / 360);
    let to = restAngle(index, count) + jitter;
    if (spin) {
      const minTurns = 2 + w;
      to += 360 * (Math.floor((from + minTurns * 360 - to) / 360) + 1);
      return { from, to };
    }
    to += 360 * Math.round((from - to) / 360);
    return { from: to, to };
  });
  return { generation: session.generation, wheels };
}

/** 角度 deg のときに針が指す区画（テスト用：演出の停止位置と抽選結果が一致することを確かめる） */
export function sectorAtNeedle(deg, count) {
  const a = (((-deg) % 360) + 360) % 360;
  return Math.floor(a / (360 / count));
}

function wheelSvg(items, kind, angle, highlight) {
  const n = items.length;
  const svg = s('svg', {
    class: 'lab-wheel__svg', viewBox: '-110 -122 220 234', role: 'img', 'aria-label': `${n}区画のルーレット`,
  });
  const disc = s('g', {
    class: 'lab-wheel__disc',
    style: `--from: ${angle.from}deg; --to: ${angle.to}deg; --spin-ms: ${SPIN_MS}ms`,
  });
  items.forEach((it, i) => {
    const a0 = (i * 360) / n;
    const a1 = ((i + 1) * 360) / n;
    const fill = kind === 'color' ? ROULETTE_COLORS[it.raw].color : it.fill;
    const g = s('g', { class: `lab-wheel__sector${highlight?.has(it.id) ? ' is-match' : ''}${highlight && !highlight.has(it.id) ? ' is-other' : ''}`, dataset: { sector: it.id } });
    g.append(s('path', { d: sectorPath(a0, a1), fill, stroke: '#fff', 'stroke-width': 2 }));
    const [tx, ty] = point((a0 + a1) / 2, R * 0.6);
    const textFill = kind === 'color' ? ROULETTE_COLORS[it.raw].text : '#0F172A';
    g.append(
      s('text', {
        class: 'lab-wheel__value', x: tx.toFixed(1), y: (ty - 5).toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: textFill,
      }, kind === 'color' ? ROULETTE_COLORS[it.raw].name : String(it.raw)),
      s('text', {
        class: 'lab-wheel__index', x: tx.toFixed(1), y: (ty + 12).toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: textFill,
      }, CIRCLED[i]),
    );
    disc.append(g);
  });
  disc.append(s('circle', { class: 'lab-wheel__hub', r: 10 }));
  svg.append(
    s('circle', { class: 'lab-wheel__rim', r: R + 4 }),
    disc,
    s('path', { class: 'lab-wheel__needle', d: 'M0 -92 L-11 -120 L11 -120Z' }),
  );
  return svg;
}

/**
 * @param {object} o { values, phase, wheelState: nextWheelState の結果 }
 */
export function renderRouletteVisual(session, o = {}) {
  const cfg = session.config;
  const values = o.values;
  const play = o.phase === 'play' && values;
  const state = o.wheelState?.generation === session.generation ? o.wheelState : null;
  const wheels = Array.from({ length: cfg.wheels }, (_, w) => {
    const items = wheelItems(cfg, w);
    const angle = state?.wheels?.[w] ?? { from: 0, to: 0 };
    const it = values ? items.find((x) => x.id === values[w]) : null;
    return h('div', { class: `lab-wheel${play ? ' is-spinning' : ''}${o.phase === 'batch' ? ' is-shaking' : ''}`, dataset: { wheel: String(w), stop: it?.id ?? '' } },
      cfg.wheels > 1 ? h('span', { class: 'lab-wheel__name' }, WHEEL_NAMES[w]) : null,
      wheelSvg(items, cfg.kind, play ? angle : { from: angle.to, to: angle.to }),
      h('span', { class: `lab-wheel__result${play ? ' lab-anim-in' : ''}`, style: play ? { '--d': `${SPIN_MS}ms` } : undefined }, it ? it.label : '？'));
  });
  return h('div', { class: `lab-apparatus lab-apparatus--roulette lab-visual is-${o.phase ?? 'idle'}`, dataset: { labApparatus: '', labVisual: 'roulette' } }, wheels);
}

/** 理論の図：区画図（条件に合う区画を強調） */
export function renderWheelFigure(items, kind, highlightIds) {
  return h('div', { class: 'lab-wheel lab-wheel--figure' }, wheelSvg(items, kind, { from: 0, to: 0 }, new Set(highlightIds)));
}
