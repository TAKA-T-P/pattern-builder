/**
 * LAB 01「コイン実験」（公平なコイン 1〜4枚。4枚は Ver. 0.8.1 追加）。
 * 基本結果はコインA・B・C・Dの表裏の並び（'H' = 表、'T' = 裏）。2枚なら4通り、3枚なら8通り、4枚なら16通り。
 * 観察対象の判定は既存の条件判定エンジン（utils/conditions.js）の条件データで書く。
 */

const FACES = Object.freeze(['H', 'T']);
const FACE_LABEL = Object.freeze({ H: '表', T: '裏' });
const COIN_NAMES = Object.freeze(['A', 'B', 'C', 'D']);
const COUNTS = Object.freeze([1, 2, 3, 4]);

const heads = (values) => values.filter((v) => v === 'H').length;
const countH = (comparison, value) => ({
  operation: 'countItem', item: 'H', comparison, ...(value === undefined ? {} : { value }),
});

function comboLabel(values) {
  return values.map((v) => FACE_LABEL[v]).join('');
}

function distributions(config) {
  const n = config.coinCount;
  if (n === 1) {
    return [{
      id: 'face',
      label: '表・裏',
      categoryOf: (values) => ({ id: values[0], label: FACE_LABEL[values[0]], sort: values[0] === 'H' ? 0 : 1 }),
      categoryTarget: (cat) => (cat.id === 'H' ? 'heads' : 'tails'),
      defaultTarget: 'heads',
      predictQuestion: 'コインを何度も投げると、表と裏のどちらが出やすいと思う？',
    }];
  }
  const list = [
    {
      id: 'combo',
      label: '表裏の組み合わせ',
      defaultTarget: `cat:combo:${'H'.repeat(n)}`,
      categoryOf: (values) => ({ id: values.join(''), label: comboLabel(values), sort: parseInt(values.map((v) => (v === 'H' ? 0 : 1)).join(''), 2) }),
      predictQuestion: `コイン${n}枚の表裏の組み合わせは、どれが最も出やすいと思う？`,
    },
    {
      id: 'heads',
      label: '表の枚数',
      categoryOf: (values) => ({ id: String(heads(values)), label: `${heads(values)}枚`, sort: heads(values) }),
      categoryTarget: (cat) => `heads-eq:${cat.id}`,
      defaultTarget: 'heads-eq:1',
      categoryTargetLabel: (cat) => `表が${cat.label}`,
      predictQuestion: `コインを${n}枚投げたとき、表の枚数は何枚が最も出やすいと思う？`,
    },
  ];
  if (n === 2) {
    list.push({
      id: 'same',
      label: '同じか異なるか',
      categoryOf: (values) => (values[0] === values[1]
        ? { id: 'same', label: '2枚とも同じ', sort: 0 } : { id: 'diff', label: '異なる', sort: 1 }),
      categoryTarget: (cat) => (cat.id === 'same' ? 'same' : 'different'),
      defaultTarget: 'same',
      predictQuestion: '2枚が同じになるのと、異なるのとでは、どちらが出やすいと思う？',
    });
  }
  return list;
}

function targets(config) {
  const n = config.coinCount;
  if (n === 1) {
    return [
      { id: 'heads', group: '表・裏', label: '表が出る', condition: countH('equal', 1), complementLabel: '裏が出る' },
      { id: 'tails', group: '表・裏', label: '裏が出る', condition: countH('equal', 0), complementLabel: '表が出る' },
    ];
  }
  const all = `${n}枚とも`;
  const counts = Array.from({ length: n + 1 }, (_, k) => k);
  const list = [
    {
      id: 'heads-eq',
      group: '表の枚数',
      optionLabel: '表の枚数を指定（0枚＝すべて裏）',
      param: { label: '表の枚数', values: counts.map((k) => ({ value: k, label: `${k}枚` })), default: 1 },
      label: (k) => (k === 0 ? `${all}裏（表が0枚）` : k === n ? `${all}表` : `表がちょうど${k}枚`),
      condition: (k) => countH('equal', k),
    },
    {
      id: 'heads-gte1',
      group: '少なくとも',
      label: '少なくとも1枚が表',
      condition: countH('greaterThanOrEqual', 1),
      // 反対の場合を使った求め方（既存の「反対の場合」の学習内容と同じ言い方）
      complement: { label: `${all}裏`, condition: countH('equal', 0) },
    },
  ];
  if (n === 2) {
    list.push(
      { id: 'same', group: '同じか異なるか', label: '2枚とも同じ', condition: { operation: 'same', comparison: 'equal', value: true } },
      { id: 'different', group: '同じか異なるか', label: '2枚が異なる', condition: { operation: 'same', comparison: 'equal', value: false } },
    );
  } else {
    list.push(
      {
        id: 'heads-gte2',
        group: '少なくとも',
        label: '少なくとも2枚が表',
        condition: countH('greaterThanOrEqual', 2),
        complement: { label: '表が1枚以下', condition: countH('lessThanOrEqual', 1) },
      },
      ...(n === 4 ? [{
        id: 'heads-gte3',
        group: '少なくとも',
        label: '少なくとも3枚が表',
        condition: countH('greaterThanOrEqual', 3),
        complement: { label: '表が2枚以下', condition: countH('lessThanOrEqual', 2) },
      }] : []),
      { id: 'same', group: 'そのほか', label: `${all}同じ`, condition: { operation: 'same', comparison: 'equal', value: true } },
      {
        id: 'coin-heads',
        group: 'そのほか',
        optionLabel: '指定したコインが表',
        param: { label: 'コイン', values: COIN_NAMES.slice(0, n).map((c, i) => ({ value: i, label: `コイン${c}` })), default: 0 },
        label: (i) => `コイン${COIN_NAMES[i]}が表`,
        condition: (i) => ({ operation: 'itemAt', index: i, comparison: 'equal', value: 'H' }),
      },
    );
  }
  return list;
}

