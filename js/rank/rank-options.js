/**
 * 段位認定（第6-A段階）：3択の樹形図・表の選択肢を作る（DOM に依存しない）。
 *
 * 誤答の選択肢は、正しい図の枝やマスを一部だけ変えるのではなく、数学的な整理方法そのものを変えて作る。
 * 整理方法は「順番を区別するか（orderMatters）」と「同じものを再使用できるか（allowReuse）」の 4 通り。
 *
 *   ordered-distinct   順番を区別する・再使用しない（順列）
 *   unordered-distinct 順番を区別しない・再使用しない（組み合わせ）
 *   ordered-repeat     順番を区別する・再使用する（重複を許す並べ方）
 *   unordered-repeat   順番を区別しない・再使用する（重複を許す組み合わせ）
 *
 * 選択肢の経路（場合）は、既存の列挙処理（generateTreeOutcomes / 表のマス）で、その整理方法のもとで完全に列挙する。
 * 誤答の図も、その（誤った）前提のもとでは一貫した図になる。
 */
import { TABLE_LIMITS, TREE_LIMITS } from '../config.js';
import {
  axisValue, createItemOrder, generateTreeOutcomes, getTableInvalidReason,
} from '../utils/combinatorics.js';
import { CELL_KINDS, buildTableModel } from '../builders/table-builder.js';

export const RANK_RULES = Object.freeze({
  'ordered-distinct': Object.freeze({
    id: 'ordered-distinct', orderMatters: true, allowReuse: false, label: '順番を区別する・同じものは使わない',
  }),
  'unordered-distinct': Object.freeze({
    id: 'unordered-distinct', orderMatters: false, allowReuse: false, label: '順番を区別しない・同じものは使わない',
  }),
  'ordered-repeat': Object.freeze({
    id: 'ordered-repeat', orderMatters: true, allowReuse: true, label: '順番を区別する・同じものを何度でも使う',
  }),
  'unordered-repeat': Object.freeze({
    id: 'unordered-repeat', orderMatters: false, allowReuse: true, label: '順番を区別しない・同じものを何度でも使う',
  }),
});

export const RULE_IDS = Object.freeze(Object.keys(RANK_RULES));

/** 正しい整理方法から変えた条件（誤答の理由の分類。学習記録の誤答分析に使う） */
export const DIFF_KINDS = Object.freeze({ ORDER: 'order', REUSE: 'reuse', BOTH: 'both' });

export function ruleId(orderMatters, allowReuse) {
  return `${orderMatters ? 'ordered' : 'unordered'}-${allowReuse ? 'repeat' : 'distinct'}`;
}

/** 2つの整理方法で違う条件（同じなら null） */
export function ruleDiff(a, b) {
  const ra = RANK_RULES[a];
  const rb = RANK_RULES[b];
  const order = ra.orderMatters !== rb.orderMatters;
  const reuse = ra.allowReuse !== rb.allowReuse;
  if (order && reuse) return DIFF_KINDS.BOTH;
  if (order) return DIFF_KINDS.ORDER;
  if (reuse) return DIFF_KINDS.REUSE;
  return null;
}

/** 問題（通常の問題オブジェクト）の整理方法 */
export function ruleOfQuestion(q) {
  if (q.type === 'tree') {
    const cfg = q.treeConfig;
    return ruleId(cfg.orderMatters !== false, Boolean(cfg.allowReuse));
  }
  const cfg = q.tableConfig;
  return ruleId(cfg.orderMatters !== false, cfg.invalidCellPolicy !== 'diagonal');
}

/**
 * 整理方法を変えられる題材か：どの回（階層・行と列）も同じものの集まりから選ぶ問題だけ。
 * 例：メニュー（主食と飲み物）や2台の違うルーレットは、順番・再使用を変えても図が変わらないので対象外。
 */
