/**
 * 開発者確認画面（固定問題・自動生成・レッスン・段位認定・データ検証の5つのタブ）と、レッスン詳細。
 * 状態（タブ・絞り込み・並べ替え・ページ・生成した問題・検証結果）は developer-manager.js がメモリ上に持つ。
 * 一覧では樹形図・表を描かない（詳細画面で描く）。
 */
import {
  DEVELOPER, DIFFICULTIES, LEARNING_CONTENTS, MODES,
} from '../config.js';
import { h, clearElement } from '../utils/helpers.js';
import {
  GRADE_LABELS, SORT_KEYS, defaultFilters, filterEntries, paginate, sortEntries, summaryRow,
} from '../developer/developer-question-catalog.js';
import {
  COMPARISON_GROUPS, filterTemplates, newSeed, normalizeForm, parseSeed, templateConditions, templateList,
} from '../developer/developer-generator.js';
import { issueToText, reportToJson, reportToText } from '../developer/developer-validator.js';
import { copyWithToast, downloadText, safeFileName } from '../developer/developer-io.js';
import { checkQuestion } from '../developer/developer-validator.js';
import { lessonCode } from './lesson-screen.js';
import { renderRankTab } from './developer-rank-tab.js';
import { renderQuestTab } from './developer-quest-tab.js';
import { renderLabTab } from './developer-lab-tab.js';
import { renderAdvancedTab } from './developer-advanced-tab.js';

export const TABS = Object.freeze([
  { id: 'fixed', label: '固定問題' },
  { id: 'generator', label: '自動生成' },
  { id: 'lessons', label: 'レッスン' },
  { id: 'rank', label: '段位認定' },
  { id: 'quest', label: 'クエスト' },
  { id: 'lab', label: '確率実験室' },
  { id: 'advanced', label: '発展学習' },
  { id: 'validation', label: 'データ検証' },
]);

const CONTENT_OPTIONS = [['all', 'すべて'], ['counting', '場合の数'], ['probability', '確率']];
const TYPE_OPTIONS = [['all', 'すべて'], ['tree', '樹形図'], ['table', '表']];
const DIFF_OPTIONS = [['all', 'すべて'], ['1', '★'], ['2', '★★'], ['3', '★★★']];
const GRADE_OPTIONS = [['all', 'すべて'], ['elementary6', '小6以上'], ['junior2', '中2以上']];

// ---------------------------------------------------------------- 部品
function selectField(label, value, options, onChange, field) {
  const select = h('select', {
    class: 'dev-select', dataset: { devField: field }, onChange: (e) => onChange(e.target.value),
  }, options.map(([v, l, disabled]) => h('option', { value: String(v), selected: String(v) === String(value), disabled: Boolean(disabled) }, l)));
  return h('label', { class: 'dev-field' }, h('span', { class: 'dev-field__label' }, label), select);
}

function btn(label, action, onClick, variant = 'secondary', extra = {}) {
  return h('button', {
    type: 'button', class: `btn btn--small btn--${variant}`, dataset: { action }, onClick, ...extra,
  }, label);
}

function pager(p, onPage) {
  if (p.pages <= 1) return null;
  return h('nav', { class: 'dev-pager', 'aria-label': 'ページ' },
    btn('‹ 前へ', 'dev-page-prev', () => onPage(p.page - 1), 'secondary', { disabled: p.page === 0 }),
    h('span', { class: 'dev-pager__pos', dataset: { devPage: String(p.page + 1) } }, `${p.page + 1} / ${p.pages} ページ`),
    btn('次へ ›', 'dev-page-next', () => onPage(p.page + 1), 'secondary', { disabled: p.page >= p.pages - 1 }));
}

const groupLabelOf = (categories) => (id) => categories?.groups?.find((g) => g.id === id)?.label ?? id;

function jsonModal(m, title, data) {
  const text = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
  m.screens.openModal({
    title,
    className: 'modal--wide modal--dev',
    body: h('pre', { class: 'dev-json', tabindex: '0' }, text),
    actions: [
      { label: 'コピー', variant: 'secondary', onClick: () => copyWithToast(text) },
      { label: 'とじる', variant: 'primary', sfx: 'cancel', onClick: (close) => close() },
    ],
  });
}

// ---------------------------------------------------------------- 開発者確認画面
/**
 * @param {HTMLElement} el
 * @param {object} m DeveloperManager
 */
export function renderDeveloperHome(el, m) {
  const d = m.data;
  const stat = (label, value, sub, key) => h('div', { class: 'dev-stat', dataset: { devCount: key } },
    h('div', { class: 'dev-stat__label' }, label),
    h('div', { class: 'dev-stat__value' }, value),
    sub ? h('div', { class: 'dev-stat__sub' }, sub) : null);
  const pair = (valid, raw) => (valid === raw ? null : `読み込み ${raw} ／ 有効 ${valid}`);
  const panel = h('div', { class: 'dev-panel', role: 'tabpanel', dataset: { devPanel: m.state.tab } });
  const tabs = h('div', { class: 'dev-tabs', role: 'tablist', 'aria-label': '確認する内容' }, TABS.map((t) => h('button', {
    type: 'button',
    role: 'tab',
    class: `dev-tab${t.id === m.state.tab ? ' is-active' : ''}`,
    'aria-selected': String(t.id === m.state.tab),
    dataset: { devTab: t.id },
    onClick: () => {
      if (m.state.tab === t.id) return;
      m.saveScroll();
      m.state.tab = t.id;
      for (const b of tabs.children) {
        const on = b.dataset.devTab === t.id;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', String(on));
      }
      renderPanel(panel, m);
      m.restoreScroll();
    },
  }, t.label)));
  el.append(h('div', { class: 'dev dev--home' },
    h('header', { class: 'dev-header' },
      btn('‹ タイトルへ', 'dev-exit', () => m.exit(), 'ghost'),
      h('h1', { class: 'dev-header__title', 'data-autofocus': '' }, '開発者確認画面'),
      h('span', { class: 'dev-badge', dataset: { devMode: '' } }, 'DEV MODE'),
      h('span', { class: 'dev-header__ver', dataset: { devVersion: m.version } }, `Ver. ${m.version}`)),
    h('main', { class: 'dev-main' },
      h('section', { class: 'dev-summary', 'aria-label': '収録データの概要' },
        stat('通常の固定問題', `${d.fixed.validCount}問`, pair(d.fixed.validCount, d.fixed.rawCount), 'fixed'),
        stat('自動生成テンプレート', `${d.templateCount}種類`, null, 'templates'),
        stat('レッスン', `${d.lessonValidCount}種類`, pair(d.lessonValidCount, d.lessonRawCount), 'lessons'),
        stat('レッスン専用問題', `${d.lessonQuestions.validCount}問`, pair(d.lessonQuestions.validCount, d.lessonQuestions.rawCount), 'lesson-questions'),
        stat('出題カテゴリ', `${d.categoryCount}種類`, null, 'categories')),
      tabs,
      panel)));
  renderPanel(panel, m);
}

