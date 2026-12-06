/**
 * 確率実験室：テーマ実験の画面（第7-C段階 Ver. 0.8.2）。
 *
 * 3つの画面で進める：① 疑問・予想 → ② 実験・観察（既存の実験画面・比較画面に観察ガイドを差し込む）→ ③ 発見・理解確認 → まとめ
 * - 実験は既存の LabPlayScreen・LabComparisonScreen をそのまま使う（グラフ・理論値・拡大表示・グラフの変化・再生も同じ）
 * - テーマの目的に関係する実験条件は固定する（観察する結果・条件は切り替えられる。同じ実験結果から集計し直す）
 * - 複数の条件を順に実験するテーマ（THEME 11・15）は、条件ごとの実験画面を残したまま切り替える
 * - 発見の画面・まとめの画面は、実験結果（相対度数）と理論上の確率を並べ、実際の差に合わせたコメントを出す
 * - スター・クリア・達成率・スコアはない。何も保存しない
 */
import { h, clearElement } from '../utils/helpers.js';
import { sfx } from '../audio/sound-manager.js';
import { formatPoints, formatRatio } from '../lab/lab-stats.js';
import { THEME_CHAPTERS, recommendedText, themeCode } from '../lab/themes/theme-data.js';
import { LabPlayScreen, graphMotionPreference, setGraphMotionPreference } from './lab-play-screen.js';
import { LabComparisonScreen } from './lab-comparison-screen.js';
import { openTheoryView } from './lab-theory-view.js';
import { renderFraction, mathifyText } from './fraction-view.js';
import { renderSoundToggle } from './sound-toggle.js';

const num = (n) => n.toLocaleString('ja-JP');
const frac = (p) => renderFraction({ numerator: p.numerator, denominator: p.denominator }, { size: 'sm', integerWhenWhole: true });
const PHASES = [['intro', '予想'], ['experiment', '実験'], ['discovery', '発見']];

export class LabThemeScreen {
  /**
   * @param {HTMLElement} container
   * @param {object} o { screens, themeSession, rngFactory, lessonTitle(id), hasNext, onExit(), onNext(), onRestart(), onFreeLab(preset), onLesson(id),
   *   onHelp(), onActiveLab(screen)（テスト用のフック） }
   */
  constructor(container, o) {
    this.container = container;
    this.o = o;
    this.screens = o.screens;
    this.ts = o.themeSession;
    this.theme = this.ts.theme;
    this.screensByStep = [];
    this.slots = [];
    this.disposed = false;
    // グラフの変化の初期（テーマを終えると、テーマを始める前の設定に戻す）
    this.prevGraphMotion = graphMotionPreference();
    if (this.theme.animateGraph !== undefined) setGraphMotionPreference(this.theme.animateGraph);
    this.introEl = h('div', { class: 'lab-theme__view lab-theme__intro', dataset: { themeView: 'intro' } });
    this.expEl = h('div', { class: 'lab-theme__view lab-theme__exp', dataset: { themeView: 'experiment' } });
    this.discEl = h('div', { class: 'lab-theme__view lab-theme__disc', dataset: { themeView: 'discovery' } });
    this.doneEl = h('div', { class: 'lab-theme__view lab-theme__done', dataset: { themeView: 'complete' } });
    this.root = h('div', { class: 'lab lab-theme', dataset: { themeId: this.theme.id } }, this.introEl, this.expEl, this.discEl, this.doneEl);
    container.append(this.root);
    this.show();
  }

  get phase() {
    return this.ts.phase;
  }

  /** いまの段階の画面だけを表示する */
  show() {
    if (this.disposed) return;
    const p = this.phase;
    this.introEl.hidden = p !== 'intro';
    this.expEl.hidden = p !== 'experiment';
    this.discEl.hidden = p !== 'discovery';
    this.doneEl.hidden = p !== 'complete';
    if (p === 'intro') this.renderIntro();
    if (p === 'experiment') this.showExperiment();
    if (p === 'discovery') this.renderDiscovery();
    if (p === 'complete') this.renderComplete();
    this.root.dataset.themePhase = p;
    window.scrollTo?.(0, 0);
  }

