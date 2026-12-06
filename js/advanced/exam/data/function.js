/**
 * 入試チャレンジ：関数・座標（6問）。高校入試を想定したオリジナル問題。
 * 直線・放物線との位置関係は、小数ではなく整数のかけ算で判定する（coordinates.js）。
 */
import { count, dicePairs, probability, product, range } from '../math/sample-space.js';
import { compareWithLine, compareWithParabola, doubleArea } from '../math/coordinates.js';

const gridPoints = (xs, ys) => product(xs, ys).map(([x, y]) => ({ id: `${x}-${y}`, x, y }));

export default [
  {
    id: 'EX-FN-01',
    title: 'カードで決まる点',
    category: 'exam-function',
    difficulty: 1,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'coordinates'],
    requiresCombinatorics: false,
    question: '袋Aには 1・2・3、袋Bには 1・2・3・4 の数字が書かれたカードが1枚ずつ入っています。それぞれの袋から1枚ずつカードを取り出し、袋Aのカードの数を a、袋Bのカードの数を b として、座標平面上に点 P(a, b) をとります。どのカードを取り出すことも同様に確からしいものとします。',
    visual: { type: 'coordinate-plane', params: { xMax: 5, yMax: 5, points: gridPoints(range(1, 3), range(1, 4)) } },
    explore: {
      title: 'カードを選んで点Pを置いてみよう',
      inputs: [{ id: 'a', label: 'a（袋A）', options: [1, 2, 3] }, { id: 'b', label: 'b（袋B）', options: [1, 2, 3, 4] }],
      run: ({ a, b }) => ({ overlay: { marks: [{ x: a, y: b, label: 'P' }] }, message: `点P(${a}, ${b})` }),
    },
    parts: [
      {
        id: '1',
        question: '点Pの位置として考えられるものは全部で何通りありますか。',
        answerType: 'integer',
        answer: { value: '12' },
        unit: '通り',
        hints: ['a の決め方と b の決め方は別々だね。', 'a は3通り、b は4通り。', '3×4 で求められるよ。'],
        explanation: { steps: ['a は 1・2・3 の3通り、b は 1・2・3・4 の4通り。', '点Pは 3×4＝12通り。'] },
      },
      {
        id: '2',
        question: '点Pの y 座標が x 座標より大きくなる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '1/2' },
        hints: ['b＞a となる組を探そう。', 'a を決めて、b＞a となる b の数を数えよう。', 'a＝1 なら b＝2・3・4 の3通り。a＝2・3 のときは？'],
        explanation: {
          steps: [
            'b＞a となるのは、直線 y＝x より上にある点。',
            'a＝1 → b＝2・3・4（3通り）、a＝2 → b＝3・4（2通り）、a＝3 → b＝4（1通り）。',
            '6通り。確率は 6/12＝1/2。',
          ],
          overlay: { lines: [{ m: 1, c: 0, label: 'y＝x' }], highlight: ['1-2', '1-3', '1-4', '2-3', '2-4', '3-4'] },
        },
      },
    ],
    relatedLessons: ['lesson-08'],
    verify: {
      1: () => String(product(range(1, 3), range(1, 4)).length),
      2: () => probability(product(range(1, 3), range(1, 4)), ([a, b]) => b > a),
    },
  },
  {
    id: 'EX-FN-02',
    title: '三角形の内部の点',
    category: 'exam-function',
    difficulty: 1,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'coordinates', 'linear-function'],
    requiresCombinatorics: false,
    question: '大小2つのサイコロを同時に投げ、大きいサイコロの出た目を a、小さいサイコロの出た目を b として、座標平面上に点 P(a, b) をとります。図の直線は y＝−x＋6 です。どの目が出ることも同様に確からしいものとします。',
    visual: { type: 'coordinate-plane', params: { xMax: 7, yMax: 7, points: gridPoints(range(1, 6), range(1, 6)), lines: [{ m: -1, c: 6, label: 'y＝−x＋6' }] } },
    parts: [
      {
        id: '1',
        question: '点Pが、x軸・y軸・直線 y＝−x＋6 で囲まれた三角形の内部（周上はふくまない）にあるような点を、図からすべて選びなさい。',
        answerType: 'select',
        answer: { ids: ['1-1', '1-2', '1-3', '1-4', '2-1', '2-2', '2-3', '3-1', '3-2', '4-1'] },
        selectNoun: '点',
        hints: [
          '三角形の内部にある点は、直線 y＝−x＋6 より下にあるね。',
          '直線より下 ⇔ b＜−a＋6 ⇔ a＋b＜6。周上（a＋b＝6）はふくまないよ。',
          'a＋b が 5 以下になる点を選ぼう。a＝1 なら b＝1〜4。',
        ],
        explanation: {
          steps: [
            '内部にある ⇔ b＜−a＋6 ⇔ a＋b＜6（a・b は1以上なので x軸・y軸の上にはない）。',
            'a＝1 → b＝1〜4（4個）、a＝2 → b＝1〜3（3個）、a＝3 → 2個、a＝4 → 1個。',
            '合わせて 10個。',
          ],
          overlay: { highlight: ['1-1', '1-2', '1-3', '1-4', '2-1', '2-2', '2-3', '3-1', '3-2', '4-1'], polygons: [[[0, 0], [6, 0], [0, 6]]] },
        },
      },
      {
        id: '2',
        question: '点Pが、その三角形の内部にある確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '5/18' },
        hints: ['(1) で選んだ点の数を使おう。', 'すべての場合は 6×6 通り。', '10/36 を約分しよう。'],
        explanation: { steps: ['すべての場合は 36通り、内部にある場合は 10通り。', '確率は 10/36＝5/18。'] },
      },
    ],
    relatedLessons: ['lesson-08'],
    verify: {
      1: () => dicePairs().filter(([a, b]) => compareWithLine(a, b, -1, 6) < 0).map(([a, b]) => `${a}-${b}`),
      2: () => probability(dicePairs(), ([a, b]) => compareWithLine(a, b, -1, 6) < 0),
    },
  },
  {
    id: 'EX-FN-03',
    title: '直線の上の点',
    category: 'exam-function',
    difficulty: 2,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'linear-function'],
    requiresCombinatorics: false,
    question: '袋Aには 1・2・3・4、袋Bには 1・2・3・4・5・6 の数字が書かれたカードが1枚ずつ入っています。それぞれの袋から無作為に1枚ずつカードを取り出し、袋Aのカードの数を a、袋Bのカードの数を b として、座標平面上に点 P(a, b) をとります。',
    visual: { type: 'coordinate-plane', params: { xMax: 5, yMax: 7, points: gridPoints(range(1, 4), range(1, 6)), lines: [{ m: 2, c: -1, label: 'y＝2x−1' }] } },
    explore: {
      title: 'カードを選んで点Pを置いてみよう',
      inputs: [{ id: 'a', label: 'a（袋A）', options: [1, 2, 3, 4] }, { id: 'b', label: 'b（袋B）', options: [1, 2, 3, 4, 5, 6] }],
      run: ({ a, b }) => ({ overlay: { marks: [{ x: a, y: b, label: 'P' }] }, message: `点P(${a}, ${b})。x＝${a} のとき、直線の y は 2×${a}−1＝${2 * a - 1}。` }),
    },
    parts: [
      {
        id: '1',
        question: '点Pの位置として考えられるものは全部で何通りありますか。',
        answerType: 'integer',
        answer: { value: '24' },
        unit: '通り',
        hints: ['a と b はそれぞれ別の袋から取り出すよ。', 'a は4通り、b は6通り。', '4×6 で求められるね。'],
        explanation: { steps: ['a は4通り、b は6通り。', '4×6＝24通り。'] },
      },
      {
        id: '2',
        question: '点Pが直線 y＝2x−1 上にある確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '1/8' },
        hints: [
          '点Pが直線上にある ⇔ b＝2a−1。',
          'a＝1・2・3・4 のそれぞれで、b＝2a−1 を計算しよう。',
          'b は 1〜6 の範囲。a＝4 のときの b＝7 は取り出せないよ。',
        ],
        explanation: {
          steps: [
            '直線上にある ⇔ b＝2a−1。',
            'a＝1 → b＝1、a＝2 → b＝3、a＝3 → b＝5、a＝4 → b＝7（袋Bにないので×）。',
            '(1,1)・(2,3)・(3,5) の3通り。確率は 3/24＝1/8。',
          ],
          overlay: { highlight: ['1-1', '2-3', '3-5'] },
        },
      },
    ],
    relatedLessons: ['lesson-08'],
    verify: {
      1: () => String(product(range(1, 4), range(1, 6)).length),
      2: () => probability(product(range(1, 4), range(1, 6)), ([a, b]) => compareWithLine(a, b, 2, -1) === 0),
    },
  },
  {
    id: 'EX-FN-04',
    title: '2つの直線の上下',
    category: 'exam-function',
    difficulty: 2,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'linear-function', 'linear-equation'],
    requiresCombinatorics: false,
    question: '大小2つのサイコロを同時に投げ、大きいサイコロの出た目を a、小さいサイコロの出た目を b とします。2つの直線 ℓ：y＝ax と m：y＝x＋b を考えます。どの目が出ることも同様に確からしいものとします。',
    visual: { type: 'coordinate-plane', params: { xMax: 4, yMax: 14, yStep: 2, vlines: [{ x: 2, label: 'x＝2' }] } },
    explore: {
      title: 'サイコロの目を決めて、2つの直線をかいてみよう',
      inputs: [{ id: 'a', label: 'a（大）', options: [1, 2, 3, 4, 5, 6] }, { id: 'b', label: 'b（小）', options: [1, 2, 3, 4, 5, 6] }],
      run: ({ a, b }) => ({ overlay: { lines: [{ m: a, c: 0, label: `ℓ：y＝${a === 1 ? '' : a}x` }, { m: 1, c: b, label: `m：y＝x＋${b}` }] }, message: `x＝2 のとき、ℓ は y＝${2 * a}、m は y＝${2 + b}。` }),
    },
    parts: [
      {
        id: '1',
        question: '2つの直線 ℓ と m が、x 座標が 2 の点で交わるような目の出方は何通りありますか。',
        answerType: 'integer',
        answer: { value: '3' },
        unit: '通り',
        hints: ['x＝2 のときの ℓ と m の y の値が等しくなればいいね。', '2a＝2＋b という式ができるよ。', 'b＝2a−2。b が 1〜6 になる a を探そう。'],
        explanation: {
          steps: ['x＝2 で交わる ⇔ 2a＝2＋b ⇔ b＝2a−2。', 'a＝2 → b＝2、a＝3 → b＝4、a＝4 → b＝6（a＝1 は b＝0、a＝5 は b＝8 で×）。', '3通り。'],
        },
      },
      {
        id: '2',
        question: 'x＝2 のとき、直線 ℓ 上の点が直線 m 上の点より上にある確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '7/12' },
        hints: ['x＝2 のときの y の値で比べよう。ℓ は 2a、m は 2＋b。', '2a＞2＋b ⇔ b＜2a−2。', 'a ごとに b＜2a−2 となる b の数を数えよう。a＝5・6 ではすべての b が当てはまるよ。'],
        explanation: {
          steps: [
            'ℓ が上 ⇔ 2a＞2＋b ⇔ b＜2a−2。',
            'a＝1 → 0通り、a＝2 → b＜2 で1通り、a＝3 → b＜4 で3通り、a＝4 → b＜6 で5通り、a＝5 → b＜8 で6通り、a＝6 → 6通り。',
            '合わせて 21通り。確率は 21/36＝7/12。',
          ],
        },
      },
    ],
    relatedLessons: ['lesson-08'],
    verify: {
      1: () => String(count(dicePairs(), ([a, b]) => 2 * a === 2 + b)),
      2: () => probability(dicePairs(), ([a, b]) => 2 * a > 2 + b),
    },
  },
  {
    id: 'EX-FN-05',
    title: '放物線と点',
    category: 'exam-function',
    difficulty: 3,
    minGrade: 'junior3',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'quadratic-function'],
    requiresCombinatorics: false,
    question: '大小2つのサイコロを同時に投げ、大きいサイコロの出た目を a、小さいサイコロの出た目を b として、座標平面上に点 P(a, b) をとります。図の曲線は関数 y＝½x² のグラフです。どの目が出ることも同様に確からしいものとします。',
    visual: { type: 'coordinate-plane', params: { xMax: 7, yMax: 8, points: gridPoints(range(1, 6), range(1, 6)), parabolas: [{ a: [1, 2], label: 'y＝½x²' }] } },
    parts: [
      {
        id: '1',
        question: '点Pが関数 y＝½x² のグラフ上にある確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '1/36' },
        hints: ['グラフ上にある ⇔ b＝½a²。', 'a＝1〜6 のそれぞれで ½a² を計算しよう。', '½a² が 1〜6 の整数になるのは a がいくつのとき？'],
        explanation: { steps: ['b＝½a² となる組を探す。', 'a＝1 → 0.5、a＝2 → 2、a＝3 → 4.5、a＝4 → 8 …。整数で 1〜6 になるのは a＝2・b＝2 だけ。', '確率は 1/36。'], overlay: { highlight: ['2-2'] } },
      },
      {
        id: '2',
        question: '点Pが関数 y＝½x² のグラフより上側にある確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '1/3' },
        hints: ['グラフより上側 ⇔ b＞½a²。', 'a＝1 なら ½、a＝2 なら 2、a＝3 なら 4.5。それより大きい b の数を数えよう。', 'a が 4 以上だと ½a² は 8 以上なので、当てはまる b はないよ。'],
        explanation: {
          steps: [
            '上側 ⇔ b＞½a²。',
            'a＝1 → b＞0.5 で6通り、a＝2 → b＞2 で4通り、a＝3 → b＞4.5 で2通り、a＝4・5・6 → 0通り。',
            '12通り。確率は 12/36＝1/3。',
          ],
          overlay: { highlight: ['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '2-3', '2-4', '2-5', '2-6', '3-5', '3-6'] },
        },
      },
    ],
    relatedLessons: ['lesson-08'],
    verify: {
      1: () => probability(dicePairs(), ([a, b]) => compareWithParabola(a, b, [1, 2]) === 0),
      2: () => probability(dicePairs(), ([a, b]) => compareWithParabola(a, b, [1, 2]) > 0),
    },
  },
  {
    id: 'EX-FN-06',
    title: '座標平面上の三角形の面積',
    category: 'exam-function',
    difficulty: 3,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'coordinates', 'basic-geometry'],
    requiresCombinatorics: false,
    question: '大小2つのサイコロを同時に投げ、大きいサイコロの出た目を a、小さいサイコロの出た目を b とします。原点を O として、座標平面上に2点 P(a, b)、Q(b, a) をとります。どの目が出ることも同様に確からしいものとします。',
    visual: { type: 'coordinate-plane', params: { xMax: 7, yMax: 7 } },
    explore: {
      title: 'サイコロの目を決めて、三角形OPQ をかいてみよう',
      inputs: [{ id: 'a', label: 'a（大）', options: [1, 2, 3, 4, 5, 6] }, { id: 'b', label: 'b（小）', options: [1, 2, 3, 4, 5, 6] }],
      run: ({ a, b }) => (a === b
        ? { overlay: { marks: [{ x: a, y: b, label: 'P＝Q' }] }, message: 'a＝b のとき、P と Q は同じ点になり、三角形はできないよ。' }
        : { overlay: { marks: [{ x: a, y: b, label: 'P' }, { x: b, y: a, label: 'Q' }], polygons: [[[0, 0], [a, b], [b, a]]] }, message: `P(${a}, ${b})、Q(${b}, ${a}) で三角形OPQ ができた。` }),
    },
    parts: [
      {
        id: '1',
        question: 'a＝4、b＝2 のとき、三角形OPQ の面積を求めなさい。ただし、座標の1目もりを1cm とします。',
        answerType: 'integer',
        answer: { value: '6' },
        unit: 'cm²',
        hints: ['三角形を囲む長方形をかいて、まわりの直角三角形を引いて求めよう。', 'P(4, 2)、Q(2, 4)。O・P・Q を囲む正方形は 1辺4cm。', '正方形 16cm² から、まわりの3つの直角三角形（4、4、2 cm²）を引くよ。'],
        explanation: {
          steps: ['P(4, 2)、Q(2, 4) を囲む 4×4 の正方形（面積16）をかく。', 'まわりの直角三角形：O と P をふくむもの 4×2÷2＝4、O と Q をふくむもの 4、P と Q をふくむもの 2×2÷2＝2。', '16−(4＋4＋2)＝6cm²。'],
          overlay: { marks: [{ x: 4, y: 2, label: 'P' }, { x: 2, y: 4, label: 'Q' }], polygons: [[[0, 0], [4, 2], [2, 4]]] },
        },
      },
      {
        id: '2',
        question: '三角形OPQ ができて、その面積（cm²）が整数になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '1/3' },
        hints: [
          '(1) と同じように囲む方法で、三角形OPQ の面積を a と b の式で表してみよう。',
          '面積は (a²−b²)÷2 の大きさになる（a＞b のとき）。a＝b のときは三角形ができないよ。',
          '(a²−b²) が偶数になるのは、a と b がどちらも偶数か、どちらも奇数のとき。',
        ],
        explanation: {
          steps: [
            'a＞b のとき、囲む正方形は1辺 a。面積は a²−(ab÷2＋ab÷2＋(a−b)²÷2)＝(a²−b²)÷2。a＜b のときも同じ大きさ（(b²−a²)÷2）。',
            'a＝b のときは P と Q が重なり、三角形はできない。',
            '面積が整数 ⇔ a²−b²＝(a＋b)(a−b) が偶数 ⇔ a と b の偶奇が同じ。',
            '偶奇が同じ組は 3×3＋3×3＝18通り、そのうち a＝b の6通りを除いて 12通り。確率は 12/36＝1/3。',
          ],
        },
      },
    ],
    relatedLessons: ['lesson-08'],
    verify: {
      1: () => String(doubleArea([0, 0], [4, 2], [2, 4]) / 2),
      2: () => probability(dicePairs(), ([a, b]) => {
        const d = doubleArea([0, 0], [a, b], [b, a]);
        return d > 0 && d % 2 === 0;
      }),
    },
  },
];
