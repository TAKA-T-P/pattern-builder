/**
 * LAB 06「ルーレット実験」（第7-B段階 Ver. 0.8.1）。
 *
 * - すべての区画が同じ大きさ（中心角 360°÷区画数）。区画の大きさを変える機能はない
 * - 1台・2台（A・B）。1台の区画数は2〜6区画。2台のときは「色×色」か「数字×数字」（色と数字の混在はしない）
 * - 区画は色・数字でまとめず、区画ID（a1〜a6・b1〜b6）を等確率で抽選する。同じ色・同じ数字の区画も別の基本結果
 *   （A に「1」が2区画、B に「2」が3区画あれば、数字の組 (1,2) の基本結果は6通り）
 * - 2台の基本結果は M×N 通り（最大 6×6＝36 通り。既存の表で表示できる範囲）
 * 演出（回転）は乱数で決めた区画の中央に針が来るように止める。停止位置から結果を判定し直すことはしない。
 */
import { CIRCLED } from '../../generators/probability-generator.js';
import { itemsContext } from './draw-common.js';

export const ROULETTE_COLORS = Object.freeze({
  red: { name: '赤', color: '#EF4444', text: '#fff' },
  blue: { name: '青', color: '#2563EB', text: '#fff' },
  yellow: { name: '黄', color: '#FACC15', text: '#422006' },
  green: { name: '緑', color: '#16A34A', text: '#fff' },
});
export const COLOR_ORDER = Object.freeze(['red', 'blue', 'yellow', 'green']);
export const NUMBER_VALUES = Object.freeze([1, 2, 3, 4, 5, 6]);
const NUMBER_FILLS = ['#E0F2FE', '#FCE7F3', '#DCFCE7', '#FEF3C7', '#EDE9FE', '#FFEDD5'];
export const WHEEL_NAMES = Object.freeze(['ルーレットA', 'ルーレットB']);
export const ROULETTE_LIMITS = Object.freeze({ minSectors: 2, maxSectors: 6 });

/** すぐに実験を始められるプリセット（使わなくてもよい） */
export const ROULETTE_PRESETS = Object.freeze([
  { id: 'color2', label: '2色均等', kind: 'color', sectors: ['red', 'red', 'blue', 'blue'] },
  { id: 'color3', label: '3色均等', kind: 'color', sectors: ['red', 'red', 'blue', 'blue', 'yellow', 'yellow'] },
  { id: 'color3u', label: '3色不均等', kind: 'color', sectors: ['red', 'red', 'red', 'blue', 'blue', 'yellow'] },
  { id: 'same', label: 'すべて同じ色', kind: 'color', sectors: ['red', 'red', 'red', 'red'] },
  { id: 'num6', label: '1〜6の数字', kind: 'number', sectors: [1, 2, 3, 4, 5, 6] },
  { id: 'numdup', label: '重複する数字', kind: 'number', sectors: [1, 1, 2, 3, 3, 3] },
]);

const DEFAULT_SECTORS = Object.freeze({
  color: { a: ['red', 'red', 'red', 'blue', 'blue', 'yellow'], b: ['red', 'blue', 'blue', 'blue'] },
  number: { a: [1, 2, 3, 4, 5, 6], b: [1, 2, 2] },
});

const colorName = (c) => ROULETTE_COLORS[c].name;
const colorWord = (c) => `${colorName(c)}`;
const and = (...conditions) => ({ logic: 'and', conditions });
const or = (...conditions) => ({ logic: 'or', conditions });
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const opts = (list, unit = '') => list.map((v) => ({ value: v, label: `${v}${unit}` }));

