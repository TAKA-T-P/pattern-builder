/**
 * カテゴリ⑪ じゃんけん（2人）
 * - janken-win-lose  : Aさん（Bさん）が勝つ・負ける
 * - janken-draw      : あいこになる・勝負がつく
 * - janken-condition : Aさんが負けない・指定した手で勝つ など
 * 各人がグー・チョキ・パーを同じ確からしさで、互いに関係なく出すものとする（問題文に明記する）。
 * 2人のじゃんけんは 3×3＝9通り。3人（27通り）は樹形図の上限を超えるため今回は扱わない
 * （勝敗判定の jankenResult は3人以上にも対応している）。
 */
import { buildExperimentQuestion } from '../probability-generator.js';
import { pick } from '../../utils/random.js';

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

export const JANKEN_TEMPLATES = [jankenWinLose, jankenDraw, jankenCondition];
