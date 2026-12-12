/**
 * アプリの起動と画面遷移。
 * タイトル → トレーニング設定 → 問題（ステップ進行） → 結果 → 再挑戦／もう一度／タイトル
 * タイトル → レッスン一覧 → レッスン（ページの進行） → レッスン完了 → 次のレッスン／おすすめのトレーニング設定／一覧
 * タイトル → パーフェクトチャレンジ（コース・難易度） → 5問 → チャレンジの結果 → もう一度／復習／学習記録
 * タイトル → 段位認定（認定コース） → 3・2・1・START! → 2分間のタイムアタック → 段位認定の結果 → 間違えた問題の確認
 * タイトル → パターン・クエスト（ワールド → ステージ → 敵の出現 → バトル → 結果 → ふりかえり）。ui/quest-flow.js
 * タイトル → 学習記録（まとめ・得意と苦手・チャレンジ・レッスン・学習履歴） → おすすめのレッスン・トレーニング
 * タイトル → 設定・データ管理（引継ぎコード・学習記録の削除・設定の初期化）
 * エンディング（Ver. 0.7.6）：クエストの WORLD 04・10 の攻略、チャレンジの最高称号で初めて自動で流す → 結果画面。
 *   一度見たら、タイトル画面の👑から見返せる（ending/endings.js・ui/ending-screen.js）
 *
 * 学習記録は storage/save-store.js が localStorage に保存する（画面から直接 localStorage は使わない）。
 * 完了したセッション・レッスン・チャレンジを、セッションのIDで一度だけ集計してから結果画面を表示する。
 *
 * 効果音（Ver. 0.5.1）：audio/sound-manager.js の soundManager。最初のユーザー操作で初期化し、ボタンの汎用の音は
 * installClickSounds（専用の音を鳴らした操作では鳴らさない）。開始・完了・達成の音は、この画面遷移の処理で鳴らす。
 */
import {
  APP_INFO, DATA_FILES, DEFAULT_SETTINGS, LEARNING_CONTENTS_BY_GRADE, MODES, PLAY_MODES, TITLE_COURSES,
} from './config.js';
import { loadQuestionBank } from './core/question-manager.js';
import {
  advanceQuestion, completeSession, createSession, getCurrentQuestion, isLastQuestion, recordQuestionResult, shouldPersistSession,
} from './core/session-manager.js';
import { QuestionRun } from './core/game-manager.js';
import { ScreenManager } from './ui/screen-manager.js';
import { renderTitleScreen } from './ui/title-screen.js';
import { renderSetupScreen } from './ui/setup-screen.js';
import { openHelp } from './ui/help-screen.js';
import { PlayScreen } from './ui/play-screen.js';
import { renderResultScreen } from './ui/result-screen.js';
import { renderLessonSelectScreen } from './ui/lesson-select-screen.js';
import { LessonScreen, lessonCode } from './ui/lesson-screen.js';
import { renderLessonResultScreen } from './ui/lesson-result-screen.js';
import {
  questionStates, renderChallengeProgress, renderChallengeResult, renderChallengeSetup,
} from './ui/challenge-screens.js';
import { renderRecordsScreen } from './ui/records-screen.js';
import { renderSettingsScreen } from './ui/settings-screen.js';
import {
  findLesson, lessonsForGrade, loadLessons, nextLessonFor,
} from './lessons/lesson-data.js';
import { createLessonSession } from './lessons/lesson-session.js';
import { summarizeProgress } from './lessons/lesson-progress.js';
import { buildRecommendedSettings } from './lessons/lesson-recommend.js';
import { SAVE_STATUS, SaveStore } from './storage/save-store.js';
import { createDefaultSaveData, defaultSettings } from './storage/save-schema.js';
import { decodeTransferCode, encodeTransferCode } from './storage/transfer-code.js';
import {
  isPerfectResult, questionRecord, recordLesson, recordSession,
} from './records/statistics.js';
import { recommendReview } from './records/review-recommend.js';
import {
  FAILURE_REASONS, buildChallengeQuestions, canStartChallenge, challengeKey, challengeSettings, coursesForGrade,
  createEligibility, loseEligibility, newAttempt, parseChallengeKey, recordChallengeAbandon, recordChallengeResult,
  recordChallengeStart, recordEligibilityLoss, signatureOf, titlesFor,
} from './challenge/challenge.js';
import { createUniqueId, h } from './utils/helpers.js';
import { installClickSounds, sfx, soundManager } from './audio/sound-manager.js';
import { configureSoundToggle } from './ui/sound-toggle.js';
import { DEFAULT_SOUND_SETTINGS, normalizeSoundSettings } from './audio/sound-settings.js';
import { attachDeveloperTrigger } from './developer/developer-trigger.js';
import { rankCoursesForGrade } from './rank/rank-config.js';
import { generateRankQuestion } from './rank/rank-question-generator.js';
import {
  RANK_STATUS, abandonRank, createRankSession, prepareFirstQuestion, summarizeRank,
} from './rank/rank-session.js';
import {
  recordRankAbandon, recordRankResult, recordRankStart,
} from './rank/rank-records.js';
import { renderRankSetup } from './ui/rank-setup-screen.js';
import { RankPlayScreen, UNTIMED_TIMING } from './ui/rank-play-screen.js';
import { renderRankResult } from './ui/rank-result-screen.js';
import { QUEST_DATA_FILES } from './quest/quest-config.js';
import { createQuestCatalog } from './quest/quest-catalog.js';
import { recordQuestAbandon } from './quest/quest-records.js';
import { createQuestFlow } from './ui/quest-flow.js';
import { withoutMarkCellsStep } from './core/step-filter.js';
import {
  endingItems, findEnding, hasTopChallengeTitle, isEndingSeen, markEndingSeen, seenEndings,
} from './ending/endings.js';
import { openEndingPicker, playEnding } from './ui/ending-screen.js';
import { isLabAvailable } from './lab/lab-config.js';
import { getExperiment } from './lab/lab-registry.js';
import { createLabSession } from './lab/lab-session.js';
import { normalizeLabPreset } from './lab/lab-preset.js';
import { renderLabSelect } from './ui/lab-select-screen.js';
import { LabPlayScreen } from './ui/lab-play-screen.js';
import { LabThemeScreen } from './ui/lab-theme-screen.js';
import { getTheme, nextTheme, THEME_CHAPTERS } from './lab/themes/theme-data.js';
import { createThemeSession } from './lab/themes/theme-session.js';
import { validateThemes } from './lab/themes/theme-validator.js';
import { createRng, randomSeed } from './utils/random.js';
import { DEFAULT_PRACTICE_SETTINGS, isAdvancedAvailable } from './advanced/advanced-config.js';
import { generatePracticeSet } from './advanced/generators/pc-generator.js';
import { createPracticeSession, summarizeSession } from './advanced/advanced-session.js';
import { findPcLesson, lessonsForGrade as pcLessonsForGrade } from './advanced/lessons/pc-lesson-registry.js';
import {
  renderAdvancedMenu, renderPcLessonSelect, renderPcMenu, renderPcResult, renderPcSetup,
} from './ui/advanced/pc-screens.js';
import { PcPracticeScreen } from './ui/advanced/pc-practice-screen.js';
import { PcLessonScreen, renderPcLessonComplete } from './ui/advanced/pc-lesson-screen.js';
import { defaultExamSettings } from './advanced/exam/exam-config.js';
import { normalizeExamSettings, pickExamQuestions } from './advanced/exam/exam-question-manager.js';
import { findExamQuestion } from './advanced/exam/exam-question-registry.js';
import {
  createExamSession, finishSession as finishExamSession, retryTargets as examRetryTargets, sessionQuestionIds, summarize as summarizeExam,
} from './advanced/exam/exam-session.js';
import { renderExamResult, renderExamSetup } from './ui/advanced/exam-screens.js';
import { ExamPlayScreen } from './ui/advanced/exam-play-screen.js';

const app = {
  bank: null,
  settings: { ...DEFAULT_SETTINGS },
  session: null,
  screens: null,
  warning: null,
  // 第4段階：レッスン（データ・受講中のレッスン）
  lessons: null,
  lessonSession: null,
  // レッスン・学習記録から開いたおすすめのトレーニング設定（一時的な設定。通常の直前の設定 app.settings は上書きしない）
  trainingDraft: null,
  // 第5段階：保存・パーフェクトチャレンジ
  store: null,
  challengeData: null,
  titles: [],
  challengeSelection: {},
  lastChallengeSignatures: {},
  // 第6-A段階：段位認定（選んでいる認定コース・プレイ中の画面）
  rankSelection: null,
  rankPlay: null,
  // 第6-B段階：パターン・クエスト（ワールド・ステージ・敵のデータと画面遷移）
  questCatalog: null,
  quest: null,
};

const BUSY_MESSAGE = '別のタブでパターン・ビルダーのチャレンジが使用されています。1つのタブでプレイしてください。';
const RANK_BUSY_MESSAGE = '別のタブでパターン・ビルダーのチャレンジ・段位認定が使用されています。1つのタブでプレイしてください。';

async function getJson(path) {
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`データを読み込めませんでした: ${path}`);
  return response.json();
}

