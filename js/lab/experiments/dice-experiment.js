/**
 * LAB 02「サイコロ実験」（公平な6面のサイコロ 1〜2個）。
 * 2個のときはサイコロA・Bを区別し、基本結果は36通り（同じ目も有効。表の対角線を無効にしない）。
 * 和・差・積などの分類は、36通りの基本結果の度数から求め直す（実験をやり直さなくてよい）。
 * 観察対象の判定は既存の条件判定エンジン（utils/conditions.js）の条件データで書く。
 */

const FACES = Object.freeze([1, 2, 3, 4, 5, 6]);
const DIE_NAMES = Object.freeze(['A', 'B']);
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const opts = (list, unit = '') => list.map((v) => ({ value: v, label: `${v}${unit}` }));

/** 2個のサイコロの積として実際に出る値（36通りから列挙。存在しない積は並べない） */
const PRODUCTS = Object.freeze([...new Set(FACES.flatMap((a) => FACES.map((b) => a * b)))].sort((x, y) => x - y));

const PARITY = Object.freeze({
  even: { id: 'even', label: '2個とも偶数', sort: 0 },
  mixed: { id: 'mixed', label: '偶数と奇数が1個ずつ', sort: 1 },
  odd: { id: 'odd', label: '2個とも奇数', sort: 2 },
});

const num = (v) => ({ id: String(v), label: String(v), sort: v });

function distributions(config) {
  if (config.diceCount === 1) {
    return [
      {
        id: 'face',
        label: '出た目',
        categoryOf: (values) => num(values[0]),
        categoryTarget: (cat) => `face-eq:${cat.id}`,
      defaultTarget: 'face-eq:1',
        categoryTargetLabel: (cat) => `${cat.label}の目`,
        predictQuestion: 'サイコロを何度も振ると、どの目が最も出やすいと思う？',
      },
      {
        id: 'parity',
        label: '偶数・奇数',
        categoryOf: (values) => (values[0] % 2 === 0 ? { id: 'even', label: '偶数', sort: 0 } : { id: 'odd', label: '奇数', sort: 1 }),
        categoryTarget: (cat) => cat.id,
      defaultTarget: 'even',
        predictQuestion: '偶数の目と奇数の目では、どちらが出やすいと思う？',
      },
    ];
  }
  return [
    {
      id: 'sum',
      label: '目の和',
      symbol: '＋',
      categoryOf: (values) => num(values[0] + values[1]),
      categoryTarget: (cat) => `sum-eq:${cat.id}`,
      defaultTarget: 'sum-eq:7',
      categoryTargetLabel: (cat) => `和が${cat.label}`,
      predictQuestion: '2個のサイコロの目の和は、何が最も出やすいと思う？',
      cellOperation: 'sum',
    },
    {
      id: 'diff',
      label: '目の差',
      categoryOf: (values) => num(Math.abs(values[0] - values[1])),
      categoryTarget: (cat) => `diff-eq:${cat.id}`,
      defaultTarget: 'diff-eq:0',
      categoryTargetLabel: (cat) => `差が${cat.label}`,
      predictQuestion: '2個のサイコロの目の差（大きい目－小さい目）は、何が最も出やすいと思う？',
      cellOperation: 'difference',
    },
    {
      id: 'product',
      label: '目の積',
      categoryOf: (values) => num(values[0] * values[1]),
      categoryTarget: (cat) => `product-eq:${cat.id}`,
      defaultTarget: 'product-eq:6',
      categoryTargetLabel: (cat) => `積が${cat.label}`,
      predictQuestion: '2個のサイコロの目の積は、何が最も出やすいと思う？',
      cellOperation: 'product',
    },
    {
      id: 'same',
      label: '同じ目・異なる目',
      categoryOf: (values) => (values[0] === values[1] ? { id: 'same', label: '同じ目', sort: 0 } : { id: 'diff', label: '異なる目', sort: 1 }),
      categoryTarget: (cat) => (cat.id === 'same' ? 'same' : 'different'),
      defaultTarget: 'same',
      predictQuestion: '同じ目が出るのと、異なる目が出るのとでは、どちらが出やすいと思う？',
      cellOperation: 'tuple',
    },
    {
      id: 'parity',
      label: '偶数・奇数の組み合わせ',
      categoryOf: (values) => {
        const evens = values.filter((v) => v % 2 === 0).length;
        return evens === 2 ? PARITY.even : evens === 1 ? PARITY.mixed : PARITY.odd;
      },
      categoryTarget: (cat) => ({ even: 'both-even', odd: 'both-odd', mixed: null }[cat.id]),
      defaultTarget: 'both-even',
      predictQuestion: '「2個とも偶数」「1個ずつ」「2個とも奇数」のうち、どれが最も出やすいと思う？',
      cellOperation: 'tuple',
    },
  ];
}

