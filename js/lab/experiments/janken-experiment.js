/**
 * LAB 05「じゃんけん実験」（第7-B段階 Ver. 0.8.1）。
 *
 * - 2人（Aさん・Bさん 3×3＝9通り）・3人（Aさん・Bさん・Cさん 3×3×3＝27通り）
 * - 各人がグー・チョキ・パーをそれぞれ 1/3 の確率で、互いに関係なく出すと仮定する（実際の人の手には偏りがあることもある）
 * - 勝敗は既存の条件判定エンジンの jankenOutcome / jankenResult（2人・3人共通。全員同じ手・3種類すべての手はあいこ）
 * - プレイヤーが手を選んで CPU と対戦する機能はない（全員が独立にランダムな手を出す実験）
 */
import { HANDS } from '../../generators/templates/janken.js';
import { jankenOutcome } from '../../utils/conditions.js';
import { itemsContext } from './draw-common.js';

export const HAND_IDS = Object.freeze(['rock', 'scissors', 'paper']);
export const HAND_INFO = Object.freeze({
  rock: { name: 'グー', emoji: '✊' },
  scissors: { name: 'チョキ', emoji: '✌️' },
  paper: { name: 'パー', emoji: '🖐️' },
});
export const PLAYERS = Object.freeze(['Aさん', 'Bさん', 'Cさん']);

const handName = (h) => HAND_INFO[h].name;
const result = (player, comparison, value) => ({ operation: 'jankenResult', player, comparison, value });
const winners = (comparison, value) => ({ operation: 'jankenWinnerCount', comparison, value });
const losers = (comparison, value) => ({ operation: 'jankenLoserCount', comparison, value });
const winHand = (h) => ({ operation: 'jankenWinningHand', comparison: 'equal', value: h });
const handAt = (i, h) => ({ operation: 'itemAt', index: i, comparison: 'equal', value: h });
const kinds = (n) => ({ operation: 'distinctGroupCount', comparison: 'equal', value: n });
const and = (...conditions) => ({ logic: 'and', conditions });
const handParam = (def = 'rock') => ({ label: '手', values: HAND_IDS.map((h) => ({ value: h, label: handName(h) })), default: def });

export function jankenItems() {
  return HANDS.map((h) => ({ ...h, label: `${HAND_INFO[h.id].emoji}${handName(h.id)}` }));
}

/** 1回の結果（あいこ・勝者・敗者・勝った手）。既存の jankenOutcome を使う */
export function jankenSummary(values) {
  return jankenOutcome(values);
}

function personResult(values, i) {
  const o = jankenOutcome(values);
  if (o.isDraw) return 'draw';
  return o.winners.includes(i) ? 'win' : 'lose';
}

const RESULT_LABEL = { win: '勝ち', lose: '負け', draw: 'あいこ' };

