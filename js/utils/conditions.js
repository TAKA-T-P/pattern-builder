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
  // 第3段階：同じ色の玉などは内部IDが違うので、グループ（色・表裏など）で比べる
  // すべて同じグループか（例：2個とも同じ色）
  sameGroup: (values, raw, condition, context) => {
    const groups = raw.map((id) => groupOf(id, context));
    return groups.every((g) => g === groups[0]);
  },
  // 異なるグループの数（例：3色そろう → 3）
  distinctGroupCount: (values, raw, condition, context) => new Set(raw.map((id) => groupOf(id, context))).size,
  // 指定した位置の項目のグループ（例：1個目が赤）
  itemGroupAt: (values, raw, condition, context) => {
    if (!Number.isInteger(condition.index) || condition.index < 0 || condition.index >= raw.length) {
      throw new Error(`itemGroupAt の index が範囲外です: ${condition.index}`);
    }
    return groupOf(raw[condition.index], context);
  },
  // じゃんけんの結果（player 番目の人から見て win / lose / draw）。手は項目のグループ（rock / scissors / paper）
  jankenResult: (values, raw, condition, context) => {
    if (!Number.isInteger(condition.player) || condition.player < 0 || condition.player >= raw.length) {
      throw new Error(`jankenResult の player が範囲外です: ${condition.player}`);
    }
    return jankenResult(raw.map((id) => groupOf(id, context)), condition.player);
  },
  // じゃんけんの勝った人数（あいこは0）。例：1人だけが勝つ → equal 1、勝負がつく → greaterThanOrEqual 1
  jankenWinnerCount: (values, raw, condition, context) => jankenOutcome(raw.map((id) => groupOf(id, context))).winnerCount,
  // じゃんけんの負けた人数（あいこは0）
  jankenLoserCount: (values, raw, condition, context) => jankenOutcome(raw.map((id) => groupOf(id, context))).loserCount,
  // じゃんけんで勝った手（rock / scissors / paper。あいこは 'none'）。例：グーを出した人が勝つ → equal "rock"
  jankenWinningHand: (values, raw, condition, context) => jankenOutcome(raw.map((id) => groupOf(id, context))).winningHand ?? 'none',
});

/** 項目のグループ（グループがなければ項目IDそのもの） */
function groupOf(id, context) {
  return context?.itemsById?.[id]?.group ?? id;
}

/** グー(rock)はチョキ(scissors)に、チョキはパー(paper)に、パーはグーに勝つ */
export const JANKEN_BEATS = Object.freeze({ rock: 'scissors', scissors: 'paper', paper: 'rock' });

/**
 * じゃんけんの結果。全員が同じ手、または3種類の手がすべて出たときはあいこ。
 * それ以外（2種類の手）は、勝つ手を出した人が勝ち。
 */
export function jankenResult(hands, player) {
  const o = jankenOutcome(hands);
  if (o.isDraw) return 'draw';
  return o.winners.includes(player) ? 'win' : 'lose';
}

/**
 * じゃんけん全体の結果（2人・3人以上に共通）。
 * 出た手が1種類（全員同じ）または3種類（グー・チョキ・パーがすべて出た）ならあいこ（勝者・敗者とも0人）。
 * 2種類なら、勝つ手を出した人が勝者、もう一方の手を出した人が敗者。
 * @param {string[]} hands 人ごとの手（rock / scissors / paper）。添字は人（0：Aさん、1：Bさん、2：Cさん）
 * @returns {{ isDraw, winners: number[], losers: number[], winnerCount, loserCount, winningHand: string|null }}
 */
export function jankenOutcome(hands) {
  const kinds = [...new Set(hands)];
  if (kinds.length !== 2) {
    return {
      isDraw: true, winners: [], losers: [], winnerCount: 0, loserCount: 0, winningHand: null,
    };
  }
  const [a, b] = kinds;
  const winningHand = JANKEN_BEATS[a] === b ? a : b;
  const winners = [];
  const losers = [];
  hands.forEach((hand, i) => (hand === winningHand ? winners : losers).push(i));
  return {
    isDraw: false, winners, losers, winnerCount: winners.length, loserCount: losers.length, winningHand,
  };
}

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

export const LOGIC_TYPES = Object.freeze(['and', 'or', 'not']);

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
    // not：{ logic: "not", condition: {...} }（反対の場合）
    if (condition.logic === 'not') {
      errors.push(...validateCondition(condition.condition, `${path}.condition`));
      return errors;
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
  if (['itemAt', 'itemGroupAt'].includes(condition.operation) && (!Number.isInteger(condition.index) || condition.index < 0)) {
    errors.push(`${path}.index: ${condition.operation} には0以上の整数の index が必要です`);
  }
  if (condition.operation === 'jankenResult' && (!Number.isInteger(condition.player) || condition.player < 0)) {
    errors.push(`${path}.player: jankenResult には0以上の整数の player が必要です`);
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
    if (condition.logic === 'not') return !evaluateCondition(condition.condition, outcome, context);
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
