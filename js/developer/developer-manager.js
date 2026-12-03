/**
 * 開発者確認画面の管理（データの読み込み・画面遷移・一時的な状態）。
 *
 * タイトル画面 →（著作権表示を7回タップ）→ 開発者確認画面 → 問題詳細 → 試し解き（DEV MODE）→ 問題詳細 → 開発者確認画面 → タイトル画面
 *
 * - 状態（タブ・検索・絞り込み・並べ替え・ページ・スクロール位置・生成した問題・検証結果）はメモリ上だけに持ち、
 *   開発者確認画面を終了すると破棄する。通常の保存データ（学習記録・設定）には書き込まない（SaveStore を受け取らない）
 * - 通常のトレーニングの直前の設定・タイトル画面で選んだ学習コースは変更しない
 * - 生成した問題は保持し、詳細を見る・試し解きのたびに生成し直さない。通常の固定問題には追加しない
 */
import { QUESTION_FILES } from '../config.js';
import { LESSON_FILES, createLessonCatalog } from '../lessons/lesson-data.js';
import { TEMPLATES, getTemplate } from '../generators/template-registry.js';
import { buildQuestionCatalog, defaultFilters } from './developer-question-catalog.js';
import {
  generateBatch, generateComparisonBatch, newSeed, normalizeForm, reproductionInfo,
} from './developer-generator.js';
import {
  runTemplateValidation, templateJobs, validateFixedQuestions, validateLessonData,
} from './developer-validator.js';
import { lessonStartPage } from './developer-preview.js';
import { toast } from './developer-io.js';
import { renderDeveloperHome, renderLessonDetail } from '../ui/developer-screen.js';
import { renderDeveloperDetail } from '../ui/developer-detail-screen.js';
import {
  showDeveloperLessonPreview, showDeveloperLessonResult, showDeveloperPlay, showDeveloperTrialResult,
} from '../ui/developer-play-screen.js';
import { h } from '../utils/helpers.js';

async function getJson(path) {
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`データを読み込めませんでした: ${path}`);
  return response.json();
}

function initialState() {
  const wide = typeof window === 'undefined' || window.innerWidth >= 700;
  return {
    tab: 'fixed',
    scroll: {},
    fixed: {
      filters: defaultFilters(), sort: 'id', page: 0, filtersOpen: wide, view: null,
    },
    generator: {
      tplFilters: defaultFilters(),
      tplPage: 0,
      filtersOpen: wide,
      form: {
        templateId: TEMPLATES[0].id, seedMode: 'auto', seed: '', count: 1,
      },
      batch: null,
      comparison: {
        form: {
          type: 'tree', difficulty: 1, groups: 'both', seed: '', count: 1,
        },
        batch: null,
      },
    },
    validation: {
      runs: 1, templateId: null, report: null, running: false, progress: null,
    },
  };
}

export class DeveloperManager {
  /**
   * @param {object} ctx { screens, bank, lessons, version, onExit }
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.screens = ctx.screens;
    this.version = ctx.version;
    this.state = initialState();
    this.data = null;
    this.abort = null;
    this.current = null; // いま表示している問題（詳細・試し解き）{ entry, list, index, back }
  }

  async start() {
    this.screens.show('developer', (el) => {
      el.append(h('div', { class: 'dev dev--loading' }, h('p', { role: 'status' }, '開発者確認画面のデータを読み込み中…')));
    });
    try {
      await this.load();
    } catch (error) {
      console.error(error);
      this.screens.show('developer', (el) => {
        el.append(h('div', { class: 'dev' }, h('p', { role: 'alert' }, `データを読み込めませんでした：${error.message}`),
          h('button', { type: 'button', class: 'btn btn--secondary', onClick: () => this.exit() }, 'タイトルへ戻る')));
      });
      return;
    }
    this.showHome();
  }

  /** 読み込み元のデータ（検証で除外された問題も含めて確認するため、元のファイルを読み直す） */
  async load() {
    const categories = this.ctx.bank?.categories ?? null;
    const pools = this.ctx.bank?.pools ?? null;
    const fixedFiles = await Promise.all(Object.values(QUESTION_FILES).map(async (file) => ({ file, list: await getJson(file) })));
    const [lessonData, lessonQuestionList] = await Promise.all([getJson(LESSON_FILES.lessons), getJson(LESSON_FILES.questions)]);
    const lessonCatalog = createLessonCatalog(lessonData, lessonQuestionList);
    const lessonUsage = new Map();
    for (const lesson of lessonData.lessons ?? []) {
      const add = (id) => {
        if (!id) return;
        if (!lessonUsage.has(id)) lessonUsage.set(id, []);
        const code = `L${String(lesson.lessonNumber).padStart(2, '0')}`;
        if (!lessonUsage.get(id).includes(code)) lessonUsage.get(id).push(code);
      };
      for (const page of lesson.pages ?? []) {
        add(page.task?.question);
        if (page.type === 'practice') (page.questions ?? []).forEach(add);
        const v = page.visual;
        [v?.question, v?.tree, v?.table, ...(v?.panels ?? []).map((p) => p.question)].forEach(add);
      }
    }
    this.data = {
      categories,
      pools,
      fixedFiles,
      fixed: buildQuestionCatalog(fixedFiles, categories, 'fixed'),
      lessonData,
      lessonQuestionList,
      lessonCatalog,
      lessonUsage,
      lessonRawCount: (lessonData.lessons ?? []).length,
      lessonValidCount: lessonCatalog.lessons.length,
      lessonQuestions: buildQuestionCatalog([{ file: LESSON_FILES.questions, list: lessonQuestionList }], categories, 'lesson'),
      templateCount: TEMPLATES.length,
      categoryCount: categories?.groups?.length ?? 0,
    };
  }