function targets(config) {
  if (config.diceCount === 1) {
    const face = (comparison) => (n) => ({ operation: 'sum', comparison, value: n });
    return [
      { id: 'face-eq', group: '出た目', param: { label: '目', values: opts(FACES), default: 1 }, label: (n) => `${n}の目が出る`, condition: face('equal') },
      { id: 'even', group: '偶数・奇数', label: '偶数の目が出る', condition: { operation: 'sum', comparison: 'isEven' } },
      { id: 'odd', group: '偶数・奇数', label: '奇数の目が出る', condition: { operation: 'sum', comparison: 'isOdd' } },
      { id: 'face-gte', group: '大きさ', param: { label: '目', values: opts(FACES), default: 5 }, label: (n) => `${n}以上の目が出る`, condition: face('greaterThanOrEqual') },
      { id: 'face-lte', group: '大きさ', param: { label: '目', values: opts(FACES), default: 2 }, label: (n) => `${n}以下の目が出る`, condition: face('lessThanOrEqual') },
      { id: 'prime', group: 'そのほか', label: '素数の目が出る', condition: { operation: 'sum', comparison: 'isPrime' } },
    ];
  }
  const op = (operation, comparison) => (n) => ({ operation, comparison, value: n });
  const both = (comparison) => ({
    logic: 'and',
    conditions: [0, 1].map((index) => ({ operation: 'itemAt', index, comparison })),
  });
  const sums = opts(range(2, 12));
  const diffs = opts(range(0, 5));
  return [
    { id: 'sum-eq', group: '目の和', param: { label: '和', values: sums, default: 7 }, label: (n) => `和が${n}`, condition: op('sum', 'equal') },
    { id: 'sum-gte', group: '目の和', param: { label: '和', values: sums, default: 10 }, label: (n) => `和が${n}以上`, condition: op('sum', 'greaterThanOrEqual') },
    { id: 'sum-lte', group: '目の和', param: { label: '和', values: sums, default: 4 }, label: (n) => `和が${n}以下`, condition: op('sum', 'lessThanOrEqual') },
    { id: 'sum-even', group: '目の和', label: '和が偶数', condition: { operation: 'sum', comparison: 'isEven' } },
    { id: 'sum-odd', group: '目の和', label: '和が奇数', condition: { operation: 'sum', comparison: 'isOdd' } },
    { id: 'sum-prime', group: '目の和', label: '和が素数', condition: { operation: 'sum', comparison: 'isPrime' } },
    { id: 'diff-eq', group: '目の差', param: { label: '差', values: diffs, default: 1 }, label: (n) => `差が${n}`, condition: op('difference', 'equal') },
    { id: 'diff-gte', group: '目の差', param: { label: '差', values: diffs, default: 3 }, label: (n) => `差が${n}以上`, condition: op('difference', 'greaterThanOrEqual') },
    { id: 'diff-lte', group: '目の差', param: { label: '差', values: diffs, default: 1 }, label: (n) => `差が${n}以下`, condition: op('difference', 'lessThanOrEqual') },
    { id: 'product-eq', group: '目の積', param: { label: '積', values: opts(PRODUCTS), default: 6 }, label: (n) => `積が${n}`, condition: op('product', 'equal') },
    { id: 'product-multiple', group: '目の積', param: { label: '数', values: opts(range(2, 6)), default: 6 }, label: (n) => `積が${n}の倍数`, condition: op('product', 'multipleOf') },
    { id: 'product-even', group: '目の積', label: '積が偶数', condition: { operation: 'product', comparison: 'isEven' } },
    { id: 'product-odd', group: '目の積', label: '積が奇数', condition: { operation: 'product', comparison: 'isOdd' } },
    { id: 'same', group: 'そのほか', label: '2個とも同じ目', condition: { operation: 'same', comparison: 'equal', value: true } },
    { id: 'different', group: 'そのほか', label: '2個が異なる目', condition: { operation: 'same', comparison: 'equal', value: false } },
    { id: 'both-even', group: 'そのほか', label: '2個とも偶数', condition: both('isEven') },
    { id: 'both-odd', group: 'そのほか', label: '2個とも奇数', condition: both('isOdd') },
    {
      id: 'some-even',
      group: 'そのほか',
      label: '少なくとも一方が偶数',
      condition: { logic: 'or', conditions: [0, 1].map((index) => ({ operation: 'itemAt', index, comparison: 'isEven' })) },
      complement: { label: '2個とも奇数', condition: both('isOdd') },
    },
    {
      id: 'some-six',
      group: 'そのほか',
      label: '少なくとも一方が6',
      condition: { operation: 'countItem', item: 6, comparison: 'greaterThanOrEqual', value: 1 },
      complement: { label: '2個とも6以外', condition: { operation: 'countItem', item: 6, comparison: 'equal', value: 0 } },
    },
  ];
}