/** 区画の項目（区画ID・番号付きのラベル・グループ（色、または n＋数字）・数値） */
export function wheelItems(config, w) {
  const sectors = w === 0 ? config.a : config.b;
  const prefix = w === 0 ? 'a' : 'b';
  return sectors.map((v, i) => (config.kind === 'color'
    ? {
      id: `${prefix}${i + 1}`, wheel: w, index: i, label: `${colorName(v)}${CIRCLED[i]}`, group: v, color: ROULETTE_COLORS[v].color, textColor: ROULETTE_COLORS[v].text, raw: v,
    }
    : {
      id: `${prefix}${i + 1}`, wheel: w, index: i, label: `${v}（${CIRCLED[i]}）`, group: `n${v}`, value: v, color: '#334155', fill: NUMBER_FILLS[i % NUMBER_FILLS.length], raw: v,
    }));
}

export function rouletteItems(config) {
  return config.wheels === 1 ? wheelItems(config, 0) : [...wheelItems(config, 0), ...wheelItems(config, 1)];
}

const cache = new Map();
/** 区画ID → 区画（同じ条件では作り直さない） */
function lookup(config) {
  const key = JSON.stringify(config);
  let m = cache.get(key);
  if (!m) {
    if (cache.size > 40) cache.clear();
    m = Object.fromEntries(rouletteItems(config).map((i) => [i.id, i]));
    cache.set(key, m);
  }
  return m;
}

const rawOf = (config, id) => lookup(config)[id].raw;

/** 条件に使う色・数字（ルーレットに実際にある値） */
function presentValues(config) {
  const set = new Set(config.wheels === 1 ? config.a : [...config.a, ...config.b]);
  return config.kind === 'color' ? COLOR_ORDER.filter((c) => set.has(c)) : NUMBER_VALUES.filter((n) => set.has(n));
}

function colorParam(config) {
  const values = presentValues(config);
  return { label: '色', values: values.map((c) => ({ value: c, label: colorName(c) })), default: values[0] };
}

function numberParam(config, list = presentValues(config), def = list[0]) {
  return { label: '数', values: opts(list), default: def };
}

function sectorParam(config) {
  const items = wheelItems(config, 0);
  return { label: '区画', values: items.map((i) => ({ value: i.id, label: `区画${CIRCLED[i.index]}（${config.kind === 'color' ? colorName(i.raw) : i.raw}）` })), default: 'a1' };
}

/** 2台の数字の和・差・積として実際に出る値 */
function pairValues(config, f) {
  return [...new Set(config.a.flatMap((x) => config.b.map((y) => f(x, y))))].sort((p, q) => p - q);
}

const num = (v) => ({ id: String(v), label: String(v), sort: v });

