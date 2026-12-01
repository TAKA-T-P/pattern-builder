/**
 * 条件判定エンジン。
 * 問題データの condition を解釈して、1つの場合（outcome）が条件に合うかを判定する。
 * eval() / new Function() は使用しない。
 *
 * outcome: 項目IDまたは値の配列。例) ["1", "2"]（樹形図）、[2, 6]（表）
 * context.itemsById: 項目ID → { value, group } の対応（樹形図用）
 */

function numericValues(values, operation) {
  for (const v of values) {
    if (typeof v !== 'number' || Number.isNaN(v)) {
      throw new Error(`演算 "${operation}" には数値が必要です（値: ${JSON.stringify(v)}）`);
    }
  }
  return values;
}

export const OPERATIONS = Object.freeze({
  sum: (values) => numericValues(values, 'sum').reduce((a, b) => a + b, 0),
  difference: (values) => {
    numericValues(values, 'difference');
    return Math.max(...values) - Math.min(...values);
  },
  product: (values) => numericValues(values, 'product').reduce((a, b) => a * b, 1),
  max: (values) => Math.max(...numericValues(values, 'max')),
  min: (values) => Math.min(...numericValues(values, 'min')),
  number: (values) => {
    numericValues(values, 'number');
    return Number(values.map((v) => String(v)).join(''));
  },
  countItem: (values, raw, condition, context) => raw.filter((id) => (
    id === condition.item || context?.itemsById?.[id]?.group === condition.item
  )).length,
  // 指定した位置（0始まり）の項目（樹形図では項目ID、表では行・列の値）。例) 先頭が A
  itemAt: (values, raw, condition) => {
    if (!Number.isInteger(condition.index) || condition.index < 0 || condition.index >= raw.length) {
      throw new Error(`itemAt の index が範囲外です: ${condition.index}`);
    }
    return raw[condition.index];
  },
  same: (values) => values.every((v) => v === values[0]),
});

function isPrime(n) {
  if (!Number.isInteger(n) || n < 2) return false;
  for (let i = 2; i * i <= n; i += 1) {
    if (n % i === 0) return false;
  }
  return true;
}

function isPerfectSquare(n) {
  if (!Number.isInteger(n) || n < 0) return false;
  const r = Math.round(Math.sqrt(n));
  return r * r === n;
}

export const COMPARISONS = Object.freeze({
  equal: { needsValue: true, test: (v, t) => v === t },
  notEqual: { needsValue: true, test: (v, t) => v !== t },
  greaterThan: { needsValue: true, test: (v, t) => v > t },
  greaterThanOrEqual: { needsValue: true, test: (v, t) => v >= t },
  lessThan: { needsValue: true, test: (v, t) => v < t },
  lessThanOrEqual: { needsValue: true, test: (v, t) => v <= t },
  multipleOf: { needsValue: true, test: (v, t) => Number.isInteger(v) && v % t === 0 },
  isEven: { needsValue: false, test: (v) => Number.isInteger(v) && v % 2 === 0 },
  isOdd: { needsValue: false, test: (v) => Number.isInteger(v) && Math.abs(v % 2) === 1 },
  isPrime: { needsValue: false, test: (v) => isPrime(v) },
  isPerfectSquare: { needsValue: false, test: (v) => isPerfectSquare(v) },
});

export const LOGIC_TYPES = Object.freeze(['and', 'or']);

/** outcome の各要素を数値などの値へ変換する */
export function resolveValues(outcome, context) {
  return outcome.map((entry) => {
    const item = context?.itemsById?.[entry];
    if (item && item.value !== undefined) return item.value;
    return entry;
  });
}

/**
 * 条件データの形式を検証する。問題がなければ空配列を返す。
 */
export function validateCondition(condition, path = 'condition') {
  const errors = [];
  if (!condition || typeof condition !== 'object') {
    return [`${path}: 条件がオブジェクトではありません`];
  }
  if ('logic' in condition) {
    if (!LOGIC_TYPES.includes(condition.logic)) {
      errors.push(`${path}.logic: 未対応の論理演算 "${condition.logic}"`);
    }
    if (!Array.isArray(condition.conditions) || condition.conditions.length === 0) {
      errors.push(`${path}.conditions: 条件の配列が必要です`);
    } else {
      condition.conditions.forEach((c, i) => {
        errors.push(...validateCondition(c, `${path}.conditions[${i}]`));
      });
    }
    return errors;
  }
  if (!Object.hasOwn(OPERATIONS, condition.operation)) {
    errors.push(`${path}.operation: 未対応の演算 "${condition.operation}"`);
  }
  const comparison = COMPARISONS[condition.comparison];
  if (!Object.hasOwn(COMPARISONS, condition.comparison)) {
    errors.push(`${path}.comparison: 未対応の比較 "${condition.comparison}"`);
  } else if (comparison.needsValue && !('value' in condition)) {
    errors.push(`${path}.value: 比較 "${condition.comparison}" には value が必要です`);
  }
  if (condition.comparison === 'multipleOf'
    && (!Number.isInteger(condition.value) || condition.value === 0)) {
    errors.push(`${path}.value: multipleOf には0以外の整数が必要です`);
  }
  if (condition.operation === 'countItem' && typeof condition.item !== 'string') {
    errors.push(`${path}.item: countItem には item（項目IDまたはグループ）が必要です`);
  }
  if (condition.operation === 'itemAt' && (!Number.isInteger(condition.index) || condition.index < 0)) {
    errors.push(`${path}.index: itemAt には0以上の整数の index が必要です`);
  }
  return errors;
}

/**
 * 1つの場合が条件に合うかを判定する。
 * 未対応の演算・比較が含まれる場合は例外を投げる（黙って誤判定しない）。
 */
export function evaluateCondition(condition, outcome, context = {}) {
  if (!condition) return true;
  if ('logic' in condition) {
    if (condition.logic === 'and') {
      return condition.conditions.every((c) => evaluateCondition(c, outcome, context));
    }
    if (condition.logic === 'or') {
      return condition.conditions.some((c) => evaluateCondition(c, outcome, context));
    }
    throw new Error(`未対応の論理演算: ${condition.logic}`);
  }
  const operation = OPERATIONS[condition.operation];
  const comparison = COMPARISONS[condition.comparison];
  if (!Object.hasOwn(OPERATIONS, condition.operation)) {
    throw new Error(`未対応の演算: ${condition.operation}`);
  }
  if (!Object.hasOwn(COMPARISONS, condition.comparison)) {
    throw new Error(`未対応の比較: ${condition.comparison}`);
  }
  const values = resolveValues(outcome, context);
  const computed = operation(values, outcome, condition, context);
  return comparison.test(computed, condition.value);
}
