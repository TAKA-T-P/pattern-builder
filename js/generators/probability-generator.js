/**
 * 確率の問題の組み立て（第3段階）。
 *
 * 「取り出す・投げる・回す」実験の共通処理（buildExperimentQuestion）
 *   項目（玉・くじ・コインの面・サイコロの目・ルーレットの区画・カード・人など）と、取り出す回数（階層）、
 *   戻すかどうか（allowReuse）、順番を区別するか（orderMatters）、条件から、既存の樹形図・表の問題を組み立てる。
 *   同じ色の玉なども内部IDを分けて1つずつ区別する（赤①・赤② など）。表示ラベルも番号付きにする。
 *   学習内容が確率なら、「かぞえる（すべての場合）→ かぞえる（条件に合う場合）→ もとめる（確率）」のステップを付ける。
 *
 * 確率に変換してよいのは、抽選方法が問題文に明記され、数え上げた1つ1つの場合が同様に確からしいときだけ。
 * 確率の正解は、すべての場合の数と条件に合う場合の数から算出する（独立した固定値は持たない）。
 */
import { STEP_TYPES } from '../config.js';
import { buildTreeQuestion, enumerateTree } from './tree-config-generator.js';
import { buildTableQuestion, enumerateTable } from './table-config-generator.js';
import { rowCellRefs, targetCellRefs } from './hint-generator.js';
import { firstBranchHint, isGoodTarget, listText, targetExampleHint } from './templates/common.js';
import { isReducedFraction, reduceFraction } from '../utils/fraction.js';
import { toComplementQuestion } from './complement-generator.js';

export const CIRCLED = Object.freeze(['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨']);

/**
 * 番号付きの項目（同じ色の玉・同じ種類のくじなどを1つずつ区別する）
 * @param {Array<{group, name, count, color, value?, textColor?}>} groups
 * @param {object} [o] { alwaysNumber: 1つだけでも①を付ける（既定 true） }
 */
export function numberedItems(groups, o = {}) {
  const items = [];
  for (const g of groups) {
    for (let i = 0; i < g.count; i += 1) {
      const numbered = o.alwaysNumber !== false || g.count > 1;
      const item = {
        id: `${g.group}-${i + 1}`,
        label: numbered ? `${g.name}${CIRCLED[i]}` : g.name,
        group: g.group,
        color: g.color,
      };
      if (g.value !== undefined) item.value = g.value;
      if (g.textColor) item.textColor = g.textColor;
      items.push(item);
    }
  }
  return items;
}

/** 確率の表示（分母が1なら整数） */
export function probabilityText(numerator, denominator) {
  const r = reduceFraction(numerator, denominator);
  return r.denominator === 1 ? String(r.numerator) : `${r.numerator}/${r.denominator}`;
}

/** 「6/36＝1/6」のような約分の式（約分できなければそのまま） */
export function reductionText(numerator, denominator) {
  const r = reduceFraction(numerator, denominator);
  const raw = `${numerator}/${denominator}`;
  if (r.denominator === denominator && r.numerator === numerator) return raw;
  return `${raw}＝${r.denominator === 1 ? r.numerator : `${r.numerator}/${r.denominator}`}`;
}

/** 確率を求めるステップのヒント（約分後の答えは示さない） */
export function probabilityHints({ total, target, condText, unit = '通り', complement = false }) {
  const part = complement ? '反対の場合の数' : '条件に合う場合の数';
  const what = complement ? '反対の場合' : `${condText}場合`;
  const third = (() => {
    if (target === 0) return { text: `${target}/${total}という分数になるね。分子が0の分数は、0と同じ大きさだよ。`, expression: [{ numerator: target, denominator: total }] };
    if (target === total) return { text: `${target}/${total}という分数になるね。分子と分母が同じ分数は、1と同じ大きさだよ。`, expression: [{ numerator: target, denominator: total }] };
    if (isReducedFraction(target, total)) return { text: `${target}/${total}という分数になるね。これ以上約分できるか確かめよう。`, expression: [{ numerator: target, denominator: total }] };
    return { text: `${target}/${total}という分数になるね。分子と分母を同じ数で割って、約分してみよう。`, expression: [{ numerator: target, denominator: total }] };
  })();
  return [
    { text: `確率は、${part}を、すべての場合の数で割って求めるよ。` },
    { text: `すべての場合は${total}${unit}で、${what}は${target}${unit}だったね。どちらが分子になり、どちらが分母になるかな？` },
    third,
  ];
}

