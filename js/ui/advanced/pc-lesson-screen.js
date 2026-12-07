/**
 * 発展学習：チュートリアル（レッスン）の画面と完了画面。
 * - 制限時間なし。前のページへ戻れる。途中で終了できる。すべてのレッスンを自由に選べる
 * - 確認問題のあるページは、すべての問題に正解するか「答えを見る」で解説を確認すると次へ進める（誤答しても何度でも再挑戦できる）
 * - ページの状態（解いた問題）はこの画面の中だけで覚える（保存しない）
 */
import { setChildren } from './dom.js';
import { h } from '../../utils/helpers.js';
import { sfx } from '../../audio/sound-manager.js';
import { buildQuestion } from '../../advanced/advanced-question.js';
import { judgeChoice } from '../../advanced/validation/formula-answer-validator.js';
import { FormulaWorkspace } from './formula-workspace.js';
import { advTopbar } from './pc-screens.js';
import { renderExplanation } from './pc-practice-screen.js';
import { createWidget, renderVisual } from './pc-lesson-visuals.js';

const CHOICES = [
  { id: 'P', label: '順列（P）' },
  { id: 'C', label: '組合せ（C）' },
  { id: 'neither', label: 'どちらでもない' },
];

/** 確認問題の問題データ */
export function lessonQuestion(lesson, pageIndex, qIndex, spec) {
  return buildQuestion({
    ...spec, id: `${lesson.id}-p${pageIndex + 1}-q${qIndex + 1}`, templateId: `${lesson.id}-p${pageIndex + 1}`, category: 'lesson', difficulty: 1,
  });
}

export class PcLessonScreen {
  /**
   * @param {HTMLElement} el
   * @param {object} o { lesson, screens, onExit, onComplete, onHelp, startPage }
   */
  constructor(el, o) {
    this.el = el;
    this.o = o;
    this.lesson = o.lesson;
    this.page = o.startPage ?? 0;
    this.pageState = {};
    this.cleanups = [];
    this.render();
  }

  destroy() { this.cleanups.forEach((f) => f()); this.cleanups = []; }

  stateOf(pi) {
    const page = this.lesson.pages[pi];
    if (!this.pageState[pi]) this.pageState[pi] = { done: (page.exercises ?? []).map(() => false), idx: 0 };
    return this.pageState[pi];
  }

  pageComplete(pi = this.page) {
    return this.stateOf(pi).done.every(Boolean);
  }

  go(pi) {
    this.page = Math.max(0, Math.min(this.lesson.pages.length - 1, pi));
    this.render();
    window.scrollTo(0, 0);
  }

  render() {
    this.destroy();
    const l = this.lesson;
    const p = l.pages[this.page];
    const last = this.page === l.pages.length - 1;
    this.nav = h('nav', { class: 'pcl-nav' });
    const content = h('div', { class: 'pcl-content' });
    setChildren(this.el, h('div', { class: 'hatten hatten-lesson', dataset: { pcLessonId: l.id, pcLessonPage: String(this.page + 1) } },
      advTopbar({
        title: `📘 ${l.id}`, en: null, onBack: () => this.o.onExit(), onHelp: this.o.onHelp, backLabel: '‹ 一覧',
      }),
      h('main', { class: 'hatten-body pcl-body' },
        h('p', { class: 'pcl-lesson-title' }, l.title),
        h('div', { class: 'pcl-progress', 'aria-label': `${this.page + 1} / ${l.pages.length} ページ` },
          l.pages.map((_, i) => h('span', { class: `pcl-progress__dot${i === this.page ? ' is-current' : ''}${i < this.page ? ' is-done' : ''}` }))),
        h('h2', { class: 'pcl-page-title', 'data-autofocus': '', tabindex: '-1' }, p.title),
        ...p.text.map((t) => h('p', { class: 'pcl-text' }, t)),
        p.visual ? renderVisual(p.visual) : null,
        content,
        this.nav)));
    if (p.widget) {
      const wdg = createWidget(p.widget, { screens: this.o.screens, onDone: () => {} });
      content.append(wdg.element);
      this.cleanups.push(wdg.destroy);
    }
    if (p.exercises?.length) this.renderExercise(content);
    this.renderNav();
    this.el.querySelector('.pcl-page-title')?.focus({ preventScroll: true });
    void last;
  }

  renderNav() {
    const last = this.page === this.lesson.pages.length - 1;
    const can = this.pageComplete();
    setChildren(this.nav,
      h('button', {
        type: 'button', class: 'btn btn--secondary', dataset: { action: 'pcl-prev', sfx: 'page' }, disabled: this.page === 0, onClick: () => this.go(this.page - 1),
      }, '‹ 前へ'),
      h('span', { class: 'pcl-nav__pos' }, `${this.page + 1} / ${this.lesson.pages.length}`),
      h('button', {
        type: 'button',
        class: 'btn btn--primary',
        dataset: { action: last ? 'pcl-complete' : 'pcl-next', sfx: last ? 'none' : 'page' },
        disabled: !can,
        title: can ? '' : '確認問題に正解するか、「答えを見る」で解説を確認しよう',
        onClick: () => (last ? this.o.onComplete(this.lesson) : this.go(this.page + 1)),
      }, last ? 'レッスン完了 ›' : '次へ ›'),
      can ? null : h('p', { class: 'pcl-nav__note' }, '確認問題に正解するか、「答えを見る」で解説を確認すると次へ進めます。'),
    );
  }

