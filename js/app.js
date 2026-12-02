/**
 * アプリの起動と画面遷移。
 * タイトル → トレーニング設定 → 問題（ステップ進行） → 結果 → 再挑戦／もう一度／タイトル
 */
import { DEFAULT_SETTINGS, LEARNING_CONTENTS_BY_GRADE } from './config.js';
import { loadQuestionBank } from './core/question-manager.js';
import {
  advanceQuestion, completeSession, createSession, getCurrentQuestion, isLastQuestion, recordQuestionResult,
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

/** 学習コースに合わせて背景色を切り替える（中学2年生以上は薄い水色。CSS の :root[data-course-theme]） */
function applyCourseTheme(grade = app.settings.grade) {
  document.documentElement.dataset.courseTheme = grade ?? DEFAULT_SETTINGS.grade;
}

function showTitle() {
  app.session = null;
  applyCourseTheme();
  app.screens.show('title', (el) => renderTitleScreen(el, {
    onTraining: showSetup,
    onHelp: () => openHelp(app.screens),
    warning: app.warning,
    grade: app.settings.grade,
    // 学習コースを変えたら、そのコースの学習内容の初期値・出題できるカテゴリすべてに戻す
    onGrade: (grade) => {
      app.settings = {
        ...app.settings, grade, learningContent: (LEARNING_CONTENTS_BY_GRADE[grade] ?? LEARNING_CONTENTS_BY_GRADE.all).default, categories: 'all',
      };
      showTitle();
      document.querySelector(`[data-course="${grade}"]`)?.focus({ preventScroll: true });
    },
  }));
}

function showSetup() {
  app.session = null;
  applyCourseTheme();
  app.screens.show('setup', (el) => renderSetupScreen(el, {
    bank: app.bank,
    settings: app.settings,
    onBack: showTitle,
    onStart: (settings) => {
      app.settings = settings;
      // 出題する問題（自動生成問題を含む）はここで確定し、セッションに保持する
      startSession(app.bank.buildSessionQuestions(settings), settings);
    },
  }));
}

function startSession(questions, settings, options = {}) {
  if (questions.length === 0) return;
  applyCourseTheme(settings.grade);
  app.session = createSession(settings, questions, options);
  showQuestion();
}

function showQuestion() {
  const session = app.session;
  const question = getCurrentQuestion(session);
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
    onRetry: (questions) => startSession(questions, session.settings, { isRetry: true, parentSessionId: session.id }),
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
    get bank() { return app.bank; },
    /** 固定問題のID、または問題オブジェクトを指定して出題する */
    startQuestions(list, settings = { ...app.settings, questionCount: list.length }) {
      startSession(list.map((x) => (typeof x === 'string' ? app.bank.getById(x) : x)), settings);
    },
    /** 設定から問題を確定して開始する（設定画面の「開始」と同じ処理。シードを指定すると再現できる） */
    startWithSettings(settings, seed) {
      const rngModule = import('./utils/random.js');
      return rngModule.then(({ createRng }) => {
        const s = { ...app.settings, ...settings };
        app.settings = s;
        startSession(app.bank.buildSessionQuestions(s, seed === undefined ? undefined : createRng(seed)), s);
        return app.session.questions;
      });
    },
  };
}

init();