  // ---------------------------------------------------------------- 共通の部品
  topbar(backLabel, onBack, aria) {
    return h('header', { class: 'topbar lab-topbar' },
      h('button', {
        type: 'button', class: 'btn btn--ghost btn--icon topbar__back', onClick: onBack, 'aria-label': aria, dataset: { action: 'back', sfx: 'cancel' },
      }, backLabel),
      h('h1', { class: 'topbar__title lab-topbar__title' }, '💡 テーマ実験 ', h('span', { class: 'lab-topbar__en' }, 'THEME LAB')),
      h('div', { class: 'lab-topbar__tools' },
        renderSoundToggle('lab-topbar__sound'),
        h('button', {
          type: 'button', class: 'btn btn--ghost btn--icon', 'aria-label': 'あそびかた', title: 'あそびかた', onClick: () => this.o.onHelp?.(), dataset: { action: 'lab-help' },
        }, '？')));
  }

  heading(compact = false) {
    const current = this.phase === 'complete' ? 'discovery' : this.phase;
    return h('div', { class: `lab-theme__head${compact ? ' is-compact' : ''}` },
      h('p', { class: 'lab-theme__code' }, `${themeCode(this.theme)}　${this.theme.icon}`),
      h('h2', { class: 'lab-theme__title', dataset: { themeTitle: '' } }, this.theme.title),
      h('ol', { class: 'lab-theme__progress', 'aria-label': '進み方' }, PHASES.map(([id, label], i) => h('li', {
        class: `lab-theme__progress-item${id === current ? ' is-current' : ''}${PHASES.findIndex(([x]) => x === current) > i ? ' is-done' : ''}`,
        'aria-current': id === current ? 'step' : null,
      }, label))),
      this.ts.developer ? h('p', { class: 'lab-theme__dev', dataset: { themeDev: '' } }, '開発者確認：開発者のテスト用データです（通常の実験結果ではありません。保存もしません）。') : null);
  }

  predictionText() {
    const opt = this.ts.predictionOption;
    return opt ? `あなたの予想：${opt.label}` : '予想せずに実験しました';
  }

  async requestExit() {
    if (this.ts.totalTrials > 0 && !this.ts.developer) {
      const ok = await this.screens.confirm({
        title: 'テーマ実験の終了', message: 'テーマ実験を終了しますか？ 今回の実験結果は保存されません。', okLabel: '終了する', cancelLabel: 'つづける',
      });
      if (!ok || this.disposed) return;
    }
    this.o.onExit();
  }

  // ---------------------------------------------------------------- ① 疑問・予想
  renderIntro() {
    const ts = this.ts;
    const pred = this.theme.prediction;
    clearElement(this.introEl);
    this.introEl.append(
      this.topbar('‹ テーマ一覧', () => this.requestExit(), 'テーマ一覧へ戻る'),
      h('div', { class: 'lab-theme__body' },
        this.heading(),
        h('p', { class: 'lab-theme__meta' }, `使う実験：${this.theme.labName}　／　目安：約${this.theme.minutes}分`),
        h('section', { class: 'lab-theme__card lab-theme__question', 'aria-label': '疑問' },
          h('p', { class: 'lab-theme__card-label' }, '🤔 疑問'),
          h('p', { class: 'lab-theme__question-text', dataset: { themeQuestion: '' } }, this.theme.question)),
        h('section', { class: 'lab-theme__card lab-theme__predict', 'aria-label': '予想' },
          h('p', { class: 'lab-theme__card-label' }, '🔮 予想してみよう（任意）'),
          h('p', { class: 'lab-theme__predict-q' }, pred.question),
          h('div', { class: 'lab-seg lab-seg--wrap lab-theme__options', role: 'group', 'aria-label': '予想' }, pred.options.map((opt) => h('button', {
            type: 'button',
            class: `lab-seg__btn${ts.prediction === opt.id ? ' is-selected' : ''}`,
            'aria-pressed': String(ts.prediction === opt.id),
            dataset: { themePredict: opt.id, sfx: 'select' },
            onClick: () => { ts.setPrediction(ts.prediction === opt.id ? null : opt.id); this.renderIntro(); },
          }, opt.label))),
          h('p', { class: 'lab-predict__note' }, '予想しなくても実験できます。予想が外れても、減点はありません。')),
        h('div', { class: 'lab-theme__actions' },
          h('button', {
            type: 'button', class: 'btn btn--primary', disabled: ts.prediction === null, dataset: { themeStart: 'predicted', sfx: 'confirm' }, onClick: () => this.start(true),
          }, '予想して実験する'),
          h('button', {
            type: 'button', class: 'btn btn--secondary', dataset: { themeStart: 'skip', sfx: 'confirm' }, onClick: () => this.start(false),
          }, '予想せずに実験する'))));
    mathifyText(this.introEl);
  }

