/**
 * 発展学習：問題演習のセッション（いまの演習の中だけで管理する。保存しない）。
 * 問題ごとに、入力した数式・展開式・判定・自動計算の回数・ヒント・解説の確認を記録する。
 *
 * 結果の記号
 *   ◎ 必須の学習ステップ（立式・必要なら展開式）がすべて初回の答え合わせで正解
 *   ○ 再挑戦で自力正解
 *   △ 解説を確認した（正解する前に解説を開いた、または最後まで正解しなかった）
 * ヒントの使用は別に数える。自動計算は何回使っても初回正解の判定・ヒント数に影響しない。
 * 「初回」＝空欄・構文エラーではない、最初の答え合わせ。
 */
import { expansionRequired } from './advanced-question.js';

let sessionSerial = 0;

export function createPracticeSession({ questions, settings, grade, retryOf = null, now = Date.now() }) {
  sessionSerial += 1;
  return {
    id: `pc-session-${now.toString(36)}-${sessionSerial}`,
    settings: { ...settings },
    grade,
    retryOf,
    startedAt: now,
    finishedAt: null,
    index: 0,
    questions: questions.map((question) => ({
      question,
      attempts: 0,
      firstVerdict: null,
      formulaFirstCorrect: null,
      expansionFirstCorrect: null,
      solved: false,
      solvedAfterExplanation: false,
      explanationViewed: false,
      hintsUsed: 0,
      autoCalcCount: 0,
      lastInput: null,
      unregistered: [],
    })),
  };
}

export const currentEntry = (s) => s.questions[s.index];
export const isLast = (s) => s.index >= s.questions.length - 1;

/** 答え合わせの結果を記録する（status 'incomplete' は記録しない） */
export function recordJudgement(s, result, input) {
  const e = currentEntry(s);
  if (!result || result.status !== 'judged') return e;
  e.attempts += 1;
  e.lastInput = input;
  if (e.firstVerdict === null) {
    e.firstVerdict = e.explanationViewed ? 'after-explanation' : result.verdict;
    // 解説を見てからの答え合わせは「初回正解」に数えない
    e.formulaFirstCorrect = !e.explanationViewed && Boolean(result.formula?.correct);
    if (result.expansion) e.expansionFirstCorrect = !e.explanationViewed && Boolean(result.expansion.correct);
  }
  if (result.verdict === 'unverified' && result.canonical) e.unregistered.push(result.canonical);
  if (result.correct && !e.solved) {
    e.solved = true;
    e.solvedAfterExplanation = e.explanationViewed;
  }
  return e;
}

export function recordHint(s) { currentEntry(s).hintsUsed += 1; }
export function recordAutoCalc(s) { currentEntry(s).autoCalcCount += 1; }
export function recordExplanation(s) {
  const e = currentEntry(s);
  if (!e.solved) e.explanationViewed = true;
}

export function advance(s) {
  if (!isLast(s)) s.index += 1;
  return currentEntry(s);
}

/** 問題ごとの結果の記号 */
export function entryMark(e) {
  if (e.solved && !e.solvedAfterExplanation && e.firstVerdict === 'correct') return '◎';
  if (e.solved && !e.solvedAfterExplanation) return '○';
  return '△';
}

/** 結果画面の集計 */
export function summarizeSession(s, now = Date.now()) {
  if (!s.finishedAt) s.finishedAt = now;
  const n = s.questions.length;
  const marks = s.questions.map(entryMark);
  const firstCorrect = marks.filter((m) => m === '◎').length;
  const selfSolved = marks.filter((m) => m === '◎' || m === '○').length;
  const jikkuri = s.settings.mode === 'jikkuri';
  const withFormula = s.questions.filter((e) => e.question.answerType === 'formula' || e.question.answerType === 'pc-choice');
  const withExpansion = s.questions.filter((e) => expansionRequired(e.question, s.settings.mode) && e.expansionFirstCorrect !== null);
  return {
    total: n,
    firstCorrect,
    firstCorrectRate: n ? Math.round((firstCorrect / n) * 100) : 0,
    selfSolved,
    explanationViewed: s.questions.filter((e) => e.explanationViewed).length,
    hintsUsed: s.questions.reduce((a, e) => a + e.hintsUsed, 0),
    hintQuestions: s.questions.filter((e) => e.hintsUsed > 0).length,
    durationMs: s.finishedAt - s.startedAt,
    formulaFirstCorrect: withFormula.filter((e) => e.formulaFirstCorrect).length,
    formulaTotal: withFormula.length,
    // 展開式の初回正解（じっくりモードだけ表示する。立式モードでも展開が必須の問題は数えるが、表示はしない）
    expansionFirstCorrect: withExpansion.filter((e) => e.expansionFirstCorrect).length,
    expansionTotal: withExpansion.length,
    showExpansionRate: jikkuri,
    marks,
    retryTargets: s.questions.filter((e, i) => marks[i] !== '◎').map((e) => e.question),
  };
}