function distributions(config) {
  const one = config.wheels === 1;
  if (config.kind === 'color') {
    if (one) {
      return [
        {
          id: 'color',
          label: '色別',
          categoryOf: (values) => {
            const c = rawOf(config, values[0]);
            return { id: c, label: colorName(c), sort: COLOR_ORDER.indexOf(c) };
          },
          categoryTarget: (cat) => `color-eq:${cat.id}`,
          defaultTarget: `color-eq:${presentValues(config)[0]}`,
          predictQuestion: '何色が最も出やすいと思う？',
        },
        {
          id: 'sector',
          label: '区画別',
          categoryOf: (values) => {
            const it = lookup(config)[values[0]];
            return { id: it.id, label: it.label, sort: it.index };
          },
          categoryTarget: (cat) => `sector-eq:${cat.id}`,
          defaultTarget: 'sector-eq:a1',
          predictQuestion: 'どの区画に最も止まりやすいと思う？',
        },
      ];
    }
    const colors = presentValues(config);
    return [
      {
        id: 'combo',
        label: '色の組み合わせ',
        categoryOf: (values) => {
          const [x, y] = values.map((v) => rawOf(config, v));
          return { id: `${x}-${y}`, label: `${colorName(x)}・${colorName(y)}`, sort: COLOR_ORDER.indexOf(x) * 10 + COLOR_ORDER.indexOf(y) };
        },
        categoryTarget: (cat) => `combo:${cat.id}`,
        defaultTarget: `combo:${config.a[0]}-${config.b[0]}`,
        predictQuestion: 'ルーレットA・Bの色の組み合わせは、どれが最も出やすいと思う？',
      },
      {
        id: 'same',
        label: '同じ色・異なる色',
        categoryOf: (values) => (rawOf(config, values[0]) === rawOf(config, values[1])
          ? { id: 'same', label: '同じ色', sort: 0 } : { id: 'diff', label: '異なる色', sort: 1 }),
        categoryTarget: (cat) => (cat.id === 'same' ? 'same' : 'different'),
        defaultTarget: 'same',
        predictQuestion: '2台が同じ色になるのと、異なる色になるのとでは、どちらが出やすいと思う？',
      },
      ...colors.map((c) => ({
        id: `count-${c}`,
        label: `${colorName(c)}の台数`,
        categories: () => [0, 1, 2].map((k) => ({ id: String(k), label: `${k}台`, sort: k })),
        categoryOf: (values) => {
          const k = values.filter((v) => rawOf(config, v) === c).length;
          return { id: String(k), label: `${k}台`, sort: k };
        },
        categoryTarget: (cat) => ({ 0: `none:${c}`, 1: `one:${c}`, 2: `both:${c}` }[cat.id]),
        defaultTarget: `both:${c}`,
        categoryTargetLabel: (cat) => `${colorName(c)}が${cat.label}`,
        predictQuestion: `2台のうち、${colorName(c)}になるのは何台が最も多いと思う？`,
      })),
    ];
  }
  if (one) {
    return [
      {
        id: 'number',
        label: '数字別',
        categoryOf: (values) => num(rawOf(config, values[0])),
        categoryTarget: (cat) => `num-eq:${cat.id}`,
        defaultTarget: `num-eq:${presentValues(config)[0]}`,
        categoryTargetLabel: (cat) => `${cat.label}が出る`,
        predictQuestion: 'どの数字が最も出やすいと思う？',
      },
      {
        id: 'sector',
        label: '区画別',
        categoryOf: (values) => {
          const it = lookup(config)[values[0]];
          return { id: it.id, label: it.label, sort: it.index };
        },
        categoryTarget: (cat) => `sector-eq:${cat.id}`,
        defaultTarget: 'sector-eq:a1',
        predictQuestion: 'どの区画に最も止まりやすいと思う？',
      },
      {
        id: 'parity',
        label: '偶数・奇数',
        categories: () => [{ id: 'even', label: '偶数', sort: 0 }, { id: 'odd', label: '奇数', sort: 1 }],
        categoryOf: (values) => (rawOf(config, values[0]) % 2 === 0 ? { id: 'even', label: '偶数', sort: 0 } : { id: 'odd', label: '奇数', sort: 1 }),
        categoryTarget: (cat) => cat.id,
        defaultTarget: 'even',
        predictQuestion: '偶数と奇数では、どちらが出やすいと思う？',
      },
    ];
  }
  const pair = (values) => values.map((v) => rawOf(config, v));
  return [
    {
      id: 'sum', label: '数字の和', cellOperation: 'sum', categoryOf: (values) => num(pair(values)[0] + pair(values)[1]), categoryTarget: (cat) => `sum-eq:${cat.id}`, defaultTarget: `sum-eq:${pairValues(config, (x, y) => x + y)[0]}`, categoryTargetLabel: (cat) => `和が${cat.label}`, predictQuestion: '2台の数字の和は、何が最も出やすいと思う？',
    },
    {
      id: 'diff', label: '数字の差', cellOperation: 'difference', categoryOf: (values) => num(Math.abs(pair(values)[0] - pair(values)[1])), categoryTarget: (cat) => `diff-eq:${cat.id}`, defaultTarget: `diff-eq:${pairValues(config, (x, y) => Math.abs(x - y))[0]}`, categoryTargetLabel: (cat) => `差が${cat.label}`, predictQuestion: '2台の数字の差（大きい数－小さい数）は、何が最も出やすいと思う？',
    },
    {
      id: 'product', label: '数字の積', cellOperation: 'product', categoryOf: (values) => num(pair(values)[0] * pair(values)[1]), categoryTarget: (cat) => `product-eq:${cat.id}`, defaultTarget: `product-eq:${pairValues(config, (x, y) => x * y)[0]}`, categoryTargetLabel: (cat) => `積が${cat.label}`, predictQuestion: '2台の数字の積は、何が最も出やすいと思う？',
    },
    {
      id: 'same',
      label: '同じ数字・異なる数字',
      cellOperation: 'none',
      categoryOf: (values) => (pair(values)[0] === pair(values)[1] ? { id: 'same', label: '同じ数字', sort: 0 } : { id: 'diff', label: '異なる数字', sort: 1 }),
      categoryTarget: (cat) => (cat.id === 'same' ? 'same' : 'different'),
      defaultTarget: 'same',
      predictQuestion: '2台が同じ数字になるのと、異なる数字になるのとでは、どちらが出やすいと思う？',
    },
    {
      id: 'parity',
      label: '偶数・奇数の組み合わせ',
      cellOperation: 'none',
      categories: () => [{ id: 'even', label: '2台とも偶数', sort: 0 }, { id: 'mixed', label: '偶数と奇数', sort: 1 }, { id: 'odd', label: '2台とも奇数', sort: 2 }],
      categoryOf: (values) => {
        const e = pair(values).filter((v) => v % 2 === 0).length;
        return e === 2 ? { id: 'even', label: '2台とも偶数', sort: 0 } : e === 1 ? { id: 'mixed', label: '偶数と奇数', sort: 1 } : { id: 'odd', label: '2台とも奇数', sort: 2 };
      },
      categoryTarget: (cat) => ({ even: 'both-even', odd: 'both-odd', mixed: 'mixed-parity' }[cat.id]),
      defaultTarget: 'both-even',
      predictQuestion: '「2台とも偶数」「偶数と奇数」「2台とも奇数」のうち、どれが最も出やすいと思う？',
    },
  ];
}