  start(withPrediction) {
    if (!this.ts.startExperiment(withPrediction)) return;
    this.show();
  }

  // ---------------------------------------------------------------- ② 実験・観察
  showExperiment() {
    const ts = this.ts;
    if (!this.screensByStep.length) {
      ts.steps.forEach((step, i) => {
        const host = h('div', { class: 'lab-theme__step', dataset: { themeStep: String(i) } });
        const slot = h('div', { class: 'lab-theme-bar', dataset: { themeBar: String(i) } });
        this.slots[i] = slot;
        this.expEl.append(host);
        const theme = {
          slot,
          onUpdate: () => this.renderBar(i),
          onBackRequest: () => this.requestExit(),
          backLabel: '‹ 終了',
          lockConfig: true,
          hidePrediction: true,
          hideComparisonEntry: true,
          keepSession: true,
          initialTab: step.def.initialTab,
        };
        this.screensByStep[i] = step.kind === 'comparison'
          ? new LabComparisonScreen(host, {
            screens: this.screens, typeId: step.preset.comparisonType, experiment: step.experiment, comparison: step.comparison, onHelp: this.o.onHelp, onExit: () => {}, theme,
          })
          : new LabPlayScreen(host, {
            screens: this.screens, session: step.session, rngFactory: this.o.rngFactory, onHelp: this.o.onHelp, onBack: () => {}, theme,
          });
      });
    }
    this.selectStep(ts.activeStep, true);
  }

  selectStep(index, force = false) {
    const ts = this.ts;
    if (!force && !ts.selectStep(index)) return;
    this.screensByStep.forEach((screen, i) => {
      screen.root.parentElement.hidden = i !== ts.activeStep;
    });
    const active = this.screensByStep[ts.activeStep];
    active.refresh();
    this.o.onActiveLab?.(active);
  }

  /** 観察ガイド（実験画面の上）。実験の図・ボタン・グラフを隠さないように、短く1つの帯にまとめる */
  renderBar(i) {
    const slot = this.slots[i];
    if (!slot || this.disposed) return;
    const ts = this.ts;
    const step = ts.steps[i];
    const trials = ts.trialsOf(i);
    const comparison = step.kind === 'comparison';
    const missing = ts.missingSteps;
    const children = [
      h('div', { class: 'lab-theme-bar__top' },
        h('span', { class: 'lab-theme-bar__code' }, themeCode(this.theme)),
        h('span', { class: 'lab-theme-bar__title' }, this.theme.title),
        h('ol', { class: 'lab-theme__progress is-small', 'aria-label': '進み方' }, PHASES.map(([id, label]) => h('li', { class: `lab-theme__progress-item${id === 'experiment' ? ' is-current' : id === 'intro' ? ' is-done' : ''}` }, label)))),
      h('details', { class: 'lab-theme-bar__q', open: this.barOpen ?? false, onToggle: (e) => { this.barOpen = e.target.open; } },
        h('summary', {}, `🤔 ${this.theme.question}`),
        h('p', { class: 'lab-theme-bar__pred', dataset: { themePredictionShown: ts.prediction ?? '' } }, this.predictionText())),
    ];
    if (ts.steps.length > 1) {
      children.push(h('div', { class: 'lab-seg lab-theme-bar__steps', role: 'group', 'aria-label': '実験する条件' }, ts.steps.map((s, k) => h('button', {
        type: 'button',
        class: `lab-seg__btn${k === ts.activeStep ? ' is-selected' : ''}`,
        'aria-pressed': String(k === ts.activeStep),
        disabled: ts.busy,
        dataset: { themeStepSelect: String(k), sfx: 'select' },
        onClick: () => this.selectStep(k),
      }, `${s.def.label}（${num(ts.trialsOf(k))}回）`))));
    }
    children.push(h('p', { class: 'lab-theme-bar__guide', dataset: { themeGuide: '' } }, `👉 ${ts.guideFor(i)}`));
    children.push(h('p', { class: 'lab-theme-bar__rec' }, recommendedText(step.def.recommended, comparison)));
    if (this.theme.liveObserve) {
      const rows = ts.observationRows().filter((r) => r.step === i);
      children.push(h('ul', { class: 'lab-theme-bar__live', dataset: { themeLive: '' } }, rows.map((r) => h('li', {},
        `${r.label}：${num(r.hits)}回／${num(r.trials)}回（${formatRatio(r.relative)}）`))));
    }
    const streak = this.theme.streak && this.theme.streak.step === i ? ts.streakStats() : null;
    if (streak) children.push(this.streakBox(streak));
    children.push(h('div', { class: 'lab-theme-bar__next' },
      h('button', {
        type: 'button', class: 'btn btn--primary lab-theme-bar__go', disabled: !ts.canDiscover, dataset: { themeDiscover: '', sfx: 'confirm' }, onClick: () => this.goDiscovery(),
      }, '💡 発見へ進む'),
      missing.length ? h('span', { class: 'lab-theme-bar__hint', dataset: { themeMissing: String(missing.length) } },
        ts.steps.length > 1 ? `まだ実験していない条件があるよ：${missing.map((s) => s.def.label).join('・')}` : 'まずは1回以上実験しよう。')
        : trials < 100 ? h('span', { class: 'lab-theme-bar__hint' }, 'まだ実験回数が少ないよ。もう少し実験してから比べてみよう（このまま進むこともできます）。') : null));
    slot.replaceChildren(...children.filter(Boolean));
    mathifyText(slot);
  }

