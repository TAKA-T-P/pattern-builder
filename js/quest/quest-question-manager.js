/**
 * パターン・クエストの出題（ステージの問題を、バトルを始める前にすべて作って確定する）。DOM には依存しない。
 *
 * - 出題定義（data/quest-stages.json の questions）ごとに、既存の自動生成テンプレート（generateFromTemplate）で問題を作る。
 *   同じステージに再挑戦すると、題材・数値・条件が変わる（シードを毎回変える）。同じシードなら同じ問題になる。
 * - 作った問題は quest-missions.js の adaptForMission でミッション用の問題にする（元の問題は変更しない）。
 * - 作れないときは、別のテンプレート（templateIds）・条件に合う固定問題を使う。作り直しの回数には上限がある。
 *   それでも問題数をそろえられないときは、バトルを始めない（問題数を減らしたり、ミッションを変えたりしない）。
 * - ステージ内で実質的に同じ問題（シグネチャが同じ）は出さない。比較問題の2問は、1組として一緒に出す。
 */
import { generateFromTemplate } from '../generators/question-generator.js';
import { getTemplate } from '../generators/template-registry.js';
import { generateComparisonPair } from '../generators/comparison-generator.js';
import { generateRankQuestion, validateRankQuestion, deriveSeed } from '../rank/rank-question-generator.js';
import { validateQuestion } from '../core/question-validator.js';
import { computeSignature } from '../generators/question-signature.js';
import { getCompletedOutcomes, getBlankNodeIds } from '../builders/tree-builder.js';
import { getUnfilledCellKeys } from '../builders/table-builder.js';
import { createRng, shuffled } from '../utils/random.js';
import { STEP_TYPES } from '../config.js';
import { MISSIONS, QUEST_GENERATION } from './quest-config.js';
import { stageQuestionCount } from './quest-catalog.js';
import {
  JudgeRun, adaptForMission, createMissionRun, missionStepRange,
} from './quest-missions.js';

let sequence = 0;

function itemId(stageId, index) {
  sequence += 1;
  return `quest-${stageId}-${index + 1}-${Date.now().toString(36)}${sequence.toString(36)}`;
}

const depthOf = (q) => (q.type === 'tree' ? q.treeConfig.depth : 2);
const themeOf = (q) => q.generationParams?.theme ?? null;

/** 出題定義に合う問題か（形式・難易度・学習内容・階層数・ミッションで使えるか） */
export function matchesDefinition(q, def) {
  if (!q) return false;
  if (def.format && q.type !== def.format) return false;
  if (def.difficulty !== undefined && q.difficulty !== def.difficulty) return false;
  if ((q.learningContent ?? 'counting') !== (def.learningContent ?? 'counting')) return false;
  if (def.categoryGroup && q.categoryGroup && q.categoryGroup !== def.categoryGroup) return false;
  if (def.depth !== undefined && depthOf(q) !== def.depth) return false;
  return Boolean(missionStepRange(q, def.mission));
}

/** ステージに出す1問（run：QuestionRun で解く問題／judge：段位認定の3択） */
function runItem(stage, index, def, base, mission = def.mission) {
  const adapted = adaptForMission(base, mission);
  if (!adapted.ok) return null;
  return {
    id: itemId(stage.id, index),
    index,
    mission,
    kind: 'run',
    definition: def,
    base,
    question: { ...adapted.question, id: `${base.id}~${mission}` },
    signature: base.signature ?? computeSignature(base),
  };
}

function judgeItem(stage, index, def, rq) {
  return {
    id: itemId(stage.id, index),
    index,
    mission: def.mission,
    kind: 'judge',
    withAnswer: def.mission === 'judge-answer',
    definition: def,
    base: rq.base,
    question: rq,
    signature: rq.signature,
  };
}

/** テンプレートで1問を作る（テーマがステージ内でかぶらないように数回作り直す） */
function generateRunBase(def, { rng, pools, exclude, usedThemes, failures }) {
  const ids = def.templateId ? [def.templateId] : (def.templateIds ?? []);
  let fallback = null;
  for (const id of shuffled(rng, ids)) {
    const template = getTemplate(id);
    if (!template) {
      failures.push({ templateId: id, reason: 'template-not-found' });
      continue;
    }
    for (let i = 0; i < QUEST_GENERATION.attemptsPerDefinition; i += 1) {
      const subSeed = Math.floor(rng() * 0xffffffff) >>> 0;
      const q = generateFromTemplate(template, {
        type: def.format,
        difficulty: def.difficulty,
        rng: createRng(subSeed),
        pools,
        params: def.params,
        exclude,
        learningContent: def.learningContent ?? 'counting',
      });
      if (!q) {
        failures.push({ templateId: id, subSeed, reason: 'generation-failed' });
        continue;
      }
      q.generationSeed = subSeed;
      if (!matchesDefinition(q, def)) {
        failures.push({ templateId: id, subSeed, reason: 'definition-mismatch' });
        continue;
      }
      const theme = themeOf(q);
      if (theme && usedThemes.has(theme) && i < QUEST_GENERATION.themeRetries) {
        fallback = fallback ?? q;
        continue;
      }
      return q;
    }
  }
  return fallback;
}