function targets(config) {
  const one = config.wheels === 1;
  if (config.kind === 'color') {
    const isColor = (c) => ({ operation: 'countItem', item: c, comparison: 'equal', value: 1 });
    if (one) {
      return [
        {
          id: 'color-eq', group: '色', optionLabel: '指定した色が出る', param: colorParam(config), label: (c) => `${colorWord(c)}が出る`, condition: isColor,
        },
        {
          id: 'color-not', group: '色', optionLabel: '指定した色以外が出る', param: colorParam(config), label: (c) => `${colorWord(c)}以外が出る`, condition: (c) => ({ operation: 'countItem', item: c, comparison: 'equal', value: 0 }),
        },
        {
          id: 'sector-eq', group: '区画', optionLabel: '指定した区画に止まる', param: sectorParam(config), label: (id) => `区画${CIRCLED[lookup(config)[id].index]}に止まる`, condition: (id) => ({ operation: 'itemAt', index: 0, comparison: 'equal', value: id }),
        },
      ];
    }
    const cnt = (c, comparison, value) => ({ operation: 'countItem', item: c, comparison, value });
    const combos = COLOR_ORDER.filter((c) => config.a.includes(c)).flatMap((x) => COLOR_ORDER.filter((c) => config.b.includes(c)).map((y) => `${x}-${y}`));
    return [
      {
        id: 'both', group: '指定した色', optionLabel: '2台とも指定した色', param: colorParam(config), label: (c) => `2台とも${colorWord(c)}`, condition: (c) => cnt(c, 'equal', 2),
      },
      {
        id: 'some',
        group: '指定した色',
        optionLabel: '少なくとも一方が指定した色',
        param: colorParam(config),
        label: (c) => `少なくとも一方が${colorWord(c)}`,
        condition: (c) => cnt(c, 'greaterThanOrEqual', 1),
        complement: (c) => ({ label: `2台とも${colorWord(c)}以外`, condition: cnt(c, 'equal', 0) }),
      },
      {
        id: 'one', group: '指定した色', optionLabel: '指定した色がちょうど1台', param: colorParam(config), label: (c) => `${colorWord(c)}がちょうど1台`, condition: (c) => cnt(c, 'equal', 1),
      },
      {
        id: 'none', group: '指定した色', hidden: true, param: colorParam(config), label: (c) => `2台とも${colorWord(c)}以外`, condition: (c) => cnt(c, 'equal', 0),
      },
      { id: 'same', group: '同じ色・異なる色', label: '2台とも同じ色', condition: { operation: 'sameGroup', comparison: 'equal', value: true } },
      { id: 'different', group: '同じ色・異なる色', label: '2台が異なる色', condition: { operation: 'sameGroup', comparison: 'equal', value: false } },
      {
        id: 'combo',
        group: '組み合わせ',
        optionLabel: '指定した色の組み合わせになる',
        param: { label: '組み合わせ', values: combos.map((v) => ({ value: v, label: v.split('-').map(colorName).join('・') })), default: combos[0] },
        label: (v) => {
          const [x, y] = v.split('-');
          return `Aが${colorName(x)}、Bが${colorName(y)}`;
        },
        condition: (v) => {
          const [x, y] = v.split('-');
          return and({ operation: 'itemGroupAt', index: 0, comparison: 'equal', value: x }, { operation: 'itemGroupAt', index: 1, comparison: 'equal', value: y });
        },
      },
    ];
  }
  const op = (operation, comparison) => (n) => ({ operation, comparison, value: n });
  if (one) {
    return [
      {
        id: 'num-eq', group: '数字', optionLabel: '指定した数字が出る', param: numberParam(config), label: (n) => `${n}が出る`, condition: op('sum', 'equal'),
      },
      { id: 'even', group: '偶数・奇数', label: '偶数が出る', condition: { operation: 'sum', comparison: 'isEven' } },
      { id: 'odd', group: '偶数・奇数', label: '奇数が出る', condition: { operation: 'sum', comparison: 'isOdd' } },
      {
        id: 'num-gte', group: '大きさ', optionLabel: '指定した数以上', param: numberParam(config, NUMBER_VALUES, 4), label: (n) => `${n}以上が出る`, condition: op('sum', 'greaterThanOrEqual'),
      },
      {
        id: 'num-lte', group: '大きさ', optionLabel: '指定した数以下', param: numberParam(config, NUMBER_VALUES, 2), label: (n) => `${n}以下が出る`, condition: op('sum', 'lessThanOrEqual'),
      },
      {
        id: 'sector-eq', group: '区画', optionLabel: '指定した区画に止まる', param: sectorParam(config), label: (id) => `区画${CIRCLED[lookup(config)[id].index]}に止まる`, condition: (id) => ({ operation: 'itemAt', index: 0, comparison: 'equal', value: id }),
      },
    ];
  }
  const sums = pairValues(config, (x, y) => x + y);
  const diffs = pairValues(config, (x, y) => Math.abs(x - y));
  const products = pairValues(config, (x, y) => x * y);
  // 位置ごとの偶数・奇数は、区画のグループ（n＋数字）で判定する（itemAt は区画IDを返すため）
  const parityAt = (i, even) => or(...NUMBER_VALUES.filter((v) => (v % 2 === 0) === even).map((v) => ({ operation: 'itemGroupAt', index: i, comparison: 'equal', value: `n${v}` })));
  const evenAt = (i) => parityAt(i, true);
  const oddAt = (i) => parityAt(i, false);
  return [
    {
      id: 'sum-eq', group: '数字の和', optionLabel: '和が指定した数', param: numberParam(config, sums), label: (n) => `和が${n}`, condition: op('sum', 'equal'),
    },
    {
      id: 'sum-gte', group: '数字の和', optionLabel: '和が指定した数以上', param: numberParam(config, sums, sums[Math.floor(sums.length / 2)]), label: (n) => `和が${n}以上`, condition: op('sum', 'greaterThanOrEqual'),
    },
    {
      id: 'sum-lte', group: '数字の和', optionLabel: '和が指定した数以下', param: numberParam(config, sums, sums[Math.floor(sums.length / 2)]), label: (n) => `和が${n}以下`, condition: op('sum', 'lessThanOrEqual'),
    },
    { id: 'sum-even', group: '数字の和', label: '和が偶数', condition: { operation: 'sum', comparison: 'isEven' } },
    { id: 'sum-odd', group: '数字の和', label: '和が奇数', condition: { operation: 'sum', comparison: 'isOdd' } },
    {
      id: 'diff-eq', group: '数字の差', optionLabel: '差が指定した数', param: numberParam(config, diffs), label: (n) => `差が${n}`, condition: op('difference', 'equal'),
    },
    {
      id: 'product-eq', group: '数字の積', optionLabel: '積が指定した数', param: numberParam(config, products), label: (n) => `積が${n}`, condition: op('product', 'equal'),
    },
    { id: 'same', group: 'そのほか', label: '2台とも同じ数字', condition: { operation: 'same', comparison: 'equal', value: true } },
    { id: 'different', group: 'そのほか', label: '2台が異なる数字', condition: { operation: 'same', comparison: 'equal', value: false } },
    {
      id: 'some-num',
      group: 'そのほか',
      optionLabel: '少なくとも一方が指定した数字',
      param: numberParam(config),
      label: (n) => `少なくとも一方が${n}`,
      condition: (n) => ({ operation: 'countItem', item: `n${n}`, comparison: 'greaterThanOrEqual', value: 1 }),
      complement: (n) => ({ label: `2台とも${n}以外`, condition: { operation: 'countItem', item: `n${n}`, comparison: 'equal', value: 0 } }),
    },
    { id: 'both-even', group: 'そのほか', label: '2台とも偶数', condition: and(evenAt(0), evenAt(1)) },
    { id: 'both-odd', group: 'そのほか', label: '2台とも奇数', condition: and(oddAt(0), oddAt(1)) },
    {
      id: 'mixed-parity', group: 'そのほか', label: '偶数と奇数が1台ずつ', condition: or(and(evenAt(0), oddAt(1)), and(oddAt(0), evenAt(1))),
    },
  ];
}

