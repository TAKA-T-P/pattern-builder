/**
 * 入試チャレンジ：小問の答えの入力（整数・分数・選択肢・一次式・図表の選択）。
 * 既存の画面内テンキー（number-pad.js）・分数の入力パネル（fraction-pad.js）を使う。端末のキーボードは使わない。
 * 入力のけた数は小問ごとの上限（最大8けた。exam-answer-validator.js の partMaxDigits）。通常モードの上限は変えない。
 * 立式の小問（学習モード）は既存の数式の作業エリア（formula-workspace.js）を使う（exam-play-screen.js が持つ）。
 */
import { h } from '../../utils/helpers.js';
import { applyNumberKey, renderNumberPad } from '../number-pad.js';
import { canReduceInput, reduceInput, renderFractionPad, switchFractionMode } from '../fraction-pad.js';
import { partMaxDigits } from '../../advanced/exam/exam-answer-validator.js';

/** 立式の小問の答えが分数か */
export const formulaIsFraction = (part) => part.answer.value.includes('/');

/** 小問の空の入力 */
export function emptyInput(part, mode) {
  switch (part.answerType) {
    case 'integer': return { value: '' };
    case 'fraction': return { mode: 'fraction', numerator: '', denominator: '', integer: '' };
    case 'select': return { ids: [] };
    case 'choice': return { id: null };
    case 'linear': return { a: '', b: '' };
    case 'formula':
      if (mode === 'learning') return { tokens: [] };
      return formulaIsFraction(part) ? { mode: 'fraction', numerator: '', denominator: '', integer: '' } : { value: '' };
    default: return {};
  }
}

/** 数値の入力として扱う形（integer・fraction・立式の数値入力） */
export function numericKind(part, input) {
  if (part.answerType === 'integer') return 'integer';
  if (part.answerType === 'fraction') return 'fraction';
  if (part.answerType === 'formula' && !input?.tokens) return formulaIsFraction(part) ? 'fraction' : 'integer';
  return null;
}

/** 分数の入力のキー（けた数は小問の上限） */
export function applyExamFractionKey(part, input, field, key) {
  const next = { ...input };
  const name = input.mode === 'integer' ? 'integer' : field;
  next[name] = applyNumberKey(input[name] ?? '', key, partMaxDigits(part));
  return next;
}

/** 一次式の入力のキー（'±' で符号を切り替える） */
export function applyLinearKey(part, input, field, key) {
  const cur = input[field] ?? '';
  const neg = cur.startsWith('-');
  const digits = neg ? cur.slice(1) : cur;
  if (key === '±') return { ...input, [field]: neg ? digits : `-${digits}` };
  const nextDigits = applyNumberKey(digits, key, 3);
  if (key === 'C') return { ...input, [field]: '' };
  return { ...input, [field]: `${neg ? '-' : ''}${nextDigits}` };
}

/**
 * 数値の入力（整数・分数）
 * @param {object} o { part, input, ui: { field }, practice, disabled, onInput(input), onField(field) }
 */
export function renderNumericInput(o) {
  const kind = numericKind(o.part, o.input);
  if (kind === 'integer') {
    return h('div', { class: 'exa-num', dataset: { examInput: 'integer' } },
      renderNumberPad({
        value: o.input.value ?? '',
        unit: o.part.unit,
        disabled: o.disabled,
        label: '答えの入力',
        onKey: (key) => o.onInput({ ...o.input, value: applyNumberKey(o.input.value ?? '', key, partMaxDigits(o.part)) }),
      }),
      h('p', { class: 'exa-note' }, `${partMaxDigits(o.part)}けたまで入力できます。`));
  }
  return h('div', { class: `exa-frac${o.practice ? ' is-practice' : ''}`, dataset: { examInput: 'fraction' } },
    renderFractionPad({
      input: o.input,
      field: o.ui.field ?? 'numerator',
      onKey: (key) => { if (!o.disabled) o.onInput(applyExamFractionKey(o.part, o.input, o.ui.field ?? 'numerator', key)); },
      onField: (f) => o.onField(f),
      onMode: (m) => o.onInput(switchFractionMode(o.input, m)),
      // 実戦モードでは「約分する」を使わない（ボタンは CSS で隠す）
      onReduce: o.practice ? undefined : () => { if (canReduceInput(o.input)) o.onInput(reduceInput(o.input)); },
    }));
}

