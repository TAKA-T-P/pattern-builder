/**
 * アプリの起動と画面遷移。
 * タイトル → トレーニング設定 → 問題（ステップ進行） → 結果 → 再挑戦／もう一度／タイトル
 */
import { DEFAULT_SETTINGS } from './config.js';
import { loadQuestionBank } from './core/question-manager.js';
import {
  advanceQuestion, completeSession, createSession, getCurrentQuestionId, isLastQuestion, recordQuestionResult,
} from './core/session-manager.js';
import { QuestionRun } from './core/game-manager.js';
import { ScreenManager } from './ui/screen-manager.js';
import { renderTitleScreen } from './ui/title-screen.js';
import { renderSetupScreen } from './ui/setup-screen.js';
import { openHelp } from './ui/help-screen.js';
import { PlayScreen } from './ui/play-screen.js';
import { renderResultScreen } from './ui/result-screen.js';
import { h } from './utils/helpers.js';

const app = {
  bank: null,
  settings: { ...DEFAULT_SETTINGS },
  session: null,
  screens: null,
  warning: null,
};

async function init() {
  const root = document.getElementById('app');
  app.screens = new ScreenManager(root);
  try {
    const { bank, errors } = await loadQuestionBank();
    app.bank = bank;
    if (errors.length > 0) app.warning = '一部の問題データに誤りがあったため、その問題は出題しません。';
  } catch (error) {
    console.error(error);
    app.screens.show('error', (el) => {
      el.append(h('div', { class: 'boot-error', role: 'alert' },
        h('h1', {}, '問題データを読み込めませんでした'),
        h('p', {}, 'ファイルを直接開いている場合は、ローカルサーバー経由で開いてください（README「ローカルでの起動方法」を参照）。'),
        h('p', { class: 'boot-error__detail' }, String(error.message ?? error))));
    });
    return;
  }
  showTitle();
}

function showTitle() {
  app.session = null;
  app.screens.show('title', (el) => renderTitleScreen(el, {
    onTraining: showSetup,
    onHelp: () => openHelp(app.screens),
    warning: app.warning,
  }));
}

function showSetup() {
  app.session = null;
  app.screens.show('setup', (el) => renderSetupScreen(el, {
    bank: app.bank,
    settings: app.settings,
    onBack: showTitle,
    onStart: (settings) => {
      app.settings = settings;
      startSession(app.bank.pickQuestionIds(settings), settings);
    },
  }));
}

function startSession(questionIds, settings, options = {}) {
  if (questionIds.length === 0) return;
  app.session = createSession(settings, questionIds, options);
  showQuestion();
}

function showQuestion() {
  const session = app.session;
  const question = app.bank.getById(getCurrentQuestionId(session));
  const run = new QuestionRun(question);
  app.run = run;
  app.screens.show('play', (el) => {
    el.dataset.questionId = question.id;
    const play = new PlayScreen(el, {
      run,
      session,
      screens: app.screens,
      isLastQuestion: isLastQuestion(session),
      onQuit: confirmQuit,
      onQuestionComplete: (result) => recordQuestionResult(session, result),
      onNext: () => {
        if (isLastQuestion(session)) {
          completeSession(session);
          showResult();
        } else {
          advanceQuestion(session);
          showQuestion();
        }
      },
    });
    app.play = play;
    return () => play.destroy();
  });
}

async function confirmQuit() {
  const ok = await app.screens.confirm({
    title: 'トレーニングを中断しますか？',
    message: 'タイトル画面にもどると、このトレーニングの進行状況（解答や成績）は失われます。',
    okLabel: '中断してもどる',
    cancelLabel: 'トレーニングを続ける',
    danger: true,
  });
  if (ok) showTitle();
}

function showResult() {
  const session = app.session;
  app.screens.show('result', (el) => renderResultScreen(el, {
    session,
    bank: app.bank,
    screens: app.screens,
    onRetry: (ids) => startSession(ids, session.settings, { isRetry: true, parentSessionId: session.id }),
    onAgain: showSetup,
    onTitle: showTitle,
  }));
}

// ブラウザテスト用のフック（URLに ?test を付けたときだけ有効）
if (new URLSearchParams(window.location.search).has('test')) {
  window.__patternBuilder = {
    get app() { return app; },
    get run() { return app.run; },
    get play() { return app.play; },
    startQuestions(ids, settings = { mode: 'mix', difficulty: 1, questionCount: ids.length }) {
      startSession(ids, settings);
    },
  };
}

init();
