/**
 * LAB 04「くじ引き実験」（第7-B段階 Ver. 0.8.1）。
 *
 * - くじの合計 2〜6本、当たり 0〜合計本数（はずれは自動）、引く人数 1〜3人（3人のときは合計3〜4本。樹形図24通りまで）
 * - くじは当たり・はずれでまとめず、win-1・lose-2 のように1本ずつ区別する（玉の取り出しと同じ抽選処理 draw-common.js）
 * - 1回の実験：Aさん → Bさん → Cさんの順に、残っているくじから1本ずつ等確率で引く（引いたくじは戻さない）。
 *   全員が引き終わるまでを1回の実験とし、終わったらくじをすべて戻す
 * - 引く順番ごとの当たりの割合は「条件別比較」（1回の実験で2人以上が当たることがあるので、合計が100％になるとは限らない）
 * 引く順番で特定の人が当たりやすくなるような処理はしない。
 */
import { CIRCLED } from '../../generators/probability-generator.js';
import { buildDrawItems, drawOnce, enumerateDraws, itemsContext } from './draw-common.js';

export const LOT_DEFS = Object.freeze({
  win: { group: 'win', name: '当たり', short: '当', color: '#DC2626' },
  lose: { group: 'lose', name: 'はずれ', short: '外', color: '#64748B' },
});
export const PEOPLE = Object.freeze(['Aさん', 'Bさん', 'Cさん']);
export const LOTTERY_LIMITS = Object.freeze({ minTotal: 2, maxTotal: 6, maxTotalForThree: 4 });

const isWin = (id) => id.startsWith('win-');
const winCount = (values) => values.filter(isWin).length;
const winAt = (i) => ({ operation: 'itemGroupAt', index: i, comparison: 'equal', value: 'win' });
const loseAt = (i) => ({ operation: 'itemGroupAt', index: i, comparison: 'equal', value: 'lose' });
const winsEq = (n) => ({ operation: 'countItem', item: 'win', comparison: 'equal', value: n });

export function lotteryItems(config) {
  return buildDrawItems(LOT_DEFS, [{ group: 'win', count: config.wins }, { group: 'lose', count: config.total - config.wins }]);
}

/** 当たり・はずれの並び（'WL' = Aさん当たり・Bさんはずれ） */
export function patternOf(values) {
  return values.map((v) => (isWin(v) ? 'W' : 'L')).join('');
}

function allPatterns(k) {
  let list = [''];
  for (let i = 0; i < k; i += 1) list = list.flatMap((p) => [`${p}W`, `${p}L`]);
  return list;
}

function patternLabel(p) {
  return [...p].map((c) => (c === 'W' ? '当' : '外')).join('・');
}

function patternLongLabel(p) {
  return [...p].map((c, i) => `${PEOPLE[i]}${c === 'W' ? '当たり' : 'はずれ'}`).join('・');
}

function personParam(config) {
  return { label: '人', values: PEOPLE.slice(0, config.people).map((n, i) => ({ value: i, label: n })), default: config.people > 1 ? 1 : 0 };
}

function distributions(config) {
  const k = config.people;
  if (k === 1) {
    return [{
      id: 'result',
      label: '当たり・はずれ',
      categories: () => [{ id: 'W', label: '当たり', sort: 0 }, { id: 'L', label: 'はずれ', sort: 1 }],
      categoryOf: (values) => (isWin(values[0]) ? { id: 'W', label: '当たり', sort: 0 } : { id: 'L', label: 'はずれ', sort: 1 }),
      categoryTarget: (cat) => (cat.id === 'W' ? 'person-win:0' : 'person-lose:0'),
      defaultTarget: 'person-win:0',
      predictQuestion: '当たりとはずれでは、どちらが出やすいと思う？',
    }];
  }
  return [
    {
      id: 'wins',
      label: '当たった人数',
      categories: () => Array.from({ length: k + 1 }, (_, n) => ({ id: String(n), label: `${n}人`, sort: n })),
      categoryOf: (values) => {
        const n = winCount(values);
        return { id: String(n), label: `${n}人`, sort: n };
      },
      categoryTarget: (cat) => `wins-eq:${cat.id}`,
      defaultTarget: 'wins-eq:1',
      categoryTargetLabel: (cat) => `当たった人がちょうど${cat.label}`,
      predictQuestion: '1回の実験で当たる人は、何人になることが最も多いと思う？',
    },
    {
      id: 'pattern',
      label: '当たり・はずれの組み合わせ',
      categories: () => allPatterns(k).map((p, i) => ({ id: p, label: patternLabel(p), sort: i })),
      categoryOf: (values) => {
        const p = patternOf(values);
        return { id: p, label: patternLabel(p), sort: allPatterns(k).indexOf(p) };
      },
      categoryTarget: (cat) => `pattern:${cat.id}`,
      defaultTarget: `pattern:${'W'.repeat(k)}`,
      predictQuestion: `${PEOPLE.slice(0, k).join('・')}の当たり・はずれの組み合わせは、どれが最も出やすいと思う？`,
    },
  ];
}

