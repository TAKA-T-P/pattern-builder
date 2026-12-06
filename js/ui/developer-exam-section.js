/**
 * 開発者確認画面：発展学習タブの「入試チャレンジ」（Ver. 0.9.1・第8-B段階）。
 * - 絞り込み：カテゴリ・難易度・学習範囲・学習内容・順列組合せの要否
 * - 一覧：ID・タイトル・カテゴリ・難易度・学習範囲・学習内容・小問（解答形式）・検証の結果
 * - 詳細：小問ごとの正解・正解時の図（解説の色分け）・解説のプレビュー
 * - 試す：学習モード・実戦モードで、任意の小問から通常の演習画面を開く（もともと保存しない）
 * - 全48問を検証：exam-question-validator.js（verify・立式の値・ヒント・解説・図の種類 など）
 */
import { h } from '../utils/helpers.js';
import {
  EXAM_CATEGORIES, EXAM_SCOPES, difficultyLabel, findExamCategory, knowledgeLabel, scopeLabel, ANSWER_TYPES,
} from '../advanced/exam/exam-config.js';
import { EXAM_QUESTIONS } from '../advanced/exam/exam-question-registry.js';
import { validateAllExamQuestions, validateExamQuestion } from '../advanced/exam/exam-question-validator.js';
import { answerText } from '../advanced/exam/exam-answer-validator.js';
import { renderExamExplanation } from './advanced/exam-play-screen.js';

function field(label, control) {
  return h('label', { class: 'dev-field' }, h('span', { class: 'dev-field__label' }, label), control);
}
function select(value, options, onChange, devField) {
  return h('select', { class: 'dev-select', dataset: { devField }, onChange: (e) => onChange(e.target.value) },
    options.map(([v, l]) => h('option', { value: String(v), selected: String(v) === String(value) }, l)));
}
function button(label, action, onClick, variant = 'secondary', extra = {}) {
  return h('button', {
    type: 'button', class: `btn btn--small btn--${variant}`, dataset: { action }, onClick, ...extra,
  }, label);
}

export function initialExamState() {
  return {
    category: 'all', difficulty: 'all', scope: 'all', content: 'all', combinatorics: 'all', detail: null, validation: null,
  };
}

export function filterForDeveloper(st, list = EXAM_QUESTIONS) {
  return list.filter((q) => (st.category === 'all' || q.category === st.category)
    && (st.difficulty === 'all' || String(q.difficulty) === String(st.difficulty))
    && (st.scope === 'all' || q.minGrade === st.scope)
    && (st.content === 'all' || q.learningContent === st.content)
    && (st.combinatorics === 'all' || String(q.requiresCombinatorics) === st.combinatorics));
}

function detailView(q) {
  return h('div', { class: 'dev-exam-detail', dataset: { devExamDetail: q.id } },
    h('p', {}, `問題文：${q.question}`),
    h('p', {}, `必要な知識：${q.requiredKnowledge.map(knowledgeLabel).join('・')}／関連レッスン：${(q.relatedLessons ?? []).join('・') || 'なし'}`),
    q.parts.map((part) => h('details', { class: 'dev-exam-part', dataset: { devExamPart: `${q.id}-${part.id}` } },
      h('summary', {}, `(${part.id}) ${ANSWER_TYPES[part.answerType]}｜正解 ${answerText(part)}${part.formula ? `｜立式 ${part.formula.accepted.join(' / ')}` : ''}${part.formulaAid ? `｜式で計算 ${part.formulaAid.accepted.join(' / ')}` : ''}`),
      h('p', {}, part.question),
      h('ol', {}, part.hints.map((t) => h('li', {}, `ヒント：${t}`))),
      renderExamExplanation(q, part, {}))));
}

