/**
 * 段位認定の問題（3択の樹形図・表 → 場合の数・確率）を作る。DOM に依存しない。
 *
 * 1. 認定コース・出題レベルから出題候補（rank-templates.js）を選ぶ
 * 2. 既存の自動生成エンジン（generateFromTemplate）で通常の問題を作る（問題データの検証・上限の確認を含む）
 * 3. 問題の整理方法（順番の区別・再使用）を変えて誤答の図を 2 つ作る（rank-options.js）
 * 4. 正解・誤答の構造と答えを検証し（validateRankQuestion）、選択肢の順番をシャッフルする
 *
 * 通常のトレーニング用の問題オブジェクトは書き換えない（base として参照するだけ）。
 * 同じシード・コース・レベル（・テンプレート・形式）なら同じ問題になる（アプリのバージョンが同じ場合）。
 */
import { generateFromTemplate } from '../generators/question-generator.js';
import { getTemplate } from '../generators/template-registry.js';
import { joinerFor } from '../generators/templates/common.js';
import { createRng, randInt, shuffled } from '../utils/random.js';
import { axisValue, filterOutcomes } from '../utils/combinatorics.js';
import { reduceFraction } from '../utils/fraction.js';
import { createItemContext } from '../core/question-validator.js';
import { TABLE_LIMITS, TREE_LIMITS, STEP_TYPES } from '../config.js';
import {
  DIFF_KINDS, RANK_RULES, selectRankOptions, treeSize,
} from './rank-options.js';
import { LEVEL_LIMITS, rankEntries } from './rank-templates.js';
import { rankCourse } from './rank-config.js';

export const OPTION_IDS = Object.freeze(['A', 'B', 'C']);

/** 1つの出題候補で問題を作り直す回数・全体で試す出題候補の数（無限ループにしない） */
export const RANK_GENERATION_LIMITS = Object.freeze({ attemptsPerEntry: 6, maxEntries: 12, attemptsForTemplate: 40 });

let sequence = 0;

/** 最後の「かぞえる」ステップが数える対象の数（場合の数の答え） */
export function countingAnswer(base) {
  const step = [...base.steps].reverse().find((s) => s.type === STEP_TYPES.COUNT_OUTCOMES);
  const target = step?.countTarget ?? (base.condition ? 'target' : 'all');
  if (target === 'target') return base.targetCount;
  if (target === 'complement') return base.complementCount;
  return base.totalCount;
}

/**
 * STEP 2「もとめる！」の入力欄の上に出す問い（通常の問題と同じく、何の値を入れるかが分かる文）。
 * 例：「選び方は全部で何通りあるかな？」「偶数になる確率を求めよう。」
 * 元の問題の最後の「かぞえる」「もとめる」ステップの指示から作る（段位認定では1から引くステップがないので、
 * 「1から反対の場合の確率を引いて、」と「約分できるときは約分しよう。」は省く）。
 */
export function rankAskText(rq) {
  const base = rq.base ?? {};
  const steps = [...(base.steps ?? [])].reverse();
  const probability = rq.answer?.type === 'fraction';
  const step = probability
    ? steps.find((s) => s.type === STEP_TYPES.CALCULATE_COMPLEMENT || (s.type === STEP_TYPES.CALCULATE_PROBABILITY && (s.probabilityTarget ?? 'target') === 'target'))
    : steps.find((s) => s.type === STEP_TYPES.COUNT_OUTCOMES);
  const text = String(step?.instruction ?? '')
    .replace(/^1から反対の場合の確率を引いて、/, '')
    .replace(/約分できるときは約分しよう。?$/, '')
    .trim();
  if (text) return text;
  return probability ? '確率を求めよう。' : `答えは何${rq.countUnit ?? '通り'}？`;
}

function probabilityAnswer(base) {
  const f = base.correctProbability ?? reduceFraction(base.targetCount ?? base.totalCount, base.totalCount);
  return reduceFraction(f.numerator, f.denominator);
}

/** 図の説明に使う例の項目（最初の2つ） */
function sampleLabels(base) {
  const items = createItemContext(base).itemsById;
  const ids = base.type === 'tree' ? base.treeConfig.choicesByLevel[0] : base.tableConfig.rows.map(axisValue);
  const labels = ids.slice(0, 2).map((id) => items[id]?.label ?? String(id));
  return { a: labels[0], b: labels[1] ?? labels[0], joiner: joinerFor(labels) };
}

