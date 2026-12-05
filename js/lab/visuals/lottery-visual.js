/**
 * くじ引き実験の図（中身が分からないくじ・当たりくじ・はずれくじ）。
 * - くじを混ぜる → Aさんが1本引く → 残りからBさん → Cさん → 全員の結果を表示
 * - 引くたびに、残っているくじの本数が減る（「5本から」「残り4本から」）。次の実験の前に、くじはすべて戻す
 * - 当たり・はずれは色だけでなく「当たり」「はずれ」の文字で区別する。景品の獲得のような演出はしない
 */
import { h } from '../../utils/helpers.js';
import { PEOPLE } from '../experiments/lottery-experiment.js';

const ms = (n) => ({ '--d': `${n}ms` });
const STEP = 260;
const FIRST = 300;

function lot(item, extra = {}) {
  const win = item.group === 'win';
  return h('span', {
    class: ['lab-lot', win ? 'is-win' : 'is-lose', extra.class].filter(Boolean).join(' '),
    style: extra.style,
    dataset: { lot: item.id },
    'aria-label': item.label,
  }, h('span', { class: 'lab-lot__mark' }, win ? '当' : '外'), h('span', { class: 'lab-lot__label' }, item.label));
}

/** @param {object} o { values, phase } */
export function renderLotteryVisual(session, o = {}) {
  const cfg = session.config;
  const items = session.experiment.items(cfg);
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  const values = o.values;
  const play = o.phase === 'play' && values;
  const k = cfg.people;
  // 中身が分からないくじ（引いた本数だけ右から減らす。並びに意味はない）
  const box = h('div', { class: `lab-lotbox${o.phase === 'batch' ? ' is-shaking' : ''}${play ? ' is-shuffling' : ''}`, dataset: { labLots: String(cfg.total) } },
    h('span', { class: 'lab-lotbox__title' }, `くじ：${cfg.total}本（当たり${cfg.wins}本・はずれ${cfg.total - cfg.wins}本）`),
    h('div', { class: 'lab-lotbox__lots' }, Array.from({ length: cfg.total }, (_, i) => {
      const takenBy = cfg.total - 1 - i;
      return h('span', {
        class: `lab-lot is-hidden${play && takenBy < k ? ' is-gone' : ''}`,
        style: play && takenBy < k ? ms(FIRST - 40 + STEP * takenBy) : undefined,
        'aria-hidden': 'true',
      }, '？');
    })));
  const people = h('div', { class: 'lab-people' }, PEOPLE.slice(0, k).map((name, i) => {
    const id = values?.[i];
    return h('div', { class: 'lab-person', dataset: { person: String(i) } },
      h('span', { class: 'lab-person__name' }, `${i + 1}番目：${name}`),
      id ? lot(byId[id], play ? { class: 'lab-anim-in', style: ms(FIRST + STEP * i) } : {}) : h('span', { class: 'lab-lot is-hidden is-empty' }, '？'),
      h('span', { class: 'lab-person__from' }, i === 0 ? `${cfg.total}本から引く` : `残り${cfg.total - i}本から引く`));
  }));
  let after = null;
  if (values && !play && o.phase !== 'batch') {
    const winsLeft = cfg.wins - values.filter((v) => byId[v].group === 'win').length;
    after = h('p', { class: 'lab-visual__note', dataset: { labLotsLeft: String(cfg.total - k) } },
      `全員が引いた後の残り：${cfg.total - k}本（当たり${winsLeft}本）。次の実験の前に、くじをすべて戻します。`);
  }
  return h('div', { class: `lab-apparatus lab-apparatus--lottery lab-visual is-${o.phase ?? 'idle'}`, dataset: { labApparatus: '', labVisual: 'lottery' } },
    box, people, after);
}