function countAllHints(type, { levels, hasInvalid }) {
  if (type === 'tree') {
    return [
      { text: '樹形図の右はしにある結果を、すべて数えよう。' },
      { text: `${levels[0].label}ごとに分けて数え、たし合わせよう。` },
    ];
  }
  return [
    { text: hasInvalid ? '表のマスのうち、×になる（起こらない）マスを除いて数えよう。' : '表のマスをすべて数えよう。' },
    { text: hasInvalid ? '1行に、起こらないマスが1つずつあるね。' : '行の数 × 列の数 で求めることもできるね。' },
  ];
}

function countTargetHints(type, levels) {
  return [
    { text: type === 'tree' ? '「さがす」で選んだ結果の数を数えよう。' : '「さがす」で選んだマスの数を数えよう。' },
    { text: type === 'tree' ? `${levels[0].label}ごとに分けて数えよう。` : '1行ずつ数えて、たし合わせよう。' },
  ];
}

/** 結果の表示（例：樹形図は「赤①白②」、表は「(1,6)」。format: 'join' なら数字をつなげて「25」） */
export function outcomeText(outcome, labelOf, type, joiner = '', format) {
  const labels = outcome.map(labelOf);
  if (format === 'join') return labels.join('');
  if (type === 'table') return `(${labels.join(',')})`;
  return labels.join(joiner);
}

/**
 * 実験の問題を組み立てる。条件に合う場合が適切でない（0通り・すべて）ときは null（extreme のときを除く）。
 * @param {object} spec
 *   type, difficulty, rng, learningContent ('counting' | 'probability'), items, levels: [{ label, choices }],
 *   allowReuse, orderMatters, combinationRule, resultJoiner,
 *   condition, cond: { text, hint1, hint2 }, complement（反対の場合を使う問題。complement-generator を参照）,
 *   noun（出方・取り出し方など）, setup（問題文の前半）, note（同様に確からしいことの説明）,
 *   table: { rowTitle, columnTitle, cornerLabel, cellOperation, pairJoiner, allowFill },
 *   totalExplanation（すべての場合の数の説明文）, buildHints, extreme（確率0・1の問題）, experimentConfig
 */
