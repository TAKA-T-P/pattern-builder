/**
 * 開発者確認画面：データ検証（ブラウザ上での簡易検証）。DOM には依存しない（ユニットテストで確かめる）。
 *
 * - 問題データの検証は既存の question-validator.js（読み込み時と同じ検証）を使い、そのうえで開発者向けの確認
 *   （学年・カテゴリの定義・場合の数と確率の整合・反対の場合・ヒントの参照・現在の上限）を加える
 * - レッスンは既存の lesson-data.js の検証（createLessonCatalog）を使う
 * - 自動生成は通常の生成エンジン（developer-generator.js → generateFromTemplate）で作った問題を同じように確かめる
 * - 大量に生成するときは、少しずつ処理して画面を止めない（進捗の通知・中止に対応）
 *
 * この簡易検証に通っても、数学的な正しさや問題文・解説の自然さが完全に保証されるわけではない
 * （ユニットテストの大量生成・独立計算との照合は、引き続き npm test で行う）。
 */
import {
  APP_INFO, STEP_TYPES, TABLE_LIMITS, TREE_LIMITS, learningContentOf,
} from '../config.js';
import {
  computeOutcomeSets, computeTreeOutcomeSets, validateQuestion, validateQuestionSet,
} from '../core/question-validator.js';
import { getCorrectTreeOutcomes } from '../core/answer-validator.js';
import { buildTableModel, findCellKeyByValues } from '../builders/table-builder.js';
import { createLessonCatalog } from '../lessons/lesson-data.js';
import { computeSignature } from '../generators/question-signature.js';
import { getTemplate } from '../generators/template-registry.js';
import { expectedProbability } from '../utils/probability.js';
import { reduceFraction } from '../utils/fraction.js';
import { outcomeKey } from '../utils/combinatorics.js';
import { generateOne, seedAt, templateCombos } from './developer-generator.js';

export const LEVELS = Object.freeze({ ERROR: 'error', WARNING: 'warning' });

function issue(level, target, message, extra = {}) {
  return { level, target, message, ...extra };
}

/** 樹形図の経路（途中まででもよい）が正しい樹形図にあるか */
function isPrefixOfCorrect(q, path) {
  return getCorrectTreeOutcomes(q).some((o) => path.every((x, i) => o[i] === x));
}

/**
 * 1問の開発者向けの確認（validateQuestion に通った問題に対して行う）。
 * @param {object} q
 * @param {object} [o] { categories, kind }
 * @returns {Array} 警告・エラー
 */