export function isSymmetricSource(q) {
  if (q.type === 'tree') {
    const levels = q.treeConfig.choicesByLevel ?? [];
    if (levels.length < 2) return false;
    const first = JSON.stringify(levels[0]);
    return levels.every((c) => JSON.stringify(c) === first);
  }
  const cfg = q.tableConfig;
  const rows = cfg.rows.map(axisValue);
  const cols = cfg.columns.map(axisValue);
  return rows.length >= 2 && JSON.stringify(rows) === JSON.stringify(cols);
}

/** 順番を区別しない場合の比較用キー（項目の並び順で並べ替える） */
function sortedKey(path, order) {
  const rank = (id) => (order.has(id) ? order.get(id) : Number.MAX_SAFE_INTEGER);
  return JSON.stringify([...path].sort((a, b) => rank(a) - rank(b) || (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0)));
}

function itemOrderOf(q) {
  if (q.type === 'tree') return createItemOrder(q.treeConfig);
  return new Map(q.tableConfig.rows.map(axisValue).map((v, i) => [v, i]));
}

/**
 * 選択肢の正規化したキー：各場合を「並べ替えたキー → 個数」に集計して並べたもの。
 * 上三角と下三角のように、同じ整理方法を別の向きで表しただけの図は同じキーになる（誤答として区別しない）。
 * 結果の数が同じでも、含まれる場合が違えば別のキーになる。
 */
export function normalizeOutcomes(outcomes, order) {
  const counts = new Map();
  for (const o of outcomes) {
    const k = sortedKey(o, order);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return JSON.stringify([...counts.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1])));
}

/** 樹形図の大きさ（ノード数・1つのノードの子の数の最大） */
export function treeSize(outcomes) {
  const prefixes = new Set();
  const children = new Map();
  for (const o of outcomes) {
    for (let i = 1; i <= o.length; i += 1) {
      const key = JSON.stringify(o.slice(0, i));
      if (!prefixes.has(key)) {
        prefixes.add(key);
        const parent = JSON.stringify(o.slice(0, i - 1));
        children.set(parent, (children.get(parent) ?? 0) + 1);
      }
    }
  }
  return { nodes: prefixes.size, maxChildren: Math.max(0, ...children.values()) };
}

/** 表の選択肢：その整理方法のもとで数えるマス（場合）と、マスの種類（無効・重ねて数えない） */
function enumerateTableRule(q, rule) {
  const r = RANK_RULES[rule];
  const base = q.tableConfig;
  const cfg = {
    ...base,
    invalidCellPolicy: r.allowReuse ? 'none' : 'diagonal',
    orderMatters: true,
    selectionRule: 'any-orientation',
    showInvalidCells: true,
    showCellValues: true,
    blankCells: [],
  };
  const order = itemOrderOf(q);
  const rows = base.rows.map(axisValue);
  const cols = base.columns.map(axisValue);
  const outcomes = [];
  const kinds = {};
  const seen = new Set();
  rows.forEach((rv, ri) => cols.forEach((cv, ci) => {
    const ref = `${ri}:${ci}`;
    if (getTableInvalidReason(cfg, rv, cv)) {
      kinds[ref] = CELL_KINDS.INVALID;
      return;
    }
    if (!r.orderMatters) {
      // 順番を区別しない：同じ組み合わせは最初に現れたマス（行の上から順）だけを数える
      const key = sortedKey([rv, cv], order);
      if (seen.has(key)) {
        kinds[ref] = CELL_KINDS.DUPLICATE;
        return;
      }
      seen.add(key);
    }
    kinds[ref] = CELL_KINDS.VALID;
    outcomes.push([rv, cv]);
  }));
  return { outcomes, cellKinds: kinds, tableConfig: cfg };
}

/**
 * 1つの整理方法で、その題材のすべての場合を列挙する。
 * @returns {{ rule, outcomes, count, key, valid, reason, treeConfig?, tableConfig?, cellKinds? }}
 */