function discovery(config, distributionId) {
  if (config.diceCount === 1) {
    if (distributionId === 'parity') return '偶数（2・4・6）と奇数（1・3・5）はどちらも3通りなので、確率は同じ1/2だよ。';
    return '1〜6の目は同様に確からしく、どの目も確率は1/6。でも、6回振ったからといって、すべての目が1回ずつ出るとは限らないよ。';
  }
  return {
    sum: '和が7になる場合は6通りで、いちばん多いよ。和が2や12になる場合は1通りしかないね。グラフは7を頂点とした山の形になるよ。',
    diff: '差が1になる場合は10通りで、いちばん多いよ。同じ目（差が0）は6通りだね。',
    product: '積の種類ごとに、場合の数がちがうよ。積が6や12になる場合は4通りずつあるけれど、積が1・9・16・25・36になる場合は1通りだけ。',
    same: '同じ目は (1,1)〜(6,6) の6通り、異なる目は30通り。だから同じ目が出る確率は1/6だよ。',
    parity: '2個とも偶数・2個とも奇数はそれぞれ9通り、1個ずつは18通り。1個ずつになる確率は1/2だよ。',
  }[distributionId] ?? '';
}

export const diceExperiment = Object.freeze({
  id: 'lab-dice',
  name: 'サイコロ実験',
  icon: '🎲',
  intro: 'サイコロを何度も振ってみよう！ どの目が出やすいのかな？ 2個振ったときには、どんな規則があるかな？',
  unitNoun: 'サイコロ',
  configFields: Object.freeze([
    { id: 'diceCount', label: 'サイコロの個数', options: [{ value: 1, label: '1個' }, { value: 2, label: '2個' }] },
  ]),
  defaultConfig: Object.freeze({ diceCount: 1 }),
  normalizeConfig(config = {}) {
    const n = Number(config.diceCount);
    return { diceCount: [1, 2].includes(n) ? n : 1 };
  },
  validateConfig(config) {
    return [1, 2].includes(config?.diceCount) ? [] : ['diceCount は 1・2 のいずれか'];
  },
  /** すべての基本結果（2個ならサイコロA・Bを区別した36通り） */
  enumerateOutcomes(config) {
    let list = [[]];
    for (let i = 0; i < config.diceCount; i += 1) list = list.flatMap((p) => FACES.map((f) => [...p, f]));
    return list.map((values) => ({ key: values.join(','), values, label: config.diceCount === 1 ? `${values[0]}` : `(${values.join(',')})` }));
  },
  /** 1回の実験：それぞれのサイコロを独立に振る（公平な6面） */
  runTrial(config, rng) {
    const values = new Array(config.diceCount);
    for (let i = 0; i < config.diceCount; i += 1) values[i] = 1 + Math.floor(rng() * 6);
    return values;
  },
  outcomeLabel(values) {
    return values.length === 1 ? `${values[0]}` : `(${values.join(',')})`;
  },
  partNames(config) {
    return config.diceCount === 1 ? [''] : DIE_NAMES.map((c) => `サイコロ${c}`);
  },
  faceLabel: (v) => String(v),
  distributions,
  targets,
  defaultObservation(config) {
    return config.diceCount === 1
      ? { distributionId: 'face', targetId: 'face-eq:1' }
      : { distributionId: 'sum', targetId: 'sum-eq:7' };
  },
  /** 理論の図：1個は樹形図、2個は6×6の表（選んでいる分類でマスの内容を変える） */
  theoryFigure(config, distributionId) {
    if (config.diceCount === 1) {
      return {
        kind: 'tree', items: FACES.map((f) => ({ id: String(f), label: String(f) })), levelLabels: ['出た目'], joiner: '',
      };
    }
    const dist = distributions(config).find((d) => d.id === distributionId);
    return {
      kind: 'table', rows: FACES, columns: FACES, rowTitle: 'サイコロA', columnTitle: 'サイコロB', cellOperation: dist?.cellOperation ?? 'sum',
    };
  },
  showsStreak: () => false,
  discovery,
});

export { PRODUCTS as DICE_PRODUCTS };