function hints(config) {
  if (config.kind === 'color') return ['色の種類の数ではなく、色ごとの区画数に注目しよう。', '1つ1つの区画は同じ確率で選ばれるよ。'];
  return ['同じ数字が複数の区画にあると、その数字はどうなるかな？', '1つ1つの区画は同じ確率で選ばれるよ。'];
}

function discovery(config, distributionId) {
  const m = config.a.length;
  if (config.wheels === 1) {
    if (distributionId === 'sector') return `${m}つの区画は同じ大きさなので、どの区画に止まる確率も1/${m}だよ。`;
    const counts = {};
    for (const v of config.a) counts[v] = (counts[v] ?? 0) + 1;
    const text = Object.entries(counts).map(([v, c]) => `${config.kind === 'color' ? colorName(v) : v}は${c}区画`).join('、');
    if (Object.keys(counts).length === 1) return `すべての区画が同じ${config.kind === 'color' ? '色' : '数字'}なので、必ずそれが出る（確率1）よ。`;
    return `${text}。${config.kind === 'color' ? '色の種類の数' : '数字の種類の数'}ではなく、区画数が確率を決めるよ。同じ大きさの${m}つの区画を1つずつ区別すると、正しい確率を求められるね。${config.kind === 'number' && new Set(config.a).size < m ? '同じ数字が複数の区画にあると、その数字が出やすくなるね。' : ''}`;
  }
  const n = config.b.length;
  return `ルーレットAの${m}区画とルーレットBの${n}区画を区別すると、すべての場合は${m}×${n}＝${m * n}通り。同じ${config.kind === 'color' ? '色' : '数字'}の区画も1つずつ別の場合として数えるよ。`;
}