/** 条件に合う固定問題（予備）。固定問題IDの指定があればその中から */
function fixedBase(def, { bank, rng, exclude, grade }) {
  if (!bank) return null;
  const list = def.fixedQuestionIds?.length
    ? def.fixedQuestionIds.map((id) => bank.getById(id)).filter(Boolean)
    : bank.fixedPool({
      grade, group: def.categoryGroup, type: def.format, difficulty: def.difficulty, content: def.learningContent ?? 'counting',
    });
  const candidates = list.filter((q) => matchesDefinition({ ...q, categoryGroup: bank.groupOf(q) }, def)
    && !exclude.has(bank.signatures?.get(q.id) ?? computeSignature(q)));
  if (!candidates.length) return null;
  const q = shuffled(rng, candidates)[0];
  return { ...q, categoryGroup: bank.groupOf(q), signature: bank.signatures?.get(q.id) ?? computeSignature(q) };
}

/**
 * ステージの問題をすべて作る（バトルを始める前に確定する）。
 * @param {object} o { stage, pools, bank, seed, grade }
 * @returns {{ ok:true, items, seed, failures } | { ok:false, reason, definitionIndex, seed, failures }}
 */
export function prepareStageQuestions({
  stage, pools, bank = null, seed = 1, grade = 'elementary6',
}) {
  const items = [];
  const failures = [];
  const exclude = new Set();
  const usedThemes = new Set();
  const definitions = stage?.questions ?? [];
  for (const [d, def] of definitions.entries()) {
    const rng = createRng(deriveSeed(seed, d));
    const mission = MISSIONS[def.mission];
    if (!mission) return { ok: false, reason: 'unknown-mission', definitionIndex: d, seed, failures };
    if (mission.kind === 'judge') {
      let rq = null;
      for (let i = 0; i < QUEST_GENERATION.attemptsPerDefinition && !rq; i += 1) {
        const out = generateRankQuestion({
          course: (def.learningContent ?? 'counting') === 'probability' ? 'probability' : 'counting',
          level: def.level ?? 1,
          seed: Math.floor(rng() * 0xffffffff) >>> 0,
          pools,
          exclude,
          templateId: def.templateId ?? null,
          format: def.format ?? null,
        });
        if (out.question && !exclude.has(out.question.signature)) rq = out.question;
        else failures.push({ definitionIndex: d, reason: 'judge-generation-failed', templateId: def.templateId ?? null });
      }
      if (!rq) return { ok: false, reason: 'generation-failed', definitionIndex: d, seed, failures };
      items.push(judgeItem(stage, items.length, def, rq));
      exclude.add(rq.signature);
      continue;
    }
    if (mission.pair) {
      let pair = null;
      for (let i = 0; i < 6 && !pair; i += 1) {
        pair = generateComparisonPair({
          type: def.format, difficulty: def.difficulty, rng, pools, orderedGroups: def.orderedGroups ?? ['people', 'permutation'], exclude,
        });
      }
      const built = pair?.map((q) => runItem(stage, items.length, def, q, 'comparison'));
      if (!built || built.some((x) => !x)) return { ok: false, reason: 'generation-failed', definitionIndex: d, seed, failures };
      for (const item of built) {
        item.index = items.length;
        items.push(item);
        exclude.add(item.signature);
      }
      continue;
    }
    const base = generateRunBase(def, {
      rng, pools, exclude, usedThemes, failures,
    }) ?? fixedBase(def, {
      bank, rng, exclude, grade,
    });
    const item = base ? runItem(stage, items.length, def, base) : null;
    if (!item) return { ok: false, reason: 'generation-failed', definitionIndex: d, seed, failures };
    items.push(item);
    exclude.add(item.signature);
    const theme = themeOf(base);
    if (theme) usedThemes.add(theme);
  }
  if (items.length !== stageQuestionCount(stage)) return { ok: false, reason: 'count-mismatch', seed, failures };
  return {
    ok: true, items, seed, failures,
  };
}

// ------------------------------------------------------------------ 検証（テスト・開発者確認画面）
/**
 * 1問を検証する（エラーの文字列の配列）：問題データ・ミッションの初期状態・正しい答えで最後まで解けるか。
 * 元の問題オブジェクトが変わっていないことも確かめる。
 */