export function enumerateRule(q, rule) {
  const r = RANK_RULES[rule];
  const order = itemOrderOf(q);
  let option;
  if (q.type === 'tree') {
    const treeConfig = {
      ...q.treeConfig,
      allowReuse: r.allowReuse,
      orderMatters: r.orderMatters,
      combinationRule: 'ascending',
      initialTree: [],
      editMode: 'free',
    };
    // 階層数・選択肢を変えずに列挙する（大きすぎる図は列挙しない：最大 6^3 = 216 経路なので安全）
    const outcomes = generateTreeOutcomes(treeConfig);
    option = { rule, outcomes, treeConfig };
    const size = treeSize(outcomes);
    if (outcomes.length === 0) option.reason = 'empty';
    else if (outcomes.length > TREE_LIMITS.maxOutcomes) option.reason = 'too-many-outcomes';
    else if (size.nodes > TREE_LIMITS.maxTotalNodes) option.reason = 'too-many-nodes';
    else if (size.maxChildren > TREE_LIMITS.maxChildrenPerNode) option.reason = 'too-many-children';
    else if (outcomes.length < 2) option.reason = 'too-few-outcomes';
  } else {
    const t = enumerateTableRule(q, rule);
    option = { rule, ...t };
    if (q.tableConfig.rows.length > TABLE_LIMITS.maxRows || q.tableConfig.columns.length > TABLE_LIMITS.maxColumns) option.reason = 'table-too-large';
    else if (t.outcomes.length < 2) option.reason = t.outcomes.length === 0 ? 'empty' : 'too-few-outcomes';
  }
  option.count = option.outcomes.length;
  option.key = normalizeOutcomes(option.outcomes, order);
  option.valid = !option.reason;
  return option;
}

/** 4つの整理方法をすべて列挙する */
export function enumerateAllRules(q) {
  return RULE_IDS.map((id) => enumerateRule(q, id));
}

/**
 * 正しい整理方法と、誤答 2 つを選ぶ。
 * 1つの条件だけを変えた誤答を優先し、2種類そろわないときだけ 2 つの条件を変えた誤答を使う。
 * 確率の問題では、正しい図の各場合が同様に確からしいことが必要（順番を区別しない・再使用ありは正解にしない）。
 * @returns {{ ok: true, correct, distractors } | { ok: false, reason }}
 */
export function selectRankOptions(q, { probability = false } = {}) {
  if (!isSymmetricSource(q)) return { ok: false, reason: 'not-symmetric' };
  const correctRule = ruleOfQuestion(q);
  if (probability && correctRule === 'unordered-repeat') return { ok: false, reason: 'not-equiprobable' };
  const all = enumerateAllRules(q);
  const correct = all.find((o) => o.rule === correctRule);
  if (!correct.valid) return { ok: false, reason: `correct-${correct.reason}` };
  const candidates = all
    .filter((o) => o.rule !== correctRule && o.valid && o.key !== correct.key)
    .map((o) => ({ ...o, diff: ruleDiff(correctRule, o.rule) }));
  const chosen = [];
  const keys = new Set([correct.key]);
  const byPriority = [...candidates.filter((o) => o.diff !== DIFF_KINDS.BOTH), ...candidates.filter((o) => o.diff === DIFF_KINDS.BOTH)];
  for (const o of byPriority) {
    if (chosen.length === 2) break;
    if (keys.has(o.key)) continue;
    keys.add(o.key);
    chosen.push(o);
  }
  if (chosen.length < 2) return { ok: false, reason: 'not-enough-distractors' };
  return { ok: true, correct: { ...correct, diff: null }, distractors: chosen };
}

/** 表の選択肢を描画するための表のモデル（読み取り専用。重ねて数えないマスを DUPLICATE にする） */
export function buildOptionTableModel(baseQuestion, option) {
  const model = buildTableModel({
    ...baseQuestion, tableConfig: option.tableConfig, condition: null, complementCondition: null,
  });
  model.rows.forEach((r, ri) => model.columns.forEach((c, ci) => {
    const kind = option.cellKinds[`${ri}:${ci}`];
    const cell = model.cells[`${r.id}:${c.id}`];
    if (kind === CELL_KINDS.DUPLICATE) cell.kind = CELL_KINDS.DUPLICATE;
  }));
  return model;
}
