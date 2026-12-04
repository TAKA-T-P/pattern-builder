/**
 * 開発者確認画面：段位認定タブ（Ver. 0.6.0）。
 * - 対応テンプレート一覧（コース・レベル・出題形式・既存の難易度）
 * - 条件を指定した3択問題の生成（コース・レベル・テンプレート・形式・シード・生成数）と詳細
 *   （3つの図・正しい整理方法・誤答の整理方法と理由・場合の数・場合の一覧・答え・解説・署名・シード・JSON）
 * - 時間制限なしの1問確認・タイムアタック確認（開始レベル・開始得点・残り時間を指定）
 * - 一括検証（エラーの条件・シードを表示）
 * どの確認も学習記録・段位認定の記録には保存しない（SaveStore を使わない）。
 */
import { DEVELOPER } from '../config.js';
import { h, clearElement } from '../utils/helpers.js';
import { renderQuestionText } from '../utils/question-text.js';
import { RANK_COURSES, RANK_LEVELS, RANK_TIMING, levelInfo } from '../rank/rank-config.js';
import { RANK_TEMPLATE_TABLE, rankEntries, rankTemplateSummary } from '../rank/rank-templates.js';
import { generateRankQuestion, validateRankQuestion, deriveSeed } from '../rank/rank-question-generator.js';
import { RANK_RULES } from '../rank/rank-options.js';
import { createRankSession, prepareFirstQuestion, summarizeRank } from '../rank/rank-session.js';
import { newSeed, parseSeed } from '../developer/developer-generator.js';
import { copyWithToast, downloadText } from '../developer/developer-io.js';
import { RankPlayScreen, UNTIMED_TIMING } from './rank-play-screen.js';
import { renderRankResult } from './rank-result-screen.js';
import { createOptionFigure, renderUniform } from './rank-figure.js';
import { buildExplanation } from './explanation-view.js';

const FORMAT_LABELS = { tree: '樹形図', table: '表' };
const DIFF_LABELS = { order: '順番を変えた', reuse: '再使用を変えた', both: '順番と再使用を変えた' };

export function initialRankState() {
  return {
    form: {
      course: 'counting', level: 1, templateId: 'auto', format: 'auto', seedMode: 'auto', seed: '', count: 1,
    },
    batch: null,
    attack: {
      course: 'counting', startLevel: 1, startScore: 0, remainingSec: 120,
    },
    validation: { runs: 5, report: null, running: false },
  };
}

function selectField(label, value, options, onChange, field) {
  const select = h('select', {
    class: 'dev-select', dataset: { devField: field }, onChange: (e) => onChange(e.target.value),
  }, options.map(([v, l]) => h('option', { value: String(v), selected: String(v) === String(value) }, l)));
  return h('label', { class: 'dev-field' }, h('span', { class: 'dev-field__label' }, label), select);
}

function btn(label, action, onClick, variant = 'secondary', extra = {}) {
  return h('button', {
    type: 'button', class: `btn btn--small btn--${variant}`, dataset: { action }, onClick, ...extra,
  }, label);
}

function outcomeText(base, outcomes) {
  const items = base.items ?? [];
  const name = (id) => items.find((x) => x.id === id)?.label ?? String(id);
  return outcomes.map((o) => o.map(name).join(base.treeConfig?.resultJoiner ?? '')).join('・');
}

/** 条件を指定して生成する（テンプレート・形式の「自動」は本番と同じ選び方） */
export function generateRankBatch(form, baseSeed, count, pools) {
  const results = [];
  const used = new Set();
  for (let i = 0; i < count; i += 1) {
    const seed = deriveSeed(baseSeed, i);
    const res = generateRankQuestion({
      course: form.course,
      level: Number(form.level),
      seed,
      pools,
      exclude: used,
      templateId: form.templateId === 'auto' ? null : form.templateId,
      format: form.format === 'auto' ? null : form.format,
    });
    if (res.question) used.add(res.question.signature);
    results.push({
      number: i + 1, seed, question: res.question, attempts: res.attempts, failures: res.failures,
    });
  }
  return { form: { ...form }, baseSeed, results };
}

