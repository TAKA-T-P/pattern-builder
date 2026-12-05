/**
 * 段位認定のプレイ画面（2分間のタイムアタック）。
 *   STEP 1「みきわめる！」：3つの樹形図・表から、問題に合う正しいものを選ぶ（選んだ時点で判定）
 *   STEP 2「もとめる！」 ：場合の数・確率を入力して「答え合わせ」
 * 進行・時間の判定は rank-session.js（DOM に依存しない）で行い、この画面は表示と操作の受け付けだけを行う。
 * 時刻は performance.now()。表示の更新（約100msごと）と時間の判定（操作を受け付けた時刻）は分けている。
 *
 * untimed：時間制限なしの確認（結果画面の「もう一度解く」、開発者確認画面の1問確認）。記録しない。
 */
import { h, clearElement, prefersReducedMotion } from '../utils/helpers.js';
import { renderQuestionText } from '../utils/question-text.js';
import { sfx, soundManager } from '../audio/sound-manager.js';
import {
  RANK_STATUS, RANK_STEPS, canSubmit, chooseOption, passQuestion, prefetchNext,
  remainingTime, startRankTimer, submitAnswer, updateClock, pauseForPreparation, resumeAfterPreparation,
} from '../rank/rank-session.js';
import { RANK_TIMING, levelInfo, rankForScore } from '../rank/rank-config.js';
import { formatClock } from '../rank/rank-timer.js';
import { emptyProbabilityInput } from '../utils/probability.js';
import { applyNumberKey, keyFromKeyboard, renderNumberPad } from './number-pad.js';
import {
  applyFractionKey, reduceInput, renderFractionPad, switchFractionMode,
} from './fraction-pad.js';
import { renderZoomControl } from './zoom-control.js';
import { renderExperiment } from './experiment-view.js';
import { renderSoundToggle } from './sound-toggle.js';
import { renderRankBadge } from './rank-badge.js';
import {
  createOptionFigure, figureZoomButtons, observeFigure, renderUniform,
} from './rank-figure.js';
import { rankAskText } from '../rank/rank-question-generator.js';

/** 問題文と3つの図を横に並べてスクロールする画面（css/rank.css のスマホ縦と同じ条件） */
const PORTRAIT_SLIDES_QUERY = '(orientation: portrait) and (max-width: 759px)';

/** 時間制限なしの確認で使う時間の設定（ペナルティなし） */
export const UNTIMED_TIMING = Object.freeze({
  ...RANK_TIMING,
  normalMs: 24 * 60 * 60 * 1000,
  overtimeMs: 0,
  wrongPenaltyMs: 0,
  passPenaltyMs: 0,
  noMissBonusMs: Object.freeze({ counting: 0, probability: 0 }),
  wrongLockMs: 300,
});

const TICK_MS = 100;

export class RankPlayScreen {
  /**
   * @param {HTMLElement} container
   * @param {object} o
   *   screens（ScreenManager）, session（rank-session）, untimed, title（見出しの補足）
   *   now() … 時刻（省略時 performance.now）
   *   onBack() … 戻るボタン（タイムアタック中は app.js が確認してから abandon() を呼ぶ）
   *   onFinish(session) … 終了（FINISH! の演出のあと1回だけ）
   *   onStarted(session) … タイマーが動き始めたとき（記録の開始）
   */
  constructor(container, o) {
    this.container = container;
    this.o = o;
    this.screens = o.screens;
    this.session = o.session;
    this.untimed = Boolean(o.untimed);
    this.now = o.now ?? (() => performance.now());
    this.timers = new Set();
    this.disposers = [];
    this.figures = [];
    this.ended = false;
    this.busy = false;
    this.lastTickSecond = null;
    this.flash = null; // { optionId, kind: 'correct' | 'wrong' }
    this.input = this.freshInput();
    this.fractionField = 'numerator';
    this.renderedQuestionId = null;

    this.onKeyDown = (e) => this.handleKey(e);
    this.onVisibility = () => { if (document.visibilityState === 'visible') this.tick(); };
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('visibilitychange', this.onVisibility);

    this.build();
    if (this.untimed) this.startUntimed();
    else this.runCountdown();
  }

  /* ---------- 骨組み ---------- */

