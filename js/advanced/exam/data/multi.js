/**
 * 入試チャレンジ：複数条件の確率（6問）。高校入試を想定したオリジナル問題。
 * 同じ色の玉も1つずつ区別して数える（同様に確からしい場合）。条件付き確率は扱わない。
 */
import {
  DIE, combinations, dicePairs, probability, product, range,
} from '../math/sample-space.js';

const BALLS = [
  { id: 'R1', label: '1', color: 'red', n: 1 }, { id: 'R2', label: '2', color: 'red', n: 2 }, { id: 'R3', label: '3', color: 'red', n: 3 },
  { id: 'W1', label: '1', color: 'white', n: 1 }, { id: 'W2', label: '2', color: 'white', n: 2 },
];
const CARDS8 = range(1, 8).map((n) => ({ id: String(n), label: String(n), color: n <= 3 ? 'red' : 'blue', n }));

export default [
  {
    id: 'EX-MC-01',
    title: '色と番号の玉',
    category: 'exam-multi-condition',
    difficulty: 1,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability'],
    requiresCombinatorics: false,
    question: '袋の中に、1・2・3 の番号が書かれた赤玉3個と、1・2 の番号が書かれた白玉2個が入っています。この袋から玉を2個同時に取り出します。どの玉を取り出すことも同様に確からしいものとします。',
    visual: { type: 'numbered-balls', params: { balls: BALLS.map(({ id, label, color }) => ({ id, label, color })) } },
    parts: [
      {
        id: '1',
        question: '2個の玉の取り出し方は、全部で何通りありますか。',
        answerType: 'integer',
        answer: { value: '10' },
        unit: '通り',
        hints: ['同じ番号の玉も、赤と白で別の玉だよ。5個の玉を区別しよう。', '同時に取り出すので、順番は区別しない。', '赤1をふくむもの4通り、赤1をふくまず赤2をふくむもの3通り…。'],
        explanation: { steps: ['5個の玉を 赤1・赤2・赤3・白1・白2 と区別する。', '2個の組は 4＋3＋2＋1＝10通り。'] },
      },
      {
        id: '2',
        question: '2個の玉が同じ色で、しかも番号の和が奇数になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '3/10' },
        hints: ['まず「同じ色」の組を書き出そう。', '赤どうしの組は3通り、白どうしの組は1通り。', 'その中で、番号の和が奇数になるものを選ぼう。'],
        explanation: {
          steps: ['赤どうし：赤1と赤2（和3）、赤1と赤3（和4）、赤2と赤3（和5）。白どうし：白1と白2（和3）。', '和が奇数は 赤1と赤2・赤2と赤3・白1と白2 の3通り。', '確率は 3/10。'],
          overlay: { groups: [['R1', 'R2'], ['R2', 'R3'], ['W1', 'W2']] },
        },
      },
    ],
    relatedLessons: ['lesson-09'],
    verify: {
      1: () => String(combinations(BALLS, 2).length),
      2: () => probability(combinations(BALLS, 2), ([x, y]) => x.color === y.color && (x.n + y.n) % 2 === 1),
    },
  },
  {
    id: 'EX-MC-02',
    title: '和が偶数で積が3の倍数',
    category: 'exam-multi-condition',
    difficulty: 1,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'integer-properties'],
    requiresCombinatorics: false,
    question: '大小2つのサイコロを同時に投げ、大きいサイコロの出た目を a、小さいサイコロの出た目を b とします。どの目が出ることも同様に確からしいものとします。',
    visual: { type: 'dice-pair', params: { rowLabel: '大 a', colLabel: '小 b' } },
    parts: [
      {
        id: '1',
        question: 'a＋b が偶数になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '1/2' },
        hints: ['和が偶数になるのは、2つの数がどんなときかな？', '偶数＋偶数、奇数＋奇数 のとき偶数になる。', '2つとも偶数：3×3、2つとも奇数：3×3。'],
        explanation: { steps: ['a＋b が偶数 ⇔ a と b がどちらも偶数、またはどちらも奇数。', '3×3＋3×3＝18通り。確率は 18/36＝1/2。'] },
      },
      {
        id: '2',
        question: 'a＋b が偶数で、しかも ab が3の倍数になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '5/18' },
        hints: ['ab が3の倍数 ⇔ a か b の少なくとも一方が 3 か 6。', '「2つとも奇数」と「2つとも偶数」に分けて考えよう。', '2つとも奇数で 3 をふくむ組は、9通りから「1と5だけでできた組」を引けばいいね。'],
        explanation: {
          steps: [
            '2つとも奇数（9通り）のうち、3 をふくむもの：1・5 だけでできた 2×2＝4通りを除いて 5通り。',
            '2つとも偶数（9通り）のうち、6 をふくむもの：2・4 だけでできた4通りを除いて 5通り。',
            '合わせて 10通り。確率は 10/36＝5/18。',
          ],
          overlay: { highlight: dicePairs().filter(([a, b]) => (a + b) % 2 === 0 && (a * b) % 3 === 0).map(([a, b]) => `${a}-${b}`) },
        },
      },
    ],
    relatedLessons: ['lesson-08', 'lesson-12'],
    verify: {
      1: () => probability(dicePairs(), ([a, b]) => (a + b) % 2 === 0),
      2: () => probability(dicePairs(), ([a, b]) => (a + b) % 2 === 0 && (a * b) % 3 === 0),
    },
  },
  {
    id: 'EX-MC-03',
    title: '少なくとも一方が3の倍数',
    category: 'exam-multi-condition',
    difficulty: 2,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'integer-properties'],
    requiresCombinatorics: false,
    question: '1・2・3・4・5・6 の数字が書かれた6枚のカードがあります。この中から2枚を同時に取り出します。どのカードを取り出すことも同様に確からしいものとします。',
    visual: { type: 'number-cards', params: { cards: DIE.map((n) => ({ id: String(n), label: String(n) })) } },
    parts: [
      {
        id: '1',
        question: '取り出した2枚のうち、少なくとも一方が3の倍数である確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '3/5' },
        hints: ['「少なくとも一方」は、反対の場合を考えると早いよ。', '反対の場合は「2枚とも3の倍数でない」。', '3の倍数でないカードは 1・2・4・5 の4枚。'],
        explanation: {
          steps: ['2枚の取り出し方は 15通り。', '反対の場合（2枚とも 1・2・4・5 から）は 3＋2＋1＝6通り。', '求める確率は 1−6/15＝9/15＝3/5。'],
        },
        alternatives: ['3 をふくむ組（5通り）と、3 をふくまず 6 をふくむ組（4通り）で 9通り。9/15＝3/5。'],
      },
      {
        id: '2',
        question: '取り出した2枚の数の積が6の倍数になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '7/15' },
        hints: ['積が6の倍数 ⇔ 積が2の倍数でもあり、3の倍数でもある。', '6 をふくむ組はすべて当てはまる。6 をふくまないときは？', '6 をふくまないなら、3 と偶数（2 または 4）の組が必要。'],
        explanation: {
          steps: ['6 をふくむ組：5通り（すべて積が6の倍数）。', '6 をふくまない組：3 と 2、3 と 4 の2通り。', '7通り。確率は 7/15。'],
        },
      },
    ],
    relatedLessons: ['lesson-12'],
    verify: {
      1: () => probability(combinations(DIE, 2), ([x, y]) => x % 3 === 0 || y % 3 === 0),
      2: () => probability(combinations(DIE, 2), ([x, y]) => (x * y) % 6 === 0),
    },
  },
  {
    id: 'EX-MC-04',
    title: '2つの条件の重なり',
    category: 'exam-multi-condition',
    difficulty: 2,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'integer-properties'],
    requiresCombinatorics: false,
    question: '大小2つのサイコロを同時に投げ、大きいサイコロの出た目を a、小さいサイコロの出た目を b とします。どの目が出ることも同様に確からしいものとします。',
    visual: { type: 'dice-pair', params: { rowLabel: '大 a', colLabel: '小 b' } },
    parts: [
      {
        id: '1',
        question: 'a＋b が3の倍数になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '1/3' },
        hints: ['a＋b は 2〜12。3の倍数は 3・6・9・12。', 'それぞれの和になる組の数を数えよう。', '和3：2通り、和6：5通り、和9：4通り、和12：1通り。'],
        explanation: { steps: ['和3：2通り、和6：5通り、和9：4通り、和12：1通り。', '12通り。確率は 12/36＝1/3。'] },
      },
      {
        id: '2',
        question: 'a＋b が3の倍数になるか、または ab が4の倍数になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '11/18' },
        hints: ['「または」は、両方を満たす場合を2回数えないように注意。', 'ab が4の倍数になる組：4 をふくむ組と、2・6 だけでできた組。', '(和が3の倍数)＋(積が4の倍数)−(両方)。'],
        explanation: {
          steps: [
            'a＋b が3の倍数：12通り（(1)）。',
            'ab が4の倍数：4 をふくむ組 11通り、4 をふくまず 2・6 だけの組 4通りで 15通り。',
            '両方を満たす：(2,4)(4,2)(4,5)(5,4)(6,6) の5通り。',
            '12＋15−5＝22通り。確率は 22/36＝11/18。',
          ],
          overlay: { highlight: dicePairs().filter(([a, b]) => (a + b) % 3 === 0 || (a * b) % 4 === 0).map(([a, b]) => `${a}-${b}`) },
        },
        alternatives: ['表の36マスに印を付けて、どちらかに当てはまるマスを直接数えても 22通り。'],
      },
    ],
    relatedLessons: ['lesson-08'],
    verify: {
      1: () => probability(dicePairs(), ([a, b]) => (a + b) % 3 === 0),
      2: () => probability(dicePairs(), ([a, b]) => (a + b) % 3 === 0 || (a * b) % 4 === 0),
    },
  },
  {
    id: 'EX-MC-05',
    title: '赤と青のカード',
    category: 'exam-multi-condition',
    difficulty: 3,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'integer-properties'],
    requiresCombinatorics: false,
    question: '袋の中に、1〜8 の数字が1つずつ書かれた8枚のカードが入っています。1〜3 のカードは赤色、4〜8 のカードは青色です。この袋から無作為に2枚を同時に取り出します。',
    visual: { type: 'number-cards', params: { cards: CARDS8.map(({ id, label, color }) => ({ id, label, color })) } },
    parts: [
      {
        id: '1',
        question: '2枚のカードの色が異なる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '15/28' },
        hints: ['2枚の取り出し方は全部で何通りかな？（7＋6＋5＋…）', '色が異なる ⇔ 赤1枚と青1枚。', '赤の選び方3通り、青の選び方5通り。'],
        explanation: { steps: ['2枚の取り出し方は 7＋6＋5＋4＋3＋2＋1＝28通り。', '色が異なる：赤3枚から1枚、青5枚から1枚で 3×5＝15通り。', '確率は 15/28。'] },
      },
      {
        id: '2',
        question: '2枚のカードの色が異なり、かつ書かれた数の和が奇数になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '2/7' },
        hints: ['和が奇数 ⇔ 奇数と偶数が1枚ずつ。', '「赤の奇数と青の偶数」と「赤の偶数と青の奇数」に分けよう。', '赤の奇数は 1・3、青の偶数は 4・6・8。赤の偶数は 2、青の奇数は 5・7。'],
        explanation: {
          steps: [
            '色が異なり和が奇数 ⇔ (赤の奇数, 青の偶数) または (赤の偶数, 青の奇数)。',
            '① 赤の奇数（1・3）と青の偶数（4・6・8）：2×3＝6通り。',
            '② 赤の偶数（2）と青の奇数（5・7）：1×2＝2通り。',
            '合わせて 8通り。確率は 8/28＝2/7。',
          ],
        },
        alternatives: ['組合せの記号を使うと、すべての場合は 8C2＝28通り。'],
      },
    ],
    relatedLessons: ['lesson-09', 'PC-08'],
    verify: {
      1: () => probability(combinations(CARDS8, 2), ([x, y]) => x.color !== y.color),
      2: () => probability(combinations(CARDS8, 2), ([x, y]) => x.color !== y.color && (x.n + y.n) % 2 === 1),
    },
  },
  {
    id: 'EX-MC-06',
    title: '3回の積',
    category: 'exam-multi-condition',
    difficulty: 3,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'integer-properties'],
    requiresCombinatorics: false,
    question: '1つのサイコロを3回続けて投げ、出た目を順に a、b、c とします。どの目が出ることも同様に確からしいものとします。',
    visual: { type: 'number-cards', params: { groups: ['1回目 a', '2回目 b', '3回目 c'].map((label, i) => ({ label, cards: DIE.map((n) => ({ id: `${i}-${n}`, label: String(n) })) })) } },
    parts: [
      {
        id: '1',
        question: '積 abc が偶数になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '7/8' },
        hints: ['すべての場合は 6×6×6 通り。', '積が奇数になるのは、3回とも奇数のときだけ。', '反対の場合を使おう。'],
        explanation: { steps: ['すべての場合は 216通り。', '積が奇数 ⇔ 3回とも奇数：3×3×3＝27通り。', '求める確率は 1−27/216＝1−1/8＝7/8。'] },
      },
      {
        id: '2',
        question: '積 abc が4の倍数になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '5/8' },
        hints: [
          '反対の場合「4の倍数でない」を考えよう。',
          '4の倍数でないのは、「3回とも奇数」か「2を1つだけふくむ」とき。',
          '2を1つだけふくむ：1回だけ 2 か 6 が出て、残り2回は奇数。',
        ],
        explanation: {
          steps: [
            '目を「4（2を2つふくむ）」「2・6（2を1つふくむ）」「1・3・5（奇数）」に分ける。',
            '4の倍数でない ⇔ 積にふくまれる2が1つ以下。',
            '3回とも奇数：27通り。1回だけ 2・6、残り2回は奇数：3（何回目か）×2×3×3＝54通り。',
            '4の倍数でないのは 81通りなので、求める確率は 1−81/216＝1−3/8＝5/8。',
          ],
        },
      },
    ],
    relatedLessons: ['lesson-12'],
    verify: {
      1: () => probability(product(DIE, DIE, DIE), ([a, b, c]) => (a * b * c) % 2 === 0),
      2: () => probability(product(DIE, DIE, DIE), ([a, b, c]) => (a * b * c) % 4 === 0),
    },
  },
];
