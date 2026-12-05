/**
 * 確率実験室の理論上の確率。すべての基本結果を列挙して数える（同様に確からしい基本結果：公平なコイン・サイコロ、
 * 1個1個を区別した玉・くじ、ルーレットの区画、各人の手）。色・数字などでまとめた結果を同じ確率として扱わない。
 * シミュレーションの度数は使わない（実験結果と理論値の計算は別の処理）。
 * 条件の判定は既存の条件判定エンジン（evaluateCondition）、分数は既存の約分（reduceFraction）を使う。
 * 玉・くじ・じゃんけん・ルーレットの基本結果は項目ID（red-1 など）の並びなので、条件判定には
 * experiment.conditionContext(config)（項目ID → { group, value }）を渡す（同じ色・同じ数字の判定はグループで行う）。
 */
import { evaluateCondition } from '../utils/conditions.js';
import { reduceFraction } from '../utils/fraction.js';

/** 分類の項目を列挙する（基本結果を分類して、出てくる項目を並べる） */
export function distributionCategories(outcomes, distribution) {
  const map = new Map();
  // 起こり得ない項目も並べる分類（例：くじの当たり・はずれの組み合わせ。理論値0として区別する）
  for (const cat of distribution.categories?.() ?? []) map.set(cat.id, { ...cat, outcomeIndices: [] });
  outcomes.forEach((o, index) => {
    const cat = distribution.categoryOf(o.values);
    if (!map.has(cat.id)) map.set(cat.id, { ...cat, outcomeIndices: [] });
    map.get(cat.id).outcomeIndices.push(index);
  });
  return [...map.values()].sort((a, b) => a.sort - b.sort);
}

/** 観察対象を解決する。'sum-eq:7'（数を選ぶ観察対象）、'cat:combo:HT'（グラフで選んだ分類の項目） */
export function resolveTarget(experiment, config, targetId) {
  if (typeof targetId !== 'string') return null;
  const ctx = experiment.conditionContext?.(config) ?? {};
  const check = (condition) => (values) => evaluateCondition(condition, values, ctx);
  if (targetId.startsWith('cat:')) {
    const [, distId, catId] = targetId.split(':');
    const dist = experiment.distributions(config).find((d) => d.id === distId);
    if (!dist) return null;
    const cat = distributionCategories(experiment.enumerateOutcomes(config), dist).find((c) => c.id === catId);
    if (!cat) return null;
    return {
      id: targetId,
      label: dist.categoryTargetLabel ? dist.categoryTargetLabel(cat) : `${dist.label}が「${cat.label}」`,
      group: dist.label,
      test: (values) => dist.categoryOf(values).id === catId,
    };
  }
  const [baseId, raw] = targetId.split(':');
  const def = experiment.targets(config).find((t) => t.id === baseId);
  if (!def) return null;
  if (def.param) {
    const value = def.param.values.find((v) => String(v.value) === raw)?.value;
    if (value === undefined) return null;
    const condition = def.condition(value);
    const complement = typeof def.complement === 'function' ? def.complement(value) : null;
    return {
      id: targetId,
      baseId,
      param: value,
      label: def.label(value),
      group: def.group,
      condition,
      complement,
      complementTest: complement ? check(complement.condition) : null,
      notes: def.notes ? (outcomes) => def.notes(value, outcomes) : null,
      test: check(condition),
    };
  }
  if (raw !== undefined) return null;
  const complement = def.complement ?? null;
  return {
    id: targetId,
    baseId,
    label: def.label,
    group: def.group,
    condition: def.condition,
    complement,
    complementTest: complement ? check(complement.condition) : null,
    notes: def.notes ? (outcomes) => def.notes(outcomes) : null,
    test: check(def.condition),
  };
}

/** 観察対象の初期のID（数を選ぶ観察対象は既定の数） */
export function targetIdOf(def, value = def.param?.default) {
  return def.param ? `${def.id}:${value}` : def.id;
}

/** 分類のグラフの項目をタップしたときに観察する対象のID */
export function categoryTargetId(distribution, category) {
  return distribution.categoryTarget?.(category) ?? `cat:${distribution.id}:${category.id}`;
}

function probability(count, total) {
  return { ...reduceFraction(count, total), count, total, value: total ? count / total : 0 };
}

/** 分類ごとの理論上の確率（場合の数・既約分数・値） */
export function theoryForDistribution(outcomes, distribution) {
  return distributionCategories(outcomes, distribution).map((cat) => ({
    ...cat, theory: probability(cat.outcomeIndices.length, outcomes.length),
  }));
}

/** 観察対象の理論上の確率（条件に合う基本結果・反対の場合） */
export function theoryForTarget(outcomes, target) {
  const matched = [];
  const others = [];
  outcomes.forEach((o, i) => (target.test(o.values) ? matched : others).push(i));
  const complementMatched = target.complement && target.complementTest
    ? outcomes.map((o, i) => (target.complementTest(o.values) ? i : -1)).filter((i) => i >= 0)
    : null;
  return {
    matchedIndices: matched,
    otherIndices: others,
    probability: probability(matched.length, outcomes.length),
    complement: complementMatched ? {
      label: target.complement.label, indices: complementMatched, probability: probability(complementMatched.length, outcomes.length),
    } : null,
  };
}