/** Bさん（2番目以降の人）が当たる場合を、前の人の結果で分けて数える（理論の説明。答えを含むので理論値の表示中だけ） */
function personNotes(config, i, outcomes) {
  if (i === 0 || config.people < 2) return [];
  const matched = outcomes.filter((o) => isWin(o.values[i]));
  const prevWin = matched.filter((o) => isWin(o.values[i - 1])).length;
  const prevLose = matched.length - prevWin;
  const me = PEOPLE[i];
  const prev = PEOPLE[i - 1];
  const lines = [
    `${me}が当たる場合を、${prev}の結果で分けて数えると：${prev}が当たり・${me}も当たり ${prevWin}通り ＋ ${prev}がはずれ・${me}が当たり ${prevLose}通り ＝ ${matched.length}通り。`,
    `前の人の結果を知らない段階では、どの順番の人も当たる確率は ${config.wins}/${config.total}（約分する前）で同じだよ。`,
  ];
  if (i === 1 && config.wins > 0 && config.wins < config.total) {
    lines.push(`ただし、${prev}の結果を知った後では、残りのくじの割合が変わるよ：${prev}が当たりを引いた後は残り${config.total - 1}本中${config.wins - 1}本が当たり、はずれを引いた後は残り${config.total - 1}本中${config.wins}本が当たり。`);
  }
  return lines;
}

function targets(config) {
  const k = config.people;
  const name = (i) => PEOPLE[i];
  const list = [
    {
      id: 'person-win',
      group: '指定した人',
      optionLabel: '指定した人が当たる',
      param: personParam(config),
      label: (i) => `${name(i)}が当たる`,
      condition: winAt,
      notes: (i, outcomes) => personNotes(config, i, outcomes),
    },
    {
      id: 'person-lose', group: '指定した人', optionLabel: '指定した人がはずれる', param: personParam(config), label: (i) => `${name(i)}がはずれる`, condition: loseAt,
    },
  ];
  if (k === 1) return list;
  list.push(
    { id: 'all-win', group: '当たった人数', label: '全員が当たる', condition: winsEq(k) },
    { id: 'none-win', group: '当たった人数', label: '誰も当たらない', condition: winsEq(0) },
    {
      id: 'some-win',
      group: '当たった人数',
      label: '少なくとも1人が当たる',
      condition: { operation: 'countItem', item: 'win', comparison: 'greaterThanOrEqual', value: 1 },
      complement: { label: '誰も当たらない', condition: winsEq(0) },
    },
    { id: 'one-win', group: '当たった人数', label: 'ちょうど1人が当たる', condition: winsEq(1) },
    {
      id: 'wins-eq',
      group: '当たった人数',
      optionLabel: '指定した人数が当たる',
      param: { label: '人数', values: Array.from({ length: k + 1 }, (_, n) => ({ value: n, label: `${n}人` })), default: 1 },
      label: (n) => `当たった人がちょうど${n}人`,
      condition: winsEq,
    },
    {
      id: 'only',
      group: '指定した人',
      optionLabel: '指定した人だけが当たる',
      param: { ...personParam(config), default: 0 },
      label: (i) => `${name(i)}だけが当たる`,
      condition: (i) => ({ logic: 'and', conditions: [winAt(i), winsEq(1)] }),
    },
    {
      id: 'pattern',
      group: '組み合わせ',
      optionLabel: '指定した当たり・はずれの組み合わせ',
      param: { label: '組み合わせ', values: allPatterns(k).map((p) => ({ value: p, label: patternLabel(p) })), default: 'W'.repeat(k) },
      label: (p) => patternLongLabel(p),
      condition: (p) => ({ logic: 'and', conditions: [...p].map((c, i) => (c === 'W' ? winAt(i) : loseAt(i))) }),
    },
  );
  return list;
}

