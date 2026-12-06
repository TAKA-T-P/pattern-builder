/**
 * 発展学習の画面（第8-A段階 Ver. 0.9.0）：
 *   発展学習メニュー → 計算で求めよう！（チュートリアル／問題演習） → レッスン一覧／演習の設定 → … → 演習の結果
 * 結果・受講状況は保存しない（このアプリを開いている間だけ）。テーマカラーはオレンジ・アンバー系（css/advanced-learning.css）。
 */
import { setChildren } from './dom.js';
import { h, formatDuration } from '../../utils/helpers.js';
import { renderSoundToggle } from '../sound-toggle.js';
import {
  ADVANCED_INFO, ANSWER_MODES, PC_DIFFICULTIES, PC_INFO, QUESTION_COUNTS, answerModeLabel, categoriesForGrade, findCategory,
} from '../../advanced/advanced-config.js';
import { availableCategories } from '../../advanced/generators/pc-generator.js';
import { EXAM_INFO } from '../../advanced/exam/exam-config.js';

/** 発展学習の共通の上部バー */
export function advTopbar({
  title, en, onBack, onHelp, backLabel = '‹ もどる', extra = null,
}) {
  return h('header', { class: 'topbar adv-topbar' },
    h('button', {
      type: 'button', class: 'btn btn--ghost btn--icon topbar__back', onClick: onBack, dataset: { action: 'back', sfx: 'cancel' },
    }, backLabel),
    h('h1', { class: 'topbar__title adv-topbar__title' }, title, en ? h('span', { class: 'adv-topbar__en' }, en) : null),
    h('div', { class: 'adv-topbar__tools' },
      extra,
      renderSoundToggle('adv-topbar__sound'),
      onHelp ? h('button', {
        type: 'button', class: 'btn btn--ghost btn--icon', 'aria-label': 'あそびかた', title: 'あそびかた', onClick: onHelp, dataset: { action: 'adv-help' },
      }, '？') : null));
}

const card = ({
  action, icon, title, sub, desc, onClick, cls = '',
}) => h('button', {
  type: 'button', class: `adv-card ${cls}`, onClick, dataset: { action, sfx: 'select' },
},
h('span', { class: 'adv-card__icon', 'aria-hidden': 'true' }, icon),
h('span', { class: 'adv-card__body' },
  h('span', { class: 'adv-card__title' }, title, sub ? h('small', { class: 'adv-card__sub' }, sub) : null),
  h('span', { class: 'adv-card__desc' }, desc)),
h('span', { class: 'adv-card__arrow', 'aria-hidden': 'true' }, '›'));

/** 発展学習メニュー（計算で求めよう！・入試チャレンジ。どちらも最初から選べる） */
export function renderAdvancedMenu(el, o) {
  el.append(h('div', { class: 'adv adv-menu' },
    advTopbar({
      title: `🧠 ${ADVANCED_INFO.name} `, en: ADVANCED_INFO.english, onBack: o.onBack, onHelp: o.onHelp,
    }),
    h('main', { class: 'adv-body' },
      h('p', { class: 'adv-lead', 'data-autofocus': '' }, ADVANCED_INFO.intro),
      h('div', { class: 'adv-grid' },
        card({
          action: 'pc', icon: '🧮', title: PC_INFO.name, sub: PC_INFO.subtitle, desc: PC_INFO.intro, onClick: o.onPc, cls: 'adv-card--pc',
        }),
        o.onExam ? card({
          action: 'exam', icon: EXAM_INFO.icon, title: EXAM_INFO.name, sub: EXAM_INFO.english, desc: EXAM_INFO.catchCopy, onClick: o.onExam, cls: 'adv-card--exam',
        }) : null))));
}

/** 順列・組合せのメニュー（チュートリアル・問題演習。どちらも最初から選べる） */
export function renderPcMenu(el, o) {
  el.append(h('div', { class: 'adv adv-pc-menu' },
    advTopbar({
      title: `🧮 ${PC_INFO.name} `, en: PC_INFO.english, onBack: o.onBack, onHelp: o.onHelp,
    }),
    h('main', { class: 'adv-body' },
      h('div', { class: 'adv-hero' },
        h('p', { class: 'adv-hero__sub' }, PC_INFO.subtitle),
        h('p', { class: 'adv-hero__catch', 'data-autofocus': '' }, PC_INFO.catchCopy),
        h('ol', { class: 'adv-flow', 'aria-label': '学習の流れ' }, ['考える！', '式をつくる！', '式をひろげる！', '自動計算！', '答え合わせ！'].map((t, i) => h('li', { class: `adv-flow__item is-${i + 1}` }, t)))),
      h('div', { class: 'adv-grid' },
        card({
          action: 'pc-tutorial', icon: '📘', title: 'チュートリアル', desc: '階乗・順列・組合せの意味と、式の作り方を基礎から学ぼう。', onClick: o.onTutorial, cls: 'adv-card--tutorial',
        }),
        card({
          action: 'pc-practice', icon: '✏️', title: '問題演習', desc: '問題文を読み、正しい数式を組み立てる練習をしよう。', onClick: o.onPractice, cls: 'adv-card--practice',
        })),
      h('p', { class: 'adv-note' }, '発展学習の結果は保存されません（学習記録には加わりません）。'))));
}