function renderPanel(panel, m) {
  clearElement(panel);
  panel.dataset.devPanel = m.state.tab;
  if (m.state.tab === 'generator') renderGeneratorTab(panel, m);
  else if (m.state.tab === 'lessons') renderLessonsTab(panel, m);
  else if (m.state.tab === 'validation') renderValidationTab(panel, m);
  else if (m.state.tab === 'rank') renderRankTab(panel, m);
  else if (m.state.tab === 'quest') renderQuestTab(panel, m);
  else if (m.state.tab === 'lab') renderLabTab(panel, m);
  else if (m.state.tab === 'advanced') renderAdvancedTab(panel, m);
  else renderFixedTab(panel, m);
}

// ---------------------------------------------------------------- 固定問題
function renderFixedTab(panel, m) {
  const st = m.state.fixed;
  const categories = m.data.categories;
  const cat = m.data.fixed;
  const listBox = h('div', { class: 'dev-list-box' });
  const countEl = h('span', { class: 'dev-count', dataset: { devResultCount: '' } });
  const set = (k) => (v) => { st.filters[k] = v; st.page = 0; refresh(); };
  const keyword = h('input', {
    type: 'search', class: 'dev-input', value: st.filters.keyword, placeholder: '問題文・問題ID・カテゴリ名', 'aria-label': 'キーワード', dataset: { devField: 'keyword' },
    onInput: (e) => { st.filters.keyword = e.target.value; st.page = 0; refresh(); },
  });
  const filters = h('details', {
    class: 'dev-filters', open: st.filtersOpen, onToggle: (e) => { st.filtersOpen = e.target.open; },
  },
  h('summary', {}, '絞り込み・検索'),
  h('div', { class: 'dev-filters__grid' },
    selectField('学習コース', st.filters.grade, GRADE_OPTIONS, set('grade'), 'grade'),
    selectField('学習内容', st.filters.content, CONTENT_OPTIONS, set('content'), 'content'),
    selectField('出題形式', st.filters.type, TYPE_OPTIONS, set('type'), 'type'),
    selectField('難易度', st.filters.difficulty, DIFF_OPTIONS, set('difficulty'), 'difficulty'),
    selectField('カテゴリ', st.filters.group, [['all', 'すべて'], ...(categories?.groups ?? []).map((g) => [g.id, `${g.icon ?? ''} ${g.label}`])], set('group'), 'group'),
    h('label', { class: 'dev-field dev-field--wide' }, h('span', { class: 'dev-field__label' }, 'キーワード'), keyword)));
  const toolbar = h('div', { class: 'dev-toolbar' },
    countEl,
    selectField('並べ替え', st.sort, Object.entries(SORT_KEYS), (v) => { st.sort = v; st.page = 0; refresh(); }, 'sort'),
    btn('条件をリセット', 'dev-reset-filters', () => {
      st.filters = defaultFilters();
      st.sort = 'id';
      st.page = 0;
      renderPanel(panel, m);
    }));
  const refresh = () => {
    const list = sortEntries(filterEntries(cat.entries, st.filters, categories), st.sort, categories);
    st.view = list;
    const p = paginate(list, st.page, DEVELOPER.pageSize);
    st.page = p.page;
    countEl.textContent = `${list.length}件 / 全${cat.entries.length}件（${p.from}〜${p.to}件目）`;
    countEl.dataset.devResultCount = String(list.length);
    clearElement(listBox);
    listBox.append(questionTable(p.items.map((e) => ({ entry: e, index: list.indexOf(e) })), list, m), pager(p, (n) => { st.page = n; refresh(); }) ?? '');
  };
  panel.append(filters, toolbar, listBox);
  if (cat.excluded.length) panel.append(excludedSection(cat.excluded, m));
  refresh();
}

/** 問題の一覧（PCでは表、スマートフォンではカード） */
function questionTable(rows, list, m, o = {}) {
  const categories = m.data.categories;
  const head = h('div', { class: 'dev-qrow dev-qrow--head', 'aria-hidden': 'true' },
    ['問題ID', '問題文', '学年', 'カテゴリ', '内容', '難易度', '形式', 'すべて', '条件', '正解', ''].map((t) => h('span', {}, t)));
  return h('div', { class: 'dev-qlist', role: 'list' }, head, rows.map(({ entry, index, extra }) => {
    const r = summaryRow(entry, categories);
    return h('div', { class: 'dev-qrow', role: 'listitem', dataset: { devQuestion: r.id } },
      h('code', { class: 'dev-qrow__id dev-mono' }, r.id),
      h('span', { class: 'dev-qrow__text' }, extra ?? null, r.question),
      h('span', { class: 'dev-qrow__meta', 'data-label': '学年' }, r.grades),
      h('span', { class: 'dev-qrow__meta', 'data-label': 'カテゴリ' }, r.group),
      h('span', { class: 'dev-qrow__meta', 'data-label': '内容' }, r.content),
      h('span', { class: 'dev-qrow__meta', 'data-label': '難易度' }, r.difficulty),
      h('span', { class: 'dev-qrow__meta', 'data-label': '形式' }, r.type),
      h('span', { class: 'dev-qrow__meta', 'data-label': 'すべて' }, r.total),
      h('span', { class: 'dev-qrow__meta', 'data-label': '条件' }, r.target || '―'),
      h('strong', { class: 'dev-qrow__meta dev-qrow__answer', 'data-label': '正解' }, r.answer),
      h('span', { class: 'dev-qrow__actions' },
        btn('詳細を見る', 'dev-open-detail', () => m.openDetail(entry, list, index)),
        o.noTry ? null : btn('試し解き', 'dev-open-try', () => m.startTrial(entry, 0, list, index), 'primary')));
  }));
}

