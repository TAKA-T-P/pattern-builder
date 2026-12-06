/**
 * 入試チャレンジ（Ver. 0.9.1）：演習のセッション（保存しない）。
 * 学習モードの小問の順番・実戦モードのまとめて判定・◎○△・集計・解き直しの対象。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { findExamQuestion } from '../js/advanced/exam/exam-question-registry.js';
import { defaultExamSettings } from '../js/advanced/exam/exam-config.js';
import { isEmptyInput, judgePart } from '../js/advanced/exam/exam-answer-validator.js';
import {
  advance, createExamSession, currentPart, currentQuestion, finishSession, isLastQuestion, judgeAll, partMark, partUnlocked,
  questionDone, questionMark, recordExplanation, recordHint, recordJudgement, retryTargets, sessionQuestionIds, setInput, setPartIndex, summarize,
} from '../js/advanced/exam/exam-session.js';

const qs = (...ids) => ids.map(findExamQuestion);
const session = (mode, ...ids) => createExamSession({
  questions: qs(...ids), settings: { ...defaultExamSettings('junior2'), mode }, grade: 'junior2', now: 1000,
});
const judgeCurrent = (s, input) => {
  const qe = currentQuestion(s);
  const pe = currentPart(s);
  return recordJudgement(s, judgePart(qe.question, pe.part, input, s.mode));
};

test('学習モード：前の小問を終えるまで次の小問に進めない。正解・解説の確認で進める', () => {
  const s = session('learning', 'EX-IN-01', 'EX-RT-02');
  const qe = currentQuestion(s);
  assert.equal(partUnlocked(s, qe, 1), false);
  assert.equal(setPartIndex(s, 1), false);
  judgeCurrent(s, { ids: ['2-6'] });
  assert.equal(partUnlocked(s, qe, 1), false);
  judgeCurrent(s, { ids: ['2-6', '3-4', '4-2'] });
  assert.equal(setPartIndex(s, 1), true);
  recordExplanation(s);
  assert.equal(questionDone(s), true);
  assert.equal(partMark(qe.parts[0]), '○');
  assert.equal(partMark(qe.parts[1]), '△');
  assert.equal(questionMark(qe), '△');
});

test('未入力・入力不足（incomplete）は「初回」に数えない', () => {
  const s = session('learning', 'EX-RT-02');
  judgeCurrent(s, { value: '' });
  assert.equal(currentPart(s).attempts, 0);
  judgeCurrent(s, { value: '35' });
  assert.equal(currentPart(s).firstVerdict, 'correct');
  assert.equal(partMark(currentPart(s)), '◎');
});

test('解説を見たあとの正解は △（自力正解に数えない）。ヒントは別に数える', () => {
  const s = session('learning', 'EX-RT-02');
  recordHint(s);
  recordHint(s);
  recordExplanation(s);
  judgeCurrent(s, { value: '35' });
  const pe = currentPart(s);
  assert.equal(pe.firstVerdict, 'after-explanation');
  assert.equal(pe.solvedAfterExplanation, true);
  assert.equal(pe.hintsUsed, 2);
  assert.equal(partMark(pe), '△');
});

test('約分していない答え（ソフトエラー）は初回正解にしないが、数える', () => {
  const s = session('learning', 'EX-IN-01');
  setPartIndex(s, 0);
  judgeCurrent(s, { ids: ['2-6', '3-4', '4-2'] });
  setPartIndex(s, 1);
  judgeCurrent(s, { mode: 'fraction', numerator: '9', denominator: '36', integer: '' });
  judgeCurrent(s, { mode: 'fraction', numerator: '1', denominator: '4', integer: '' });
  const pe = currentPart(s);
  assert.equal(pe.softErrors, 1);
  assert.equal(pe.firstVerdict, 'incorrect');
  assert.equal(partMark(pe), '○');
});

test('実戦モード：小問を自由に移動・入力が残る → まとめて判定（未入力は不正解）。後の小問は正しい値で判定する', () => {
  const s = session('practice', 'EX-RT-02', 'EX-LC-05');
  const qe = currentQuestion(s);
  assert.equal(partUnlocked(s, qe, 1), true);
  // (1) をまちがえても、(2) は (2) の正しい値で判定される
  setInput(s, { value: '30' }, 0);
  setInput(s, { value: '18' }, 1);
  assert.equal(setPartIndex(s, 1), true);
  assert.equal(setPartIndex(s, 0), true);
  assert.equal(questionDone(s), false);
  const res = judgeAll(s, (part, input) => judgePart(qe.question, part, input, 'practice'), isEmptyInput);
  assert.deepEqual(res.map((r) => r.verdict), ['incorrect', 'correct']);
  assert.equal(questionDone(s), true);
  assert.equal(questionMark(qe), '△');
  advance(s);
  const qe2 = currentQuestion(s);
  setInput(s, { value: '495' }, 0);
  const res2 = judgeAll(s, (part, input) => judgePart(qe2.question, part, input, 'practice'), isEmptyInput);
  assert.equal(res2[1].empty, true);
  assert.equal(isLastQuestion(s), true);
});

test('集計：大問数・小問数・初回正解（率）・自力正解・解説の確認・ヒントを使った問題・学習時間・記号', () => {
  const s = session('learning', 'EX-RT-02', 'EX-IN-01');
  judgeCurrent(s, { value: '35' });
  setPartIndex(s, 1);
  recordHint(s);
  judgeCurrent(s, { value: '17' });
  judgeCurrent(s, { value: '18' });
  advance(s);
  recordExplanation(s, 0);
  setPartIndex(s, 1);
  judgeCurrent(s, { mode: 'fraction', numerator: '1', denominator: '4', integer: '' });
  finishSession(s, 61000);
  const sm = summarize(s);
  assert.equal(sm.questionCount, 2);
  assert.equal(sm.partCount, 4);
  assert.equal(sm.firstCorrect, 2);
  assert.equal(sm.firstCorrectRate, 50);
  assert.equal(sm.selfSolved, 3);
  assert.equal(sm.explanationViewed, 1);
  assert.equal(sm.hintQuestions, 1);
  assert.equal(sm.elapsedMs, 60000);
  assert.deepEqual(sm.marks.map((m) => m.mark), ['○', '△']);
  assert.deepEqual(sm.marks.map((m) => m.parts.join('')), ['◎○', '△◎']);
  // 解き直しは大問ごと（◎でない大問）
  assert.deepEqual(retryTargets(s).map((q) => q.id), ['EX-RT-02', 'EX-IN-01']);
  assert.deepEqual(sessionQuestionIds(s), ['EX-RT-02', 'EX-IN-01']);
});
