/**
 * LAB 03「玉の取り出し実験」（第7-B段階 Ver. 0.8.1）。
 *
 * - 玉の色：赤・白（・青）。各色1個以上、合計2〜6個（3色なら3個以上）
 * - 取り出す個数：1個・2個。2個のときは「戻す」「戻さない」「同時に取り出す」
 * - 同じ色の玉も red-1・red-2 のように1個ずつ区別して抽選する（色を等確率で選ぶことはしない）
 * - 基本結果：1個 → 玉 N 通り、戻す → N×N、戻さない → N×(N−1)、同時 → N×(N−1)÷2（組。AB と BA は同じ結果）
 * - 1回の実験が終わるたびに、取り出した玉を袋に戻す（実験回数が増えても袋の中身は減らない）
 * 理論の図：1個は樹形図、2個は表（戻さない：対角線が×、同時：対角線と左下半分を使わない）。樹形図の上限は引き上げない。
 */
import { BALL_COLORS } from '../../generators/templates/draw.js';
import {
  DRAW_MODES, buildDrawItems, countGroups, drawOnce, enumerateDraws, itemsContext,
} from './draw-common.js';

export const BALL_COLOR_ORDER = Object.freeze(['red', 'white', 'blue']);
export const BALL_LIMITS = Object.freeze({ maxTotal: 6, minTotal: 2, minPerColor: 1 });
const ORDINAL = ['1個目', '2個目'];

const groupOfId = (id) => id.slice(0, id.lastIndexOf('-'));
const name = (g) => BALL_COLORS[g].name;
const word = (g) => BALL_COLORS[g].word;
const colorsOf = (config) => BALL_COLOR_ORDER.slice(0, config.colorCount);
const countItem = (g, comparison, value) => ({ operation: 'countItem', item: g, comparison, value });
const groupAt = (index, g) => ({ operation: 'itemGroupAt', index, comparison: 'equal', value: g });

export function ballTotal(config) {
  return colorsOf(config).reduce((s, g) => s + config[g], 0);
}

export function ballItems(config) {
  return buildDrawItems(BALL_COLORS, colorsOf(config).map((g) => ({ group: g, count: config[g] })));
}

function drawMode(config) {
  return config.draws === 1 ? 'with' : config.method;
}

function colorParam(config, def = 'red') {
  return { label: '色', values: colorsOf(config).map((g) => ({ value: g, label: word(g) })), default: def };
}

/** 色の組み合わせ（順番を区別する：赤・白 と 白・赤 は別。同時：赤と白 は1つ） */
function comboCategory(config, values) {
  const gs = values.map(groupOfId);
  const order = colorsOf(config);
  if (config.method === 'simultaneous') {
    const sorted = [...gs].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    return {
      id: sorted.join('-'), label: sorted[0] === sorted[1] ? `${name(sorted[0])}と${name(sorted[1])}` : `${name(sorted[0])}と${name(sorted[1])}`, sort: order.indexOf(sorted[0]) * 10 + order.indexOf(sorted[1]),
    };
  }
  return { id: gs.join('-'), label: `${name(gs[0])}・${name(gs[1])}`, sort: order.indexOf(gs[0]) * 10 + order.indexOf(gs[1]) };
}