/** 読み込み時に検証エラーで除外された問題（元データと理由） */
function excludedSection(excluded, m) {
  return h('details', { class: 'dev-card dev-excluded', open: true },
    h('summary', { class: 'dev-card__title' }, `読み込み時に除外された問題（${excluded.length}件）`),
    h('p', { class: 'dev-note' }, 'これらの問題は試し解き・通常のトレーニングの出題対象に含めません。'),
    h('ul', { class: 'dev-issues' }, excluded.map((x) => h('li', { class: 'dev-issue is-error' },
      h('code', { class: 'dev-mono' }, x.question?.id ?? `${x.file}#${x.index}`), ` <${x.file}> `,
      x.reasons.join(' / '),
      btn('元データ', 'dev-excluded-json', () => jsonModal(m, `元データ：${x.question?.id ?? ''}`, x.question))))));
}

// ---------------------------------------------------------------- 自動生成
function renderGeneratorTab(panel, m) {
  const st = m.state.generator;
  const categories = m.data.categories;
  const gl = groupLabelOf(categories);
  const all = templateList();
  // テンプレート一覧
  const listBox = h('div', { class: 'dev-list-box' });
  const countEl = h('span', { class: 'dev-count' });
  const setF = (k) => (v) => { st.tplFilters[k] = v; st.tplPage = 0; refreshTemplates(); };
  const filters = h('details', { class: 'dev-filters', open: st.filtersOpen, onToggle: (e) => { st.filtersOpen = e.target.open; } },
    h('summary', {}, '絞り込み・検索'),
    h('div', { class: 'dev-filters__grid' },
      selectField('学習コース', st.tplFilters.grade, GRADE_OPTIONS, setF('grade'), 'tpl-grade'),
      selectField('学習内容', st.tplFilters.content, CONTENT_OPTIONS, setF('content'), 'tpl-content'),
      selectField('出題形式', st.tplFilters.type, TYPE_OPTIONS, setF('type'), 'tpl-type'),
      selectField('難易度', st.tplFilters.difficulty, DIFF_OPTIONS, setF('difficulty'), 'tpl-difficulty'),
      selectField('カテゴリ', st.tplFilters.group, [['all', 'すべて'], ...(categories?.groups ?? []).map((g) => [g.id, `${g.icon ?? ''} ${g.label}`])], setF('group'), 'tpl-group'),
      h('label', { class: 'dev-field dev-field--wide' }, h('span', { class: 'dev-field__label' }, 'キーワード'), h('input', {
        type: 'search', class: 'dev-input', value: st.tplFilters.keyword, placeholder: 'テンプレートID・カテゴリ', 'aria-label': 'テンプレートの検索', dataset: { devField: 'tpl-keyword' },
        onInput: (e) => { st.tplFilters.keyword = e.target.value; st.tplPage = 0; refreshTemplates(); },
      }))),
    btn('条件をリセット', 'dev-reset-tpl', () => { st.tplFilters = defaultFilters(); st.tplPage = 0; renderPanel(panel, m); }));
  const refreshTemplates = () => {
    const list = filterTemplates(all, { ...st.tplFilters, groupLabel: gl });
    const p = paginate(list, st.tplPage, DEVELOPER.pageSize);
    st.tplPage = p.page;
    countEl.textContent = `${list.length}種類 / 全${all.length}種類`;
    countEl.dataset.devTemplateCount = String(list.length);
    clearElement(listBox);
    listBox.append(h('div', { class: 'dev-tlist', role: 'list' },
      h('div', { class: 'dev-trow dev-trow--head', 'aria-hidden': 'true' }, ['テンプレートID', 'カテゴリ', '個別カテゴリ', '学年', '学習内容', '出題形式・難易度', ''].map((t) => h('span', {}, t))),
      p.items.map((t) => h('div', { class: 'dev-trow', role: 'listitem', dataset: { devTemplate: t.id } },
        h('code', { class: 'dev-mono dev-trow__id' }, t.id),
        h('span', { 'data-label': 'カテゴリ' }, gl(t.categoryGroup)),
        h('span', { 'data-label': '個別カテゴリ' }, t.category ?? '―'),
        h('span', { 'data-label': '学年' }, t.grades.map((g) => GRADE_LABELS[g] ?? g).join('・')),
        h('span', { 'data-label': '学習内容' }, t.contents.map((c) => LEARNING_CONTENTS[c]?.label ?? c).join('・')),
        h('span', { 'data-label': '形式・難易度' }, Object.entries(t.supports).map(([type, ds]) => `${MODES[type]?.short ?? type} ${ds.map((x) => '★'.repeat(x)).join('/')}`).join('　')),
        h('span', { class: 'dev-trow__actions' }, btn('生成確認', 'dev-pick-template', () => {
          st.form = normalizeForm(t.template, { ...st.form, templateId: t.id });
          st.batch = null;
          renderPanel(panel, m);
          panel.querySelector('[data-dev-section="generate"]')?.scrollIntoView?.({ block: 'start' });
        }, 'primary'))))),
    pager(p, (n) => { st.tplPage = n; refreshTemplates(); }) ?? '');
  };

  panel.append(
    h('section', { class: 'dev-card', dataset: { devSection: 'templates' } },
      h('h2', { class: 'dev-card__title' }, 'テンプレート一覧'),
      filters, h('div', { class: 'dev-toolbar' }, countEl), listBox),
    generateSection(panel, m),
    comparisonSection(panel, m),
  );
  refreshTemplates();
}

