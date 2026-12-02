/**
 * 問題自動生成の制御。
 * テンプレートが作った問題オブジェクトに共通の情報（ID・出典・学年・カテゴリ・シグネチャ）を付け、
 * 既存の問題データ検証（question-validator.js）と、ビルダーの上限・条件の適切さを確認してから返す。
 * 失敗した場合は最大試行回数まで作り直し、それでもだめなら null を返す（無限ループにしない）。
 */
import { TABLE_LIMITS, TREE_LIMITS } from '../config.js';
import { validateQuestion } from '../core/question-validator.js';
import { computeSignature } from './question-signature.js';
import { MAX_BLANKS } from './tree-config-generator.js';
import { findTemplates } from './template-registry.js';
import { shuffled } from '../utils/random.js';

export const GENERATION_LIMITS = Object.freeze({
  maxAttempts: 30,
  maxTreeOutcomes: TREE_LIMITS.maxOutcomes,
  maxBlanks: MAX_BLANKS,
  maxItemsPerLevel: 6,
});

let sequence = 0;
function nextId(templateId) {
  sequence += 1;
  return `gen-${templateId}-${Date.now().toString(36)}${sequence.toString(36)}`;
}

/** 樹形図・表の上限以内か */
export function isWithinBuilderLimits(question) {
  if (question.type === 'tree') {
    const cfg = question.treeConfig;
    if (cfg.depth > TREE_LIMITS.maxDepth) return false;
    if (question.totalCount > GENERATION_LIMITS.maxTreeOutcomes) return false;
    if (cfg.choicesByLevel.some((c) => c.length > GENERATION_LIMITS.maxItemsPerLevel)) return false;
    const prefixes = new Set();
    for (const o of question.correctOutcomes) for (let i = 1; i <= o.length; i += 1) prefixes.add(JSON.stringify(o.slice(0, i)));
    if (prefixes.size > TREE_LIMITS.maxTotalNodes) return false;
    let blanks = 0;
    const walk = (nodes) => { for (const n of nodes ?? []) { if (n.itemId === null) blanks += 1; walk(n.children); } };
    walk(cfg.initialTree);
    return blanks <= GENERATION_LIMITS.maxBlanks;
  }
  const cfg = question.tableConfig;
  if (cfg.rows.length > TABLE_LIMITS.maxRows || cfg.columns.length > TABLE_LIMITS.maxColumns) return false;
  return (cfg.blankCells ?? []).length <= GENERATION_LIMITS.maxBlanks;
}

/**
 * 条件つきの問題は「1 ≦ 条件に合う場合の数 ＜ すべての場合の数」にする。
 * 確率0・1を学ぶ問題（probabilityConfig.allowExtremeProbability）だけは、0通り・すべての場合も認める。
 */
export function hasAppropriateTargetCount(question) {
  if (!question.condition) return true;
  if (question.probabilityConfig?.allowExtremeProbability) return question.targetCount >= 0 && question.targetCount <= question.totalCount;
  return question.targetCount >= 1 && question.targetCount < question.totalCount;
}

/** テンプレートの出力に共通の情報を付ける */
export function finalize(raw, template, { type, difficulty }) {
  const q = {
    id: nextId(template.id),
    source: 'generated',
    templateId: template.id,
    category: raw.category ?? template.category,
    categoryGroup: template.categoryGroup,
    grade: template.grades.slice(),
    ...raw,
  };
  q.type = type;
  q.difficulty = difficulty;
  q.learningContent = raw.learningContent ?? 'counting';
  q.signature = computeSignature(q);
  return q;
}

/** 出題してよい問題か（データ検証・上限・条件の適切さ・重複） */
export function isAcceptable(q, exclude) {
  if (validateQuestion(q).length > 0) return false;
  if (!isWithinBuilderLimits(q)) return false;
  if (!hasAppropriateTargetCount(q)) return false;
  if (exclude?.has(q.signature)) return false;
  return true;
}

/**
 * 1つのテンプレートから検証済みの問題を作る。
 * @returns {object|null}
 */
export function generateFromTemplate(template, {
  type, difficulty, rng, pools, params, exclude, learningContent = 'counting',
}) {
  for (let i = 0; i < GENERATION_LIMITS.maxAttempts; i += 1) {
    let raw;
    try {
      raw = template.generate({ type, difficulty, rng, pools, params, learningContent });
    } catch (e) {
      // テンプレートの不具合は黙って出題しない（テストで検出する）
      if (typeof process !== 'undefined' && process.env?.PB_DEBUG) console.error(template.id, e);
      raw = null;
    }
    if (!raw) continue;
    if ((raw.learningContent ?? 'counting') !== learningContent) continue;
    const q = finalize(raw, template, { type, difficulty });
    if (!isAcceptable(q, exclude)) continue;
    return q;
  }
  return null;
}

/**
 * 条件（学年・カテゴリ・形式・難易度）に合うテンプレートの中から問題を1つ作る。
 * テンプレートは毎回ランダムな順に試し、だめなら次のテンプレートへ移る。
 */
export function generateQuestion({
  grade, categoryGroup, type, difficulty, rng, pools, exclude, templateId, learningContent = 'counting',
}) {
  const templates = findTemplates({
    grade, categoryGroup, type, difficulty, learningContent,
  }).filter((t) => !templateId || t.id === templateId);
  for (const template of shuffled(rng, templates)) {
    const q = generateFromTemplate(template, {
      type, difficulty, rng, pools, exclude, learningContent,
    });
    if (q) return q;
  }
  return null;
}
