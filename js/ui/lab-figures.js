/**
 * 確率実験室の図：コイン（表＝金色・裏＝銀色。色だけでなく「表」「裏」の文字も出す）とサイコロ（SVG で1〜6の目）。
 * サイコロの目は、レッスンの図解の共通部品（lesson-visuals.js の dieFace）を使う。
 */
import { h, s } from '../utils/helpers.js';
import { dieFace } from '../lessons/lesson-visuals.js';

/** コイン1枚（face: 'H' | 'T' | null（投げている途中）） */
export function coinSvg(face) {
  const isHead = face === 'H';
  const el = s('svg', {
    class: `lab-coin__svg ${face === null ? 'is-unknown' : isHead ? 'is-head' : 'is-tail'}`,
    viewBox: '0 0 100 100',
    role: 'img',
    'aria-label': face === null ? 'コイン' : isHead ? 'コインの表' : 'コインの裏',
  });
  el.append(
    s('circle', { class: 'lab-coin__rim', cx: 50, cy: 50, r: 46 }),
    s('circle', { class: 'lab-coin__face', cx: 50, cy: 50, r: 38 }),
  );
  if (face === 'H') el.append(s('path', { class: 'lab-coin__mark', d: 'M50 22 l5 11 12 1 -9 8 3 12 -11 -6 -11 6 3 -12 -9 -8 12 -1z' }));
  el.append(s('text', {
    class: 'lab-coin__text', x: 50, y: face === 'H' ? 76 : 52, 'text-anchor': 'middle', 'dominant-baseline': 'central',
  }, face === null ? '？' : isHead ? '表' : '裏'));
  return el;
}

/** サイコロ1個（n: 1〜6 | null（転がっている途中）） */
export function dieSvg(n, o = {}) {
  if (n === null) {
    const el = s('svg', { class: 'lv-die lab-die__svg is-unknown', viewBox: '0 0 100 100', role: 'img', 'aria-label': 'サイコロ' });
    el.append(s('rect', { class: 'lv-die__body', x: 4, y: 4, width: 92, height: 92, rx: 18 }),
      s('text', { class: 'lab-die__q', x: 50, y: 52, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, '？'));
    return el;
  }
  const el = dieFace(n, o);
  el.classList.add('lab-die__svg');
  return el;
}

/**
 * 実験の道具を並べる（コインA・B・C、サイコロA・B）。
 * @param {object} session 実験セッション
 * @param {object} o { values: 表示する結果（null は ?）, rolling: 演出中 }
 */
export function renderApparatus(session, o = {}) {
  const exp = session.experiment;
  const names = exp.partNames(session.config);
  const isCoin = exp.id === 'lab-coin';
  return h('div', { class: `lab-apparatus lab-apparatus--${isCoin ? 'coin' : 'dice'}${o.rolling ? ' is-rolling' : ''}`, dataset: { labApparatus: '' } },
    names.map((name, i) => {
      const v = o.values ? o.values[i] : null;
      return h('div', { class: `lab-part lab-part--${i}`, dataset: { part: String(i) } },
        isCoin ? h('div', { class: 'lab-coin' }, coinSvg(v ?? null)) : h('div', { class: 'lab-die' }, dieSvg(v ?? null)),
        name ? h('span', { class: 'lab-part__name' }, name) : null);
    }));
}
