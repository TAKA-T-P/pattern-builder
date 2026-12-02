/**
 * カテゴリ⑪ じゃんけん
 * 2人（3×3＝9通り。樹形図・表）
 * - janken-win-lose  : Aさん（Bさん）が勝つ・負ける
 * - janken-draw      : あいこになる・勝負がつく
 * - janken-condition : Aさんが負けない・指定した手で勝つ など
 * 3人（3×3×3＝27通り。樹形図のみ・★★・★★★）
 * - janken-three-draw         : あいこ・勝負がつく・3人とも同じ手・3人とも異なる手
 * - janken-three-win-lose     : 指定した人が勝つ・負ける・負けない（あいこを含む）
 * - janken-three-winner-count : 勝つ人が1人だけ・2人
 * - janken-three-specific     : 指定した人だけが勝つ・負ける、指定した2人だけが勝つ
 * - janken-three-compound     : 出す手と勝敗の組み合わせ・手の出現回数
 * 各人がグー・チョキ・パーを同じ確からしさで、互いに関係なく出すものとする（問題文に明記する）。
 * 勝敗は条件判定エンジンの jankenResult・jankenWinnerCount・jankenLoserCount・jankenWinningHand で判定する（2人・3人共通）。
 */
import { buildExperimentQuestion } from '../probability-generator.js';
import { pick, randInt } from '../../utils/random.js';

export const HANDS = Object.freeze([
  { id: 'rock', label: '✊グー', group: 'rock', color: '#B45309' },
  { id: 'scissors', label: '✌️チョキ', group: 'scissors', color: '#2563EB' },
  { id: 'paper', label: '✋パー', group: 'paper', color: '#16A34A' },
]);
const HAND_NAMES = { rock: 'グー', scissors: 'チョキ', paper: 'パー' };
const NOTE = 'AさんもBさんも、グー・チョキ・パーをそれぞれ同じ確からしさで、互いに関係なく出すものとします。';

const result = (player, comparison, value) => ({ operation: 'jankenResult', player, comparison, value });

export function jankenQuestion({ type, difficulty, rng, learningContent, cond }) {
  const ids = HANDS.map((x) => x.id);
  const isProbability = learningContent === 'probability';
  return buildExperimentQuestion({
    type, difficulty, rng, learningContent,
    items: HANDS.map((x) => ({ ...x })),
    levels: [{ label: 'Aさん', choices: ids.slice() }, { label: 'Bさん', choices: ids.slice() }],
    allowReuse: true,
    condition: cond.condition,
    cond,
    noun: '手の出し方',
    setup: 'AさんとBさんの2人が1回じゃんけんをします。',
    note: isProbability ? `ただし、${NOTE}` : '',
    resultJoiner: '・',
    table: {
      rowTitle: 'Aさん', columnTitle: 'Bさん', cornerLabel: 'A＼B', cellOperation: 'janken', allowFill: difficulty === 2,
      fillHint: 'Aさんから見た勝ち・負け・あいこを入れよう。グーはチョキに、チョキはパーに、パーはグーに勝つよ。',
    },
    buildHints: [
      { text: 'Aさんの手は、グー・チョキ・パーの3通りあるね。' },
      { text: 'Aさんがどの手を出しても、Bさんの手は3通りずつあるよ。' },
      { text: 'Aさんがグーのときの枝はこうなるよ。', highlightPaths: [['rock', 'rock'], ['rock', 'scissors'], ['rock', 'paper']] },
    ],
    totalExplanation: (total) => `2人の手の出し方は、3×3＝${total}（通り）です。`,
  });
}

function makeTemplate(id, category, generate) {
  return {
    id, categoryGroup: 'janken', category, grades: ['junior2'], learningContents: ['counting', 'probability'],
    supports: { tree: [1, 2, 3], table: [1, 2, 3] }, generate,
  };
}

const RULE_HINT = 'グーはチョキに、チョキはパーに、パーはグーに勝つよ。';

