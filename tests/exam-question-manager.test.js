/**
 * 入試チャレンジ（Ver. 0.9.1）：出題の絞り込み・出題できる数・シード付きの選び方。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EXAM_QUESTIONS } from '../js/advanced/exam/exam-question-registry.js';
import { defaultExamSettings } from '../js/advanced/exam/exam-config.js';
import {
  availableByCategory, availableCount, filterExamQuestions, normalizeExamSettings, pickExamQuestions,
} from '../js/advanced/exam/exam-question-manager.js';

const J2 = (o = {}) => ({ ...defaultExamSettings('junior2'), ...o });
const E6 = (o = {}) => ({ ...defaultExamSettings('elementary6'), ...o });

test('初期設定：3問・学習モード・小6は小6まで／場合の数、中2は中2まで／ミックス・順列組合せOFF・★・ランダム', () => {
  assert.deepEqual(defaultExamSettings('junior2'), {
    questionCount: 3, mode: 'learning', scope: 'junior2', content: 'mix', includeCombinatorics: false, difficulty: 1, method: 'random', categories: 'all',
  });
  assert.equal(defaultExamSettings('elementary6').scope, 'elementary6');
  assert.equal(defaultExamSettings('elementary6').content, 'counting');
});

test('設定の正規化：コースで選べない値は初期値にもどす', () => {
  const s = normalizeExamSettings({ scope: 'junior3', content: 'probability', questionCount: 7, difficulty: 9, categories: ['exam-route', 'xxx'] }, 'elementary6');
  assert.equal(s.scope, 'elementary6');
  assert.equal(s.content, 'counting');
  assert.equal(s.questionCount, 3);
  assert.equal(s.difficulty, 1);
  assert.deepEqual(s.categories, ['exam-route']);
  assert.equal(normalizeExamSettings({ scope: 'junior3' }, 'junior2').scope, 'junior3');
});

test('小6コース：確率の問題を出さない・小6までの問題だけ', () => {
  for (const d of [1, 2, 3, 'mix']) {
    for (const inc of [false, true]) {
      const list = filterExamQuestions(E6({ difficulty: d, includeCombinatorics: inc }), 'elementary6');
      assert.ok(list.length > 0);
      assert.ok(list.every((q) => q.learningContent === 'counting' && q.minGrade === 'elementary6'));
    }
  }
  // 中2の設定を持ちこんでも確率は出ない
  assert.ok(filterExamQuestions({ ...E6(), content: 'probability', difficulty: 'mix' }, 'elementary6').every((q) => q.learningContent === 'counting'));
});

test('中2まで：中3の知識（平方根・三平方など）の問題を出さない。中3までにすると出せる', () => {
  const j2 = filterExamQuestions(J2({ difficulty: 'mix', includeCombinatorics: true }), 'junior2');
  assert.ok(j2.every((q) => q.minGrade !== 'junior3'));
  const j3 = filterExamQuestions(J2({ difficulty: 'mix', includeCombinatorics: true, scope: 'junior3' }), 'junior2');
  assert.ok(j3.some((q) => q.minGrade === 'junior3'));
  assert.equal(j3.length, 48);
});

test('順列・組合せOFF：requiresCombinatorics の問題を除く。ON なら出せる', () => {
  const off = filterExamQuestions(J2({ difficulty: 'mix', scope: 'junior3' }), 'junior2');
  assert.ok(off.every((q) => !q.requiresCombinatorics));
  assert.equal(off.length, EXAM_QUESTIONS.filter((q) => !q.requiresCombinatorics).length);
});

test('学習内容・難易度・カテゴリ別の絞り込みと、出題できる数', () => {
  const s = J2({ difficulty: 2, content: 'probability', method: 'category', categories: ['exam-function', 'exam-geometry'] });
  const list = filterExamQuestions(s, 'junior2');
  assert.ok(list.length > 0);
  assert.ok(list.every((q) => q.difficulty === 2 && q.learningContent === 'probability' && ['exam-function', 'exam-geometry'].includes(q.category)));
  assert.equal(availableCount(s, 'junior2'), list.length);
  const byCat = availableByCategory(J2({ difficulty: 'mix', scope: 'junior3', includeCombinatorics: true }), 'junior2');
  assert.ok(Object.values(byCat).every((n) => n === 6));
  // ランダム演習はカテゴリの指定を使わない
  assert.equal(availableCount(J2({ method: 'random', categories: ['exam-route'] }), 'junior2'), availableCount(J2(), 'junior2'));
});

test('出題：同じシードで同じ問題・同じ順番。重複なし・カテゴリが偏らない', () => {
  const s = J2({ difficulty: 'mix', questionCount: 5, includeCombinatorics: true, scope: 'junior3' });
  const a = pickExamQuestions(s, 'junior2', { seed: 123 }).questions.map((q) => q.id);
  const b = pickExamQuestions(s, 'junior2', { seed: 123 }).questions.map((q) => q.id);
  assert.deepEqual(a, b);
  for (let seed = 1; seed <= 200; seed += 1) {
    const r = pickExamQuestions(s, 'junior2', { seed });
    const ids = r.questions.map((q) => q.id);
    assert.equal(ids.length, 5);
    assert.equal(new Set(ids).size, 5);
    assert.equal(new Set(r.questions.map((q) => q.category)).size, 5, `seed ${seed}：5問なら5カテゴリ`);
    const diffs = r.questions.map((q) => q.difficulty);
    for (const d of [1, 2, 3]) assert.ok(diffs.filter((x) => x === d).length <= 2, `seed ${seed}：難易度が散らばる ${diffs}`);
  }
});

test('足りないときは出せる数だけ（ほかの条件の問題で補わない）・0問', () => {
  const s = J2({ questionCount: 5, difficulty: 3, method: 'category', categories: ['exam-route'] });
  const r = pickExamQuestions(s, 'junior2', { seed: 1 });
  assert.equal(r.shortage, true);
  assert.equal(r.questions.length, r.available);
  assert.ok(r.questions.every((q) => q.category === 'exam-route' && q.difficulty === 3 && !q.requiresCombinatorics));
  const none = pickExamQuestions(E6({ difficulty: 3, method: 'category', categories: ['exam-function'] }), 'elementary6', { seed: 1 });
  assert.equal(none.available, 0);
  assert.equal(none.questions.length, 0);
});

test('同じ設定で別の問題：前回の問題をできるだけ避け、足りないときだけ使う', () => {
  const s = J2({ questionCount: 3 });
  const first = pickExamQuestions(s, 'junior2', { seed: 5 }).questions.map((q) => q.id);
  const second = pickExamQuestions(s, 'junior2', { seed: 6, excludeIds: first });
  assert.equal(second.reused, 0);
  assert.ok(second.questions.every((q) => !first.includes(q.id)));
  // 候補が4問しかないとき、前回の3問を避けると1問しか残らない → 残りは前回の問題で補う
  const small = J2({ questionCount: 3, method: 'category', categories: ['exam-route', 'exam-integer'], difficulty: 1 });
  const pool = filterExamQuestions(small, 'junior2');
  const prev = pool.slice(0, pool.length - 1).map((q) => q.id);
  const r = pickExamQuestions(small, 'junior2', { seed: 2, excludeIds: prev });
  assert.equal(r.questions.length, Math.min(3, pool.length));
  assert.ok(r.questions.some((q) => !prev.includes(q.id)));
});