/** 生成条件と生成結果 */
function generateSection(panel, m) {
  const st = m.state.generator;
  const all = templateList();
  const template = all.find((t) => t.id === st.form.templateId)?.template ?? all[0].template;
  st.form = normalizeForm(template, st.form);
  const f = st.form;
  const c = templateConditions(template);
  const rerender = () => {
    const box = panel.querySelector('[data-dev-section="generate"]');
    box?.replaceWith(generateSection(panel, m));
  };
  const setForm = (k, conv = (v) => v) => (v) => { st.form = normalizeForm(template, { ...st.form, [k]: conv(v) }); rerender(); };
  const seedInput = h('input', {
    type: 'text', inputmode: 'numeric', class: 'dev-input dev-input--seed', value: f.seed ?? '', placeholder: '0〜4294967295', 'aria-label': '乱数シード', dataset: { devField: 'seed' },
    disabled: f.seedMode !== 'manual',
    onInput: (e) => { st.form.seed = e.target.value; },
  });
  const run = (mode) => {
    let seed;
    if (mode === 'same') seed = st.batch?.baseSeed;
    else if (mode === 'new' || f.seedMode !== 'manual') seed = newSeed();
    else seed = parseSeed(st.form.seed);
    if (seed === null || seed === undefined) {
      m.toast('シードは 0〜4294967295 の整数で入力してください');
      return;
    }
    if (mode === 'new' || f.seedMode !== 'manual') st.form.seed = String(seed);
    m.generate({ ...st.form }, seed, Number(st.form.count));
    rerender();
  };
  const result = st.batch ? generatedResults(st.batch, m) : null;
  return h('section', { class: 'dev-card', dataset: { devSection: 'generate' } },
    h('h2', { class: 'dev-card__title' }, '生成条件'),
    h('div', { class: 'dev-filters__grid' },
      selectField('テンプレート', f.templateId, all.map((t) => [t.id, t.id]), (v) => {
        const t = all.find((x) => x.id === v).template;
        st.form = normalizeForm(t, { ...st.form, templateId: v });
        st.batch = null;
        rerender();
      }, 'gen-template'),
      selectField('学習コース', f.grade, c.grades.map((g) => [g, GRADE_LABELS[g] ?? g]), setForm('grade'), 'gen-grade'),
      selectField('学習内容', f.learningContent, c.contents.map((x) => [x, LEARNING_CONTENTS[x]?.label ?? x]), setForm('learningContent'), 'gen-content'),
      selectField('出題形式', f.type, Object.keys(c.supports).map((x) => [x, MODES[x]?.short ?? x]), setForm('type'), 'gen-type'),
      selectField('難易度', f.difficulty, c.supports[f.type].map((x) => [x, DIFFICULTIES[x]?.stars ?? x]), setForm('difficulty', Number), 'gen-difficulty'),
      selectField('生成数', f.count ?? 1, DEVELOPER.generationCounts.map((n) => [n, `${n}問`]), (v) => { st.form.count = Number(v); }, 'gen-count'),
      selectField('乱数シード', f.seedMode ?? 'auto', [['auto', '自動'], ['manual', '手動で指定']], setForm('seedMode'), 'gen-seed-mode'),
      h('label', { class: 'dev-field' }, h('span', { class: 'dev-field__label' }, 'シード'), seedInput)),
    h('p', { class: 'dev-note' }, '対応していない出題形式・難易度・学習内容は選べません。生成には通常の自動生成エンジン（generateFromTemplate）を使い、失敗してもほかのテンプレートで補いません。学習コースは対応の確認用で、生成される問題には影響しません。'),
    h('div', { class: 'dev-actions' },
      btn('生成する', 'dev-generate', () => run('form'), 'primary'),
      btn('新しいシードで生成', 'dev-generate-new', () => run('new')),
      btn('同じシードで再生成', 'dev-generate-same', () => run('same'), 'secondary', { disabled: !st.batch }),
      btn('シードをコピー', 'dev-copy-seed', () => copyWithToast(String(st.batch?.baseSeed ?? f.seed ?? ''), 'シードをコピーしました'), 'secondary', { disabled: !st.batch }),
      btn('生成条件をコピー', 'dev-copy-gen-condition', () => copyWithToast(JSON.stringify({ ...st.batch.results[0].reproduction, count: st.batch.results.length, baseSeed: st.batch.baseSeed }, null, 2), '生成条件をコピーしました'), 'secondary', { disabled: !st.batch }),
      btn('生成結果のJSONを保存', 'dev-save-batch', () => downloadText(`generated-${safeFileName(st.batch.condition.templateId)}-seed${st.batch.baseSeed}.json`, JSON.stringify({
        condition: st.batch.condition, baseSeed: st.batch.baseSeed, summary: st.batch.summary, results: st.batch.results.map((r) => ({ number: r.number, seed: r.seed, ok: r.ok, duplicateOf: r.duplicateOf, reproduction: r.reproduction, question: r.question, failure: r.failure })),
      }, null, 2)), 'secondary', { disabled: !st.batch })),
    result);
}

