/**
 * 第3段階の自動生成（確率・反対の場合・既存カテゴリの確率）の大量検証（指示書 28-6）。
 * 新しいテンプレートそれぞれについて、対応する学習内容・形式・難易度で100問以上を生成し、
 * 判定エンジン・生成エンジンとは独立した素朴な列挙と条件の解釈（このファイル内）で照合する。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPools } from './helpers.js';
import { solveAll } from './run-helpers.js';
import { PROBABILITY_TEMPLATES, COUNTING_TEMPLATES, TEMPLATES } from '../js/generators/template-registry.js';
import { generateFromTemplate, isWithinBuilderLimits, hasAppropriateTargetCount } from '../js/generators/question-generator.js';
import { validateQuestion } from '../js/core/question-validator.js';
import { QuestionRun } from '../js/core/game-manager.js';
import { createRng } from '../js/utils/random.js';
import { STEP_TYPES, TABLE_LIMITS } from '../js/config.js';

const pools = loadPools();
const MIN_PER_TEMPLATE = 100;

// ---------------------------------------------------------------- 独立した列挙と条件の解釈
function naiveTree(cfg) {
  let paths = [[]];
  for (let level = 0; level < cfg.depth; level += 1) {
    paths = paths.flatMap((p) => cfg.choicesByLevel[level].filter((id) => cfg.allowReuse || !p.includes(id)).map((id) => [...p, id]));
  }
  if (cfg.orderMatters === false) {
    const seen = new Set();
    paths = paths.filter((p) => {
      const key = [...p].sort().join('|');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  return paths;
}

function naiveTable(cfg) {
  const val = (e) => (e !== null && typeof e === 'object' ? e.value ?? e.id : e);
  const seen = new Set();
  const out = [];
  for (const r of cfg.rows.map(val)) {
    for (const c of cfg.columns.map(val)) {
      if (cfg.invalidCellPolicy === 'diagonal' && r === c) continue;
      const key = cfg.orderMatters === false ? [String(r), String(c)].sort().join('|') : `${r}|${c}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push([r, c]);
    }
  }
  return out;
}

const BEATS = { rock: 'scissors', scissors: 'paper', paper: 'rock' };
const isPrime = (n) => n >= 2 && Array.from({ length: n - 2 }, (_, i) => i + 2).every((d) => n % d !== 0);

/** 条件の素朴な解釈（conditions.js を使わない） */
function naiveEval(c, outcome, items) {
  if (c.logic === 'and') return c.conditions.every((x) => naiveEval(x, outcome, items));
  if (c.logic === 'or') return c.conditions.some((x) => naiveEval(x, outcome, items));
  if (c.logic === 'not') return !naiveEval(c.condition, outcome, items);
  const num = (id) => (items[id]?.value !== undefined ? items[id].value : id);
  const grp = (id) => items[id]?.group ?? id;
  const nums = outcome.map(num);
  let v;
  switch (c.operation) {
    case 'sum': v = nums.reduce((a, b) => a + b, 0); break;
    case 'difference': v = Math.max(...nums) - Math.min(...nums); break;
    case 'product': v = nums.reduce((a, b) => a * b, 1); break;
    case 'max': v = Math.max(...nums); break;
    case 'min': v = Math.min(...nums); break;
    case 'number': v = Number(nums.join('')); break;
    case 'same': v = nums.every((x) => x === nums[0]); break;
    case 'countItem': v = outcome.filter((id) => id === c.item || grp(id) === c.item).length; break;
    case 'itemAt': v = outcome[c.index]; break;
    case 'itemGroupAt': v = grp(outcome[c.index]); break;
    case 'sameGroup': v = outcome.every((id) => grp(id) === grp(outcome[0])); break;
    case 'distinctGroupCount': v = new Set(outcome.map(grp)).size; break;
    case 'jankenResult':
    case 'jankenWinnerCount':
    case 'jankenLoserCount':
    case 'jankenWinningHand': {
      // 素朴な判定：だれか1人に勝てる人がいて、その人に勝つ手がだれにも出ていなければ、その手が勝ち
      const hands = outcome.map(grp);
      const kinds = [...new Set(hands)];
      let winHand = null;
      if (kinds.length === 2) winHand = kinds.find((k) => hands.some((x) => BEATS[k] === x));
      const winnersList = hands.map((x, i) => (x === winHand ? i : -1)).filter((i) => i >= 0);
      const losersList = winHand ? hands.map((x, i) => (x !== winHand ? i : -1)).filter((i) => i >= 0) : [];
      if (c.operation === 'jankenWinnerCount') v = winnersList.length;
      else if (c.operation === 'jankenLoserCount') v = losersList.length;
      else if (c.operation === 'jankenWinningHand') v = winHand ?? 'none';
      else v = winnersList.includes(c.player) ? 'win' : (losersList.includes(c.player) ? 'lose' : 'draw');
      break;
    }
    default: throw new Error(`未知の演算 ${c.operation}`);
  }
  switch (c.comparison) {
    case 'equal': return v === c.value;
    case 'notEqual': return v !== c.value;
    case 'greaterThan': return v > c.value;
    case 'greaterThanOrEqual': return v >= c.value;
    case 'lessThan': return v < c.value;
    case 'lessThanOrEqual': return v <= c.value;
    case 'multipleOf': return v % c.value === 0;
    case 'isEven': return v % 2 === 0;
    case 'isOdd': return v % 2 === 1;
    case 'isPrime': return isPrime(v);
    case 'isPerfectSquare': return Number.isInteger(Math.sqrt(v));
    default: throw new Error(`未知の比較 ${c.comparison}`);
  }
}

