/**
 * Ver. 0.7.5：トレーニング・チャレンジ・クエストで、表の「数えるマスを選ぶ」ステップを出さない（js/core/step-filter.js）
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { STEP_TYPES } from '../js/config.js';
import { QuestionRun } from '../js/core/game-manager.js';
import { withoutMarkCellsStep } from '../js/core/step-filter.js';
import { loadEveryQuestion, loadBank, getQuestion } from './helpers.js';
import { solveAll } from './run-helpers.js';
import { createRng } from '../js/utils/random.js';

const hasMark = (q) => q.steps.some((s) => s.type === STEP_TYPES.MARK_VALID_CELLS);

test('固定問題：数えるマスを選ぶステップを取り除いても最後まで解ける・元の問題は変えない', () => {
  const marked = loadEveryQuestion().filter(hasMark);
  assert.ok(marked.length >= 8, `対象 ${marked.length}`);
  for (const original of marked) {
    const before = JSON.stringify(original);
    const q = withoutMarkCellsStep(original);
    assert.equal(JSON.stringify(original), before, `${original.id} 元の問題が変わった`);
    assert.ok(!hasMark(q) && q.markCellsSkipped, original.id);
    assert.equal(q.steps.length, original.steps.length - 1, original.id);
    assert.equal(q.steps.at(-1).type, STEP_TYPES.COUNT_OUTCOMES, original.id);
    const count = q.steps.at(-1);
    assert.ok(count.hints.length >= 1 && count.hints.length <= 3, original.id);
    for (const hint of count.hints) assert.ok(!/選んだマス|選ぼう/.test(hint.text), `${original.id}: ${hint.text}`);
    assert.deepEqual(solveAll(new QuestionRun(q)), [], original.id);
  }
});

test('取り除くステップがない問題はそのまま・2回かけても同じ', () => {
  const tree = getQuestion('tree-001');
  assert.equal(withoutMarkCellsStep(tree), tree);
  const once = withoutMarkCellsStep(getQuestion('table-009'));
  assert.equal(withoutMarkCellsStep(once), once);
  assert.match(once.steps.at(-1).hints[0].text, /×のマスは使わない/);
});

test('自動生成のトレーニング（表・場合の数）でも取り除いて最後まで解ける', async () => {
  const bank = await loadBank();
  let seen = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    for (const difficulty of [1, 2, 3]) {
      const list = bank.buildSessionQuestions({
        grade: 'elementary6', mode: 'table', difficulty, categories: 'all', questionCount: 5, includeComparison: true, learningContent: 'counting',
      }, createRng(seed));
      for (const original of list.filter(hasMark)) {
        seen += 1;
        const q = withoutMarkCellsStep(original);
        assert.ok(!hasMark(q));
        assert.deepEqual(solveAll(new QuestionRun(q)), [], `${original.templateId} seed ${seed}`);
      }
    }
  }
  assert.ok(seen > 20, `対象 ${seen}`);
});