/** 実験結果・理論値の表示に合わせた「発見」の文（理論値を表示しているときだけ出す） */
function discovery(config, distributionId) {
  const n = config.coinCount;
  if (n === 1) return '表と裏の理論上の確率は同じ（どちらも1/2）。何回続けて表が出ても、次に表が出る確率は1/2のままだよ。';
  if (n === 2) {
    if (distributionId === 'heads') return '表の枚数は0枚・1枚・2枚の3種類だけど、どれも同じ確率ではないよ。表が1枚になる場合は、表裏と裏表の2通りあるから、ほかの結果より出やすいんだね。';
    if (distributionId === 'same') return '「2枚とも同じ」は表表・裏裏の2通り、「異なる」は表裏・裏表の2通り。どちらも確率は1/2だよ。';
    return 'コインAとコインBを区別すると、表表・表裏・裏表・裏裏の4通りで、どれも同じ確率（1/4）だよ。';
  }
  if (n === 4) {
    if (distributionId === 'heads') return '表の枚数が0枚・1枚・2枚・3枚・4枚になる場合は、1通り・4通り・6通り・4通り・1通り。表が2枚（表と裏が半分ずつ）がいちばん出やすいけれど、確率は6/16＝3/8で、半分より少ないよ。';
    return '4枚のコインを区別すると16通りの結果があり、どれも同じ確率（1/16）だよ。';
  }
  if (distributionId === 'heads') return '表の枚数が1枚・2枚になる場合はそれぞれ3通りあるから、0枚・3枚（1通りずつ）より出やすいんだね。';
  return '3枚のコインを区別すると8通りの結果があり、どれも同じ確率（1/8）だよ。';
}

export const coinExperiment = Object.freeze({
  id: 'lab-coin',
  name: 'コイン実験',
  icon: '🪙',
  intro: 'コインを何度も投げてみよう！ 表と裏は本当に半分ずつになるのかな？',
  unitNoun: 'コイン',
  configFields: Object.freeze([
    { id: 'coinCount', label: 'コインの枚数', options: COUNTS.map((v) => ({ value: v, label: `${v}枚` })) },
  ]),
  defaultConfig: Object.freeze({ coinCount: 1 }),
  normalizeConfig(config = {}) {
    const n = Number(config.coinCount);
    return { coinCount: COUNTS.includes(n) ? n : 1 };
  },
  validateConfig(config) {
    return COUNTS.includes(config?.coinCount) ? [] : ['coinCount は 1・2・3・4 のいずれか'];
  },
  /** すべての基本結果（コインA・B・C・Dを区別した表裏の並び）。理論値の計算に使う（実験結果とは別） */
  enumerateOutcomes(config) {
    let list = [[]];
    for (let i = 0; i < config.coinCount; i += 1) list = list.flatMap((p) => FACES.map((f) => [...p, f]));
    return list.map((values) => ({ key: values.join(','), values, label: comboLabel(values) }));
  },
  /** 1回の実験：それぞれのコインを独立に投げる（公平なコイン） */
  runTrial(config, rng) {
    const values = new Array(config.coinCount);
    for (let i = 0; i < config.coinCount; i += 1) values[i] = rng() < 0.5 ? 'H' : 'T';
    return values;
  },
  outcomeLabel(values) {
    return comboLabel(values);
  },
  partNames(config) {
    return config.coinCount === 1 ? [''] : COIN_NAMES.slice(0, config.coinCount).map((c) => `コイン${c}`);
  },
  faceLabel: (v) => FACE_LABEL[v],
  distributions,
  targets,
  defaultObservation(config) {
    return config.coinCount === 1
      ? { distributionId: 'face', targetId: 'heads' }
      : { distributionId: 'heads', targetId: config.coinCount === 4 ? 'heads-eq:2' : 'heads-eq:1' };
  },
  /** 理論の図：コインは樹形図（コインA・B・C・Dの順に枝分かれ。4枚は4段・16通り） */
  theoryFigure(config) {
    return {
      kind: 'tree',
      items: FACES.map((f) => ({ id: f, label: FACE_LABEL[f] })),
      levelLabels: COIN_NAMES.slice(0, config.coinCount).map((c) => (config.coinCount === 1 ? 'コイン' : `コイン${c}`)),
      joiner: '',
    };
  },
  /** 連続出現の表示（コイン1枚のとき） */
  showsStreak: (config) => config.coinCount === 1,
  discovery,
});