/** 一括検証：コース×レベル×テンプレート×形式 を runs 回ずつ（非同期で少しずつ） */
export async function validateRankAll(runs, pools, onProgress) {
  const jobs = [];
  for (const course of Object.keys(RANK_TEMPLATE_TABLE)) {
    for (const level of [1, 2, 3, 4, 5, 6]) {
      for (const e of rankEntries(course, level)) {
        for (const format of Object.keys(e.types)) {
          for (let r = 0; r < runs; r += 1) {
            jobs.push({
              course, level, templateId: e.templateId, format,
            });
          }
        }
      }
    }
  }
  const baseSeed = newSeed();
  const issues = [];
  let ok = 0;
  for (let i = 0; i < jobs.length; i += 1) {
    const j = jobs[i];
    const seed = deriveSeed(baseSeed, i);
    const res = generateRankQuestion({
      ...j, seed, pools,
    });
    if (!res.question) issues.push({ ...j, seed, reason: res.failures.at(-1)?.reason ?? 'unknown' });
    else {
      const errors = validateRankQuestion(res.question);
      if (errors.length) issues.push({ ...j, seed, reason: errors.join(' / '), question: res.question });
      else ok += 1;
    }
    if (i % 40 === 39) {
      onProgress?.(i + 1, jobs.length);
      await new Promise((r) => { setTimeout(r, 0); });
    }
  }
  return {
    baseSeed, total: jobs.length, ok, issues,
  };
}

/** 問題の詳細（モーダル） */
export function openRankDetail(m, q, o = {}) {
  const base = q.base;
  const cards = h('div', { class: 'rank-review__options' });
  const figures = [];
  for (const opt of q.options) {
    const viewport = h('div', { class: 'rank-option__viewport' });
    cards.append(h('article', { class: ['rank-option', 'rank-option--review', opt.isCorrect ? 'is-answer' : ''].join(' '), dataset: { devRankOption: opt.id } },
      h('div', { class: 'rank-option__head' },
        h('span', { class: 'rank-option__id' }, opt.id),
        opt.isCorrect ? h('span', { class: 'rank-option__tag rank-option__tag--answer' }, '正解') : h('span', { class: 'rank-option__tag rank-option__tag--chosen' }, DIFF_LABELS[opt.diff] ?? '誤答')),
      viewport,
      h('dl', { class: 'dev-kv' },
        h('dt', {}, '整理方法'), h('dd', {}, RANK_RULES[opt.rule]?.label ?? opt.rule),
        h('dt', {}, '場合の数'), h('dd', {}, `${opt.count}通り`),
        h('dt', {}, '場合'), h('dd', { class: 'dev-kv__long' }, outcomeText(base, opt.outcomes))),
      opt.isCorrect ? null : h('p', { class: 'rank-option__reason' }, opt.reason)));
    figures.push({ viewport, opt });
  }
  const answer = q.answer.type === 'integer' ? `${q.answer.value}${q.countUnit}` : `${q.answer.numerator}/${q.answer.denominator}`;
  const body = h('div', { class: 'dev-rank-detail', dataset: { devRankDetail: q.id } },
    h('dl', { class: 'dev-kv' },
      h('dt', {}, 'コース・レベル'), h('dd', {}, `${q.course}・${levelInfo(q.rankLevel).label}`),
      h('dt', {}, 'テンプレート'), h('dd', {}, `${q.sourceTemplateId}（${FORMAT_LABELS[q.format]}・難易度${q.generation?.difficulty ?? '-'}）`),
      h('dt', {}, 'シード'), h('dd', {}, `${q.seed}（元の問題 ${q.generation?.subSeed ?? '-'}）`),
      h('dt', {}, '署名'), h('dd', { class: 'dev-kv__long' }, q.signature),
      h('dt', {}, '正しい整理方法'), h('dd', {}, RANK_RULES[q.correctRule]?.label ?? q.correctRule),
      h('dt', {}, '答え'), h('dd', { dataset: { devRankAnswer: answer } }, answer),
      h('dt', {}, 'すべての場合・条件'), h('dd', {}, `${q.totalCount}・${q.targetCount}`)),
    h('p', { class: 'rank-review__question' }, renderQuestionText(q.question)),
    q.instruction ? h('p', { class: 'rank-review__instruction' }, q.instruction) : null,
    cards,
    h('details', { class: 'rank-review__explain' }, h('summary', {}, '解説（元の問題）'), buildExplanation(base)));
  const modal = m.screens.openModal({
    title: '段位認定の問題の詳細',
    className: 'modal--wide modal--rank-review modal--dev',
    body,
    actionsInHeader: true,
    actions: [
      { label: '時間制限なしで解く', variant: 'primary', id: 'dev-rank-trial', onClick: (close) => { close(); o.onTrial?.(q); } },
      { label: 'JSON', variant: 'secondary', id: 'dev-rank-json', onClick: () => copyWithToast(JSON.stringify(q, null, 2), 'JSON をコピーしました') },
      { label: 'とじる', variant: 'secondary', sfx: 'cancel', onClick: (close) => close() },
    ],
  });
  renderUniform(figures.map((f) => createOptionFigure(f.viewport, base, f.opt)));
  return modal;
}