/** 引く順番ごとの当たりの割合（条件別比較。1回の実験で複数の条件に当てはまることがある） */
function conditionGroups(config) {
  if (config.people < 2) return [];
  return [{
    id: 'order',
    label: '引く順番ごとの当たり',
    title: '引く順番ごとの当たりの割合',
    rows: PEOPLE.slice(0, config.people).map((n, i) => ({ id: `person-win:${i}`, label: `${i + 1}番目（${n}）`, short: n })),
    predictQuestion: 'どの順番で引く人が当たりやすいと思う？',
    predictOptions: [
      ...PEOPLE.slice(0, config.people).map((n, i) => ({ value: String(i), label: `${i + 1}番目` })),
      { value: 'same', label: 'どの順番でも同じ' },
    ],
    note: '1回の実験で2人以上が当たることもあるので、それぞれの割合を合計しても100％になるとは限りません（度数分布ではなく、条件ごとの割合の比較です）。',
  }];
}

function hints(config) {
  if (config.people === 1) return ['くじは1本1本区別して考えよう。'];
  return ['先に引いた人と後に引いた人の割合を比べよう。'];
}

function discovery(config, distributionId) {
  const { total, wins, people } = config;
  if (wins === 0) return '当たりくじが0本なので、誰も当たらない（当たる確率は0）。起こらないことの確率は0だよ。';
  if (wins === total) return 'すべてのくじが当たりなので、必ず当たる（当たる確率は1）。必ず起こることの確率は1だよ。';
  if (people === 1) return `${total}本のくじを1本ずつ区別すると、当たりは${wins}本なので、当たる確率は${wins}/${total}（約分する前）だよ。`;
  if (distributionId === 'pattern') return '当たり・はずれの組み合わせによって、場合の数がちがうよ。当たりの本数より多くの人が当たる組み合わせは起こらない（確率0）ね。';
  return `前の人の結果を知らない段階では、どの順番で引いても当たる確率は${wins}/${total}（約分する前）で同じだよ。先に引く方が有利とは限らないね。`;
}

function normalizeConfig(config = {}) {
  const total = Number(config.total);
  const wins = Number(config.wins);
  const people = Number(config.people);
  return {
    total: Number.isInteger(total) ? total : 5,
    wins: Number.isInteger(wins) ? wins : 2,
    people: [1, 2, 3].includes(people) ? people : 2,
  };
}

function validateConfig(config) {
  const errors = [];
  const { total, wins, people } = config ?? {};
  if (!Number.isInteger(total) || total < LOTTERY_LIMITS.minTotal || total > LOTTERY_LIMITS.maxTotal) errors.push('くじの合計は2〜6本');
  if (!Number.isInteger(wins) || wins < 0 || wins > total) errors.push('当たりの本数は0本〜合計本数');
  if (![1, 2, 3].includes(people)) errors.push('引く人数は1〜3人');
  if (people > total) errors.push('引く人数はくじの合計本数以下');
  if (people === 3 && total > LOTTERY_LIMITS.maxTotalForThree) errors.push('3人で引くときは、くじの合計は3〜4本');
  return errors;
}

function configFields(config) {
  const maxTotal = config.people === 3 ? LOTTERY_LIMITS.maxTotalForThree : LOTTERY_LIMITS.maxTotal;
  return [
    {
      id: 'total', kind: 'stepper', label: 'くじの合計', unit: '本', min: Math.max(LOTTERY_LIMITS.minTotal, config.people), max: maxTotal, group: 'lots',
    },
    {
      id: 'wins', kind: 'stepper', label: '当たり', unit: '本', min: 0, max: config.total, swatch: LOT_DEFS.win.color, group: 'lots',
    },
    { id: 'loses', kind: 'note', group: 'lots', text: `はずれ：${config.total - config.wins}本（合計−当たり）` },
    { id: 'people', label: 'くじを引く人数', options: [1, 2, 3].map((n) => ({ value: n, label: `${n}人` })) },
  ];
}

/** 設定を変えられないとき・ほかの設定も変わるときの案内 */
function configGuard(config, patch) {
  if (patch.people === 3 && config.total > LOTTERY_LIMITS.maxTotalForThree) {
    return `3人で引くときは、くじの合計を3〜${LOTTERY_LIMITS.maxTotalForThree}本にしてください（樹形図・表で、すべての場合を表示できる範囲です）。先に「くじの合計」を${LOTTERY_LIMITS.maxTotalForThree}本以下にしてから、3人を選んでください。`;
  }
  if (patch.people && patch.people > config.total) return `引く人数は、くじの合計本数（${config.total}本）以下にしてください。`;
  return null;
}