/** 確率の問題で、正しい整理方法が一意になるように問題文に添える指示 */
export function organizationInstruction(base, rule) {
  const r = RANK_RULES[rule];
  if (r.orderMatters) {
    const names = base.type === 'tree'
      ? base.treeConfig.levelLabels ?? []
      : [base.tableConfig.rowTitle, base.tableConfig.columnTitle].filter(Boolean);
    const list = [...new Set(names)].filter(Boolean);
    return list.length >= 2
      ? `${list.join('と')}を区別して、すべての場合を整理します。`
      : '順番を区別して、すべての場合を整理します。';
  }
  return '選んだものの順番は区別せずに、組み合わせとしてすべての場合を整理します。';
}

/**
 * 誤答の図が表している整理方法の説明（プレイ後の解説で表示する）。
 * 誤答の理由はこの図の前提から推測できる内容で、生徒の誤答の原因を断定するものではない。
 */
export function distractorReason(base, correctRule, optionRule, { probability = false } = {}) {
  const fig = base.type === 'tree' ? '樹形図' : '表';
  const { a, b, joiner } = sampleLabels(base);
  const c = RANK_RULES[correctRule];
  const o = RANK_RULES[optionRule];
  const parts = [];
  if (c.orderMatters !== o.orderMatters) {
    if (o.orderMatters) {
      parts.push(`この${fig}は、順番を区別している（${a}${joiner}${b}と${b}${joiner}${a}を別々に数えている）よ。`);
      parts.push(probability
        ? '今回は順番を区別せずに整理する問題だよ。'
        : `今回は選ぶだけなので、${a}${joiner}${b}と${b}${joiner}${a}は同じ1通りだよ。`);
    } else {
      parts.push(`この${fig}は、順番を区別していない（${a}${joiner}${b}と${b}${joiner}${a}を1つにまとめている）よ。`);
      parts.push(`今回は順番を区別するので、${a}${joiner}${b}と${b}${joiner}${a}は別々に数えるよ。`);
    }
  }
  if (c.allowReuse !== o.allowReuse) {
    if (o.allowReuse) {
      parts.push(`この${fig}には、同じものを2回使う場合（${a}${joiner}${a}など）も含まれているよ。今回は同じものを2回使う（選ぶ）ことはできないよ。`);
    } else {
      parts.push(`この${fig}は、同じものが2回出る場合（${a}${joiner}${a}など）を除いているよ。今回は同じもの（同じ面・同じ目・同じ手・戻した玉など）がもう一度出ることもあるよ。`);
    }
  }
  if (probability && optionRule === 'unordered-repeat') {
    parts.push('また、順番を区別せずにまとめると、それぞれの場合が同様に確からしくならないので、確率を求めるのには使えないよ。');
  }
  return parts.join('');
}

function withinLevelLimits(base, option, level) {
  const lim = LEVEL_LIMITS[level] ?? LEVEL_LIMITS[6];
  if (base.type === 'tree') return option.count <= lim.tree;
  return base.tableConfig.rows.length <= lim.side && base.tableConfig.columns.length <= lim.side;
}

/**
 * 通常の問題（base）から段位認定の問題を作る。作れないときは { ok: false, reason }。
 * @param {object} base 生成済みの通常の問題
 * @param {object} o { course, level, rng, seed }
 */
export function buildRankQuestion(base, {
  course, level = 1, rng = Math.random, seed = null, entry = null,
}) {
  const probability = course === 'probability';
  if ((base.learningContent ?? 'counting') !== (probability ? 'probability' : 'counting')) return { ok: false, reason: 'learning-content' };
  const selected = selectRankOptions(base, { probability });
  if (!selected.ok) return selected;
  const all = [selected.correct, ...selected.distractors];
  if (!all.every((o) => withinLevelLimits(base, o, level))) return { ok: false, reason: 'too-large-for-level' };
  // 正解の位置は、問題の内容とは別の乱数の列で決める（位置が偏らないように）
  const order = shuffled(createRng((Math.floor(rng() * 0xffffffff) ^ 0x5bd1e995) >>> 0), all);
  const correctRule = selected.correct.rule;
  const options = order.map((o, i) => ({
    id: OPTION_IDS[i],
    rule: o.rule,
    diff: o.diff,
    isCorrect: o.rule === correctRule,
    count: o.count,
    outcomes: o.outcomes,
    treeConfig: o.treeConfig ?? null,
    tableConfig: o.tableConfig ?? null,
    cellKinds: o.cellKinds ?? null,
    reason: o.rule === correctRule
      ? `正しい${base.type === 'tree' ? '樹形図' : '表'}：${RANK_RULES[o.rule].label}で、すべての場合を整理しています（${o.count}通り）。`
      : distractorReason(base, correctRule, o.rule, { probability }),
  }));
  const instruction = probability ? organizationInstruction(base, correctRule) : '';
  sequence += 1;
  const answer = probability
    ? { type: 'fraction', ...probabilityAnswer(base) }
    : { type: 'integer', value: countingAnswer(base) };
  const rq = {
    id: `rank-${course}-${Date.now().toString(36)}${sequence.toString(36)}`,
    kind: 'rank',
    course,
    rankLevel: level,
    sourceTemplateId: base.templateId ?? null,
    entryNote: entry?.note ?? '',
    seed,
    format: base.type,
    categoryGroup: base.categoryGroup,
    category: base.category,
    learningContent: probability ? 'probability' : 'counting',
    question: base.question,
    instruction,
    base,
    options,
    correctOptionId: options.find((o) => o.isCorrect).id,
    correctRule,
    answer,
    totalCount: base.totalCount,
    targetCount: base.targetCount ?? base.totalCount,
    countUnit: base.countUnit ?? '通り',
    explanation: base.explanation,
    signature: base.signature,
  };
  const errors = validateRankQuestion(rq);
  if (errors.length > 0) return { ok: false, reason: 'validation', errors };
  return { ok: true, question: rq };
}