export const jankenWinLose = makeTemplate('janken-win-lose', 'janken-win-lose', ({ type, difficulty, rng, learningContent }) => {
  const kind = pick(rng, ['aWin', 'bWin', 'aLose']);
  const cond = {
    aWin: { text: 'Aさんが勝つ', condition: result(0, 'equal', 'win'), hint1: RULE_HINT, hint2: 'Aさんの手ごとに、勝てるBさんの手は1つずつだね。' },
    bWin: { text: 'Bさんが勝つ', condition: result(1, 'equal', 'win'), hint1: RULE_HINT, hint2: 'Bさんの手が、Aさんの手に勝っている結果を探そう。' },
    aLose: { text: 'Aさんが負ける', condition: result(0, 'equal', 'lose'), hint1: RULE_HINT, hint2: 'Aさんが負けるのは、Bさんが勝つときと同じだね。' },
  }[kind];
  return jankenQuestion({ type, difficulty, rng, learningContent, cond });
});

export const jankenDraw = makeTemplate('janken-draw', 'janken-draw', ({ type, difficulty, rng, learningContent }) => {
  const draw = rng() < 0.6;
  const cond = draw
    ? { text: 'あいこになる', condition: result(0, 'equal', 'draw'), hint1: '2人のじゃんけんでは、同じ手を出したときにあいこになるよ。', hint2: 'グーとグー、チョキとチョキ、パーとパーだね。' }
    : { text: '勝負がつく', condition: result(0, 'notEqual', 'draw'), hint1: 'あいこ以外のときは、どちらかが勝つね。', hint2: '2人がちがう手を出した結果を選ぼう。' };
  return jankenQuestion({ type, difficulty, rng, learningContent, cond });
});

export const jankenCondition = makeTemplate('janken-condition', 'janken-condition', ({ type, difficulty, rng, learningContent }) => {
  const kind = pick(rng, difficulty === 1 ? ['notLose'] : ['notLose', 'handWin']);
  if (kind === 'notLose') {
    return jankenQuestion({
      type, difficulty, rng, learningContent,
      cond: { text: 'Aさんが負けない', condition: result(0, 'notEqual', 'lose'), hint1: '「負けない」は、勝つかあいこになることだよ。', hint2: 'Aさんが勝つ結果と、あいこの結果を合わせよう。' },
    });
  }
  const hand = pick(rng, ['rock', 'scissors', 'paper']);
  return jankenQuestion({
    type, difficulty, rng, learningContent,
    cond: {
      text: `Aさんが${HAND_NAMES[hand]}を出して勝つ`,
      condition: { logic: 'and', conditions: [{ operation: 'itemAt', index: 0, comparison: 'equal', value: hand }, result(0, 'equal', 'win')] },
      hint1: `Aさんが${HAND_NAMES[hand]}を出した結果だけを見よう。`,
      hint2: RULE_HINT,
    },
  });
});

// ---------------------------------------------------------------- 3人のじゃんけん
const PEOPLE3 = ['A', 'B', 'C'];
const NOTE3 = 'Aさん・Bさん・Cさんは、それぞれグー・チョキ・パーを同じ確からしさで、互いに関係なく出すものとします。';
const DRAW_RULE = '3人のじゃんけんでは、3人とも同じ手のときと、グー・チョキ・パーの3種類がすべて出たときにあいこになるよ。';
const HAND_WORDS = { rock: 'グー', scissors: 'チョキ', paper: 'パー' };
const winners = (comparison, value) => ({ operation: 'jankenWinnerCount', comparison, value });
const losers = (comparison, value) => ({ operation: 'jankenLoserCount', comparison, value });
const all = (...conditions) => ({ logic: 'and', conditions });
const handAt = (index, hand) => ({ operation: 'itemAt', index, comparison: 'equal', value: hand });