export function checkQuestion(q, o = {}) {
  const out = [];
  const add = (level, message, extra) => out.push(issue(level, q.id, message, { kind: o.kind ?? 'fixed', ...extra }));
  const categories = o.categories;
  try {
    // 学習コース（学年ID）
    const gradeIds = new Set((categories?.grades ?? [{ id: 'elementary6' }, { id: 'junior2' }]).map((g) => g.id));
    for (const g of q.grade ?? []) if (!gradeIds.has(g)) add(LEVELS.ERROR, `学習コース "${g}" は定義されていません`);
    // カテゴリ（大カテゴリ）
    if (categories?.groups) {
      const group = q.categoryGroup ?? categories.legacyCategoryMap?.[q.category] ?? q.category;
      const def = categories.groups.find((g) => g.id === group);
      if (!def) add(LEVELS.ERROR, `カテゴリ "${group}" は categories.json に定義されていません`);
      else if (def.types && !def.types.includes(q.type)) add(LEVELS.WARNING, `カテゴリ "${group}" は出題形式 "${q.type}" に対応していません`);
    }
    // 難易度
    if (![1, 2, 3].includes(q.difficulty)) add(LEVELS.ERROR, `難易度 ${q.difficulty} は対応範囲外です`);
    // 現在の上限（樹形図27通り・3階層、表6×6）
    if (q.type === 'tree') {
      if (q.totalCount > TREE_LIMITS.maxOutcomes) add(LEVELS.ERROR, `樹形図の結果が ${q.totalCount} 通り（上限 ${TREE_LIMITS.maxOutcomes}）`);
      if (q.treeConfig.depth > TREE_LIMITS.maxDepth) add(LEVELS.ERROR, `樹形図が ${q.treeConfig.depth} 階層（上限 ${TREE_LIMITS.maxDepth}）`);
      const correct = getCorrectTreeOutcomes(q);
      if (correct.length !== q.totalCount) add(LEVELS.ERROR, `完成した樹形図の結果数 ${correct.length} と totalCount ${q.totalCount} が一致しません`);
    } else {
      const { rows, columns } = q.tableConfig;
      if (rows.length > TABLE_LIMITS.maxRows || columns.length > TABLE_LIMITS.maxColumns) {
        add(LEVELS.ERROR, `表が ${rows.length}×${columns.length}（上限 ${TABLE_LIMITS.maxRows}×${TABLE_LIMITS.maxColumns}）`);
      }
    }
    // 場合の数（列挙した結果との整合）
    const sets = computeOutcomeSets(q);
    if (sets.all.length !== q.totalCount) add(LEVELS.ERROR, `すべての場合 ${sets.all.length} と totalCount ${q.totalCount} が一致しません`);
    if (q.condition && sets.target.length !== q.targetCount) add(LEVELS.ERROR, `条件に合う場合 ${sets.target.length} と targetCount ${q.targetCount} が一致しません`);
    // 確率（分母・分子・約分）
    if (learningContentOf(q) === 'probability') {
      const numerator = q.targetCount ?? q.totalCount;
      const p = expectedProbability(q, 'target');
      const r = reduceFraction(numerator, q.totalCount);
      if (q.totalCount <= 0) add(LEVELS.ERROR, '確率の分母（すべての場合の数）が0です');
      if (numerator < 0 || numerator > q.totalCount) add(LEVELS.ERROR, `確率が0〜1の範囲外です（${numerator}/${q.totalCount}）`);
      if (p.numerator !== r.numerator || p.denominator !== r.denominator) add(LEVELS.ERROR, '約分した確率が一致しません');
      if (!q.steps.some((s) => [STEP_TYPES.CALCULATE_PROBABILITY, STEP_TYPES.CALCULATE_COMPLEMENT].includes(s.type))) {
        add(LEVELS.ERROR, '確率の問題に「もとめる」ステップがありません');
      }
    }
    // 反対の場合（求めたい場合との重複・不足）
    if (q.complementCondition) {
      const key = q.type === 'tree' ? outcomeKey : (x) => JSON.stringify(x);
      const target = new Set(sets.target.map(key));
      const comp = sets.complement.map(key);
      const overlap = comp.filter((k) => target.has(k)).length;
      if (overlap) add(LEVELS.ERROR, `反対の場合と求めたい場合が ${overlap} 通り重なっています`);
      if (target.size + comp.length !== q.totalCount) {
        add(LEVELS.ERROR, `求めたい場合 ${target.size} ＋ 反対の場合 ${comp.length} が、すべての場合 ${q.totalCount} になりません`);
      }
      if (sets.complement.length !== q.complementCount) add(LEVELS.ERROR, `反対の場合 ${sets.complement.length} と complementCount ${q.complementCount} が一致しません`);
    }
    // ヒント（存在しない経路・マスを参照していないか）
    const model = q.type === 'table' ? buildTableModel(q) : null;
    q.steps.forEach((step, si) => {
      if (!(step.hints?.length)) add(LEVELS.WARNING, `STEP ${si + 1}（${step.type}）にヒントがありません`);
      (step.hints ?? []).forEach((hint, hi) => {
        if (!hint.text) add(LEVELS.WARNING, `STEP ${si + 1} ヒント${hi + 1} の文がありません`);
        for (const path of hint.highlightPaths ?? []) {
          if (q.type !== 'tree') add(LEVELS.ERROR, `STEP ${si + 1} ヒント${hi + 1}：表の問題で highlightPaths を使っています`);
          else if (!isPrefixOfCorrect(q, path)) add(LEVELS.ERROR, `STEP ${si + 1} ヒント${hi + 1}：存在しない経路 ${JSON.stringify(path)}`);
        }
        for (const cell of hint.highlightCells ?? []) {
          if (!model) add(LEVELS.ERROR, `STEP ${si + 1} ヒント${hi + 1}：樹形図の問題で highlightCells を使っています`);
          else if (!findCellKeyByValues(model, cell[0], cell[1])) add(LEVELS.ERROR, `STEP ${si + 1} ヒント${hi + 1}：存在しないマス ${JSON.stringify(cell)}`);
        }
      });
    });
    if (!q.explanation) add(LEVELS.WARNING, '解説（explanation）がありません');
    if (q.type === 'tree') computeTreeOutcomeSets(q);
  } catch (e) {
    add(LEVELS.ERROR, `確認中に例外が発生しました：${e?.message ?? e}`);
  }
  return out;
}