async function init() {
  const root = document.getElementById('app');
  app.screens = new ScreenManager(root);
  // 効果音：ページを開いただけでは鳴らさない（最初のタップ・キー操作で AudioContext を作る）
  soundManager.initialize();
  installClickSounds();
  configureSoundToggle({ change: (patch, o) => changeSound(patch, o) });
  try {
    const { bank, errors } = await loadQuestionBank();
    app.bank = bank;
    if (errors.length > 0) app.warning = '一部の問題データに誤りがあったため、その問題は出題しません。';
    // レッスンのデータ（レッスン専用の問題は、トレーニングの出題候補とは別に持つ）
    try {
      app.lessons = await loadLessons();
    } catch (lessonError) {
      console.error(lessonError);
      app.lessons = null;
    }
    const [courses, titles] = await Promise.all([getJson(DATA_FILES.challengeCourses), getJson(DATA_FILES.challengeTitles)]);
    app.challengeData = courses;
    app.titles = titlesFor(titles);
    // パターン・クエストのデータ（読み込めなくても、ほかのモードは使えるようにする）
    try {
      const [worlds, stages, enemies] = await Promise.all([
        getJson(QUEST_DATA_FILES.worlds), getJson(QUEST_DATA_FILES.stages), getJson(QUEST_DATA_FILES.enemies),
      ]);
      app.questCatalog = createQuestCatalog(worlds, stages, enemies);
      if (app.questCatalog.errors.length) console.warn('quest data:', app.questCatalog.errors);
    } catch (questError) {
      console.error(questError);
      app.questCatalog = null;
    }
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
  // 保存した学習記録・設定を読み込む
  app.store = new SaveStore({ validateOptions: validateOptions() });
  app.store.load();
  applySavedSettings(app.store.data);
  // 別のタブで効果音の設定を変えたときも反映する（音は鳴らさない）
  app.store.subscribe((d) => soundManager.applySettings(d.settings?.sound));
  // 前回、途中で終わったチャレンジ（再読み込み・タブを閉じた）は、中断として一度だけ集計する。
  // 別のタブで進行中のチャレンジは中断にしない
  const active = app.store.data.activeChallenge;
  if (active && !(await app.store.isChallengeActiveElsewhere(active))) {
    await app.store.update((d) => recordChallengeAbandon(d, active.attemptId, active.challengeKey));
  }
  // 段位認定も同じ（再読み込み・タブを閉じた挑戦は、中断として一度だけ数える）
  const activeRank = app.store.data.activeRank;
  if (activeRank && !(await app.store.isChallengeActiveElsewhere(activeRank))) {
    await app.store.update((d) => recordRankAbandon(d, activeRank.attemptId, activeRank.course));
  }
  // パターン・クエストも同じ（途中で終わった挑戦は、途中終了として一度だけ数える。クリア・スターは変えない）
  const activeQuest = app.store.data.activeQuest;
  if (activeQuest && !(await app.store.isChallengeActiveElsewhere(activeQuest))) {
    await app.store.update((d) => recordQuestAbandon(d, activeQuest.attemptId, activeQuest.stageId));
  }
  if (app.questCatalog) app.quest = createQuestFlow(questContext());
  showTitle();
  // 初めて起動したときだけ、学習コース（学年）をたずねる（保存データが壊れていたときは初回ではないのでたずねない）
  if (app.store.data.settings?.gradeConfirmed === false && app.store.status !== SAVE_STATUS.CORRUPT) askGradeOnFirstLaunch();
}

/** 初回起動：「あなたは何年生？」で学習コースを選ぶ（選ぶまで閉じられない。選んだら次回からは出さない） */
function askGradeOnFirstLaunch() {
  app.screens.openModal({
    title: 'あなたは何年生？',
    className: 'modal--grade-choice',
    dismissible: false,
    body: h('div', { class: 'grade-choice' },
      h('p', { class: 'modal__message' }, '学習するコースを選んでね。あとからタイトル画面で変えられます。'),
      h('div', { class: 'grade-choice__options' }, TITLE_COURSES.map((c) => h('button', {
        type: 'button',
        class: 'btn btn--primary btn--wide grade-choice__option',
        dataset: { gradeChoice: c.id, sfx: 'confirm' },
        onClick: () => {
          app.screens.closeAllModals();
          changeGrade(c.id, { confirmed: true });
        },
      }, `${c.label}（${c.subtitle}）`)))),
  });
}

/** 学習コースを変える。そのコースの学習内容の初期値・出題できるカテゴリすべてに戻して、タイトル画面を出し直す */
function changeGrade(grade, o = {}) {
  app.settings = {
    ...app.settings, grade, learningContent: (LEARNING_CONTENTS_BY_GRADE[grade] ?? LEARNING_CONTENTS_BY_GRADE.all).default, categories: 'all',
  };
  saveSettings({ gradeConfirmed: o.confirmed });
  showTitle();
  document.querySelector(`[data-course="${grade}"]`)?.focus({ preventScroll: true });
}

/** パターン・クエストの画面遷移に渡す、アプリの機能 */
function questContext() {
  return {
    screens: app.screens,
    store: app.store,
    bank: app.bank,
    catalog: app.questCatalog,
    grade: () => app.settings.grade,
    lessons: () => (app.lessons ? lessonsForGrade(app.lessons, app.settings.grade) : []),
    showTitle,
    startLesson: (id) => startLesson(id),
    isEndingSeen: (id) => isEndingSeen(app.store.data, id),
    playEnding: (id, onDone) => startEnding(id, onDone),
    applyCourseTheme: () => {
      app.session = null;
      app.trainingDraft = null;
      applyCourseTheme();
    },
    openQuestHelp: () => openHelp(app.screens, { startAt: 'quest' }),
    isBusyElsewhere: isTimedPlayElsewhere,
    startHeartbeat,
    stopHeartbeat,
    setPlay: (screen, run) => {
      app.play = screen;
      app.run = run;
    },
  };
}

function validateOptions() {
  return { titleIds: app.titles.map((t) => t.id), lessonIds: app.lessons?.lessons.map((l) => l.id) };
}

function applySavedSettings(data) {
  const grade = data.settings?.selectedGrade ?? DEFAULT_SETTINGS.grade;
  app.settings = { ...DEFAULT_SETTINGS, ...(data.settings?.training ?? {}), grade };
  app.challengeSelection = { ...(data.settings?.challenge ?? {}) };
  // 効果音の設定（古い記録には無いので初期値）。反映するだけで、音は鳴らさない（引継ぎで ON になっても突然鳴らさない）
  soundManager.applySettings(data.settings?.sound);
}

/**
 * 効果音の設定を変えて保存する。保存できない環境でも、このプレイ中はメモリ上の設定で続ける。
 * @param {{enabled?:boolean, volume?:number}} patch
 * @param {object} [o] { confirmSound: OFF→ON のときに確認の音を1回鳴らす }
 */
function changeSound(patch, o = {}) {
  const before = soundManager.getSettings();
  const next = soundManager.applySettings({ ...before, ...patch });
  if (o.confirmSound && !before.enabled && next.enabled) {
    soundManager.unlock();
    sfx('confirm');
  }
  app.store?.update((d) => { d.settings.sound = { ...next }; });
  return next;
}

/** 設定を保存する（学習コース・トレーニングの設定・チャレンジのコースと難易度） */
function saveSettings(o = {}) {
  return app.store?.update((d) => {
    d.settings.selectedGrade = app.settings.grade;
    if (o.gradeConfirmed) d.settings.gradeConfirmed = true;
    d.settings.training = { ...app.settings };
    d.settings.challenge = { ...app.challengeSelection };
  });
}

function saveWarning() {
  return app.store?.describe().message ?? null;
}

/** 学習コースに合わせて背景色を切り替える（中学2年生以上は薄い水色。CSS の :root[data-course-theme]） */
function applyCourseTheme(grade = app.settings.grade) {
  document.documentElement.dataset.courseTheme = grade ?? DEFAULT_SETTINGS.grade;
}

function showTitle() {
  app.session = null;
  app.lessonSession = null;
  app.trainingDraft = null;
  applyCourseTheme();
  app.screens.show('title', (el) => {
    renderTitleScreen(el, {
      onTraining: () => showSetup(),
      onLessons: showLessonList,
      onChallenge: showChallengeSetup,
      onRecords: () => showRecords(),
      onSettings: showSettings,
      lessonsAvailable: Boolean(app.lessons?.lessons.length),
      onHelp: () => openHelp(app.screens),
      warning: app.warning,
      saveWarning: saveWarning(),
      grade: app.settings.grade,
      onRank: showRankSetup,
      onQuest: app.quest ? () => app.quest.showWorlds() : null,
      // 確率実験室（Ver. 0.8.3 から小学6年生以上・中学2年生以上の両方。LAB_GRADES）
      onLab: isLabAvailable(app.settings.grade) ? showLabSelect : null,
      // 発展学習（Ver. 0.9.0。小学6年生以上・中学2年生以上の両方）
      onAdvanced: isAdvancedAvailable(app.settings.grade) ? showAdvancedMenu : null,
      // 一度でも見たエンディングがあれば👑を出す（押すと見返すエンディングを選ぶ）
      onEnding: seenEndings(app.store.data).length ? openEndings : null,
      // 学習コースを変えたら、そのコースの学習内容の初期値・出題できるカテゴリすべてに戻す
      onGrade: (grade) => changeGrade(grade),
    });
    // 著作権表示を7回続けてタップすると開発者確認画面（タイトル画面を離れると、数えた回数は破棄する）
    const credit = el.querySelector('[data-credit]');
    return credit ? attachDeveloperTrigger(credit, openDeveloper) : undefined;
  });
}

// ------------------------------------------------------------------ エンディング（Ver. 0.7.6）
/**
 * エンディングを流す。流し始めたときに見たことを記録する（途中で再読み込みしても👑は出る）。
 * @param {string} id エンディングID
 * @param {function} [onDone] 終わった・スキップしたあとに呼ぶ（既定はタイトル画面）
 * @param {object} [o] { record: false なら記録しない（開発者確認） }
 */
function startEnding(id, onDone = showTitle, o = {}) {
  const ending = findEnding(id);
  const items = ending ? endingItems(ending, { catalog: app.questCatalog, titles: app.titles }) : [];
  if (!ending || !items.length) {
    onDone();
    return;
  }
  if (o.record !== false && app.store) app.store.update((d) => markEndingSeen(d, id));
  app.ending = playEnding({ ending, items, onDone: () => { app.ending = null; onDone(); } });
}

function openEndings() {
  const endings = seenEndings(app.store.data);
  if (endings.length === 1) {
    startEnding(endings[0].id, showTitle);
    return;
  }
  openEndingPicker(app.screens, { endings, onPlay: (id) => startEnding(id, showTitle) });
}

// ------------------------------------------------------------------ 発展学習（第8-A段階 Ver. 0.9.0）
/**
 * 発展学習メニュー → 計算で求めよう！（チュートリアル・問題演習）。結果・受講状況は保存しない
 * （学習記録・学習履歴・称号・レッスンのクリア状況・保存データ形式は変えない。app.pc はメモリ上だけ）。
 */
function pcState() {
  if (!app.pc) app.pc = { settings: { ...DEFAULT_PRACTICE_SETTINGS }, session: null, screen: null, lesson: null };
  return app.pc;
}

function leavePcScreen() {
  const st = pcState();
  st.screen?.destroy?.();
  st.screen = null;
  st.lesson?.destroy?.();
  st.lesson = null;
}

function advHelp() { openHelp(app.screens, { startAt: 'advanced' }); }

function showAdvancedMenu() {
  leavePcScreen();
  applyCourseTheme();
  app.screens.show('advanced-menu', (el) => renderAdvancedMenu(el, {
    onBack: showTitle, onPc: showPcMenu, onExam: () => showExamSetup(), onHelp: advHelp,
  }));
}

function showPcMenu() {
  leavePcScreen();
  applyCourseTheme();
  app.screens.show('pc-menu', (el) => renderPcMenu(el, {
    onBack: showAdvancedMenu, onTutorial: showPcLessons, onPractice: () => showPcSetup(), onHelp: advHelp,
  }));
}

function showPcLessons() {
  leavePcScreen();
  applyCourseTheme();
  app.screens.show('pc-lessons', (el) => renderPcLessonSelect(el, {
    lessons: pcLessonsForGrade(app.settings.grade), onSelect: (id) => startPcLesson(id), onBack: showPcMenu, onHelp: advHelp,
  }));
}

/** チュートリアルを始める。o.startPage でページを指定できる（開発者確認のプレビュー） */
function startPcLesson(id, o = {}) {
  const lesson = findPcLesson(id);
  if (!lesson) return null;
  leavePcScreen();
  const exit = o.onExit ?? showPcLessons;
  app.screens.show('pc-lesson', (el) => {
    const screen = new PcLessonScreen(el, {
      lesson,
      screens: app.screens,
      startPage: o.startPage,
      onExit: exit,
      onHelp: advHelp,
      onComplete: () => showPcLessonComplete(lesson, exit),
    });
    pcState().lesson = screen;
    return () => { screen.destroy(); if (pcState().lesson === screen) pcState().lesson = null; };
  });
  return pcState().lesson;
}

function showPcLessonComplete(lesson, onList = showPcLessons) {
  leavePcScreen();
  sfx('lessonComplete');
  const list = pcLessonsForGrade(app.settings.grade);
  const next = list[list.findIndex((l) => l.id === lesson.id) + 1] ?? null;
  app.screens.show('pc-lesson-complete', (el) => renderPcLessonComplete(el, {
    lesson,
    onNext: next ? () => startPcLesson(next.id) : null,
    onAgain: () => startPcLesson(lesson.id),
    onList,
    onPractice: () => showPcSetup({ ...pcState().settings, categories: [lesson.practiceCategory] }),
  }));
}

function showPcSetup(draft = null) {
  leavePcScreen();
  applyCourseTheme();
  const st = pcState();
  app.screens.show('pc-setup', (el) => renderPcSetup(el, {
    settings: draft ?? st.settings,
    grade: app.settings.grade,
    onBack: showPcMenu,
    onHelp: advHelp,
    onStart: (s) => startPcPractice(s),
  }));
}

/**
 * 問題演習を始める。
 * @param {object} settings { questionCount, mode, difficulty, categories }
 * @param {object} [o] { seed, questions（解き直し・開発者確認：作り直さずにこの問題を使う）, retryOf, developer, onExit }
 */
async function startPcPractice(settings, o = {}) {
  const st = pcState();
  if (!o.developer && !o.retryOf) st.settings = { ...settings };
  let questions = o.questions;
  if (!questions) {
    const res = generatePracticeSet({ ...settings, grade: app.settings.grade, seed: o.seed ?? randomSeed() });
    if (res.shortage) {
      if (!res.questions.length) {
        await app.screens.confirm({ title: '問題を作れませんでした', message: res.message, okLabel: 'OK', cancelLabel: 'とじる' });
        return null;
      }
      const ok = await app.screens.confirm({ title: '問題が足りません', message: `${res.message}`, okLabel: `${res.questions.length}問で始める`, cancelLabel: '設定にもどる' });
      if (!ok) return null;
    }
    questions = res.questions;
  }
  leavePcScreen();
  const session = createPracticeSession({
    questions, settings, grade: app.settings.grade, retryOf: o.retryOf ?? null,
  });
  st.session = session;
  sfx('start');
  const exit = o.onExit ?? (() => showPcSetup());
  app.screens.show('pc-practice', (el) => {
    const screen = new PcPracticeScreen(el, {
      session,
      screens: app.screens,
      developer: Boolean(o.developer),
      onHelp: advHelp,
      onQuit: async () => {
        const ok = await app.screens.confirm({
          title: '演習を終了しますか？', message: '発展学習の結果は保存されません。', okLabel: '終了する', cancelLabel: 'つづける', okSfx: 'cancel',
        });
        if (ok) exit();
      },
      onFinish: () => showPcResult(session, settings, exit),
    });
    st.screen = screen;
    return () => { screen.destroy(); if (st.screen === screen) st.screen = null; };
  });
  return session;
}

function showPcResult(session, settings, exit) {
  leavePcScreen();
  const summary = summarizeSession(session);
  sfx('trainingComplete');
  app.screens.show('pc-result', (el) => renderPcResult(el, {
    session,
    summary,
    onRetry: (questions) => startPcPractice(settings, { questions, retryOf: session.id, onExit: exit }),
    onAgain: () => startPcPractice(settings, { onExit: exit }),
    onSetup: () => showPcSetup(),
    onMenu: showAdvancedMenu,
  }));
}

// ------------------------------------------------------------------ 入試チャレンジ（第8-B段階 Ver. 0.9.1）
/**
 * 発展学習メニュー → 入試チャレンジの設定 → 演習（大問ごと） → 結果。結果・設定は保存しない
 * （学習記録・学習履歴・称号・実績・保存データ形式・引き継ぎコードは変えない。app.pc.exam はメモリ上だけ）。
 */
function examState() {
  const st = pcState();
  if (!st.exam) st.exam = { settings: null, session: null };
  return st.exam;
}

function showExamSetup(draft = null) {
  leavePcScreen();
  applyCourseTheme();
  const ex = examState();
  const grade = app.settings.grade;
  app.screens.show('exam-setup', (el) => renderExamSetup(el, {
    settings: draft ?? ex.settings ?? defaultExamSettings(grade),
    grade,
    onBack: showAdvancedMenu,
    onHelp: advHelp,
    onStart: (s) => startExamChallenge(s),
  }));
}

/** 関連するレッスン（いまの学習コースで受けられるものだけ） */
function examLessonInfo(id) {
  const grade = app.settings.grade;
  if (String(id).startsWith('PC-')) {
    const l = pcLessonsForGrade(grade).find((x) => x.id === id);
    return l ? { id, code: l.id, title: l.title } : null;
  }
  const l = app.lessons ? lessonsForGrade(app.lessons, grade).find((x) => x.id === id) : null;
  return l ? { id, code: lessonCode(l), title: l.title } : null;
}

async function openExamLesson(id) {
  const ok = await app.screens.confirm({
    title: 'レッスンを開きますか？', message: '入試チャレンジを終了して、レッスンに移動します（入試チャレンジの結果は保存されません）。', okLabel: 'レッスンへ', cancelLabel: 'もどる',
  });
  if (!ok) return;
  if (String(id).startsWith('PC-')) startPcLesson(id, { onExit: () => showExamSetup() });
  else {
    leavePcScreen();
    startLesson(id);
  }
}

/**
 * 入試チャレンジを始める。
 * @param {object} settings 設定（exam-config.js の defaultExamSettings の形）
 * @param {object} [o] { seed, questions（解き直し・同じ問題・開発者確認）, excludeIds（同じ設定で別の問題）, retryOf, developer, startPart, onExit }
 */
async function startExamChallenge(settings, o = {}) {
  const ex = examState();
  const grade = app.settings.grade;
  const s = normalizeExamSettings(settings, grade);
  if (!o.developer && !o.retryOf) ex.settings = { ...s };
  const seed = o.seed ?? randomSeed();
  let questions = o.questions?.map((x) => (typeof x === 'string' ? findExamQuestion(x) : x)).filter(Boolean);
  if (!questions) {
    const res = pickExamQuestions(s, grade, { seed, excludeIds: o.excludeIds ?? [] });
    if (!res.questions.length) {
      await app.screens.confirm({
        title: '問題がありません', message: 'この設定に合う問題がありません。設定を変えてみよう。', okLabel: 'OK', cancelLabel: 'とじる',
      });
      return null;
    }
    if (res.shortage) {
      const ok = await app.screens.confirm({
        title: '問題が足りません',
        message: `この設定で出題できる問題は${res.available}問です（ほかの条件の問題で補いません）。${res.questions.length}問で始めますか？`,
        okLabel: `${res.questions.length}問で始める`,
        cancelLabel: '設定にもどる',
      });
      if (!ok) return null;
    }
    questions = res.questions;
  }
  leavePcScreen();
  const session = createExamSession({
    questions, settings: s, grade, seed, retryOf: o.retryOf ?? null, developer: Boolean(o.developer),
  });
  ex.session = session;
  sfx('start');
  const exit = o.onExit ?? (() => showExamSetup());
  app.screens.show('exam-play', (el) => {
    const screen = new ExamPlayScreen(el, {
      session,
      screens: app.screens,
      developer: Boolean(o.developer),
      startPart: o.startPart,
      onHelp: advHelp,
      lessonInfo: examLessonInfo,
      onOpenLesson: o.developer ? null : (id) => openExamLesson(id),
      onQuit: async () => {
        const ok = await app.screens.confirm({
          title: '入試チャレンジを終了しますか？', message: '発展学習の結果は保存されません。', okLabel: '終了する', cancelLabel: 'つづける', okSfx: 'cancel',
        });
        if (ok) exit();
      },
      onFinish: () => showExamResult(session, exit),
    });
    pcState().screen = screen;
    return () => { screen.destroy(); if (pcState().screen === screen) pcState().screen = null; };
  });
  return session;
}

function showExamResult(session, exit) {
  leavePcScreen();
  finishExamSession(session);
  const summary = summarizeExam(session);
  const retry = examRetryTargets(session);
  sfx('trainingComplete');
  const again = (extra) => startExamChallenge(session.settings, { onExit: exit, developer: session.developer, ...extra });
  app.screens.show('exam-result', (el) => renderExamResult(el, {
    session,
    summary,
    retryCount: retry.length,
    onRetry: () => again({ questions: retry, retryOf: session.id }),
    onSame: () => again({ questions: session.questions.map((qe) => qe.question), retryOf: session.id }),
    onOther: () => again({ excludeIds: sessionQuestionIds(session), retryOf: session.developer ? session.id : null }),
    onSetup: () => showExamSetup(),
    onMenu: showAdvancedMenu,
  }));
}

// ------------------------------------------------------------------ 確率実験室（Ver. 0.8.0・全6実験と比較実験は Ver. 0.8.1・テーマ実験は Ver. 0.8.2）
/**
 * 確率実験室の実験選択画面。上のタブで自由実験・テーマ実験（Ver. 0.8.2）を切り替える（初期は自由実験。選んだタブは
 * 確率実験室の中でだけ覚える。保存しない）。実験結果は保存しない（学習記録・学習履歴・学習時間にも加えない）。
 * @param {'free'|'theme'} [mode]
 */
function showLabSelect(mode = app.labMode ?? 'free') {
  app.lab = null;
  app.labTheme = null;
  app.labMode = mode === 'theme' ? 'theme' : 'free';
  applyCourseTheme();
  app.screens.show('lab-select', (el) => {
    renderLabSelect(el, {
      mode: app.labMode,
      onMode: (m) => showLabSelect(m),
      onBack: () => { app.labMode = 'free'; showTitle(); },
      onSelect: (id) => startLab(id),
      onSelectTheme: (id) => startTheme(id),
      onHelp: () => openHelp(app.screens, { startAt: 'lab' }),
    });
  });
}

/**
 * テーマ実験（第7-C段階 Ver. 0.8.2）を始める。テーマの定義を確かめ、問題があれば開始しない（null を返す）。
 * 実験は既存の自由実験・比較実験のセッション（乱数は開くたびに新しいシード。seed を指定すると再現できる）。
 * @param {string} id テーマID
 * @param {object} [o] { seed, developer: { phase: 'intro'|'experiment'|'discovery'|'quiz'|'complete', trials }（開発者確認のプレビュー）, onExit }
 */
function startTheme(id, o = {}) {
  const theme = getTheme(id);
  if (!theme) return null;
  const check = validateThemes({ themes: [theme], chapters: THEME_CHAPTERS.filter((c) => c.id === theme.chapterId), lessonIds: app.lessons?.lessons?.map((l) => l.id) });
  if (check.errors.length) {
    console.warn('[pattern-builder] テーマ実験の定義が正しくありません', check.errors);
    return null;
  }
  let sub = 0;
  const rngFactory = () => {
    sub += 1;
    const s = o.seed === undefined ? randomSeed() : ((o.seed + sub * 0x9E3779B1) >>> 0);
    return { seed: s, rng: createRng(s) };
  };
  const ts = createThemeSession(theme, { rngFactory });
  // 開発者確認：途中の画面から確認する（テスト用の実験結果を入れ、通常の実験結果とは区別する）
  const dev = o.developer;
  if (dev) {
    ts.developer = true;
    if (dev.phase !== 'intro') ts.startExperiment(false);
    if (['discovery', 'quiz', 'complete'].includes(dev.phase)) {
      for (const step of ts.steps) {
        const sessions = step.kind === 'comparison' ? step.comparison.sides : [step.session];
        if (step.kind === 'comparison') step.comparison.run(dev.trials ?? 100);
        else step.session.run(dev.trials ?? 100);
        for (const s of sessions) s.synthetic = true;
      }
      ts.goDiscovery();
      if (dev.phase === 'complete') ts.complete();
    }
  }
  const exit = o.onExit ?? (() => showLabSelect('theme'));
  const lessonTitle = (lessonId) => {
    const lesson = findLesson(app.lessons, lessonId);
    return lesson ? `${lessonCode(lesson)} ${lesson.title}` : lessonId;
  };
  app.labMode = 'theme';
  app.screens.show('lab-theme', (el) => {
    const screen = new LabThemeScreen(el, {
      screens: app.screens,
      themeSession: ts,
      rngFactory,
      hasNext: Boolean(nextTheme(id)),
      lessonTitle,
      // いまの学習コースで受けられるレッスンだけを案内する（小学6年生以上では確率のレッスンは出さない）
      lessonAvailable: (lessonId) => courseLessons().some((l) => l.id === lessonId),
      onExit: exit,
      onNext: () => { const next = nextTheme(id); if (next) startTheme(next.id); },
      onRestart: () => startTheme(id),
      onFreeLab: (preset) => startLab(preset.labId, { preset, onBack: () => showLabSelect('free') }),
      // 関連レッスン：通常のレッスンを開く（テーマを体験しただけでクリアにはしない。受講の記録は通常のレッスンのルール）
      onLesson: (lessonId) => startLesson(lessonId),
      onHelp: () => openHelp(app.screens, { startAt: 'lab' }),
      onActiveLab: (lab) => { app.lab = lab; },
    });
    app.labTheme = screen;
    if (dev?.phase === 'quiz') screen.root.querySelector('[data-theme-quiz]')?.scrollIntoView?.();
    return () => {
      screen.dispose();
      if (app.labTheme === screen) app.labTheme = null;
      app.lab = null;
    };
  });
  return app.labTheme;
}

/**
 * 実験画面を開く。乱数は画面を開いたときに1回だけ初期化する（実験ボタンのたびにシードを作り直さない）。
 * @param {string} id 実験ID
 * @param {object} [o] { seed: 再現用のシード（開発者確認・テスト）, config, onBack,
 *   preset: 外部の設定データ（第7-C段階のテーマ実験の準備。lab-preset.js の normalizeLabPreset で確かめる） }
 */
function startLab(id, o = {}) {
  const experiment = getExperiment(id);
  if (!experiment) return null;
  let preset = null;
  if (o.preset) {
    const r = normalizeLabPreset({ ...o.preset, labId: id });
    if (!r.preset) {
      console.warn('[pattern-builder] 確率実験室の設定データが正しくありません', r.errors);
      return null;
    }
    preset = r.preset;
  }
  const seed = o.seed ?? randomSeed();
  const session = createLabSession(experiment, { config: preset?.config ?? o.config, rng: createRng(seed), seed });
  // 比較実験の実験A・Bは、それぞれ別の乱数（シードを指定したときは、そこから決まるシード）
  let sub = 0;
  const rngFactory = () => {
    sub += 1;
    const s = o.seed === undefined ? randomSeed() : ((o.seed + sub * 0x9E3779B1) >>> 0);
    return { seed: s, rng: createRng(s) };
  };
  // 開発者確認：テスト用の結果を入れてから開く（session.synthetic で通常の実験結果と区別する）
  o.prepare?.(session);
  app.screens.show('lab-play', (el) => {
    app.lab = new LabPlayScreen(el, {
      screens: app.screens,
      session,
      preset,
      rngFactory,
      onBack: o.onBack ?? showLabSelect,
      onHelp: () => openHelp(app.screens, { startAt: 'lab' }),
    });
    const screen = app.lab;
    return () => {
      screen.dispose();
      if (app.lab === screen) app.lab = null;
    };
  });
  return app.lab;
}

// ------------------------------------------------------------------ 開発者確認画面
/**
 * 開発者確認画面（問題・テンプレート・レッスンの確認と検証）。モジュールとスタイルは初めて開くときに読み込む。
 * 学習記録の保存（app.store）は渡さない。開いた状態は保存せず、再読み込みすると通常のタイトル画面から始まる。
 */
async function openDeveloper() {
  try {
    if (!document.querySelector('link[data-developer-css]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'css/developer.css';
      link.dataset.developerCss = '';
      document.head.append(link);
    }
    const { openDeveloperScreen } = await import('./developer/developer-manager.js');
    app.developer = openDeveloperScreen({
      screens: app.screens,
      bank: app.bank,
      lessons: app.lessons,
      // パターン・クエスト：開発者モードのプレイは記録しない（quest-flow の developer）
      quest: app.quest,
      questCatalog: app.questCatalog,
      // エンディングのプレビュー（見たことは記録しない）
      playEnding: (id, onDone) => startEnding(id, onDone, { record: false }),
      // 確率実験室：シードを指定して通常の実験画面を開く（保存しない）
      startLab: (id, o) => startLab(id, o),
      // テーマ実験（Ver. 0.8.2）：テーマを途中の画面から確認する（開発者のテスト用データ。保存しない）
      startTheme: (id, o) => startTheme(id, o),
      // 発展学習（Ver. 0.9.0）：問題を指定して演習・レッスンのプレビューを開く（もともと保存しない）
      startPcPractice: (questions, settings) => startPcPractice(settings, { questions, developer: true, onExit: () => openDeveloper() }),
      startPcLesson: (id, o) => startPcLesson(id, { ...o, onExit: () => openDeveloper() }),
      // 入試チャレンジ（Ver. 0.9.1）：問題を指定して、学習・実戦モード・小問を選んで試す（保存しない）
      startExam: (ids, o = {}) => startExamChallenge({ ...defaultExamSettings(app.settings.grade), mode: o.mode ?? 'learning', questionCount: ids.length }, {
        questions: ids, developer: true, startPart: o.startPart, onExit: () => openDeveloper(),
      }),
      grade: () => app.settings.grade,
      lessonIds: () => app.lessons?.lessons?.map((l) => l.id) ?? [],
      version: APP_INFO.version,
      onExit: () => {
        app.developer = null;
        showTitle();
      },
    });
  } catch (error) {
    console.error('[pattern-builder] 開発者確認画面を開けませんでした', error);
  }
}

/**
 * トレーニング設定画面。draft（レッスン・学習記録から開いたおすすめ設定）があるときは、その設定を表示する。
 * おすすめ設定は一時的な設定なので、開始しても通常のトレーニングの直前の設定（app.settings）は上書きしない。
 */
function showSetup(draft = null) {
  app.session = null;
  applyCourseTheme();
  app.screens.show('setup', (el) => renderSetupScreen(el, {
    bank: app.bank,
    settings: draft?.settings ?? app.settings,
    notice: draft?.notice ?? null,
    onBack: draft ? (draft.onBack ?? showLessonList) : showTitle,
    onStart: (settings) => {
      if (draft) draft.settings = settings;
      else {
        app.settings = settings;
        saveSettings();
      }
      // 出題する問題（自動生成問題を含む）はここで確定し、セッションに保持する
      startSession(app.bank.buildSessionQuestions(settings), settings);
    },
  }));
}

// ------------------------------------------------------------------ レッスン
function courseLessons() {
  return app.lessons ? lessonsForGrade(app.lessons, app.settings.grade) : [];
}

function showLessonList() {
  if (!app.lessons) return;
  app.session = null;
  app.lessonSession = null;
  app.trainingDraft = null;
  applyCourseTheme();
  app.screens.show('lessons', (el) => renderLessonSelectScreen(el, {
    catalog: app.lessons,
    grade: app.settings.grade,
    progress: app.store.data.lessonProgress,
    onBack: showTitle,
    onStart: (lessonId) => startLesson(lessonId),
  }));
}

function startLesson(lessonId) {
  const lesson = findLesson(app.lessons, lessonId);
  if (!lesson) return;
  app.session = null;
  app.trainingDraft = null;
  const session = createLessonSession(lesson);
  session.id = createUniqueId('lesson');
  sfx('start');
  app.lessonSession = session;
  app.screens.show('lesson', (el) => {
    const screen = new LessonScreen(el, {
      lesson,
      catalog: app.lessons,
      session,
      screens: app.screens,
      onExit: showLessonList,
      onFinish: async (outcome) => {
        // 最後まで受講したときだけ記録する（途中でやめたときは記録しない。クリア済みの記録は消さない）
        if (session.recordLessonProgress === false) return;
        await app.store.update((d) => recordLesson(d, {
          sessionId: session.id,
          lessonId: lesson.id,
          grade: app.settings.grade,
          label: `${lessonCode(lesson)} ${lesson.title}`,
          cleared: outcome.cleared,
          practiceSolved: outcome.solved,
          practiceTotal: outcome.total,
          completedAt: session.completedAt ?? Date.now(),
          elapsedMs: (session.completedAt ?? Date.now()) - session.startedAt,
        }));
        showLessonResult(lesson, outcome);
      },
    });
    app.lessonScreen = screen;
    return () => screen.destroy();
  });
}

function showLessonResult(lesson, outcome) {
  const nextLesson = nextLessonFor(app.lessons, lesson.id, app.settings.grade);
  const recommended = app.bank ? buildRecommendedSettings(app.bank, lesson, app.settings.grade) : null;
  app.screens.show('lesson-result', (el) => renderLessonResultScreen(el, {
    lesson,
    outcome,
    summary: summarizeProgress(app.store.data.lessonProgress, courseLessons()),
    nextLesson,
    canTrain: Boolean(recommended),
    onNext: () => nextLesson && startLesson(nextLesson.id),
    onTraining: () => showRecommendedSetup(lesson),
    onRetry: () => startLesson(lesson.id),
    onList: showLessonList,
  }));
  // LESSON CLEAR!（確認問題をすべて自力で正解）／LESSON COMPLETE!（正解を見て終えた。失敗の音にはしない）
  sfx(outcome.cleared ? 'lessonClear' : 'lessonComplete');
}

/** レッスンで学んだ内容に合わせたおすすめのトレーニング設定を、設定画面に表示する（自動では始めない） */
function showRecommendedSetup(lesson) {
  const recommended = buildRecommendedSettings(app.bank, lesson, app.settings.grade);
  if (!recommended) return;
  app.trainingDraft = {
    lessonId: lesson.id,
    settings: recommended.settings,
    notice: {
      title: `📘 ${lessonCode(lesson)}「${lesson.title}」のおすすめ設定です。内容を確かめてから始めよう（変えてもいいよ）。`,
      lines: recommended.notes,
    },
  };
  showSetup(app.trainingDraft);
}

// ------------------------------------------------------------------ トレーニング・復習・チャレンジの出題
function startSession(questions, settings, options = {}) {
  if (questions.length === 0) return;
  sfx('start');
  applyCourseTheme(settings.grade);
  // 表の「数えるマスを選ぶ」ステップは出さない（Ver. 0.7.5。js/core/step-filter.js）
  app.session = createSession(settings, questions.map(withoutMarkCellsStep), options);
  showQuestion();
}

function isChallenge(session) {
  return session?.playMode === PLAY_MODES.CHALLENGE;
}

/**
 * パーフェクトチャレンジの差し込み口（ヘッダーの進捗・ヒントと正解を見るの確認・誤答で資格を失う）。
 * 1〜4問目でまちがえたら、その問題でチャレンジを終了する（図や答えは固定し、「結果を見る」だけを置く）
 */
function challengeHooks(session) {
  const ch = session.challenge;
  const refresh = (play) => {
    const el = play.playEl.querySelector('[data-challenge-progress]');
    el?.replaceWith(renderChallengeProgress(questionStates(session, session.currentQuestionIndex), ch.eligibility.perfectEligible));
  };
  const lose = (reason, play) => {
    const failure = { questionIndex: session.currentQuestionIndex, stepIndex: play.run.stepIndex, reason };
    if (!loseEligibility(ch.eligibility, failure)) return;
    play.ui.notice = '今回はパーフェクト達成にはならないけれど、最後まで解いて力をつけよう！';
    app.store.update((d) => recordEligibilityLoss(d, ch.attemptId, failure));
    refresh(play);
  };
  const confirmLoss = (message, okLabel) => app.screens.confirm({
    title: 'パーフェクトチャレンジ', message, okLabel, cancelLabel: 'もう少し考える',
    // 「ヒントを見る」はヒントが表示されたときにヒントの音、「正解を見る」は正解を表示したときに決定の音（二重に鳴らさない）
    okSfx: 'none',
  });
  return {
    headerExtra: () => renderChallengeProgress(questionStates(session, session.currentQuestionIndex), ch.eligibility.perfectEligible),
    beforeHint: async (play) => {
      if (!ch.eligibility.perfectEligible) return true;
      if (!(await confirmLoss('ヒントを使うと、今回のパーフェクト達成の対象外になります。ヒントを見ますか？', 'ヒントを見る'))) return false;
      lose(FAILURE_REASONS.HINT, play);
      return true;
    },
    beforeReveal: async (play) => {
      if (!ch.eligibility.perfectEligible) return true;
      if (!(await confirmLoss('「正解を見る」を使うと、今回のパーフェクト達成の対象外になります。正解を見ますか？', '正解を見る'))) return false;
      lose(FAILURE_REASONS.SOLUTION, play);
      return true;
    },
    onCheck: (result, play) => {
      // 約分不足（isSoft）・分母0などは資格を失わない
      if (result.isCorrect || result.isSoft) return;
      lose(FAILURE_REASONS.INCORRECT, play);
      if (isLastQuestion(session)) return;
      ch.endedEarly = true;
      play.run.locked = true;
      play.ui.hintOpen = false;
      play.ui.notice = 'まちがえたので、チャレンジはここで終了！「結果を見る」で確かめよう。';
      refresh(play);
    },
    isEnded: () => Boolean(ch.endedEarly),
    onEnd: async (play) => {
      // まちがえた問題も、途中までの結果として残す（まだ出題していない問題は記録しない）
      recordQuestionResult(session, play.run.buildResult());
      completeSession(session);
      await finishChallenge(session);
    },
  };
}

function showQuestion() {
  const session = app.session;
  const question = getCurrentQuestion(session);
  const run = new QuestionRun(question);
  app.run = run;
  app.screens.show('play', (el) => {
    el.dataset.questionId = question.id;
    el.dataset.playMode = session.playMode;
    const play = new PlayScreen(el, {
      run,
      session,
      screens: app.screens,
      isLastQuestion: isLastQuestion(session),
      challenge: isChallenge(session) ? challengeHooks(session) : null,
      onQuit: confirmQuit,
      onQuestionComplete: (result) => recordQuestionResult(session, result),
      onNext: async () => {
        if (isLastQuestion(session)) {
          completeSession(session);
          if (isChallenge(session)) await finishChallenge(session);
          else {
            await recordCompletedSession(session);
            showResult();
          }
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

/** 完了したセッションの成績（集計用の要約。問題文などは含めない） */
function sessionRecord(session, extra = {}) {
  const results = session.questionIds.map((id) => session.questionResults.find((r) => r.questionId === id) ?? null);
  return {
    sessionId: session.id,
    playMode: session.playMode,
    grade: session.settings.grade,
    settings: session.settings,
    completedAt: session.completedAt ?? Date.now(),
    elapsedMs: (session.completedAt ?? Date.now()) - session.startedAt,
    questions: session.questions.map((q, i) => questionRecord(q, results[i], (x) => app.bank.groupOf(x))).filter((q) => q.result),
    label: extra.label ?? (session.playMode === PLAY_MODES.REVIEW ? '間違えた問題の復習' : MODES[session.settings.mode]?.short ?? null),
    notes: extra.notes ?? [],
  };
}

/** 完了したセッションの成績を保存する（同じセッションは一度だけ） */
async function recordCompletedSession(session) {
  // 開発者用のセッション（試し解き）は保存しない
  if (!shouldPersistSession(session)) return;
  await app.store.update((d) => recordSession(d, sessionRecord(session)));
}

async function confirmQuit() {
  const session = app.session;
  if (isChallenge(session)) {
    const record = app.store.data.challengeRecords[session.challenge.key];
    const ok = await app.screens.confirm({
      title: 'チャレンジを終了しますか？',
      message: record?.currentStreak > 0
        ? '途中で終了すると、今回のチャレンジはパーフェクトになりません。終了しますか？'
        : '途中で終了すると、今回のチャレンジはパーフェクトになりません。終了しますか？',
      okLabel: '終了する',
      cancelLabel: 'チャレンジを続ける',
      danger: true,
    });
    if (!ok) return;
    await abandonChallenge(session);
    showTitle();
    return;
  }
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
    onRetry: (questions) => startSession(questions, session.settings, { isRetry: true, parentSessionId: session.id, playMode: PLAY_MODES.REVIEW }),
    // レッスン・学習記録のおすすめ設定から始めたときは、その設定で（通常の直前の設定は使わない）
    onAgain: () => showSetup(app.trainingDraft),
    onTitle: showTitle,
  }));
  // 成績にかかわらず、最後まで取り組んだことを評価する音（結果画面を表示したときに1回だけ）
  sfx('trainingComplete');
}

// ------------------------------------------------------------------ パーフェクトチャレンジ
function challengeCourses() {
  return coursesForGrade(app.challengeData, app.settings.grade);
}

function currentChallengeSelection() {
  const courses = challengeCourses();
  const saved = app.challengeSelection[app.settings.grade] ?? {};
  return {
    courseId: courses.some((c) => c.id === saved.courseId) ? saved.courseId : courses[0]?.id,
    difficulty: [1, 2, 3].includes(saved.difficulty) ? saved.difficulty : 1,
  };
}

async function showChallengeSetup() {
  app.session = null;
  app.trainingDraft = null;
  applyCourseTheme();
  const grade = app.settings.grade;
  const courses = challengeCourses();
  const busy = await app.store.isChallengeActiveElsewhere();
  app.screens.show('challenge-setup', (el) => renderChallengeSetup(el, {
    grade,
    courses,
    titles: app.titles,
    records: app.store.data.challengeRecords,
    selection: currentChallengeSelection(),
    busyMessage: busy ? BUSY_MESSAGE : null,
    availability: (courseId, difficulty) => {
      const course = courses.find((c) => c.id === courseId);
      return Boolean(course) && canStartChallenge(app.bank, challengeSettings(course, grade, difficulty));
    },
    onChange: (sel) => {
      app.challengeSelection = { ...app.challengeSelection, [grade]: sel };
      saveSettings();
    },
    onStart: (sel) => startChallenge(sel),
    onBack: showTitle,
  }));
}

async function startChallenge(sel) {
  const grade = app.settings.grade;
  const course = challengeCourses().find((c) => c.id === sel.courseId);
  if (!course) return;
  const settings = challengeSettings(course, grade, sel.difficulty);
  const key = challengeKey(grade, course.id);
  // 直前の5問は、コース・難易度ごとに覚えておく（記録はコースごとにまとめるが、出題は難易度で変わるため）
  const recentKey = `${key}:${sel.difficulty}`;
  // 別のタブでチャレンジが進行中なら始めない
  if (await app.store.isChallengeActiveElsewhere() || !(await app.store.acquireChallengeLock())) {
    await app.screens.confirm({
      title: 'パーフェクトチャレンジ', message: BUSY_MESSAGE, okLabel: 'OK', cancelLabel: '閉じる',
    });
    return;
  }
  const questions = buildChallengeQuestions(app.bank, settings, undefined, app.lastChallengeSignatures[recentKey] ?? []);
  if (!questions) {
    app.store.releaseChallenge();
    await app.screens.confirm({
      title: 'パーフェクトチャレンジ', message: '現在、この設定では5問分の問題を用意できません。', okLabel: 'OK', cancelLabel: '閉じる',
    });
    return;
  }
  app.challengeSelection = { ...app.challengeSelection, [grade]: { ...sel } };
  const attempt = newAttempt(key, new Date(), app.store.tabId);
  // 始めた時点で保存する（再読み込みしても、失敗したチャレンジをなかったことにできないように）
  await app.store.update((d) => {
    d.settings.challenge = { ...app.challengeSelection };
    recordChallengeStart(d, attempt);
  });
  startHeartbeat(attempt.attemptId);
  startSession(questions, settings, {
    playMode: PLAY_MODES.CHALLENGE,
    challenge: {
      attemptId: attempt.attemptId, key, courseId: course.id, difficulty: sel.difficulty, eligibility: createEligibility(),
    },
  });
}

/** Web Locks API が使えない環境では、進行中であることを保存データの時刻で示す（field：activeChallenge・activeRank） */
function startHeartbeat(attemptId, field = 'activeChallenge') {
  stopHeartbeat();
  if (app.store.locks?.request) return;
  app.heartbeat = setInterval(() => {
    app.store.update((d) => {
      if (d[field]?.attemptId !== attemptId) return false;
      d[field].heartbeatAt = new Date().toISOString();
      return true;
    });
  }, 10000);
}

function stopHeartbeat() {
  if (app.heartbeat) clearInterval(app.heartbeat);
  app.heartbeat = null;
}

async function abandonChallenge(session) {
  stopHeartbeat();
  await app.store.update((d) => recordChallengeAbandon(d, session.challenge.attemptId, session.challenge.key));
  app.store.releaseChallenge();
}

async function finishChallenge(session) {
  stopHeartbeat();
  const ch = session.challenge;
  const results = session.questionIds.map((id) => session.questionResults.find((r) => r.questionId === id));
  // パーフェクト：5問すべてがパーフェクト対象の正解で、途中で資格を失っていない
  const perfect = ch.eligibility.perfectEligible && results.length === 5 && results.every((r) => isPerfectResult(r));
  if (!perfect && ch.eligibility.perfectEligible) {
    const index = results.findIndex((r) => !isPerfectResult(r));
    loseEligibility(ch.eligibility, { questionIndex: Math.max(0, index), stepIndex: 0, reason: FAILURE_REASONS.INCORRECT });
  }
  if (!session.challengeOutcome) {
    const course = app.challengeData.courses.find((c) => c.id === ch.courseId);
    const { result } = await app.store.update((d) => {
      const out = recordChallengeResult(d, {
        attemptId: ch.attemptId, challengeKey: ch.key, perfect, difficulty: ch.difficulty, completedAt: session.completedAt,
      }, app.titles);
      if (!out) return false;
      const notes = [];
      if (perfect) notes.push('PERFECT!');
      // 連続パーフェクトの記録は画面に出さない（Ver. 0.7.5。記録は保存データに残す）
      for (const t of out.newTitles) notes.push(`称号「${t.name}」`);
      recordSession(d, sessionRecord(session, { label: course?.name, notes }));
      return out;
    });
    session.challengeOutcome = result || {
      newRecord: false, newTitles: [], record: app.store.data.challengeRecords[ch.key], previousBest: 0, starsEarned: 0,
    };
    session.challengeOutcome.perfect = perfect;
  }
  app.store.releaseChallenge();
  app.lastChallengeSignatures[`${ch.key}:${ch.difficulty}`] = session.questions.map((q) => signatureOf(app.bank, q));
  // いずれかのコースで最高の称号に届いていて、まだエンディングを見ていなければ、先にエンディングを流す
  if (perfect && hasTopChallengeTitle(app.store.data.challengeRecords, app.titles) && !isEndingSeen(app.store.data, 'challenge')) {
    startEnding('challenge', () => showChallengeResult(session));
    return;
  }
  showChallengeResult(session);
}

function showChallengeResult(session) {
  const ch = session.challenge;
  const { grade } = parseChallengeKey(ch.key);
  const course = app.challengeData.courses.find((c) => c.id === ch.courseId);
  app.screens.show('challenge-result', (el) => renderChallengeResult(el, {
    session,
    course,
    difficulty: ch.difficulty,
    outcome: session.challengeOutcome,
    eligibility: ch.eligibility,
    titles: app.titles,
    bank: app.bank,
    screens: app.screens,
    onAgain: () => startChallenge({ courseId: ch.courseId, difficulty: ch.difficulty }),
    // 復習は通常の復習として集計し、パーフェクトの記録には加えない（出題したときの問題オブジェクトをそのまま使う）
    onReview: (questions) => startSession(questions, { ...session.settings, grade }, {
      isRetry: true, parentSessionId: session.id, playMode: PLAY_MODES.REVIEW,
    }),
    onSetup: showChallengeSetup,
    onRecords: () => showRecords('challenge'),
    onTitle: showTitle,
  }));
  playChallengeFanfare(session.challengeOutcome);
}

/**
 * チャレンジの結果の音。複数の演出を同時に鳴らさない（優先：NEW TITLE! → NEW RECORD! → PERFECT! → 完了）。
 * パーフェクトのジングルのあとに、称号を獲得したときは短くした称号獲得音を続ける（全体で約2秒）。
 * 連続パーフェクトの自己ベストは画面に出さないので、自己ベストの音も鳴らさない（Ver. 0.7.5）。
 * 結果画面を離れると、続きの音の予約は取り消す（ScreenManager.show）。
 */
function playChallengeFanfare(outcome) {
  if (!outcome?.perfect) {
    sfx('trainingComplete');
    return;
  }
  if (outcome.newTitles?.length) soundManager.sequence([{ id: 'perfect', at: 0 }, { id: 'titleUnlock', at: 1.15, opts: { tempo: 0.75 } }]);
  else sfx('perfect');
}

// ------------------------------------------------------------------ 段位認定（第6-A段階）
function rankCourses() {
  return rankCoursesForGrade(app.settings.grade);
}

/** 別のタブでチャレンジ・段位認定が進行中か（どちらも1つのタブでだけプレイできる） */
async function isTimedPlayElsewhere() {
  const d = app.store.data;
  return (await app.store.isChallengeActiveElsewhere(d.activeChallenge ?? null))
    || (await app.store.isChallengeActiveElsewhere(d.activeRank ?? null))
    || (await app.store.isChallengeActiveElsewhere(d.activeQuest ?? null));
}

/** 出題（通常の問題・レッスンの問題は変えない。段位認定専用の登録から作る） */
function rankProvider(courseId) {
  return (req) => generateRankQuestion({ course: courseId, ...req, pools: app.bank.pools }).question;
}

async function showRankSetup() {
  app.session = null;
  app.trainingDraft = null;
  app.rankPlay = null;
  applyCourseTheme();
  const busy = await isTimedPlayElsewhere();
  app.screens.show('rank-setup', (el) => renderRankSetup(el, {
    courses: rankCourses(),
    data: app.store.data,
    selection: app.rankSelection,
    busyMessage: busy ? RANK_BUSY_MESSAGE : null,
    onChange: (id) => { app.rankSelection = id; },
    onStart: (id) => startRank(id),
    onBack: showTitle,
  }));
}

/**
 * 段位認定を始める。最初の問題を用意できてから、挑戦回数を記録してカウントダウンへ進む。
 * @param {object} [opt] テスト用：{ seed, timing }
 */
async function startRank(courseId, opt = {}) {
  const grade = app.settings.grade;
  const course = rankCourses().find((c) => c.id === courseId);
  if (!course) return false;
  if (await isTimedPlayElsewhere() || !(await app.store.acquireChallengeLock())) {
    await app.screens.confirm({
      title: '段位認定', message: RANK_BUSY_MESSAGE, okLabel: 'OK', cancelLabel: '閉じる',
    });
    return false;
  }
  const seed = opt.seed ?? ((Math.random() * 0xffffffff) >>> 0);
  const session = createRankSession({
    course: course.id, grade, seed, provider: rankProvider(course.id), ...(opt.timing ? { timing: opt.timing } : {}),
  });
  if (!prepareFirstQuestion(session)) {
    app.store.releaseChallenge();
    await app.screens.confirm({
      title: '段位認定', message: '現在、問題を用意できません。', okLabel: 'OK', cancelLabel: '閉じる',
    });
    return false;
  }
  app.rankSelection = course.id;
  const attempt = {
    attemptId: session.sessionId, course: course.id, grade, startedAt: new Date().toISOString(), tabId: app.store.tabId,
  };
  // 始めた時点で挑戦回数に数えて保存する（再読み込みしても、途中終了をなかったことにできないように）
  await app.store.update((d) => { recordRankStart(d, attempt); });
  startHeartbeat(attempt.attemptId, 'activeRank');
  app.screens.show('rank-play', (el) => {
    const screen = new RankPlayScreen(el, {
      screens: app.screens,
      session,
      onBack: () => confirmRankQuit(session, screen, attempt),
      onFinish: (s) => finishRank(s, attempt, course),
    });
    app.rankPlay = screen;
    return () => {
      screen.destroy();
      if (app.rankPlay === screen) app.rankPlay = null;
    };
  });
  return true;
}

async function confirmRankQuit(session, screen, attempt) {
  if (session.status === RANK_STATUS.FINISHED || session.status === RANK_STATUS.ABANDONED) return;
  // 確認している間も時間は止めない
  const ok = await app.screens.confirm({
    title: '段位認定',
    message: '段位認定を途中で終了しますか？ 今回の得点は認定記録に反映されません。',
    okLabel: '終了する',
    cancelLabel: '続ける',
    danger: true,
    okSfx: 'cancel',
  });
  if (!ok || !abandonRank(session, performance.now())) return;
  screen.stopForAbandon();
  stopHeartbeat();
  await app.store.update((d) => recordRankAbandon(d, attempt.attemptId, attempt.course));
  app.store.releaseChallenge();
  showRankSetup();
}

async function finishRank(session, attempt, course) {
  stopHeartbeat();
  const summary = summarizeRank(session);
  let outcome = null;
  if (session.persistResults && !session.recorded) {
    session.recorded = true;
    const { result } = await app.store.update((d) => recordRankResult(d, {
      attemptId: attempt.attemptId,
      course: course.id,
      grade: attempt.grade,
      summary,
      results: session.questionResults,
      completedAt: new Date(),
      courseName: `段位認定・${course.name}`,
    }));
    outcome = result || null;
  }
  app.store.releaseChallenge();
  session.rankOutcome = outcome;
  showRankResult(session, summary, outcome, course);
}

function showRankResult(session, summary, outcome, course, quiet = false) {
  app.rankPlay = null;
  app.screens.show('rank-result', (el) => renderRankResult(el, {
    session,
    summary,
    outcome,
    quiet,
    screens: app.screens,
    onRetry: () => startRank(course.id),
    onCourses: showRankSetup,
    onRecords: () => showRecords('rank'),
    onTitle: showTitle,
    // 時間制限なしでもう一度解く（記録しない）。終わったら結果画面に戻る
    onReplay: (q) => startRankReplay(q, () => showRankResult(session, summary, outcome, course, true)),
  }));
}

/**
 * 時間制限なしで1問を解く（結果画面の確認・開発者確認画面）。記録しない。
 * @param {object} question 段位認定の問題
 * @param {function} onDone 終わったとき・戻るとき
 */
function startRankReplay(question, onDone, o = {}) {
  const list = [question];
  let i = 0;
  const session = createRankSession({
    course: question.course, grade: app.settings.grade, seed: question.seed, provider: () => list[i++] ?? null, timing: UNTIMED_TIMING, persist: false,
  });
  if (!prepareFirstQuestion(session)) return;
  app.screens.show('rank-replay', (el) => {
    const screen = new RankPlayScreen(el, {
      screens: app.screens,
      session,
      untimed: true,
      title: o.title ?? '時間制限なしで確認',
      onBack: onDone,
      onFinish: (s) => {
        const cleared = s.correct > 0;
        if (cleared) sfx('questionCorrect');
        app.screens.openModal({
          title: cleared ? '正解！' : 'おしまい',
          body: h('p', { class: 'modal__message' }, cleared ? 'よくできました！（記録には反映されません）' : 'パスしました。解説をもう一度確かめよう。'),
          dismissible: false,
          actions: [{
            label: 'もどる', variant: 'primary', id: 'ok', sfx: 'cancel', onClick: (close) => { close('ok'); onDone(); },
          }],
        });
      },
    });
    app.rankPlay = screen;
    return () => {
      screen.destroy();
      if (app.rankPlay === screen) app.rankPlay = null;
    };
  });
}

// ------------------------------------------------------------------ 学習記録
function showRecords(initialTab = 'summary') {
  app.session = null;
  applyCourseTheme();
  app.screens.show('records', (el) => {
    app.recordsView = renderRecordsScreen(el, {
      data: app.store.data,
      grade: app.settings.grade,
      initialTab,
      groupDefs: app.bank.groupDefs,
      lessons: app.lessons?.lessons ?? [],
      titles: app.titles,
      courses: app.challengeData.courses,
      questCatalog: app.questCatalog,
      onQuestCollection: app.quest ? () => app.quest.showCollection({ onBack: () => showRecords('quest') }) : null,
      saveMessage: saveWarning(),
      recommend: (grade) => recommendReview({
        data: app.store.data,
        groupDefs: app.bank.groupDefs,
        grade: grade === 'all' ? app.settings.grade : grade,
        bank: app.bank,
        lessonsForGrade: app.lessons ? lessonsForGrade(app.lessons, app.settings.grade) : [],
      }),
      onLesson: (id) => startLesson(id),
      onTraining: (training) => {
        app.trainingDraft = {
          settings: training.settings,
          onBack: () => showRecords('analysis'),
          notice: {
            title: `📊 学習記録のおすすめ：「${training.category.label}」の復習です。内容を確かめてから始めよう（変えてもいいよ）。`,
            lines: training.notes,
          },
        };
        showSetup(app.trainingDraft);
      },
      onBack: showTitle,
    });
  });
}

// ------------------------------------------------------------------ 設定・データ管理
function showSettings() {
  app.session = null;
  applyCourseTheme();
  app.screens.show('settings', (el) => renderSettingsScreen(el, {
    screens: app.screens,
    sound: {
      get: () => soundManager.getSettings(),
      change: (patch, opt) => changeSound(patch, opt),
      preview: (id) => sfx(id),
      subscribe: (fn) => soundManager.subscribe(fn),
    },
    getData: () => app.store.data,
    describeSave: () => app.store.describe(),
    challengeBusy: Boolean(app.store.data.activeChallenge || app.store.data.activeRank || app.store.data.activeQuest),
    issueCode: () => encodeTransferCode(app.store.data),
    decodeCode: (text) => decodeTransferCode(text, { validateOptions: validateOptions() }),
    replaceWith: async (data) => {
      const next = structuredClone(data);
      // PB2 の引継ぎコードには profileId を入れないので、この端末の値を使う
      if (!next.profileId) next.profileId = app.store.data.profileId;
      // 古いコードなどに進行中のチャレンジが入っていたら、中断として扱う（連続記録を不当に保たない）
      if (next.activeChallenge) recordChallengeAbandon(next, next.activeChallenge.attemptId, next.activeChallenge.challengeKey);
      next.activeChallenge = null;
      if (next.activeRank) recordRankAbandon(next, next.activeRank.attemptId, next.activeRank.course);
      next.activeRank = null;
      if (next.activeQuest) recordQuestAbandon(next, next.activeQuest.attemptId, next.activeQuest.stageId);
      next.activeQuest = null;
      const res = await app.store.replaceAll(next);
      if (res.ok) applySavedSettings(app.store.data);
      return res.ok;
    },
    deleteAll: async () => {
      // 設定は残し、学習記録・称号・レッスンのクリア状況・学習履歴を消す
      const fresh = createDefaultSaveData();
      fresh.settings = structuredClone(app.store.data.settings);
      fresh.profileId = app.store.data.profileId;
      const res = await app.store.replaceAll(fresh);
      return res.ok;
    },
    resetSettings: async () => {
      app.settings = { ...DEFAULT_SETTINGS };
      app.challengeSelection = {};
      // 学年はすでに一度選んでいるので、次の起動で「あなたは何年生？」はたずねない
      const res = await app.store.update((d) => { d.settings = { ...defaultSettings(), gradeConfirmed: true }; });
      // 効果音の設定も初期値（ON・40%）に戻す（保存できなくてもメモリ上では戻す）
      soundManager.applySettings(DEFAULT_SOUND_SETTINGS);
      return res.saved;
    },
    startFresh: async () => {
      const res = await app.store.replaceAll(createDefaultSaveData());
      if (res.ok) applySavedSettings(app.store.data);
      return res.ok;
    },
    onBack: showTitle,
  }));
}

// ブラウザテスト用のフック（URLに ?test を付けたときだけ有効）
if (new URLSearchParams(window.location.search).has('test')) {
  // 効果音の再生の要求を記録する（E2E テストで、どの音を鳴らしたか・鳴らさなかったかを確かめる）
  soundManager.enableLog();
  window.__patternBuilder = {
    get app() { return app; },
    get run() { return app.run; },
    get play() { return app.play; },
    get bank() { return app.bank; },
    get lessons() { return app.lessons; },
    get lessonProgress() { return app.store.data.lessonProgress; },
    get lessonSession() { return app.lessonSession; },
    get lessonScreen() { return app.lessonScreen; },
    get store() { return app.store; },
    get titles() { return app.titles; },
    get sound() { return soundManager; },
    get developer() { return app.developer; },
    openDeveloper() { return openDeveloper(); },
    normalizeSoundSettings,
    /** レッスンを始める（レッスン一覧からの開始と同じ） */
    startLesson(id) { startLesson(id); },
    /** パーフェクトチャレンジを始める（設定画面の「開始」と同じ） */
    startChallenge(sel) { return startChallenge(sel); },
    /** 問題を指定してパーフェクトチャレンジを始める（テスト用。開始の記録などは通常と同じ） */
    async startChallengeWith(sel, ids) {
      const original = app.bank.buildSessionQuestions;
      app.bank.buildSessionQuestions = () => ids.map((id) => app.bank.getById(id));
      try {
        await startChallenge(sel);
      } finally {
        app.bank.buildSessionQuestions = original;
      }
    },
    showRecords(tab) { showRecords(tab); },
    get rankPlay() { return app.rankPlay; },
    showRankSetup() { return showRankSetup(); },
    /** 段位認定を始める（設定画面の「開始」と同じ。seed・timing を指定できる） */
    startRank(courseId, opt) { return startRank(courseId, opt); },
    startRankReplay(question, onDone = showTitle) { startRankReplay(question, onDone); },
    showSettings() { showSettings(); },
    /** パターン・クエスト（画面遷移・データ） */
    get quest() { return app.quest; },
    get questCatalog() { return app.questCatalog; },
    showQuest() { app.quest.showWorlds(); },
    /** ステージを始める（ステージ情報の「バトル開始」と同じ。seed・developer を指定できる） */
    startQuestStage(stageId, opt) { return app.quest.startStage(stageId, opt); },
    showTitle() { showTitle(); },
    /** 確率実験室（Ver. 0.8.0）：実験選択・実験画面（seed・config を指定できる） */
    get lab() { return app.lab; },
    showLabSelect(mode) { showLabSelect(mode); },
    startLab(id, o) { return startLab(id, o); },
    /** テーマ実験（Ver. 0.8.2）：いまのテーマの画面・開始（seed・developer を指定できる） */
    get labTheme() { return app.labTheme; },
    startTheme(id, o) { return startTheme(id, o); },
    /** 発展学習（Ver. 0.9.0）：画面・演習・レッスン（seed・questions を指定できる） */
    get pc() { return app.pc; },
    showAdvancedMenu() { showAdvancedMenu(); },
    showPcMenu() { showPcMenu(); },
    showPcSetup() { showPcSetup(); },
    startPcPractice(settings, o) { return startPcPractice({ ...DEFAULT_PRACTICE_SETTINGS, ...settings }, o); },
    startPcLesson(id, o) { return startPcLesson(id, o); },
    /** 入試チャレンジ（Ver. 0.9.1）：いまの状態・設定画面・開始（seed・questions・excludeIds・startPart を指定できる） */
    get exam() { return app.pc?.exam ?? null; },
    showExamSetup(draft) { showExamSetup(draft); },
    startExamChallenge(settings, o) { return startExamChallenge({ ...defaultExamSettings(app.settings.grade), ...settings }, o); },
    /** エンディング（Ver. 0.7.6）：流れているエンディング・流す（record: false で見たことを記録しない） */
    get ending() { return app.ending; },
    startEnding(id, o = {}) { startEnding(id, o.onDone ?? showTitle, o); },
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
