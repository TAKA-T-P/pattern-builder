/**
 * 入試チャレンジ：整数・数字カード（6問）。高校入試を想定したオリジナル問題（参考資料の問題文・図は転載していない）。
 * verify は、問題データの答え（手で求めた値）とは別に、標本空間を列挙して答えを求め直す（exam-question-validator.js・テストで照合）。
 */
import {
  DIE, combinations, count, dicePairs, permutations, probability,
} from '../math/sample-space.js';

const isSquare = (n) => Number.isInteger(Math.sqrt(n));

export default [
  {
    id: 'EX-IN-01',
    title: '2a＋b の値',
    category: 'exam-integer',
    difficulty: 1,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'integer-properties', 'algebra'],
    requiresCombinatorics: false,
    question: '大小2つのサイコロを同時に投げ、大きいサイコロの出た目を a、小さいサイコロの出た目を b とします。ただし、どの目が出ることも同様に確からしいものとします。',
    visual: { type: 'dice-pair', params: { rowLabel: '大 a', colLabel: '小 b' } },
    parts: [
      {
        id: '1',
        question: '2a＋b の値が 10 になる (a, b) の組を、表からすべて選びなさい。',
        answerType: 'select',
        answer: { ids: ['2-6', '3-4', '4-2'] },
        selectNoun: '組',
        hints: [
          '2a は偶数だね。2a＋b＝10 なら、b はどんな数になるかな？',
          'a を 1 から順に決めて、b＝10−2a が 1〜6 になるか調べよう。',
          'a＝1 なら b＝8、a＝2 なら b＝6 …。b が 1〜6 におさまるのは何通りかな？',
        ],
        explanation: {
          steps: [
            'b＝10−2a なので、a を決めると b が1つに決まる。',
            'a＝1 → b＝8（×）、a＝2 → b＝6、a＝3 → b＝4、a＝4 → b＝2、a＝5 → b＝0（×）、a＝6 → b＝−2（×）。',
            '(a, b)＝(2, 6)、(3, 4)、(4, 2) の3通り。',
          ],
          overlay: { cellText: (a, b) => String(2 * a + b), highlight: ['2-6', '3-4', '4-2'] },
        },
      },
      {
        id: '2',
        question: '2a＋b の値が 4 の倍数になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '1/4' },
        hints: [
          '2a を 4 で割った余りは、a が奇数か偶数かで決まるよ。',
          'a が偶数なら 2a は4の倍数。a が奇数なら 2a を4で割ると2余る。それぞれ b は何になればいいかな？',
          'a が奇数のとき b＝2 または 6、a が偶数のとき b＝4。表で数えてみよう。',
        ],
        explanation: {
          steps: [
            'すべての場合は 6×6＝36通り。',
            'a が奇数（1・3・5）のとき、2a を4で割った余りは2なので、b を4で割った余りが2：b＝2・6 → 3×2＝6通り。',
            'a が偶数（2・4・6）のとき、2a は4の倍数なので、b＝4 → 3×1＝3通り。',
            '合わせて 9通り。確率は 9/36＝1/4。',
          ],
        },
        alternatives: ['表の36マスに 2a＋b の値を書き、4・8・12・16 のマスを数えても 9通り。'],
      },
    ],
    explanationOverlay: { cellText: (a, b) => String(2 * a + b), highlight: ['1-2', '1-6', '3-2', '3-6', '5-2', '5-6', '2-4', '4-4', '6-4'] },
    relatedLessons: ['lesson-08'],
    verify: {
      1: () => dicePairs().filter(([a, b]) => 2 * a + b === 10).map(([a, b]) => `${a}-${b}`),
      2: () => probability(dicePairs(), ([a, b]) => (2 * a + b) % 4 === 0),
    },
  },
  {
    id: 'EX-IN-02',
    title: 'カードの積',
    category: 'exam-integer',
    difficulty: 1,
    minGrade: 'elementary6',
    learningContent: 'counting',
    requiredKnowledge: ['counting', 'integer-properties'],
    requiresCombinatorics: false,
    question: '1・2・3・4・5 の数字が1つずつ書かれた5枚のカードがあります。この中から2枚を同時に取り出し、2枚のカードに書かれた数の積を考えます。',
    visual: { type: 'number-cards', params: { cards: [1, 2, 3, 4, 5].map((n) => ({ id: String(n), label: String(n) })) } },
    explore: {
      title: '2枚を選んで積を調べよう',
      inputs: [
        { id: 'x', label: '1枚目', options: [1, 2, 3, 4, 5] },
        { id: 'y', label: '2枚目', options: [1, 2, 3, 4, 5] },
      ],
      run: ({ x, y }) => (x === y
        ? { message: '同じカードは2回取り出せないよ。別のカードを選ぼう。' }
        : { overlay: { highlight: [String(x), String(y)] }, message: `${x}×${y}＝${x * y}（${(x * y) % 2 === 0 ? '偶数' : '奇数'}）` }),
    },
    parts: [
      {
        id: '1',
        question: '2枚のカードの取り出し方は、全部で何通りありますか。',
        answerType: 'integer',
        answer: { value: '10' },
        unit: '通り',
        hints: [
          '同時に取り出すので、1と2 と 2と1 は同じ取り出し方だよ。',
          '「1と○」「2と○」… のように、小さい数のカードから順に書き出そう。',
          '1と2・3・4・5（4通り）、2と3・4・5（3通り）… と続けよう。',
        ],
        explanation: {
          steps: [
            '小さいほうのカードで分けて数える。',
            '1と(2,3,4,5)：4通り、2と(3,4,5)：3通り、3と(4,5)：2通り、4と5：1通り。',
            '4＋3＋2＋1＝10通り。',
          ],
        },
      },
      {
        id: '2',
        question: '2枚のカードの数の積が偶数になる取り出し方は何通りありますか。',
        answerType: 'integer',
        answer: { value: '7' },
        unit: '通り',
        hints: [
          '積が奇数になるのは、どんなときかな？',
          '積が奇数になるのは、2枚とも奇数のときだけ。反対の場合を考えると早いよ。',
          '奇数のカードは 1・3・5 の3枚。この中から2枚を選ぶ取り出し方を、全体から引こう。',
        ],
        explanation: {
          steps: [
            '積が奇数になるのは、2枚とも奇数（1・3・5）のとき：1と3、1と5、3と5 の3通り。',
            '積が偶数になるのは、その反対の場合なので 10−3＝7通り。',
          ],
        },
        alternatives: ['偶数のカード（2・4）を少なくとも1枚含む取り出し方を直接数えても、2を含む4通り＋4を含み2を含まない3通り＝7通り。'],
      },
    ],
    relatedLessons: ['lesson-05', 'lesson-12'],
    verify: {
      1: () => String(combinations([1, 2, 3, 4, 5], 2).length),
      2: () => String(count(combinations([1, 2, 3, 4, 5], 2), ([x, y]) => (x * y) % 2 === 0)),
    },
  },
  {
    id: 'EX-IN-03',
    title: '0をふくむ3けたの整数',
    category: 'exam-integer',
    difficulty: 2,
    minGrade: 'elementary6',
    learningContent: 'counting',
    requiredKnowledge: ['counting', 'integer-properties'],
    requiresCombinatorics: false,
    question: '0・1・2・3・4 の数字が1つずつ書かれた5枚のカードがあります。この中から3枚を選んで並べ、3けたの整数をつくります。ただし、百の位に0のカードを置くことはできません。',
    visual: { type: 'arrangement-slots', params: { cards: ['0', '1', '2', '3', '4'], slots: ['百の位', '十の位', '一の位'] } },
    parts: [
      {
        id: '1',
        question: '3けたの整数は全部で何個つくれますか。',
        answerType: 'integer',
        answer: { value: '48' },
        unit: '個',
        hints: [
          '百の位に置けるカードは何枚あるかな？（0は置けない）',
          '百の位 → 十の位 → 一の位の順に、置けるカードの枚数を考えよう。',
          '百の位は4通り。十の位は残りの4枚から、一の位は残りの3枚から選ぶよ。',
        ],
        explanation: {
          steps: [
            '百の位：0以外の4通り。',
            '十の位：百の位で使った1枚を除いた4枚（0も使える）から4通り。',
            '一の位：残り3枚から3通り。',
            '4×4×3＝48個。',
          ],
        },
      },
      {
        id: '2',
        question: 'そのうち、偶数は何個ありますか。',
        answerType: 'integer',
        answer: { value: '30' },
        unit: '個',
        hints: [
          '偶数は一の位が 0・2・4 のどれかになる数だよ。',
          '一の位が 0 のときと、2 または 4 のときで、百の位の選び方が変わるよ。場合分けしよう。',
          '一の位が0なら百の位は4通り。一の位が2なら、百の位は 1・3・4 の3通り。',
        ],
        explanation: {
          steps: [
            '一の位が0のとき：百の位は4通り、十の位は残り3通り → 4×3＝12個。',
            '一の位が2のとき：百の位は0と2以外の3通り、十の位は残り3通り → 3×3＝9個。',
            '一の位が4のときも同じく 9個。',
            '12＋9＋9＝30個。',
          ],
        },
      },
    ],
    relatedLessons: ['lesson-06', 'PC-07'],
    verify: {
      1: () => String(count(permutations([0, 1, 2, 3, 4], 3), ([a]) => a !== 0)),
      2: () => String(count(permutations([0, 1, 2, 3, 4], 3), ([a, , c]) => a !== 0 && c % 2 === 0)),
    },
  },
  {
    id: 'EX-IN-04',
    title: '2人のカードの比べっこ',
    category: 'exam-integer',
    difficulty: 2,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'integer-properties'],
    requiresCombinatorics: false,
    question: '箱Aには 1・2・3・4、箱Bには 3・4・5・6 の数字が書かれたカードが1枚ずつ入っています。Aさんは箱Aから2枚を同時に取り出して、その2枚の数の和を自分の数とします。Bさんは箱Bから1枚を取り出して、その数を自分の数とします。どのカードを取り出すことも同様に確からしいものとします。',
    visual: {
      type: 'number-cards',
      params: {
        groups: [
          { label: '箱A（Aさんが2枚）', cards: [1, 2, 3, 4].map((n) => ({ id: `A${n}`, label: String(n), color: 'blue' })) },
          { label: '箱B（Bさんが1枚）', cards: [3, 4, 5, 6].map((n) => ({ id: `B${n}`, label: String(n), color: 'red' })) },
        ],
      },
    },
    parts: [
      {
        id: '1',
        question: 'Aさん・Bさんのカードの取り出し方は、全部で何通りありますか。',
        answerType: 'integer',
        answer: { value: '24' },
        unit: '通り',
        hints: [
          'Aさんの取り出し方と、Bさんの取り出し方をそれぞれ数えよう。',
          'Aさんは4枚から2枚を同時に取り出す。Bさんは4枚から1枚。',
          'Aさんは6通り、Bさんは4通り。組み合わせると？',
        ],
        explanation: {
          steps: [
            'Aさん：1と2、1と3、1と4、2と3、2と4、3と4 の6通り。',
            'Bさん：4通り。',
            '6×4＝24通り。',
          ],
        },
      },
      {
        id: '2',
        question: 'Aさんの数がBさんの数より大きくなる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '1/2' },
        hints: [
          'Aさんの和は、取り出し方ごとにいくつになるかな？',
          'Aさんの和：3・4・5・5・6・7。和ごとに、Bさんの数（3〜6）がそれより小さい場合を数えよう。',
          '和が7なら Bさんが 3・4・5・6 の4通りで勝つ。和が5のときは2つの取り出し方があることに注意しよう。',
        ],
        explanation: {
          steps: [
            'Aさんの和：1+2＝3、1+3＝4、1+4＝5、2+3＝5、2+4＝6、3+4＝7。',
            'Bさんの数がそれより小さい場合：和3 → 0通り、和4 → 3 の1通り、和5 → 3・4 の2通り（取り出し方が2つあるので 2×2＝4通り）、和6 → 3通り、和7 → 4通り。',
            '0＋1＋4＋3＋4＝12通り。確率は 12/24＝1/2。',
          ],
        },
        alternatives: ['Aさんの取り出し方（6通り）を行、Bさんの数（4通り）を列にした表をかき、Aさんの数が大きいマスに○を付けても 12個。'],
      },
    ],
    relatedLessons: ['lesson-08'],
    verify: {
      1: () => String(combinations([1, 2, 3, 4], 2).length * 4),
      2: () => {
        const outcomes = combinations([1, 2, 3, 4], 2).flatMap((p) => [3, 4, 5, 6].map((b) => [p[0] + p[1], b]));
        return probability(outcomes, ([s, b]) => s > b);
      },
    },
  },
  {
    id: 'EX-IN-05',
    title: '平方根が整数になる',
    category: 'exam-integer',
    difficulty: 3,
    minGrade: 'junior3',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'square-root', 'integer-properties'],
    requiresCombinatorics: false,
    question: '大小2つのサイコロを同時に投げ、大きいサイコロの出た目を a、小さいサイコロの出た目を b とします。どの目が出ることも同様に確からしいものとします。',
    visual: { type: 'dice-pair', params: { rowLabel: '大 a', colLabel: '小 b' } },
    parts: [
      {
        id: '1',
        question: '√(ab) の値が整数になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '2/9' },
        hints: [
          '√(ab) が整数になるのは、ab がどんな数のときかな？',
          'ab が 1・4・9・16・25・36（平方数）になる組を探そう。',
          'a＝b の6通りのほかに、ab＝4 になる (1, 4)・(4, 1) もあるよ。',
        ],
        explanation: {
          steps: [
            '√(ab) が整数 ⇔ ab が平方数（1・4・9・16・25・36）。',
            'ab＝1：(1,1)、ab＝4：(1,4)(2,2)(4,1)、ab＝9：(3,3)、ab＝16：(4,4)、ab＝25：(5,5)、ab＝36：(6,6)。',
            '8通り。確率は 8/36＝2/9。',
          ],
        },
      },
      {
        id: '2',
        question: '√(2(a＋b)) の値が整数になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '1/6' },
        hints: [
          'a＋b は 2〜12。2(a＋b) は 4〜24 の偶数だね。',
          '4〜24 の偶数のうち、平方数はどれかな？',
          '2(a＋b)＝4 または 16、つまり a＋b＝2 または 8。',
        ],
        explanation: {
          steps: [
            '2(a＋b) は 4 から 24 までの偶数。そのうち平方数は 4 と 16。',
            'a＋b＝2：(1,1) の1通り。a＋b＝8：(2,6)(3,5)(4,4)(5,3)(6,2) の5通り。',
            '6通り。確率は 6/36＝1/6。',
          ],
          overlay: { cellText: (a, b) => String(2 * (a + b)), highlight: ['1-1', '2-6', '3-5', '4-4', '5-3', '6-2'] },
        },
      },
    ],
    explanationOverlay: { cellText: (a, b) => String(a * b), highlight: ['1-1', '1-4', '2-2', '4-1', '3-3', '4-4', '5-5', '6-6'] },
    relatedLessons: ['lesson-08'],
    verify: {
      1: () => probability(dicePairs(), ([a, b]) => isSquare(a * b)),
      2: () => probability(dicePairs(), ([a, b]) => isSquare(2 * (a + b))),
    },
  },
  {
    id: 'EX-IN-06',
    title: '3の倍数で奇数',
    category: 'exam-integer',
    difficulty: 3,
    minGrade: 'elementary6',
    learningContent: 'counting',
    requiredKnowledge: ['counting', 'integer-properties'],
    requiresCombinatorics: false,
    question: '1・2・3・4・5・6 の数字が1つずつ書かれた6枚のカードがあります。この中から3枚を選んで並べ、3けたの整数をつくります。',
    visual: { type: 'arrangement-slots', params: { cards: ['1', '2', '3', '4', '5', '6'], slots: ['百の位', '十の位', '一の位'] } },
    parts: [
      {
        id: '1',
        question: '3けたの整数は全部で何個つくれますか。',
        answerType: 'integer',
        answer: { value: '120' },
        unit: '個',
        hints: ['百の位 → 十の位 → 一の位の順に、置けるカードの枚数を考えよう。', '同じカードは2回使えないよ。', '6×5×4 で求められるね。'],
        explanation: { steps: ['百の位 6通り、十の位 5通り、一の位 4通り。', '6×5×4＝120個。'] },
      },
      {
        id: '2',
        question: 'そのうち、3の倍数であり、しかも奇数であるものは何個ありますか。',
        answerType: 'integer',
        answer: { value: '24' },
        unit: '個',
        hints: [
          '3の倍数かどうかは、各位の数の和が3の倍数かどうかで決まるよ。',
          '1〜6 を3で割った余りで分けると、余り0：3・6、余り1：1・4、余り2：2・5。和が3の倍数になる3枚の選び方は？',
          '3つのグループから1枚ずつ選ぶと和が3の倍数になる（2×2×2＝8組）。それぞれの組で、一の位を奇数にする並べ方を数えよう。',
        ],
        explanation: {
          steps: [
            '3の倍数 ⇔ 3つの数の和が3の倍数。同じグループの数は2枚しかないので、余り0・1・2 のグループから1枚ずつ選ぶしかない：2×2×2＝8組。',
            '奇数にするには、一の位に奇数のカードを置き、残り2枚を百の位・十の位に並べる（2通り）。',
            '奇数のカード 1・3・5 は、それぞれ 8組のうち4組に入っている（ほかの2つのグループの選び方が 2×2＝4）。',
            '一の位の決め方は 3×4＝12通り、そのそれぞれで並べ方が2通りなので 12×2＝24個。',
          ],
        },
        alternatives: ['8組を書き出し（例：3・1・2、3・1・5、…）、組ごとに奇数の枚数×2 を足しても 24個。'],
      },
    ],
    relatedLessons: ['lesson-06', 'PC-07'],
    verify: {
      1: () => String(permutations(DIE, 3).length),
      2: () => String(count(permutations(DIE, 3), ([a, b, c]) => (a + b + c) % 3 === 0 && c % 2 === 1)),
    },
  },
];