const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));

/** 1問を独立に検査する（問題点の一覧を返す） */
function inspect(q, template) {
  const problems = [];
  const fail = (msg) => problems.push(`${template.id} ${q.type}★${q.difficulty} ${q.learningContent}: ${msg}`);
  const errors = validateQuestion(q);
  if (errors.length) fail(`データ検証 ${errors[0]}`);
  if (!isWithinBuilderLimits(q)) fail('上限を超えている');
  if (!hasAppropriateTargetCount(q)) fail('条件に合う場合の数が不適切');
  if (q.type === 'table' && (q.tableConfig.rows.length > TABLE_LIMITS.maxRows || q.tableConfig.columns.length > TABLE_LIMITS.maxColumns)) fail('表が大きすぎる');
  const items = Object.fromEntries((q.items ?? []).map((i) => [i.id, i]));
  // 同じ階層（表の行・列）の中に同じ表示ラベルの選択肢はない（同じ色の玉・同じ数字の区画も番号で区別する）
  const levelChoices = q.type === 'tree' ? q.treeConfig.choicesByLevel : [q.tableConfig.rows, q.tableConfig.columns];
  for (const choices of levelChoices) {
    const labels = choices.map((c) => items[c]?.label ?? String(c));
    if (new Set(labels).size !== labels.length) fail(`同じ表示ラベルの選択肢がある ${labels}`);
  }
  // すべての場合・条件に合う場合を独立に数える
  const all = q.type === 'tree' ? naiveTree(q.treeConfig) : naiveTable(q.tableConfig);
  if (all.length !== q.totalCount) fail(`すべての場合 ${q.totalCount} ≠ 独立した列挙 ${all.length}`);
  const target = all.filter((o) => naiveEval(q.condition, o, items));
  if (target.length !== q.targetCount) fail(`条件に合う場合 ${q.targetCount} ≠ 独立した判定 ${target.length}`);
  if (q.learningContent === 'probability') {
    // 抽選方法・同様に確からしいことの明記
    if (!q.question.includes('同様に確からしい') && !q.question.includes('同じ確からしさ')) fail('同様に確からしいことが問題文にない');
    if (!q.question.includes('確率を求めなさい')) fail('確率を問う文がない');
    // 確率の正解：約分前（target/total）と約分後が一致
    const g = gcd(q.targetCount, q.totalCount) || q.totalCount;
    const expected = q.targetCount === 0 ? { numerator: 0, denominator: 1 } : { numerator: q.targetCount / g, denominator: q.totalCount / g };
    if (q.correctProbability.numerator !== expected.numerator || q.correctProbability.denominator !== expected.denominator) fail('確率の正解が約分した値と一致しない');
    if (q.correctProbability.numerator * q.totalCount !== q.targetCount * q.correctProbability.denominator) fail('約分前後の値が一致しない');
    const kinds = q.steps.map((s) => s.type);
    // 確率の問題では「かぞえる」を使わず、確率（分数）の入力だけで答える
    if (q.steps.some((s) => s.type === STEP_TYPES.COUNT_OUTCOMES)) fail('確率の問題に「かぞえる」ステップがある');
    if (!kinds.includes(STEP_TYPES.CALCULATE_PROBABILITY)) fail('もとめるステップがない');
    // 確率のヒント：数がヒントの式と一致（約分後の答えは示さない）
    const probStep = q.steps.find((s) => s.type === STEP_TYPES.CALCULATE_PROBABILITY);
    const count = probStep.probabilityTarget === 'complement' ? q.complementCount : q.targetCount;
    const expr = probStep.hints.find((h) => h.expression)?.expression?.[0];
    if (!expr || expr.numerator !== count || expr.denominator !== q.totalCount) fail('確率のヒントの分数が数と一致しない');
    if (!q.explanation.includes(`${count}/${q.totalCount}`)) fail(`解説に ${count}/${q.totalCount} がない`);
    if (q.complementCondition) {
      // 反対の場合：独立に判定して、重ならず・合わせてすべて
      const comp = all.filter((o) => naiveEval(q.complementCondition, o, items));
      if (comp.length !== q.complementCount) fail('反対の場合の数が独立した判定と一致しない');
      if (comp.some((o) => naiveEval(q.condition, o, items))) fail('求めたい場合と反対の場合が重なる');
      if (comp.length + target.length !== all.length) fail('合わせてすべての場合にならない');
      if (kinds.at(-1) !== STEP_TYPES.CALCULATE_COMPLEMENT) fail('最後は1から引くステップ');
      if (!q.explanation.includes('1 − ')) fail('解説に 1 − 反対の場合の確率 がない');
      if (q.difficulty === 3 && !kinds.includes(STEP_TYPES.CHOOSE_COMPLEMENT)) fail('★★★では反対の条件を選ぶ');
    }
  } else if (q.steps.at(-1).type !== STEP_TYPES.COUNT_OUTCOMES) {
    fail('場合の数の問題の最後は「かぞえる」');
  }
  // 問題文と抽選方法が一致（戻す・戻さない・同時）
  if (['ball', 'lottery'].includes(q.categoryGroup) || q.templateId?.startsWith('complement-ball') || q.templateId?.startsWith('complement-lottery')) {
    const depth = q.type === 'tree' ? q.treeConfig.depth : 2;
    const reuse = q.type === 'tree' ? q.treeConfig.allowReuse : q.tableConfig.invalidCellPolicy === 'none';
    const order = q.type === 'tree' ? q.treeConfig.orderMatters !== false : q.tableConfig.orderMatters !== false;
    if (depth > 1) {
      if (!order && !q.question.includes('同時に')) fail('同時に取り出すのに問題文にない');
      if (order && !reuse && !q.question.includes('戻しません') && !q.question.includes('戻さずに')) fail('戻さないのに問題文にない');
      if (order && reuse && !q.question.includes('戻して') && !q.question.includes('戻してから')) fail('戻すのに問題文にない');
    }
  }
  // 最後まで解ける（初期状態から正解できる）
  const failures = solveAll(new QuestionRun(q));
  if (failures.length) fail(`解けないステップ ${failures}`);
  return problems;
}

