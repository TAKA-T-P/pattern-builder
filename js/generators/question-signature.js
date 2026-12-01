/**
 * 問題の重複判定用シグネチャ。
 * 問題IDとは別に、問題の数学的な内容（題材・項目の集合・階層・条件など）から文字列を作る。
 * 固定問題と自動生成問題の両方に同じ方法で計算するので、実質的に同じ問題の重複出題を防げる。
 *
 * - 数字カードの並び順など、順序に意味のないものは並べ替えてから比べる
 *   例) 1・2・3 と 3・1・2 のカードから2けたの偶数を作る問題は同じ
 * - 階層（1枚目・2枚目、主食・飲み物…）や表の行・列の役割は入れ替えない
 * - 題材（階層の見出し・カテゴリ）や条件が違えば別の問題として扱う
 */

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, stable(value[k])]));
  }
  return value;
}

function sortedLabels(list) {
  return [...list].map(String).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** 条件の項目IDを表示ラベル（数字なら値）に置き換えて比較できる形にする */
function normalizeCondition(condition, labelOf) {
  if (!condition) return null;
  if ('logic' in condition) {
    const parts = condition.conditions.map((c) => JSON.stringify(normalizeCondition(c, labelOf))).sort();
    return { logic: condition.logic, conditions: parts };
  }
  const c = { ...condition };
  if (c.item !== undefined) c.item = labelOf(c.item);
  if (c.operation === 'itemAt' && c.value !== undefined) c.value = labelOf(c.value);
  return stable(c);
}

export function computeSignature(question) {
  const group = question.categoryGroup ?? question.category ?? '';
  const countStep = question.steps?.[question.steps.length - 1];
  if (question.type === 'tree') {
    const cfg = question.treeConfig;
    const items = Object.fromEntries((question.items ?? []).map((i) => [i.id, i]));
    const labelOf = (id) => {
      const item = items[id];
      if (!item) return String(id);
      return item.value !== undefined ? String(item.value) : item.label;
    };
    return JSON.stringify(stable({
      t: 'tree',
      g: group,
      depth: cfg.depth,
      titles: cfg.levelLabels ?? [],
      order: cfg.orderMatters !== false,
      reuse: Boolean(cfg.allowReuse),
      levels: cfg.choicesByLevel.map((choices) => sortedLabels(choices.map(labelOf))),
      pos: (cfg.positionRules ?? []).map((r) => ({ level: r.level, items: sortedLabels((r.disallowItems ?? []).map(labelOf)) })),
      cond: normalizeCondition(question.condition, labelOf),
      count: countStep?.countTarget ?? 'all',
    }));
  }
  const cfg = question.tableConfig;
  const axis = (entries) => sortedLabels(entries.map((e) => (e !== null && typeof e === 'object' ? (e.label ?? e.value ?? e.id) : e)));
  const valueToLabel = new Map();
  for (const e of [...cfg.rows, ...cfg.columns]) {
    if (e !== null && typeof e === 'object') valueToLabel.set(e.value ?? e.id, e.label ?? String(e.value ?? e.id));
  }
  const labelOf = (v) => (valueToLabel.has(v) ? valueToLabel.get(v) : String(v));
  return JSON.stringify(stable({
    t: 'table',
    g: group,
    titles: [cfg.rowTitle ?? '', cfg.columnTitle ?? ''],
    rows: axis(cfg.rows),
    cols: axis(cfg.columns),
    op: cfg.cellOperation ?? 'none',
    invalid: cfg.invalidCellPolicy ?? 'none',
    rules: (cfg.invalidCellRules ?? []).map((r) => ({ axis: r.axis, values: sortedLabels(r.disallowValues.map(labelOf)) })),
    order: cfg.orderMatters !== false,
    cond: normalizeCondition(question.condition, labelOf),
    count: countStep?.countTarget ?? 'all',
  }));
}