function generatedResults(batch, m) {
  const s = batch.summary;
  const okEntries = batch.entries;
  return h('div', { class: 'dev-gen-result', dataset: { devGenerated: String(s.succeeded) } },
    h('div', { class: 'dev-gen-summary', role: 'status' },
      h('span', { dataset: { devGenOk: String(s.succeeded) } }, `生成成功：${s.succeeded}問`),
      h('span', { dataset: { devGenDistinct: String(s.distinct) } }, `異なるシグネチャ：${s.distinct}種類`),
      h('span', { dataset: { devGenDup: String(s.duplicates) } }, `重複：${s.duplicates}問`),
      h('span', { dataset: { devGenFail: String(s.failed) } }, `生成失敗：${s.failed}問`),
      h('span', {}, `基準シード：${batch.baseSeed}`)),
    h('ol', { class: 'dev-genlist' }, batch.results.map((r) => {
      if (!r.ok) {
        return h('li', { class: 'dev-gen is-failed', dataset: { devGenItem: String(r.number) } },
          h('div', { class: 'dev-gen__head' }, h('strong', {}, `#${r.number}`), ` ${r.condition.templateId}　シード ${r.seed}　`, h('span', { class: 'dev-tag is-error' }, '生成失敗')),
          h('p', {}, r.failure.message),
          h('details', {}, h('summary', {}, '試行ごとの理由'), h('ol', { class: 'dev-attempts' }, r.failure.attempts.map((x) => h('li', {}, x.message)))),
          h('div', { class: 'dev-actions' }, btn('エラー情報をコピー', 'dev-copy-failure', () => copyWithToast(JSON.stringify({ reproduction: r.reproduction, failure: r.failure }, null, 2)))));
      }
      const entry = okEntries.find((e) => e.seed === r.seed && e.number === r.number);
      const index = okEntries.indexOf(entry);
      const checks = checkQuestion(r.question, { categories: m.data.categories, kind: 'generated' });
      const errors = checks.filter((x) => x.level === 'error').length;
      const warnings = checks.length - errors;
      const a = summaryRowSafe(entry, m);
      return h('li', { class: 'dev-gen', dataset: { devGenItem: String(r.number), devSignature: r.question.signature } },
        h('div', { class: 'dev-gen__head' },
          h('strong', {}, `#${r.number}`), ' ', h('code', { class: 'dev-mono' }, r.condition.templateId), `　シード `, h('code', { class: 'dev-mono' }, String(r.seed)), ' ',
          r.duplicateOf ? h('span', { class: 'dev-tag is-warning', dataset: { devDuplicate: '' } }, `重複（#${r.duplicateOf}と同じ）`) : null,
          h('span', { class: `dev-tag ${errors ? 'is-error' : (warnings ? 'is-warning' : 'is-ok')}` }, errors ? `エラー${errors}` : (warnings ? `警告${warnings}` : '検証OK'))),
        h('p', { class: 'dev-gen__text' }, r.question.question),
        h('p', { class: 'dev-gen__answer' }, `正解：${a.answer}（すべて ${a.total}${a.target ? `・条件 ${a.target}` : ''}）`),
        h('div', { class: 'dev-actions' },
          btn('詳細を見る', 'dev-open-detail', () => m.openDetail(entry, okEntries, index)),
          btn('試し解き', 'dev-open-try', () => m.startTrial(entry, 0, okEntries, index), 'primary'),
          btn('シードをコピー', 'dev-copy-item-seed', () => copyWithToast(String(r.seed), 'シードをコピーしました')),
          btn('JSONを保存', 'dev-save-item', () => downloadText(`${safeFileName(r.condition.templateId)}-seed${r.seed}.json`, JSON.stringify({ reproduction: r.reproduction, question: r.question }, null, 2)))));
    })));
}

function summaryRowSafe(entry, m) {
  try {
    return summaryRow(entry, m.data.categories);
  } catch {
    return { answer: '?', total: '?', target: '' };
  }
}

/** 並べ方と組み合わせ方の比較問題 */
function comparisonSection(panel, m) {
  const st = m.state.generator.comparison;
  const f = st.form;
  const rerender = () => panel.querySelector('[data-dev-section="comparison"]')?.replaceWith(comparisonSection(panel, m));
  const set = (k, conv = (v) => v) => (v) => { f[k] = conv(v); };
  const seedInput = h('input', {
    type: 'text', inputmode: 'numeric', class: 'dev-input dev-input--seed', value: f.seed ?? '', 'aria-label': '比較問題のシード', dataset: { devField: 'cmp-seed' },
    onInput: (e) => { f.seed = e.target.value; },
  });
  const run = (mode) => {
    const seed = mode === 'same' ? st.batch?.baseSeed : (f.seed !== '' && mode !== 'new' ? parseSeed(f.seed) : newSeed());
    if (seed === null || seed === undefined) {
      m.toast('シードは 0〜4294967295 の整数で入力してください');
      return;
    }
    f.seed = String(seed);
    m.generateComparison({ type: f.type, difficulty: Number(f.difficulty), groups: f.groups }, seed, Number(f.count));
    rerender();
  };
  return h('section', { class: 'dev-card', dataset: { devSection: 'comparison' } },
    h('h2', { class: 'dev-card__title' }, '比較問題（並べ方と組み合わせ方）'),
    h('p', { class: 'dev-note' }, '既存の比較問題生成エンジン（generateComparisonPair）で、並べ方の問題と組み合わせ方の問題をセットで生成します。シードを空にすると自動で決めます。'),
    h('div', { class: 'dev-filters__grid' },
      selectField('出題形式', f.type, [['tree', '樹形図'], ['table', '表']], set('type'), 'cmp-type'),
      selectField('難易度', f.difficulty, [[1, '★'], [2, '★★'], [3, '★★★']], set('difficulty', Number), 'cmp-difficulty'),
      selectField('並べ方の題材', f.groups, Object.keys(COMPARISON_GROUPS).map((k) => [k, { both: '人物・カード', people: '人物（委員・順位・リレー）', permutation: 'カード' }[k]]), set('groups'), 'cmp-groups'),
      selectField('生成数', f.count, DEVELOPER.comparisonCounts.map((n) => [n, `${n}組`]), set('count', Number), 'cmp-count'),
      h('label', { class: 'dev-field' }, h('span', { class: 'dev-field__label' }, 'シード'), seedInput)),
    h('div', { class: 'dev-actions' },
      btn('比較問題を生成', 'dev-generate-cmp', () => run('form'), 'primary'),
      btn('新しいシードで生成', 'dev-generate-cmp-new', () => run('new')),
      btn('同じシードで再生成', 'dev-generate-cmp-same', () => run('same'), 'secondary', { disabled: !st.batch })),
    st.batch ? h('ol', { class: 'dev-genlist', dataset: { devCmpCount: String(st.batch.pairs.filter((p) => p.ok).length) } }, st.batch.pairs.map((p) => {
      if (!p.ok) return h('li', { class: 'dev-gen is-failed' }, `#${p.number} シード ${p.seed}：比較問題を作れませんでした`);
      const entries = st.batch.entries;
      const [eo, eu] = entries.filter((e) => e.pairNumber === p.number);
      const c = p.unordered.comparison;
      const one = (label, e) => h('div', { class: 'dev-cmp__q' },
        h('div', { class: 'dev-cmp__label' }, label, ` ${e.question.totalCount}通り`),
        h('p', {}, e.question.question),
        h('div', { class: 'dev-actions' },
          btn('詳細を見る', 'dev-open-detail', () => m.openDetail(e, entries, entries.indexOf(e))),
          btn('試し解き', 'dev-open-try', () => m.startTrial(e, 0, entries, entries.indexOf(e)), 'primary')));
      return h('li', { class: 'dev-gen dev-cmp', dataset: { devCmpItem: String(p.number) } },
        h('div', { class: 'dev-gen__head' }, h('strong', {}, `#${p.number}`), `　シード ${p.seed}　「${c.orderedTitle}」と「${c.unorderedTitle}」`),
        h('div', { class: 'dev-cmp__pair' }, one('① 並べ方', eo), one('② 組み合わせ方', eu)),
        h('p', { class: 'dev-note' }, `題材：${c.sample.join('・')} など ／ 対応：${c.division}（通り） ／ ${c.orderedNote} ${c.unorderedNote}`));
    })) : null);
}