function distributions(config) {
  if (config.draws === 1) {
    return [
      {
        id: 'color',
        label: '色別',
        categoryOf: (values) => {
          const g = groupOfId(values[0]);
          return { id: g, label: word(g), sort: BALL_COLOR_ORDER.indexOf(g) };
        },
        categoryTarget: (cat) => `color-eq:${cat.id}`,
        defaultTarget: 'color-eq:red',
        predictQuestion: '何色の玉が最も出やすいと思う？',
      },
      {
        id: 'ball',
        label: '玉別',
        categoryOf: (values) => {
          const it = ballItems(config).find((i) => i.id === values[0]);
          return { id: it.id, label: it.label, sort: ballItems(config).indexOf(it) };
        },
        categoryTarget: (cat) => `ball-eq:${cat.id}`,
        defaultTarget: 'ball-eq:red-1',
        predictQuestion: 'どの玉が最も出やすいと思う？（同じ色の玉も1個ずつ区別しているよ）',
      },
    ];
  }
  const simult = config.method === 'simultaneous';
  const list = [
    {
      id: 'combo',
      label: '色の組み合わせ',
      categoryOf: (values) => comboCategory(config, values),
      categoryTarget: simult ? undefined : (cat) => `order:${cat.id}`,
      defaultTarget: simult ? 'cat:combo:red-red' : 'order:red-red',
      predictQuestion: simult ? '取り出した2個の色の組み合わせは、どれが最も出やすいと思う？' : '1個目・2個目の色の組み合わせは、どれが最も出やすいと思う？',
    },
    ...colorsOf(config).map((g) => ({
      id: `count-${g}`,
      label: `${word(g)}の個数`,
      categories: () => [0, 1, 2].map((n) => ({ id: String(n), label: `${n}個`, sort: n })),
      categoryOf: (values) => {
        const n = values.filter((v) => groupOfId(v) === g).length;
        return { id: String(n), label: `${n}個`, sort: n };
      },
      categoryTarget: (cat) => ({ 0: `none:${g}`, 1: `one:${g}`, 2: `both:${g}` }[cat.id]),
      defaultTarget: `both:${g}`,
      categoryTargetLabel: (cat) => `${word(g)}が${cat.label}`,
      predictQuestion: `取り出した2個のうち、${word(g)}は何個になることが最も多いと思う？`,
    })),
    {
      id: 'same',
      label: '同じ色・異なる色',
      categoryOf: (values) => (groupOfId(values[0]) === groupOfId(values[1])
        ? { id: 'same', label: '同じ色', sort: 0 } : { id: 'diff', label: '異なる色', sort: 1 }),
      categoryTarget: (cat) => (cat.id === 'same' ? 'same' : 'different'),
      defaultTarget: 'same',
      predictQuestion: '2個が同じ色になるのと、異なる色になるのとでは、どちらが出やすいと思う？',
    },
  ];
  return list;
}

function targets(config) {
  if (config.draws === 1) {
    return [
      {
        id: 'color-eq', group: '色', optionLabel: '指定した色の玉が出る', param: colorParam(config), label: (g) => `${word(g)}が出る`, condition: (g) => countItem(g, 'equal', 1),
      },
      {
        id: 'color-not', group: '色', optionLabel: '指定した色以外の玉が出る', param: colorParam(config), label: (g) => `${word(g)}以外が出る`, condition: (g) => countItem(g, 'equal', 0),
      },
      {
        id: 'ball-eq',
        group: '玉',
        optionLabel: '指定した1個の玉が出る',
        param: { label: '玉', values: ballItems(config).map((i) => ({ value: i.id, label: i.label })), default: 'red-1' },
        label: (id) => `${ballItems(config).find((i) => i.id === id)?.label ?? id}が出る`,
        condition: (id) => ({ operation: 'itemAt', index: 0, comparison: 'equal', value: id }),
      },
    ];
  }
  const simult = config.method === 'simultaneous';
  const list = [
    {
      id: 'both', group: '指定した色', optionLabel: '2個とも指定した色', param: colorParam(config), label: (g) => `2個とも${word(g)}`, condition: (g) => countItem(g, 'equal', 2),
    },
    {
      id: 'some',
      group: '指定した色',
      optionLabel: '少なくとも1個が指定した色',
      param: colorParam(config),
      label: (g) => `少なくとも1個が${word(g)}`,
      condition: (g) => countItem(g, 'greaterThanOrEqual', 1),
      complement: (g) => ({ label: `${word(g)}が1個もない`, condition: countItem(g, 'equal', 0) }),
    },
    {
      id: 'one', group: '指定した色', optionLabel: '指定した色がちょうど1個', param: colorParam(config), label: (g) => `${word(g)}がちょうど1個`, condition: (g) => countItem(g, 'equal', 1),
    },
    {
      id: 'none', group: '指定した色', optionLabel: '指定した色が1個もない', param: colorParam(config), label: (g) => `${word(g)}が1個もない`, condition: (g) => countItem(g, 'equal', 0),
    },
    { id: 'same', group: '同じ色・異なる色', label: '2個とも同じ色', condition: { operation: 'sameGroup', comparison: 'equal', value: true } },
    { id: 'different', group: '同じ色・異なる色', label: '2個が異なる色', condition: { operation: 'sameGroup', comparison: 'equal', value: false } },
  ];
  if (!simult) {
    const pairs = colorsOf(config).flatMap((a) => colorsOf(config).map((b) => `${a}-${b}`));
    list.push(
      {
        id: 'first', group: '順番', optionLabel: '1個目が指定した色', param: colorParam(config), label: (g) => `1個目が${word(g)}`, condition: (g) => groupAt(0, g),
      },
      {
        id: 'second', group: '順番', optionLabel: '2個目が指定した色', param: colorParam(config), label: (g) => `2個目が${word(g)}`, condition: (g) => groupAt(1, g),
      },
      {
        id: 'order',
        group: '順番',
        optionLabel: '指定した順番で色が出る',
        param: {
          label: '色の順番', values: pairs.map((p) => ({ value: p, label: p.split('-').map(name).join('→') })), default: 'red-white',
        },
        label: (p) => {
          const [a, b] = p.split('-');
          return `1個目が${name(a)}、2個目が${name(b)}`;
        },
        condition: (p) => {
          const [a, b] = p.split('-');
          return { logic: 'and', conditions: [groupAt(0, a), groupAt(1, b)] };
        },
      },
    );
  }
  return list;
}

