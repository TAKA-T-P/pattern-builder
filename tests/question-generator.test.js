/**
 * 問題自動生成の大量検証。
 * 25種類のテンプレートそれぞれについて、対応するすべての形式・難易度で複数のシードから問題を生成し、
 * 生成エンジンとは独立した列挙（このファイル内の素朴な計算）や数学的な式と照合する。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPools } from './helpers.js';
import { COUNTING_TEMPLATES as TEMPLATES, findTemplates } from '../js/generators/template-registry.js';
import { generateFromTemplate, isWithinBuilderLimits, hasAppropriateTargetCount, GENERATION_LIMITS } from '../js/generators/question-generator.js';
import { validateQuestion } from '../js/core/question-validator.js';
import { validateTree, validateTableValues } from '../js/core/answer-validator.js';
import { createTreeFromSpec, createTreeFromOutcomes } from '../js/builders/tree-builder.js';
import { buildTableModel, createTableState, getBlankCellKeys, getFillChoices } from '../js/builders/table-builder.js';
import { createRng } from '../js/utils/random.js';
import { TREE_LIMITS, TABLE_LIMITS } from '../js/config.js';

const pools = loadPools();
const MIN_PER_TEMPLATE = 100;

// ---------------------------------------------------------------- 独立した計算
const fact = (n) => (n <= 1 ? 1 : n * fact(n - 1));
const perm = (n, k) => fact(n) / fact(n - k);
const comb = (n, k) => perm(n, k) / fact(k);

/** 樹形図の設定から、素朴な方法で場合を列挙する（判定エンジンを使わない） */
function naiveTreeOutcomes(cfg) {
  let paths = [[]];
  for (let level = 0; level < cfg.depth; level += 1) {
    const next = [];
    for (const p of paths) {
      for (const id of cfg.choicesByLevel[level]) {
        if (!cfg.allowReuse && p.includes(id)) continue;
        if ((cfg.positionRules ?? []).some((r) => r.level === level && r.disallowItems.includes(id))) continue;
        next.push([...p, id]);
      }
    }
    paths = next;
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

/** 表の設定から、素朴な方法で有効な場合を数える */
function naiveTableCount(cfg) {
  const val = (e) => (e !== null && typeof e === 'object' ? e.value ?? e.id : e);
  const seen = new Set();
  for (const r of cfg.rows.map(val)) {
    for (const c of cfg.columns.map(val)) {
      if (cfg.invalidCellPolicy === 'diagonal' && r === c) continue;
      if ((cfg.invalidCellRules ?? []).some((rule) => rule.disallowValues.includes(rule.axis === 'row' ? r : c))) continue;
      const key = cfg.orderMatters === false ? [String(r), String(c)].sort().join('|') : `${r}|${c}`;
      seen.add(key);
    }
  }
  return seen.size;
}

/** 生成パラメータから、場合の数を数学的な式で求める */
function formulaTotal(q) {
  const p = q.generationParams;
  switch (p.structure) {
    case 'permutation': return perm(p.n, p.k);
    case 'combination': return comb(p.n, p.k);
    case 'product': return p.sizes.reduce((a, b) => a * b, 1);
    case 'number': {
      // 異なる数字を length 個並べ、先頭が0でないもの
      let count = 0;
      const walk = (used, len) => {
        if (len === p.length) { count += 1; return; }
        for (const d of p.digits) {
          if (used.includes(d) || (len === 0 && d === 0)) continue;
          walk([...used, d], len + 1);
        }
      };
      walk([], 0);
      return count;
    }
    default: throw new Error(`未知の structure: ${p.structure}`);
  }
}

/** 生成パラメータの条件（rule）を、問題データの condition を使わずに判定する */
function ruleMatches(rule, labels, ids) {
  const num = () => Number(labels.join(''));
  switch (rule.type) {
    case 'even': return num() % 2 === 0;
    case 'odd': return num() % 2 === 1;
    case 'multipleOf': return num() % rule.value === 0;
    case 'greaterThan': return num() > rule.value;
    case 'greaterThanOrEqual': return num() >= rule.value;
    case 'range': return num() >= rule.min && num() < rule.max;
    case 'compound': return num() >= rule.min && (rule.parity === 'isEven' ? num() % 2 === 0 : num() % 2 === 1);
    case 'digitAt': return Number(labels[rule.index]) === rule.digit;
    case 'contains': return ids.includes(rule.item);
    case 'excludes': return !ids.includes(rule.item);
    case 'itemAt': return ids[rule.index] === rule.item;
    case 'excludePair': return !(ids.includes(rule.items[0]) && ids.includes(rule.items[1]));
    default: throw new Error(`未知の rule: ${rule.type}`);
  }
}

/** 解説文の「a × b ＝ c」「a ÷ b ＝ c」の計算が正しいか */
function checkArithmetic(text) {
  const errors = [];
  for (const m of text.matchAll(/(\d+(?:\s*×\s*\d+)+)\s*＝\s*(\d+)/g)) {
    const value = m[1].split('×').map((x) => Number(x.trim())).reduce((a, b) => a * b, 1);
    if (value !== Number(m[2])) errors.push(m[0]);
  }
  for (const m of text.matchAll(/(\d+)\s*÷\s*(\d+)\s*＝\s*(\d+)/g)) {
    if (Number(m[1]) / Number(m[2]) !== Number(m[3])) errors.push(m[0]);
  }
  return errors;
}

/** ★の空欄補充：空欄に正しい項目を入れると正解になるか */
function solveFillBlank(q) {
  const cfg = q.treeConfig;
  const spec = structuredClone(cfg.initialTree);
  const correct = q.correctOutcomes;
  const fill = (nodes, prefix) => {
    const needed = [...new Set(correct.filter((o) => prefix.every((v, i) => o[i] === v)).map((o) => o[prefix.length]))];
    const fixedIds = nodes.filter((n) => n.itemId !== null).map((n) => n.itemId);
    const missing = needed.filter((id) => !fixedIds.includes(id));
    for (const n of nodes) {
      if (n.itemId === null) n.itemId = missing.shift();
      if (n.children) fill(n.children, [...prefix, n.itemId]);
    }
  };
  fill(spec, []);
  return validateTree(createTreeFromSpec(spec, cfg.depth), q);
}

function labelOf(q, id) {
  const item = q.items.find((i) => i.id === id);
  return item ? item.label : String(id);
}

/** 1問を検証して、問題があればメッセージの配列を返す */
function inspect(q) {
  const errs = [];
  const err = (m) => errs.push(`${q.templateId} ${q.type} ★${q.difficulty}: ${m}`);
  const v = validateQuestion(q);
  if (v.length) err(`データ検証 ${v.join(' / ')}`);
  if (!isWithinBuilderLimits(q)) err('上限を超えている');
  if (!hasAppropriateTargetCount(q)) err('条件に合う場合の数が不適切');
  if (q.totalCount !== formulaTotal(q)) err(`totalCount ${q.totalCount} が式の値 ${formulaTotal(q)} と違う`);
  const answer = q.steps.at(-1).countTarget === 'target' ? q.targetCount : q.totalCount;
  if (!Number.isInteger(answer) || answer < 0 || answer > 999) err(`答えがテンキーで入力できない: ${answer}`);
  if (!q.explanation.includes(String(answer))) err(`解説に答え ${answer} がない`);
  const bad = checkArithmetic(q.explanation);
  if (bad.length) err(`解説の計算が正しくない: ${bad.join(', ')}`);
  for (const step of q.steps) {
    if (!step.hints?.length || step.hints.length > 3) err(`ヒントの数 ${step.type}`);
    for (const h of step.hints ?? []) if (!h.text || /undefined|NaN|null/.test(h.text)) err(`ヒントの文 ${h.text}`);
  }
  if (/undefined|NaN|\[object/.test(q.question + q.explanation)) err('文に不正な値');
  if (/nPr|nCr|[A-Z]!|\d!/.test(q.explanation)) err('解説に公式の記号を使っている');

  if (q.type === 'tree') {
    const cfg = q.treeConfig;
    const naive = naiveTreeOutcomes(cfg);
    if (naive.length !== q.totalCount) err(`独立した列挙 ${naive.length} と totalCount ${q.totalCount} が違う`);
    const keys = new Set(q.correctOutcomes.map((o) => JSON.stringify(o)));
    if (keys.size !== q.correctOutcomes.length) err('正解の経路に重複がある');
    const ids = new Set(q.items.map((i) => i.id));
    for (const o of q.correctOutcomes) for (const id of o) if (!ids.has(id)) err(`存在しない項目 ${id}`);
    if (cfg.depth > TREE_LIMITS.maxDepth) err('階層数');
    // 問題文に登場するカード・人物（正式名）が項目にある
    for (const item of q.items) {
      if (!q.question.includes(item.full ?? item.label)) err(`問題文に項目 ${item.full ?? item.label} がない`);
    }
    if (q.condition) {
      const target = naive.filter((o) => ruleMatches(q.generationParams.rule, o.map((id) => labelOf(q, id)), o));
      if (target.length !== q.targetCount) err(`条件の独立判定 ${target.length} と targetCount ${q.targetCount} が違う`);
    }
    // 解答可能か：★は空欄を正しく埋める、★★・★★★は正しい樹形図を作る
    if (cfg.editMode === 'fill-blank') {
      if (!solveFillBlank(q).isCorrect) err('空欄補充で正解にできない');
    } else if (!validateTree(createTreeFromOutcomes(q.correctOutcomes, cfg.depth, { fixed: false }), q).isCorrect) {
      err('正しい樹形図が正解と判定されない');
    }
    if (cfg.editMode === 'free' && q.difficulty === 2) {
      const tops = new Set(q.correctOutcomes.map((o) => o[0]));
      if (cfg.initialTree.some((n) => !tops.has(n.itemId))) err('第1階層に不要な枝がある');
    }
  } else {
    const cfg = q.tableConfig;
    if (cfg.rows.length > TABLE_LIMITS.maxRows || cfg.columns.length > TABLE_LIMITS.maxColumns) err('表の大きさ');
    const naive = naiveTableCount(cfg);
    if (naive !== q.totalCount) err(`独立した数え上げ ${naive} と totalCount ${q.totalCount} が違う`);
    const model = buildTableModel(q);
    const blanks = getBlankCellKeys(model);
    if (blanks.length > GENERATION_LIMITS.maxBlanks) err('空欄が多すぎる');
    for (const k of blanks) if (model.cells[k].expectedValue === null) err('空欄が無効マス');
    if (blanks.length && cfg.fillInput?.type !== 'numpad') {
      const choices = getFillChoices(model);
      for (const k of blanks) if (!choices.includes(String(model.cells[k].expectedValue))) err('選択肢に答えがない');
      if (choices.length > 8) err(`選択肢が多すぎる ${choices.length}`);
    }
    if (blanks.length) {
      const state = createTableState(model);
      for (const k of blanks) state.cells[k].inputValue = String(model.cells[k].expectedValue);
      if (!validateTableValues(model, state).isCorrect) err('空欄を正しく埋めても正解にならない');
    }
    if (q.condition) {
      const val = (e) => (e !== null && typeof e === 'object' ? e.value ?? e.id : e);
      const lab = (e) => (e !== null && typeof e === 'object' ? e.label : String(e));
      const seen = new Set();
      let target = 0;
      for (const r of cfg.rows) {
        for (const c of cfg.columns) {
          const rv = val(r);
          const cv = val(c);
          if (cfg.invalidCellPolicy === 'diagonal' && rv === cv) continue;
          if ((cfg.invalidCellRules ?? []).some((rule) => rule.disallowValues.includes(rule.axis === 'row' ? rv : cv))) continue;
          const key = cfg.orderMatters === false ? [String(rv), String(cv)].sort().join('|') : `${rv}|${cv}`;
          if (seen.has(key)) continue;
          seen.add(key);
          if (ruleMatches(q.generationParams.rule, [lab(r), lab(c)], [rv, cv])) target += 1;
        }
      }
      if (target !== q.targetCount) err(`条件の独立判定 ${target} と targetCount ${q.targetCount} が違う`);
    }
  }
  return errs;
}

// ---------------------------------------------------------------- テスト
test('テンプレートは25種類・小6向け6カテゴリをすべて含む', () => {
  assert.equal(TEMPLATES.length, 25);
  const groups = new Set(TEMPLATES.map((t) => t.categoryGroup));
  assert.deepEqual([...groups].sort(), ['combination', 'match', 'menu', 'number', 'people', 'permutation']);
  assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, 25);
  for (const t of TEMPLATES) assert.ok(t.grades.includes('elementary6'), t.id);
  assert.equal(findTemplates({ categoryGroup: 'match', type: 'tree' }).length, 0, '試合は表のみ');
  // どの難易度・形式でも、小6の6カテゴリのうち表に対応するものがある
  for (const d of [1, 2, 3]) {
    for (const type of ['tree', 'table']) assert.ok(findTemplates({ grade: 'elementary6', type, difficulty: d }).length > 0);
  }
});

const summary = [];

for (const template of TEMPLATES) {
  test(`大量生成：${template.id}（100問以上を独立した計算と照合）`, () => {
    const combos = Object.entries(template.supports).flatMap(([type, diffs]) => diffs.map((difficulty) => ({ type, difficulty })));
    const perCombo = Math.ceil(MIN_PER_TEMPLATE / combos.length);
    let ok = 0;
    let failed = 0;
    const problems = [];
    for (const { type, difficulty } of combos) {
      for (let seed = 1; seed <= perCombo; seed += 1) {
        const q = generateFromTemplate(template, { type, difficulty, rng: createRng(seed * 104729 + difficulty * 31 + type.length), pools });
        if (!q) { failed += 1; continue; }
        ok += 1;
        problems.push(...inspect(q));
      }
    }
    summary.push({ id: template.id, ok, failed, combos: combos.length });
    assert.deepEqual(problems.slice(0, 5), [], `${problems.length} 件の問題`);
    assert.ok(ok >= MIN_PER_TEMPLATE, `${template.id}: 生成成功 ${ok} 件`);
    assert.equal(failed, 0, `${template.id}: 生成失敗 ${failed} 件`);
  });
}

test('合計2,500問以上の自動生成問題を検証した', () => {
  const total = summary.reduce((a, s) => a + s.ok, 0);
  assert.ok(total >= 2500, `検証した問題数 ${total}`);
  console.log(`  検証した自動生成問題：${total}問（${summary.map((s) => `${s.id}:${s.ok}`).join(', ')}）`);
});

test('同じシードからは同じ問題が生成される（再現性）', () => {
  for (const template of TEMPLATES) {
    for (const [type, diffs] of Object.entries(template.supports)) {
      const difficulty = diffs[diffs.length - 1];
      const a = generateFromTemplate(template, { type, difficulty, rng: createRng(777), pools });
      const b = generateFromTemplate(template, { type, difficulty, rng: createRng(777), pools });
      const strip = ({ id, ...rest }) => rest;
      assert.deepEqual(strip(a), strip(b), `${template.id} ${type}`);
    }
  }
});

test('生成に失敗するテンプレートでも無限ループにならず null を返す', () => {
  const broken = {
    id: 'broken', categoryGroup: 'number', category: 'x', grades: ['elementary6'], supports: { tree: [1] },
    calls: 0,
    generate() { this.calls += 1; return null; },
  };
  assert.equal(generateFromTemplate(broken, { type: 'tree', difficulty: 1, rng: createRng(1), pools }), null);
  assert.equal(broken.calls, GENERATION_LIMITS.maxAttempts);
  const throwing = { ...broken, calls: 0, generate() { throw new Error('bug'); } };
  assert.equal(generateFromTemplate(throwing, { type: 'tree', difficulty: 1, rng: createRng(1), pools }), null);
});
