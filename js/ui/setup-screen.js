/**
 * トレーニング設定画面（学習コース・出題形式・出題カテゴリ・難易度・問題数）。
 *
 * カテゴリの選択
 * - 選んだ学習コース・出題形式・難易度で出題できるカテゴリだけを表示する
 * - 複数選択できる。「すべて選択」「すべて解除」あり。1つも選ばれていないと開始できない
 * - 学習コース・出題形式を変えたら、出題できるカテゴリをすべて選んだ状態にする
 * - 難易度を変えて出題できなくなったカテゴリは選択から外す
 * 並び順（上から）：開始ボタン（ヘッダーのすぐ下・上に固定）／問題数／学習内容／出題形式／難易度／出題カテゴリ／比較問題
 * 学習コース（小学6年生以上／中学2年生以上）はタイトル画面で選ぶ（この画面には表示しない）。
 * 学習内容（場合の数・確率・ミックス）は中学2年生・すべてのコースで選ぶ（小学6年生は場合の数だけなので表示しない）。
 * 学習コースを変えると、そのコースの学習内容の初期値（中2：確率、すべて：ミックス）にする。
 * 比較問題のチェックは、学習内容が場合の数・ミックスのときだけ表示する。
 * 問題数は1問から10問までをスライダーで選ぶ。上限は、固定問題と自動生成で実際に用意できる問題数（最大10問）。
 * 設定はメモリ上だけで保持し、「もう一度トレーニング」では直前の設定を使う。
 */
import {
  DEFAULT_SETTINGS, DIFFICULTIES, LEARNING_CONTENTS, LEARNING_CONTENTS_BY_GRADE, MODES, QUESTION_COUNT_OPTIONS,
} from '../config.js';
import { resolveLearningContent } from '../core/question-manager.js';
import { h, clearElement } from '../utils/helpers.js';
import { sfx } from '../audio/sound-manager.js';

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

const MAX_QUESTION_COUNT = Math.max(...QUESTION_COUNT_OPTIONS);

/** スライダーの塗りつぶしの割合（1問のとき0%、最大のとき100%） */
function fillPercent(value, max) {
  return max > 1 ? `${((value - 1) / (max - 1)) * 100}%` : '100%';
}

