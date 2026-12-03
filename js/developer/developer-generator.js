/**
 * 開発者確認画面：テンプレートを指定した問題の生成（通常の自動生成エンジンをそのまま使う）。
 * DOM には依存しない（ユニットテストで確かめる）。
 *
 * - 問題は question-generator.js の generateFromTemplate（通常の出題と同じ検証・上限・再試行）で作る。
 *   開発者用に別の生成ロジックは持たない。失敗しても、ほかのテンプレートの問題で補わない
 * - 1問ごとにシードを決め、createRng(シード) の乱数で生成する。再試行も同じ乱数の続きで行うので、
 *   同じアプリのバージョン・テンプレート・学習内容・出題形式・難易度・シードなら、同じ問題になる
 *   （問題IDは生成した時刻を含むので変わる。内容はシグネチャで比べる）
 * - 失敗したときは、同じシードで生成の各試行を再現して、失敗の理由を調べる（diagnoseGeneration）
 */
import { APP_INFO, TREE_LIMITS } from '../config.js';
import { validateQuestion } from '../core/question-validator.js';
import {
  GENERATION_LIMITS, finalize, generateFromTemplate, hasAppropriateTargetCount, isWithinBuilderLimits,
} from '../generators/question-generator.js';
import { generateComparisonPair } from '../generators/comparison-generator.js';
import { TEMPLATES, getTemplate, templateContents } from '../generators/template-registry.js';
import { createRng, randomSeed } from '../utils/random.js';

/** 複数問を生成するときの、i 問目のシード（0問目は指定したシードそのもの） */
export function seedAt(baseSeed, index) {
  return (Number(baseSeed) + Math.imul(index, 0x9e3779b1)) >>> 0;
}

/** シードの入力値を 0〜2^32-1 の整数にする（不正なら null） */
export function parseSeed(text) {
  const s = String(text ?? '').trim();
  if (!/^\d{1,10}$/.test(s)) return null;
  const n = Number(s);
  return n <= 0xffffffff ? n : null;
}

export function newSeed() {
  return randomSeed();
}

/** テンプレートが対応する条件（学年・学習内容・出題形式ごとの難易度） */
export function templateConditions(template) {
  return {
    grades: template.grades.slice(),
    contents: templateContents(template).slice(),
    supports: Object.fromEntries(Object.entries(template.supports).map(([t, d]) => [t, d.slice()])),
  };
}

/** テンプレートで選べる組み合わせ（学習内容 × 出題形式 × 難易度） */
export function templateCombos(template) {
  const combos = [];
  for (const learningContent of templateContents(template)) {
    for (const [type, difficulties] of Object.entries(template.supports)) {
      for (const difficulty of difficulties) combos.push({ learningContent, type, difficulty });
    }
  }
  return combos;
}

/** 選んだ条件をテンプレートが対応する条件に直す（対応しない形式・難易度・学習内容は選べないようにする） */
export function normalizeForm(template, form = {}) {
  const c = templateConditions(template);
  const grade = c.grades.includes(form.grade) ? form.grade : c.grades[0];
  const learningContent = c.contents.includes(form.learningContent) ? form.learningContent : c.contents[0];
  const types = Object.keys(c.supports);
  const type = types.includes(form.type) ? form.type : types[0];
  const difficulty = c.supports[type].includes(Number(form.difficulty)) ? Number(form.difficulty) : c.supports[type][0];
  return {
    ...form, templateId: template.id, grade, learningContent, type, difficulty,
  };
}

/** 再現に必要な生成条件（コピー用） */
export function reproductionInfo(cond, seed) {
  return {
    appVersion: APP_INFO.version,
    templateId: cond.templateId,
    grade: cond.grade,
    learningContent: cond.learningContent,
    type: cond.type,
    difficulty: cond.difficulty,
    seed,
  };
}

/**
 * 1問生成する（通常の生成エンジン）。
 * @returns {{ ok:boolean, seed:number, question:object|null, failure:object|null }}
 */
export function generateOne(cond, seed, pools) {
  const template = getTemplate(cond.templateId);
  if (!template) return { ok: false, seed, question: null, failure: { message: `テンプレート "${cond.templateId}" がありません`, attempts: [] } };
  const question = generateFromTemplate(template, {
    type: cond.type, difficulty: cond.difficulty, rng: createRng(seed), pools, learningContent: cond.learningContent,
  });
  if (question) return { ok: true, seed, question, failure: null };
  return { ok: false, seed, question: null, failure: diagnoseGeneration(cond, seed, pools) };
}

/**
 * 生成に失敗した理由を調べる。generateFromTemplate と同じ順で試行を再現し、試行ごとの理由を返す。
 * （問題は返さない。理由を知るためだけに使う）
 */
