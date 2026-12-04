/**
 * 第6-A段階：段位認定の3択問題の大量生成と、生成エンジンとは独立した検証。
 * コース × レベル × テンプレート × 形式 のすべての組み合わせで 100 問以上を生成し、
 * このファイル内の素朴な列挙・数学的な式で、選択肢の場合の数・3択の妥当性・答えを確かめる。
 * PB_RANK_REPORT=1 を付けて実行すると、生成の統計（形式・正解の位置・誤答の種類・時間）を表示する。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPools } from './helpers.js';
import { RANK_TEMPLATE_TABLE, LEVEL_LIMITS, rankEntries } from '../js/rank/rank-templates.js';
import {
  generateRankQuestion, validateRankQuestion, deriveSeed, rankAskText,
} from '../js/rank/rank-question-generator.js';
import { RANK_RULES, ruleDiff } from '../js/rank/rank-options.js';
import { TREE_LIMITS, TABLE_LIMITS } from '../js/config.js';
import { getTemplate } from '../js/generators/template-registry.js';

const pools = loadPools();
const PER_COMBINATION = 100;
const report = process.env.PB_RANK_REPORT === '1';

// ---------------------------------------------------------------- 独立した計算
const fact = (n) => (n <= 1 ? 1 : n * fact(n - 1));
const perm = (n, k) => fact(n) / fact(n - k);
const comb = (n, k) => perm(n, k) / fact(k);
const multichoose = (n, k) => comb(n + k - 1, k);
const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));

/** 整理方法ごとの場合の数（同じ n 個から k 回選ぶ。制限のない題材） */
function formulaCount(rule, n, k) {
  return {
    'ordered-distinct': perm(n, k),
    'unordered-distinct': comb(n, k),
    'ordered-repeat': n ** k,
    'unordered-repeat': multichoose(n, k),
  }[rule];
}

const val = (e) => (e !== null && typeof e === 'object' ? e.value ?? e.id : e);

