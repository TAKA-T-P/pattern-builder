/**
 * 確率の入力パネル（分数・整数）。画面内テンキー（number-pad.js）を使い、端末のキーボードは使わない。
 * - 分子・分母はタップ（または「分母へ」「分子へ」・Tabキー）で入力先を切り替える。1けた入れるたびに自動では切り替えない
 * - 「分数」「整数」の切り替え（整数は確率 0・1 を答えるため）
 * - 分子 0〜999、分母 1〜999。未入力（''）と 0 を区別し、先頭の不要な0は整理する
 */
import { NUMBER_INPUT } from '../config.js';
import { h } from '../utils/helpers.js';
import { applyNumberKey, renderNumberPad } from './number-pad.js';

export const FRACTION_FIELDS = Object.freeze(['numerator', 'denominator']);

/** キー入力を反映した新しい入力（純粋関数）。field は 'numerator' / 'denominator'（整数モードでは無視） */
export function applyFractionKey(input, field, key) {
  const next = { ...input };
  const name = input.mode === 'integer' ? 'integer' : field;
  next[name] = applyNumberKey(input[name] ?? '', key, NUMBER_INPUT.maxDigits);
  return next;
}

/** 分数・整数の切り替え（入力していた内容は残す） */
export function switchFractionMode(input, mode) {
  return { ...input, mode };
}

/**
 * @param {object} p
 *   input: { mode, numerator, denominator, integer }
 *   field: 'numerator' | 'denominator'（入力先）
 *   labels: { numerator, denominator } … ★のときの意味のラベル（なければ表示しない）
 *   onKey(key), onField(field), onMode(mode)
 */
export function renderFractionPad(p) {
  const { input, field } = p;
  const isInt = input.mode === 'integer';
  const box = (name, value, label) => h('button', {
    type: 'button',
    class: ['fpad__box', `fpad__box--${name}`, !isInt && field === name ? 'is-active' : '', value === '' ? 'is-empty' : ''].join(' '),
    'aria-pressed': String(!isInt && field === name),
    'aria-label': `${name === 'numerator' ? '分子' : '分母'}：${value === '' ? '未入力' : value}${!isInt && field === name ? '（入力中）' : ''}`,
    dataset: { fractionField: name },
    onClick: () => p.onField(name),
  }, h('span', { class: 'fpad__value' }, value === '' ? '?' : value),
  label ? h('span', { class: 'fpad__label' }, label) : null);

  const display = isInt
    ? h('div', { class: 'fpad__display fpad__display--int', 'aria-live': 'polite' },
      h('div', { class: ['fpad__box', 'fpad__box--integer', 'is-active', input.integer === '' ? 'is-empty' : ''].join(' '), 'aria-label': `整数：${input.integer === '' ? '未入力' : input.integer}` },
        h('span', { class: 'fpad__value' }, input.integer === '' ? '?' : input.integer)))
    : h('div', { class: 'fpad__display', 'aria-live': 'polite' },
      h('div', { class: 'fpad__fraction' },
        box('numerator', input.numerator, p.labels?.numerator),
        h('span', { class: 'fpad__bar', 'aria-hidden': 'true' }),
        box('denominator', input.denominator, p.labels?.denominator)));

  const other = field === 'numerator' ? 'denominator' : 'numerator';
  return h('div', { class: 'fpad', role: 'group', 'aria-label': '確率の入力' },
    h('div', { class: 'fpad__top' },
      h('div', { class: 'fpad__modes', role: 'group', 'aria-label': '入力のしかた' },
        ['fraction', 'integer'].map((mode) => h('button', {
          type: 'button',
          class: `btn btn--small ${input.mode === mode ? 'btn--primary' : 'btn--secondary'} fpad__mode`,
          'aria-pressed': String(input.mode === mode),
          dataset: { fractionMode: mode },
          onClick: () => p.onMode(mode),
        }, mode === 'fraction' ? '分数' : '整数'))),
      display,
      isInt ? h('span', { class: 'fpad__switch-space' }) : h('button', {
        type: 'button',
        class: 'btn btn--small btn--secondary fpad__switch',
        dataset: { action: 'fraction-switch' },
        onClick: () => p.onField(other),
      }, other === 'denominator' ? '分母へ ▼' : '分子へ ▲')),
    renderNumberPad({
      value: '',
      showDisplay: false,
      compact: true,
      label: isInt ? '整数の入力' : `${field === 'numerator' ? '分子' : '分母'}の入力`,
      onKey: p.onKey,
    }));
}