export function renderExamSection(m, st, rerender) {
  const list = filterForDeveloper(st);
  const v = st.validation;
  const start = (q, mode, startPart = 0) => m.ctx.startExam?.([q.id], { mode, startPart });
  return h('section', { class: 'dev-card', dataset: { devSection: 'adv-exam' } },
    h('h2', {}, '発展学習：入試チャレンジ確認'),
    h('p', { class: 'dev-note' }, `大問 ${EXAM_QUESTIONS.length}問（${EXAM_CATEGORIES.length}カテゴリ × ★・★★・★★★ 各2問）。「試す」は保存しない通常の演習画面を開きます（学習範囲・学習コースの条件は無視）。`),
    h('div', { class: 'dev-adv-filters' },
      field('カテゴリ', select(st.category, [['all', 'すべて'], ...EXAM_CATEGORIES.map((c) => [c.id, `${c.code} ${c.label}`])], (x) => { st.category = x; rerender(); }, 'exam-category')),
      field('難易度', select(st.difficulty, [['all', 'すべて'], [1, '★'], [2, '★★'], [3, '★★★']], (x) => { st.difficulty = x; rerender(); }, 'exam-difficulty')),
      field('学習範囲', select(st.scope, [['all', 'すべて'], ...EXAM_SCOPES.map((s) => [s.id, s.label])], (x) => { st.scope = x; rerender(); }, 'exam-scope')),
      field('学習内容', select(st.content, [['all', 'すべて'], ['counting', '場合の数'], ['probability', '確率']], (x) => { st.content = x; rerender(); }, 'exam-content')),
      field('順列・組合せ', select(st.combinatorics, [['all', 'すべて'], ['true', '必要'], ['false', '不要']], (x) => { st.combinatorics = x; rerender(); }, 'exam-combinatorics'))),
    h('div', { class: 'dev-actions' },
      button(`全${EXAM_QUESTIONS.length}問を検証する`, 'dev-exam-validate', () => { st.validation = validateAllExamQuestions(); rerender(); }, 'primary')),
    v ? h('div', { class: v.ok ? 'dev-ok' : 'dev-error', dataset: { devExamValidation: v.ok ? 'ok' : 'ng' } },
      v.ok ? `✓ ${v.total}問すべて問題なし（verify・立式の値・ヒント3段階・解説・図の種類・選択肢）` : `⚠ ${v.invalid.length}問に問題があります`,
      v.ok ? null : h('ul', {}, v.invalid.map((r) => h('li', {}, `${r.id}：${r.problems.join('／')}`)))) : null,
    h('p', { class: 'dev-note', dataset: { devExamCount: String(list.length) } }, `表示：${list.length}問`),
    h('div', { class: 'dev-table-wrap' }, h('table', { class: 'dev-table' },
      h('thead', {}, h('tr', {}, ['ID', 'タイトル', 'カテゴリ', '難易度', '学習範囲', '内容', 'nPr等', '小問', '検証', '試す'].map((t) => h('th', {}, t)))),
      h('tbody', {}, list.flatMap((q) => {
        const problems = validateExamQuestion(q);
        const row = h('tr', { dataset: { devExamRow: q.id } },
          h('td', {}, button(q.id, 'dev-exam-detail', () => { st.detail = st.detail === q.id ? null : q.id; rerender(); }, 'ghost')),
          h('td', {}, q.title),
          h('td', {}, findExamCategory(q.category)?.label ?? q.category),
          h('td', {}, difficultyLabel(q.difficulty)),
          h('td', {}, scopeLabel(q.minGrade)),
          h('td', {}, q.learningContent === 'probability' ? '確率' : '場合の数'),
          h('td', {}, q.requiresCombinatorics ? '必要' : ''),
          h('td', {}, q.parts.map((p) => `(${p.id})${ANSWER_TYPES[p.answerType]}`).join(' ')),
          h('td', { dataset: { devExamOk: String(!problems.length) } }, problems.length ? h('details', {}, h('summary', {}, `⚠ ${problems.length}件`), h('ul', {}, problems.map((p) => h('li', {}, p)))) : '✓'),
          h('td', {}, h('div', { class: 'dev-actions' },
            q.parts.map((p, i) => button(`学習(${p.id})`, 'dev-exam-learning', () => start(q, 'learning', i), 'secondary', { dataset: { action: 'dev-exam-learning', exam: q.id, part: String(i) } })),
            button('実戦', 'dev-exam-practice', () => start(q, 'practice', 0), 'secondary', { dataset: { action: 'dev-exam-practice', exam: q.id } }))));
        return st.detail === q.id ? [row, h('tr', {}, h('td', { colspan: '10' }, detailView(q)))] : [row];
      })))));
}