  streakBox(st) {
    const sk = this.theme.streak;
    return h('div', { class: 'lab-theme-streak', dataset: { themeStreak: String(st.eligible), themeStreakSame: String(st.same), themeStreakOther: String(st.other) } },
      h('p', { class: 'lab-theme-streak__title' }, `${sk.valueLabel}が${sk.length}回続いた直後の結果`),
      h('table', { class: 'lab-theme-streak__table' },
        h('tbody', {},
          h('tr', {}, h('th', {}, `直前の${sk.length}回がすべて${sk.valueLabel}だった回数`), h('td', {}, `${num(st.eligible)}回`)),
          h('tr', {}, h('th', {}, `その次に${sk.valueLabel}`), h('td', {}, `${num(st.same)}回（${formatRatio(st.sameRatio)}）`)),
          h('tr', {}, h('th', {}, `その次に${sk.otherLabel}`), h('td', {}, `${num(st.other)}回（${formatRatio(st.otherRatio)}）`)))),
      st.eligible === 0 ? h('p', { class: 'lab-theme-streak__note' }, `まだ${sk.valueLabel}が${sk.length}回続いていないよ。実験を続けると集計できるよ（割合は「―」）。`) : null);
  }

  goDiscovery() {
    if (!this.ts.goDiscovery()) return;
    // 発見の画面では理論値を使って比べる（実験画面に戻っても、理論値の表示はそのまま）
    for (const step of this.ts.steps) {
      if (step.kind === 'comparison') step.comparison.showTheory = true;
      else step.session.showTheory = true;
    }
    this.show();
  }

  // ---------------------------------------------------------------- ③ 発見・理解確認
  resultTable(rows) {
    const multi = rows.some((r) => r.where);
    return h('div', { class: 'lab-freq lab-theme-result' }, h('table', { class: 'lab-freq__table' },
      h('thead', {}, h('tr', {}, [multi ? '条件' : null, '観察する条件', '条件に合った回数', '相対度数', '理論上の確率', '差'].filter(Boolean).map((x) => h('th', {}, x)))),
      h('tbody', {}, rows.map((r) => h('tr', { dataset: { themeRow: r.targetId } },
        multi ? h('td', {}, r.where) : null,
        h('td', {}, r.label),
        h('td', {}, `${num(r.hits)}／${num(r.trials)}回`),
        h('td', { dataset: { themeRelative: '' } }, formatRatio(r.relative)),
        h('td', {}, frac(r.theory), `（約${formatRatio(r.theory.value)}）`),
        h('td', {}, formatPoints(r.diffPoints)))))));
  }