  build() {
    this.backBtn = h('button', {
      type: 'button',
      class: 'btn btn--ghost btn--icon topbar__back rank-hud__back',
      'aria-label': this.untimed ? 'もどる' : '段位認定を途中で終了する',
      dataset: { action: 'rank-back', sfx: 'cancel' },
      onClick: () => this.o.onBack?.(),
    }, '‹ もどる');
    this.timerLabelEl = h('span', { class: 'rank-timer__label' }, '残り時間');
    this.timerValueEl = h('span', { class: 'rank-timer__value', dataset: { rankTimer: '' } }, formatClock(this.session.clock.normalMs));
    this.timerStateEl = h('span', { class: 'rank-timer__state' });
    // ノーミスの時間ボーナスは、残り時間の右に表示する（Ver. 0.7.5）
    this.timerBonusEl = h('span', { class: 'rank-timer__bonus', 'aria-live': 'polite' });
    this.gaugeFillEl = h('span', { class: 'rank-gauge__fill' });
    this.timerEl = h('div', {
      class: 'rank-timer', role: 'timer', 'aria-label': '残り時間', dataset: { phase: 'normal' },
    },
    h('div', { class: 'rank-timer__row' }, this.timerLabelEl, this.timerValueEl, this.timerBonusEl, this.timerStateEl),
    h('div', { class: 'rank-gauge', 'aria-hidden': 'true' }, this.gaugeFillEl));
    if (this.untimed) {
      this.timerEl = h('div', { class: 'rank-timer rank-timer--untimed', dataset: { phase: 'untimed' } },
        h('span', { class: 'rank-timer__label' }, this.o.title ?? '時間制限なしで確認'),
        h('span', { class: 'rank-timer__state' }, '記録には反映されません'));
    }
    this.scoreEl = h('span', { class: 'rank-hud__score-value', dataset: { rankScore: '' } }, '0');
    this.rankEl = h('span', { class: 'rank-hud__rank' });
    this.levelEl = h('span', { class: 'rank-hud__level', dataset: { rankLevel: '' } });
    this.hud = h('header', { class: 'rank-hud' },
      this.backBtn,
      this.timerEl,
      h('div', { class: 'rank-hud__stats' },
        h('span', { class: 'rank-hud__score' }, h('span', { class: 'rank-hud__score-label' }, '得点'), this.scoreEl, h('span', { class: 'rank-hud__score-unit' }, '点')),
        this.rankEl,
        this.levelEl),
      renderSoundToggle('rank-hud__sound'));
    this.banner = h('div', { class: 'rank-banner', 'aria-live': 'assertive', hidden: true });
    this.stage = h('main', { class: 'rank-stage', dataset: { rankStage: '' } });
    this.toasts = h('div', { class: 'rank-toasts', 'aria-live': 'polite' });
    this.overlay = h('div', { class: 'rank-overlay', hidden: true });
    this.root = h('div', {
      class: ['rank-play', this.untimed ? 'rank-play--untimed' : ''].join(' '),
      dataset: { rankStatus: this.session.status, rankCourse: this.session.course },
    }, this.hud, this.banner, this.stage, this.toasts, this.overlay);
    this.container.append(this.root);
    this.updateHud();
  }

  freshInput() {
    return this.session.current?.question.answer.type === 'fraction' ? emptyProbabilityInput() : '';
  }

  later(fn, ms) {
    const id = setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
    return id;
  }

  /* ---------- 開始 ---------- */

  runCountdown() {
    const steps = RANK_TIMING.countdownSteps;
    const stepMs = prefersReducedMotion() ? Math.min(450, RANK_TIMING.countdownStepMs) : RANK_TIMING.countdownStepMs;
    // 第1問はカウントダウンの間に裏で描いておく（見えない・操作できない）。時間はまだ進まない
    this.renderQuestion();
    this.stage.inert = true;
    this.stage.classList.add('is-hidden');
    this.overlay.hidden = false;
    this.overlay.className = 'rank-overlay rank-overlay--countdown';
    let i = 0;
    const show = () => {
      if (this.ended) return;
      const label = steps[i];
      const isLast = i === steps.length - 1;
      clearElement(this.overlay);
      this.overlay.append(h('div', { class: ['rank-countdown', isLast ? 'is-start' : ''].join(' '), dataset: { countdown: label } }, label));
      sfx(isLast ? 'start' : 'countdown');
      if (isLast) {
        this.later(() => this.beginPlay(), Math.round(stepMs * 0.7));
      } else {
        i += 1;
        this.later(show, stepMs);
      }
    };
    show();
  }

