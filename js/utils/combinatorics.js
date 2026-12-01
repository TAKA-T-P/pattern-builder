/**
 * 場合の列挙処理。
 * 固定問題の正解経路の生成・検証や、今後の問題自動生成で共通利用する。
 */
import { evaluateCondition } from './conditions.js';

/** 異なる items から length 個を選んで並べる（順列） */
export function generatePermutations(items, length) {
  const result = [];
  if (length < 0 || length > items.length) return result;
  const used = new Array(items.length).fill(false);
  const current = [];
  const walk = () => {
    if (current.length === length) {
      result.push(current.slice());
      return;
    }
    for (let i = 0; i < items.length; i += 1) {
      if (used[i]) continue;
      used[i] = true;
      current.push(items[i]);
      walk();
      current.pop();
      used[i] = false;
    }
  };
  walk();
  return result;
}

/** 異なる items から順番を区別せずに length 個を選ぶ（組み合わせ） */
export function generateCombinations(items, length) {
  const result = [];
  if (length < 0 || length > items.length) return result;
  const current = [];
  const walk = (start) => {
    if (current.length === length) {
      result.push(current.slice());
      return;
    }
    for (let i = start; i < items.length; i += 1) {
      current.push(items[i]);
      walk(i + 1);
      current.pop();
    }
  };
  walk(0);
  return result;
}

/** 階層ごとの選択肢から1つずつ選ぶすべての組（直積） */
export function generateCartesianProduct(choicesByLevel) {
  return choicesByLevel.reduce(
    (acc, choices) => acc.flatMap((prefix) => choices.map((c) => [...prefix, c])),
    [[]],
  );
}

/** 位置条件（先頭に0を使えない等）で、その階層にその項目を置けるか */
export function isItemAllowedAtLevel(config, levelIndex, itemId) {
  const rules = config?.positionRules ?? [];
  return !rules.some((rule) => rule.level === levelIndex
    && (rule.disallowItems ?? []).includes(itemId));
}

/**
 * 樹形図の設定からすべての経路（場合）を列挙する。
 * config: { depth, choicesByLevel, allowReuse, orderMatters, positionRules }
 */
export function generateTreeOutcomes(config) {
  const depth = config.depth ?? config.choicesByLevel.length;
  const outcomes = [];
  const path = [];
  const walk = (level) => {
    if (level === depth) {
      outcomes.push(path.slice());
      return;
    }
    for (const itemId of config.choicesByLevel[level]) {
      if (!config.allowReuse && path.includes(itemId)) continue;
      if (!isItemAllowedAtLevel(config, level, itemId)) continue;
      path.push(itemId);
      walk(level + 1);
      path.pop();
    }
  };
  walk(0);
  if (config.orderMatters === false) {
    const seen = new Set();
    return outcomes.filter((o) => {
      const key = outcomeKey([...o].sort());
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  return outcomes;
}

/**
 * 表の設定から、表が表すすべての場合を列挙する。
 * 返り値: [{ key, outcome: [rowValue, colValue] }]
 * - invalidCellPolicy "diagonal": 行と列が同じ値のマスは存在しない場合
 * - orderMatters false: (a,b) と (b,a) を同じ場合として1つにまとめる
 */
export function generateTableOutcomes(tableConfig) {
  const rows = tableConfig.rows.map(axisValue);
  const columns = tableConfig.columns.map(axisValue);
  const result = [];
  const seen = new Set();
  for (const r of rows) {
    for (const c of columns) {
      if (tableConfig.invalidCellPolicy === 'diagonal' && r === c) continue;
      const key = tableOutcomeKey(r, c, tableConfig.orderMatters !== false);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({ key, outcome: [r, c] });
    }
  }
  return result;
}

export function axisValue(entry) {
  if (entry !== null && typeof entry === 'object') return entry.value ?? entry.id;
  return entry;
}

export function tableOutcomeKey(rowValue, colValue, orderMatters = true) {
  if (orderMatters) return JSON.stringify([rowValue, colValue]);
  const pair = [rowValue, colValue].sort((a, b) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0));
  return JSON.stringify(pair);
}

/** 条件に合う場合だけを取り出す */
export function filterOutcomes(outcomes, condition, context = {}) {
  if (!condition) return outcomes.slice();
  return outcomes.filter((outcome) => evaluateCondition(condition, outcome, context));
}

export function outcomeKey(outcome) {
  return JSON.stringify(outcome);
}

/** 経路ごとの出現回数（重複を消さずに数える） */
export function createOutcomeFrequencyMap(outcomes) {
  const map = new Map();
  for (const outcome of outcomes) {
    const key = outcomeKey(outcome);
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return map;
}