  renderDiscovery() {
    const ts = this.ts;
    const rows = ts.observationRows();
    clearElement(this.discEl);
    const whyButtons = ts.steps.flatMap((step, i) => (step.kind === 'comparison'
      ? step.comparison.sides.map((side, k) => ({ label: `なぜ？（${step.comparison.labels[k]}）`, session: side, key: `${i}-${k}` }))
      : [{ label: ts.steps.length > 1 ? `なぜ？（${step.def.label}）` : 'なぜこの確率になるの？', session: step.session, key: `${i}` }]));
    const streak = ts.streakStats();
    this.discEl.append(
      this.topbar('‹ 実験にもどる', () => { ts.backToExperiment(); this.show(); }, '実験にもどる'),
      h('div', { class: 'lab-theme__body' },
        this.heading(true),
        h('section', { class: 'lab-theme__card', 'aria-label': '疑問と予想' },
          h('p', { class: 'lab-theme__card-label' }, '🤔 疑問'),
          h('p', { class: 'lab-theme__question-text' }, this.theme.question),
          h('p', { class: 'lab-theme__pred-result', dataset: { themePrediction: ts.prediction ?? '' } }, this.predictionText())),
        h('section', { class: 'lab-theme__card', 'aria-label': '実験結果と理論上の確率' },
          h('p', { class: 'lab-theme__card-label' }, '📊 実験結果と理論上の確率'),
          h('p', { class: 'lab-theme__trials', dataset: { themeTrials: String(ts.totalTrials) } }, ts.steps.map((s, i) => {
            const label = s.kind === 'comparison' ? `${s.comparison.labels.join('・')}（各）` : ts.steps.length > 1 ? s.def.label : '実験回数';
            return `${label}：${num(ts.trialsOf(i))}回`;
          }).join('　／　')),
          this.resultTable(rows),
          streak ? this.streakBox(streak) : null,
          streak ? h('p', { class: 'lab-theme__note' }, `公平なコインを、前の結果に関係なく投げると考えると、${this.theme.streak.valueLabel}が続いた直後に${this.theme.streak.valueLabel}が出る理論上の確率は 1/2 です。${streak.eligible ? `今回は ${formatRatio(streak.sameRatio)}（${num(streak.eligible)}回のうち${num(streak.same)}回）でした。` : ''}`) : null,
          h('ul', { class: 'lab-comments', dataset: { themeComments: '' } }, rows.slice(0, 4).map((r) => h('li', {}, `${r.where ? `${r.where}・` : ''}${r.label}：${r.comment}`))),
          h('div', { class: 'lab-theme__why' }, whyButtons.map((b) => h('button', {
            type: 'button', class: 'btn btn--small btn--secondary', dataset: { themeWhy: b.key }, onClick: () => openTheoryView({ screens: this.screens, session: b.session, onTheoryShown: () => {} }),
          }, b.label)))),
        h('section', { class: 'lab-theme__card lab-theme__discoveries', 'aria-label': '今回の発見' },
          h('p', { class: 'lab-theme__card-label' }, '💡 今回の発見'),
          h('ul', {}, this.theme.discoveries.map((d) => h('li', {}, d)))),
        h('section', { class: 'lab-theme__card lab-theme__quiz', 'aria-label': '理解確認' },
          h('p', { class: 'lab-theme__card-label' }, '✅ 理解確認'),
          ...this.theme.quiz.map((q, i) => this.quizBlock(q, i))),
        h('div', { class: 'lab-theme__actions' },
          h('button', {
            type: 'button', class: 'btn btn--secondary', dataset: { themeBack: '', sfx: 'cancel' }, onClick: () => { ts.backToExperiment(); this.show(); },
          }, '‹ 実験にもどる'),
          h('button', {
            type: 'button', class: 'btn btn--primary', dataset: { themeComplete: '', sfx: 'none' }, onClick: () => this.complete(),
          }, 'まとめへ進む ›'))));
    mathifyText(this.discEl);
  }