/** 樹形図の設定から、素朴な方法で場合を列挙する（判定エンジンを使わない） */
function naiveTree(cfg) {
  let paths = [[]];
  for (let level = 0; level < cfg.depth; level += 1) {
    const next = [];
    for (const p of paths) {
      for (const id of cfg.choicesByLevel[level]) {
        if (!cfg.allowReuse && p.includes(id)) continue;
        if ((cfg.positionRules ?? []).some((r) => r.level === level && (r.disallowItems ?? []).includes(id))) continue;
        next.push([...p, id]);
      }
    }
    paths = next;
  }
  if (cfg.orderMatters === false) {
    const seen = new Set();
    paths = paths.filter((p) => {
      const key = [...p].map(String).sort().join('|');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  return paths;
}

/** 表の設定から、素朴な方法で場合を列挙する（順番を区別しないときは同じ組を1つ） */
function naiveTable(cfg, orderMatters) {
  const seen = new Set();
  const out = [];
  for (const r of cfg.rows.map(val)) {
    for (const c of cfg.columns.map(val)) {
      if (cfg.invalidCellPolicy === 'diagonal' && r === c) continue;
      if ((cfg.invalidCellRules ?? []).some((rule) => (rule.disallowValues ?? []).includes(rule.axis === 'row' ? r : c))) continue;
      const key = orderMatters ? `${r}|${c}` : [String(r), String(c)].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push([r, c]);
    }
  }
  return out;
}

/** 選択肢の場合の集まり（順番を区別しない比較のキー → 個数） */
function multisetKey(outcomes) {
  const m = new Map();
  for (const o of outcomes) {
    const k = o.map(String).sort().join('|');
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return JSON.stringify([...m.entries()].sort());
}

function hasRestriction(base) {
  if (base.type === 'tree') return (base.treeConfig.positionRules ?? []).length > 0;
  return (base.tableConfig.invalidCellRules ?? []).length > 0;
}

// ---------------------------------------------------------------- 手で確かめた値（数学的な式の確認）
test('独立した計算：代表的な場合の数と確率', () => {
  const tree = (n, k, orderMatters, allowReuse) => naiveTree({
    depth: k, choicesByLevel: Array.from({ length: k }, () => Array.from({ length: n }, (_, i) => `x${i}`)), orderMatters, allowReuse,
  }).length;
  assert.equal(tree(3, 2, true, false), 6, '3枚から2枚を並べる');
  assert.equal(tree(3, 2, false, false), 3, '3人から2人を選ぶ');
  assert.equal(tree(3, 2, true, true), 9, '3種類を2回（くり返しあり）');
  assert.equal(tree(3, 2, false, true), 6, '3種類から2つ（重複を許す組み合わせ）');
  assert.equal(tree(4, 2, false, false), 6, '4人から2人を選ぶ');
  assert.equal(tree(4, 2, true, false), 12, '4人から2人を並べる');
  // 確率：さいころ2個で同じ目 6/36 = 1/6
  const dice = naiveTable({ rows: [1, 2, 3, 4, 5, 6], columns: [1, 2, 3, 4, 5, 6] }, true);
  const same = dice.filter(([a, b]) => a === b).length;
  assert.deepEqual([same / gcd(same, dice.length), dice.length / gcd(same, dice.length)], [1, 6]);
  // 赤2・青1 の袋から、もとに戻して2回 → 2回とも赤 4/9
  const balls = naiveTable({ rows: ['r1', 'r2', 'b'], columns: ['r1', 'r2', 'b'] }, true);
  const rr = balls.filter(([a, b]) => a !== 'b' && b !== 'b').length;
  assert.equal(`${rr}/${balls.length}`, '4/9');
  // 赤2・青1 の袋から、もとに戻さずに2回 → 1回目が青 2/6 = 1/3
  const noRep = naiveTable({ rows: ['r1', 'r2', 'b'], columns: ['r1', 'r2', 'b'], invalidCellPolicy: 'diagonal' }, true);
  const firstBlue = noRep.filter(([a]) => a === 'b').length;
  assert.equal(firstBlue / noRep.length, 1 / 3);
  // さいころ2個の目の和が7 → 6/36 = 1/6
  assert.equal(dice.filter(([a, b]) => a + b === 7).length / dice.length, 1 / 6);
  // 硬貨3枚で表がちょうど1枚 → 3/8
  const coins = naiveTree({ depth: 3, choicesByLevel: [['H', 'T'], ['H', 'T'], ['H', 'T']], orderMatters: true, allowReuse: true });
  assert.equal(coins.filter((p) => p.filter((x) => x === 'H').length === 1).length / coins.length, 3 / 8);
});

// ---------------------------------------------------------------- 大量生成
const combos = [];
for (const course of Object.keys(RANK_TEMPLATE_TABLE)) {
  for (const level of Object.keys(RANK_TEMPLATE_TABLE[course]).map(Number)) {
    for (const entry of rankEntries(course, level)) {
      for (const format of Object.keys(entry.types).filter((f) => (entry.types[f] ?? []).length > 0)) {
        combos.push({
          course, level, templateId: entry.templateId, format,
        });
      }
    }
  }
}

test('登録：すべてのテンプレートが存在し、レベルごとに樹形図・表の両方を出題できる', () => {
  assert.ok(combos.length > 50);
  for (const c of combos) assert.ok(getTemplate(c.templateId), `${c.templateId} が見つからない`);
  for (const course of Object.keys(RANK_TEMPLATE_TABLE)) {
    for (const level of [1, 2, 3, 4, 5, 6]) {
      const formats = new Set(combos.filter((c) => c.course === course && c.level === level).map((c) => c.format));
      assert.deepEqual([...formats].sort(), ['table', 'tree'], `${course} L${level}`);
    }
  }
});

test(`大量生成：コース×レベル×テンプレート×形式の${combos.length}組それぞれ${PER_COMBINATION}問を独立に検証`, () => {
  const stats = {
    total: 0, failures: 0, maxMs: 0, totalMs: 0, position: { A: 0, B: 0, C: 0 }, diff: { order: 0, reuse: 0, both: 0 }, byCourse: {},
  };
  const problems = [];
  const failureReasons = {};
  for (const c of combos) {
    const signatures = new Set();
    let ok = 0;
    for (let i = 0; i < PER_COMBINATION * 2 && ok < PER_COMBINATION; i += 1) {
      const t0 = performance.now();
      const res = generateRankQuestion({
        course: c.course, level: c.level, seed: deriveSeed(20261203 + c.level, i + combos.indexOf(c) * 1000), pools, templateId: c.templateId, format: c.format,
      });
      const ms = performance.now() - t0;
      stats.maxMs = Math.max(stats.maxMs, ms);
      stats.totalMs += ms;
      const q = res.question;
      const tag = `${c.course} L${c.level} ${c.templateId} ${c.format} #${i}`;
      if (!q) {
        // テンプレートを1つに固定したときだけ起きる（題材の大きさがレベルの上限を超えた など）。本番はほかの候補で作る
        stats.failures += 1;
        failureReasons[`${c.course} L${c.level} ${c.templateId} ${c.format}: ${res.failures.at(-1)?.reason}`] = (failureReasons[`${c.course} L${c.level} ${c.templateId} ${c.format}: ${res.failures.at(-1)?.reason}`] ?? 0) + 1;
        continue;
      }
      ok += 1;
      stats.total += 1;
      signatures.add(q.signature);
      const base = q.base;
      // 基本の形
      assert.equal(q.format, c.format, tag);
      assert.equal(q.course, c.course, tag);
      assert.equal(q.options.length, 3, tag);
      assert.deepEqual(q.options.map((o) => o.id), ['A', 'B', 'C'], tag);
      const correct = q.options.filter((o) => o.isCorrect);
      assert.equal(correct.length, 1, `${tag}: 正解はちょうど1つ`);
      assert.equal(correct[0].id, q.correctOptionId, tag);
      stats.position[q.correctOptionId] += 1;
      assert.deepEqual(validateRankQuestion(q), [], tag);
      // 3つの整理方法はすべて違い、場合の集まりも違う（同等・空の選択肢はない）
      assert.equal(new Set(q.options.map((o) => o.rule)).size, 3, `${tag}: 整理方法が重複`);
      assert.equal(new Set(q.options.map((o) => multisetKey(o.outcomes))).size, 3, `${tag}: 同じ場合を表す選択肢がある`);
      for (const o of q.options) {
        assert.ok(o.outcomes.length >= 2, `${tag}: 場合が少なすぎる選択肢`);
        // 生成エンジンとは独立に列挙して、場合の数を確かめる
        const naive = base.type === 'tree'
          ? naiveTree(o.treeConfig)
          : naiveTable(o.tableConfig, RANK_RULES[o.rule].orderMatters);
        assert.equal(o.count, naive.length, `${tag}: 選択肢 ${o.id}（${o.rule}）の場合の数`);
        assert.equal(multisetKey(o.outcomes), multisetKey(naive), `${tag}: 選択肢 ${o.id} の場合の内容`);
        // 制限のない題材は、数学的な式とも一致する
        if (!hasRestriction(base)) {
          const n = base.type === 'tree' ? base.treeConfig.choicesByLevel[0].length : base.tableConfig.rows.length;
          const k = base.type === 'tree' ? base.treeConfig.depth : 2;
          assert.equal(o.count, formulaCount(o.rule, n, k), `${tag}: 選択肢 ${o.id} の式`);
        }
        // 制限：経路27以下・3階層以下・表は6×6以下
        if (base.type === 'tree') {
          assert.ok(o.count <= TREE_LIMITS.maxOutcomes && o.treeConfig.depth <= 3, `${tag}: 樹形図が大きすぎる`);
          assert.ok(o.count <= LEVEL_LIMITS[c.level].tree, `${tag}: レベルの上限`);
        } else {
          assert.ok(o.tableConfig.rows.length <= Math.min(TABLE_LIMITS.maxRows, 6) && o.tableConfig.columns.length <= 6, `${tag}: 表が大きすぎる`);
          assert.ok(o.tableConfig.rows.length <= LEVEL_LIMITS[c.level].side, `${tag}: レベルの上限（表）`);
        }
        if (!o.isCorrect) {
          assert.equal(o.diff, ruleDiff(q.correctRule, o.rule), tag);
          stats.diff[o.diff] += 1;
          assert.ok(o.reason && o.reason.length > 10, `${tag}: 誤答の説明がない`);
        }
      }
      // 正しい図の場合の数 = 問題のすべての場合の数
      assert.equal(correct[0].count, base.totalCount, `${tag}: 正しい図の場合の数`);
      // 答え
      if (c.course === 'counting') {
        assert.equal(q.answer.type, 'integer', tag);
        assert.ok([base.targetCount, base.totalCount].includes(q.answer.value), `${tag}: 場合の数の答え`);
      } else {
        assert.equal(q.answer.type, 'fraction', tag);
        // 正しい図は同様に確からしい（順番を区別しない・くり返しありは正解にしない）
        assert.notEqual(q.correctRule, 'unordered-repeat', `${tag}: 同様に確からしくない図が正解`);
        const g = gcd(base.targetCount, base.totalCount);
        assert.deepEqual([q.answer.numerator, q.answer.denominator], [base.targetCount / g, base.totalCount / g], `${tag}: 確率の答え`);
        assert.equal(gcd(q.answer.numerator, q.answer.denominator), 1, `${tag}: 既約分数`);
        assert.ok(q.instruction && q.instruction.length > 5, `${tag}: 整理のしかたの指示文`);
      }
      // 通常の問題（元の問題）は変えていない
      assert.equal(base.type, c.format, tag);
    }
    if (ok < PER_COMBINATION) problems.push(`${c.course} L${c.level} ${c.templateId} ${c.format}: ${ok}問しか作れない`);
    const key = `${c.course} L${c.level}`;
    stats.byCourse[key] = (stats.byCourse[key] ?? 0) + PER_COMBINATION;
  }
  if (report) {
    console.log(JSON.stringify({
      combinations: combos.length,
      generated: stats.total,
      failures: stats.failures,
      avgMs: Math.round((stats.totalMs / Math.max(1, stats.total)) * 1000) / 1000,
      maxMs: Math.round(stats.maxMs * 10) / 10,
      correctPosition: stats.position,
      distractorDiff: stats.diff,
      failureReasons,
    }, null, 1));
  }
  assert.deepEqual(problems, []);
  // テンプレート固定での失敗は少ない（5%未満）
  assert.ok(stats.failures / (stats.total + stats.failures) < 0.05, `失敗 ${stats.failures}`);
  // 正解の位置は A・B・C に偏らない
  for (const id of ['A', 'B', 'C']) {
    const share = stats.position[id] / stats.total;
    assert.ok(share > 0.27 && share < 0.40, `正解の位置 ${id}: ${Math.round(share * 100)}%`);
  }
  // 1つの条件だけを変えた誤答が中心（2つの条件を変えた誤答は補助）
  assert.ok(stats.diff.both < stats.diff.order + stats.diff.reuse);
});

test('出題：レベルだけを指定した生成（本番と同じ）も、コース・レベルごとに失敗しない', () => {
  for (const course of ['counting', 'probability']) {
    for (const level of [1, 2, 3, 4, 5, 6]) {
      const formats = { tree: 0, table: 0 };
      for (let i = 0; i < 200; i += 1) {
        const res = generateRankQuestion({
          course, level, seed: deriveSeed(4242 + level, i), pools, preferFormat: i % 2 ? 'tree' : 'table',
        });
        assert.ok(res.question, `${course} L${level} #${i}`);
        formats[res.question.format] += 1;
      }
      // 希望した形式を交互に指定すると、どちらの形式も十分に出る
      assert.ok(formats.tree >= 50 && formats.table >= 50, `${course} L${level} ${JSON.stringify(formats)}`);
    }
  }
});

test('同じシードからは同じ問題（再現できる）', () => {
  const a = generateRankQuestion({
    course: 'probability', level: 3, seed: 99, pools,
  }).question;
  const b = generateRankQuestion({
    course: 'probability', level: 3, seed: 99, pools,
  }).question;
  assert.equal(a.signature, b.signature);
  assert.deepEqual(a.options.map((o) => o.rule), b.options.map((o) => o.rule));
});

test('STEP 2 の問い：通常の問題と同じく、何の値を入れるかが分かる文（例：選び方は全部で何通りあるかな？／偶数になる確率を求めよう。）', () => {
  for (const course of ['counting', 'probability']) {
    for (const { templateId, level } of Object.entries(RANK_TEMPLATE_TABLE[course]).flatMap(([lv, list]) => list.map((e) => ({ templateId: e.templateId, level: Number(lv) })))) {
      for (let i = 0; i < 3; i += 1) {
        const q = generateRankQuestion({ course, level, seed: deriveSeed(555 + level, i), pools, templateId }).question;
        if (!q) continue;
        const ask = rankAskText(q);
        assert.ok(ask.length > 4, `${templateId}: ${ask}`);
        assert.ok(!/1から反対の場合の確率を引いて|約分できるときは/.test(ask), `${templateId}: ${ask}`);
        if (course === 'counting') assert.match(ask, /何.*[？?]$/, `${templateId}: ${ask}`);
        else assert.match(ask, /確率を求めよう。$/, `${templateId}: ${ask}`);
        assert.notEqual(ask, course === 'counting' ? '答えは何通り？' : '確率を求めよう。', `${templateId}: 具体的な問いになっていない`);
      }
    }
  }
});