function distributions(config) {
  const n = config.players;
  const winHandDist = {
    id: 'winhand',
    label: '勝った手',
    categories: () => [...HAND_IDS.map((h, i) => ({ id: h, label: `${handName(h)}が勝つ`, sort: i })), { id: 'none', label: 'あいこ', sort: 3 }],
    categoryOf: (values) => {
      const o = jankenOutcome(values);
      return o.isDraw ? { id: 'none', label: 'あいこ', sort: 3 } : { id: o.winningHand, label: `${handName(o.winningHand)}が勝つ`, sort: HAND_IDS.indexOf(o.winningHand) };
    },
    categoryTarget: (cat) => (cat.id === 'none' ? 'draw' : `winhand:${cat.id}`),
    defaultTarget: 'winhand:rock',
    predictQuestion: 'どの手が勝つことが最も多いと思う？（あいこも含めて）',
  };
  if (n === 2) {
    return [
      {
        id: 'result',
        label: '勝敗',
        categories: () => [{ id: 'a', label: 'Aさんの勝ち', sort: 0 }, { id: 'b', label: 'Bさんの勝ち', sort: 1 }, { id: 'draw', label: 'あいこ', sort: 2 }],
        categoryOf: (values) => {
          const r = personResult(values, 0);
          return r === 'win' ? { id: 'a', label: 'Aさんの勝ち', sort: 0 } : r === 'lose' ? { id: 'b', label: 'Bさんの勝ち', sort: 1 } : { id: 'draw', label: 'あいこ', sort: 2 };
        },
        categoryTarget: (cat) => ({ a: 'a-win', b: 'a-lose', draw: 'draw' }[cat.id]),
        defaultTarget: 'draw',
        predictQuestion: 'Aさんの勝ち・Bさんの勝ち・あいこのうち、どれが最も多いと思う？',
      },
      {
        id: 'combo',
        label: '手の組み合わせ',
        categoryOf: (values) => ({ id: values.join('-'), label: values.map(handName).join('・'), sort: HAND_IDS.indexOf(values[0]) * 3 + HAND_IDS.indexOf(values[1]) }),
        categoryTarget: (cat) => `combo:${cat.id}`,
        defaultTarget: 'combo:rock-rock',
        predictQuestion: 'AさんとBさんの手の組み合わせは、どれが最も出やすいと思う？',
      },
      winHandDist,
    ];
  }
  const handCount = HAND_IDS.map((h) => ({
    id: `hand-${h}`,
    label: `${handName(h)}を出した人数`,
    categories: () => [0, 1, 2, 3].map((k) => ({ id: String(k), label: `${k}人`, sort: k })),
    categoryOf: (values) => {
      const k = values.filter((v) => v === h).length;
      return { id: String(k), label: `${k}人`, sort: k };
    },
    categoryTarget: (cat) => `handcount-${h}:${cat.id}`,
    defaultTarget: `hand-one:${h}`,
    categoryTargetLabel: (cat) => `${handName(h)}を出した人が${cat.label}`,
    predictQuestion: `${handName(h)}を出す人は、何人になることが最も多いと思う？`,
  }));
  return [
    {
      id: 'result',
      label: '勝負の結果',
      categories: () => [{ id: '0', label: 'あいこ', sort: 0 }, { id: '1', label: '勝つ人が1人', sort: 1 }, { id: '2', label: '勝つ人が2人', sort: 2 }],
      categoryOf: (values) => {
        const w = jankenOutcome(values).winnerCount;
        return [{ id: '0', label: 'あいこ', sort: 0 }, { id: '1', label: '勝つ人が1人', sort: 1 }, { id: '2', label: '勝つ人が2人', sort: 2 }][w];
      },
      categoryTarget: (cat) => ({ 0: 'draw', 1: 'one-winner', 2: 'two-winners' }[cat.id]),
      defaultTarget: 'draw',
      predictQuestion: '3人でじゃんけんをすると、あいこ・勝つ人が1人・勝つ人が2人のうち、どれが最も多いと思う？',
    },
    {
      id: 'kinds',
      label: '出た手の種類',
      categories: () => [1, 2, 3].map((k) => ({ id: String(k), label: `${k}種類`, sort: k })),
      categoryOf: (values) => {
        const k = new Set(values).size;
        return { id: String(k), label: `${k}種類`, sort: k };
      },
      categoryTarget: (cat) => ({ 1: 'all-same', 2: 'decided', 3: 'all-diff' }[cat.id]),
      defaultTarget: 'all-same',
      categoryTargetLabel: (cat) => `出た手が${cat.label}`,
      predictQuestion: '3人が出した手の種類は、1種類・2種類・3種類のどれが最も多いと思う？',
    },
    {
      id: 'person',
      label: 'Aさんの結果',
      categories: () => ['win', 'lose', 'draw'].map((r, i) => ({ id: r, label: RESULT_LABEL[r], sort: i })),
      categoryOf: (values) => {
        const r = personResult(values, 0);
        return { id: r, label: RESULT_LABEL[r], sort: ['win', 'lose', 'draw'].indexOf(r) };
      },
      categoryTarget: (cat) => ({ win: 'a-win', lose: 'a-lose', draw: 'draw' }[cat.id]),
      defaultTarget: 'a-win',
      categoryTargetLabel: (cat) => `Aさんが${cat.label}`,
      predictQuestion: 'Aさんの勝ち・負け・あいこのうち、どれが最も多いと思う？',
    },
    winHandDist,
    ...handCount,
  ];
}

/** あいこの2種類（全員同じ手・全員異なる手）を分けて数える（理論値の表示中だけ） */
function drawNotes(config, outcomes) {
  const draws = outcomes.filter((o) => jankenOutcome(o.values).isDraw);
  if (config.players === 2) return [`2人のあいこは、2人が同じ手を出す ${draws.length}通り。`];
  const same = draws.filter((o) => new Set(o.values).size === 1).length;
  return [`3人のあいこは2種類：全員が同じ手 ${same}通り ＋ 全員が異なる手 ${draws.length - same}通り ＝ ${draws.length}通り。`];
}