// ---------------------------------------------------------------- レッスン
function renderLessonsTab(panel, m) {
  const d = m.data;
  const catalog = d.lessonCatalog;
  const chapters = new Map((catalog.chapters ?? []).map((c) => [c.id, c]));
  const builder = (l) => l.pages.filter((p) => ['guided-action', 'interactive-task'].includes(p.type)).length;
  const practice = (l) => l.pages.filter((p) => p.type === 'practice').reduce((n, p) => n + (p.questions?.length ?? 0), 0);
  panel.append(
    h('section', { class: 'dev-card', dataset: { devSection: 'lessons' } },
      h('h2', { class: 'dev-card__title' }, `レッスン一覧（${catalog.lessons.length}）`),
      d.lessonRawCount !== catalog.lessons.length ? h('p', { class: 'dev-issue is-error' }, `読み込んだ ${d.lessonRawCount} レッスンのうち、${d.lessonRawCount - catalog.lessons.length} レッスンは検証エラーのため表示していません（データ検証タブで確認できます）。`) : null,
      h('div', { class: 'dev-llist', role: 'list' },
        h('div', { class: 'dev-lrow dev-lrow--head', 'aria-hidden': 'true' }, ['ID', '番号', 'チャプター', 'タイトル', '学年', '学習目標', 'ページ', '操作体験', '確認問題', ''].map((t) => h('span', {}, t))),
        catalog.lessons.map((l) => h('div', { class: 'dev-lrow', role: 'listitem', dataset: { devLesson: l.id } },
          h('code', { class: 'dev-mono' }, l.id),
          h('span', { 'data-label': '番号' }, lessonCode(l)),
          h('span', { 'data-label': 'チャプター' }, chapters.get(l.chapterId)?.title ?? l.chapterId),
          h('strong', { 'data-label': 'タイトル' }, `${l.icon ?? ''} ${l.title}`),
          h('span', { 'data-label': '学年' }, l.grades.map((g) => GRADE_LABELS[g] ?? g).join('・')),
          h('span', { class: 'dev-lrow__goals', 'data-label': '学習目標' }, (l.objectives ?? []).join(' ／ ')),
          h('span', { 'data-label': 'ページ' }, String(l.pages.length)),
          h('span', { 'data-label': '操作体験' }, String(builder(l))),
          h('span', { 'data-label': '確認問題' }, String(practice(l))),
          h('span', { class: 'dev-lrow__actions' },
            btn('詳細を見る', 'dev-lesson-open', () => m.openLesson(l.id)),
            btn('プレビュー', 'dev-lesson-preview', () => m.previewLesson(l.id, 0), 'primary'),
            btn('JSONをコピー', 'dev-lesson-json', () => copyWithToast(JSON.stringify(l, null, 2), 'レッスンのJSONをコピーしました'))))))),
    h('section', { class: 'dev-card', dataset: { devSection: 'lesson-questions' } },
      h('h2', { class: 'dev-card__title' }, `レッスン専用問題（${d.lessonQuestions.validCount}）`),
      h('p', { class: 'dev-note' }, 'レッスン専用問題は通常のトレーニングの出題候補には含まれません。'),
      questionTable(d.lessonQuestions.entries.map((e, i) => ({
        entry: e, index: i, extra: h('span', { class: 'dev-tag' }, (d.lessonUsage.get(e.question.id) ?? ['未使用']).join('・')),
      })), d.lessonQuestions.entries, m),
      d.lessonQuestions.excluded.length ? excludedSection(d.lessonQuestions.excluded, m) : null),
  );
}

