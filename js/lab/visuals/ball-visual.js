/**
 * 玉の取り出し実験の図（袋と玉。CSS の演出。結果は先に乱数で決めてあり、演出は表示するだけ）。
 *
 * - 袋の中の玉の色・個数が一目で分かるように、すべての玉を番号付きで表示する（次に出る玉は分からない）
 * - 戻す：1個目を取り出す → 袋に戻す（袋の玉の数が元に戻る）→ 2個目を取り出す
 * - 戻さない：1個目を取り出すと袋の玉が1個減る → 残りから2個目を取り出す（「5個から」「残り4個から」）
 * - 同時：2個を同時に表示（1個目・2個目のラベルは使わない）
 * - 一括実験：袋を軽く揺らし、最後の結果だけを表示する
 * 色だけでなく「赤①」などの文字でも区別する。
 */
import { h } from '../../utils/helpers.js';

const ms = (n) => ({ '--d': `${n}ms` });

function ball(item, extra = {}) {
  return h('span', {
    class: ['lab-ball', extra.class].filter(Boolean).join(' '),
    style: { background: item.color, color: item.textColor ?? '#fff', ...(extra.style ?? {}) },
    dataset: { ball: item.id },
    'aria-label': item.label,
  }, item.label);
}

/**
 * @param {object} session
 * @param {object} o { values: 表示する結果（null は未実験）, phase: 'idle' | 'play' | 'batch' | 'static' }
 */
export function renderBallVisual(session, o = {}) {
  const cfg = session.config;
  const items = session.experiment.items(cfg);
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  const values = o.values;
  const play = o.phase === 'play' && values;
  const mode = cfg.draws === 1 ? 'single' : cfg.method;
  const n = items.length;

  // 袋の中の玉（演出中は、取り出された玉に印を付ける）
  const bagClass = (id) => {
    if (!play) return {};
    if (mode === 'single' && id === values[0]) return { class: 'is-picked', style: ms(0) };
    if (mode === 'with') {
      if (id === values[0] && id === values[1]) return { class: 'is-picked-twice', style: ms(0) };
      if (id === values[0]) return { class: 'is-picked-return', style: ms(0) };
      if (id === values[1]) return { class: 'is-picked', style: ms(560) };
    }
    if (mode === 'without') {
      if (id === values[0]) return { class: 'is-taken', style: ms(150) };
      if (id === values[1]) return { class: 'is-taken', style: ms(560) };
    }
    if (mode === 'simultaneous' && values.includes(id)) return { class: 'is-taken', style: ms(200) };
    return {};
  };
  const bag = h('div', { class: `lab-bag${o.phase === 'batch' ? ' is-shaking' : ''}${play ? ' is-drawing' : ''}`, dataset: { labBag: String(n) } },
    h('span', { class: 'lab-bag__title' }, `袋の中：${n}個`),
    h('div', { class: 'lab-bag__balls' }, items.map((it) => ball(it, bagClass(it.id)))));

  // 取り出した玉
  const slot = (label, id, delay, cls = '') => h('div', { class: `lab-tray__slot ${cls}`.trim() },
    label ? h('span', { class: 'lab-tray__label' }, label) : null,
    id ? ball(byId[id], play ? { class: 'lab-anim-in', style: ms(delay) } : {}) : h('span', { class: 'lab-ball is-empty' }, '？'));
  let tray;
  if (mode === 'single') tray = [slot('取り出した玉', values?.[0], 200)];
  else if (mode === 'simultaneous') {
    tray = [h('div', { class: 'lab-tray__slot lab-tray__slot--pair' },
      h('span', { class: 'lab-tray__label' }, '同時に取り出した2個'),
      h('div', { class: 'lab-tray__pair' }, (values ?? [null, null]).map((id) => (id ? ball(byId[id], play ? { class: 'lab-anim-in', style: ms(250) } : {}) : h('span', { class: 'lab-ball is-empty' }, '？')))))];
  } else {
    tray = [slot('1個目', values?.[0], 200), slot('2個目', values?.[1], mode === 'with' ? 660 : 620)];
  }

  // 説明（演出中の手順・袋の個数の変化）
  const steps = [];
  if (play && mode === 'with') {
    steps.push(h('li', { class: 'lab-anim-in', style: ms(0) }, `1個目：${n}個から取り出す`),
      h('li', { class: 'lab-anim-in', style: ms(380) }, '1個目の玉を袋に戻す'),
      h('li', { class: 'lab-anim-in', style: ms(560) }, `2個目：また${n}個から取り出す`));
  } else if (play && mode === 'without') {
    steps.push(h('li', { class: 'lab-anim-in', style: ms(0) }, `1個目：${n}個から取り出す`),
      h('li', { class: 'lab-anim-in', style: ms(420) }, `2個目：残り${n - 1}個から取り出す`));
  } else if (play && mode === 'simultaneous') {
    steps.push(h('li', {}, `${n}個から同時に2個取り出す（順番は区別しない）`));
  }
  const note = !play && values && cfg.draws === 2
    ? h('p', { class: 'lab-visual__note' }, mode === 'with' ? '1個目の玉は袋に戻してから2個目を取り出しました。' : '実験が終わったら、取り出した玉を袋に戻します。')
    : null;
  return h('div', { class: `lab-apparatus lab-apparatus--ball lab-visual is-${o.phase ?? 'idle'}`, dataset: { labApparatus: '', labVisual: 'ball' } },
    bag,
    h('div', { class: 'lab-tray' }, tray),
    steps.length ? h('ol', { class: 'lab-visual__steps' }, steps) : null,
    note);
}