/**
 * 段位認定の問題の検証（出題前に必ず行う）。エラーの文字列の配列を返す。
 * 正解の図の場合の数・条件に合う場合の数は、選択肢の経路から数え直して、通常の問題の値と照合する。
 */
export function validateRankQuestion(rq) {
  const errors = [];
  const base = rq.base;
  const probability = rq.course === 'probability';
  if (!Array.isArray(rq.options) || rq.options.length !== 3) errors.push('選択肢が3つではありません');
  const correct = (rq.options ?? []).filter((o) => o.isCorrect);
  if (correct.length !== 1) errors.push('正解の選択肢がちょうど1つではありません');
  if (rq.correctOptionId !== correct[0]?.id) errors.push('correctOptionId が正解の選択肢と一致しません');
  const rules = new Set((rq.options ?? []).map((o) => o.rule));
  if (rules.size !== 3) errors.push('選択肢の整理方法が重複しています');
  const keys = new Set((rq.options ?? []).map((o) => JSON.stringify(o.outcomes.map((x) => JSON.stringify(x)).sort())));
  if (keys.size !== 3) errors.push('選択肢の場合の集まりが重複しています');
  for (const o of rq.options ?? []) {
    if (!o.outcomes?.length) errors.push(`選択肢${o.id}に場合がありません`);
    if (!o.isCorrect && !Object.values(DIFF_KINDS).includes(o.diff)) errors.push(`選択肢${o.id}の誤答の理由がありません`);
    if (!o.isCorrect && !o.reason) errors.push(`選択肢${o.id}の解説がありません`);
    const length = base.type === 'tree' ? base.treeConfig.depth : 2;
    if (o.outcomes.some((p) => p.length !== length)) errors.push(`選択肢${o.id}の選ぶ回数が問題と違います`);
    if (base.type === 'tree') {
      const size = treeSize(o.outcomes);
      if (o.count > TREE_LIMITS.maxOutcomes || size.nodes > TREE_LIMITS.maxTotalNodes || size.maxChildren > TREE_LIMITS.maxChildrenPerNode) {
        errors.push(`選択肢${o.id}の樹形図が上限を超えています`);
      }
      const allowed = new Set(base.treeConfig.choicesByLevel.flat());
      if (o.outcomes.some((p) => p.some((id) => !allowed.has(id)))) errors.push(`選択肢${o.id}に問題にない項目があります`);
    } else {
      if (base.tableConfig.rows.length > TABLE_LIMITS.maxRows || base.tableConfig.columns.length > TABLE_LIMITS.maxColumns) errors.push('表が上限を超えています');
      const allowed = new Set(base.tableConfig.rows.map(axisValue));
      if (o.outcomes.some((p) => p.some((id) => !allowed.has(id)))) errors.push(`選択肢${o.id}に問題にない項目があります`);
    }
  }
  const c = correct[0];
  if (c) {
    if (c.count !== base.totalCount) errors.push(`正解の図の場合の数（${c.count}）が問題のすべての場合（${base.totalCount}）と違います`);
    const target = base.condition ? filterOutcomes(c.outcomes, base.condition, createItemContext(base)).length : c.count;
    if (base.condition && target !== base.targetCount) errors.push(`正解の図の条件に合う場合（${target}）が問題の値（${base.targetCount}）と違います`);
    if (probability) {
      if (c.rule === 'unordered-repeat') errors.push('確率の正解の図の場合が同様に確からしくありません');
      const expected = reduceFraction(target, c.count);
      const a = rq.answer;
      if (a?.type !== 'fraction' || !(a.denominator > 0)) errors.push('確率の分母が正の整数ではありません');
      else if (a.numerator * expected.denominator !== expected.numerator * a.denominator) errors.push('確率の答えが図から求めた値と違います');
      else if (a.numerator < 0 || a.numerator > a.denominator) errors.push('確率が0以上1以下ではありません');
    } else {
      const expected = countingAnswer(base);
      const fromFigure = base.condition ? target : c.count;
      if (rq.answer?.type !== 'integer' || rq.answer.value !== expected) errors.push('場合の数の答えが問題の値と違います');
      else if (expected !== fromFigure && expected !== c.count) errors.push('場合の数の答えが正解の図と一致しません');
    }
  }
  return errors;
}