/** 検証の結果をまとめる */
function finishReport(kind, items, targets, startedAt, extra = {}) {
  const errorTargets = new Set(items.filter((i) => i.level === LEVELS.ERROR).map((i) => i.target));
  return {
    kind,
    appVersion: APP_INFO.version,
    createdAt: new Date().toISOString(),
    targets,
    succeeded: Math.max(0, targets - errorTargets.size - (extra.generationFailures ?? 0)),
    warnings: items.filter((i) => i.level === LEVELS.WARNING).length,
    errors: items.filter((i) => i.level === LEVELS.ERROR).length,
    generationFailures: extra.generationFailures ?? 0,
    elapsedMs: Math.round((globalThis.performance?.now?.() ?? Date.now()) - startedAt),
    aborted: Boolean(extra.aborted),
    items,
    ...extra,
  };
}

function now() {
  return globalThis.performance?.now?.() ?? Date.now();
}

/**
 * 固定問題をすべて検証する（読み込み元のファイルの問題すべて。読み込み時に除外された問題も含む）。
 * @param {Array<{file, list}>} files
 */
export function validateFixedQuestions(files, categories, { kind = 'fixed' } = {}) {
  const started = now();
  const all = files.flatMap(({ file, list }) => (Array.isArray(list) ? list : []).map((q) => ({ file, q })));
  const items = [];
  const { errors } = validateQuestionSet(all.map((x) => x.q));
  for (const e of errors) {
    const id = String(e).split(':')[0];
    const file = all.find((x) => x.q?.id === id)?.file;
    items.push(issue(LEVELS.ERROR, id, String(e).slice(id.length + 2) || String(e), { kind, file, excluded: true }));
  }
  const signatures = new Map();
  for (const { file, q } of all) {
    if (!q || validateQuestion(q).length) continue;
    for (const it of checkQuestion(q, { categories, kind })) items.push({ ...it, file });
    let sig = null;
    try {
      sig = computeSignature({ ...q, categoryGroup: q.categoryGroup ?? categories?.legacyCategoryMap?.[q.category] ?? q.category });
    } catch { /* 上のエラーで報告済み */ }
    if (sig) {
      if (signatures.has(sig)) items.push(issue(LEVELS.WARNING, q.id, `問題 "${signatures.get(sig)}" と実質的に同じ問題です（シグネチャが同じ）`, { kind, file }));
      else signatures.set(sig, q.id);
    }
  }
  return finishReport(kind === 'lesson' ? 'lesson-questions' : 'fixed', items, all.length, started);
}

/**
 * レッスンデータをすべて検証する（既存の createLessonCatalog の検証＋レッスン専用問題の確認）。
 * @param {object} data lessons.json
 * @param {object[]} questions lesson-questions.json
 */
export function validateLessonData(data, questions, categories) {
  const started = now();
  const items = [];
  const catalog = createLessonCatalog(data, questions);
  for (const e of catalog.errors) {
    const id = String(e).split(':')[0];
    items.push(issue(LEVELS.ERROR, id, String(e).slice(id.length + 2) || String(e), { kind: 'lesson' }));
  }
  // レッスン専用問題の確認（どのレッスンからも使われていない問題は警告）
  const used = new Set();
  for (const lesson of data.lessons ?? []) {
    for (const page of lesson.pages ?? []) {
      if (page.task?.question) used.add(page.task.question);
      for (const q of page.type === 'practice' ? page.questions ?? [] : []) used.add(q);
      const v = page.visual;
      for (const ref of [v?.question, v?.tree, v?.table, ...(v?.panels ?? []).map((p) => p.question)]) if (ref) used.add(ref);
    }
  }
  for (const q of questions) {
    if (!q || validateQuestion(q).length) continue;
    // レッスン専用問題は説明用に条件・ヒントを省くことがあるので、ヒントがない警告は出さない
    for (const it of checkQuestion(q, { categories, kind: 'lesson-question' })) {
      if (it.level === LEVELS.WARNING && /ヒントがありません|解説（explanation）/.test(it.message)) continue;
      items.push(it);
    }
    if (!used.has(q.id)) items.push(issue(LEVELS.WARNING, q.id, 'どのレッスンからも使われていません', { kind: 'lesson-question' }));
  }
  return finishReport('lessons', items, (data.lessons ?? []).length + questions.length, started, {
    lessonCount: (data.lessons ?? []).length,
    validLessonCount: catalog.lessons.length,
    questionCount: questions.length,
    validQuestionCount: catalog.questionsById.size,
  });
}

/**
 * テンプレートの検証の対象（テンプレート × 対応する出題条件 × 回数）。
 * @param {string[]} templateIds
 * @param {number} runs 出題条件ごとの回数
 * @param {number} baseSeed
 */
export function templateJobs(templateIds, runs, baseSeed) {
  const jobs = [];
  for (const id of templateIds) {
    const template = getTemplate(id);
    if (!template) continue;
    for (const combo of templateCombos(template)) {
      for (let i = 0; i < runs; i += 1) {
        jobs.push({
          templateId: id, grade: template.grades[0], ...combo, seed: seedAt(baseSeed, jobs.length),
        });
      }
    }
  }
  return jobs;
}

