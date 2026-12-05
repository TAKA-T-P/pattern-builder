/**
 * じゃんけん実験の図（Aさん・Bさん（・Cさん）を横に並べ、手と勝敗を表示する）。
 * - 「じゃんけん…」→ 手が切り替わる演出 → 「ぽん！」で実際の手 → 勝ち・負け・あいこ（約0.75秒）
 * - 絵文字のデザインは端末で違うので、手の名前（グー・チョキ・パー）も必ず表示する
 * - 3人で勝者が2人のときも、それぞれの人に正しく「勝ち」を表示する
 */
import { h } from '../../utils/helpers.js';
import { HAND_INFO, PLAYERS } from '../experiments/janken-experiment.js';

const ms = (n) => ({ '--d': `${n}ms` });
const RESULT = { win: '勝ち', lose: '負け', draw: 'あいこ' };
const SHOW = 380;

/** @param {object} o { values, phase } */
export function renderJankenVisual(session, o = {}) {
  const cfg = session.config;
  const exp = session.experiment;
  const values = o.values;
  const play = o.phase === 'play' && values;
  const players = PLAYERS.slice(0, cfg.players).map((name, i) => {
    const hand = values?.[i];
    const result = hand ? exp.personResult(values, i) : null;
    return h('div', { class: `lab-player${result ? ` is-${result}` : ''}`, dataset: { player: String(i), result: result ?? '' } },
      h('span', { class: 'lab-player__name' }, name),
      h('span', { class: 'lab-player__hand' },
        play ? h('span', { class: 'lab-player__shake lab-anim-out', style: ms(SHOW), 'aria-hidden': 'true' }, '✊') : null,
        hand ? h('span', { class: `lab-player__emoji${play ? ' lab-anim-in' : ''}`, style: play ? ms(SHOW) : undefined, 'aria-hidden': 'true' }, HAND_INFO[hand].emoji)
          : h('span', { class: 'lab-player__emoji is-unknown', 'aria-hidden': 'true' }, o.phase === 'batch' ? '✊' : '？')),
      h('span', { class: `lab-player__handname${play ? ' lab-anim-in' : ''}`, style: play ? ms(SHOW) : undefined }, hand ? HAND_INFO[hand].name : '―'),
      h('span', { class: `lab-player__result${play ? ' lab-anim-in' : ''}`, style: play ? ms(SHOW + 160) : undefined }, result ? RESULT[result] : ''));
  });
  return h('div', { class: `lab-apparatus lab-apparatus--janken lab-visual is-${o.phase ?? 'idle'}`, dataset: { labApparatus: '', labVisual: 'janken' } },
    play ? h('div', { class: 'lab-janken__call' },
      h('span', { class: 'lab-anim-out', style: ms(SHOW) }, 'じゃんけん…'),
      h('span', { class: 'lab-anim-in lab-janken__pon', style: ms(SHOW) }, 'ぽん！')) : null,
    h('div', { class: `lab-players lab-players--${cfg.players}${o.phase === 'batch' ? ' is-shaking' : ''}` }, players));
}