export function renderSetupScreen(container, {
  bank, settings, onBack, onStart, notice = null,
}) {
  const current = { ...DEFAULT_SETTINGS, ...settings };
  current.learningContent = resolveLearningContent(current);
  const comparisonText = bank.categories?.comparison?.description ?? '';
  const body = h('div', { class: 'setup__body' });
  // 開始ボタンはヘッダーのすぐ下に置き、ヘッダーと一緒に画面の上に固定する
  const startBar = h('div', { class: 'setup__startbar' });

  const option = (group, value, selected, enabled, content, description, onClick) => h('button', {
    type: 'button',
    class: ['option', selected ? 'is-selected' : ''].join(' '),
    'aria-pressed': String(selected),
    title: description,
    disabled: !enabled,
    // 効果音：選択（カテゴリの選択を外すときは選択解除の音）
    dataset: { group, value: String(value), sfx: group === 'category' && selected ? 'deselect' : 'select' },
    onClick: onClick ?? (() => {
      current[group] = value;
      if (group === 'grade' || group === 'mode' || group === 'learningContent') current.categories = 'all';
      // 学習コースを変えたら、そのコースの学習内容の初期値にする
      if (group === 'grade') current.learningContent = (LEARNING_CONTENTS_BY_GRADE[value] ?? LEARNING_CONTENTS_BY_GRADE.all).default;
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
    // 問題数：1問から、出題できる問題数（最大10問）までをスライダーで選ぶ
    const maxCount = Math.min(MAX_QUESTION_COUNT, availability.count);
    // current.questionCount は選んだ数（希望）として保ち、出題できる数が少ないときだけ表示・開始で上限に合わせる
    // （カテゴリを一時的に外して出題数が減っても、選んだ数は失わない）
    const effectiveCount = () => Math.max(1, Math.min(current.questionCount || 1, maxCount || 1));
    const showComparison = selectedIds.length > 0 && bank.canIncludeComparison(current);
    const contentOptions = (LEARNING_CONTENTS_BY_GRADE[current.grade] ?? LEARNING_CONTENTS_BY_GRADE.all).options;
    const contentDefs = new Map((bank.categories?.learningContents ?? []).map((c) => [c.id, c]));
    const contentDescription = (id) => contentDefs.get(id)?.description ?? LEARNING_CONTENTS[id].description;
    const startState = () => ({
      canStart: selectedIds.length > 0 && maxCount > 0,
      emptyReason: selectedIds.length === 0 ? 'カテゴリを選んでください' : '出題できる問題がありません',
    });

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

    // スライダーを動かしている間は画面を作り直さず、表示している数と開始ボタンだけを書き換える
    const countValue = h('output', { class: 'count-slider__value', 'aria-live': 'polite', dataset: { countValue: '' } }, `${effectiveCount()}問`);
    const slider = h('input', {
      type: 'range',
      class: 'count-slider__input',
      min: '1',
      max: String(Math.max(1, maxCount)),
      step: '1',
      value: String(effectiveCount()),
      disabled: maxCount < 1,
      'aria-label': '問題数',
      'aria-valuetext': `${effectiveCount()}問`,
      dataset: { action: 'question-count' },
      onInput: (e) => {
        current.questionCount = Number(e.target.value);
        e.target.setAttribute('aria-valuetext', `${current.questionCount}問`);
        countValue.textContent = `${current.questionCount}問`;
        e.target.style.setProperty('--fill', fillPercent(current.questionCount, maxCount));
        renderStart();
      },
      // ドラッグ中は鳴らさず、操作が確定したとき（change）に1回だけ
      onChange: () => sfx('select'),
    });
    slider.style.setProperty('--fill', fillPercent(effectiveCount(), maxCount));

    clearElement(body);
    // ネイティブの append は null を文字列「null」として追加するので、表示しない項目（null）を除く
    body.append(...[
      // レッスンから来たとき：おすすめ設定であることと、出題できるように変えた内容を表示する
      notice ? h('section', { class: 'setup__notice', role: 'note', dataset: { lessonNotice: '' } },
        h('p', { class: 'setup__notice-title' }, notice.title),
        ...(notice.lines ?? []).map((line) => h('p', { class: 'setup__notice-line' }, line))) : null,
      h('section', { class: 'setup__group', 'aria-labelledby': 'setup-count' },
        head('setup-count', '問題数',
          availability.atLeastMax ? `出題可能な問題：${availability.count}問以上` : `出題可能な問題：${availability.count}問`, 'setup__available'),
        h('div', { class: 'count-slider' },
          countValue,
          h('div', { class: 'count-slider__track' },
            slider,
            h('div', { class: 'count-slider__scale', 'aria-hidden': 'true' },
              h('span', {}, '1問'),
              h('span', {}, `${Math.max(1, maxCount)}問`))))),
      // 学習内容（小学6年生は場合の数だけなので表示しない）
      contentOptions.length > 1 ? h('section', { class: 'setup__group', 'aria-labelledby': 'setup-content' },
        head('setup-content', '学習内容', contentDescription(current.learningContent)),
        h('div', { class: 'option-row option-row--3' }, contentOptions.map((id) => option('learningContent', id, current.learningContent === id, true, [
          h('span', { class: 'option__icon', 'aria-hidden': 'true' }, LEARNING_CONTENTS[id].icon),
          h('span', { class: 'option__title' }, LEARNING_CONTENTS[id].label),
        ], contentDescription(id))))) : null,
      h('section', { class: 'setup__group', 'aria-labelledby': 'setup-mode' },
        head('setup-mode', '出題形式', MODE_DESCRIPTIONS[current.mode]),
        h('div', { class: 'option-row option-row--3' }, Object.values(MODES).map((m) => option('mode', m.id, current.mode === m.id, true, [
          h('span', { class: 'option__icon', 'aria-hidden': 'true' }, m.icon),
          h('span', { class: 'option__title' }, m.short ?? m.label),
        ], MODE_DESCRIPTIONS[m.id])))),
      h('section', { class: 'setup__group', 'aria-labelledby': 'setup-difficulty' },
        head('setup-difficulty', '難易度', DIFFICULTY_DESCRIPTIONS[current.difficulty]),
        h('div', { class: 'option-row option-row--3' }, Object.values(DIFFICULTIES).map((d) => option('difficulty', d.id, current.difficulty === d.id, true, [
          h('span', { class: 'option__stars', 'aria-hidden': 'true' }, d.stars),
          h('span', { class: 'option__title' }, d.label),
        ], DIFFICULTY_DESCRIPTIONS[d.id])))),
      h('section', { class: 'setup__group', 'aria-labelledby': 'setup-category' },
        head('setup-category', '出題カテゴリ', `${selectedIds.length}/${availableIds.length}カテゴリ`, 'setup__available',
          h('div', { class: 'setup__bulk' },
            h('button', {
              type: 'button', class: 'btn btn--small btn--ghost', dataset: { action: 'categories-all', sfx: 'confirm' }, disabled: selectedIds.length === availableIds.length, onClick: () => setCategories(availableIds),
            }, 'すべて選択'),
            h('button', {
              type: 'button', class: 'btn btn--small btn--ghost', dataset: { action: 'categories-none', sfx: 'confirm' }, disabled: selectedIds.length === 0, onClick: () => setCategories([]),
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
            onChange: (e) => {
              current.includeComparison = e.target.checked;
              sfx(e.target.checked ? 'select' : 'deselect');
            },
          }),
          h('span', { class: 'setup__check-body' },
            h('span', { class: 'setup__check-title' }, '並べ方と組み合わせ方の比較問題を含める'),
            h('span', { class: 'setup__check-desc' }, comparisonText))) : null),
    ].filter(Boolean));

    // 開始ボタン（ヘッダーのすぐ下）
    const renderStart = () => {
      const { canStart, emptyReason } = startState();
      clearElement(startBar);
      startBar.append(h('button', {
        type: 'button',
        class: 'btn btn--primary btn--large btn--wide setup__start',
        disabled: !canStart,
        // 開始の音は、問題の準備ができてセッションを始めるとき（app.js）に鳴らす
        dataset: { action: 'start', sfx: 'none' },
        onClick: () => onStart({ ...current, questionCount: effectiveCount() }),
      }, canStart ? `${effectiveCount()}問のトレーニングを開始！` : emptyReason));
    };
    renderStart();
  };

  container.append(
    h('div', { class: 'setup' },
      h('div', { class: 'setup__top' },
        h('header', { class: 'topbar' },
          h('button', { type: 'button', class: 'btn btn--ghost btn--icon topbar__back', onClick: onBack, 'aria-label': 'タイトルへ戻る', dataset: { action: 'back', sfx: 'cancel' } }, '‹ もどる'),
          h('h1', { class: 'topbar__title' }, 'トレーニング設定'),
          h('span', { class: 'topbar__spacer' })),
        startBar),
      body),
  );
  render();
}
