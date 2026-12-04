/**
 * パターン・クエストのジャッジミッション・ジャッジ＆アンサーミッションの画面。
 * 段位認定の3択（rank-figure.js の図・テンキー・分数パッド）を使うが、時間・得点・パスはない。
 * 判定は quest-missions.js の JudgeRun（段位認定と同じ判定）。ハート・敵のHPは app 側の hooks が扱う。
 *
 * hooks: beforeHint() → Promise<boolean>（新しいヒントを表示してよいか）、onWrong(info)、onSoft()、
 *        onComplete(result)（1問クリア）、isEnded()（ハートが0）、onEnd()（結果へ）、onNext()（次の問題へ）
 * practice: true のときは「もう一度解く」（記録なし・ハートなし）。hooks は使わない。
 */
import { h, clearElement, prefersReducedMotion } from '../utils/helpers.js';
import { renderQuestionText } from '../utils/question-text.js';
import { sfx } from '../audio/sound-manager.js';
import { emptyProbabilityInput } from '../utils/probability.js';
import { applyNumberKey, keyFromKeyboard, renderNumberPad } from './number-pad.js';
import {
  applyFractionKey, reduceInput, renderFractionPad, switchFractionMode,
} from './fraction-pad.js';
import { renderZoomControl } from './zoom-control.js';
import { renderExperiment } from './experiment-view.js';
import {
  createOptionFigure, figureZoomButtons, observeFigure, renderUniform,
} from './rank-figure.js';
import { rankAskText } from '../rank/rank-question-generator.js';
import { JUDGE_STEPS, missionQuestionText } from '../quest/quest-missions.js';

const WRONG_LOCK_MS = 300;

export class QuestJudgeScreen {
  /**
   * @param {HTMLElement} container
   * @param {object} o { screens, run（JudgeRun）, header（見出しの要素）, hooks, isLast, practice, onBack（practice のとき） }
   */
  constructor(container, o) {
    this.container = container;
    this.o = o;
    this.run = o.run;
    this.hooks = o.hooks ?? {};
    this.screens = o.screens;
    this.timers = new Set();
    this.disposers = [];
    this.figures = [];
    this.busy = false;
    this.hintOpen = false;
    this.input = this.freshInput();
    this.fractionField = 'numerator';
    this.onKeyDown = (e) => this.handleKey(e);
    document.addEventListener('keydown', this.onKeyDown);
    this.build();
    this.render();
  }

  freshInput() {
    return this.run.question.answer.type === 'fraction' ? emptyProbabilityInput() : '';
  }

  later(fn, ms) {
    const id = setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
  }

  build() {
    this.stage = h('main', { class: 'rank-stage quest-judge__stage', dataset: { questJudgeStage: '' } });
    this.footer = h('div', { class: 'quest-judge__footer' });
    this.root = h('div', {
      class: `rank-play quest-judge${this.o.practice ? ' is-practice' : ''}`,
      dataset: { questJudge: this.run.withAnswer ? 'judge-answer' : 'judge' },
    }, this.o.header ?? null, this.stage, this.footer);
    this.container.append(this.root);
  }

  get ended() {
    return Boolean(this.hooks.isEnded?.());
  }

  get editable() {
    return this.run.isEditable && !this.ended;
  }

  disposeFigures() {
    for (const d of this.disposers) d();
    this.disposers = [];
    this.figures = [];
  }

  render() {
    this.disposeFigures();
    clearElement(this.stage);
    this.root.dataset.questStep = this.run.step;
    if (this.run.step === JUDGE_STEPS.CHOOSE && !this.run.isComplete) this.renderChoose();
    else this.renderSolve();
    this.renderFooter();
  }