/** 生成した1問を検証する */
export function checkGeneratedJob(job, pools, categories) {
  const r = generateOne(job, job.seed, pools);
  if (!r.ok) {
    return {
      failed: true,
      items: [issue(LEVELS.ERROR, job.templateId, `生成失敗：${r.failure.message}`, {
        kind: 'template', generation: true, condition: conditionOf(job), seed: job.seed, data: r.failure,
      })],
    };
  }
  const q = r.question;
  const items = [];
  for (const e of validateQuestion(q)) {
    items.push(issue(LEVELS.ERROR, job.templateId, e, { kind: 'template', condition: conditionOf(job), seed: job.seed, question: q }));
  }
  for (const it of checkQuestion(q, { categories, kind: 'template' })) {
    items.push({ ...it, target: job.templateId, questionId: q.id, condition: conditionOf(job), seed: job.seed, question: q });
  }
  return { failed: false, items, question: q };
}

function conditionOf(job) {
  return {
    templateId: job.templateId, grade: job.grade, learningContent: job.learningContent, type: job.type, difficulty: job.difficulty,
  };
}

/**
 * テンプレートを検証する（少しずつ処理して、画面が止まらないようにする）。
 * @param {object[]} jobs templateJobs の結果
 * @param {object} o { pools, categories, onProgress(done, total, job), signal: { aborted }, sliceMs, yieldFn }
 */
export async function runTemplateValidation(jobs, o = {}) {
  const started = now();
  const items = [];
  let failures = 0;
  let done = 0;
  const sliceMs = o.sliceMs ?? 12;
  const yieldFn = o.yieldFn ?? (() => new Promise((r) => { setTimeout(r, 0); }));
  let sliceStart = now();
  for (const job of jobs) {
    if (o.signal?.aborted) break;
    const r = checkGeneratedJob(job, o.pools, o.categories);
    if (r.failed) failures += 1;
    items.push(...r.items);
    done += 1;
    if (now() - sliceStart >= sliceMs) {
      o.onProgress?.(done, jobs.length, job);
      await yieldFn();
      sliceStart = now();
    }
  }
  o.onProgress?.(done, jobs.length, jobs[done - 1] ?? null);
  const templates = [...new Set(jobs.map((j) => j.templateId))];
  return finishReport('templates', items, done, started, {
    generationFailures: failures, aborted: Boolean(o.signal?.aborted) && done < jobs.length, plannedTargets: jobs.length, templates,
  });
}

// ---------------------------------------------------------------- レポート
/** 検証結果を、Claude Code などにそのまま渡せる JSON にする */
export function reportToJson(report) {
  return JSON.stringify(report, null, 2);
}

const KIND_LABELS = {
  fixed: '固定問題', lessons: 'レッスンデータ', 'lesson-questions': 'レッスン専用問題', templates: '自動生成テンプレート',
};

/** 検証結果をテキストにする */
export function reportToText(report) {
  const lines = [
    `# パターン・ビルダー 検証レポート（${KIND_LABELS[report.kind] ?? report.kind}）`,
    `アプリのバージョン: ${report.appVersion}`,
    `作成日時: ${report.createdAt}`,
    `検証対象数: ${report.targets}${report.plannedTargets && report.plannedTargets !== report.targets ? ` / ${report.plannedTargets}（中止）` : ''}`,
    `検証成功数: ${report.succeeded}`,
    `警告数: ${report.warnings}`,
    `エラー数: ${report.errors}`,
    `生成失敗数: ${report.generationFailures}`,
    `処理時間: ${report.elapsedMs} ms`,
    '',
  ];
  if (!report.items.length) lines.push('問題は見つかりませんでした。');
  for (const it of report.items) {
    lines.push(`- [${it.level === LEVELS.ERROR ? 'エラー' : '警告'}] ${it.target}${it.questionId ? `（${it.questionId}）` : ''}${it.file ? ` <${it.file}>` : ''}: ${it.message}`);
    if (it.condition) lines.push(`    条件: ${JSON.stringify(it.condition)}`);
    if (it.seed !== undefined) lines.push(`    シード: ${it.seed}`);
  }
  lines.push('', '※ この簡易検証に通っても、数学的な正しさや問題文・解説の自然さが完全に保証されるわけではありません。');
  return lines.join('\n');
}

/** 1件のエラーのコピー用テキスト（関連データを含む） */
export function issueToText(it) {
  return JSON.stringify({ appVersion: APP_INFO.version, ...it }, null, 2);
}