/** レッスン詳細（ページ順） */
export function renderLessonDetail(el, m, lesson) {
  const qById = m.data.lessonCatalog.questionsById;
  const lessonEntries = m.data.lessonQuestions.entries;
  const openQ = (id) => {
    const e = lessonEntries.find((x) => x.question.id === id);
    if (e) m.openDetail(e, lessonEntries, lessonEntries.indexOf(e), { back: 'lesson', lessonId: lesson.id });
  };
  const tryQ = (id) => {
    const e = lessonEntries.find((x) => x.question.id === id);
    if (e) m.startTrial(e, 0, lessonEntries, lessonEntries.indexOf(e), { back: 'lesson', lessonId: lesson.id });
  };
  const qButtons = (id) => (qById.has(id) ? [btn('問題詳細', 'dev-lesson-q-detail', () => openQ(id)), btn('試し解き', 'dev-lesson-q-try', () => tryQ(id), 'primary')] : h('span', { class: 'dev-tag is-error' }, '問題がありません'));
  const rec = lesson.recommendedTraining;
  const pages = lesson.pages.map((page, i) => {
    const task = page.task;
    const parts = [];
    if (page.text?.length) parts.push(h('ul', { class: 'dev-lines' }, page.text.map((t) => h('li', {}, t))));
    if (page.visual) {
      const refs = [page.visual.question, page.visual.tree, page.visual.table, ...(page.visual.panels ?? []).map((p) => p.question)].filter(Boolean);
      parts.push(h('p', {}, `図解：${page.visual.type}${page.visual.frames ? `（${page.visual.frames.length}段階）` : ''}`, refs.map((r) => [' ', h('code', { class: 'dev-mono' }, r), ' ', qButtons(r)])));
    }
    if (task) {
      parts.push(h('p', {}, '使用する問題：', h('code', { class: 'dev-mono' }, task.question), ' ', qButtons(task.question),
        `　開始ステップ：STEP ${(task.startStep ?? 0) + 1}`, task.from ? `　引き継ぎ元：${task.from}` : ''));
      parts.push(h('div', { class: 'dev-sub' }, '操作指示・操作目標'), h('ol', { class: 'dev-lines' }, (task.goals ?? []).map((g) => h('li', {}, h('code', { class: 'dev-mono' }, g.type), `：${g.instruction}`, g.paths ? `（経路 ${JSON.stringify(g.paths)}）` : '', g.cells ? `（マス ${JSON.stringify(g.cells)}）` : ''))));
      if (task.doneMessage) parts.push(h('p', { class: 'dev-note' }, `達成時：${task.doneMessage}`));
    }
    if (page.type === 'choice') {
      parts.push(...page.questions.map((cq) => h('div', { class: 'dev-choice' },
        h('p', {}, h('strong', {}, cq.prompt), cq.mode === 'predict' ? '（予想：どれを選んでも進める）' : ''),
        h('ul', { class: 'dev-lines' }, cq.options.map((op) => h('li', { class: op.id === cq.answer ? 'is-answer' : '' },
          `${op.id === cq.answer ? '◎ ' : ''}${op.label}`, op.id !== cq.answer && cq.wrong?.[op.id] ? h('span', { class: 'dev-note' }, `　誤答時：${cq.wrong[op.id]}`) : ''))),
        cq.correct ? h('p', { class: 'dev-note' }, `正解時：${cq.correct}`) : null)));
    }
    if (page.type === 'practice') {
      parts.push(h('div', { class: 'dev-sub' }, '確認問題'), h('ul', { class: 'dev-lines' }, page.questions.map((id) => h('li', {}, h('code', { class: 'dev-mono' }, id), ' ', qButtons(id)))));
    }
    if (page.type === 'summary') parts.push(h('div', { class: 'dev-sub' }, 'まとめ'), h('ol', { class: 'dev-lines' }, page.points.map((p) => h('li', {}, p))));
    return h('section', { class: 'dev-card dev-page', dataset: { devPage: page.id } },
      h('h3', { class: 'dev-card__title' }, `P${i + 1}　`, h('code', { class: 'dev-mono' }, page.id), `　[${page.type}]　${page.title ?? ''}`),
      ...parts,
      h('div', { class: 'dev-actions' }, btn('このページから確認', 'dev-preview-page', () => m.previewLesson(lesson.id, i))));
  });
  el.append(h('div', { class: 'dev dev--lesson' },
    h('header', { class: 'dev-header' },
      btn('‹ 一覧へ戻る', 'dev-lesson-back', () => m.showHome(), 'ghost'),
      h('h1', { class: 'dev-header__title', 'data-autofocus': '' }, `${lessonCode(lesson)} ${lesson.title}`),
      h('span', { class: 'dev-badge' }, 'DEV MODE')),
    h('main', { class: 'dev-main' },
      h('section', { class: 'dev-card' },
        h('h2', { class: 'dev-card__title' }, 'レッスンの情報'),
        h('dl', { class: 'dev-dl' },
          h('dt', {}, 'レッスンID'), h('dd', {}, h('code', { class: 'dev-mono' }, lesson.id)),
          h('dt', {}, '対象学年'), h('dd', {}, lesson.grades.map((g) => GRADE_LABELS[g] ?? g).join('・')),
          h('dt', {}, '学習目標'), h('dd', {}, h('ul', { class: 'dev-lines' }, (lesson.objectives ?? []).map((x) => h('li', {}, x)))),
          h('dt', {}, 'ページ数'), h('dd', {}, String(lesson.pages.length)),
          h('dt', {}, 'おすすめトレーニング設定'), h('dd', {}, rec ? `${MODES[rec.mode]?.short ?? rec.mode}・${DIFFICULTIES[rec.difficulty]?.stars ?? rec.difficulty}・${LEARNING_CONTENTS[rec.learningContent]?.label ?? rec.learningContent}・カテゴリ ${rec.categories.join('/')}・${rec.questionCount}問` : 'なし')),
        h('div', { class: 'dev-actions' },
          btn('レッスンを最初から確認', 'dev-preview-start', () => m.previewLesson(lesson.id, 0), 'primary'),
          btn('JSONをコピー', 'dev-lesson-json', () => copyWithToast(JSON.stringify(lesson, null, 2), 'レッスンのJSONをコピーしました')))),
      pages)));
}

