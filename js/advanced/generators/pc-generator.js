/**
 * 発展学習：問題の自動生成（シード付き乱数で再現できる）。
 * - 学年・難易度・カテゴリに合うテンプレートから作る（解答方式は出題には影響しない。展開の要否だけ変わる）
 * - 複数カテゴリを選んだときは、カテゴリを順番に回して偏らないようにし、同じテンプレートが続かないようにする
 * - 同じシグネチャ（数学的な構造・数値・条件）の問題は1回の演習で1回だけ（題材や人名だけ変えた同じ問題を防ぐ）
 * - 生成の再試行には上限があり、足りないときは shortage と案内を返す（無限ループにしない）
 */
import { createRng, shuffled } from '../../utils/random.js';
import { buildQuestion, validateQuestion } from '../advanced-question.js';
import { GENERATION_LIMITS, categoriesForGrade, pcCategoryKey } from '../advanced-config.js';
import { eligibleTemplates, getPcTemplate } from './pc-template-registry.js';

let serial = 0;

/**
 * テンプレートから問題を1問作る。
 * @returns {object} buildQuestion の問題（問題点があれば例外）
 */
export function generateFromTemplate(template, rng, difficulty, o = {}) {
  const raw = template.generate(rng, difficulty);
  serial += 1;
  const q = buildQuestion({
    ...raw,
    id: o.id ?? `pc-question-${String(serial).padStart(3, '0')}`,
    templateId: template.id,
    category: template.category,
    categoryKey: pcCategoryKey(template.category),
    difficulty,
    grades: template.grades,
  });
  q.categoryKey = pcCategoryKey(template.category);
  return q;
}

/** 選べるカテゴリ（学年・難易度で出題できるテンプレートがあるもの） */
export function availableCategories(grade, difficulty) {
  return categoriesForGrade(grade).filter((c) => eligibleTemplates({ grade, difficulty, category: c.id }).length > 0);
}

/**
 * 演習の問題を作る。
 * @param {object} s { grade, difficulty, categories: 'all' | string[], questionCount, seed }
 * @returns {{ questions: object[], shortage: boolean, message: string|null, seed: number }}
 */
export function generatePracticeSet(s) {
  const seed = s.seed ?? 1;
  const rng = createRng(seed);
  const cats = availableCategories(s.grade, s.difficulty)
    .filter((c) => s.categories === 'all' || !s.categories || s.categories.includes(c.id))
    .map((c) => c.id);
  if (!cats.length) return { questions: [], shortage: true, message: '選んだ条件で出題できる問題がありません。難易度やカテゴリを変えてみよう。', seed };
  const order = shuffled(rng, cats);
  const questions = [];
  const signatures = new Set();
  let lastTemplate = null;
  let failures = 0;
  for (let i = 0; i < s.questionCount; i += 1) {
    const category = order[i % order.length];
    let templates = eligibleTemplates({ grade: s.grade, difficulty: s.difficulty, category });
    if (templates.length > 1) templates = templates.filter((t) => t.id !== lastTemplate);
    let made = null;
    for (let attempt = 0; attempt < GENERATION_LIMITS.attemptsPerQuestion && !made; attempt += 1) {
      const t = templates[Math.floor(rng() * templates.length)];
      const q = generateFromTemplate(t, rng, Number(s.difficulty), { id: `pc-${seed.toString(36)}-${i + 1}` });
      if (signatures.has(q.signature) || validateQuestion(q).length) continue;
      made = q;
    }
    if (!made) { failures += 1; continue; }
    signatures.add(made.signature);
    lastTemplate = made.templateId;
    questions.push(made);
  }
  const shortage = questions.length < s.questionCount;
  return {
    questions,
    shortage,
    message: shortage ? `選んだ条件では${questions.length}問しか作れませんでした。カテゴリや難易度を増やすか、問題数を減らしてみよう。` : null,
    seed,
    failures,
  };
}

/** テンプレートIDとシードを指定して作る（開発者確認・テスト） */
export function generateByTemplate(templateId, difficulty, seed) {
  const t = getPcTemplate(templateId);
  if (!t) throw new Error(`テンプレートがありません: ${templateId}`);
  return generateFromTemplate(t, createRng(seed), Number(difficulty), { id: `dev-${templateId}-${difficulty}-${seed}` });
}