export function buildExperimentQuestion(spec) {
  const {
    type, difficulty, rng, items, levels, cond,
  } = spec;
  const learningContent = spec.complement ? 'probability' : (spec.learningContent ?? 'counting');
  const itemsById = Object.fromEntries(items.map((i) => [i.id, i]));
  const labelOf = (id) => itemsById[id]?.label ?? String(id);
  const unit = spec.unit ?? '通り';
  const noun = spec.noun ?? '出方';
  const joiner = spec.resultJoiner ?? '';
  const orderMatters = spec.orderMatters !== false;

  let enumeration;
  let tableBase;
  if (type === 'tree') {
    enumeration = enumerateTree({
      items, depth: levels.length, choicesByLevel: levels.map((l) => l.choices), allowReuse: spec.allowReuse,
      orderMatters, condition: spec.condition,
    });
    if (enumeration.all.length > 24) return null;
  } else {
    if (levels.length !== 2) return null;
    tableBase = {
      items,
      rows: levels[0].choices,
      columns: levels[1].choices,
      rowTitle: spec.table?.rowTitle ?? levels[0].label,
      columnTitle: spec.table?.columnTitle ?? levels[1].label,
      cornerLabel: spec.table?.cornerLabel ?? `${levels[0].label}＼${levels[1].label}`,
      cellOperation: spec.table?.cellOperation ?? 'none',
      invalidCellPolicy: spec.allowReuse ? 'none' : 'diagonal',
      orderMatters,
      condition: spec.condition,
    };
    if (spec.table?.pairJoiner !== undefined) tableBase.pairJoiner = spec.table.pairJoiner;
    const t = enumerateTable(tableBase);
    enumeration = { total: t.total, target: t.target, model: t.model };
  }
  const total = type === 'tree' ? enumeration.all.length : enumeration.total;
  const targetCount = type === 'tree' ? enumeration.target.length : enumeration.target;
  if (spec.condition && !spec.extreme && !isGoodTarget(total, targetCount)) return null;

  // 問題文：場合の数なら「何通り」、確率なら抽選方法と同様に確からしいことを明記して「確率を求めなさい」
  // 「ただし、…同様に確からしいものとします。」は問いのあとに置く
  const ask = learningContent === 'probability'
    ? `${cond.text}確率を求めなさい。${spec.note ?? ''}`
    : `${cond ? `${cond.text}場合は何通りありますか。` : `${noun}は全部で何通りありますか。`}`;
  const question = `${spec.setup}${ask}`;

  const resultWord = type === 'tree' ? '結果' : 'マス';
  const selectInstruction = `${cond?.text ?? ''}${resultWord}をすべてタップして選ぼう。`;
  let base;
  if (type === 'tree') {
    const first = levels[0].choices[0];
    const buildHints = spec.buildHints ?? (levels.length === 1
      ? [
        { text: `${levels[0].label}に出るものを、1つずつすべて枝にしよう。` },
        { text: `全部で${levels[0].choices.length}つ（${listText(levels[0].choices.map(labelOf))}）あるね。` },
        { text: '例えば、このような枝になるよ。', highlightPaths: enumeration.all.slice(0, 3) },
      ]
      : [
        {
          text: !orderMatters
            ? '選ぶ順番は関係ないので、同じ組み合わせを2回作らないように、並び順に整理しよう。'
            : (spec.allowReuse
              ? `${levels[1].label}も、${levels[0].label}と同じものから選べるよ。`
              : '一度取り出したものは戻さないので、同じものは1本の枝に2回出てこないよ。'),
        },
        {
          text: `${levels[0].label}が${labelOf(first)}のとき、${levels[1].label}は${listText(enumeration.all.filter((o) => o[0] === first).map((o) => labelOf(o[1])).filter((v, i, a) => a.indexOf(v) === i))}だね。`,
        },
        firstBranchHint(enumeration.all, labelOf, levels[0].label),
      ]);
    base = buildTreeQuestion({
      difficulty,
      rng,
      items,
      depth: levels.length,
      levelLabels: levels.map((l) => l.label),
      choicesByLevel: levels.map((l) => l.choices),
      allowReuse: spec.allowReuse,
      orderMatters,
      combinationRule: spec.combinationRule ?? (difficulty === 3 ? 'any-orientation' : 'ascending'),
      resultJoiner: joiner,
      condition: spec.condition,
      text: {
        question,
        outcomeNoun: noun,
        countUnit: unit,
        explanation: '',
        build: { hints: buildHints },
        select: cond ? {
          instruction: selectInstruction,
          hints: [{ text: cond.hint1 }, { text: cond.hint2 }, enumeration.target.length
            ? targetExampleHint(enumeration.target, labelOf, joiner) : { text: '条件に合う結果が1つもないときは、何も選ばずに答え合わせをしよう。' }],
        } : undefined,
        count: { instruction: cond ? `${cond.text}場合は何通りあるかな？` : `${noun}は全部で何通りあるかな？`, hints: cond ? countTargetHints(type, levels) : countAllHints(type, { levels }) },
      },
    });
  } else {
    const model = enumeration.model;
    const rows = levels[0].choices;
    base = buildTableQuestion({
      ...tableBase,
      difficulty,
      rng,
      allowFill: spec.table?.allowFill !== false,
      text: {
        question,
        outcomeNoun: noun,
        countUnit: unit,
        explanation: '',
        fill: {
          instruction: '表の空欄をタップして、入るものを入れよう。',
          hints: [
            { text: `行は${tableBase.rowTitle}、列は${tableBase.columnTitle}を表しているよ。` },
            { text: spec.table?.fillHint ?? '行と列の見出しを見て、マスに入るものを考えよう。' },
            { text: `${tableBase.rowTitle}が${labelOf(rows[0])}の行を見てみよう。`, highlightCells: rowCellRefs(model, rows[0], 3) },
          ],
        },
        mark: {
          instruction: `${noun}を表すマスをすべてタップして選ぼう。`,
          hints: [{ text: '起こらない場合（同じものを2回取り出すなど）のマスは選ばないよ。' }, { text: '1行ずつ確かめよう。' }],
        },
        select: cond ? {
          instruction: selectInstruction,
          hints: [{ text: cond.hint1 }, { text: cond.hint2 }, targetCellRefs(model, 1).length
            ? { text: '例えば、このマスは条件に合うね。', highlightCells: targetCellRefs(model, 1) }
            : { text: '条件に合うマスが1つもないときは、何も選ばずに答え合わせをしよう。' }],
        } : undefined,
        count: { instruction: cond ? `${cond.text}場合は何通りあるかな？` : `${noun}は全部で何通りあるかな？`, hints: cond ? countTargetHints(type, levels) : countAllHints(type, { levels, hasInvalid: !spec.allowReuse }) },
      },
    });
    base.items = items;
  }
  if (!base) return null;
  base.items = items;
  if (spec.experimentConfig) base.experimentConfig = spec.experimentConfig;

  // 解説：すべての場合 → 条件に合う場合（一覧）→（確率なら）確率
  const sets = type === 'tree'
    ? { all: enumeration.all, target: enumeration.target }
    : null;
  const targetLabels = type === 'tree'
    ? sets.target.map((o) => outcomeText(o, labelOf, 'tree', joiner, spec.outcomeFormat))
    : enumeration.model.targetOutcomeKeys.map((k) => outcomeText(JSON.parse(k), labelOf, 'table', joiner, spec.outcomeFormat));
  const totalText = typeof spec.totalExplanation === 'function' ? spec.totalExplanation(total) : (spec.totalExplanation ?? `すべての場合は${total}${unit}です。`);
  const targetText = !cond ? '' : (targetCount === 0
    ? `${cond.text}場合は1つもありません（0${unit}）。`
    : `${cond.text}のは、${targetLabels.length <= 12 ? `${targetLabels.join('、')}の` : ''}${targetCount}${unit}です。`);
  base.explanation = `${totalText}${targetText}`;
  base.learningContent = 'counting';

  if (spec.complement) return toComplementQuestion(base, { ...spec, labelOf, total, targetCount, resultWord, totalText });
  if (learningContent === 'probability') return toProbabilityQuestion(base, { ...spec, total, targetCount });
  return base;
}