  quizBlock(q, i) {
    const st = this.ts.quiz[i];
    let feedback = null;
    if (st.revealed) {
      feedback = h('div', { class: 'lab-theme-quiz__fb is-reveal', dataset: { themeQuizFeedback: 'reveal' } },
        h('p', {}, `答え：${q.options.find((o) => o.id === q.answer).label}`), h('p', {}, q.explanation));
    } else if (st.selected !== null && st.correct) {
      feedback = h('div', { class: 'lab-theme-quiz__fb is-correct', dataset: { themeQuizFeedback: 'correct' } },
        h('p', {}, 'その通り！ 実験結果から大切なことが分かったね。'), h('p', {}, q.explanation));
    } else if (st.selected !== null) {
      feedback = h('div', { class: 'lab-theme-quiz__fb is-retry', dataset: { themeQuizFeedback: 'retry' } },
        h('p', {}, 'もう一度、実験結果と理論上の確率を比べてみよう。'), h('p', {}, `ヒント：${q.hint}`));
    }
    const done = st.correct || st.revealed;
    return h('div', { class: 'lab-theme-quiz', dataset: { themeQuiz: String(i) } },
      h('p', { class: 'lab-theme-quiz__q' }, `Q${this.theme.quiz.length > 1 ? i + 1 : ''}. ${q.question}`),
      h('div', { class: 'lab-theme-quiz__options', role: 'group', 'aria-label': '答えの選択肢' }, q.options.map((opt) => h('button', {
        type: 'button',
        class: `lab-theme-quiz__opt${st.selected === opt.id ? ' is-selected' : ''}${done && opt.id === q.answer ? ' is-answer' : ''}`,
        'aria-pressed': String(st.selected === opt.id),
        disabled: done,
        dataset: { themeQuizOption: opt.id, sfx: 'none' },
        onClick: () => this.answer(i, opt.id),
      }, opt.label))),
      feedback,
      done ? null : h('button', {
        type: 'button', class: 'btn btn--small btn--ghost', dataset: { themeQuizReveal: String(i), sfx: 'tap' }, onClick: () => { this.ts.revealQuiz(i); this.renderDiscovery(); },
      }, '解説を見る'));
  }

  answer(i, optionId) {
    const r = this.ts.answerQuiz(i, optionId);
    if (!r) return;
    // 正解は控えめな正解の音。まちがえても不正解の音・減点はない
    sfx(r.correct ? 'stepCorrect' : 'tap');
    const scroll = window.scrollY;
    this.renderDiscovery();
    window.scrollTo?.(0, scroll);
  }

  complete() {
    if (!this.ts.complete()) return;
    sfx('lessonComplete');
    this.show();
  }