/** 答えを含まない観察のヒント（理論値を隠していても出す） */
function hints(config) {
  if (config.draws === 1) return ['色の種類ではなく、玉1個1個に注目してみよう。'];
  return {
    with: ['取り出した玉を戻すと、袋の中身は元に戻るね。'],
    without: ['戻さないときは、2個目を取り出すときの袋の中身が変わるよ。'],
    simultaneous: ['同時に取り出す場合は、順番を区別しないね。'],
  }[config.method];
}

function discovery(config, distributionId) {
  const counts = colorsOf(config).map((g) => `${word(g)}${config[g]}個`).join('・');
  const n = ballTotal(config);
  if (config.draws === 1) {
    if (distributionId === 'ball') return `玉を1個1個区別すると、${n}個のどの玉も同じ確率（1/${n}）で出るよ。同じ色の玉が多いほど、その色は出やすくなるね。`;
    return `${counts}なので、色の種類は${config.colorCount}種類でも、確率は同じではないよ。${colorsOf(config).map((g) => `${word(g)}は${config[g]}/${n}`).join('、')}（約分する前）だね。`;
  }
  return {
    with: `戻すときは、2個目も${n}個の中から取り出すので、すべての場合は${n}×${n}＝${n * n}通り。同じ玉を2回取り出す場合も数えるよ。`,
    without: `戻さないときは、1個目に取り出した玉が袋から減るので、すべての場合は${n}×${n - 1}＝${n * (n - 1)}通り。1個目の玉を戻すかどうかで、2個目を取り出すときの条件が変わるんだ。`,
    simultaneous: `同時に取り出すときは順番を区別しないので、すべての場合は${n}×${n - 1}÷2＝${(n * (n - 1)) / 2}通り。戻さない場合と同時に取り出す場合では、順番に関係しない条件については同じ確率になるよ。`,
  }[config.method];
}

function normalizeConfig(config = {}) {
  const c = {
    colorCount: [2, 3].includes(Number(config.colorCount)) ? Number(config.colorCount) : 2,
    red: Number.isInteger(Number(config.red)) ? Number(config.red) : 3,
    white: Number.isInteger(Number(config.white)) ? Number(config.white) : 2,
    blue: Number.isInteger(Number(config.blue)) ? Number(config.blue) : 1,
    draws: [1, 2].includes(Number(config.draws)) ? Number(config.draws) : 1,
    method: DRAW_MODES[config.method] ? config.method : 'without',
  };
  return c;
}