function validSector(kind, v) {
  return kind === 'color' ? Object.hasOwn(ROULETTE_COLORS, v) : NUMBER_VALUES.includes(v);
}

function normalizeSectors(list, kind, fallback) {
  if (!Array.isArray(list)) return fallback.slice();
  return list.map((v) => (kind === 'number' ? Number(v) : v));
}

function normalizeConfig(config = {}) {
  const kind = config.kind === 'number' ? 'number' : 'color';
  return {
    wheels: Number(config.wheels) === 2 ? 2 : 1,
    kind,
    a: normalizeSectors(config.a, kind, DEFAULT_SECTORS[kind].a),
    b: normalizeSectors(config.b, kind, DEFAULT_SECTORS[kind].b),
  };
}

function validateConfig(config) {
  const errors = [];
  if (![1, 2].includes(config?.wheels)) errors.push('ルーレットは1台か2台');
  if (!['color', 'number'].includes(config?.kind)) errors.push('区画の種類は色か数字');
  for (const [w, list] of [['A', config?.a], ['B', config?.b]]) {
    if (w === 'B' && config?.wheels !== 2) continue;
    if (!Array.isArray(list) || list.length < ROULETTE_LIMITS.minSectors || list.length > ROULETTE_LIMITS.maxSectors) errors.push(`ルーレット${w}の区画数は2〜6区画`);
    else if (!list.every((v) => validSector(config.kind, v))) errors.push(`ルーレット${w}の区画の内容が正しくない`);
  }
  return errors;
}