  beginPlay() {
    if (this.ended) return;
    this.overlay.hidden = true;
    clearElement(this.overlay);
    this.stage.inert = false;
    this.stage.classList.remove('is-hidden');
    // 第1問が操作できるようになった時点からタイマーを始める
    startRankTimer(this.session, this.now());
    this.o.onStarted?.(this.session);
    this.root.dataset.rankStatus = this.session.status;
    this.interval = setInterval(() => this.tick(), TICK_MS);
    this.focusStage();
    this.prefetch();
    this.updateHud();
  }

  startUntimed() {
    this.renderQuestion();
    startRankTimer(this.session, this.now());
    this.root.dataset.rankStatus = this.session.status;
    this.focusStage();
  }

  prefetch() {
    if (this.untimed) return;
    // 描画が終わってから、次の問題を先に作っておく（生成の間は技術的な待ち時間として時計を止める）
    this.later(() => {
      if (this.ended) return;
      const t0 = this.now();
      pauseForPreparation(this.session, t0);
      try {
        prefetchNext(this.session);
      } finally {
        resumeAfterPreparation(this.session, this.now());
      }
    }, 30);
  }

  /* ---------- 時間 ---------- */

  tick() {
    if (this.ended || this.untimed) return;
    const s = this.session;
    if (s.status !== RANK_STATUS.PLAYING && s.status !== RANK_STATUS.OVERTIME) return;
    const events = updateClock(s, this.now());
    this.handleEvents(events);
    this.updateHud();
  }

  updateHud() {
    const s = this.session;
    this.scoreEl.textContent = String(s.score);
    const rank = rankForScore(s.score, s.course);
    clearElement(this.rankEl);
    this.rankEl.append(renderRankBadge(rank, { size: 'sm' }), h('span', { class: 'rank-hud__rank-label', dataset: { rankCurrent: rank.id } }, rank.label));
    this.levelEl.textContent = levelInfo(s.level).label;
    this.levelEl.dataset.rankLevel = String(s.level);
    this.root.dataset.rankStatus = s.status;
    if (this.untimed) return;
    const now = this.now();
    const started = s.clock.started;
    const { phase, ms } = started ? remainingTime(s, now) : { phase: 'normal', ms: s.clock.normalMs };
    const overtime = phase === 'overtime';
    const sec = Math.max(0, Math.ceil(ms / 1000));
    let state = '';
    let stateClass = '';
    if (overtime) {
      state = 'ロスタイム';
      stateClass = 'is-overtime';
    } else if (sec <= RANK_TIMING.dangerSec) {
      state = '残りわずか！';
      stateClass = 'is-danger';
    } else if (sec <= RANK_TIMING.warnSec) {
      state = '残り30秒';
      stateClass = 'is-warn';
    }
    this.timerEl.dataset.phase = overtime ? 'overtime' : 'normal';
    this.timerEl.className = ['rank-timer', stateClass].join(' ').trim();
    this.timerLabelEl.textContent = overtime ? 'LOST TIME' : '残り時間';
    this.timerValueEl.textContent = formatClock(ms);
    this.timerStateEl.textContent = state;
    this.timerEl.setAttribute('aria-label', `${overtime ? 'ロスタイム' : '残り時間'} ${sec}秒`);
    const total = overtime ? s.clock.overtimeMs : s.clock.normalMs;
    this.gaugeFillEl.style.width = `${Math.max(0, Math.min(100, (ms / total) * 100))}%`;
    // 残り5秒からの秒読み（同じ秒で二重に鳴らさない）
    const active = s.status === RANK_STATUS.PLAYING || s.status === RANK_STATUS.OVERTIME;
    if (active && started && sec > 0 && sec <= RANK_TIMING.finalCountdownSec) {
      const key = `${phase}:${sec}`;
      if (this.lastTickSecond !== key) {
        this.lastTickSecond = key;
        sfx('timeTick');
      }
    }
  }