export function diagnoseGeneration(cond, seed, pools) {
  const template = getTemplate(cond.templateId);
  const rng = createRng(seed);
  const attempts = [];
  for (let i = 0; i < GENERATION_LIMITS.maxAttempts; i += 1) {
    let raw;
    try {
      raw = template.generate({
        type: cond.type, difficulty: cond.difficulty, rng, pools, learningContent: cond.learningContent,
      });
    } catch (e) {
      attempts.push({ attempt: i + 1, reason: 'exception', message: `テンプレートで例外：${e?.message ?? e}` });
      continue;
    }
    if (!raw) {
      attempts.push({ attempt: i + 1, reason: 'null', message: 'テンプレートが問題を作れなかった（null）' });
      continue;
    }
    if ((raw.learningContent ?? 'counting') !== cond.learningContent) {
      attempts.push({ attempt: i + 1, reason: 'content', message: `学習内容が違う（${raw.learningContent ?? 'counting'}）` });
      continue;
    }
    let q;
    try {
      q = finalize(raw, template, { type: cond.type, difficulty: cond.difficulty });
    } catch (e) {
      attempts.push({ attempt: i + 1, reason: 'exception', message: `共通情報の付加で例外：${e?.message ?? e}` });
      continue;
    }
    const errors = validateQuestion(q);
    if (errors.length) {
      attempts.push({ attempt: i + 1, reason: 'invalid', message: `問題データの検証エラー：${errors.slice(0, 3).join(' / ')}` });
      continue;
    }
    if (!isWithinBuilderLimits(q)) {
      attempts.push({
        attempt: i + 1, reason: 'limits', message: `樹形図・表の上限を超える（${q.type === 'tree' ? `${q.totalCount}通り／上限${TREE_LIMITS.maxOutcomes}` : '行列数・空欄数'}）`,
      });
      continue;
    }
    if (!hasAppropriateTargetCount(q)) {
      attempts.push({ attempt: i + 1, reason: 'target', message: `条件に合う場合の数が不適切（${q.targetCount}/${q.totalCount}）` });
      continue;
    }
    attempts.push({ attempt: i + 1, reason: 'ok', message: '受け入れ可能（重複除外がなければ出題できる）' });
    break;
  }
  const failed = attempts.filter((a) => a.reason !== 'ok');
  const counts = {};
  for (const a of failed) counts[a.reason] = (counts[a.reason] ?? 0) + 1;
  return {
    message: failed.length >= GENERATION_LIMITS.maxAttempts
      ? `${GENERATION_LIMITS.maxAttempts}回試しても条件に合う問題を作れませんでした`
      : '生成できませんでした',
    attempts,
    counts,
  };
}

/**
 * 複数問を生成する（重複した問題も除かずに「重複」と印を付ける）。
 * @param {object} cond { templateId, grade, learningContent, type, difficulty }
 * @param {number} baseSeed
 * @param {number} count
 */
export function generateBatch(cond, baseSeed, count, pools) {
  const results = [];
  const seen = new Map();
  for (let i = 0; i < count; i += 1) {
    const seed = seedAt(baseSeed, i);
    const r = generateOne(cond, seed, pools);
    const entry = {
      number: i + 1, seed, ...r, condition: { ...cond }, reproduction: reproductionInfo(cond, seed), duplicateOf: null,
    };
    if (r.ok) {
      const sig = r.question.signature;
      if (seen.has(sig)) entry.duplicateOf = seen.get(sig);
      else seen.set(sig, i + 1);
    }
    results.push(entry);
  }
  return { condition: { ...cond }, baseSeed, results, summary: summarizeBatch(results) };
}

/** 生成結果の件数（成功・異なるシグネチャ・重複・失敗） */
export function summarizeBatch(results) {
  const ok = results.filter((r) => r.ok);
  const signatures = new Set(ok.map((r) => r.question.signature));
  return {
    requested: results.length,
    succeeded: ok.length,
    failed: results.length - ok.length,
    distinct: signatures.size,
    duplicates: ok.length - signatures.size,
  };
}

export const COMPARISON_GROUPS = Object.freeze({
  both: ['people', 'permutation'],
  people: ['people'],
  permutation: ['permutation'],
});

/**
 * 並べ方と組み合わせ方の比較問題を生成する（既存の比較問題生成エンジン）。
 * @param {object} cond { type, difficulty, groups: 'both'|'people'|'permutation' }
 */
export function generateComparisonBatch(cond, baseSeed, count, pools) {
  const pairs = [];
  for (let i = 0; i < count; i += 1) {
    const seed = seedAt(baseSeed, i);
    const pair = generateComparisonPair({
      type: cond.type, difficulty: cond.difficulty, rng: createRng(seed), pools, orderedGroups: COMPARISON_GROUPS[cond.groups] ?? COMPARISON_GROUPS.both,
    });
    pairs.push({
      number: i + 1,
      seed,
      ok: Boolean(pair),
      ordered: pair?.[0] ?? null,
      unordered: pair?.[1] ?? null,
      reproduction: { appVersion: APP_INFO.version, comparison: true, ...cond, seed },
    });
  }
  return { condition: { ...cond }, baseSeed, pairs };
}

/** 一覧の絞り込み用：テンプレートの一覧（登録順） */
export function templateList() {
  return TEMPLATES.map((t) => ({
    template: t, id: t.id, categoryGroup: t.categoryGroup, category: t.category, ...templateConditions(t),
  }));
}

/** テンプレートの絞り込み（学年・学習内容・出題形式・難易度・カテゴリ・キーワード） */
export function filterTemplates(list, f) {
  const words = String(f.keyword ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((t) => {
    if (f.grade && f.grade !== 'all' && !t.grades.includes(f.grade)) return false;
    if (f.content && f.content !== 'all' && !t.contents.includes(f.content)) return false;
    if (f.type && f.type !== 'all' && !t.supports[f.type]) return false;
    if (f.difficulty && f.difficulty !== 'all') {
      const d = Number(f.difficulty);
      const types = f.type && f.type !== 'all' ? [f.type] : Object.keys(t.supports);
      if (!types.some((type) => t.supports[type]?.includes(d))) return false;
    }
    if (f.group && f.group !== 'all' && t.categoryGroup !== f.group) return false;
    if (words.length) {
      const text = [t.id, t.category, t.categoryGroup, f.groupLabel?.(t.categoryGroup)].filter(Boolean).join(' ').toLowerCase();
      if (!words.every((w) => text.includes(w))) return false;
    }
    return true;
  });
}
