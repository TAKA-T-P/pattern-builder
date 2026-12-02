/**
 * 樹形図問題の組み立て（自動生成・固定問題の作成で共通）。
 * 設定（項目・階層・条件）から正解を列挙し、難易度に応じた初期樹形図・空欄・ステップを作って、
 * 既存の問題データと同じ形式のオブジェクトを返す。
 *
 * 難易度ごとの初期状態
 * - ★  : 空欄補充（完成した正解の樹形図から、最終階層のノードの一部を空欄にする）
 * - ★★ : 自由作成（正解の樹形図から第1階層だけを固定で用意する）
 * - ★★★: 自由作成（スタートのみ）
 * 順番を区別しない問題でも、第1階層は「正解の樹形図に実際に出てくる項目」だけから作るので、
 * 子を持たない不要な枝（例：4人から2人を選ぶときの D）は用意しない。
 */
import { STEP_TYPES } from '../config.js';
import { filterOutcomes, generateTreeOutcomes } from '../utils/combinatorics.js';
import { sample } from '../utils/random.js';

export const TREE_BLANK_RATIO = Object.freeze({ min: 0.3, max: 0.5 });
export const MAX_BLANKS = 12;

/** 正解の経路から入れ子の initialTree を作る（keepDepth より深いノードは含めない） */
export function outcomesToSpec(outcomes, keepDepth = Infinity) {
  const root = [];
  for (const o of outcomes) {
    let level = root;
    o.slice(0, keepDepth).forEach((itemId) => {
      let node = level.find((n) => n.itemId === itemId);
      if (!node) {
        node = { itemId, fixed: true, children: [] };
        level.push(node);
      }
      level = node.children;
    });
  }
  const clean = (nodes) => nodes.map((n) => (n.children.length
    ? { itemId: n.itemId, fixed: n.fixed, children: clean(n.children) }
    : { itemId: n.itemId, fixed: n.fixed }));
  return clean(root);
}

/** 空欄補充用：最終階層のノードからランダムに空欄を作る */
export function makeFillBlankTree(outcomes, depth, rng) {
  const spec = outcomesToSpec(outcomes);
  const leaves = [];
  const nonTop = [];
  const walk = (nodes, d) => {
    for (const n of nodes) {
      if (d > 1) nonTop.push(n);
      if (d === depth) leaves.push(n);
      if (n.children) walk(n.children, d + 1);
    }
  };
  walk(spec, 1);
  const ratio = TREE_BLANK_RATIO.min + rng() * (TREE_BLANK_RATIO.max - TREE_BLANK_RATIO.min);
  const target = Math.round(nonTop.length * ratio);
  const count = Math.max(Math.min(2, leaves.length), Math.min(target, MAX_BLANKS, leaves.length));
  for (const n of sample(rng, leaves, count)) {
    n.itemId = null;
    n.fixed = false;
  }
  return spec;
}

const DEFAULT_BUILD_INSTRUCTIONS = {
  1: '樹形図の空欄（？）をタップして、入るものを選ぼう。',
  2: '「＋」をタップして枝を追加し、樹形図を完成させよう。',
  3: 'スタートの右の「＋」から、樹形図を作ろう。',
};

/**
 * @param {object} spec
 *   difficulty, rng, items, depth, levelLabels, choicesByLevel, allowReuse, orderMatters, combinationRule,
 *   positionRules, resultJoiner, condition,
 *   text: { question, outcomeNoun, countUnit, explanation, buildNote,
 *           build: { instruction, hints }, select: { instruction, hints }, count: { instruction, hints } }
 */
export function buildTreeQuestion(spec) {
  const { difficulty, rng, text } = spec;
  const config = {
    depth: spec.depth,
    levelLabels: spec.levelLabels,
    editMode: difficulty === 1 ? 'fill-blank' : 'free',
    allowReuse: Boolean(spec.allowReuse),
    orderMatters: spec.orderMatters !== false,
    choicesByLevel: spec.choicesByLevel,
    restrictInvalidChoices: difficulty === 1,
    restrictDuplicateSiblings: difficulty === 1,
    resultJoiner: spec.resultJoiner ?? '',
    initialTree: [],
  };
  if (spec.orderMatters === false) config.combinationRule = spec.combinationRule ?? 'ascending';
  if (spec.positionRules?.length) config.positionRules = spec.positionRules;

  const all = generateTreeOutcomes(config);
  const context = { itemsById: Object.fromEntries(spec.items.map((i) => [i.id, i])) };
  const target = spec.condition ? filterOutcomes(all, spec.condition, context) : all;
  if (difficulty === 1) config.initialTree = makeFillBlankTree(all, spec.depth, rng);
  // 1階層だけの樹形図（サイコロ1個・コイン1回など）は、★★でもスタートから作る
  else if (difficulty === 2 && spec.depth > 1) config.initialTree = outcomesToSpec(all, 1);

  const buildInstruction = text.build?.instruction
    ?? `${DEFAULT_BUILD_INSTRUCTIONS[difficulty]}${text.buildNote ? text.buildNote : ''}`;
  const steps = [{ type: STEP_TYPES.BUILD_TREE, instruction: buildInstruction, hints: text.build.hints }];
  if (spec.condition) {
    steps.push({ type: STEP_TYPES.SELECT_OUTCOMES, instruction: text.select.instruction, hints: text.select.hints });
  }
  steps.push({
    type: STEP_TYPES.COUNT_OUTCOMES,
    countTarget: spec.condition ? 'target' : 'all',
    instruction: text.count.instruction,
    hints: text.count.hints,
  });

  const question = {
    type: 'tree',
    difficulty,
    question: text.question,
    outcomeNoun: text.outcomeNoun,
    items: spec.items,
    treeConfig: config,
    steps,
    correctOutcomes: all,
    totalCount: all.length,
    explanation: text.explanation,
  };
  if (text.countUnit && text.countUnit !== '通り') question.countUnit = text.countUnit;
  if (spec.condition) {
    question.condition = spec.condition;
    question.targetOutcomes = target;
    question.targetCount = target.length;
  }
  if (text.feedback) question.feedback = text.feedback;
  return question;
}

/** 列挙だけを行う（生成前のチェック用） */
export function enumerateTree(spec) {
  const config = {
    depth: spec.depth,
    choicesByLevel: spec.choicesByLevel,
    allowReuse: Boolean(spec.allowReuse),
    orderMatters: spec.orderMatters !== false,
    positionRules: spec.positionRules ?? [],
  };
  const all = generateTreeOutcomes(config);
  const context = { itemsById: Object.fromEntries(spec.items.map((i) => [i.id, i])) };
  const target = spec.condition ? filterOutcomes(all, spec.condition, context) : all;
  return { all, target };
}

/** 空欄数の目安（テスト用に公開） */
export function blankCountRange(nonTopCount) {
  return [Math.round(nonTopCount * TREE_BLANK_RATIO.min), Math.round(nonTopCount * TREE_BLANK_RATIO.max)];
}