/** 区画の値を次に変える（色：赤→青→黄→緑→赤、数字：1→2→…→6→1） */
export function nextSectorValue(kind, v) {
  if (kind === 'color') return COLOR_ORDER[(COLOR_ORDER.indexOf(v) + 1) % COLOR_ORDER.length];
  return (v % 6) + 1;
}

/** 区画数を変えたときの区画（増やすときは最後の区画と同じ値を足す。減らすときは後ろから外す） */
export function resizeSectors(list, n) {
  if (n <= list.length) return list.slice(0, n);
  return [...list, ...Array(n - list.length).fill(list[list.length - 1])];
}

function configFields(config) {
  return [
    { id: 'wheels', label: 'ルーレットの台数', options: [{ value: 1, label: '1台' }, { value: 2, label: '2台' }] },
    { id: 'kind', label: '区画の種類', options: [{ value: 'color', label: 'カラー（色）' }, { value: 'number', label: 'ナンバー（数字）' }] },
    { id: 'sectors', kind: 'roulette' },
  ];
}

/** 種類を変えるときは、その種類の初期の区画にする（画面で知らせる） */
function adjustConfig(config, patch) {
  if (patch.kind && patch.kind !== config.kind) {
    return { patch: { ...DEFAULT_SECTORS[patch.kind], ...patch }, notice: `区画の種類を${patch.kind === 'color' ? '色' : '数字'}にしたので、${patch.a ? 'ルーレットBの区画' : '区画の内容'}を初期の${patch.kind === 'color' ? '色' : '数字'}にしました。` };
  }
  return { patch, notice: null };
}