  /* ---------- 出来事 ---------- */

  handleEvents(events) {
    if (events.includes('overtime')) this.enterOvertime();
    if (events.includes('finished')) this.end();
  }

  enterOvertime() {
    this.banner.hidden = false;
    clearElement(this.banner);
    this.banner.append(h('strong', { class: 'rank-banner__title' }, 'LAST CHANCE!'), h('span', { class: 'rank-banner__text' }, '最後の1問にチャレンジ！'));
    this.root.classList.add('is-overtime');
    this.lastTickSecond = null;
    sfx('lastChance');
    this.toast('LAST CHANCE!', 'chance');
  }

  /** 終了（1回だけ） */
  end() {
    if (this.ended) return;
    this.ended = true;
    clearInterval(this.interval);
    this.interval = null;
    this.updateHud();
    this.stage.inert = true;
    this.root.dataset.rankStatus = this.session.status;
    if (this.untimed) {
      this.o.onFinish?.(this.session);
      return;
    }
    this.overlay.hidden = false;
    this.overlay.className = 'rank-overlay rank-overlay--finish';
    clearElement(this.overlay);
    this.overlay.append(h('div', { class: 'rank-finish', dataset: { finish: '' } }, 'FINISH!'));
    sfx('finish');
    this.later(() => this.o.onFinish?.(this.session), prefersReducedMotion() ? 500 : 1300);
  }

  /** 途中終了（app.js が確認したあとに呼ぶ） */
  stopForAbandon() {
    this.ended = true;
    clearInterval(this.interval);
    this.interval = null;
  }

  /** ノーミスの時間ボーナス：残り時間の右に少しの間だけ表示する */
  showTimeBonus(text, ms = 1400) {
    const el = h('span', { class: 'rank-timer__bonus-badge', dataset: { toast: 'bonus' } }, text);
    this.timerBonusEl.replaceChildren(el);
    this.later(() => el.remove(), ms);
    return el;
  }

  toast(text, kind = 'info', ms = 900) {
    const el = h('div', { class: `rank-toast rank-toast--${kind}`, dataset: { toast: kind } }, text);
    this.toasts.append(el);
    this.later(() => el.remove(), ms);
    return el;
  }

  /* ---------- 問題の描画 ---------- */

  disposeFigures() {
    for (const d of this.disposers) d();
    this.disposers = [];
    this.figures = [];
  }

  /** 問題の表示（STEP 1 / STEP 2）。新しい問題のときは入力を空にする */
  renderQuestion() {
    const c = this.session.current;
    this.disposeFigures();
    clearElement(this.stage);
    if (!c) return;
    if (this.renderedQuestionId !== c.question.id) {
      this.renderedQuestionId = c.question.id;
      this.input = this.freshInput();
      this.fractionField = 'numerator';
      this.flash = null;
    }
    this.stage.dataset.rankStep = c.step;
    this.root.dataset.rankStep = c.step;
    this.stage.dataset.rankFormat = c.question.format;
    if (c.step === RANK_STEPS.CHOOSE) this.renderChoose(c);
    else this.renderSolve(c);
  }

  /**
   * 問題カード。headOnly のときは見出しの行（STEP・第○問・パス）だけを描く
   * （スマホ縦の STEP 1 では、問題文を図と同じ横スクロールの1枚目に置くため）
   */
  questionCard(q, step, { headOnly = false } = {}) {
    const isChoose = step === RANK_STEPS.CHOOSE;
    return h('section', { class: ['rank-q', headOnly ? 'rank-q--head-only' : ''].join(' '), 'aria-labelledby': 'rank-q-step' },
      h('div', { class: 'rank-q__head' },
        h('h1', { class: 'rank-q__step', id: 'rank-q-step', 'data-autofocus': '' },
          h('span', { class: 'rank-q__step-no' }, isChoose ? 'STEP 1' : 'STEP 2'),
          h('span', { class: 'rank-q__step-name' }, isChoose ? 'みきわめる！' : 'もとめる！')),
        h('span', { class: 'rank-q__no' }, `第${this.session.current.index + 1}問`),
        // 高さの低い横向きの画面では、問題文を2行に省略する（タップで全文）
        h('button', {
          type: 'button',
          class: 'btn btn--ghost btn--small rank-q__more',
          'aria-expanded': String(Boolean(this.questionExpanded)),
          dataset: { action: 'rank-question-more', sfx: 'tap' },
          onClick: (e) => {
            this.questionExpanded = !this.questionExpanded;
            const card = e.currentTarget.closest('.rank-q');
            card.querySelector('.rank-q__text').classList.toggle('is-expanded', this.questionExpanded);
            e.currentTarget.setAttribute('aria-expanded', String(this.questionExpanded));
            e.currentTarget.textContent = this.questionExpanded ? 'たたむ' : '全文';
          },
        }, this.questionExpanded ? 'たたむ' : '全文'),
        this.passButton()),
      ...(headOnly ? [] : this.questionBody(q, step)));
  }