  /** 問題カード（STEP・問題文・ヒント） */
  questionCard() {
    const q = this.run.question;
    const isChoose = this.run.step === JUDGE_STEPS.CHOOSE;
    // ジャッジミッション（選ぶだけ）では、問いの文を「正しい図を選ぼう」に直す
    const text = this.run.withAnswer ? q.question : missionQuestionText({ question: q.question, type: q.base.type }, 'judge');
    const hints = this.run.getVisibleHints();
    return h('section', { class: 'rank-q quest-judge__q', 'aria-labelledby': 'quest-judge-step' },
      h('div', { class: 'rank-q__head' },
        h('h1', { class: 'rank-q__step', id: 'quest-judge-step', 'data-autofocus': '', tabindex: '-1' },
          this.run.withAnswer ? h('span', { class: 'rank-q__step-no' }, isChoose ? 'STEP 1' : 'STEP 2') : null,
          h('span', { class: 'rank-q__step-name' }, isChoose ? 'みきわめる！' : 'もとめる！'))),
      h('p', { class: 'rank-q__lead' }, isChoose ? '問題に合う正しい図を、A・B・Cの中から選ぼう！' : (q.answer.type === 'fraction' ? '確率を求めよう！' : '場合の数を求めよう！')),
      h('p', { class: 'rank-q__text is-expanded', dataset: { questQuestionText: '' } }, renderQuestionText(text)),
      q.instruction ? h('p', { class: 'rank-q__instruction' }, q.instruction) : null,
      q.base.experimentConfig ? h('div', { class: 'rank-q__experiment' }, renderExperiment(q.base, { size: 'sm' })) : null,
      this.hintOpen && hints.length ? h('div', { class: 'hint-card quest-judge__hints', role: 'note', dataset: { questHints: String(hints.length) } },
        h('p', { class: 'hint-card__title' }, `💡 ヒント（${hints.length} / ${this.run.current.hints.length}）`),
        h('ul', {}, hints.map((x) => h('li', {}, x.text)))) : null,
      this.notice ? h('p', { class: 'quest-judge__notice', role: 'status' }, this.notice) : null);
  }

  renderChoose() {
    const q = this.run.question;
    const cards = q.options.map((opt) => {
      const viewport = h('div', { class: 'rank-option__viewport', 'aria-hidden': 'true' });
      // 図は先に作る（「＋」「－」でその図だけ拡大・縮小する。3つの倍率は描くときにそろえる）
      const fig = createOptionFigure(viewport, q.base, opt, { ariaLabel: `選択肢 ${opt.id} の図` });
      this.figures.push(fig);
      const wrongBefore = this.run.wrongOptionIds.includes(opt.id);
      const card = h('article', {
        class: ['rank-option', wrongBefore ? 'was-wrong' : ''].join(' '),
        dataset: { rankOption: opt.id },
        'aria-label': `選択肢 ${opt.id}`,
      },
      h('div', { class: 'rank-option__head' },
        h('span', { class: 'rank-option__id' }, opt.id),
        wrongBefore ? h('span', { class: 'rank-option__mark' }, '✕ ちがった') : null,
        h('div', { class: 'rank-option__tools' },
          ...figureZoomButtons(fig, opt.id),
          h('button', {
            type: 'button',
            class: 'btn btn--ghost btn--small rank-option__zoom',
            'aria-label': `${opt.id} の図を拡大して見る`,
            dataset: { action: 'rank-enlarge', option: opt.id, sfx: 'tap' },
            onClick: () => this.openEnlarge(opt),
          }, '🔍 拡大'))),
      viewport,
      h('button', {
        type: 'button',
        class: 'btn btn--primary btn--check rank-option__select',
        disabled: !this.editable || this.busy,
        dataset: { action: 'rank-choose', option: opt.id, sfx: 'none' },
        onClick: () => this.onChoose(opt.id),
      }, `${opt.id} を選ぶ`));
      return card;
    });
    this.optionsEl = h('div', { class: 'rank-options quest-judge__options', dataset: { count: String(cards.length) } }, ...cards);
    this.stage.append(h('div', { class: 'rank-choose' }, this.questionCard(), this.optionsEl));
    this.disposers.push(renderUniform(this.figures, this.optionsEl));
  }

