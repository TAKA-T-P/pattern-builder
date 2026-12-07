/**
 * 入試チャレンジ（第8-B段階 Ver. 0.9.1）の設定画面・結果画面。
 * テーマカラーは紺・藍色系（css/exam-challenge.css）。結果は保存しない（このアプリを開いている間だけ）。
 */
import { setChildren } from './dom.js';
import { h, formatDuration } from '../../utils/helpers.js';
import { advTopbar } from './pc-screens.js';
import {
  EXAM_CATEGORIES, EXAM_CONTENTS, EXAM_DIFFICULTIES, EXAM_INFO, EXAM_METHODS, EXAM_MODES, EXAM_QUESTION_COUNTS,
  difficultyLabel, examModeLabel, findExamCategory, scopeLabel, scopesForGrade,
} from '../../advanced/exam/exam-config.js';
import {
  availableByCategory, availableCount, normalizeExamSettings, selectedCategories,
} from '../../advanced/exam/exam-question-manager.js';

const seg = (label, items, cur, onPick, field, note = null) => h('fieldset', { class: 'hatten-field', dataset: { examField: field } },
  h('legend', { class: 'hatten-field__label' }, label),
  h('div', { class: 'hatten-seg' }, items.map((it) => h('button', {
    type: 'button',
    class: `hatten-seg__item${String(it.id) === String(cur) ? ' is-selected' : ''}`,
    'aria-pressed': String(String(it.id) === String(cur)),
    disabled: it.disabled,
    dataset: { examOption: String(it.id), sfx: 'select' },
    onClick: () => onPick(it.id),
  }, it.label, it.desc ? h('small', {}, it.desc) : null))),
  note ? h('p', { class: 'hatten-field__note' }, note) : null);

/**
 * 設定画面
 * @param {object} o { settings, grade, onStart(settings), onBack, onHelp }
 */