export function verifyItem(item) {
  const errors = [];
  if (item.kind === 'judge') {
    errors.push(...validateRankQuestion(item.question));
    if (item.question.options.filter((o) => o.isCorrect).length !== 1) errors.push('正解の選択肢がちょうど1つではありません');
    const run = new JudgeRun(item.question, { withAnswer: item.withAnswer });
    const chose = run.choose(item.question.correctOptionId);
    if (!chose?.isCorrect) errors.push('正しい選択肢を選んでも正解になりません');
    if (item.withAnswer) {
      const a = item.question.answer;
      const input = a.type === 'integer' ? String(a.value) : {
        mode: 'fraction', numerator: String(a.numerator), denominator: String(a.denominator), integer: '',
      };
      if (!run.submit(input)?.isCorrect) errors.push('正しい答えを入れても正解になりません');
    }
    if (!run.isComplete) errors.push('最後まで解けません');
    return errors;
  }
  const before = JSON.stringify(item.base);
  errors.push(...validateQuestion(item.base).map((e) => `問題データ：${e}`));
  const run = createMissionRun(item.question);
  const q = item.question;
  if (run.stepIndex !== (q.questStartStep ?? 0)) errors.push('開始ステップが違います');
  const startType = run.step.type;
  if (q.questMission === 'build') {
    const incomplete = q.type === 'tree' ? getBlankNodeIds(run.answer.tree).length > 0 || getCompletedOutcomes(run.answer.tree).length < q.totalCount
      : getUnfilledCellKeys(run.model, run.answer.table).length > 0 || startType !== STEP_TYPES.FILL_TABLE;
    if (!incomplete && startType !== STEP_TYPES.MARK_VALID_CELLS) errors.push('ビルドミッションの図が最初から完成しています');
  }
  if (['search', 'answer', 'reverse'].includes(q.questMission)) {
    if (q.type === 'tree' && getCompletedOutcomes(run.answer.tree).length !== q.totalCount) errors.push('完成した樹形図が用意されていません');
    if (q.type === 'table' && getUnfilledCellKeys(run.model, run.answer.table).length > 0) errors.push('完成した表が用意されていません');
  }
  if (['search', 'answer'].includes(q.questMission)) {
    const selected = q.type === 'tree' ? run.answer.tree.selectedOutcomeNodeIds.length
      : run.model.cellOrder.filter((k) => run.answer.table.cells[k].isSelected).length;
    if (selected > 0) errors.push('最初から結果・マスが選ばれています（答えを教えてしまう）');
  }
  if (q.questMission === 'answer' && ![STEP_TYPES.COUNT_OUTCOMES, STEP_TYPES.CALCULATE_PROBABILITY, STEP_TYPES.CALCULATE_COMPLEMENT].includes(startType)) {
    errors.push('アンサーミッションが数・確率の入力から始まりません');
  }
  if (q.questMission === 'search' && ![STEP_TYPES.SELECT_OUTCOMES, STEP_TYPES.SELECT_CELLS].includes(startType)) errors.push('サーチミッションが選ぶステップから始まりません');
  // 正しい答えで最後まで解けるか（ステップごとに正しい状態を入れて答え合わせ）
  let guard = 0;
  while (!run.isComplete && guard < 10) {
    guard += 1;
    run.fillSolution();
    const r = run.check();
    if (!r?.isCorrect) {
      errors.push(`ステップ ${run.stepIndex + 1}（${run.step.type}）が正しい答えで正解になりません`);
      break;
    }
    run.nextStep();
  }
  if (!run.isComplete) errors.push('最後まで解けません');
  if (JSON.stringify(item.base) !== before) errors.push('元の問題オブジェクトが変更されています');
  return errors;
}

/**
 * ステージを複数のシードで作って検証する（開発者確認画面のデータ検証・テスト）。
 * @returns {{ runs, ok, failures: [{ seed, reason, definitionIndex }], errors: [{ seed, itemIndex, templateId, signature, message }] }}
 */
export function validateStageGeneration(stage, {
  pools, bank = null, seeds = [1], grade = 'elementary6',
}) {
  const failures = [];
  const errors = [];
  let ok = 0;
  for (const seed of seeds) {
    const prepared = prepareStageQuestions({
      stage, pools, bank, seed, grade,
    });
    if (!prepared.ok) {
      failures.push({ seed, reason: prepared.reason, definitionIndex: prepared.definitionIndex ?? null });
      continue;
    }
    const sigs = new Set();
    let good = true;
    for (const item of prepared.items) {
      const def = item.definition;
      const push = (message) => {
        good = false;
        errors.push({
          seed, itemIndex: item.index, mission: item.mission, templateId: item.base?.templateId ?? item.question.sourceTemplateId ?? null, signature: item.signature, message,
        });
      };
      if (sigs.has(item.signature)) push('同じステージに実質的に同じ問題があります');
      sigs.add(item.signature);
      if (item.kind === 'run' && item.mission !== 'comparison' && !matchesDefinition(item.base, def)) push('出題条件と問題が一致しません');
      for (const m of verifyItem(item)) push(m);
    }
    if (prepared.items.length !== stageQuestionCount(stage)) {
      good = false;
      errors.push({ seed, itemIndex: null, message: '問題数と敵のHPが一致しません' });
    }
    if (good) ok += 1;
  }
  return {
    runs: seeds.length, ok, failures, errors,
  };
}