  renderSolve() {
    const q = this.run.question;
    const opt = q.options.find((x) => x.isCorrect);
    const viewport = h('div', { class: 'rank-solve__viewport' });
    const zoomSlot = h('div', { class: 'rank-solve__zoom' });
    const figureBox = h('section', { class: 'rank-solve__figure', 'aria-label': '選んだ図（数えるときのメモに使えます）' },
      h('div', { class: 'rank-solve__tools' },
        h('span', { class: 'rank-solve__memo-note' }, 'タップでメモ（青）できるよ。答え合わせには使わないよ。'),
        h('button', {
          type: 'button',
          class: 'btn btn--ghost btn--small rank-solve__clear',
          dataset: { action: 'rank-clear-memo', sfx: 'none' },
          onClick: () => {
            if (this.solveFig.memoCount() === 0) return;
            sfx('erase');
            this.solveFig.clearMemo();
          },
        }, 'メモを消す'),
        zoomSlot),
      viewport);
    this.inputBox = h('section', { class: 'rank-solve__input', 'aria-label': '答えの入力' });
    this.stage.append(h('div', { class: 'rank-solve' }, this.questionCard(), h('div', { class: 'rank-solve__body' }, figureBox, this.run.withAnswer ? this.inputBox : null)));
    const fig = createOptionFigure(viewport, q.base, opt, { memo: true, ariaLabel: '選んだ図' });
    this.solveFig = fig;
    this.figures.push(fig);
    const renderFig = (zoom) => {
      fig.render(zoom);
      clearElement(zoomSlot);
      zoomSlot.append(renderZoomControl({ zoom: fig.zoom, scale: fig.scale, onChange: (z) => renderFig(z) }));
    };
    renderFig({ level: 1, fit: true });
    this.disposers.push(observeFigure(fig));
    if (this.run.withAnswer) this.renderInput();
  }

  renderInput() {
    if (!this.inputBox || this.run.step !== JUDGE_STEPS.SOLVE) return;
    const q = this.run.question;
    clearElement(this.inputBox);
    if (this.run.isComplete) {
      this.inputBox.append(h('p', { class: 'quest-judge__done' }, '正解！'));
      return;
    }
    const ok = this.editable && this.run.canSubmit(this.input);
    if (q.answer.type === 'integer') {
      this.inputBox.append(
        h('p', { class: 'rank-solve__ask', dataset: { rankAsk: '' } }, rankAskText(q)),
        renderNumberPad({
          value: this.input,
          unit: q.countUnit,
          label: '場合の数の入力',
          compact: true,
          onKey: (k) => this.onNumberKey(k),
          confirm: {
            label: '答え合わせ', className: 'btn--check', onClick: () => this.onSubmit(), disabled: !ok,
          },
        }),
      );
    } else {
      this.inputBox.append(
        h('div', { class: 'rank-solve__askrow' },
          h('p', { class: 'rank-solve__ask', dataset: { rankAsk: '' } }, rankAskText(q)),
          h('button', {
            type: 'button', class: 'btn btn--primary btn--check rank-solve__check', disabled: !ok, dataset: { action: 'rank-check', sfx: 'none' }, onClick: () => this.onSubmit(),
          }, '答え合わせ')),
        renderFractionPad({
          input: this.input,
          field: this.fractionField,
          onKey: (k) => this.onFractionKey(k),
          onField: (f) => this.setFractionField(f),
          onMode: (m) => {
            const before = this.input;
            this.input = switchFractionMode(before, m);
            if (before.mode !== m) sfx('select');
            this.renderInput();
          },
          onReduce: () => {
            const before = this.input;
            this.input = reduceInput(before);
            if (JSON.stringify(before) !== JSON.stringify(this.input)) sfx('reduce');
            this.renderInput();
          },
        }),
      );
    }
    const btn = this.inputBox.querySelector('.numpad__confirm');
    if (btn) {
      btn.dataset.action = 'rank-check';
      btn.dataset.sfx = 'none';
    }
  }

