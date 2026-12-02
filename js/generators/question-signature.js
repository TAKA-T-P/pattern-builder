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
    if (condition.logic === 'not') return { logic: 'not', condition: normalizeCondition(condition.condition, labelOf) };
    const parts = condition.conditions.map((c) => JSON.stringify(normalizeCondition(c, labelOf))).sort();
    return { logic: condition.logic, conditions: parts };
  }
  const c = { ...condition };
  if (c.item !== undefined) c.item = labelOf(c.item);
  if (c.operation === 'itemAt' && c.value !== undefined) c.value = labelOf(c.value);
  return stable(c);
}

/**
 * 確率の問題で重複判定に加える情報：学習内容・反対の場合を使うか（反対の条件）・反対の条件を選ぶか。
 * 戻すかどうか（reuse・無効マス）・回数（階層）・条件・順番の区別は、もとのシグネチャに含まれている。
 */
function probabilityPart(question, labelOf) {
  if ((question.learningContent ?? 'counting') === 'counting') return {};
  return {
    lc: question.learningContent,
    comp: normalizeCondition(question.complementCondition, labelOf),
    choose: Array.isArray(question.complementChoices),
  };
}

/** 学習内容を除いたシグネチャ（場合の数と確率で同じ題材・同じ条件の問題を、続けて出題しないために使う） */
export function computeBaseSignature(question) {
  return computeSignature({ ...question, learningContent: 'counting', complementCondition: undefined, complementChoices: undefined, steps: question.steps?.filter((s) => s.type !== 'calculate-probability') }, { base: true });
}

export function computeSignature(question, { base = false } = {}) {
  const group = question.categoryGroup ?? question.category ?? '';
  const countStep = base ? null : question.steps?.[question.steps.length - 1];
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
      ...probabilityPart(question, labelOf),
    }));
  }
  const cfg = question.tableConfig;
  // 項目（玉・区画など）を使う表は、内部IDではなく表示ラベルで比べる
  const tableItems = Object.fromEntries((question.items ?? []).map((i) => [i.id, i]));
  const axis = (entries) => sortedLabels(entries.map((e) => (e !== null && typeof e === 'object' ? (e.label ?? e.value ?? e.id) : (tableItems[e]?.label ?? e))));
  const valueToLabel = new Map();
  for (const e of [...cfg.rows, ...cfg.columns]) {
    if (e !== null && typeof e === 'object') valueToLabel.set(e.value ?? e.id, e.label ?? String(e.value ?? e.id));
  }
  const labelOf = (v) => (valueToLabel.has(v) ? valueToLabel.get(v) : (tableItems[v]?.label ?? String(v)));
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
    ...probabilityPart(question, labelOf),
  }));
}