/** 3人のじゃんけんの問題（樹形図・3階層・27通り）。勝敗の判定は条件判定エンジンにまかせる */
export function jankenThreeQuestion({
  type, difficulty, rng, learningContent, cond, targetExplanation,
}) {
  if (type !== 'tree') return null;
  const ids = HANDS.map((x) => x.id);
  return buildExperimentQuestion({
    type, difficulty, rng, learningContent,
    items: HANDS.map((x) => ({ ...x })),
    levels: PEOPLE3.map((p) => ({ label: `${p}さん`, choices: ids.slice() })),
    allowReuse: true,
    condition: cond.condition,
    cond,
    noun: '手の出し方',
    setup: 'Aさん・Bさん・Cさんの3人が1回じゃんけんをします。',
    note: learningContent === 'probability' ? `ただし、${NOTE3}` : '',
    resultJoiner: '・',
    targetExplanation,
    buildHints: [
      { text: 'Aさんの手は3通り、そのそれぞれにBさんの手が3通り、さらにそのそれぞれにCさんの手が3通りあるよ。' },
      { text: '同じ手を何人が出してもいいので、どの枝からもグー・チョキ・パーの3本に分かれるね。' },
      { text: 'AさんとBさんがグーのときの枝はこうなるよ。', highlightPaths: [['rock', 'rock', 'rock'], ['rock', 'rock', 'scissors'], ['rock', 'rock', 'paper']] },
    ],
    totalExplanation: (total) => `3人の手の出し方は、全部で 3×3×3＝${total}（通り）あります。`,
  });
}

function makeThree(id, category, supports, generate) {
  return {
    id, categoryGroup: 'janken', category, grades: ['junior2'], learningContents: ['counting', 'probability'], supports: { tree: supports }, generate,
  };
}

const DRAW_EXPLANATION = '3人のじゃんけんであいこになるのは、①3人とも同じ手を出す場合（3通り）と、②3人とも異なる手を出す場合（6通り）の2つです。したがって、あいこになる場合は 3＋6＝9（通り）です。';

export const jankenThreeDraw = makeThree('janken-three-draw', 'janken-three-draw', [2, 3], ({ type, difficulty, rng, learningContent }) => {
  const kind = pick(rng, ['draw', 'decided', 'same', 'different']);
  const cond = {
    draw: {
      text: 'あいこになる', condition: winners('equal', 0),
      hint1: '3人のじゃんけんで、どのようなときにあいこになるか考えてみよう。',
      hint2: '3人とも同じ手を出した場合と、グー・チョキ・パーのすべてが出た場合は、あいこになるね。',
    },
    decided: {
      text: '勝負がつく', condition: winners('greaterThanOrEqual', 1),
      hint1: DRAW_RULE,
      hint2: '出た手が2種類だけのとき、勝負がつくね。あいこ以外の結果を選ぼう。',
    },
    same: {
      text: '3人とも同じ手を出す', condition: { operation: 'sameGroup', comparison: 'equal', value: true },
      hint1: '3人が同じ手を出している結果を探そう。', hint2: 'グー・グー・グーのような結果だね。',
    },
    different: {
      text: '3人とも異なる手を出す', condition: { operation: 'distinctGroupCount', comparison: 'equal', value: 3 },
      hint1: '3人がそれぞれ別の手を出している結果を探そう。', hint2: 'グー・チョキ・パーが1人ずつ出ている結果だね。',
    },
  }[kind];
  const targetExplanation = {
    draw: DRAW_EXPLANATION,
    decided: '勝負がつくのは、あいこ以外の場合です。あいこは、3人とも同じ手（3通り）と3人とも異なる手（6通り）の 3＋6＝9（通り）なので、勝負がつく場合は 27－9＝18（通り）です。',
    same: undefined,
    different: '3人とも異なる手になるのは、Aさんの手が3通り、Bさんの手が残りの2通り、Cさんの手が残りの1通りなので、3×2×1＝6（通り）です。',
  }[kind];
  const q = jankenThreeQuestion({
    type, difficulty, rng, learningContent, cond, targetExplanation,
  });
  // あいこのヒント3：該当する経路の一部（グー・グー・グー、グー・チョキ・パー）を補助表示で強調する
  if (q && kind === 'draw') {
    const select = q.steps.find((s) => s.type === 'select-outcomes');
    select.hints[2] = { text: '3人ともグーの場合や、Aさんがグー、Bさんがチョキ、Cさんがパーの場合は、あいこになるよ。', highlightPaths: [['rock', 'rock', 'rock'], ['rock', 'scissors', 'paper']] };
  }
  return q;
});