/**
 * 場合の数の問題を確率の問題にする：最後の「かぞえる」を
 * 「かぞえる（すべての場合）→ かぞえる（条件に合う場合）→ もとめる（確率）」に置き換える。
 */
export function toProbabilityQuestion(base, spec) {
  const { total, targetCount, cond } = spec;
  const unit = base.countUnit ?? '通り';
  const levels = spec.levels;
  const type = base.type;
  const steps = base.steps.filter((s) => s.type !== STEP_TYPES.COUNT_OUTCOMES);
  steps.push({
    type: STEP_TYPES.COUNT_OUTCOMES,
    countTarget: 'all',
    instruction: 'すべての場合は何通りあるかな？',
    hints: countAllHints(type, { levels, hasInvalid: type === 'table' && base.tableConfig.invalidCellPolicy === 'diagonal' }),
  });
  steps.push({
    type: STEP_TYPES.COUNT_OUTCOMES,
    countTarget: 'target',
    instruction: `${cond.text}場合は何通りあるかな？`,
    hints: countTargetHints(type, levels),
  });
  steps.push({
    type: STEP_TYPES.CALCULATE_PROBABILITY,
    probabilityTarget: 'target',
    instruction: `${cond.text}確率を求めよう。約分できるときは約分しよう。`,
    hints: probabilityHints({ total, target: targetCount, condText: cond.text, unit }),
  });
  const q = {
    ...base,
    learningContent: 'probability',
    steps,
    correctProbability: reduceFraction(targetCount, total),
    probabilityConfig: { requireReduced: true, allowExtremeProbability: Boolean(spec.extreme) },
    sampleSpaceModel: { kind: 'equiprobable', basis: spec.basis ?? 'それぞれの場合が同様に確からしい' },
  };
  q.explanation = `${base.explanation}それぞれの場合が同様に確からしいので、求める確率は ${reductionText(targetCount, total)} です。`;
  return q;
}