function validateConfig(config) {
  const errors = [];
  if (![2, 3].includes(config?.colorCount)) errors.push('玉の色は2色か3色');
  for (const g of BALL_COLOR_ORDER) {
    if (!Number.isInteger(config?.[g]) || config[g] < 1 || config[g] > BALL_LIMITS.maxTotal) errors.push(`${word(g)}の個数は1〜6個`);
  }
  if (errors.length) return errors;
  const total = ballTotal(config);
  if (total > BALL_LIMITS.maxTotal) errors.push(`玉の合計は${BALL_LIMITS.maxTotal}個まで`);
  if (total < BALL_LIMITS.minTotal) errors.push(`玉の合計は${BALL_LIMITS.minTotal}個以上`);
  if (![1, 2].includes(config.draws)) errors.push('取り出す個数は1個か2個');
  if (!DRAW_MODES[config.method]) errors.push('取り出し方は 戻す・戻さない・同時');
  if (config.draws === 2 && config.method !== 'with' && total < 2) errors.push('戻さずに2個取り出すには、袋に2個以上必要');
  return errors;
}

/** 実験条件の入力欄（玉の色数・各色の個数・取り出す個数・取り出し方） */
function configFields(config) {
  const total = ballTotal(config);
  const fields = [
    { id: 'colorCount', label: '玉の色', options: [{ value: 2, label: '2色（赤・白）' }, { value: 3, label: '3色（赤・白・青）' }] },
    ...colorsOf(config).map((g) => ({
      id: g, kind: 'stepper', label: word(g), unit: '個', min: 1, max: BALL_LIMITS.maxTotal, swatch: BALL_COLORS[g].color, group: 'balls',
    })),
    { id: 'total', kind: 'note', group: 'balls', text: `合計：${total}個（最大${BALL_LIMITS.maxTotal}個）` },
    { id: 'draws', label: '取り出す個数', options: [{ value: 1, label: '1個' }, { value: 2, label: '2個' }] },
  ];
  if (config.draws === 2) {
    fields.push({
      id: 'method',
      label: '取り出し方',
      options: [{ value: 'with', label: '戻す' }, { value: 'without', label: '戻さない' }, { value: 'simultaneous', label: '同時に取り出す' }],
    });
  }
  return fields;
}

/** 設定を変えられないときの案内（説明なしに別の設定を変えない） */
function configGuard(config, patch) {
  if (patch.colorCount === 3 && config.colorCount === 2 && config.red + config.white + config.blue > BALL_LIMITS.maxTotal) {
    return `3色にすると青玉が${config.blue}個入り、合計が${BALL_LIMITS.maxTotal}個をこえます。赤玉・白玉を減らして、合計を${BALL_LIMITS.maxTotal - config.blue}個以下にしてから3色にしてください。`;
  }
  return null;
}

