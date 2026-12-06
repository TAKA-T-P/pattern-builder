/**
 * 入試チャレンジ（Ver. 0.9.1）：答えの判定（整数・分数・図表の選択・選択肢・一次式・立式）。
 * 立式は既存の数式エンジン（正規化・別解の判定）を使う。登録していない形で値だけ等しい式は「断定しない（unverified）」。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { findExamQuestion } from '../js/advanced/exam/exam-question-registry.js';
import {
  answerText, isEmptyInput, judgePart, linearText, partMaxDigits,
} from '../js/advanced/exam/exam-answer-validator.js';
import { tokensFromSpec } from '../js/advanced/expression/expression-schema.js';

const Q = (id) => findExamQuestion(id);
const P = (id, pid) => Q(id).parts.find((p) => p.id === pid);
const judge = (id, pid, input, mode = 'learning') => judgePart(Q(id), P(id, pid), input, mode);
const frac = (numerator, denominator) => ({
  mode: 'fraction', numerator, denominator, integer: '',
});

test('整数：一致で正解。未入力は判定しない。先頭の0は数として扱う', () => {
  assert.equal(judge('EX-RT-02', '1', { value: '35' }).verdict, 'correct');
  assert.equal(judge('EX-RT-02', '1', { value: '035' }).verdict, 'correct');
  assert.equal(judge('EX-RT-02', '1', { value: '36' }).verdict, 'incorrect');
  assert.equal(judge('EX-RT-02', '1', { value: '' }).status, 'incomplete');
  assert.equal(judge('EX-LC-01', '1', { value: '10000' }).verdict, 'correct');
  assert.equal(partMaxDigits(P('EX-LC-01', '1')), 8);
  assert.equal(partMaxDigits(P('EX-PC-05', '1')), 6);
});

test('分数：約分した値で正解。約分していないと値は正しくても不正解（soft: not-reduced）。分母0・空欄は判定しない', () => {
  assert.equal(judge('EX-IN-01', '2', frac('1', '4')).verdict, 'correct');
  const r = judge('EX-IN-01', '2', frac('9', '36'));
  assert.equal(r.verdict, 'incorrect');
  assert.equal(r.soft, 'not-reduced');
  assert.equal(judge('EX-IN-01', '2', frac('1', '3')).soft, undefined);
  assert.equal(judge('EX-IN-01', '2', frac('1', '0')).status, 'incomplete');
  assert.equal(judge('EX-IN-01', '2', frac('1', '')).status, 'incomplete');
  // 整数で答える（確率 0・1）入力も受け付ける（値がちがえば不正解）
  assert.equal(judge('EX-IN-01', '2', { mode: 'integer', integer: '1', numerator: '', denominator: '' }).verdict, 'incorrect');
});

test('図表の選択：集合が一致すれば正解（順番は関係ない）。足りない・余分を区別して伝える', () => {
  assert.equal(judge('EX-IN-01', '1', { ids: ['4-2', '2-6', '3-4'] }).verdict, 'correct');
  const missing = judge('EX-IN-01', '1', { ids: ['2-6', '3-4'] });
  assert.equal(missing.verdict, 'incorrect');
  assert.match(missing.message, /足りない/);
  const extra = judge('EX-IN-01', '1', { ids: ['2-6', '3-4', '4-2', '1-1'] });
  assert.match(extra.message, /合わない/);
  assert.equal(judge('EX-IN-01', '1', { ids: [] }).status, 'incomplete');
});

test('選択肢・一次式（y＝ax＋b。a・b を別々に判定し、合っている方を伝える）', () => {
  assert.equal(judge('EX-GM-02', '1', { id: 'B' }).verdict, 'correct');
  assert.equal(judge('EX-GM-02', '1', { id: 'C' }).verdict, 'incorrect');
  assert.equal(judge('EX-GM-02', '1', { id: null }).status, 'incomplete');
  assert.equal(judge('EX-GM-04', '1', { a: '-1', b: '6' }).verdict, 'correct');
  assert.match(judge('EX-GM-04', '1', { a: '1', b: '6' }).message, /定数の部分は合っている/);
  assert.match(judge('EX-GM-04', '1', { a: '-1', b: '8' }).message, /x の係数は合っている/);
  assert.equal(judge('EX-GM-04', '1', { a: '-', b: '6' }).status, 'incomplete');
  assert.equal(linearText('-1', '6'), 'y＝−x＋6');
  assert.equal(linearText('2', '-1'), 'y＝2x−1');
  assert.equal(linearText('0', '3'), 'y＝3');
});

test('立式（学習モード）：登録した別解で正解・値だけ等しい別の形は断定しない・誤りの式は不正解', () => {
  const t = (spec) => ({ tokens: tokensFromSpec(spec) });
  for (const spec of ['4!*5P3', '4!*5C3*3!', '4*3*2*1*5*4*3', '4P4*5P3', '5P3*4!']) {
    assert.equal(judge('EX-PC-05', '1', t(spec)).verdict, 'correct', spec);
  }
  assert.equal(judge('EX-PC-05', '1', t('1440')).verdict, 'unverified');
  assert.equal(judge('EX-PC-05', '1', t('7!')).verdict, 'incorrect');
  assert.equal(judge('EX-PC-05', '1', t('4!*5C3')).verdict, 'incorrect');
  assert.equal(judge('EX-PC-05', '1', { tokens: [] }).status, 'incomplete');
  // 確率の立式（分数の書き方のちがい・余事象）
  for (const spec of ['(6C4+6C2*6C2+6C4)/12C4', '[6C4+6C2*6C2+6C4|12C4]', '1-(6C1*6C3+6C3*6C1)/12C4']) {
    assert.equal(judge('EX-LC-05', '2', t(spec)).verdict, 'correct', spec);
  }
});

test('立式（実戦モード）：数値だけで判定する（自動計算・立式は使わない）', () => {
  assert.equal(judge('EX-PC-05', '1', { value: '1440' }, 'practice').verdict, 'correct');
  assert.equal(judge('EX-PC-05', '1', { value: '1400' }, 'practice').verdict, 'incorrect');
  assert.equal(judge('EX-LC-05', '2', frac('17', '33'), 'practice').verdict, 'correct');
  assert.equal(judge('EX-LC-05', '2', frac('255', '495'), 'practice').soft, 'not-reduced');
});

test('未入力の判定・正解の表示', () => {
  assert.equal(isEmptyInput(P('EX-IN-01', '1'), { ids: [] }), true);
  assert.equal(isEmptyInput(P('EX-IN-01', '2'), frac('', '')), true);
  assert.equal(isEmptyInput(P('EX-IN-01', '2'), frac('1', '')), false);
  assert.equal(isEmptyInput(P('EX-GM-04', '1'), { a: '', b: '' }), true);
  assert.equal(answerText(P('EX-PC-05', '1')), '1,440通り');
  assert.equal(answerText(P('EX-IN-01', '2')), '1/4');
  assert.equal(answerText(P('EX-GM-04', '1')), 'y＝−x＋6');
  assert.equal(answerText(P('EX-IN-01', '1')), '3つの組');
});
