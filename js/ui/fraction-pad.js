/**
 * 確率の入力パネル（分数・整数）。画面内テンキー（number-pad.js）を使い、端末のキーボードは使わない。
 * - 分子・分母はタップ（または「分母へ」「分子へ」・Tabキー）で入力先を切り替える。1けた入れるたびに自動では切り替えない
 * - 「分数」「整数」の切り替え（整数は確率 0・1 を答えるため）
 * - 分子 0〜999、分母 1〜999。未入力（''）と 0 を区別し、先頭の不要な0は整理する
 */
import { NUMBER_INPUT } from '../config.js';
import { h } from '../utils/helpers.js';
import { gcd } from '../utils/fraction.js';
import { applyNumberKey, renderNumberPad } from './number-pad.js';

export const FRACTION_FIELDS = Object.freeze(['numerator', 'denominator']);

/** キー入力を反映した新しい入力（純粋関数）。field は 'numerator' / 'denominator'（整数モードでは無視） */
export function applyFractionKey(input, field, key) {
  const next = { ...input };
  const name = input.mode === 'integer' ? 'integer' : field;
  next[name] = applyNumberKey(input[name] ?? '', key, NUMBER_INPUT.maxDigits);
  return next;
}

/**
 * 「約分する」で約分できるか：分数モードで、分子・分母が入力済み・分母が0でなく、
 * 分子と分母に1より大きい公約数があるとき（0/36 は 0/1 に、36/36 は 1/1 に約分できる）
 */
export function canReduceInput(input) {
  if (input.mode !== 'fraction' || input.numerator === '' || input.denominator === '') return false;
  const n = Number(input.numerator);
  const d = Number(input.denominator);
  if (!Number.isInteger(n) || !Number.isInteger(d) || d <= 0 || n < 0) return false;
  return gcd(n, d) > 1;
}

/** 分子・分母を最大公約数で割った入力（約分できないときはそのまま） */
export function reduceInput(input) {
  if (!canReduceInput(input)) return input;
  const n = Number(input.numerator);
  const d = Number(input.denominator);
  const g = gcd(n, d);
  return { ...input, numerator: String(n / g), denominator: String(d / g) };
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
 *   onKey(key), onField(field), onMode(mode), onReduce() … 「約分する」（約分できないときは押せない）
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
  // 効果音は入力が受け付けられたときに play-screen.js で鳴らす（ボタンの汎用の音は鳴らさない）
  return h('div', { class: 'fpad', role: 'group', 'aria-label': '確率の入力', dataset: { sfxDefault: 'none' } },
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
      isInt ? h('span', { class: 'fpad__switch-space' }) : h('div', { class: 'fpad__side' },
        h('button', {
          type: 'button',
          class: 'btn btn--small btn--secondary fpad__switch',
          dataset: { action: 'fraction-switch' },
          onClick: () => p.onField(other),
        }, other === 'denominator' ? '分母へ ▼' : '分子へ ▲'),
        // 入力した分数を約分する（分子・分母を同じ数で割る）。約分できないときは押せない
        h('button', {
          type: 'button',
          class: 'btn btn--small btn--secondary fpad__reduce',
          disabled: !canReduceInput(input),
          dataset: { action: 'fraction-reduce' },
          onClick: () => p.onReduce?.(),
        }, '約分する'))),
    renderNumberPad({
      value: '',
      showDisplay: false,
      compact: true,
      label: isInt ? '整数の入力' : `${field === 'numerator' ? '分子' : '分母'}の入力`,
      onKey: p.onKey,
    }));
}
