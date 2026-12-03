/**
 * レッスン画面（1レッスン分の受講）。
 *
 * ページの種類ごとの表示
 * - intro・explain・demonstration・choice・summary … レッスン専用の画面（図解・説明文・選択問題・前へ／次へ）
 * - guided-action・interactive-task … 既存のトレーニング画面（PlayScreen）に、レッスンの見出し・説明・操作ガイドを差し込む
 * - practice … 既存のトレーニング画面で確認問題を解く（ヒント・正解を見る・解説も同じ）。成績はトレーニングとは別に記録する
 *
 * 進行の状態は lesson-session.js（lessonSession）が持ち、この画面は表示と操作の受け付けだけを行う。
 * ページを切り替えるときは、前のページの画面（PlayScreen・図解）を破棄し、イベント・監視・タイマーを止める。
 */
import { h, clearElement } from '../utils/helpers.js';
import { PlayScreen } from './play-screen.js';
import { renderMathText as mt } from './fraction-view.js';
import { sfx, soundManager } from '../audio/sound-manager.js';
import { renderSoundToggle } from './sound-toggle.js';
import { openExplanation } from './explanation-view.js';
import { renderVisual } from '../lessons/lesson-visuals.js';
import { applyGuide, clearGuide } from '../lessons/lesson-guide.js';
import {
  CHECK_GOALS, allGoalsMet, announceAction, checkAction, currentGoalIndex, goalTargets,
} from '../lessons/lesson-goals.js';
import {
  canGoNext, createPageRun, currentPage, finishSession, goNext, goPrev, isBuilderPage, isPageComplete,
  markPageComplete, recordPracticeResult, resetPage,
} from '../lessons/lesson-session.js';

const PAGE_LABELS = {
  intro: 'はじめに',
  explain: 'わかる',
  demonstration: 'わかる',
  'guided-action': 'やってみる',
  'interactive-task': 'やってみる',
  choice: 'かんがえる',
  practice: 'チャレンジ',
  summary: 'まとめ',
};

export function lessonCode(lesson) {
  return `LESSON ${String(lesson.lessonNumber).padStart(2, '0')}`;
}

export class LessonScreen {
  /**
   * @param {HTMLElement} root
   * @param {object} o { lesson, catalog, session, screens, onExit, onFinish }
   */
  constructor(root, o) {
    this.root = root;
    this.o = o;
    this.lesson = o.lesson;
    this.session = o.session;
    this.catalog = o.catalog;
    this.play = null;
    this.visual = null;
    this.guideKey = null;
    this.render();
  }

  destroy() {
    this.teardownPage();
  }

  teardownPage() {
    this.play?.destroy();
    this.play = null;
    this.visual?.destroy?.();
    this.visual = null;
    this.guideKey = null;
  }

  get page() {
    return currentPage(this.session, this.lesson);
  }

  pageState(page = this.page) {
    if (!this.session.pageStates[page.id]) this.session.pageStates[page.id] = {};
    return this.session.pageStates[page.id];
  }

  // ------------------------------------------------------------------ 共通
  buildHeader({ restoreEl = null } = {}) {
    const index = this.session.currentPageIndex;
    const total = this.lesson.pages.length;
    return h('header', { class: 'play-header lesson-header' },
      h('button', {
        type: 'button', class: 'btn btn--ghost btn--icon play-header__back', 'aria-label': 'レッスンをやめて一覧へ戻る', dataset: { action: 'lesson-quit' },
        onClick: () => this.confirmQuit(),
      }, '‹ もどる'),
      h('div', { class: 'lesson-header__title' },
        h('span', { class: 'lesson-header__code' }, lessonCode(this.lesson)),
        h('span', { class: 'lesson-header__name' }, this.lesson.title)),
      restoreEl,
      h('div', { class: 'play-header__progress lesson-header__progress', 'aria-label': `${total}ページ中${index + 1}ページ目` },
        h('span', { class: 'play-header__count' }, h('strong', {}, String(index + 1)), ` / ${total}`),
        h('span', { class: 'progress', 'aria-hidden': 'true' },
          h('span', { class: 'progress__bar', style: { width: `${((index + 1) / total) * 100}%` } }))),
      renderSoundToggle('play-header__sound'));
  }

  async confirmQuit() {
    const ok = await this.o.screens.confirm({
      title: 'レッスンを終了しますか？',
      message: '今回のレッスンの途中経過は保存されません。（クリア済みのレッスンの記録は消えません）',
      okLabel: '終了する',
      cancelLabel: 'レッスンを続ける',
      danger: true,
    });
    if (ok) this.o.onExit();
  }