  toast(message) {
    toast(message);
  }

  exit() {
    this.abort && (this.abort.aborted = true);
    this.ctx.onExit();
  }

  // ---------------------------------------------------------------- 一覧
  saveScroll() {
    if (this.screens.currentName === 'developer') this.state.scroll[this.state.tab] = window.scrollY;
  }

  restoreScroll() {
    const y = this.state.scroll[this.state.tab] ?? 0;
    requestAnimationFrame(() => window.scrollTo(0, y));
  }

  showHome() {
    this.current = null;
    this.screens.show('developer', (el) => {
      renderDeveloperHome(el, this);
    });
    this.restoreScroll();
  }

  /** 戻り先（一覧またはレッスン詳細） */
  goBack(back) {
    if (back?.back === 'lesson') this.openLesson(back.lessonId);
    else this.showHome();
  }

  // ---------------------------------------------------------------- 問題詳細・試し解き
  openDetail(entry, list = [entry], index = 0, back = this.current?.back ?? null) {
    this.saveScroll();
    this.current = {
      entry, list, index, back,
    };
    this.screens.show('developer-detail', (el) => {
      el.dataset.questionId = entry.question.id;
      renderDeveloperDetail(el, {
        entry,
        nav: { list, index },
        categories: this.data.categories,
        lessonUsage: entry.kind === 'lesson' ? this.data.lessonUsage.get(entry.question.id) ?? [] : null,
        screens: this.screens,
        version: this.version,
        onBack: () => this.goBack(back),
        onTry: (step) => this.startTrial(entry, step, list, index, back),
        onOpen: (e, i) => this.openDetail(e, list, i, back),
      });
    });
  }

  startTrial(entry, startStep = 0, list = [entry], index = 0, back = this.current?.back ?? null) {
    this.saveScroll();
    this.current = {
      entry, list, index, back,
    };
    showDeveloperPlay({
      screens: this.screens,
      entry,
      startStep,
      onBack: () => this.openDetail(entry, list, index, back),
      onRestart: (step) => this.startTrial(entry, step, list, index, back),
      onPlay: (play, run) => { this.play = play; this.run = run; },
      onFinish: (summary) => showDeveloperTrialResult({
        screens: this.screens,
        entry,
        summary,
        version: this.version,
        prev: index > 0 ? { entry: list[index - 1], index: index - 1 } : null,
        next: index < list.length - 1 ? { entry: list[index + 1], index: index + 1 } : null,
        onAgain: () => this.startTrial(entry, 0, list, index, back),
        onDetail: () => this.openDetail(entry, list, index, back),
        onOpen: (e, i) => this.openDetail(e, list, i, back),
      }),
    });
  }

  // ---------------------------------------------------------------- 自動生成
  /** 生成した問題の確認用の項目 */
  static generatedEntry(question, extra) {
    return {
      key: `gen:${extra.seed}:${extra.number}`, kind: 'generated', question, group: question.categoryGroup, ...extra,
    };
  }

  generate(form, seed, count) {
    const template = getTemplate(form.templateId);
    const cond = normalizeForm(template, form);
    const batch = generateBatch(cond, seed, count, this.data.pools);
    batch.entries = batch.results.filter((r) => r.ok).map((r) => DeveloperManager.generatedEntry(r.question, {
      seed: r.seed, number: r.number, reproduction: r.reproduction, condition: r.condition, duplicateOf: r.duplicateOf,
    }));
    this.state.generator.batch = batch;
    return batch;
  }

  generateComparison(cond, seed, count) {
    const batch = generateComparisonBatch(cond, seed, count, this.data.pools);
    batch.entries = batch.pairs.filter((p) => p.ok).flatMap((p) => [p.ordered, p.unordered].map((q) => DeveloperManager.generatedEntry(q, {
      seed: p.seed, number: p.number, pairNumber: p.number, reproduction: p.reproduction, condition: { ...cond, comparison: true },
    })));
    this.state.generator.comparison.batch = batch;
    return batch;
  }

