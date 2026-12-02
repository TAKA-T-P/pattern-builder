/**
 * 出題管理（学年・カテゴリ・固定問題と自動生成問題の併用・重複防止・比較問題）と、
 * セッションでの問題の保持・再挑戦（指示書 20-4）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAllQuestions, loadEveryQuestion, loadCategories, loadPools, getQuestion } from './helpers.js';
import { QuestionBank, allocate, resolveLearningContent } from '../js/core/question-manager.js';
import {
  createSession, getRetryQuestions, recordQuestionResult, buildQuestionResult, summarizeSession,
} from '../js/core/session-manager.js';
import { computeBaseSignature, computeSignature } from '../js/generators/question-signature.js';
import { numberQuestion } from '../js/generators/templates/number.js';
import { generateComparisonPair, COMPARISON_THEMES } from '../js/generators/comparison-generator.js';
import { QuestionRun } from '../js/core/game-manager.js';
import { createRng } from '../js/utils/random.js';

const categories = loadCategories();
const pools = loadPools();
const bank = new QuestionBank(loadEveryQuestion(), { categories, pools });
const base = {
  grade: 'elementary6', mode: 'mix', categories: 'all', difficulty: 2, questionCount: 10, includeComparison: true, learningContent: 'counting',
};
const build = (over, seed = 1) => bank.buildSessionQuestions({ ...base, ...over }, createRng(seed));
const sigOf = (q) => q.signature ?? computeSignature(q);

test('カテゴリ定義：13の大カテゴリ、小6は6カテゴリ・中2の場合の数は12カテゴリ', () => {
  assert.equal(categories.groups.length, 13);
  const ids = (grade, learningContent = 'counting') => bank.getAvailableGroups({
    grade, mode: 'mix', difficulty: 1, learningContent,
  }).map((g) => g.id);
  assert.deepEqual(ids('elementary6'), ['permutation', 'number', 'people', 'menu', 'combination', 'match']);
  // 小6コースは学習内容を選べない（確率を指定しても場合の数）
  assert.deepEqual(ids('elementary6', 'probability'), ids('elementary6'));
  assert.deepEqual(ids('junior2'), ['permutation', 'number', 'people', 'menu', 'combination', 'match', 'coin', 'dice', 'ball', 'lottery', 'janken', 'roulette']);
  // 反対の場合は確率だけ、試合の組み合わせは場合の数だけ
  assert.ok(!ids('junior2').includes('complement'));
  assert.ok(!ids('junior2', 'probability').includes('match'));
  assert.equal(ids('all', 'mix').length, 12, '★では反対の場合（★★から）を除く12カテゴリ');
  assert.ok(bank.getAvailableGroups({ grade: 'junior2', mode: 'mix', difficulty: 2, learningContent: 'probability' }).some((g) => g.id === 'complement'));
  // 樹形図だけなら「試合」は出題できない。サイコロは1個のサイコロだけ樹形図で出題する
  const treeIds = bank.getAvailableGroups({ grade: 'junior2', mode: 'tree', difficulty: 1, learningContent: 'counting' }).map((g) => g.id);
  assert.ok(!treeIds.includes('match') && treeIds.includes('dice') && treeIds.includes('coin'));
});

test('小6コース：小6対象の問題だけ／中2コース：中2対象の問題だけを出題する', () => {
  for (let seed = 1; seed <= 15; seed += 1) {
    for (const q of build({ grade: 'elementary6' }, seed)) assert.ok(q.grade.includes('elementary6'), q.id);
    const j = build({ grade: 'junior2', difficulty: 1 }, seed);
    for (const q of j) assert.ok(q.grade.includes('junior2'), q.id);
  }
});

test('選んだ難易度・形式・カテゴリだけを出題する（1カテゴリ・複数カテゴリ）', () => {
  for (let seed = 1; seed <= 15; seed += 1) {
    const one = build({ categories: ['number'], mode: 'tree', difficulty: 3 }, seed);
    assert.equal(one.length, 10);
    for (const q of one) {
      assert.equal(q.categoryGroup, 'number');
      assert.equal(q.type, 'tree');
      assert.equal(q.difficulty, 3);
    }
  }
});

test('複数カテゴリ：できるだけ均等に出題する（例：3カテゴリで10問なら 3・3・4）', () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    const list = build({ categories: ['permutation', 'number', 'combination'], includeComparison: false }, seed);
    assert.equal(list.length, 10);
    const counts = ['permutation', 'number', 'combination'].map((g) => list.filter((q) => q.categoryGroup === g).length);
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, counts.join(','));
  }
  // 問題数よりカテゴリが多いときは、ランダムにカテゴリを選ぶ
  const quotas = allocate(3, ['a', 'b', 'c', 'd', 'e', 'f'], createRng(5));
  assert.equal([...quotas.values()].reduce((a, b) => a + b, 0), 3);
  assert.ok([...quotas.values()].every((v) => v <= 1));
});

test('同じ問題（シグネチャが同じ）を重複出題しない。自動生成で10問を確保できる', () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    const list = build({}, seed);
    assert.equal(list.length, 10);
    assert.equal(new Set(list.map((q) => q.id)).size, 10, 'ID');
    assert.equal(new Set(list.map(sigOf)).size, 10, 'シグネチャ');
  }
});

test('シグネチャ：カードの表示順が違うだけの問題は同じ、条件や題材が違えば別', () => {
  const even = () => ({ rule: {}, text: '偶数', condition: { operation: 'number', comparison: 'isEven' }, tableCondition: { operation: 'number', comparison: 'isEven' }, hint1: 'a', hint2: 'b' });
  const odd = () => ({ rule: {}, text: '奇数', condition: { operation: 'number', comparison: 'isOdd' }, tableCondition: { operation: 'number', comparison: 'isOdd' }, hint1: 'a', hint2: 'b' });
  const a = { categoryGroup: 'number', ...numberQuestion({ type: 'tree', difficulty: 2, rng: createRng(1), pools, length: 2, digits: [1, 2, 3], cond: even }) };
  const b = structuredClone(a);
  b.items = [...b.items].reverse();
  b.treeConfig.choicesByLevel = b.treeConfig.choicesByLevel.map((c) => [...c].reverse()); // 3・2・1 の順
  assert.equal(computeSignature(a), computeSignature(b));
  const c = { categoryGroup: 'number', ...numberQuestion({ type: 'tree', difficulty: 2, rng: createRng(1), pools, length: 2, digits: [1, 2, 3], cond: odd }) };
  assert.notEqual(computeSignature(a), computeSignature(c), '条件が違う');
  const t = { categoryGroup: 'number', ...numberQuestion({ type: 'table', difficulty: 2, rng: createRng(1), pools, length: 2, digits: [1, 2, 3], cond: even }) };
  assert.notEqual(computeSignature(a), computeSignature(t), '樹形図と表は別');
  // 固定問題 tree-009（1・2・3 の2けたの偶数）と、同じ内容の自動生成問題は同じシグネチャ
  assert.equal(computeSignature(getQuestion('tree-009')), computeSignature(a));
});

test('固定問題と生成問題が同じ内容なら重複出題しない', () => {
  const fixed = getQuestion('tree-009');
  for (let seed = 1; seed <= 40; seed += 1) {
    const list = build({ categories: ['number'], mode: 'tree', difficulty: 2 }, seed);
    const sigs = list.map(sigOf);
    assert.equal(new Set(sigs).size, list.length);
    assert.ok(sigs.filter((s) => s === computeSignature(fixed)).length <= 1);
  }
});

test('固定問題と自動生成問題を併用する（自動生成対応カテゴリでは自動生成が多い）', () => {
  let fixed = 0;
  let generated = 0;
  for (let seed = 1; seed <= 30; seed += 1) {
    for (const q of build({ difficulty: 1, includeComparison: false }, seed)) {
      if (q.source === 'generated') generated += 1;
      else fixed += 1;
    }
  }
  assert.ok(fixed > 0 && generated > fixed, `固定 ${fixed} / 生成 ${generated}`);
});

test('ミックス：樹形図と表をできるだけ均等に。表だけのカテゴリ（試合）なら表だけで出題', () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    const list = build({ includeComparison: false }, seed);
    const trees = list.filter((q) => q.type === 'tree').length;
    assert.ok(Math.abs(trees - 5) <= 1, `樹形図 ${trees}`);
    const match = build({ categories: ['match'], difficulty: 3 }, seed);
    assert.ok(match.length > 0);
    for (const q of match) assert.equal(q.type, 'table');
  }
});

test('全カテゴリを解除すると出題できない／候補が不足すると出題可能数を制限する', () => {
  assert.equal(build({ categories: [] }).length, 0);
  assert.equal(bank.getAvailability({ ...base, categories: [] }).count, 0);
  // 固定問題しかない場合（自動生成の素材なし・サイコロ・★・場合の数）：表は3問だけ
  const fixedOnly = new QuestionBank(loadAllQuestions(), { categories });
  const dice = { ...base, grade: 'junior2', mode: 'table', categories: ['dice'], difficulty: 1 };
  const av = fixedOnly.getAvailability(dice);
  assert.equal(av.count, 3);
  assert.equal(av.atLeastMax, false);
  assert.deepEqual(fixedOnly.getQuestionCountOptions(dice).map((o) => o.enabled), [true, true, false, false]);
  assert.equal(fixedOnly.resolveQuestionCount(dice, 10), 3);
  assert.equal(fixedOnly.buildSessionQuestions(dice, createRng(1)).length, 3);
  // 自動生成できるカテゴリは「10問以上」
  assert.deepEqual(bank.getAvailability(base), { count: 10, atLeastMax: true });
});

test('比較問題：同じ題材で並べ方→組み合わせ方の2問を続けて出題する', () => {
  let seen = 0;
  for (let seed = 1; seed <= 20; seed += 1) {
    const list = build({ categories: ['people', 'combination'], questionCount: 5 }, seed);
    const i = list.findIndex((q) => q.comparisonRole === 'ordered');
    if (i < 0) continue;
    seen += 1;
    const [a, b] = [list[i], list[i + 1]];
    assert.equal(b.comparisonRole, 'unordered');
    assert.equal(a.comparisonGroupId, b.comparisonGroupId);
    assert.equal(a.type, b.type);
    assert.equal(a.difficulty, b.difficulty);
    assert.equal(b.totalCount * 2, a.totalCount, '2人を選ぶので並べ方は組み合わせ方の2倍');
    assert.deepEqual(a.items?.map((x) => x.label) ?? a.tableConfig.rows, b.items?.map((x) => x.label) ?? b.tableConfig.rows, '同じ人物・カード');
    assert.equal(list.length, 5);
  }
  assert.equal(seen, 20, '3問以上で条件がそろえば原則1組入れる');
  // 1問設定・比較問題オフ・片方のカテゴリだけでは出題しない
  assert.ok(build({ categories: ['people', 'combination'], questionCount: 1 }).every((q) => !q.comparisonRole));
  assert.ok(build({ categories: ['people', 'combination'], includeComparison: false }).every((q) => !q.comparisonRole));
  assert.ok(build({ categories: ['people', 'number'] }).every((q) => !q.comparisonRole));
  assert.equal(bank.canIncludeComparison({ ...base, categories: ['permutation', 'combination'] }), true);
  assert.equal(bank.canIncludeComparison({ ...base, categories: ['combination', 'menu'] }), false);
});

test('比較問題：すべてのテーマ・形式・難易度で作れ、比較解説（2で割る理由）を持つ', () => {
  for (const theme of COMPARISON_THEMES) {
    for (const type of ['tree', 'table']) {
      for (const difficulty of [1, 2, 3]) {
        const pair = generateComparisonPair({
          type, difficulty, rng: createRng(difficulty * 7), pools, orderedGroups: [theme.orderedGroup],
        });
        assert.ok(pair, `${theme.id} ${type} ★${difficulty}`);
        const c = pair[1].comparison;
        assert.equal(c.orderedCount, pair[0].totalCount);
        assert.equal(c.unorderedCount, pair[1].totalCount);
        assert.equal(c.division, `${c.orderedCount} ÷ 2 ＝ ${c.unorderedCount}`);
        assert.ok(!/nPr|nCr|!/.test(JSON.stringify(c)), '公式の記号を使わない');
      }
    }
  }
});

test('セッション：生成問題を保持し、解説・再挑戦では出題時と完全に同じ内容を使う', () => {
  const list = build({}, 3);
  const session = createSession(base, list);
  assert.equal(session.questions.length, 10);
  assert.deepEqual(session.questionIds, list.map((q) => q.id));
  // 2問目・5問目を間違えた
  session.questions.forEach((q, i) => {
    const wrong = i === 1 || i === 4;
    recordQuestionResult(session, buildQuestionResult(q.id, [{
      type: 'count-outcomes', firstTryCorrect: !wrong, finalCorrect: true, incorrectCount: wrong ? 1 : 0, hintCount: 0, usedSolution: false, errors: [],
    }], 1000));
  });
  const retry = getRetryQuestions(session);
  assert.deepEqual(retry.map((q) => q.id), [list[1].id, list[4].id]);
  for (const q of retry) {
    const original = list.find((x) => x.id === q.id);
    assert.equal(JSON.stringify(q), JSON.stringify(original), '問題文・数値・条件・初期状態・空欄位置・正解・ヒント・解説が同じ');
  }
  const again = createSession(session.settings, retry, { isRetry: true, parentSessionId: session.id });
  assert.equal(again.questions.length, 2);
  assert.equal(session.questionResults.length, 10, '元のセッションの成績は変わらない');
  // 生成問題もそのまま解答・解説できる
  for (const q of list) {
    const run = new QuestionRun(q);
    assert.ok(run.steps.length >= 2);
  }
  // カテゴリ別結果
  const summary = summarizeSession(session);
  const total = summary.byCategory.reduce((a, c) => a + c.questionCount, 0);
  assert.equal(total, 10);
  assert.equal(summary.byCategory.reduce((a, c) => a + c.firstTryCount, 0), 8);
});

test('比較問題の片方だけ再挑戦しても、比較解説の情報は失われない', () => {
  const list = build({ categories: ['people', 'combination'], questionCount: 3 }, 2);
  const unordered = list.find((q) => q.comparisonRole === 'unordered');
  assert.ok(unordered);
  const session = createSession(base, list);
  for (const q of list) {
    recordQuestionResult(session, buildQuestionResult(q.id, [{
      type: 'count-outcomes', firstTryCorrect: q !== unordered, finalCorrect: true, incorrectCount: 0, hintCount: 0, usedSolution: false, errors: [],
    }], 1000));
  }
  const retry = getRetryQuestions(session);
  assert.deepEqual(retry.map((q) => q.id), [unordered.id]);
  assert.ok(retry[0].comparison, '比較解説の情報');
});


// ---------------------------------------------------------------- 第3段階：学習内容

test('学習内容：小6は場合の数だけ／中2は確率が初期値／すべてはミックスが初期値', () => {
  assert.equal(resolveLearningContent({ grade: 'elementary6', learningContent: 'probability' }), 'counting');
  assert.equal(resolveLearningContent({ grade: 'junior2' }), 'probability');
  assert.equal(resolveLearningContent({ grade: 'all' }), 'mix');
  assert.equal(resolveLearningContent({ grade: 'junior2', learningContent: 'counting' }), 'counting');
});

test('学習内容「確率」：確率の問題だけを出題し、比較問題は入れない', () => {
  const s = { grade: 'junior2', learningContent: 'probability', mode: 'mix', difficulty: 2, questionCount: 10, categories: 'all', includeComparison: true };
  assert.equal(bank.canIncludeComparison(s), false);
  for (let seed = 1; seed <= 10; seed += 1) {
    const list = bank.buildSessionQuestions(s, createRng(seed));
    assert.equal(list.length, 10);
    for (const q of list) assert.equal(q.learningContent, 'probability', q.id);
    assert.ok(list.every((q) => !q.comparisonRole));
  }
});

test('学習内容「ミックス」：場合の数と確率をできるだけ均等にし、同じ題材・同じ条件の2問を続けない', () => {
  const s = { grade: 'all', learningContent: 'mix', mode: 'mix', difficulty: 2, questionCount: 10, categories: 'all', includeComparison: false };
  for (let seed = 1; seed <= 15; seed += 1) {
    const list = bank.buildSessionQuestions(s, createRng(seed));
    const p = list.filter((q) => q.learningContent === 'probability').length;
    assert.ok(Math.abs(p - (list.length - p)) <= 2, `seed ${seed}: 確率 ${p} / ${list.length}`);
    for (let i = 1; i < list.length; i += 1) {
      assert.notEqual(computeBaseSignature(list[i]), computeBaseSignature(list[i - 1]), `seed ${seed}: ${list[i - 1].id} → ${list[i].id}`);
    }
    // 実質的に同じ問題は出さない
    assert.equal(new Set(list.map(sigOf)).size, list.length);
  }
});

test('確率のカテゴリ：反対の場合は確率だけ・試合の組み合わせは場合の数だけ', () => {
  const groups = (learningContent, difficulty = 2) => bank.getAvailableGroups({
    grade: 'junior2', mode: 'mix', difficulty, learningContent,
  }).map((g) => g.id);
  assert.ok(groups('probability').includes('complement'));
  assert.ok(!groups('counting').includes('complement'));
  assert.ok(groups('counting').includes('match'));
  assert.ok(!groups('probability').includes('match'));
  for (const g of ['coin', 'dice', 'ball', 'lottery', 'janken', 'roulette', 'permutation', 'number', 'people', 'menu', 'combination']) {
    assert.ok(groups('probability').includes(g), g);
  }
});

test('確率の問題の再挑戦：出題時と同じ問題オブジェクト（内部ID・選択肢・正解も同じ）を使う', () => {
  const s = { grade: 'junior2', learningContent: 'probability', mode: 'mix', difficulty: 3, questionCount: 5, categories: ['complement', 'ball'], includeComparison: false };
  const list = bank.buildSessionQuestions(s, createRng(5));
  const session = createSession(s, list);
  for (const q of list) recordQuestionResult(session, buildQuestionResult(q.id, [{ firstTryCorrect: false, finalCorrect: true, hintCount: 0, incorrectCount: 1, usedSolution: false, errors: [] }], 1000));
  const retry = getRetryQuestions(session);
  assert.equal(retry.length, list.length);
  for (let i = 0; i < list.length; i += 1) assert.deepEqual(retry[i], list[i]);
});