/** 合計を減らして当たりの本数をこえるときは、当たりの本数も合わせる（画面で知らせる） */
function adjustConfig(config, patch) {
  if (patch.total !== undefined && config.wins > patch.total) {
    return { patch: { ...patch, wins: patch.total }, notice: `くじの合計を${patch.total}本にしたので、当たりの本数も${patch.total}本にしました。` };
  }
  return { patch, notice: null };
}

export const lotteryExperiment = Object.freeze({
  id: 'lab-lottery',
  name: 'くじ引き実験',
  icon: '🎫',
  intro: 'くじ引きは先に引く方が有利なのかな？ 実際に何度も引いて確かめてみよう！',
  unitNoun: 'くじ',
  visual: 'lottery',
  configFields,
  configGuard,
  configSummary: (config) => `${config.total}本中当たり${config.wins}本・${config.people}人が引く`,
  adjustConfig,
  defaultConfig: Object.freeze({ total: 5, wins: 2, people: 2 }),
  devConfigs: Object.freeze([
    { label: '5本中2本・2人', config: { total: 5, wins: 2, people: 2 } },
    { label: '5本中2本・1人', config: { total: 5, wins: 2, people: 1 } },
    { label: '4本中2本・3人（24通り）', config: { total: 4, wins: 2, people: 3 } },
    { label: '6本中1本・2人（30通り）', config: { total: 6, wins: 1, people: 2 } },
    { label: '当たり0本（5本・2人）', config: { total: 5, wins: 0, people: 2 } },
    { label: 'すべて当たり（4本・3人）', config: { total: 4, wins: 4, people: 3 } },
  ]),
  normalizeConfig,
  validateConfig,
  items: lotteryItems,
  conditionContext: (config) => itemsContext(lotteryItems(config)),
  enumerateOutcomes(config) {
    const items = lotteryItems(config);
    const byId = Object.fromEntries(items.map((i) => [i.id, i]));
    return enumerateDraws(items.map((i) => i.id), config.people, 'without').map((values) => ({
      key: values.join(','), values, label: values.map((v) => byId[v].label).join('→'),
    }));
  },
  /** 1回の実験：Aさんから順に、残っているくじから1本ずつ等確率で引く */
  runTrial(config, rng) {
    return drawOnce(lotteryItems(config).map((i) => i.id), config.people, 'without', rng);
  },
  outcomeLabel(values) {
    return patternLabel(patternOf(values));
  },
  describeOutcome(config, values) {
    const byId = Object.fromEntries(lotteryItems(config).map((i) => [i.id, i]));
    return {
      parts: values.map((v, i) => `${PEOPLE[i]}：${byId[v].label}`),
      calc: config.people > 1 ? `当たった人：${winCount(values)}人` : null,
    };
  },
  partNames: (config) => PEOPLE.slice(0, config.people),
  faceLabel: (v) => v,
  distributions,
  targets,
  conditionGroups,
  hints,
  defaultObservation(config) {
    return config.people === 1
      ? { distributionId: 'result', targetId: 'person-win:0' }
      : { distributionId: 'wins', targetId: 'person-win:1' };
  },
  theoryFigure(config) {
    const items = lotteryItems(config);
    const ids = items.map((i) => i.id);
    if (config.people === 2) {
      return {
        kind: 'table',
        items,
        rows: ids,
        columns: ids,
        rowTitle: 'Aさんのくじ',
        columnTitle: 'Bさんのくじ',
        cellOperation: 'none',
        invalidCellPolicy: 'diagonal',
        orderMatters: true,
        note: 'Aさんが引いたくじはBさんは引けないので、対角線のマスは×だよ。',
      };
    }
    return {
      kind: 'tree', items, levelLabels: PEOPLE.slice(0, config.people), joiner: '・',
    };
  },
  singleMs: (config) => 320 + 260 * config.people,
  // 当たり・はずれで音を変えない（景品の獲得のように扱わない）
  sounds: { start: 'labLotShuffle', end: null },
  soundCues: (config) => Array.from({ length: config.people }, (_, i) => ({ at: 280 + 260 * i, id: 'labLotDraw' })),
  showsStreak: () => false,
  discovery,
});

export { CIRCLED, isWin as isWinningLot };