/** 出題候補のうち、形式に合うもの（format を指定したときはその形式に対応する候補だけ） */
function candidateEntries(course, level, format) {
  return rankEntries(course, level).filter((e) => !format || e.types[format]);
}

/**
 * 段位認定の問題を1つ作る。
 * @param {object} o { course, level, seed, pools, exclude(Set<signature>), preferFormat, avoidCategory, templateId, format, difficulty }
 *   difficulty を指定すると、登録されている既存の難易度のうちその難易度だけで作る（パターン・クエスト）
 *   format・templateId を指定すると、その形式・テンプレートだけで作る（開発者確認画面）
 *   preferFormat・avoidCategory は出題のバランス（作れないときは無視する）
 * @returns {{ question, attempts, failures } | { question: null, attempts, failures }}
 */
export function generateRankQuestion({
  course, level = 1, seed = 1, pools, exclude, preferFormat = null, avoidCategory = null, templateId = null, format = null, difficulty: onlyDifficulty = null,
}) {
  const rng = createRng(seed);
  const info = rankCourse(course);
  const learningContent = info?.learningContent ?? 'counting';
  let entries = candidateEntries(course, level, format).filter((e) => !templateId || e.templateId === templateId);
  if (templateId && entries.length === 0) {
    // 開発者確認画面：指定したレベルに登録がないテンプレートでも、対応する形式・難易度で試す
    const t = getTemplate(templateId);
    if (t) entries = [{ templateId, types: Object.fromEntries(Object.entries(t.supports).filter(([ty]) => !format || ty === format)), note: '' }];
  }
  const failures = [];
  let attempts = 0;
  // バランス：好ましい形式・直前と違うカテゴリの候補を先に試す
  const ordered = shuffled(rng, entries);
  const score = (e) => {
    const t = getTemplate(e.templateId);
    let s = 0;
    if (preferFormat && e.types[preferFormat]) s -= 2;
    if (avoidCategory && t?.categoryGroup === avoidCategory) s += 1;
    return s;
  };
  ordered.sort((a, b) => score(a) - score(b));
  for (const entry of ordered.slice(0, RANK_GENERATION_LIMITS.maxEntries)) {
    const template = getTemplate(entry.templateId);
    if (!template) {
      failures.push({ templateId: entry.templateId, reason: 'template-not-found' });
      continue;
    }
    const types = Object.keys(entry.types).filter((t) => !format || t === format);
    // テンプレートを指定したとき（開発者確認画面）は、ほかの候補に替えられないので多めに作り直す
    const tries = templateId ? RANK_GENERATION_LIMITS.attemptsForTemplate : RANK_GENERATION_LIMITS.attemptsPerEntry;
    for (let i = 0; i < tries; i += 1) {
      attempts += 1;
      const type = (format ?? (preferFormat && types.includes(preferFormat) && rng() < 0.8 ? preferFormat : types[randInt(rng, 0, types.length - 1)]));
      // 難易度の指定（パターン・クエスト）：登録されている難易度のうち、指定したものだけを使う
      const diffs = (entry.types[type] ?? []).filter((d) => onlyDifficulty === null || d === onlyDifficulty);
      if (diffs.length === 0) break;
      const difficulty = diffs[randInt(rng, 0, diffs.length - 1)];
      const subSeed = Math.floor(rng() * 0xffffffff) >>> 0;
      const base = generateFromTemplate(template, {
        type, difficulty, rng: createRng(subSeed), pools, exclude, learningContent,
      });
      if (!base) {
        failures.push({ templateId: entry.templateId, type, difficulty, reason: 'base-generation-failed' });
        continue;
      }
      const built = buildRankQuestion(base, {
        course, level, rng, seed, entry,
      });
      if (!built.ok) {
        failures.push({
          templateId: entry.templateId, type, difficulty, reason: built.reason, errors: built.errors,
        });
        continue;
      }
      built.question.generation = { type, difficulty, subSeed };
      return { question: built.question, attempts, failures };
    }
  }
  return { question: null, attempts, failures };
}

/** シードから次のシードを作る（同じ基準シードから同じ問題の列を再現する） */
export function deriveSeed(baseSeed, index) {
  return (Number(baseSeed) + Math.imul(index + 1, 0x9E3779B1)) >>> 0;
}