/** チュートリアルのレッスン一覧（すべて自由に選べる） */
export function renderPcLessonSelect(el, o) {
  el.append(h('div', { class: 'adv adv-lessons' },
    advTopbar({ title: '📘 チュートリアル', en: 'TUTORIAL', onBack: o.onBack, onHelp: o.onHelp }),
    h('main', { class: 'adv-body' },
      h('p', { class: 'adv-lead', 'data-autofocus': '' }, 'どのレッスンからでも始められるよ。'),
      h('ol', { class: 'adv-lesson-list' }, o.lessons.map((l) => h('li', {},
        h('button', {
          type: 'button', class: 'adv-lesson-item', dataset: { pcLesson: l.id, sfx: 'select' }, onClick: () => o.onSelect(l.id),
        },
        h('span', { class: 'adv-lesson-item__code' }, l.id),
        h('span', { class: 'adv-lesson-item__body' },
          h('span', { class: 'adv-lesson-item__title' }, l.title),
          h('span', { class: 'adv-lesson-item__goal' }, l.goal)),
        h('span', { class: 'adv-lesson-item__pages' }, `${l.pages.length}ページ`))))))));
}

// ---------------------------------------------------------------- 問題演習の設定
/**
 * @param {object} o { settings, grade, onStart(settings), onBack, onHelp }
 */
export function renderPcSetup(el, o) {
  const s = { ...o.settings };
  const root = h('div', { class: 'adv adv-setup' });
  const body = h('main', { class: 'adv-body adv-setup__body' });
  const draw = () => {
    const avail = availableCategories(o.grade, s.difficulty).map((c) => c.id);
    const all = categoriesForGrade(o.grade);
    let selected = s.categories === 'all' ? avail : s.categories.filter((c) => avail.includes(c));
    const seg = (label, items, cur, onPick, field) => h('fieldset', { class: 'adv-field', dataset: { pcField: field } },
      h('legend', { class: 'adv-field__label' }, label),
      h('div', { class: 'adv-seg' }, items.map((it) => h('button', {
        type: 'button',
        class: `adv-seg__item${String(it.id) === String(cur) ? ' is-selected' : ''}`,
        'aria-pressed': String(String(it.id) === String(cur)),
        dataset: { pcOption: String(it.id), sfx: 'select' },
        onClick: () => { onPick(it.id); draw(); },
      }, it.label, it.desc ? h('small', {}, it.desc) : null))));
    setChildren(body,
      h('h2', { class: 'adv-setup__title', 'data-autofocus': '' }, '✏️ 問題演習の設定'),
      seg('問題数', QUESTION_COUNTS.map((n) => ({ id: n, label: `${n}問` })), s.questionCount, (v) => { s.questionCount = v; }, 'count'),
      seg('解答方式', ANSWER_MODES.map((m) => ({ id: m.id, label: `${m.icon} ${m.label}`, desc: m.catch })), s.mode, (v) => { s.mode = v; }, 'mode'),
      seg('難易度', PC_DIFFICULTIES.map((d) => ({ id: d.id, label: d.label, desc: d.name })), s.difficulty, (v) => { s.difficulty = v; }, 'difficulty'),
      h('fieldset', { class: 'adv-field', dataset: { pcField: 'categories' } },
        h('legend', { class: 'adv-field__label' }, '出題カテゴリ（複数選べます）'),
        h('div', { class: 'adv-cats' },
          h('button', {
            type: 'button',
            class: `adv-cat adv-cat--all${selected.length === avail.length ? ' is-selected' : ''}`,
            dataset: { pcCategory: 'all', sfx: 'select' },
            onClick: () => { s.categories = 'all'; draw(); },
          }, 'すべて'),
          all.map((c) => {
            const can = avail.includes(c.id);
            const on = can && selected.includes(c.id);
            return h('button', {
              type: 'button',
              class: `adv-cat${on ? ' is-selected' : ''}`,
              'aria-pressed': String(on),
              disabled: !can,
              title: can ? '' : 'この難易度の問題はありません',
              dataset: { pcCategory: c.id, sfx: 'select' },
              onClick: () => {
                selected = on ? selected.filter((x) => x !== c.id) : [...selected, c.id];
                s.categories = selected.length === avail.length ? 'all' : selected;
                draw();
              },
            }, `${c.icon} ${c.label}`, can ? null : h('small', {}, 'この難易度にはありません'));
          }))),
      h('p', { class: 'adv-note' }, '制限時間はありません。自動計算は何回でも使えます。'),
      h('div', { class: 'adv-setup__actions' },
        h('button', {
          type: 'button', class: 'btn btn--primary btn--large', dataset: { action: 'pc-start', sfx: 'none' }, disabled: selected.length === 0, onClick: () => o.onStart({ ...s, categories: s.categories === 'all' ? 'all' : [...selected] }),
        }, selected.length ? '学習開始 ▶' : 'カテゴリを選ぼう')),
    );
  };
  root.append(advTopbar({ title: '✏️ 問題演習', en: 'PRACTICE', onBack: o.onBack, onHelp: o.onHelp }), body);
  el.append(root);
  draw();
}