  /** 問題カードの本文（リード・問題文・指示・題材の図） */
  questionBody(q, step) {
    const isChoose = step === RANK_STEPS.CHOOSE;
    return [
      h('p', { class: 'rank-q__lead' }, isChoose ? '問題に合う正しい図を、3つの中から選ぼう！' : (q.answer.type === 'fraction' ? '確率を求めよう！' : '場合の数を求めよう！')),
      h('p', { class: ['rank-q__text', this.questionExpanded ? 'is-expanded' : ''].join(' '), dataset: { rankQuestionText: '' } }, renderQuestionText(q.question)),
      q.instruction ? h('p', { class: 'rank-q__instruction' }, q.instruction) : null,
      q.base.experimentConfig ? h('div', { class: 'rank-q__experiment' }, renderExperiment(q.base, { size: 'sm' })) : null,
    ];
  }

  passButton() {
    const label = this.untimed ? 'パス' : `パス −${RANK_TIMING.passPenaltyMs / 1000}秒`;
    return h('button', {
      type: 'button',
      class: 'btn btn--secondary btn--small rank-pass',
      dataset: { action: 'rank-pass', sfx: 'none' },
      onClick: () => this.onPass(),
    }, label);
  }

  renderChoose(c) {
    const q = c.question;
    const locked = this.now() < this.session.lockUntil;
    const cards = q.options.map((opt) => {
      const viewport = h('div', { class: 'rank-option__viewport', 'aria-hidden': 'true' });
      // 図は先に作る（「＋」「－」でその図だけ拡大・縮小する。3つの倍率は描くときにそろえる）
      const fig = createOptionFigure(viewport, q.base, opt, { ariaLabel: `選択肢 ${opt.id} の図` });
      this.figures.push(fig);
      const flash = this.flash?.optionId === opt.id ? this.flash.kind : '';
      const wrongBefore = c.wrongOptionIds.includes(opt.id);
      const card = h('article', {
        class: ['rank-option', flash ? `is-${flash}` : '', wrongBefore ? 'was-wrong' : ''].join(' '),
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
        disabled: locked || this.busy,
        dataset: { action: 'rank-choose', option: opt.id, sfx: 'none' },
        onClick: () => this.onChoose(opt.id),
      }, `${opt.id} を選ぶ`));
      return card;
    });
    // スマホ縦：問題文も「問題」「A」「B」「C」と横に並べ、左右にスクロールする（図の高さを広げる）
    const mq = typeof matchMedia === 'function' ? matchMedia(PORTRAIT_SLIDES_QUERY) : null;
    const slides = Boolean(mq?.matches);
    const qSlide = slides
      ? h('section', { class: 'rank-qslide', dataset: { rankQuestionSlide: '' }, 'aria-label': '問題文' },
        ...this.questionBody(q, RANK_STEPS.CHOOSE),
        h('p', { class: 'rank-qslide__next', 'aria-hidden': 'true' }, '左にスクロールして A・B・C の図を見よう ▶'))
      : null;
    this.optionsEl = h('div', { class: ['rank-options', slides ? 'rank-options--with-question' : ''].join(' '), dataset: { count: String(cards.length) } }, qSlide, ...cards);
    this.stage.append(h('div', { class: 'rank-choose' },
      this.questionCard(q, RANK_STEPS.CHOOSE, { headOnly: slides }), this.optionsNav(q, slides), this.optionsEl));
    // 図は要素がページに入ってから描く。3つとも同じ倍率（いちばん小さい「全体」の倍率）にそろえる
    this.disposers.push(renderUniform(this.figures, this.optionsEl));
    // 画面の向きが変わって並べ方が変わるときは描き直す（解答の状態は保持される）
    if (mq) {
      const onChange = () => {
        if (this.ended || this.session.current?.step !== RANK_STEPS.CHOOSE) return;
        this.renderQuestion();
      };
      mq.addEventListener?.('change', onChange);
      this.disposers.push(() => mq.removeEventListener?.('change', onChange));
    }
  }

  /**
   * スマホ縦向き：3つの図を横に並べて左右にスクロールする（CSS）。そのときだけ表示する A・B・C の切り替え
   * （押すとその図までスクロールするだけで、選んだことにはならない）。いま見ている図を強調する。
   */
  optionsNav(q, withQuestion = false) {
    const scrollTo = (selector) => {
      const card = this.optionsEl?.querySelector(selector);
      card?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'nearest', inline: 'center' });
    };
    const targets = [
      ...(withQuestion ? [{ id: 'question', label: '問題', aria: '問題文を表示', selector: '[data-rank-question-slide]' }] : []),
      ...q.options.map((opt) => ({ id: opt.id, label: opt.id, aria: `${opt.id} の図を表示`, selector: `[data-rank-option="${opt.id}"]` })),
    ];
    const buttons = targets.map((t, i) => h('button', {
      type: 'button',
      class: ['rank-options-nav__btn', t.id === 'question' ? 'rank-options-nav__btn--question' : '', i === 0 ? 'is-current' : ''].join(' '),
      'aria-label': t.aria,
      dataset: { rankOptionNav: t.id, sfx: 'none' },
      onClick: () => scrollTo(t.selector),
    }, t.label));
    const nav = h('div', { class: 'rank-options-nav', role: 'group', 'aria-label': withQuestion ? '問題文と図の切り替え（左右にスクロールしても見られます）' : '図の切り替え（左右にスクロールしても見られます）' },
      h('span', { class: 'rank-options-nav__hint', 'aria-hidden': 'true' }, '◀ 左右にスクロール ▶'),
      ...buttons);
    const update = () => {
      const el = this.optionsEl;
      if (!el) return;
      const center = el.scrollLeft + el.clientWidth / 2;
      let best = 0;
      let bestDist = Infinity;
      [...el.children].forEach((card, i) => {
        const d = Math.abs(card.offsetLeft + card.offsetWidth / 2 - center);
        if (d < bestDist) { bestDist = d; best = i; }
      });
      buttons.forEach((b, i) => b.classList.toggle('is-current', i === best));
    };
    // optionsEl はこのあと作られるので、描画のあとに監視を付ける
    this.later(() => {
      const el = this.optionsEl;
      if (!el) return;
      el.addEventListener('scroll', update, { passive: true });
      this.disposers.push(() => el.removeEventListener('scroll', update));
      update();
    }, 0);
    return nav;
  }

  renderSolve(c) {
    const q = c.question;
    const opt = q.options.find((o) => o.id === q.correctOptionId);
    const viewport = h('div', { class: 'rank-solve__viewport' });
    this.zoomSlot = h('div', { class: 'rank-solve__zoom' });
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
        this.zoomSlot),
      viewport);
    const inputBox = h('section', { class: 'rank-solve__input', 'aria-label': '答えの入力' });
    this.inputBox = inputBox;
    this.stage.append(h('div', { class: 'rank-solve' },
      this.questionCard(q, RANK_STEPS.SOLVE),
      h('div', { class: 'rank-solve__body' }, figureBox, inputBox)));
    const fig = createOptionFigure(viewport, q.base, opt, { memo: true, ariaLabel: '選んだ図' });
    this.solveFig = fig;
    this.figures.push(fig);
    const renderFig = (zoom) => {
      fig.render(zoom);
      clearElement(this.zoomSlot);
      this.zoomSlot.append(renderZoomControl({ zoom: fig.zoom, scale: fig.scale, onChange: (z) => renderFig(z) }));
    };
    renderFig({ level: 1, fit: true });
    this.disposers.push(observeFigure(fig));
    this.renderInput();
  }

  renderInput() {
    const c = this.session.current;
    if (!c || c.step !== RANK_STEPS.SOLVE || !this.inputBox) return;
    const q = c.question;
    clearElement(this.inputBox);
    const ok = canSubmit(q, this.input) && !this.ended;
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
            type: 'button',
            class: 'btn btn--primary btn--check rank-solve__check',
            disabled: !ok,
            dataset: { action: 'rank-check', sfx: 'none' },
            onClick: () => this.onSubmit(),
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
    // 答え合わせのボタンは、未入力・分母0のときは押せない（押せないときの音は鳴らさない）
    const btn = this.inputBox.querySelector('.numpad__confirm');
    if (btn) {
      btn.dataset.action = 'rank-check';
      btn.dataset.sfx = 'none';
    }
  }

  focusStage() {
    const heading = this.stage.querySelector('[data-autofocus]');
    if (heading) {
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  }

  /** 新しい問題を描く（描画は技術的な待ち時間として時計を止める） */
  showNext() {
    const s = this.session;
    const t0 = this.now();
    pauseForPreparation(s, t0);
    try {
      this.renderQuestion();
    } finally {
      resumeAfterPreparation(s, this.now());
    }
    this.focusStage();
    this.prefetch();
  }

  /* ---------- 拡大表示（判定しない） ---------- */

  openEnlarge(opt) {
    const q = this.session.current?.question;
    if (!q) return;
    const viewport = h('div', { class: 'rank-enlarge__viewport' });
    const zoomSlot = h('div', { class: 'rank-enlarge__zoom' });
    const modal = this.screens.openModal({
      title: `${opt.id} の図`,
      className: 'modal--rank-enlarge',
      body: viewport,
      headerContent: zoomSlot,
      actionsInHeader: true,
      actions: [{
        label: 'とじる', variant: 'secondary', id: 'close', sfx: 'cancel', onClick: (close) => close('button'),
      }],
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

  /* ---------- 操作 ---------- */

  isActive() {
    const st = this.session.status;
    return !this.ended && (st === RANK_STATUS.PLAYING || st === RANK_STATUS.OVERTIME);
  }

  onChoose(optionId) {
    if (!this.isActive() || this.busy) return;
    const res = chooseOption(this.session, optionId, this.now());
    if (!res.accepted) {
      this.handleEvents(res.events);
      return;
    }
    if (res.correct) {
      this.busy = true;
      this.flash = { optionId, kind: 'correct' };
      this.celebrate(res, 'stepCorrect');
      this.markOption(optionId, 'is-correct');
      this.handleEvents(res.events);
      this.later(() => {
        this.busy = false;
        this.flash = null;
        if (this.ended) return;
        this.showNext();
      }, RANK_TIMING.correctFlashMs);
      return;
    }
    // 不正解：同じ3つで選び直す（並び順は変えない）。少しの間だけ入力を止める
    sfx('incorrect');
    if (!this.untimed && res.penaltyMs) this.toast(`−${res.penaltyMs / 1000}秒`, 'penalty');
    this.flash = { optionId, kind: 'wrong' };
    this.markOption(optionId, 'is-wrong');
    this.setOptionButtonsDisabled(true);
    this.handleEvents(res.events);
    this.updateHud();
    const wait = Math.max(0, this.session.lockUntil - this.now());
    this.later(() => {
      if (this.ended) return;
      this.flash = null;
      const card = this.optionsEl?.querySelector(`[data-rank-option="${optionId}"]`);
      card?.classList.remove('is-wrong');
      card?.classList.add('was-wrong');
      if (card && !card.querySelector('.rank-option__mark')) {
        card.querySelector('.rank-option__id')?.after(h('span', { class: 'rank-option__mark' }, '✕ ちがった'));
      }
      this.setOptionButtonsDisabled(false);
    }, wait);
  }

  /**
   * ステップの正解（+5点）の演出。段位とレベルが同時に上がったら1つにまとめる。音は1つだけ（優先度の高いもの：
   * 皆伝 ＞ 昇級・昇段 ＞ レベルアップ ＞ そのステップの正解の音）
   */
  celebrate(res, baseSound) {
    const timed = !this.untimed;
    const parts = [];
    if (res.rankUp && timed) parts.push(res.master ? '皆伝到達！' : `RANK UP! ${res.rankUp.label}`);
    if (res.levelUp && timed) parts.push(`LEVEL UP! ${levelInfo(res.levelUp).label}`);
    if (res.master && timed) sfx('master');
    else if (res.rankUp && timed) sfx('rankUp');
    else if (res.levelUp && timed) sfx('levelUp');
    else sfx(baseSound);
    const gain = timed && res.points ? `+${res.points}点` : '正解！';
    this.toast(parts.length ? `${gain} ${parts.join(' ／ ')}` : gain, res.master ? 'master' : parts.length ? 'up' : 'correct', parts.length ? 1400 : 700);
    // ノーミスで「もとめる！」に正解：残り時間が増える
    if (timed && res.bonusMs > 0) this.showTimeBonus(`ノーミス！ +${res.bonusMs / 1000}秒`);
    this.updateHud();
  }

  markOption(optionId, cls) {
    const card = this.optionsEl?.querySelector(`[data-rank-option="${optionId}"]`);
    if (!card) return;
    card.classList.remove('is-correct', 'is-wrong');
    // アニメーションをやり直すため、一度だけ再計算させる
    void card.offsetWidth;
    card.classList.add(cls);
  }

  setOptionButtonsDisabled(disabled) {
    for (const b of this.optionsEl?.querySelectorAll('.rank-option__select') ?? []) b.disabled = disabled;
  }

  onNumberKey(key) {
    if (!this.isActive()) return;
    const before = this.input;
    this.input = applyNumberKey(before, key);
    if (before !== this.input) sfx(key === 'C' || key === 'BS' ? 'erase' : 'input');
    this.renderInput();
  }

  onFractionKey(key) {
    if (!this.isActive()) return;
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

  onSubmit() {
    if (!this.isActive() || this.busy) return;
    const c = this.session.current;
    if (!c || c.step !== RANK_STEPS.SOLVE) return;
    if (!canSubmit(c.question, this.input)) return;
    const res = submitAnswer(this.session, this.input, this.now());
    if (!res.accepted) {
      this.handleEvents(res.events);
      return;
    }
    if (res.soft) {
      sfx('softError');
      this.toast('約分できるよ！「約分する」で約分しよう', 'soft', 1600);
      this.handleEvents(res.events);
      return;
    }
    if (!res.correct) {
      sfx('incorrect');
      if (!this.untimed && res.penaltyMs) this.toast(`−${res.penaltyMs / 1000}秒`, 'penalty');
      // 不正解なら入力した数を消して、入れ直してもらう（確率は「分数」「整数」の切り替えはそのまま、入力先は分子に戻す）
      const prevMode = this.input?.mode;
      this.input = this.freshInput();
      if (prevMode && this.input.mode !== prevMode) this.input = switchFractionMode(this.input, prevMode);
      this.fractionField = 'numerator';
      this.renderInput();
      this.inputBox?.classList.remove('is-shake');
      void this.inputBox?.offsetWidth;
      this.inputBox?.classList.add('is-shake');
      this.handleEvents(res.events);
      this.updateHud();
      return;
    }
    this.celebrate(res, 'questionCorrect');
    this.updateHud();
    this.handleEvents(res.events);
    if (!this.ended) this.showNext();
  }

  onPass() {
    if (!this.isActive() || this.busy) return;
    const res = passQuestion(this.session, this.now());
    if (!res.accepted) {
      this.handleEvents(res.events);
      return;
    }
    sfx('tap');
    if (!this.untimed) this.toast(`パス −${RANK_TIMING.passPenaltyMs / 1000}秒`, 'penalty');
    this.updateHud();
    this.handleEvents(res.events);
    if (!this.ended) this.showNext();
  }

  handleKey(e) {
    if (!this.isActive() || this.screens.modals.length > 0) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const c = this.session.current;
    if (!c) return;
    if (c.step === RANK_STEPS.CHOOSE) {
      const id = { a: 'A', b: 'B', c: 'C' }[e.key.toLowerCase?.()];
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
    if (c.question.answer.type === 'fraction') {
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
    this.ended = true;
    clearInterval(this.interval);
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    this.disposeFigures();
    document.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('visibilitychange', this.onVisibility);
    soundManager.cancelScheduled();
  }
}