test('テンプレート：既存25種類＋第3段階45種類（新規カテゴリ40種類（3人のじゃんけん5種類を含む）・既存カテゴリの確率5種類）', () => {
  assert.equal(COUNTING_TEMPLATES.length, 25);
  assert.equal(PROBABILITY_TEMPLATES.length, 45);
  assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, 70);
  const byGroup = {};
  for (const t of PROBABILITY_TEMPLATES) byGroup[t.categoryGroup] = (byGroup[t.categoryGroup] ?? 0) + 1;
  assert.deepEqual(
    { coin: byGroup.coin, dice: byGroup.dice, ball: byGroup.ball, lottery: byGroup.lottery, janken: byGroup.janken, roulette: byGroup.roulette, complement: byGroup.complement },
    { coin: 6, dice: 8, ball: 6, lottery: 4, janken: 8, roulette: 3, complement: 5 },
  );
  for (const t of PROBABILITY_TEMPLATES) assert.deepEqual(t.grades, ['junior2'], t.id);
});

const summary = [];
for (const template of PROBABILITY_TEMPLATES) {
  test(`大量生成（確率）：${template.id}（100問以上を独立した列挙・判定と照合）`, () => {
    const combos = (template.learningContents ?? ['counting']).flatMap((learningContent) => Object.entries(template.supports)
      .flatMap(([type, diffs]) => diffs.map((difficulty) => ({ type, difficulty, learningContent }))));
    const perCombo = Math.ceil(MIN_PER_TEMPLATE / combos.length);
    let ok = 0;
    let failed = 0;
    let extreme = 0;
    const problems = [];
    for (const { type, difficulty, learningContent } of combos) {
      for (let seed = 1; seed <= perCombo; seed += 1) {
        const q = generateFromTemplate(template, {
          type, difficulty, learningContent, rng: createRng(seed * 7919 + difficulty * 17 + type.length), pools,
        });
        if (!q) { failed += 1; continue; }
        ok += 1;
        if (q.probabilityConfig?.allowExtremeProbability) extreme += 1;
        problems.push(...inspect(q, template));
      }
    }
    summary.push({ id: template.id, ok, extreme });
    assert.deepEqual(problems.slice(0, 5), [], `${problems.length} 件の問題`);
    assert.ok(ok >= MIN_PER_TEMPLATE, `${template.id}: 生成成功 ${ok} 件`);
    assert.equal(failed, 0, `${template.id}: 生成失敗 ${failed} 件`);
  });
}