  // ---------------------------------------------------------------- まとめ
  renderComplete() {
    const ts = this.ts;
    const rows = ts.observationRows();
    clearElement(this.doneEl);
    const freeButtons = ts.steps.map((step, i) => h('button', {
      type: 'button', class: 'btn btn--secondary', dataset: { themeFree: String(i), sfx: 'confirm' }, onClick: () => this.o.onFreeLab(ts.freePreset(i)),
    }, ts.steps.length > 1 ? `この条件で自由実験する（${step.def.label}）` : 'この条件で自由実験する'));
    this.doneEl.append(
      this.topbar('‹ 発見にもどる', () => { ts.phase = 'discovery'; this.show(); }, '発見にもどる'),
      h('div', { class: 'lab-theme__body' },
        h('div', { class: 'lab-theme-done__banner', dataset: { themeDone: '' } },
          h('span', { class: 'lab-theme-done__check', 'aria-hidden': 'true' }, '✔'),
          h('p', { class: 'lab-theme-done__label' }, 'THEME COMPLETE!'),
          h('p', { class: 'lab-theme__code' }, `${themeCode(this.theme)}　${this.theme.icon}`),
          h('h2', { class: 'lab-theme__title' }, this.theme.title)),
        ts.developer ? h('p', { class: 'lab-theme__dev', dataset: { themeDev: '' } }, '開発者確認：開発者のテスト用データです（通常の実験結果ではありません。保存もしません）。') : null,
        h('section', { class: 'lab-theme__card' },
          h('dl', { class: 'lab-theme-done__list' },
            h('dt', {}, '疑問'), h('dd', {}, this.theme.question),
            h('dt', {}, '予想'), h('dd', {}, ts.predictionOption ? ts.predictionOption.label : '予想せずに実験しました'),
            h('dt', {}, '実験結果'), h('dd', {}, rows.map((r) => h('span', { class: 'lab-theme-done__row' },
              `${r.where ? `${r.where}・` : ''}${r.label}：${formatRatio(r.relative)}（${num(r.trials)}回中${num(r.hits)}回）`))),
            h('dt', {}, '理論上の確率'), h('dd', {}, rows.map((r) => h('span', { class: 'lab-theme-done__row' },
              `${r.where ? `${r.where}・` : ''}${r.label}：`, frac(r.theory)))))),
        h('section', { class: 'lab-theme__card lab-theme__discoveries' },
          h('p', { class: 'lab-theme__card-label' }, '💡 今回の数学的な発見'),
          h('ul', {}, this.theme.discoveries.map((d) => h('li', {}, d)))),
        h('section', { class: 'lab-theme__card' },
          h('p', { class: 'lab-theme__card-label' }, '✅ 理解確認の解説'),
          this.theme.quiz.map((q) => h('div', { class: 'lab-theme-done__quiz' },
            h('p', { class: 'lab-theme-quiz__q' }, q.question),
            h('p', {}, `答え：${q.options.find((o) => o.id === q.answer).label}`),
            h('p', {}, q.explanation)))),
        h('div', { class: 'lab-theme__actions lab-theme__actions--wrap' },
          this.o.hasNext ? h('button', {
            type: 'button', class: 'btn btn--primary', dataset: { themeNext: '', sfx: 'confirm' }, onClick: () => this.o.onNext(),
          }, '次のテーマへ ›') : null,
          h('button', {
            type: 'button', class: 'btn btn--secondary', dataset: { themeRestart: '', sfx: 'confirm' }, onClick: () => this.o.onRestart(),
          }, '↺ もう一度実験する'),
          ...freeButtons,
          ...this.theme.relatedLessonIds.filter((id) => this.o.lessonAvailable?.(id) ?? true).map((id) => h('button', {
            type: 'button', class: 'btn btn--secondary', dataset: { themeLesson: id, sfx: 'confirm' }, onClick: () => this.o.onLesson(id),
          }, `📘 関連するレッスンで学ぶ（${this.o.lessonTitle?.(id) ?? id}）`)),
          h('button', {
            type: 'button', class: 'btn btn--ghost', dataset: { themeToList: '', sfx: 'cancel' }, onClick: () => this.o.onExit(),
          }, 'テーマ一覧へ'))));
    mathifyText(this.doneEl);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const screen of this.screensByStep) screen.dispose();
    this.screensByStep = [];
    this.ts.dispose();
    setGraphMotionPreference(this.prevGraphMotion);
  }
}

/** テーマの一覧（実験選択画面の「テーマ実験」タブ）。クリア・スター・達成率は表示しない */
export function renderThemeList(themes, onSelect) {
  return h('div', { class: 'lab-theme-list', dataset: { themeList: '' } }, THEME_CHAPTERS.map((ch) => h('section', { class: 'lab-theme-list__chapter', dataset: { themeChapter: ch.id } },
    h('h2', { class: 'lab-theme-list__head' }, h('span', { class: 'lab-theme-list__ch' }, `CHAPTER ${ch.number}`), ch.title),
    h('div', { class: 'lab-theme-list__grid' }, themes.filter((t) => t.chapterId === ch.id).map((t) => h('button', {
      type: 'button',
      class: 'lab-theme-card',
      dataset: { themeOpen: t.id, sfx: 'select' },
      onClick: () => onSelect(t.id),
    },
    h('span', { class: 'lab-theme-card__code' }, themeCode(t)),
    h('span', { class: 'lab-theme-card__icon', 'aria-hidden': 'true' }, t.icon),
    h('span', { class: 'lab-theme-card__body' },
      h('span', { class: 'lab-theme-card__title' }, t.title),
      h('span', { class: 'lab-theme-card__desc' }, t.summary),
      h('span', { class: 'lab-theme-card__meta' }, `${t.labName}・約${t.minutes}分`)),
    h('span', { class: 'lab-card__arrow', 'aria-hidden': 'true' }, '›')))))));
}