/** 時間制限なしで1問 */
export function startRankUntimedTrial(m, q) {
  const list = [q];
  let i = 0;
  const session = createRankSession({
    course: q.course, grade: 'junior2', seed: q.seed, provider: () => list[i++] ?? null, timing: UNTIMED_TIMING, persist: false,
  });
  prepareFirstQuestion(session);
  m.screens.show('rank-replay', (el) => {
    const screen = new RankPlayScreen(el, {
      screens: m.screens,
      session,
      untimed: true,
      title: 'DEV MODE：時間制限なしで1問',
      onBack: () => m.showHome(),
      onFinish: (s) => {
        m.screens.openModal({
          title: s.correct > 0 ? '正解（DEV MODE）' : '終了（DEV MODE）',
          body: h('p', { class: 'modal__message' }, `図の選びまちがい ${s.wrongChoices}回・答えのまちがい ${s.wrongAnswers}回・約分の注意 ${s.softErrors}回。記録には保存しません。`),
          dismissible: false,
          actions: [{
            label: '開発者確認画面へ', variant: 'primary', id: 'ok', onClick: (close) => { close(); m.showHome(); },
          }],
        });
      },
    });
    m.rankPlay = screen;
    return () => screen.destroy();
  });
}

/** タイムアタック確認（開始レベル・開始得点・残り時間を指定。記録しない） */
export function startRankTimeAttack(m, a) {
  const pools = m.data.pools;
  const session = createRankSession({
    course: a.course,
    grade: 'junior2',
    seed: newSeed(),
    provider: (req) => generateRankQuestion({ course: a.course, ...req, pools }).question,
    developer: { startScore: Number(a.startScore), startLevel: Number(a.startLevel), startRemainingMs: Number(a.remainingSec) * 1000 },
  });
  if (!prepareFirstQuestion(session)) {
    m.toast('問題を用意できませんでした');
    return;
  }
  m.screens.show('rank-play', (el) => {
    const screen = new RankPlayScreen(el, {
      screens: m.screens,
      session,
      onBack: async () => {
        const ok = await m.screens.confirm({
          title: 'DEV MODE', message: 'タイムアタック確認を終了しますか？（記録には保存しません）', okLabel: '終了する', cancelLabel: '続ける',
        });
        if (ok) m.showHome();
      },
      onFinish: (s) => {
        m.screens.show('rank-result', (rel) => renderRankResult(rel, {
          session: s,
          summary: summarizeRank(s),
          outcome: null,
          developer: true,
          screens: m.screens,
          onRetry: () => startRankTimeAttack(m, a),
          onCourses: () => m.showHome(),
          onTitle: () => m.exit(),
          onReplay: (q) => startRankUntimedTrial(m, q),
        }));
      },
    });
    m.rankPlay = screen;
    return () => screen.destroy();
  });
}