  renderFooter() {
    clearElement(this.footer);
    const button = (label, action, onClick, cls = 'btn--primary', disabled = false) => h('button', {
      type: 'button', class: `btn ${cls}`, dataset: { action }, onClick, disabled,
    }, label);
    if (this.ended) {
      this.footer.append(button('結果を見る ▶', 'challenge-end', () => this.hooks.onEnd?.()));
      return;
    }
    if (this.run.isComplete) {
      if (this.o.practice) this.footer.append(button('もどる', 'quest-practice-back', () => this.o.onBack?.()));
      else this.footer.append(button(this.o.isLast() ? '結果を見る ▶' : '次の問題へ ▶', 'next-question', () => this.hooks.onNext?.(), 'btn--primary action--next', this.busy));
      return;
    }
    this.footer.append(h('button', {
      type: 'button',
      class: `btn btn--tool btn--tool-hint ${this.hintOpen ? 'is-on' : ''}`,
      'aria-expanded': String(this.hintOpen),
      dataset: { action: 'hint' },
      disabled: !this.editable,
      onClick: () => this.onHint(),
    }, h('span', { class: 'btn__icon', 'aria-hidden': 'true' }, '💡'), h('span', { class: 'btn__text' }, 'ヒント')));
  }

  focusStage() {
    this.stage.querySelector('[data-autofocus]')?.focus({ preventScroll: true });
  }

  openEnlarge(opt) {
    const q = this.run.question;
    const viewport = h('div', { class: 'rank-enlarge__viewport' });
    const zoomSlot = h('div', { class: 'rank-enlarge__zoom' });
    const modal = this.screens.openModal({
      title: `${opt.id} の図`,
      className: 'modal--rank-enlarge',
      body: viewport,
      headerContent: zoomSlot,
      actionsInHeader: true,
      actions: [{ label: 'とじる', variant: 'secondary', id: 'close', sfx: 'cancel', onClick: (close) => close('button') }],
    });
    const fig = createOptionFigure(viewport, q.base, opt, { ariaLabel: `選択肢 ${opt.id} の図（拡大）` });
    const renderFig = (zoom) => {
      fig.render(zoom);
      clearElement(zoomSlot);
      zoomSlot.append(renderZoomControl({ zoom: fig.zoom, scale: fig.scale, onChange: (z) => renderFig(z) }));
    };
    renderFig({ level: 1, fit: true });
    const stop = observeFigure(fig);
    this.disposers.push(() => { stop(); modal.close('replace'); });
  }

  // ------------------------------------------------------------------ 操作
  async onHint() {
    if (!this.editable) return;
    const s = this.run.current;
    const willReveal = (!this.hintOpen && s.hintLevel === 0) || (this.hintOpen && s.hintLevel < s.hints.length);
    if (willReveal && this.hooks.beforeHint && !(await this.hooks.beforeHint())) return;
    if (!this.hintOpen) {
      const before = s.hintLevel;
      if (s.hintLevel === 0) this.run.revealNextHint();
      this.hintOpen = true;
      sfx(s.hintLevel > before ? 'hint' : 'tap');
    } else if (!this.run.revealNextHint()) {
      this.hintOpen = false;
      sfx('cancel');
    } else {
      sfx('hint');
    }
    this.render();
    this.stage.querySelector('.quest-judge__hints')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }

  onChoose(optionId) {
    if (!this.editable || this.busy) return;
    const res = this.run.choose(optionId);
    if (!res) return;
    if (res.isCorrect) {
      this.busy = true;
      this.hintOpen = false;
      this.notice = null;
      const card = this.optionsEl?.querySelector(`[data-rank-option="${optionId}"]`);
      card?.classList.add('is-correct');
      if (res.complete) this.complete();
      else sfx('stepCorrect');
      this.later(() => {
        this.busy = false;
        this.input = this.freshInput();
        this.render();
        this.focusStage();
      }, prefersReducedMotion() ? 200 : 650);
      return;
    }
    this.hooks.onWrong?.({ key: `choose:${this.run.steps.choose.incorrectCount}`, practice: this.o.practice });
    if (this.o.practice || !this.hooks.onWrong) sfx('incorrect');
    const card = this.optionsEl?.querySelector(`[data-rank-option="${optionId}"]`);
    card?.classList.remove('is-wrong');
    void card?.offsetWidth;
    card?.classList.add('is-wrong');
    if (this.ended) {
      this.notice = 'ハートがなくなった…。「結果を見る」で確かめよう。';
      this.render();
      return;
    }
    this.busy = true;
    for (const b of this.optionsEl?.querySelectorAll('.rank-option__select') ?? []) b.disabled = true;
    this.later(() => {
      this.busy = false;
      this.render();
    }, WRONG_LOCK_MS);
  }

