/**
 * トレーニング設定画面（出題形式・難易度・問題数）。
 * 問題数の選択可否は問題データの件数から動的に算出する。
 */
import { DIFFICULTIES, MODES, QUESTION_COUNT_OPTIONS } from '../config.js';
import { h, clearElement } from '../utils/helpers.js';

const MODE_DESCRIPTIONS = {
  tree: '枝を組み立てて整理',
  table: 'マス目で整理',
  mix: '樹形図と表を両方',
};

const DIFFICULTY_DESCRIPTIONS = {
  1: '空欄をうめる',
  2: '枝を自分で追加',
  3: 'はじめから作る',
};

export function renderSetupScreen(container, { bank, settings, onBack, onStart }) {
  const current = { ...settings };
  const body = h('div', { class: 'setup__body' });

  const option = (group, value, selected, enabled, content, description) => h('button', {
    type: 'button',
    class: ['option', selected ? 'is-selected' : ''].join(' '),
    'aria-pressed': String(selected),
    title: description,
    disabled: !enabled,
    dataset: { group, value: String(value) },
    onClick: () => {
      current[group] = value;
      render();
    },
  }, content);

  const render = () => {
    current.questionCount = bank.resolveQuestionCount(current.mode, current.difficulty, current.questionCount)
      || current.questionCount;
    const available = bank.countAvailable(current.mode, current.difficulty);
    const counts = bank.getQuestionCountOptions(current.mode, current.difficulty, QUESTION_COUNT_OPTIONS);
    const canStart = available > 0 && current.questionCount <= available;
    clearElement(body);
    // 見出し（出題形式・難易度・問題数）の右に、選んでいる項目の説明・出題可能な問題数を表示する
    const head = (id, label, note, noteClass = '') => h('div', { class: 'setup__head' },
      h('h2', { class: 'setup__label', id }, label),
      h('p', { class: ['setup__note', noteClass].join(' '), 'aria-live': 'polite' }, note));
    body.append(
      h('section', { class: 'setup__group', 'aria-labelledby': 'setup-mode' },
        head('setup-mode', '出題形式', MODE_DESCRIPTIONS[current.mode]),
        h('div', { class: 'option-row option-row--3' }, Object.values(MODES).map((m) => option('mode', m.id, current.mode === m.id, true, [
          h('span', { class: 'option__icon', 'aria-hidden': 'true' }, m.icon),
          h('span', { class: 'option__title' }, m.label),
        ], MODE_DESCRIPTIONS[m.id])))),
      h('section', { class: 'setup__group', 'aria-labelledby': 'setup-difficulty' },
        head('setup-difficulty', '難易度', DIFFICULTY_DESCRIPTIONS[current.difficulty]),
        h('div', { class: 'option-row option-row--3' }, Object.values(DIFFICULTIES).map((d) => option('difficulty', d.id, current.difficulty === d.id, true, [
          h('span', { class: 'option__stars', 'aria-hidden': 'true' }, d.stars),
          h('span', { class: 'option__title' }, d.label),
        ], DIFFICULTY_DESCRIPTIONS[d.id])))),
      h('section', { class: 'setup__group', 'aria-labelledby': 'setup-count' },
        head('setup-count', '問題数', `出題可能な問題：${available}問`, 'setup__available'),
        h('div', { class: 'option-row option-row--4' }, counts.map((c) => option('questionCount', c.count, current.questionCount === c.count, c.enabled, [
          h('span', { class: 'option__count' }, `${c.count}問`),
        ])))),
      h('button', {
        type: 'button',
        class: 'btn btn--primary btn--large btn--wide setup__start',
        disabled: !canStart,
        dataset: { action: 'start' },
        onClick: () => onStart({ ...current }),
      }, canStart ? `${current.questionCount}問のトレーニングを開始！` : '出題できる問題がありません'),
    );
  };

  container.append(
    h('div', { class: 'setup' },
      h('header', { class: 'topbar' },
        h('button', { type: 'button', class: 'btn btn--ghost btn--icon topbar__back', onClick: onBack, 'aria-label': 'タイトルへ戻る', dataset: { action: 'back' } }, '‹ もどる'),
        h('h1', { class: 'topbar__title' }, 'トレーニング設定'),
        h('span', { class: 'topbar__spacer' })),
      body),
  );
  render();
}