// ---------------------------------------------------------------- 演習の結果
/**
 * @param {object} o { session, summary, onRetry, onAgain, onSetup, onMenu }
 */
export function renderPcResult(el, o) {
  const { summary: sm, session } = o;
  const stat = (label, value, key) => h('div', { class: 'adv-stat', dataset: { pcStat: key } }, h('span', { class: 'adv-stat__label' }, label), h('strong', { class: 'adv-stat__value' }, value));
  const rows = session.questions.map((e, i) => h('tr', { dataset: { pcResultRow: String(i + 1) } },
    h('td', {}, String(i + 1)),
    h('td', {}, findCategory(e.question.category)?.label ?? e.question.category),
    h('td', { class: 'adv-result__q' }, e.question.question),
    h('td', { class: 'adv-result__mark', dataset: { pcMark: sm.marks[i] } }, sm.marks[i]),
    h('td', {}, e.hintsUsed ? `💡${e.hintsUsed}` : '')));
  el.append(h('div', { class: 'adv adv-result' },
    advTopbar({ title: '✏️ 問題演習', en: 'PRACTICE', onBack: o.onMenu, backLabel: '‹ メニュー' }),
    h('main', { class: 'adv-body' },
      h('h2', { class: 'adv-result__title', 'data-autofocus': '' }, 'PRACTICE COMPLETE!'),
      h('div', { class: 'adv-stats' },
        stat('出題数', `${sm.total}問`, 'total'),
        stat('解答方式', answerModeLabel(session.settings.mode), 'mode'),
        stat('初回正解', `${sm.firstCorrect}問（${sm.firstCorrectRate}%）`, 'first'),
        stat('自力正解', `${sm.selfSolved}問`, 'self'),
        stat('解説を確認', `${sm.explanationViewed}問`, 'explanation'),
        stat('ヒントの使用', `${sm.hintsUsed}回`, 'hints'),
        stat('学習時間', formatDuration(sm.durationMs), 'time'),
        stat('立式の初回正解', `${sm.formulaFirstCorrect} / ${sm.formulaTotal}`, 'formula'),
        sm.showExpansionRate && sm.expansionTotal ? stat('展開式の初回正解', `${sm.expansionFirstCorrect} / ${sm.expansionTotal}`, 'expansion') : null),
      h('p', { class: 'adv-note' }, '◎ 初回で正解　○ 再挑戦で正解　△ 解説を確認'),
      h('div', { class: 'adv-table-wrap' }, h('table', { class: 'adv-result__table' },
        h('thead', {}, h('tr', {}, ['No.', 'カテゴリ', '問題', '結果', 'ヒント'].map((t) => h('th', {}, t)))),
        h('tbody', {}, rows))),
      h('div', { class: 'adv-result__actions' },
        sm.retryTargets.length ? h('button', {
          type: 'button', class: 'btn btn--primary', dataset: { action: 'pc-retry', sfx: 'none' }, onClick: () => o.onRetry(sm.retryTargets),
        }, `🔁 間違えた問題の解き直し（${sm.retryTargets.length}問）`) : null,
        h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'pc-again', sfx: 'none' }, onClick: o.onAgain }, '同じ設定でもう一度'),
        h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'pc-setup', sfx: 'cancel' }, onClick: o.onSetup }, '設定画面へ'),
        h('button', { type: 'button', class: 'btn btn--ghost', dataset: { action: 'pc-menu', sfx: 'cancel' }, onClick: o.onMenu }, '発展学習メニューへ')))));
}