test('合計4,000問以上の確率・反対の場合の生成問題を検証した／確率0・1の問題は一部だけ', () => {
  const total = summary.reduce((a, s) => a + s.ok, 0);
  const extreme = summary.reduce((a, s) => a + s.extreme, 0);
  assert.ok(total >= 4000, `検証した問題数 ${total}`);
  assert.ok(extreme > 0 && extreme / total < 0.05, `確率0・1の問題 ${extreme}/${total}`);
  console.log(`  検証した確率の自動生成問題：${total}問（うち確率0・1：${extreme}問）`);
});

test('同じシードからは同じ問題が生成される（再現性）', () => {
  for (const template of PROBABILITY_TEMPLATES) {
    for (const learningContent of template.learningContents) {
      for (const [type, diffs] of Object.entries(template.supports)) {
        const difficulty = diffs[diffs.length - 1];
        const a = generateFromTemplate(template, { type, difficulty, learningContent, rng: createRng(4242), pools });
        const b = generateFromTemplate(template, { type, difficulty, learningContent, rng: createRng(4242), pools });
        const strip = ({ id, ...rest }) => rest;
        assert.deepEqual(strip(a), strip(b), `${template.id} ${type} ${learningContent}`);
      }
    }
  }
});

test('樹形図の上限（24通り）を超える条件は樹形図で作らない（6個の玉から戻さず2個 → 表のみ）', () => {
  const t = PROBABILITY_TEMPLATES.find((x) => x.id === 'ball-without-replacement');
  for (let seed = 1; seed <= 40; seed += 1) {
    const q = generateFromTemplate(t, { type: 'tree', difficulty: 2, learningContent: 'probability', rng: createRng(seed), pools });
    assert.ok(q.totalCount <= 24 && q.items.length <= 5, `${q.totalCount}`);
  }
});