// ---------------------------------------------------------------- データ検証
function renderValidationTab(panel, m) {
  const st = m.state.validation;
  const templates = templateList();
  if (!st.templateId) st.templateId = templates[0].id;
  const progress = h('div', { class: 'dev-progress', hidden: !st.running, role: 'status', dataset: { devProgress: '' } },
    h('div', { class: 'dev-progress__bar' }, h('span', { class: 'dev-progress__fill', style: { width: `${st.progress?.percent ?? 0}%` } })),
    h('span', { class: 'dev-progress__text' }, st.progress?.text ?? ''),
    btn('中止', 'dev-validate-abort', () => m.abortValidation(), 'danger'));
  m.validationProgressEl = progress;
  const disabled = { disabled: st.running };
  panel.append(
    h('section', { class: 'dev-card', dataset: { devSection: 'validate' } },
      h('h2', { class: 'dev-card__title' }, 'データ検証'),
      h('p', { class: 'dev-note' }, 'ブラウザ上での簡易検証です。通過しても、数学的な正しさや問題文・解説の自然さが完全に保証されたとは扱わないでください（大量生成・独立計算との照合は npm test で行います）。'),
      h('div', { class: 'dev-actions' },
        btn('固定問題をすべて検証', 'dev-validate-fixed', () => m.validateFixed(), 'primary', disabled),
        btn('レッスンデータをすべて検証', 'dev-validate-lessons', () => m.validateLessons(), 'primary', disabled)),
      h('div', { class: 'dev-filters__grid' },
        selectField('テンプレート', st.templateId, templates.map((t) => [t.id, t.id]), (v) => { st.templateId = v; }, 'val-template'),
        selectField('出題条件ごとの回数', st.runs, DEVELOPER.validationRuns.map((n) => [n, `${n}回`]), (v) => { st.runs = Number(v); }, 'val-runs')),
      h('div', { class: 'dev-actions' },
        btn('選択したテンプレートを検証', 'dev-validate-template', () => m.validateTemplates([st.templateId]), 'primary', disabled),
        btn('全テンプレートを簡易検証', 'dev-validate-all-templates', () => m.validateTemplates(templates.map((t) => t.id)), 'primary', disabled)),
      progress),
    st.report ? reportSection(st.report, m) : h('p', { class: 'dev-note' }, 'まだ検証していません。'),
    m.data.fixed.excluded.length ? excludedSection(m.data.fixed.excluded, m) : null,
  );
}

const MAX_ITEMS = 200;

function reportSection(report, m) {
  const kindLabel = {
    fixed: '固定問題', lessons: 'レッスンデータ', templates: '自動生成テンプレート',
  }[report.kind] ?? report.kind;
  const stat = (label, value, key) => h('div', { class: 'dev-stat', dataset: { devReport: key } }, h('div', { class: 'dev-stat__label' }, label), h('div', { class: 'dev-stat__value' }, String(value)));
  const items = report.items.slice(0, MAX_ITEMS);
  return h('section', { class: 'dev-card', dataset: { devSection: 'report', devReportKind: report.kind } },
    h('h2', { class: 'dev-card__title' }, `検証結果：${kindLabel}${report.aborted ? '（中止）' : ''}`),
    h('div', { class: 'dev-summary dev-summary--report' },
      stat('検証対象数', report.targets, 'targets'),
      stat('検証成功数', report.succeeded, 'succeeded'),
      stat('警告数', report.warnings, 'warnings'),
      stat('エラー数', report.errors, 'errors'),
      stat('生成失敗数', report.generationFailures, 'failures'),
      stat('処理時間', `${report.elapsedMs} ms`, 'elapsed')),
    report.baseSeed !== undefined ? h('p', { class: 'dev-note' }, `基準シード：${report.baseSeed}（各問題のシードは下の一覧とレポートに記録）`) : null,
    h('div', { class: 'dev-actions' },
      btn('テキストをコピー', 'dev-report-copy-text', () => copyWithToast(reportToText(report), 'レポートをコピーしました')),
      btn('JSONをコピー', 'dev-report-copy-json', () => copyWithToast(reportToJson(report), 'レポートをコピーしました')),
      btn('テキストで保存', 'dev-report-save-text', () => downloadText(`validation-${report.kind}-${report.createdAt.replace(/[:.]/g, '-')}.txt`, reportToText(report), 'text/plain')),
      btn('JSONで保存', 'dev-report-save-json', () => downloadText(`validation-${report.kind}-${report.createdAt.replace(/[:.]/g, '-')}.json`, reportToJson(report)))),
    report.items.length ? h('ul', { class: 'dev-issues', dataset: { devIssues: String(report.items.length) } }, items.map((it) => h('li', { class: `dev-issue is-${it.level}` },
      h('span', { class: `dev-tag is-${it.level}` }, it.level === 'error' ? 'エラー' : '警告'), ' ',
      h('code', { class: 'dev-mono' }, it.target), it.questionId ? h('code', { class: 'dev-mono' }, `（${it.questionId}）`) : null,
      it.file ? ` <${it.file}>` : '', `：${it.message}`,
      it.condition ? h('div', { class: 'dev-note' }, `条件：${JSON.stringify(it.condition)}　シード：${it.seed}`) : null,
      h('span', { class: 'dev-issue__actions' },
        m.canOpenIssue(it) ? btn('問題詳細', 'dev-issue-detail', () => m.openIssue(it)) : null,
        it.data || it.question ? btn('関連データ', 'dev-issue-data', () => jsonModal(m, '関連データ', it.data ?? it.question)) : null,
        btn('エラー情報をコピー', 'dev-issue-copy', () => copyWithToast(issueToText(it), 'エラー情報をコピーしました'))))))
      : h('p', { class: 'dev-ok', dataset: { devNoIssues: '' } }, '✓ 問題は見つかりませんでした。'),
    report.items.length > MAX_ITEMS ? h('p', { class: 'dev-note' }, `ほか ${report.items.length - MAX_ITEMS} 件はレポート（コピー・保存）に含まれます。`) : null);
}
