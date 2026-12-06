/**
 * 発展学習（Ver. 0.9.0）：自動生成。
 * - 全テンプレート×難易度×100シードで、問題データの検証（模範解答・許容する数式の値が正解値と一致 等）を通る
 * - 正解値を、アプリの公式の計算とは独立した「全部数え上げ」で確かめる（隣り合う・含む・除く・固定・グループ・先頭の0・反対の場合・確率の標本空間）
 * - シードで再現できる・同じ演習の中で同じ問題（シグネチャ）が出ない・カテゴリが偏らない・足りないときは案内を返す
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PC_TEMPLATES, eligibleTemplates } from '../js/advanced/generators/pc-template-registry.js';
import { availableCategories, generateByTemplate, generatePracticeSet } from '../js/advanced/generators/pc-generator.js';
import { validateQuestion, expectedAst } from '../js/advanced/advanced-question.js';
import { PC_CATEGORIES, categoriesForGrade } from '../js/advanced/advanced-config.js';
import { evaluateExpression } from '../js/advanced/expression/expression-evaluator.js';
import { fractionToString, reduceFraction } from '../js/advanced/math/exact-fraction.js';

const SEEDS = 100;

// ---------------------------------------------------------------- 独立した数え上げ
function* perms(arr, r, used = [], out = []) {
  if (out.length === r) { yield [...out]; return; }
  for (let i = 0; i < arr.length; i += 1) {
    if (used[i]) continue;
    used[i] = true; out.push(arr[i]);
    yield* perms(arr, r, used, out);
    used[i] = false; out.pop();
  }
}
function* combs(arr, r, start = 0, out = []) {
  if (out.length === r) { yield [...out]; return; }
  for (let i = start; i < arr.length; i += 1) {
    out.push(arr[i]);
    yield* combs(arr, r, i + 1, out);
    out.pop();
  }
}
const count = (gen, pred = () => true) => { let c = 0; for (const x of gen) if (pred(x)) c += 1; return c; };
const people = (n) => Array.from({ length: n }, (_, i) => i); // 0 = A, 1 = B, 2 = C
const ratio = (a, b) => fractionToString(reduceFraction(a, b));

/** テンプレートごとの数え上げ（数え上げる対象がないテンプレートは null） */
const BRUTE = {
  'factorial-arrangement': ({ n }) => count(perms(people(n), n)),
  'permutation-formula': ({ n, r }) => count(perms(people(n), r)),
  'combination-formula': ({ n, r }) => count(combs(people(n), r)),
  'word-roles': ({ n, r }) => count(perms(people(n), r)),
  'word-selection': ({ n, r }) => count(combs(people(n), r)),
  'word-arrangement': ({ n, r }) => count(perms(people(n), r)),
  'word-round-robin': ({ n, polygon }) => count(combs(people(n), 2), ([a, b]) => !polygon || (b - a !== 1 && !(a === 0 && b === n - 1))),
  'condition-include': ({ n, r, fixed }) => count(combs(people(n), r), (s) => people(fixed).every((x) => s.includes(x))),
  'condition-exclude': ({ n, r, excluded }) => count(combs(people(n), r), (s) => people(excluded).every((x) => !s.includes(x))),
  // 「Aさんが右はし」の問題も左右の対称で同じ数になる
  'condition-fixed-position': ({ n, fixed }) => count(perms(people(n), n), (p) => p[0] === 0 && (fixed === 1 || p[n - 1] === 1)),
  'condition-adjacent': ({ n, together }) => count(perms(people(n), n), (p) => {
    const pos = people(together).map((x) => p.indexOf(x));
    return Math.max(...pos) - Math.min(...pos) === together - 1;
  }),
  'condition-not-adjacent': ({ n }) => count(perms(people(n), n), (p) => Math.abs(p.indexOf(0) - p.indexOf(1)) !== 1),
  'condition-group-selection': ({ boys, girls, x, y }) => count(combs(people(boys + girls), x + y), (s) => s.filter((v) => v < boys).length === x),
  'condition-complement-or-leading-zero': (p) => {
    if (p.sub === 'complement') return count(combs(people(p.boys + p.girls), p.r), (s) => s.some((v) => v >= p.boys));
    return count(perms(people(p.cards), p.digits), (d) => d[0] !== 0);
  },
  'product-repeated': (p) => {
    const base = p.digits ?? p.choices;
    let c = 0;
    const total = base ** p.places;
    for (let i = 0; i < total; i += 1) {
      const digits = [];
      let v = i;
      for (let k = 0; k < p.places; k += 1) { digits.push(v % base); v = Math.floor(v / base); }
      if (p.leadingZero && digits[p.places - 1] === 0) continue;
      c += 1;
    }
    return c;
  },
  // 確率：標本空間を数え上げて、同様に確からしい場合の割合を求める
  'probability-simultaneous-draw': ({ red, white, draw, x }) => {
    const want = x ?? draw;
    const all = [...combs(people(red + white), draw)];
    return ratio(all.filter((s) => s.filter((v) => v < red).length === want).length, all.length);
  },
  'probability-ordered-draw': ({ cards, pattern }) => {
    const all = [...perms(Array.from({ length: cards }, (_, i) => i + 1), 2)];
    const odd = (v) => v % 2 === 1;
    const ok = ([t, o]) => (pattern === 'eo' ? !odd(t) && odd(o) : pattern === 'oe' ? odd(t) && !odd(o) : odd(t) && odd(o));
    return ratio(all.filter(ok).length, all.length);
  },
  'probability-group-selection': ({ boys, girls, draw, x }) => {
    const want = x ?? 1;
    const all = [...combs(people(boys + girls), draw)];
    return ratio(all.filter((s) => s.filter((v) => v < boys).length === want).length, all.length);
  },
  'probability-complement': ({ red, white, draw }) => {
    const all = [...combs(people(red + white), draw)];
    return ratio(all.filter((s) => s.some((v) => v < red)).length, all.length);
  },
};