  // ---------------------------------------------------------------- レッスン
  openLesson(lessonId) {
    const lesson = this.data.lessonCatalog.lessons.find((l) => l.id === lessonId);
    if (!lesson) return;
    this.saveScroll();
    this.current = { back: { back: 'lesson', lessonId } };
    this.screens.show('developer-lesson-detail', (el) => renderLessonDetail(el, this, lesson));
  }

  async previewLesson(lessonId, pageIndex = 0) {
    const lesson = this.data.lessonCatalog.lessons.find((l) => l.id === lessonId);
    if (!lesson) return;
    const start = lessonStartPage(lesson, pageIndex);
    if (start.adjusted) {
      const ok = await this.screens.confirm({
        title: 'レッスンプレビュー',
        message: `このページは前のページ（${start.fromPageId}）の解答状態を引き継ぐため、単独では初期状態を再現できません。${start.fromPageId} のページから開始します。`,
        okLabel: '開始する',
        cancelLabel: 'やめる',
      });
      if (!ok) return;
    }
    this.saveScroll();
    showDeveloperLessonPreview({
      screens: this.screens,
      lesson,
      catalog: this.data.lessonCatalog,
      startIndex: start.index,
      onScreen: (screen, session) => { this.lessonScreen = screen; this.lessonSession = session; },
      onExit: () => this.openLesson(lesson.id),
      onFinish: (outcome) => showDeveloperLessonResult({
        screens: this.screens,
        lesson,
        outcome,
        onAgain: () => this.previewLesson(lesson.id, 0),
        onDetail: () => this.openLesson(lesson.id),
        onList: () => this.showHome(),
      }),
    });
  }

  // ---------------------------------------------------------------- データ検証
  setReport(report) {
    this.state.validation.report = report;
    if (this.screens.currentName === 'developer' && this.state.tab === 'validation') this.showHome();
  }

  validateFixed() {
    this.setReport(validateFixedQuestions(this.data.fixedFiles, this.data.categories));
  }

  validateLessons() {
    this.setReport(validateLessonData(this.data.lessonData, this.data.lessonQuestionList, this.data.categories));
  }

  async validateTemplates(ids) {
    const st = this.state.validation;
    if (st.running) return;
    const baseSeed = newSeed();
    const jobs = templateJobs(ids, st.runs, baseSeed);
    this.abort = { aborted: false };
    st.running = true;
    st.report = null; // 前回の結果は消す（実行中に古い結果と取り違えないように）
    st.progress = { percent: 0, text: `0 / ${jobs.length}` };
    if (this.screens.currentName === 'developer' && st === this.state.validation) this.showHome();
    const report = await runTemplateValidation(jobs, {
      pools: this.data.pools,
      categories: this.data.categories,
      signal: this.abort,
      onProgress: (done, total, job) => {
        st.progress = { percent: Math.round((done / Math.max(1, total)) * 100), text: `${done} / ${total}　検証中：${job?.templateId ?? ''}` };
        const el = this.validationProgressEl;
        if (el?.isConnected) {
          el.querySelector('.dev-progress__fill').style.width = `${st.progress.percent}%`;
          el.querySelector('.dev-progress__text').textContent = st.progress.text;
          el.dataset.devProgress = String(done);
        }
      },
    });
    report.baseSeed = baseSeed;
    report.runsPerCondition = st.runs;
    st.running = false;
    this.abort = null;
    this.setReport(report);
  }

  abortValidation() {
    if (this.abort) this.abort.aborted = true;
  }

  /** 検証結果の項目から問題詳細を開けるか */
  canOpenIssue(it) {
    if (it.question) return true;
    if (it.kind === 'fixed') return this.data.fixed.entries.some((e) => e.question.id === it.target);
    if (it.kind === 'lesson-question') return this.data.lessonQuestions.entries.some((e) => e.question.id === it.target);
    return false;
  }

  openIssue(it) {
    if (it.question) {
      const entry = DeveloperManager.generatedEntry(it.question, {
        seed: it.seed, number: 1, reproduction: reproductionInfo(it.condition, it.seed), condition: it.condition,
      });
      this.openDetail(entry, [entry], 0, null);
      return;
    }
    const list = it.kind === 'fixed' ? this.data.fixed.entries : this.data.lessonQuestions.entries;
    const index = list.findIndex((e) => e.question.id === it.target);
    if (index >= 0) this.openDetail(list[index], list, index, null);
  }
}

/** app.js から呼ぶ入口 */
export function openDeveloperScreen(ctx) {
  const manager = new DeveloperManager(ctx);
  manager.start();
  return manager;
}