  renderExercise(container) {
    const pi = this.page;
    const p = this.lesson.pages[pi];
    const st = this.stateOf(pi);
    const spec = p.exercises[st.idx];
    const q = lessonQuestion(this.lesson, pi, st.idx, spec);
    const area = h('div', { class: 'pcl-ex__work' });
    const footer = h('div', { class: 'pcl-ex__footer' });
    const drawFooter = () => {
      const solved = st.done[st.idx];
      const more = st.idx < p.exercises.length - 1;
      setChildren(footer,
        h('button', {
          type: 'button',
          class: 'btn btn--secondary btn--small',
          dataset: { action: 'pcl-hint', sfx: 'hint' },
          onClick: () => this.o.screens.openModal({
            title: '💡 ヒント', body: h('ol', { class: 'pcp-hint__list' }, q.hints.filter(Boolean).map((t) => h('li', {}, t))), actions: [{ label: 'とじる', variant: 'primary', sfx: 'cancel', onClick: (c) => c() }],
          }),
        }, '💡 ヒント'),
        h('button', {
          type: 'button',
          class: 'btn btn--secondary btn--small',
          dataset: { action: 'pcl-reveal', sfx: 'page' },
          onClick: () => {
            this.o.screens.openModal({
              title: '📖 答えと解説', className: 'modal--wide modal--pc-explanation', body: renderExplanation(q), actions: [{ label: 'とじる', variant: 'primary', sfx: 'cancel', onClick: (c) => c() }],
            });
            st.done[st.idx] = true;
            drawFooter();
            this.renderNav();
          },
        }, '答えを見る'),
        solved && more ? h('button', {
          type: 'button', class: 'btn btn--primary btn--small', dataset: { action: 'pcl-next-question', sfx: 'page' }, onClick: () => { st.idx += 1; this.render(); },
        }, '次の問題 ›') : null,
      );
    };
    container.append(h('section', { class: 'pcl-ex', dataset: { pclExercise: `${st.idx + 1}/${p.exercises.length}` } },
      h('p', { class: 'pcl-ex__head' }, `確認問題 ${st.idx + 1} / ${p.exercises.length}${st.done[st.idx] ? '　✔' : ''}`),
      h('p', { class: 'pcp-question__text' }, q.question),
      q.instruction ? h('p', { class: 'pcp-question__inst' }, q.instruction) : null,
      area,
      footer));
    const onSolved = () => {
      st.done[st.idx] = true;
      drawFooter();
      this.renderNav();
    };
    if (q.answerType === 'pc-choice') {
      let choice = null;
      let result = null;
      const drawChoice = () => {
        setChildren(area,
          h('div', { class: 'pcp-choice__options' }, CHOICES.map((c) => h('button', {
            type: 'button',
            class: `pcp-choice__opt${choice === c.id ? ' is-selected' : ''}`,
            dataset: { pcChoice: c.id, sfx: 'select' },
            disabled: Boolean(result?.correct),
            onClick: () => { choice = c.id; result = null; drawChoice(); },
          }, h('strong', {}, c.label)))),
          result ? h('div', { class: `pcw-verdict is-${result.verdict}`, dataset: { pcwVerdict: result.verdict } },
            h('p', { class: 'pcw-verdict__title' }, result.correct ? '⭕ 正解！' : '✖ もう一度考えてみよう'),
            h('ul', { class: 'pcw-verdict__msgs' }, result.messages.map((m) => h('li', {}, m)))) : null,
          result?.correct ? null : h('button', {
            type: 'button',
            class: 'btn btn--primary btn--check',
            dataset: { action: 'pcw-judge', sfx: 'none' },
            onClick: () => {
              const r = judgeChoice(q, choice);
              if (r.status !== 'judged') { sfx('softError'); return; }
              result = r;
              sfx(r.correct ? 'questionCorrect' : 'incorrect');
              drawChoice();
              if (r.correct) onSolved();
            },
          }, '答え合わせ'),
        );
      };
      drawChoice();
    } else {
      const ws = new FormulaWorkspace(area, {
        question: q,
        mode: 'jikkuri',
        screens: this.o.screens,
        unit: q.unit,
        onJudged: (r) => { if (r.correct) onSolved(); },
      });
      this.ws = ws;
      this.cleanups.push(() => ws.destroy());
    }
    drawFooter();
  }
}

/** レッスン完了画面 */
export function renderPcLessonComplete(el, o) {
  const l = o.lesson;
  el.append(h('div', { class: 'hatten hatten-lesson-complete', dataset: { pcLessonComplete: l.id } },
    advTopbar({ title: '📘 チュートリアル', en: 'TUTORIAL', onBack: o.onList, backLabel: '‹ 一覧' }),
    h('main', { class: 'hatten-body' },
      h('h2', { class: 'hatten-result__title', 'data-autofocus': '' }, 'LESSON COMPLETE!'),
      h('p', { class: 'pcl-lesson-title' }, `${l.id} ${l.title}`),
      h('section', { class: 'pcl-summary' }, h('h3', {}, '学習内容のまとめ'), h('ul', {}, l.summary.map((t) => h('li', {}, t)))),
      h('section', { class: 'pcl-summary pcl-summary--formula' }, h('h3', {}, '覚えておきたい公式'), h('ul', {}, l.formulas.map((t) => h('li', {}, t)))),
      h('div', { class: 'hatten-result__actions' },
        o.onNext ? h('button', { type: 'button', class: 'btn btn--primary', dataset: { action: 'pcl-next-lesson', sfx: 'none' }, onClick: o.onNext }, '次のレッスンへ ›') : null,
        h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'pcl-practice', sfx: 'none' }, onClick: o.onPractice }, '✏️ 関連する問題演習へ'),
        h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'pcl-again', sfx: 'none' }, onClick: o.onAgain }, '↻ もう一度学習する'),
        h('button', { type: 'button', class: 'btn btn--ghost', dataset: { action: 'pcl-list', sfx: 'cancel' }, onClick: o.onList }, 'レッスン一覧へ')))));
}