function targets(config) {
  const n = config.players;
  const common = [
    {
      id: 'draw', group: '勝負', label: 'あいこになる', condition: winners('equal', 0), notes: (outcomes) => drawNotes(config, outcomes),
    },
    {
      id: 'decided',
      group: '勝負',
      label: '勝負がつく',
      condition: winners('greaterThanOrEqual', 1),
      complement: { label: 'あいこになる', condition: winners('equal', 0) },
    },
    { id: 'a-win', group: 'Aさん', label: 'Aさんが勝つ', condition: result(0, 'equal', 'win') },
    { id: 'a-lose', group: 'Aさん', label: 'Aさんが負ける', condition: result(0, 'equal', 'lose') },
    {
      id: 'a-notlose',
      group: 'Aさん',
      label: 'Aさんが負けない',
      condition: result(0, 'notEqual', 'lose'),
      complement: { label: 'Aさんが負ける', condition: result(0, 'equal', 'lose') },
    },
    {
      id: 'winhand', group: '手', optionLabel: '指定した手が勝つ', param: handParam(), label: (h) => `${handName(h)}が勝つ`, condition: winHand,
    },
  ];
  if (n === 2) {
    return [
      ...common,
      {
        id: 'a-hand-win', group: '手', optionLabel: 'Aさんが指定した手を出して勝つ', param: handParam(), label: (h) => `Aさんが${handName(h)}を出して勝つ`, condition: (h) => and(handAt(0, h), result(0, 'equal', 'win')),
      },
      {
        id: 'combo',
        group: '手',
        optionLabel: '指定した手の組み合わせになる',
        param: {
          label: '組み合わせ', values: HAND_IDS.flatMap((a) => HAND_IDS.map((b) => ({ value: `${a}-${b}`, label: `${handName(a)}・${handName(b)}` }))), default: 'rock-scissors',
        },
        label: (v) => {
          const [a, b] = v.split('-');
          return `Aさんが${handName(a)}、Bさんが${handName(b)}`;
        },
        condition: (v) => {
          const [a, b] = v.split('-');
          return and(handAt(0, a), handAt(1, b));
        },
      },
    ];
  }
  return [
    ...common,
    { id: 'all-same', group: '出た手', label: '3人とも同じ手を出す', condition: kinds(1) },
    { id: 'all-diff', group: '出た手', label: '3人とも異なる手を出す', condition: kinds(3) },
    { id: 'one-winner', group: '勝つ人数', label: '勝つ人が1人だけ', condition: winners('equal', 1) },
    { id: 'two-winners', group: '勝つ人数', label: '勝つ人が2人', condition: winners('equal', 2) },
    { id: 'a-only-win', group: 'Aさん', label: 'Aさんだけが勝つ', condition: and(result(0, 'equal', 'win'), winners('equal', 1)) },
    { id: 'a-only-lose', group: 'Aさん', label: 'Aさんだけが負ける', condition: and(result(0, 'equal', 'lose'), losers('equal', 1)) },
    {
      id: 'ab-only-win', group: 'Aさん', label: 'AさんとBさんだけが勝つ', condition: and(result(0, 'equal', 'win'), result(1, 'equal', 'win'), winners('equal', 2)),
    },
    {
      id: 'a-only-win-hand', group: '手', optionLabel: 'Aさんだけが指定した手で勝つ', param: handParam(), label: (h) => `Aさんだけが${handName(h)}で勝つ`, condition: (h) => and(handAt(0, h), result(0, 'equal', 'win'), winners('equal', 1)),
    },
    {
      id: 'hand-one', group: '手', optionLabel: '指定した手を出す人がちょうど1人', param: handParam(), label: (h) => `${handName(h)}を出す人がちょうど1人`, condition: (h) => ({ operation: 'countItem', item: h, comparison: 'equal', value: 1 }),
    },
    {
      id: 'hand-some',
      group: '手',
      optionLabel: '少なくとも1人が指定した手を出す',
      param: handParam(),
      label: (h) => `少なくとも1人が${handName(h)}を出す`,
      condition: (h) => ({ operation: 'countItem', item: h, comparison: 'greaterThanOrEqual', value: 1 }),
      complement: (h) => ({ label: `誰も${handName(h)}を出さない`, condition: { operation: 'countItem', item: h, comparison: 'equal', value: 0 } }),
    },
    ...HAND_IDS.map((h) => ({
      id: `handcount-${h}`,
      group: '手',
      hidden: true,
      param: { label: '人数', values: [0, 1, 2, 3].map((k) => ({ value: k, label: `${k}人` })), default: 1 },
      label: (k) => `${handName(h)}を出した人が${k}人`,
      condition: (k) => ({ operation: 'countItem', item: h, comparison: 'equal', value: k }),
    })),
  ];
}

function hints(config) {
  if (config.players === 2) return ['全員が3種類の手を同じ確率で出すと考えているよ。', '2人と3人で、あいこの確率を比べてみよう。'];
  return ['全員が3種類の手を同じ確率で出すと考えているよ。', '勝負がついても、勝つ人が1人とは限らないね。'];
}