  next() {
    if (!canGoNext(this.session, this.lesson)) return;
    if (this.session.currentPageIndex >= this.lesson.pages.length - 1) {
      // 完了は一度だけ（保存の間に「レッスン完了」をもう一度押しても二重に終えない）
      if (this.finishing) return;
      this.finishing = true;
      // 完了の音（LESSON CLEAR! / COMPLETE!）は完了画面で鳴らすので、ボタンの音は鳴らさない
      soundManager.suppressClick();
      const outcome = finishSession(this.session, this.lesson);
      this.o.onFinish(outcome);
      return;
    }
    goNext(this.session, this.lesson);
    sfx('page');
    this.render();
  }

  prev() {
    if (!goPrev(this.session)) return;
    sfx('page');
    this.render();
  }

  /** 「もう一度やってみる」：このページ（と、状態を引き継ぐ後のページ）を最初の状態に戻す */
  redo() {
    resetPage(this.session, this.lesson, this.page.id);
    sfx('reset');
    this.render();
  }

  render() {
    this.teardownPage();
    clearElement(this.root);
    const page = this.page;
    this.root.dataset.lessonPage = page.id;
    this.root.dataset.pageType = page.type;
    if (isBuilderPage(page)) this.renderBuilderPage(page);
    else if (page.type === 'practice') this.renderPracticePage(page);
    else this.renderContentPage(page);
    const heading = this.root.querySelector('[data-autofocus], h1');
    if (heading) {
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  }

  // ------------------------------------------------------------------ 説明・図解・選択・まとめ
  renderContentPage(page) {
    const state = this.pageState(page);
    if (['intro', 'explain', 'summary'].includes(page.type)) markPageComplete(this.session, page.id);
    const content = h('section', { class: 'lesson-content' });
    const visualBox = page.visual ? h('section', { class: 'lesson-visual', 'aria-label': '図解' }) : null;
    this.nextBtn = h('button', {
      type: 'button', class: 'btn btn--primary lesson-footer__next', dataset: { action: 'lesson-next' }, onClick: () => this.next(),
    }, page.type === 'summary' ? 'レッスン完了 ▶' : '次へ ▶');
    const prevBtn = h('button', {
      type: 'button', class: 'btn btn--secondary lesson-footer__prev', dataset: { action: 'lesson-prev' },
      disabled: this.session.currentPageIndex === 0, onClick: () => this.prev(),
    }, '◀ 前へ');

    this.root.append(h('div', { class: `lesson lesson--${page.type}${visualBox ? ' has-visual' : ''}` },
      this.buildHeader(),
      h('main', { class: 'lesson-body' }, visualBox, content),
      h('footer', { class: 'lesson-footer' }, prevBtn, this.nextBtn)));

    const caption = h('p', { class: 'lesson-caption', 'aria-live': 'polite' });
    content.append(
      h('div', { class: 'lesson-content__kicker' }, PAGE_LABELS[page.type] ?? ''),
      h('h1', { class: 'lesson-content__title', 'data-autofocus': '' }, page.title));
    if (page.type === 'intro') content.append(...this.introBody(page));
    else if (page.type === 'summary') content.append(...this.summaryBody(page));
    else content.append(...(page.text ?? []).map((t) => h('p', { class: 'lesson-text' }, mt(t))));
    if (page.visual) {
      const frameCount = this.mountVisual(page, visualBox, caption, state);
      if (frameCount > 1 || page.visual.type === 'tree-table') content.append(caption);
      else if (caption.textContent) content.append(caption);
    }
    if (page.type === 'choice') content.append(this.choiceBody(page, state));
    this.updateNext();
  }

  introBody(page) {
    return [
      ...(page.text ?? []).map((t) => h('p', { class: 'lesson-text lesson-text--lead' }, mt(t))),
      h('div', { class: 'lesson-goals' },
        h('div', { class: 'lesson-goals__title' }, '🎯 このレッスンの目標'),
        h('ul', { class: 'lesson-goals__list' }, this.lesson.objectives.map((x) => h('li', {}, mt(x))))),
    ];
  }

  summaryBody(page) {
    return [
      page.lead ? h('p', { class: 'lesson-text' }, mt(page.lead)) : null,
      h('ol', { class: 'lesson-points' }, page.points.map((x, i) => h('li', { class: 'lesson-points__item lv-pop', style: { animationDelay: `${i * 80}ms` } }, mt(x)))),
    ].filter(Boolean);
  }

  updateNext() {
    if (this.nextBtn) this.nextBtn.disabled = !isPageComplete(this.session, this.page.id);
  }

  /** 図解を置く。フレームのある図解には「次を表示」「最後まで表示」「もう一度見る」を付ける */
  mountVisual(page, box, caption, state) {
    const visual = renderVisual(page.visual, {
      questionsById: this.catalog.questionsById,
      onInteract: () => {
        markPageComplete(this.session, page.id);
        this.updateNext();
      },
      requestNext: () => setFrame(Math.min(state.frame + 1, visual.frameCount - 1)),
    });
    this.visual = visual;
    const controls = h('div', { class: 'lesson-frames' });
    box.append(visual.el);
    const frames = page.visual.frames ?? [];
    const setFrame = (i) => {
      state.frame = i;
      visual.setFrame(i);
      const captionText = visual.frameCaption?.(i) ?? frames[i]?.caption ?? '';
      // 説明文の中の分数は縦型で表示する
      caption.replaceChildren(...[mt(captionText)].flat());
      caption.hidden = !captionText;
      const last = i >= visual.frameCount - 1;
      if (last) markPageComplete(this.session, page.id);
      clearElement(controls);
      if (visual.frameCount > 1) {
        // ネイティブの append は null を文字列「null」にするので、表示しないボタン（null）を除く
        controls.append(...[
          h('span', { class: 'lesson-frames__count', 'aria-label': `${visual.frameCount}段階中${i + 1}段階目` }, `${i + 1} / ${visual.frameCount}`),
          last
            ? h('button', { type: 'button', class: 'btn btn--small btn--secondary', dataset: { action: 'frame-replay', sfx: 'undo' }, onClick: () => setFrame(0) }, '↺ もう一度見る')
            : h('button', { type: 'button', class: 'btn btn--small btn--primary', dataset: { action: 'frame-next', sfx: 'page' }, onClick: () => setFrame(i + 1) }, '▶ 次を表示'),
          last ? null : h('button', { type: 'button', class: 'btn btn--small btn--ghost', dataset: { action: 'frame-last', sfx: 'confirm' }, onClick: () => setFrame(visual.frameCount - 1) }, '⏭ 最後まで表示'),
        ].filter(Boolean));
      }
      this.updateNext();
    };
    box.append(controls);
    // 一度見終わった図解に戻ったときは、最後の状態で表示する
    setFrame(Math.min(state.frame ?? 0, visual.frameCount - 1));
    return visual.frameCount;
  }

  /** 選択問題（理解度確認・予想）。正解したら（予想はどれを選んでも）次へ進める */
  choiceBody(page, state) {
    if (!state.answers) state.answers = {};
    if (!state.solved) state.solved = {};
    const box = h('div', { class: 'lesson-choice' });
    const draw = () => {
      clearElement(box);
      page.questions.forEach((q, qi) => {
        // 前の問いに正解するまで、次の問いは出さない
        if (qi > 0 && !state.solved[page.questions[qi - 1].id]) return;
        const chosen = state.answers[q.id];
        const solved = Boolean(state.solved[q.id]);
        const isPredict = q.mode === 'predict';
        const feedback = chosen === undefined ? null
          : (chosen === q.answer
            ? h('p', { class: 'lesson-choice__feedback is-correct', role: 'status' }, mt(`${isPredict ? '' : '⭕ '}${q.correct}`))
            : h('p', { class: `lesson-choice__feedback ${isPredict ? 'is-predict' : 'is-wrong'}`, role: 'status' }, mt(q.wrong?.[chosen] ?? 'もう一度考えてみよう。')));
        box.append(h('section', { class: 'lesson-choice__q', dataset: { choiceQuestion: q.id } },
          page.questions.length > 1 ? h('div', { class: 'lesson-choice__num' }, `Q${qi + 1}`) : null,
          h('p', { class: 'lesson-choice__prompt' }, mt(q.prompt)),
          h('div', { class: 'lesson-choice__options', role: 'radiogroup', 'aria-label': q.prompt }, q.options.map((opt) => h('button', {
            type: 'button',
            role: 'radio',
            class: ['lesson-choice__option', chosen === opt.id ? 'is-chosen' : '',
              solved && opt.id === q.answer && !isPredict ? 'is-answer' : '',
              chosen === opt.id && chosen !== q.answer && !isPredict ? 'is-wrong' : ''].join(' '),
            'aria-checked': String(chosen === opt.id),
            disabled: solved,
            dataset: { option: opt.id },
            onClick: () => {
              state.answers[q.id] = opt.id;
              if (isPredict || opt.id === q.answer) state.solved[q.id] = true;
              // 予想の問い（どれを選んでも進める）は正解・不正解の音を使わない
              if (isPredict) sfx('select');
              else sfx(opt.id === q.answer ? 'stepCorrect' : 'incorrect');
              if (page.questions.every((x) => state.solved[x.id])) markPageComplete(this.session, page.id);
              draw();
              this.updateNext();
              box.querySelector(`[data-choice-question="${q.id}"] .lesson-choice__feedback`)?.scrollIntoView?.({ block: 'nearest' });
            },
            'aria-label': opt.label.replace(/(\d+)\/(\d+)/g, '$2分の$1'),
          }, mt(opt.label)))),
          feedback));
      });
    };
    draw();
    return box;
  }

  // ------------------------------------------------------------------ 操作体験（既存のトレーニング画面を使う）
  goalContext(play, page = this.page) {
    const state = this.pageState(page);
    const task = page.task;
    return {
      run: play.run,
      question: play.question,
      ui: play.ui,
      flags: state.flags,
      endStep: task.endStep ?? task.startStep ?? 0,
    };
  }

  renderBuilderPage(page) {
    const task = page.task;
    const state = this.pageState(page);
    if (!state.flags) state.flags = { reduced: false, softChecked: false };
    if (!state.run) {
      const question = this.catalog.questionsById.get(task.question);
      const source = task.from ? this.session.pageStates[task.from]?.run ?? null : null;
      state.run = createPageRun(question, task, source);
    }
    const lessonHooks = {
      card: { label: page.title, lines: page.text ?? [], showQuestion: Boolean(task.showQuestion) },
      buildHeader: ({ restoreEl }) => this.buildHeader({ restoreEl }),
      instruction: (play) => this.builderInstruction(play, page),
      afterRender: (play, scope) => this.afterBuilderRender(play, page, scope),
      primaryAction: (play) => this.builderPrimary(play, page),
      leadingActions: (play, btn) => this.leadingButtons(play, btn, page),
      beforeAction: (event, play) => (state.done ? { ok: false, message: 'このページはできたよ。「次へ」で進もう。' } : checkAction(event, task, this.goalContext(play, page))),
      afterAction: (event, play) => {
        if (event.type === 'reduce') {
          state.flags.reduced = true;
          // 約分する前の分数（LESSON 08：6/36 を入れてから約分したか）
          state.flags.reducedFrom = event.from ?? null;
        }
        return announceAction(event, task, this.goalContext(play, page));
      },
      onCheck: (result) => {
        if (result.isSoft) state.flags.softChecked = true;
      },
    };
    this.play = new PlayScreen(this.root, {
      run: state.run,
      session: null,
      screens: this.o.screens,
      lesson: lessonHooks,
      isLastQuestion: false,
      onQuit: () => this.confirmQuit(),
      onQuestionComplete: () => {},
      onNext: () => this.next(),
    });
  }

  builderInstruction(play, page) {
    const state = this.pageState(page);
    if (state.done) {
      return { main: page.task.doneMessage ?? 'できたね！', sub: '「次へ」で次のページに進もう。', tone: 'done' };
    }
    const goals = page.task.goals;
    const goal = goals[currentGoalIndex(goals, this.goalContext(play, page))];
    return goal ? { main: goal.instruction, sub: goal.sub ?? null } : null;
  }

  builderPrimary(play, page) {
    const state = this.pageState(page);
    if (state.done) return { label: '次へ', action: 'lesson-next', onClick: () => this.next() };
    const goals = page.task.goals;
    const goal = goals[currentGoalIndex(goals, this.goalContext(play, page))];
    if (goal && CHECK_GOALS.includes(goal.type)) return null; // 既存の「答え合わせ」ボタン
    return { label: '次へ', action: 'lesson-next', disabled: true, onClick: () => {} };
  }

  leadingButtons(play, btn, page) {
    const state = this.pageState(page);
    const list = [btn('前へ', '◀', {
      class: 'btn btn--tool lesson-prev', dataset: { action: 'lesson-prev' }, onClick: () => this.prev(),
    })];
    if (state.done) {
      list.push(btn('もう一度やってみる', '↺', {
        class: 'btn btn--tool lesson-redo', dataset: { action: 'lesson-redo' }, onClick: () => this.redo(),
      }));
    }
    return list;
  }

  afterBuilderRender(play, page, scope) {
    const state = this.pageState(page);
    const ctx = this.goalContext(play, page);
    if (scope === 'all' && !state.done && allGoalsMet(page.task.goals, ctx)) {
      state.done = true;
      markPageComplete(this.session, page.id);
      // 操作体験の目標達成：直前の枝の追加などの音より優先する（答え合わせの正解音をすでに鳴らしたときは重ねない）
      if (!soundManager.playedWithin(['stepCorrect', 'questionCorrect'], 400)) sfx('stepCorrect', { exclusive: true });
      play.run.locked = true;
      play.ui.notice = null;
      // 描画の途中なので、描き終わってから「できたね」と「次へ」を表示し直す
      queueMicrotask(() => { if (this.play === play) play.render(); });
      return;
    }
    play.playEl.classList.toggle('is-page-done', Boolean(state.done));
    let targets = [];
    if (state.done) {
      targets = [{ kind: 'action', action: 'lesson-next' }];
    } else {
      const goal = page.task.goals[currentGoalIndex(page.task.goals, ctx)];
      targets = goal ? goalTargets(goal, ctx) : [];
    }
    const key = JSON.stringify(targets);
    applyGuide(play.playEl, targets, { scroll: key !== this.guideKey && scope === 'all' });
    this.guideKey = key;
  }

  // ------------------------------------------------------------------ 確認問題
  renderPracticePage(page) {
    const state = this.pageState(page);
    if (!state.runs) state.runs = [];
    if (state.index === undefined) state.index = 0;
    const index = state.index;
    if (!state.runs[index]) {
      const question = this.catalog.questionsById.get(page.questions[index]);
      state.runs[index] = createPageRun(question, {}, null);
    }
    const run = state.runs[index];
    const many = page.questions.length > 1;
    const hooks = {
      card: {
        label: `${page.title}${many ? ` ${index + 1}/${page.questions.length}` : ''}`,
        lines: page.text ?? [],
        showQuestion: true,
      },
      buildHeader: ({ restoreEl }) => this.buildHeader({ restoreEl }),
      instruction: () => this.practiceInstruction(page),
      afterRender: (play) => {
        play.playEl.classList.toggle('is-page-done', Boolean(run.isComplete));
        clearGuide(play.playEl);
        if (run.isComplete) applyGuide(play.playEl, [{ kind: 'action', action: 'lesson-next' }]);
      },
      primaryAction: () => {
        if (!run.isComplete) return null;
        if (index < page.questions.length - 1) {
          return {
            label: '次の問題へ', action: 'lesson-next-practice', onClick: () => { state.index += 1; sfx('page'); this.render(); },
          };
        }
        return { label: '次へ', action: 'lesson-next', onClick: () => this.next() };
      },
      leadingActions: (play, btn) => {
        const list = [btn('前へ', '◀', {
          class: 'btn btn--tool lesson-prev', dataset: { action: 'lesson-prev' },
          onClick: () => {
            if (state.index > 0) {
              state.index -= 1;
              sfx('page');
              this.render();
            } else this.prev();
          },
        })];
        if (isPageComplete(this.session, page.id)) {
          list.push(btn('もう一度やってみる', '↺', {
            class: 'btn btn--tool lesson-redo', dataset: { action: 'lesson-redo' }, onClick: () => this.redo(),
          }));
        }
        return list;
      },
    };
    this.play = new PlayScreen(this.root, {
      run,
      session: null,
      screens: this.o.screens,
      lesson: hooks,
      isLastQuestion: index === page.questions.length - 1,
      onQuit: () => this.confirmQuit(),
      onQuestionComplete: (result) => {
        recordPracticeResult(this.session, page.id, index, result);
        if (state.runs.length === page.questions.length && state.runs.every((r) => r?.isComplete)) markPageComplete(this.session, page.id);
      },
      onNext: () => this.next(),
    });
  }

  practiceInstruction(page) {
    const state = this.pageState(page);
    const run = state.runs[state.index];
    if (!run?.isComplete) return null;
    const result = this.session.practiceResults.find((r) => r.pageId === page.id && r.index === state.index);
    const more = state.index < page.questions.length - 1;
    const actions = [{ label: '📖 解説を見る', action: 'explain', onClick: () => openExplanation(this.o.screens, run.question) }];
    if (result?.usedSolution) {
      return {
        main: '正解を確認できたね。解説も見て、考え方を確かめよう。',
        sub: `「もう一度やってみる」で自力で正解すると「クリア」になるよ。${more ? '「次の問題へ」で次の問題に進もう。' : ''}`,
        tone: 'done',
        actions,
      };
    }
    return {
      main: more ? '正解！ 次の問題にも挑戦しよう。' : '確認問題に正解したね！',
      sub: more ? '「次の問題へ」で進もう。' : '「次へ」でまとめに進もう。',
      tone: 'done',
      actions,
    };
  }
}
