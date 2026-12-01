/**
 * トレーニング設定画面（学習コース・出題形式・出題カテゴリ・難易度・問題数）。
 *
 * カテゴリの選択
 * - 選んだ学習コース・出題形式・難易度で出題できるカテゴリだけを表示する
 * - 複数選択できる。「すべて選択」「すべて解除」あり。1つも選ばれていないと開始できない
 * - 学習コース・出題形式を変えたら、出題できるカテゴリをすべて選んだ状態にする
 * - 難易度を変えて出題できなくなったカテゴリは選択から外す
 * 問題数の選択可否は、固定問題と自動生成で実際に用意できる問題数から決める（最大10問）。
 * 設定はメモリ上だけで保持し、「もう一度トレーニング」では直前の設定を使う。
 */
import { DEFAULT_SETTINGS, DIFFICULTIES, MODES, QUESTION_COUNT_OPTIONS } from '../config.js';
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
  const current = { ...DEFAULT_SETTINGS, ...settings };
  const grades = bank.categories?.grades ?? [
    { id: 'elementary6', label: '小学6年生', description: '' },
    { id: 'junior2', label: '中学2年生', description: '' },
    { id: 'all', label: 'すべて', description: '' },
  ];
  const comparisonText = bank.categories?.comparison?.description ?? '';
  const body = h('div', { class: 'setup__body' });
  const footer = h('div', { class: 'setup__footer' });

  const option = (group, value, selected, enabled, content, description, onClick) => h('button', {
    type: 'button',
    class: ['option', selected ? 'is-selected' : ''].join(' '),
    'aria-pressed': String(selected),
    title: description,
    disabled: !enabled,
    dataset: { group, value: String(value) },
    onClick: onClick ?? (() => {
      current[group] = value;
      if (group === 'grade' || group === 'mode') current.categories = 'all';
      render();
    }),
  }, content);

  const head = (id, label, note, noteClass = '', extra = null) => h('div', { class: 'setup__head' },
    h('h2', { class: 'setup__label', id }, label),
    note !== null ? h('p', { class: ['setup__note', noteClass].join(' '), 'aria-live': 'polite' }, note) : null,
    extra);

  const render = () => {
    const available = bank.getAvailableGroups(current);
    const availableIds = available.map((g) => g.id);
    // 難易度などの変更で出題できなくなったカテゴリは選択から外す
    if (Array.isArray(current.categories)) {
      current.categories = current.categories.filter((id) => availableIds.includes(id));
      if (current.categories.length === availableIds.length && availableIds.length > 0) current.categories = 'all';
    }
    const selectedIds = current.categories === 'all' ? availableIds : current.categories;
    const availability = bank.getAvailability(current);
    current.questionCount = bank.resolveQuestionCount(current, current.questionCount) || current.questionCount;
    const counts = bank.getQuestionCountOptions(current, QUESTION_COUNT_OPTIONS);
    const canStart = selectedIds.length > 0 && availability.count > 0 && current.questionCount <= availability.count;
    const showComparison = selectedIds.length > 0 && bank.canIncludeComparison(current);
    const grade = grades.find((g) => g.id === current.grade) ?? grades[0];

    const setCategories = (ids) => {
      current.categories = ids.length === availableIds.length ? 'all' : ids;
      render();
    };
    const toggleCategory = (id) => {
      const set = new Set(selectedIds);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      setCategories(availableIds.filter((x) => set.has(x)));
    };

    clearElement(body);
    body.append(
      h('section', { class: 'setup__group', 'aria-labelledby': 'setup-grade' },
        head('setup-grade', '学習コース', grade.description),
        h('div', { class: 'option-row option-row--3' }, grades.map((g) => option('grade', g.id, current.grade === g.id, true, [
          h('span', { class: 'option__title' }, g.label),
        ], g.description)))),
      h('section', { class: 'setup__group', 'aria-labelledby': 'setup-mode' },
        head('setup-mode', '出題形式', MODE_DESCRIPTIONS[current.mode]),
        h('div', { class: 'option-row option-row--3' }, Object.values(MODES).map((m) => option('mode', m.id, current.mode === m.id, true, [
          h('span', { class: 'option__icon', 'aria-hidden': 'true' }, m.icon),
          h('span', { class: 'option__title' }, m.short ?? m.label),
        ], MODE_DESCRIPTIONS[m.id])))),
      h('section', { class: 'setup__group', 'aria-labelledby': 'setup-category' },
        head('setup-category', '出題カテゴリ', `${selectedIds.length}/${availableIds.length}カテゴリ`, 'setup__available',
          h('div', { class: 'setup__bulk' },
            h('button', {
              type: 'button', class: 'btn btn--small btn--ghost', dataset: { action: 'categories-all' }, disabled: selectedIds.length === availableIds.length, onClick: () => setCategories(availableIds),
            }, 'すべて選択'),
            h('button', {
              type: 'button', class: 'btn btn--small btn--ghost', dataset: { action: 'categories-none' }, disabled: selectedIds.length === 0, onClick: () => setCategories([]),
            }, 'すべて解除'))),
        h('div', { class: 'option-row option-row--category', role: 'group', 'aria-label': '出題カテゴリ（複数選択できます）' },
          available.map((g) => option('category', g.id, selectedIds.includes(g.id), true, [
            h('span', { class: 'option__icon', 'aria-hidden': 'true' }, g.icon),
            h('span', { class: 'option__title' }, g.label),
          ], g.label, () => toggleCategory(g.id)))),
        selectedIds.length === 0 ? h('p', { class: 'setup__warning', role: 'alert' }, 'カテゴリを1つ以上選ぼう。') : null,
        showComparison ? h('label', { class: 'setup__check' },
          h('input', {
            type: 'checkbox',
            checked: current.includeComparison !== false,
            dataset: { action: 'include-comparison' },
            onChange: (e) => { current.includeComparison = e.target.checked; },
          }),
          h('span', { class: 'setup__check-body' },
            h('span', { class: 'setup__check-title' }, '並べ方と組み合わせ方の比較問題を含める'),
            h('span', { class: 'setup__check-desc' }, comparisonText))) : null),
      h('section', { class: 'setup__group', 'aria-labelledby': 'setup-difficulty' },
        head('setup-difficulty', '難易度', DIFFICULTY_DESCRIPTIONS[current.difficulty]),
        h('div', { class: 'option-row option-row--3' }, Object.values(DIFFICULTIES).map((d) => option('difficulty', d.id, current.difficulty === d.id, true, [
          h('span', { class: 'option__stars', 'aria-hidden': 'true' }, d.stars),
          h('span', { class: 'option__title' }, d.label),
        ], DIFFICULTY_DESCRIPTIONS[d.id])))),
      h('section', { class: 'setup__group', 'aria-labelledby': 'setup-count' },
        head('setup-count', '問題数',
          availability.atLeastMax ? `出題可能な問題：${availability.count}問以上` : `出題可能な問題：${availability.count}問`, 'setup__available'),
        h('div', { class: 'option-row option-row--4' }, counts.map((c) => option('questionCount', c.count, current.questionCount === c.count, c.enabled, [
          h('span', { class: 'option__count' }, `${c.count}問`),
        ])))),
    );
    clearElement(footer);
    footer.append(h('button', {
      type: 'button',
      class: 'btn btn--primary btn--large btn--wide setup__start',
      disabled: !canStart,
      dataset: { action: 'start' },
      onClick: () => onStart({ ...current }),
    }, canStart ? `${current.questionCount}問のトレーニングを開始！`
      : (selectedIds.length === 0 ? 'カテゴリを選んでください' : '出題できる問題がありません')));
  };

  container.append(
    h('div', { class: 'setup' },
      h('header', { class: 'topbar' },
        h('button', { type: 'button', class: 'btn btn--ghost btn--icon topbar__back', onClick: onBack, 'aria-label': 'タイトルへ戻る', dataset: { action: 'back' } }, '‹ もどる'),
        h('h1', { class: 'topbar__title' }, 'トレーニング設定'),
        h('span', { class: 'topbar__spacer' })),
      body,
      footer),
  );
  render();
}