function discovery(config, distributionId) {
  if (config.players === 2) {
    if (distributionId === 'combo') return 'AさんとBさんの手を区別すると9通りで、どの組み合わせも同じ確率（1/9）だよ。';
    if (distributionId === 'winhand') return 'グー・チョキ・パーが勝つのは、それぞれ2通りずつ（2/9）。あいこは3通り（1/3）だよ。';
    return 'Aさんの勝ち・Bさんの勝ち・あいこは、どれも3通りずつ。だから、どれも確率は1/3だよ。';
  }
  if (distributionId === 'kinds') return '3人の手が1種類（全員同じ）は3通り、3種類（全員異なる）は6通り。どちらもあいこだね。3人のじゃんけんでは、あいこになるパターンが2種類あるよ。';
  if (distributionId === 'result') return 'あいこ・勝つ人が1人・勝つ人が2人は、どれも9通りずつ（1/3）。あいこの確率は2人のときと同じ1/3だよ。';
  if (distributionId === 'person') return 'Aさんの勝ち・負け・あいこは、どれも9通りずつ（1/3）だよ。';
  if (distributionId === 'winhand') return 'グー・チョキ・パーが勝つのは6通りずつ（2/9）、あいこは9通り（1/3）だよ。';
  return '指定した手を出す人数は、0人8通り・1人12通り・2人6通り・3人1通り。1人になることが最も多いね。';
}

export const jankenExperiment = Object.freeze({
  id: 'lab-janken',
  name: 'じゃんけん実験',
  icon: '✊',
  intro: 'じゃんけんを何度も繰り返してみよう！ 2人と3人では、勝ちやあいこの確率はどう変わるかな？',
  assumption: 'この実験では、全員がグー・チョキ・パーをそれぞれ同じ確率（1/3）で、互いに関係なく出すと考えます（実際の人のじゃんけんでは、出す手にかたよりがあることもあります）。',
  unitNoun: '人',
  visual: 'janken',
  configSummary: (config) => `${config.players}人`,
  configFields: () => [{ id: 'players', label: 'じゃんけんの人数', options: [{ value: 2, label: '2人' }, { value: 3, label: '3人' }] }],
  defaultConfig: Object.freeze({ players: 2 }),
  devConfigs: Object.freeze([
    { label: '2人（9通り）', config: { players: 2 } },
    { label: '3人（27通り）', config: { players: 3 } },
  ]),
  normalizeConfig(config = {}) {
    const n = Number(config.players);
    return { players: [2, 3].includes(n) ? n : 2 };
  },
  validateConfig(config) {
    return [2, 3].includes(config?.players) ? [] : ['じゃんけんの人数は2人か3人'];
  },
  items: jankenItems,
  conditionContext: () => itemsContext(jankenItems()),
  enumerateOutcomes(config) {
    let list = [[]];
    for (let i = 0; i < config.players; i += 1) list = list.flatMap((p) => HAND_IDS.map((h) => [...p, h]));
    return list.map((values) => ({ key: values.join(','), values, label: values.map(handName).join('・') }));
  },
  /** 1回の実験：各人が独立に、グー・チョキ・パーを等確率で出す */
  runTrial(config, rng) {
    const values = new Array(config.players);
    for (let i = 0; i < config.players; i += 1) values[i] = HAND_IDS[Math.floor(rng() * 3)];
    return values;
  },
  outcomeLabel(values) {
    return values.map(handName).join('・');
  },
  describeOutcome(config, values) {
    const o = jankenOutcome(values);
    let calc;
    if (o.isDraw) calc = config.players === 3 && new Set(values).size === 3 ? 'あいこ（3種類の手がすべて出た）' : 'あいこ';
    else calc = `${handName(o.winningHand)}の勝ち（勝った人：${o.winners.map((i) => PLAYERS[i]).join('・')}）`;
    return { parts: values.map((v, i) => `${PLAYERS[i]}：${handName(v)}（${RESULT_LABEL[personResult(values, i)]}）`), calc };
  },
  personResult,
  partNames: (config) => PLAYERS.slice(0, config.players),
  faceLabel: handName,
  distributions,
  targets,
  hints,
  defaultObservation() {
    return { distributionId: 'result', targetId: 'draw' };
  },
  theoryFigure(config) {
    const items = jankenItems();
    if (config.players === 2) {
      return {
        kind: 'table', items, rows: HAND_IDS.slice(), columns: HAND_IDS.slice(), rowTitle: 'Aさん', columnTitle: 'Bさん', cellOperation: 'janken', note: 'マスには、Aさんから見た結果（勝ち・負け・あいこ）を書いているよ。',
      };
    }
    return {
      kind: 'tree', items, levelLabels: PLAYERS.slice(), joiner: '・',
    };
  },
  singleMs: () => 750,
  sounds: { start: 'labJankenStart', end: null },
  soundCues: () => [{ at: 380, id: 'labJankenShow' }],
  showsStreak: () => false,
  discovery,
});