/** 段位認定タブの中身 */
export function renderRankTab(panel, m) {
  if (!m.state.rank) m.state.rank = initialRankState();
  const st = m.state.rank;
  const f = st.form;
  const rerender = () => {
    clearElement(panel);
    renderRankTab(panel, m);
  };
  const levelOptions = RANK_LEVELS.map((l) => [l.level, l.label]);
  const courseOptions = RANK_COURSES.map((c) => [c.id, c.name]);
  const entries = rankEntries(f.course, Number(f.level));
  const templateOptions = [['auto', '自動（本番と同じ）'], ...entries.map((e) => [e.templateId, e.templateId])];
  if (f.templateId !== 'auto' && !entries.some((e) => e.templateId === f.templateId)) f.templateId = 'auto';
  const entry = entries.find((e) => e.templateId === f.templateId);
  const formats = entry ? Object.keys(entry.types) : ['tree', 'table'];
  if (f.format !== 'auto' && !formats.includes(f.format)) f.format = 'auto';
  const seedInput = h('input', {
    type: 'text', inputmode: 'numeric', class: 'dev-input dev-input--seed', value: f.seed ?? '', placeholder: '0〜4294967295', 'aria-label': '乱数シード', dataset: { devField: 'rank-seed' },
    disabled: f.seedMode !== 'manual',
    onInput: (e) => { f.seed = e.target.value; },
  });
  const run = () => {
    const seed = f.seedMode === 'manual' ? parseSeed(f.seed) : newSeed();
    if (seed === null) {
      m.toast('シードは 0〜4294967295 の整数で入力してください');
      return;
    }
    if (f.seedMode !== 'manual') f.seed = String(seed);
    st.batch = generateRankBatch(f, seed, Number(f.count), m.data.pools);
    rerender();
  };
  const summary = rankTemplateSummary();
  const a = st.attack;
  const v = st.validation;

  panel.append(
    h('section', { class: 'dev-card', dataset: { devSection: 'rank-templates' } },
      h('h2', { class: 'dev-card__title' }, `段位認定の対応テンプレート（${summary.length}件）`),
      h('p', { class: 'dev-note' }, '既存の自動生成テンプレートで通常の問題を作り、整理方法（順番を区別するか × 同じものを再使用するか）を変えた3択に変換します。通常の問題・固定問題は変更しません。'),
      h('div', { class: 'dev-table-wrap' }, h('table', { class: 'dev-table', dataset: { devRankTemplates: String(summary.length) } },
        h('thead', {}, h('tr', {}, ['コース', 'テンプレート', 'レベル', '樹形図（難易度）', '表（難易度）'].map((x) => h('th', {}, x)))),
        h('tbody', {}, summary.map((r) => h('tr', {},
          h('td', {}, r.course === 'counting' ? '場合の数' : '確率'),
          h('td', {}, r.templateId),
          h('td', {}, r.levels.map((l) => levelInfo(l).label.replace('LEVEL ', 'L')).join(' ')),
          h('td', {}, r.types.tree ? r.types.tree.join('・') : '―'),
          h('td', {}, r.types.table ? r.types.table.join('・') : '―'))))))),
    h('section', { class: 'dev-card', dataset: { devSection: 'rank-generate' } },
      h('h2', { class: 'dev-card__title' }, '段位認定の問題を生成'),
      h('div', { class: 'dev-filters__grid' },
        selectField('コース', f.course, courseOptions, (x) => { f.course = x; f.templateId = 'auto'; rerender(); }, 'rank-course'),
        selectField('レベル', f.level, levelOptions, (x) => { f.level = Number(x); rerender(); }, 'rank-level'),
        selectField('テンプレート', f.templateId, templateOptions, (x) => { f.templateId = x; rerender(); }, 'rank-template'),
        selectField('出題形式', f.format, [['auto', '自動'], ...formats.map((x) => [x, FORMAT_LABELS[x]])], (x) => { f.format = x; }, 'rank-format'),
        selectField('生成数', f.count, DEVELOPER.generationCounts.map((n) => [n, `${n}問`]), (x) => { f.count = Number(x); }, 'rank-count'),
        selectField('乱数シード', f.seedMode, [['auto', '自動'], ['manual', '手動で指定']], (x) => { f.seedMode = x; rerender(); }, 'rank-seed-mode'),
        h('label', { class: 'dev-field' }, h('span', { class: 'dev-field__label' }, 'シード'), seedInput)),
      h('div', { class: 'dev-actions' },
        btn('生成する', 'dev-rank-generate', run, 'primary'),
        btn('生成結果のJSONを保存', 'dev-rank-save', () => downloadText(`rank-${f.course}-L${f.level}-seed${st.batch.baseSeed}.json`, JSON.stringify(st.batch, null, 2)), 'secondary', { disabled: !st.batch })),
      st.batch ? h('div', { class: 'dev-table-wrap' }, h('table', { class: 'dev-table', dataset: { devRankResults: String(st.batch.results.length) } },
        h('thead', {}, h('tr', {}, ['#', 'シード', 'テンプレート', '形式', '正解', '答え', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, st.batch.results.map((r) => h('tr', { dataset: { devRankRow: String(r.number) } },
          h('td', {}, String(r.number)),
          h('td', {}, String(r.seed)),
          h('td', {}, r.question ? r.question.sourceTemplateId : `生成できません（${r.failures.at(-1)?.reason ?? ''}）`),
          h('td', {}, r.question ? FORMAT_LABELS[r.question.format] : ''),
          h('td', {}, r.question ? r.question.correctOptionId : ''),
          h('td', {}, r.question ? (r.question.answer.type === 'integer' ? String(r.question.answer.value) : `${r.question.answer.numerator}/${r.question.answer.denominator}`) : ''),
          h('td', {}, r.question ? btn('詳細', 'dev-rank-detail', () => openRankDetail(m, r.question, { onTrial: (q) => startRankUntimedTrial(m, q) })) : null)))))) : null),
    h('section', { class: 'dev-card', dataset: { devSection: 'rank-attack' } },
      h('h2', { class: 'dev-card__title' }, 'タイムアタック確認（DEV MODE・記録しない）'),
      h('div', { class: 'dev-filters__grid' },
        selectField('コース', a.course, courseOptions, (x) => { a.course = x; }, 'rank-attack-course'),
        selectField('開始レベル', a.startLevel, levelOptions, (x) => { a.startLevel = Number(x); }, 'rank-attack-level'),
        selectField('開始得点', a.startScore, Array.from({ length: 21 }, (_, i) => [i * 5, `${i * 5}点`]), (x) => { a.startScore = Number(x); }, 'rank-attack-score'),
        selectField('残り時間', a.remainingSec, [[120, '120秒'], [60, '60秒'], [30, '30秒'], [10, '10秒'], [5, '5秒']], (x) => { a.remainingSec = Number(x); }, 'rank-attack-time')),
      h('p', { class: 'dev-note' }, `ロスタイム（${RANK_TIMING.overtimeMs / 1000}秒）・ペナルティは本番と同じです。終了後の結果画面は「開発者確認」と表示し、記録しません。`),
      h('div', { class: 'dev-actions' }, btn('タイムアタックを始める', 'dev-rank-attack', () => startRankTimeAttack(m, a), 'primary'))),
    h('section', { class: 'dev-card', dataset: { devSection: 'rank-validate' } },
      h('h2', { class: 'dev-card__title' }, '段位認定の一括検証'),
      h('p', { class: 'dev-note' }, 'コース×レベル×テンプレート×形式のすべてで生成し、3択の妥当性（正解が1つ・選択肢が同等でない・場合の数・答え）を検証します。大量生成と独立計算との照合は npm test で行います。'),
      h('div', { class: 'dev-filters__grid' },
        selectField('条件ごとの回数', v.runs, [[1, '1回'], [5, '5回'], [10, '10回']], (x) => { v.runs = Number(x); }, 'rank-val-runs')),
      h('div', { class: 'dev-actions' }, btn(v.running ? '検証中…' : '一括検証する', 'dev-rank-validate', async () => {
        if (v.running) return;
        v.running = true;
        rerender();
        v.report = await validateRankAll(v.runs, m.data.pools, (done, total) => {
          const p = panel.querySelector('[data-dev-rank-progress]');
          if (p) p.textContent = `${done} / ${total}`;
        });
        v.running = false;
        if (panel.isConnected) rerender();
      }, 'primary', { disabled: v.running })),
      v.running ? h('p', { class: 'dev-note', dataset: { devRankProgress: '' }, role: 'status' }, '検証中…') : null,
      v.report ? h('div', { class: 'dev-report', dataset: { devRankReport: String(v.report.issues.length) } },
        h('p', {}, `${v.report.total}件中 ${v.report.ok}件 正常 ／ 問題 ${v.report.issues.length}件（基準シード ${v.report.baseSeed}）`),
        v.report.issues.length ? h('ul', {}, v.report.issues.slice(0, 200).map((it) => h('li', {}, `${it.course} L${it.level} ${it.templateId} ${it.format} seed ${it.seed}：${it.reason}`))) : null,
        btn('結果をJSONでコピー', 'dev-rank-report-copy', () => copyWithToast(JSON.stringify({ ...v.report, issues: v.report.issues.map(({ question, ...x }) => x) }, null, 2)))) : null),
  );
}