/** 選択肢 */
export function renderChoiceInput(o) {
  return h('div', { class: 'exa-choice', role: 'radiogroup', 'aria-label': '答えを選ぶ', dataset: { examInput: 'choice' } },
    o.part.options.map((opt) => h('button', {
      type: 'button',
      role: 'radio',
      class: `exa-choice__opt${o.input.id === opt.id ? ' is-selected' : ''}`,
      'aria-checked': String(o.input.id === opt.id),
      disabled: o.disabled,
      dataset: { examChoice: opt.id, sfx: 'select' },
      onClick: () => o.onInput({ id: opt.id }),
    }, opt.label)));
}

/** 一次式 y＝ax＋b（a・b の枠をタップして入力先を切り替える。± で符号） */
export function renderLinearInput(o) {
  const field = o.ui.field === 'b' ? 'b' : 'a';
  const box = (name) => h('button', {
    type: 'button',
    class: `exa-linear__box${field === name ? ' is-active' : ''}${o.input[name] ? '' : ' is-empty'}`,
    'aria-pressed': String(field === name),
    'aria-label': `${name}：${o.input[name] || '未入力'}`,
    dataset: { linearField: name, sfx: 'tap' },
    onClick: () => o.onField(name),
  }, o.input[name] ? o.input[name].replace('-', '−') : '?');
  return h('div', { class: 'exa-linear', dataset: { examInput: 'linear' } },
    h('p', { class: 'exa-linear__expr' }, 'y ＝ ', box('a'), ' x ＋ ', box('b')),
    h('p', { class: 'exa-note' }, '負の数は「±」で符号を切り替えよう。'),
    h('div', { class: 'exa-linear__pad' },
      renderNumberPad({
        value: '',
        showDisplay: false,
        compact: true,
        disabled: o.disabled,
        label: `${field} の入力`,
        onKey: (key) => o.onInput(applyLinearKey(o.part, o.input, field, key)),
      }),
      h('button', {
        type: 'button', class: 'btn btn--secondary exa-linear__sign', disabled: o.disabled, dataset: { linearKey: '±', sfx: 'tap' }, onClick: () => o.onInput(applyLinearKey(o.part, o.input, field, '±')),
      }, '± 符号')));
}

/** 図・表の選択（選ぶのは左の図で行う。ここは選んだ数と「選択を消す」） */
export function renderSelectInput(o) {
  const n = o.input.ids?.length ?? 0;
  return h('div', { class: 'exa-select', dataset: { examInput: 'select' } },
    h('p', { class: 'exa-select__lead' }, `図・表の${o.part.selectNoun ?? 'もの'}をタップして選ぼう。もう一度タップすると選択を外せるよ。`),
    h('p', { class: 'exa-select__count', 'aria-live': 'polite', dataset: { examSelectCount: String(n) } }, `選んだ${o.part.selectNoun ?? 'もの'}：${n}`),
    h('button', {
      type: 'button', class: 'btn btn--small btn--ghost', disabled: o.disabled || !n, dataset: { action: 'exam-select-clear', sfx: 'cancel' }, onClick: () => o.onInput({ ids: [] }),
    }, '選択をすべて消す'));
}

/** 小問の入力（立式の学習モード以外） */
export function renderAnswerInput(o) {
  switch (o.part.answerType) {
    case 'choice': return renderChoiceInput(o);
    case 'linear': return renderLinearInput(o);
    case 'select': return renderSelectInput(o);
    default: return renderNumericInput(o);
  }
}