test('テンプレートは26種類・8カテゴリ（確率は中学2年生以上だけ）', () => {
  assert.equal(PC_TEMPLATES.length, 26);
  assert.equal(new Set(PC_TEMPLATES.map((t) => t.id)).size, 26);
  assert.equal(PC_CATEGORIES.length, 8);
  assert.deepEqual(new Set(PC_TEMPLATES.map((t) => t.category)), new Set(PC_CATEGORIES.map((c) => c.id)));
  for (const t of PC_TEMPLATES.filter((x) => x.category === 'pc-probability')) assert.deepEqual(t.grades, ['junior2']);
  assert.equal(categoriesForGrade('elementary6').some((c) => c.id === 'pc-probability'), false);
  assert.equal(categoriesForGrade('junior2').length, 8);
});

test(`全テンプレート×難易度×${SEEDS}シード：問題データの検証を通り、正解値が模範解答の値と一致`, () => {
  let total = 0;
  for (const t of PC_TEMPLATES) {
    for (const d of t.difficulties) {
      for (let seed = 1; seed <= SEEDS; seed += 1) {
        const q = generateByTemplate(t.id, d, seed);
        assert.deepEqual(validateQuestion(q), [], `${t.id} ★${d} seed ${seed}`);
        const v = evaluateExpression(expectedAst(q));
        assert.ok(v.ok);
        assert.equal(fractionToString(v.value), q.answer.value);
        if (q.kind === 'probability') {
          assert.ok(v.value.numerator >= 0n && v.value.numerator <= v.value.denominator, '確率は0以上1以下');
        } else {
          assert.ok(v.value.denominator === 1n && v.value.numerator > 0n, '場合の数は正の整数');
        }
        assert.ok(q.hints.length >= 3);
        total += 1;
      }
    }
  }
  assert.ok(total >= 26 * SEEDS);
});