export function renderExamSetup(el, o) {
  const s = normalizeExamSettings(o.settings, o.grade);
  const e6 = o.grade === 'elementary6';
  const root = h('div', { class: 'hatten exam exam-setup' });
  const body = h('main', { class: 'hatten-body hatten-setup__body' });
  const draw = () => {
    const counts = availableByCategory(s, o.grade);
    const cats = selectedCategories(s);
    const avail = availableCount(s, o.grade);
    const short = avail < s.questionCount;
    const pick = (key) => (v) => { s[key] = v; draw(); };
    setChildren(body,
      h('div', { class: 'exam-hero' },
        h('p', { class: 'exam-hero__en' }, EXAM_INFO.english),
        h('h2', { class: 'hatten-setup__title', 'data-autofocus': '' }, `${EXAM_INFO.icon} ${EXAM_INFO.name}の設定`),
        h('p', { class: 'exam-hero__catch' }, EXAM_INFO.catchCopy)),
      seg('問題数（大問）', EXAM_QUESTION_COUNTS.map((n) => ({ id: n, label: `${n}問` })), s.questionCount, pick('questionCount'), 'count'),
      seg('解答方式', EXAM_MODES.map((m) => ({ id: m.id, label: `${m.icon} ${m.label}`, desc: m.catch })), s.mode, pick('mode'), 'mode'),
      seg('学習範囲', scopesForGrade(o.grade).map((id) => ({ id, label: scopeLabel(id) })), s.scope, pick('scope'), 'scope',
        e6 ? '小学6年生コースでは、小学6年生までの知識で解ける場合の数の問題が出ます。' : '選んだ学年までに学ぶ知識で解ける問題だけが出ます。'),
      e6 ? null : seg('学習内容', EXAM_CONTENTS.map((c) => ({ id: c.id, label: `${c.icon} ${c.label}` })), s.content, pick('content'), 'content'),
      h('fieldset', { class: 'hatten-field', dataset: { examField: 'combinatorics' } },
        h('legend', { class: 'hatten-field__label' }, '順列・組合せ'),
        h('button', {
          type: 'button',
          role: 'switch',
          class: `exam-switch${s.includeCombinatorics ? ' is-on' : ''}`,
          'aria-checked': String(s.includeCombinatorics),
          dataset: { examOption: 'combinatorics', sfx: 'select' },
          onClick: () => { s.includeCombinatorics = !s.includeCombinatorics; draw(); },
        }, h('span', { class: 'exam-switch__knob', 'aria-hidden': 'true' }), '順列・組合せの発展問題を含める'),
        h('p', { class: 'hatten-field__note' }, 'nPr・nCr などを使うと解きやすい問題も出します（「計算で求めよう！」で学ぶ内容）。')),
      seg('難易度', [...EXAM_DIFFICULTIES.map((d) => ({ id: d.id, label: d.label, desc: d.name })), { id: 'mix', label: 'ミックス', desc: 'いろいろ' }], s.difficulty, pick('difficulty'), 'difficulty'),
      seg('出題方式', EXAM_METHODS.map((m) => ({ id: m.id, label: m.label, desc: m.desc })), s.method, pick('method'), 'method'),
      s.method === 'category' ? h('fieldset', { class: 'hatten-field', dataset: { examField: 'categories' } },
        h('legend', { class: 'hatten-field__label' }, '出題カテゴリ（複数選べます）'),
        h('div', { class: 'hatten-cats' },
          h('button', {
            type: 'button',
            class: `hatten-cat hatten-cat--all${s.categories === 'all' ? ' is-selected' : ''}`,
            dataset: { examCategory: 'all', sfx: 'select' },
            onClick: () => { s.categories = 'all'; draw(); },
          }, 'すべて'),
          EXAM_CATEGORIES.map((c) => {
            const on = s.categories !== 'all' && cats.includes(c.id);
            return h('button', {
              type: 'button',
              class: `hatten-cat${on ? ' is-selected' : ''}${counts[c.id] ? '' : ' is-empty'}`,
              'aria-pressed': String(on),
              dataset: { examCategory: c.id, sfx: 'select' },
              onClick: () => {
                const cur = s.categories === 'all' ? [] : [...s.categories];
                s.categories = on ? cur.filter((x) => x !== c.id) : [...cur, c.id];
                if (!s.categories.length) s.categories = 'all';
                draw();
              },
            }, `${c.icon} ${c.label}`, h('small', {}, `${counts[c.id]}問`));
          }))) : null,
      h('div', { class: `exam-avail${short ? ' is-short' : ''}`, role: 'status', 'aria-live': 'polite', dataset: { examAvailable: String(avail) } },
        h('p', {}, '出題できる問題：', h('strong', {}, `${avail}問`)),
        short ? h('p', { class: 'exam-avail__warn' }, avail
          ? `この設定で出題できる問題は${avail}問です。${avail}問で始めます（ほかの条件の問題で補いません）。`
          : 'この設定に合う問題がありません。学習範囲・学習内容・難易度・カテゴリを変えてみよう。') : null),
      h('p', { class: 'hatten-note' }, '制限時間はありません。結果は保存されません（学習記録には加わりません）。'),
      h('div', { class: 'hatten-setup__actions' },
        h('button', {
          type: 'button',
          class: 'btn btn--primary btn--large',
          dataset: { action: 'exam-start', sfx: 'none' },
          disabled: avail === 0,
          onClick: () => o.onStart({ ...s, categories: s.categories === 'all' ? 'all' : [...s.categories] }),
        }, avail ? `挑戦する（${Math.min(avail, s.questionCount)}問）▶` : '問題がありません')));
  };
  root.append(advTopbar({
    title: `${EXAM_INFO.icon} ${EXAM_INFO.name}`, en: EXAM_INFO.english, onBack: o.onBack, onHelp: o.onHelp,
  }), body);
  el.append(root);
  draw();
}