export const rouletteExperiment = Object.freeze({
  id: 'lab-roulette',
  name: 'ルーレット実験',
  icon: '🎯',
  intro: 'ルーレットの色や数字を自由に変えてみよう！ どんな結果が出やすくなるかな？',
  assumption: 'すべての区画は同じ大きさです。針が区画の境目に止まることはないものとします。',
  unitNoun: 'ルーレット',
  visual: 'roulette',
  configFields,
  adjustConfig,
  configSummary: (config) => {
    const one = (list) => list.map((v) => (config.kind === 'color' ? colorName(v) : v)).join('');
    return config.wheels === 1 ? `1台（${one(config.a)}）` : `2台（A：${one(config.a)}／B：${one(config.b)}）`;
  },
  defaultConfig: Object.freeze({
    wheels: 1, kind: 'color', a: DEFAULT_SECTORS.color.a, b: DEFAULT_SECTORS.color.b,
  }),
  devConfigs: Object.freeze([
    { label: '1台・赤3青2黄1', config: { wheels: 1, kind: 'color', a: ['red', 'red', 'red', 'blue', 'blue', 'yellow'] } },
    { label: '1台・すべて赤（4区画）', config: { wheels: 1, kind: 'color', a: ['red', 'red', 'red', 'red'] } },
    { label: '1台・数字 1,1,2,3,3,3', config: { wheels: 1, kind: 'number', a: [1, 1, 2, 3, 3, 3] } },
    {
      label: '2台・色 A赤2青2／B赤1青3', config: {
        wheels: 2, kind: 'color', a: ['red', 'red', 'blue', 'blue'], b: ['red', 'blue', 'blue', 'blue'],
      },
    },
    {
      label: '2台・数字 A1,1,2,3／B1,2,2', config: {
        wheels: 2, kind: 'number', a: [1, 1, 2, 3], b: [1, 2, 2],
      },
    },
    {
      label: '2台・数字 6×6（36通り）', config: {
        wheels: 2, kind: 'number', a: [1, 2, 3, 4, 5, 6], b: [1, 2, 3, 4, 5, 6],
      },
    },
  ]),
  normalizeConfig,
  validateConfig,
  items: rouletteItems,
  conditionContext: (config) => itemsContext(rouletteItems(config)),
  enumerateOutcomes(config) {
    const a = wheelItems(config, 0);
    const list = config.wheels === 1 ? a.map((x) => [x]) : a.flatMap((x) => wheelItems(config, 1).map((y) => [x, y]));
    return list.map((its) => ({ key: its.map((i) => i.id).join(','), values: its.map((i) => i.id), label: its.map((i) => i.label).join('・') }));
  },
  /** 1回の実験：区画IDを等確率で選ぶ（2台は互いに関係なく回す） */
  runTrial(config, rng) {
    const a = `a${1 + Math.floor(rng() * config.a.length)}`;
    if (config.wheels === 1) return [a];
    return [a, `b${1 + Math.floor(rng() * config.b.length)}`];
  },
  outcomeLabel(values, config) {
    return values.map((v) => lookup(config)[v].label).join('・');
  },
  describeOutcome(config, values, distributionId) {
    const its = values.map((v) => lookup(config)[v]);
    const parts = config.wheels === 1 ? [] : its.map((it, i) => `${WHEEL_NAMES[i]}：${it.label}`);
    let calc = null;
    if (config.kind === 'number' && its.length === 2) {
      const [x, y] = its.map((i) => i.raw);
      calc = {
        sum: `数字の和：${x}＋${y}＝${x + y}`,
        diff: `数字の差：${Math.max(x, y)}－${Math.min(x, y)}＝${Math.abs(x - y)}`,
        product: `数字の積：${x}×${y}＝${x * y}`,
        same: x === y ? '同じ数字' : '異なる数字',
      }[distributionId] ?? null;
    }
    if (config.kind === 'color' && its.length === 2) calc = its[0].raw === its[1].raw ? '同じ色' : '異なる色';
    return { parts, calc };
  },
  partNames: (config) => WHEEL_NAMES.slice(0, config.wheels),
  faceLabel: (v) => v,
  distributions,
  targets,
  hints,
  defaultObservation(config) {
    const d = distributions(config)[0];
    return { distributionId: d.id, targetId: d.defaultTarget };
  },
  theoryFigure(config, distributionId) {
    if (config.wheels === 1) return { kind: 'wheel', items: wheelItems(config, 0) };
    const a = wheelItems(config, 0);
    const b = wheelItems(config, 1);
    const dist = distributions(config).find((d) => d.id === distributionId);
    return {
      kind: 'table',
      items: [...a, ...b],
      rows: a.map((i) => i.id),
      columns: b.map((i) => i.id),
      rowTitle: 'ルーレットA',
      columnTitle: 'ルーレットB',
      cellOperation: config.kind === 'number' ? (dist?.cellOperation ?? 'sum') : 'none',
      invalidCellPolicy: 'none',
      note: '同じ色・同じ数字の区画も、区画の番号（①・②…）で区別して1行・1列ずつ並べているよ。表のマスはすべて起こり得る場合だよ。',
    };
  },
  singleMs: () => 950,
  sounds: { start: 'labRouletteSpin', end: 'labRouletteStop' },
  soundCues: () => [],
  showsStreak: () => false,
  discovery,
});