export const ballExperiment = Object.freeze({
  id: 'lab-ball',
  name: '玉の取り出し実験',
  icon: '🔴',
  intro: '袋の中から玉を取り出してみよう！ 玉の個数や取り出し方を変えると、どんな違いがあるかな？',
  unitNoun: '玉',
  visual: 'ball',
  configFields,
  configGuard,
  configSummary: (config) => `${colorsOf(config).map((g) => `${name(g)}${config[g]}個`).join('・')}、${config.draws === 1 ? '1個取り出す' : `2個取り出す（${DRAW_MODES[config.method].label}）`}`,
  defaultConfig: Object.freeze({
    colorCount: 2, red: 3, white: 2, blue: 1, draws: 1, method: 'without',
  }),
  devConfigs: Object.freeze([
    { label: '赤3・白2、1個', config: { colorCount: 2, red: 3, white: 2, draws: 1 } },
    { label: '赤3・白2、2個（戻す）', config: { colorCount: 2, red: 3, white: 2, draws: 2, method: 'with' } },
    { label: '赤3・白2、2個（戻さない）', config: { colorCount: 2, red: 3, white: 2, draws: 2, method: 'without' } },
    { label: '赤3・白2、2個（同時）', config: { colorCount: 2, red: 3, white: 2, draws: 2, method: 'simultaneous' } },
    { label: '赤1・白3、2個（戻さない）', config: { colorCount: 2, red: 1, white: 3, draws: 2, method: 'without' } },
    {
      label: '赤2・白2・青1、2個（戻さない）', config: {
        colorCount: 3, red: 2, white: 2, blue: 1, draws: 2, method: 'without',
      },
    },
    {
      label: '赤2・白2・青2、2個（戻す・36通り）', config: {
        colorCount: 3, red: 2, white: 2, blue: 2, draws: 2, method: 'with',
      },
    },
  ]),
  normalizeConfig,
  validateConfig,
  items: ballItems,
  conditionContext: (config) => itemsContext(ballItems(config)),
  enumerateOutcomes(config) {
    const items = ballItems(config);
    const byId = Object.fromEntries(items.map((i) => [i.id, i]));
    return enumerateDraws(items.map((i) => i.id), config.draws, drawMode(config)).map((values) => ({
      key: values.join(','), values, label: outcomeText(config, values, byId),
    }));
  },
  /** 1回の実験：袋のすべての玉から等確率で取り出す（戻さないときは1個目を除いた残りから2個目） */
  runTrial(config, rng) {
    return drawOnce(ballItems(config).map((i) => i.id), config.draws, drawMode(config), rng);
  },
  outcomeLabel(values, config) {
    return outcomeText(config, values);
  },
  describeOutcome(config, values) {
    const byId = Object.fromEntries(ballItems(config).map((i) => [i.id, i]));
    if (values.length === 1) return { parts: [], calc: `${word(groupOfId(values[0]))}が出た` };
    const simult = config.method === 'simultaneous';
    return {
      parts: simult ? [`${byId[values[0]].label}と${byId[values[1]].label}（同時）`] : values.map((v, i) => `${ORDINAL[i]}：${byId[v].label}`),
      calc: groupOfId(values[0]) === groupOfId(values[1]) ? '同じ色' : '異なる色',
    };
  },
  partNames: (config) => (config.draws === 1 ? [''] : ORDINAL.slice()),
  faceLabel: (v) => v,
  distributions,
  targets,
  hints,
  defaultObservation(config) {
    return config.draws === 1
      ? { distributionId: 'color', targetId: 'color-eq:red' }
      : { distributionId: 'same', targetId: 'both:red' };
  },
  theoryFigure(config) {
    const items = ballItems(config);
    const ids = items.map((i) => i.id);
    if (config.draws === 1) {
      return {
        kind: 'tree', items, levelLabels: ['取り出した玉'], joiner: '',
      };
    }
    const m = config.method;
    return {
      kind: 'table',
      items,
      rows: ids,
      columns: ids,
      rowTitle: m === 'simultaneous' ? '玉' : '1個目',
      columnTitle: m === 'simultaneous' ? '玉' : '2個目',
      cellOperation: 'none',
      invalidCellPolicy: m === 'with' ? 'none' : 'diagonal',
      orderMatters: m !== 'simultaneous',
      selectionRule: m === 'simultaneous' ? 'upper-triangle' : undefined,
      note: {
        with: '戻すので、同じ玉を2回取り出す場合（対角線のマス）も数えるよ。',
        without: '戻さないので、同じ玉を2回取り出すことはできない（対角線のマスは×）。',
        simultaneous: '同時に取り出すので順番を区別しない。対角線（同じ玉）は×、左下半分（灰色）は右上と同じ組なので数えないよ。',
      }[m],
    };
  },
  singleMs: (config) => (config.draws === 1 ? 650 : 1000),
  sounds: { start: 'labBallDraw', end: 'labBallDraw' },
  soundCues: (config) => (config.draws === 2 && config.method === 'with' ? [{ at: 420, id: 'labBallReturn' }, { at: 600, id: 'labBallDraw' }]
    : config.draws === 2 && config.method === 'without' ? [{ at: 560, id: 'labBallDraw' }] : []),
  showsStreak: () => false,
  discovery,
});

function outcomeText(config, values, byId = Object.fromEntries(ballItems(config).map((i) => [i.id, i]))) {
  const labels = values.map((v) => byId[v]?.label ?? v);
  if (labels.length === 1) return labels[0];
  return config.method === 'simultaneous' ? `${labels[0]}と${labels[1]}` : `${labels[0]}→${labels[1]}`;
}

export { groupOfId as ballGroupOfId, countGroups };