export const jankenThreeWinLose = makeThree('janken-three-win-lose', 'janken-three-win-lose', [2, 3], ({ type, difficulty, rng, learningContent }) => {
  const p = randInt(rng, 0, 2);
  const name = `${PEOPLE3[p]}さん`;
  const kind = pick(rng, difficulty === 2 ? ['win', 'lose'] : ['win', 'lose', 'notLose']);
  const cond = {
    win: { text: `${name}が勝つ`, condition: result(p, 'equal', 'win'), hint1: `${name}が勝つ場合には、${name}だけが勝つ場合と、${name}がほかの1人といっしょに勝つ場合があるよ。`, hint2: DRAW_RULE },
    lose: { text: `${name}が負ける`, condition: result(p, 'equal', 'lose'), hint1: `${name}が負ける場合には、${name}だけが負ける場合と、${name}がほかの1人といっしょに負ける場合があるよ。`, hint2: DRAW_RULE },
    notLose: { text: `${name}が負けない（あいこになる場合もふくむ）`, condition: result(p, 'notEqual', 'lose'), hint1: '「負けない」は、勝つかあいこになることだよ。', hint2: `${name}が勝つ結果と、あいこの結果を合わせよう。` },
  }[kind];
  return jankenThreeQuestion({ type, difficulty, rng, learningContent, cond });
});

export const jankenThreeWinnerCount = makeThree('janken-three-winner-count', 'janken-three-winner-count', [3], ({ type, difficulty, rng, learningContent }) => {
  const one = rng() < 0.5;
  const cond = one
    ? { text: '勝つ人が1人だけになる（だれが勝つかは問わない）', condition: winners('equal', 1), hint1: '2人が同じ手を出し、残りの1人がその手に勝つ場合だね。', hint2: 'Aさんだけ・Bさんだけ・Cさんだけが勝つ場合を、すべて合わせよう。' }
    : { text: '勝つ人が2人になる', condition: winners('equal', 2), hint1: '2人が同じ手を出し、残りの1人がその手に負ける場合だね。', hint2: '勝つ2人の組み合わせ（AとB・AとC・BとC）ごとに考えよう。' };
  return jankenThreeQuestion({ type, difficulty, rng, learningContent, cond });
});