  onSubmit() {
    if (!this.editable || this.busy || this.run.step !== JUDGE_STEPS.SOLVE) return;
    if (!this.run.canSubmit(this.input)) return;
    const res = this.run.submit(this.input);
    if (!res) return;
    if (res.isSoft) {
      sfx('softError');
      this.hooks.onSoft?.();
      this.notice = '確率の値は合っているよ！ これ以上約分できない分数にしよう（「約分する」で直せるよ）。';
      this.render();
      return;
    }
    if (res.isCorrect) {
      this.notice = null;
      this.hintOpen = false;
      this.complete();
      this.render();
      return;
    }
    this.hooks.onWrong?.({ key: `solve:${this.run.steps.solve.incorrectCount}`, practice: this.o.practice });
    if (this.o.practice || !this.hooks.onWrong) sfx('incorrect');
    const prevMode = this.input?.mode;
    this.input = this.freshInput();
    if (prevMode && this.input.mode !== prevMode) this.input = switchFractionMode(this.input, prevMode);
    this.fractionField = 'numerator';
    this.notice = this.ended ? 'ハートがなくなった…。「結果を見る」で確かめよう。' : 'ちがうみたい。図をよく見て、もう一度数えてみよう。';
    this.render();
    this.inputBox?.classList.add('is-shake');
  }

  /** 1問クリア（音は hooks 側で鳴らす。練習のときは正解の音） */
  complete() {
    const result = this.run.buildResult();
    if (this.o.practice || !this.hooks.onComplete) sfx('questionCorrect');
    this.hooks.onComplete?.(result);
  }

  onNumberKey(key) {
    if (!this.editable) return;
    const before = this.input;
    this.input = applyNumberKey(before, key);
    if (before !== this.input) sfx(key === 'C' || key === 'BS' ? 'erase' : 'input');
    this.renderInput();
  }

  onFractionKey(key) {
    if (!this.editable) return;
    const before = this.input;
    this.input = applyFractionKey(before, this.fractionField, key);
    if (JSON.stringify(before) !== JSON.stringify(this.input)) sfx(key === 'C' || key === 'BS' ? 'erase' : 'input');
    this.renderInput();
  }

  setFractionField(field) {
    if (this.fractionField !== field) sfx('tap');
    this.fractionField = field;
    this.renderInput();
  }

  handleKey(e) {
    if (!this.editable || this.screens.modals.length > 0) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (this.run.step === JUDGE_STEPS.CHOOSE) {
      const id = { a: 'A', b: 'B', c: 'C' }[e.key?.toLowerCase?.()];
      if (id) {
        e.preventDefault();
        this.onChoose(id);
      }
      return;
    }
    if (e.key === 'Enter') {
      if (e.target.closest?.('button') && !e.target.closest('.numpad, .fpad')) return;
      e.preventDefault();
      this.onSubmit();
      return;
    }
    if (this.run.question.answer.type === 'fraction') {
      if ((e.key === 'Tab' || e.key === '/') && this.input.mode === 'fraction') {
        e.preventDefault();
        this.setFractionField(this.fractionField === 'numerator' ? 'denominator' : 'numerator');
        return;
      }
      const key = keyFromKeyboard(e);
      if (key) {
        e.preventDefault();
        this.onFractionKey(key);
      }
      return;
    }
    const key = keyFromKeyboard(e);
    if (key) {
      e.preventDefault();
      this.onNumberKey(key);
    }
  }

  destroy() {
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    this.disposeFigures();
    document.removeEventListener('keydown', this.onKeyDown);
  }
}