test(`正解値を独立した数え上げで確かめる（${SEEDS}シード）`, () => {
  const checked = new Set();
  for (const t of PC_TEMPLATES) {
    const brute = BRUTE[t.id];
    if (!brute) continue;
    for (const d of t.difficulties) {
      for (let seed = 1; seed <= SEEDS; seed += 1) {
        const q = generateByTemplate(t.id, d, seed);
        const expected = brute(q.params);
        assert.equal(String(expected), q.answer.value, `${t.id} ★${d} seed ${seed} ${JSON.stringify(q.params)}: ${q.expected}`);
        checked.add(t.id);
      }
    }
  }
  for (const id of ['condition-adjacent', 'condition-not-adjacent', 'condition-include', 'condition-exclude', 'condition-group-selection',
    'condition-complement-or-leading-zero', 'probability-simultaneous-draw', 'probability-complement', 'probability-ordered-draw']) {
    assert.ok(checked.has(id), `${id} を数え上げで確認した`);
  }
});

test('同じシードなら同じ問題（再現できる）', () => {
  for (const t of PC_TEMPLATES) {
    const d = t.difficulties[0];
    const a = generateByTemplate(t.id, d, 777);
    const b = generateByTemplate(t.id, d, 777);
    assert.equal(a.question, b.question);
    assert.equal(a.expected, b.expected);
    assert.equal(a.signature, b.signature);
  }
  const s1 = generatePracticeSet({ grade: 'junior2', difficulty: 2, categories: 'all', questionCount: 10, seed: 42 });
  const s2 = generatePracticeSet({ grade: 'junior2', difficulty: 2, categories: 'all', questionCount: 10, seed: 42 });
  assert.deepEqual(s1.questions.map((q) => q.signature), s2.questions.map((q) => q.signature));
});

test('演習の問題：同じ問題（シグネチャ）が出ない・カテゴリが偏らない・学年に合う', () => {
  for (const grade of ['elementary6', 'junior2']) {
    for (const difficulty of [1, 2, 3]) {
      for (let seed = 1; seed <= 30; seed += 1) {
        const set = generatePracticeSet({ grade, difficulty, categories: 'all', questionCount: 10, seed });
        const sigs = set.questions.map((q) => q.signature);
        assert.equal(new Set(sigs).size, sigs.length, `${grade} ★${difficulty} seed ${seed} 重複なし`);
        for (const q of set.questions) {
          assert.ok(q.grades.includes(grade), '学年に合う');
          assert.equal(q.difficulty, difficulty);
        }
        const cats = availableCategories(grade, difficulty).map((c) => c.id);
        const perCat = {};
        for (const q of set.questions) perCat[q.category] = (perCat[q.category] ?? 0) + 1;
        const max = Math.max(...Object.values(perCat));
        assert.ok(max <= Math.ceil(set.questions.length / cats.length) + 1, `カテゴリの偏り ${JSON.stringify(perCat)}`);
        for (let i = 1; i < set.questions.length; i += 1) {
          if (eligibleTemplates({ grade, difficulty, category: set.questions[i].category }).length > 1 && set.questions[i].category === set.questions[i - 1].category) {
            assert.notEqual(set.questions[i].templateId, set.questions[i - 1].templateId);
          }
        }
      }
    }
  }
});

test('小学6年生以上では確率の問題が出ない', () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const set = generatePracticeSet({ grade: 'elementary6', difficulty: 2, categories: 'all', questionCount: 10, seed });
    assert.ok(set.questions.every((q) => q.category !== 'pc-probability'));
  }
  assert.equal(availableCategories('elementary6', 2).some((c) => c.id === 'pc-probability'), false);
});

test('出題できない・足りないときは、止まらずに案内を返す', () => {
  // ★ では確率の問題がない
  const none = generatePracticeSet({ grade: 'junior2', difficulty: 1, categories: ['pc-probability'], questionCount: 5, seed: 1 });
  assert.equal(none.questions.length, 0);
  assert.equal(none.shortage, true);
  assert.ok(none.message);
  // ★★★ の「隣り合わない」だけのような狭い条件でも、上限のある再試行で終わる
  const narrow = generatePracticeSet({ grade: 'junior2', difficulty: 1, categories: ['factorial'], questionCount: 10, seed: 3 });
  assert.ok(narrow.questions.length <= 10);
  if (narrow.shortage) assert.ok(narrow.message.includes('問しか作れませんでした'));
});