export const jankenThreeSpecific = makeThree('janken-three-specific', 'janken-three-specific', [3], ({ type, difficulty, rng, learningContent }) => {
  const p = randInt(rng, 0, 2);
  const name = `${PEOPLE3[p]}さん`;
  const others = PEOPLE3.filter((_, i) => i !== p).map((x) => `${x}さん`);
  const kind = pick(rng, ['onlyWin', 'onlyLose', 'pairWin']);
  if (kind === 'pairWin') {
    const [x, y] = [0, 1, 2].filter((i) => i !== p);
    const pair = `${PEOPLE3[x]}さんと${PEOPLE3[y]}さん`;
    return jankenThreeQuestion({
      type, difficulty, rng, learningContent,
      cond: {
        text: `${pair}の2人だけが勝つ`,
        condition: all(result(x, 'equal', 'win'), result(y, 'equal', 'win'), winners('equal', 2)),
        hint1: `${pair}が同じ手を出し、${name}がその手に負ける場合だね。`,
        hint2: `${pair}の手がグー・チョキ・パーのどれかで、3通りに分けて考えよう。`,
      },
    });
  }
  if (kind === 'onlyLose') {
    return jankenThreeQuestion({
      type, difficulty, rng, learningContent,
      cond: {
        text: `${name}だけが負ける`,
        condition: all(result(p, 'equal', 'lose'), losers('equal', 1)),
        hint1: `${others.join('と')}が同じ手を出し、${name}がその手に負ける場合だね。`,
        hint2: '負ける人が1人だけになる結果のうち、負けた人がだれかを確かめよう。',
      },
    });
  }
  return jankenThreeQuestion({
    type, difficulty, rng, learningContent,
    cond: {
      text: `${name}だけが勝つ`,
      condition: all(result(p, 'equal', 'win'), winners('equal', 1)),
      hint1: `${name}だけが勝つためには、${others.join('と')}が同じ手を出す必要があるよ。`,
      hint2: `${others.join('と')}が出した手に勝つ手を、${name}が出す場合だね。`,
    },
    targetExplanation: `${name}だけが勝つためには、${others.join('と')}が同じ手を出し、${name}がその手に勝つ手を出す必要があります。${others.join('と')}の手がグー・チョキ・パーのそれぞれの場合に1通りずつあるので、3通りです。`,
  });
});

export const jankenThreeCompound = makeThree('janken-three-compound', 'janken-three-compound', [3], ({ type, difficulty, rng, learningContent }) => {
  const hand = pick(rng, ['rock', 'scissors', 'paper']);
  const h = HAND_WORDS[hand];
  const p = randInt(rng, 0, 2);
  const name = `${PEOPLE3[p]}さん`;
  const kind = pick(rng, ['onlyHandWin', 'handWin', 'handWinner', 'exactlyOne', 'atLeastOne']);
  const cond = {
    onlyHandWin: {
      text: `${name}だけが${h}を出して勝つ`,
      condition: all(handAt(p, hand), result(p, 'equal', 'win'), winners('equal', 1)),
      hint1: `${name}が${h}を出した結果だけを見よう。`, hint2: `ほかの2人が、${h}に負ける同じ手を出したときだけだね。`,
    },
    handWin: {
      text: `${name}が${h}を出して勝つ`,
      condition: all(handAt(p, hand), result(p, 'equal', 'win')),
      hint1: `${name}が${h}を出した結果だけを見よう。`, hint2: `${name}だけが勝つ場合と、ほかの1人といっしょに勝つ場合があるよ。`,
    },
    handWinner: {
      text: `${h}を出した人が勝つ`,
      condition: { operation: 'jankenWinningHand', comparison: 'equal', value: hand },
      hint1: `${h}が勝つのは、${h}と、${h}に負ける手の2種類だけが出たときだよ。`, hint2: '3人とも同じ手のときや、3種類の手が出たときはあいこだね。',
    },
    exactlyOne: {
      text: `${h}を出す人がちょうど1人になる`,
      condition: { operation: 'countItem', item: hand, comparison: 'equal', value: 1 },
      hint1: `3人のうち、${h}を出しているのが1人だけの結果を探そう。`, hint2: `${h}を出す人がだれかで、3つに分けて考えよう。`,
    },
    atLeastOne: {
      text: `少なくとも1人が${h}を出す`,
      condition: { operation: 'countItem', item: hand, comparison: 'greaterThanOrEqual', value: 1 },
      hint1: `${h}を出す人が1人・2人・3人の場合を合わせよう。`, hint2: `だれも${h}を出さない結果だけを除けばいいね。`,
    },
  }[kind];
  return jankenThreeQuestion({ type, difficulty, rng, learningContent, cond });
});

export const JANKEN_TEMPLATES = [
  jankenWinLose, jankenDraw, jankenCondition,
  jankenThreeDraw, jankenThreeWinLose, jankenThreeWinnerCount, jankenThreeSpecific, jankenThreeCompound,
];
