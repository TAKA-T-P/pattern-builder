/**
 * 題材の静的な図（袋の中の玉・くじ・ルーレット）。問題文の下と解説に表示する。
 * 同じ色・同じ数字のものも、番号付きのラベル（赤①・赤② など）で1つずつ区別して描く。
 * ルーレットは等しい大きさの区画だけを扱う（回転するシミュレーションはしない）。
 *
 * question.experimentConfig
 *   { kind: 'ball', itemIds: [...] }            … 袋の中の玉
 *   { kind: 'lottery', itemIds: [...] }         … くじ
 *   { kind: 'roulette', wheels: [{ name, itemIds }] } … ルーレット（1台または2台）
 */
import { h, s as svg } from '../utils/helpers.js';

const SIZES = { sm: 92, md: 128 };

function itemOf(question, id) {
  return (question.items ?? []).find((i) => i.id === id) ?? { id, label: id };
}

function renderBag(question, ids, o) {
  const balls = ids.map((id) => itemOf(question, id));
  return h('div', { class: 'exp exp--bag', role: 'img', 'aria-label': `袋の中の玉：${balls.map((b) => b.label).join('、')}` },
    h('div', { class: 'exp__bag' }, balls.map((b) => h('span', {
      class: 'exp__ball', style: { '--ball': b.color ?? '#94A3B8', '--ball-text': b.textColor ?? '#fff' }, 'aria-hidden': 'true',
    }, b.label))),
    o.caption ? h('div', { class: 'exp__caption' }, o.caption) : null);
}

function renderLottery(question, ids) {
  const lots = ids.map((id) => itemOf(question, id));
  return h('div', { class: 'exp exp--lottery', role: 'img', 'aria-label': `くじ：${lots.map((l) => l.label).join('、')}` },
    lots.map((l) => h('span', {
      class: ['exp__lot', l.group === 'win' ? 'is-win' : ''].join(' '), 'aria-hidden': 'true',
    }, l.label)));
}

function renderWheel(question, wheel, size) {
  const items = wheel.itemIds.map((id) => itemOf(question, id));
  const n = items.length;
  const r = size / 2 - 4;
  const c = size / 2;
  const el = svg('svg', {
    class: 'exp__wheel', width: size, height: size, viewBox: `0 0 ${size} ${size}`, 'aria-hidden': 'true',
  });
  items.forEach((item, i) => {
    const a0 = (i / n) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2;
    const p0 = [c + r * Math.cos(a0), c + r * Math.sin(a0)];
    const p1 = [c + r * Math.cos(a1), c + r * Math.sin(a1)];
    const large = a1 - a0 > Math.PI ? 1 : 0;
    el.append(svg('path', {
      d: `M ${c} ${c} L ${p0[0].toFixed(2)} ${p0[1].toFixed(2)} A ${r} ${r} 0 ${large} 1 ${p1[0].toFixed(2)} ${p1[1].toFixed(2)} Z`,
      fill: item.color ?? '#E2E8F0',
      stroke: '#fff',
      'stroke-width': 2,
    }));
    const mid = (a0 + a1) / 2;
    const tx = c + r * 0.62 * Math.cos(mid);
    const ty = c + r * 0.62 * Math.sin(mid);
    const t = svg('text', {
      x: tx.toFixed(2), y: ty.toFixed(2), 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'exp__wheel-label',
    });
    t.textContent = item.label;
    el.append(t);
  });
  // 針
  el.append(svg('path', { d: `M ${c - 6} 1 L ${c + 6} 1 L ${c} 14 Z`, class: 'exp__needle' }));
  el.append(svg('circle', { cx: c, cy: c, r: 5, class: 'exp__hub' }));
  return h('figure', { class: 'exp__wheel-box' }, el,
    wheel.name ? h('figcaption', { class: 'exp__caption' }, wheel.name) : null);
}

function renderRoulette(question, config, size) {
  const label = config.wheels.map((w) => `${w.name ?? 'ルーレット'}：${w.itemIds.map((id) => itemOf(question, id).label).join('、')}`).join('／');
  return h('div', { class: 'exp exp--roulette', role: 'img', 'aria-label': `等しい大きさに分けたルーレット（${label}）` },
    config.wheels.map((w) => renderWheel(question, w, size)));
}

/** 題材の図。図がない題材（コイン・サイコロ・じゃんけんなど）は null */
export function renderExperiment(question, o = {}) {
  const config = question.experimentConfig;
  if (!config) return null;
  const size = SIZES[o.size ?? 'md'] ?? SIZES.md;
  if (config.kind === 'ball') return renderBag(question, config.itemIds, o);
  if (config.kind === 'lottery') return renderLottery(question, config.itemIds);
  if (config.kind === 'roulette') return renderRoulette(question, config, size);
  return null;
}