/**
 * 結果画面
 * @param {object} o { session, summary, retryCount, onRetry, onSame, onOther, onSetup, onMenu }
 */
export function renderExamResult(el, o) {
  const { session, summary: sm } = o;
  const stat = (label, value, key) => h('div', { class: 'hatten-stat', dataset: { examStat: key } }, h('span', { class: 'hatten-stat__label' }, label), h('strong', { class: 'hatten-stat__value' }, value));
  const rows = session.questions.map((qe, i) => {
    const m = sm.marks[i];
    return h('tr', { dataset: { examResultRow: String(i + 1) } },
      h('td', {}, String(i + 1)),
      h('td', {}, findExamCategory(qe.question.category)?.label ?? ''),
      h('td', { class: 'hatten-result__q' }, qe.question.title, h('small', { class: 'exam-result__diff' }, ` ${difficultyLabel(qe.question.difficulty)}`)),
      h('td', { class: 'exam-result__parts' }, m.parts.map((pm, j) => h('span', { class: 'exam-result__part', dataset: { examPartMark: pm } }, `(${j + 1})${pm}`))),
      h('td', { class: 'hatten-result__mark', dataset: { examMark: m.mark } }, m.mark),
      h('td', {}, qe.parts.some((p) => p.hintsUsed) ? `💡${qe.parts.reduce((n, p) => n + p.hintsUsed, 0)}` : ''));
  });
  el.append(h('div', { class: 'hatten exam exam-result hatten-result' },
    advTopbar({ title: `${EXAM_INFO.icon} ${EXAM_INFO.name}`, en: EXAM_INFO.english, onBack: o.onMenu, backLabel: '‹ メニュー' }),
    h('main', { class: 'hatten-body' },
      h('h2', { class: 'hatten-result__title exam-result__title', 'data-autofocus': '' }, 'EXAM CHALLENGE COMPLETE!'),
      h('div', { class: 'hatten-stats' },
        stat('大問数', `${sm.questionCount}問`, 'questions'),
        stat('小問の総数', `${sm.partCount}問`, 'parts'),
        stat('解答方式', examModeLabel(session.mode), 'mode'),
        stat('初回正解', `${sm.firstCorrect}問（${sm.firstCorrectRate}%）`, 'first'),
        stat('自力で正解した小問', `${sm.selfSolved}問`, 'self'),
        stat('解説を確認した小問', `${sm.explanationViewed}問`, 'explanation'),
        stat('ヒントを使った問題', `${sm.hintQuestions}問`, 'hints'),
        stat('学習時間', formatDuration(sm.elapsedMs), 'time')),
      h('p', { class: 'hatten-note' }, '◎ 初回で正解　○ 再挑戦で自力正解　△ 解説を確認（大問：すべて◎なら◎、△があれば△）'),
      h('div', { class: 'hatten-table-wrap' }, h('table', { class: 'hatten-result__table exam-result__table' },
        h('thead', {}, h('tr', {}, ['No.', 'カテゴリ', '問題', '小問', '結果', 'ヒント'].map((t) => h('th', {}, t)))),
        h('tbody', {}, rows))),
      h('div', { class: 'hatten-result__actions' },
        o.retryCount ? h('button', {
          type: 'button', class: 'btn btn--primary', dataset: { action: 'exam-retry', sfx: 'none' }, onClick: o.onRetry,
        }, `🔁 間違えた問題を解き直す（${o.retryCount}問）`) : null,
        h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'exam-same', sfx: 'none' }, onClick: o.onSame }, '同じ問題でもう一度'),
        h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'exam-other', sfx: 'none' }, onClick: o.onOther }, '同じ設定で別の問題'),
        h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'exam-setup', sfx: 'cancel' }, onClick: o.onSetup }, '設定画面へ'),
        h('button', { type: 'button', class: 'btn btn--ghost', dataset: { action: 'exam-menu', sfx: 'cancel' }, onClick: o.onMenu }, '発展学習メニューへ')))));
}
