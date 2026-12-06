/**
 * 入試チャレンジ：図形・面積（6問）。高校入試を想定したオリジナル問題。
 * 直角・二等辺などは、画面の座標ではなく、格子点の内積・円周上の点の番号の差で判定する（geometry.js）。
 */
import {
  combinations, count, dicePairs, probability, range,
} from '../math/sample-space.js';
import { circleTriangle, dot, latticeTriangle } from '../math/geometry.js';

const SQUARE = { A: [0, 1], B: [0, 0], C: [1, 0], D: [1, 1] };
const LATTICE = { A: [0, 1], B: [1, 1], C: [2, 1], D: [0, 0], E: [1, 0], F: [2, 0] };
const HEX = ['A', 'B', 'C', 'D', 'E', 'F'];
const OCT = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const idx = (labels, ids) => ids.map((v) => labels.indexOf(v));

export default [
  {
    id: 'EX-GE-01',
    title: '正方形の頂点と三角形',
    category: 'exam-geometry',
    difficulty: 1,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'basic-geometry'],
    requiresCombinatorics: false,
    question: '正方形ABCD があります。A以外の3つの頂点 B・C・D の名前が書かれたカードを1枚ずつ用意し、その中から無作為に2枚を同時に取り出します。取り出したカードに書かれた2つの頂点と頂点A を結んで三角形をつくります。',
    visual: { type: 'polygon', params: { vertices: Object.entries(SQUARE).map(([id, [x, y]]) => ({ id, x, y })) } },
    explore: {
      title: 'カードを2枚選んで三角形をつくろう',
      inputs: [{ id: 'p', label: '1枚目', options: ['B', 'C', 'D'] }, { id: 'q', label: '2枚目', options: ['B', 'C', 'D'] }],
      run: ({ p, q }) => (p === q
        ? { message: '同じカードは2回取り出せないよ。' }
        : { overlay: { triangle: ['A', p, q] }, message: `三角形A${[p, q].sort().join('')} ができた。` }),
    },
    parts: [
      {
        id: '1',
        question: '三角形のつくり方は何通りありますか。',
        answerType: 'integer',
        answer: { value: '3' },
        unit: '通り',
        hints: ['2枚を同時に取り出すので、BとC と CとB は同じだよ。', 'B・C・D から2枚の選び方を書き出そう。', 'BとC、BとD、CとD。'],
        explanation: { steps: ['取り出す2枚は BとC、BとD、CとD の3通り。', '三角形 ABC・ABD・ACD の3通り。'] },
      },
      {
        id: '2',
        question: '頂点A の角が直角になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '1/3' },
        hints: ['正方形の頂点A で直角をつくるのは、どの2つの辺かな？', '∠BAD が正方形の角（90°）だね。', '辺AB と辺AD を使う三角形は1つだけ。'],
        explanation: {
          steps: ['頂点A の角が直角 ⇔ 辺AB と辺AD を2辺とする三角形ABD。', '三角形ABC・ACD では、A の角は 45°。', '3通りのうち1通りなので、確率は 1/3。'],
          overlay: { triangle: ['A', 'B', 'D'], rightAngleAt: 'A' },
        },
      },
    ],
    relatedLessons: ['lesson-07'],
    verify: {
      1: () => String(combinations(['B', 'C', 'D'], 2).length),
      2: () => probability(combinations(['B', 'C', 'D'], 2), ([p, q]) => dot(SQUARE.A, SQUARE[p], SQUARE[q]) === 0),
    },
  },
  {
    id: 'EX-GE-02',
    title: 'カードで決める長方形',
    category: 'exam-geometry',
    difficulty: 1,
    minGrade: 'elementary6',
    learningContent: 'counting',
    requiredKnowledge: ['counting', 'basic-geometry'],
    requiresCombinatorics: false,
    question: '1・2・3・4・5・6 の数字が1つずつ書かれた6枚のカードから2枚を同時に取り出し、その2つの数をそれぞれ縦と横の長さ（cm）とする長方形をつくります。',
    visual: { type: 'number-cards', params: { cards: range(1, 6).map((n) => ({ id: String(n), label: String(n) })) } },
    explore: {
      title: 'カードを2枚選んで長方形をつくろう',
      inputs: [{ id: 'x', label: '縦', options: range(1, 6) }, { id: 'y', label: '横', options: range(1, 6) }],
      run: ({ x, y }) => (x === y ? { message: '同じカードは2回取り出せないよ。' } : { overlay: { highlight: [String(x), String(y)], rect: [x, y] }, message: `縦${x}cm・横${y}cm の長方形（面積 ${x * y}cm²、周の長さ ${2 * (x + y)}cm）` }),
    },
    parts: [
      {
        id: '1',
        question: '面積が 12cm² になる長方形のつくり方は何通りありますか（縦と横を入れかえたものは同じとします）。',
        answerType: 'integer',
        answer: { value: '2' },
        unit: '通り',
        hints: ['かけて12になる2つの数を探そう。', '1×12、2×6、3×4 …。カードは1〜6 で、同じカードは使えないよ。', '使えるのは 2と6、3と4。'],
        explanation: { steps: ['12＝1×12＝2×6＝3×4。', 'カードは 1〜6 なので、2と6、3と4 の2通り。'] },
      },
      {
        id: '2',
        question: '周の長さが 14cm 以上になる長方形のつくり方は何通りありますか（縦と横を入れかえたものは同じとします）。',
        answerType: 'integer',
        answer: { value: '9' },
        unit: '通り',
        hints: ['周の長さは (縦＋横)×2。', '(縦＋横)×2≧14 ⇔ 縦＋横≧7。', '和が 7・8・9・10・11 になる2枚を数えよう。'],
        explanation: {
          steps: ['周の長さ ≧14 ⇔ 縦＋横 ≧7。', '和7：1と6、2と5、3と4（3通り）。和8：2と6、3と5（2通り）。和9：3と6、4と5（2通り）。和10：4と6。和11：5と6。', '3＋2＋2＋1＋1＝9通り。'],
        },
        alternatives: ['2枚の取り出し方は全部で15通り。和が6以下（1と2・1と3・1と4・1と5・2と3・2と4）の6通りを引いて 15−6＝9通り。'],
      },
    ],
    relatedLessons: ['lesson-05'],
    verify: {
      1: () => String(count(combinations(range(1, 6), 2), ([x, y]) => x * y === 12)),
      2: () => String(count(combinations(range(1, 6), 2), ([x, y]) => 2 * (x + y) >= 14)),
    },
  },
  {
    id: 'EX-GE-03',
    title: '格子点の三角形',
    category: 'exam-geometry',
    difficulty: 2,
    minGrade: 'elementary6',
    learningContent: 'counting',
    requiredKnowledge: ['counting', 'basic-geometry'],
    requiresCombinatorics: false,
    question: '図のように、縦横1cm 間隔に6つの点 A〜F が並んでいます。この中から3つの点を選び、それらを頂点とする三角形をつくります。',
    visual: { type: 'polygon', params: { vertices: Object.entries(LATTICE).map(([id, [x, y]]) => ({ id, x, y })), grid: true, noOutline: true } },
    explore: {
      title: '3つの点を選んで三角形をつくろう',
      inputs: [{ id: 'p', label: '1つ目', options: Object.keys(LATTICE) }, { id: 'q', label: '2つ目', options: Object.keys(LATTICE) }, { id: 'r', label: '3つ目', options: Object.keys(LATTICE) }],
      run: ({ p, q, r }) => {
        if (new Set([p, q, r]).size < 3) return { message: '異なる3つの点を選ぼう。' };
        if (!latticeTriangle(LATTICE[p], LATTICE[q], LATTICE[r])) return { overlay: { segment: [p, q, r] }, message: '3つの点が一直線に並んでいるので、三角形はできないよ。' };
        return { overlay: { triangle: [p, q, r] }, message: `三角形${[p, q, r].sort().join('')} ができた。` };
      },
    },
    parts: [
      {
        id: '1',
        question: '三角形は全部で何個できますか。',
        answerType: 'integer',
        answer: { value: '18' },
        unit: '個',
        hints: ['3つの点が一直線に並ぶと三角形にならないよ。', '6つの点から3つの選び方は何通りかな？（A をふくむ選び方、A をふくまずB をふくむ選び方… と数えよう）', '3点の選び方は 20通り。一直線になるのは ABC と DEF。'],
        explanation: { steps: ['6点から3点を選ぶ方法は 20通り（6×5×4÷6）。', 'そのうち一直線に並ぶのは A・B・C と D・E・F の2通り。', '20−2＝18個。'] },
      },
      {
        id: '2',
        question: 'そのうち、直角三角形は何個ありますか。',
        answerType: 'integer',
        answer: { value: '14' },
        unit: '個',
        hints: [
          'どの三角形も、どちらかの列に2つの頂点がある。残りの1つの頂点がどこにあるかで考えよう。',
          '残りの頂点が、2つの頂点のどちらかの真上（真下）にあれば直角三角形。ACE のように真ん中にある場合も直角になるか、確かめよう。',
          '直角にならないのは、となり合う2点（AB など）と、そのどちらの真下にもない点でつくる三角形。',
        ],
        explanation: {
          steps: [
            '三角形は、同じ列の2点と、もう一方の列の1点でつくる（3組×3点×2列＝18個）。',
            '2点がとなり合う（AB・BC・DE・EF）とき：残りの点が真上・真下にある2個は直角、ABF・BCD・DEC・EFA の4個は直角でない。',
            '2点が離れている（AC・DF）とき：残りの点がどこでも直角（ACE は E の角が直角）。',
            '直角でないものは 4個なので、18−4＝14個。',
          ],
          overlay: { triangle: ['A', 'C', 'E'], rightAngleAt: 'E' },
        },
      },
    ],
    relatedLessons: ['lesson-04'],
    verify: {
      1: () => String(count(combinations(Object.keys(LATTICE), 3), ([p, q, r]) => latticeTriangle(LATTICE[p], LATTICE[q], LATTICE[r]))),
      2: () => String(count(combinations(Object.keys(LATTICE), 3), ([p, q, r]) => latticeTriangle(LATTICE[p], LATTICE[q], LATTICE[r])?.right)),
    },
  },
  {
    id: 'EX-GE-04',
    title: '正六角形の三角形',
    category: 'exam-geometry',
    difficulty: 2,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'basic-geometry', 'congruence'],
    requiresCombinatorics: false,
    question: '正六角形ABCDEF の6つの頂点から、無作為に3つの頂点を選び、それらを結んで三角形をつくります。どの3つの頂点を選ぶことも同様に確からしいものとします。',
    visual: { type: 'polygon', params: { regular: 6, labels: HEX } },
    explore: {
      title: '3つの頂点を選んで三角形をつくろう',
      inputs: HEX.slice(0, 3).map((_, i) => ({ id: `v${i}`, label: `${i + 1}つ目`, options: HEX })),
      run: ({ v0, v1, v2 }) => (new Set([v0, v1, v2]).size < 3 ? { message: '異なる3つの頂点を選ぼう。' } : { overlay: { triangle: [v0, v1, v2] }, message: `三角形${[v0, v1, v2].sort().join('')}` }),
    },
    parts: [
      {
        id: '1',
        question: '正三角形ができる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '1/10' },
        hints: ['まず、3つの頂点の選び方が全部で何通りあるか数えよう。', '頂点を1つおきに選ぶと正三角形になるね。', '3つの頂点の選び方は20通り。正三角形は ACE と BDF。'],
        explanation: { steps: ['3つの頂点の選び方は 6×5×4÷(3×2×1)＝20通り。', '正三角形になるのは、1つおきに選ぶ ACE・BDF の2通り。', '確率は 2/20＝1/10。'], overlay: { triangle: ['A', 'C', 'E'] } },
      },
      {
        id: '2',
        question: '二等辺三角形（正三角形をふくむ）ができる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '2/5' },
        hints: [
          '正六角形の頂点を結ぶ線分の長さは「辺」「1つとばし」「対角線（中心を通る）」の3種類。',
          'となり合う3つの頂点（ABC など）を選ぶと、2辺が正六角形の辺になって二等辺三角形。',
          'となり合う3頂点の選び方は6通り、正三角形が2通り。ほかに二等辺三角形はあるかな？（ABD などは3辺の長さがすべて違う）',
        ],
        explanation: {
          steps: [
            '線分の長さは、頂点の間の辺の数（1・2・3）で決まる。',
            'となり合う3頂点（ABC・BCD・CDE・DEF・EFA・FAB）：長さ1・1・2 の二等辺三角形 → 6通り。',
            '1つおきの3頂点（ACE・BDF）：長さ2・2・2 の正三角形 → 2通り。',
            'それ以外（ABD など）は長さ1・2・3 で、二等辺三角形にならない。',
            '6＋2＝8通り。確率は 8/20＝2/5。',
          ],
          overlay: { triangle: ['A', 'B', 'C'] },
        },
      },
    ],
    relatedLessons: ['lesson-07'],
    verify: {
      1: () => probability(combinations(HEX, 3), (t) => circleTriangle(6, ...idx(HEX, t)).equilateral),
      2: () => probability(combinations(HEX, 3), (t) => circleTriangle(6, ...idx(HEX, t)).isosceles),
    },
  },
  {
    id: 'EX-GE-05',
    title: '円周上の8つの点',
    category: 'exam-geometry',
    difficulty: 3,
    minGrade: 'junior3',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'inscribed-angle'],
    requiresCombinatorics: false,
    question: '円周を8等分する点 A〜H があります。この8つの点から無作為に3つの点を選び、それらを頂点とする三角形をつくります。どの3点を選ぶことも同様に確からしいものとします。',
    visual: { type: 'polygon', params: { regular: 8, labels: OCT, circle: true, noOutline: true } },
    explore: {
      title: '3つの点を選んで三角形をつくろう',
      inputs: [0, 1, 2].map((i) => ({ id: `v${i}`, label: `${i + 1}つ目`, options: OCT })),
      run: ({ v0, v1, v2 }) => (new Set([v0, v1, v2]).size < 3 ? { message: '異なる3つの点を選ぼう。' } : { overlay: { triangle: [v0, v1, v2] }, message: `三角形${[v0, v1, v2].sort().join('')}` }),
    },
    parts: [
      {
        id: '1',
        question: '直角三角形ができる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '3/7' },
        hints: [
          '3点の選び方は全部で何通りかな？（8×7×6÷6）',
          '半円の弧に対する円周角は 90°。直角三角形になるのは、どんな2点を選んだとき？',
          '直径の両端になる2点（AとE など）は4組。残りの1点は6通り。',
        ],
        explanation: {
          steps: [
            '3点の選び方は 8×7×6÷(3×2×1)＝56通り。',
            '円周角の定理より、直角三角形 ⇔ 1辺が直径。直径は AE・BF・CG・DH の4本。',
            'それぞれ残りの1点は6通りなので 4×6＝24通り。',
            '確率は 24/56＝3/7。',
          ],
          overlay: { triangle: ['A', 'C', 'E'], rightAngleAt: 'C', diameter: ['A', 'E'] },
        },
      },
      {
        id: '2',
        question: '3つの角がすべて鋭角である三角形ができる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '1/7' },
        hints: [
          '円周角は、その角に向かい合う弧の大きさで決まる。弧が半円より大きいと鈍角になるよ。',
          '3点で円周を3つの弧に分けたとき、どの弧も半円（点4つ分）より小さければ鋭角三角形。',
          '弧を点の間の数で表すと 3・3・2 の組合せだけ。それぞれの三角形を数えよう。',
        ],
        explanation: {
          steps: [
            '3点で円周を3つの弧に分け、その長さを点の間の数 p・q・r（p＋q＋r＝8）で表す。',
            '向かい合う弧が半円（4）より大きいと鈍角、ちょうど4だと直角。すべて鋭角 ⇔ p・q・r がすべて 3 以下。',
            'p＋q＋r＝8 で、すべて3以下になるのは 3・3・2 の並びだけ。',
            '長さ2の弧がどこから始まるかを決めると三角形が1つ決まるので 8通り（例：A・C・F は弧が 2・3・3）。',
            '確率は 8/56＝1/7。',
          ],
          overlay: { triangle: ['A', 'C', 'F'] },
        },
        alternatives: ['鈍角三角形は、3点がすべて半円の内側（直径の端をふくまない）にある場合で 24通り。56−24（直角）−24（鈍角）＝8通り。'],
      },
    ],
    relatedLessons: ['lesson-07'],
    verify: {
      1: () => probability(combinations(OCT, 3), (t) => circleTriangle(8, ...idx(OCT, t)).right),
      2: () => probability(combinations(OCT, 3), (t) => circleTriangle(8, ...idx(OCT, t)).acute),
    },
  },
  {
    id: 'EX-GE-06',
    title: '原点からの距離',
    category: 'exam-geometry',
    difficulty: 3,
    minGrade: 'junior3',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'pythagorean-theorem', 'square-root'],
    requiresCombinatorics: false,
    question: '大小2つのサイコロを同時に投げ、大きいサイコロの出た目を a、小さいサイコロの出た目を b として、座標平面上に点 P(a, b) をとります。原点を O とし、座標の1目もりを1cm とします。どの目が出ることも同様に確からしいものとします。',
    visual: { type: 'coordinate-plane', params: { xMax: 7, yMax: 7, points: dicePairs().map(([x, y]) => ({ id: `${x}-${y}`, x, y })) } },
    parts: [
      {
        id: '1',
        question: '線分OP の長さが整数になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '1/18' },
        hints: ['三平方の定理より、OP²＝a²＋b²。', 'OP が整数 ⇔ a²＋b² が平方数。', 'a²＋b² は 2〜72。3²＋4²＝5² のような組を探そう。'],
        explanation: {
          steps: ['OP²＝a²＋b²（三平方の定理）。', 'a²＋b² が平方数になるのは、(3, 4)・(4, 3)（OP＝5）だけ。a＝b のときは OP＝a√2 で整数にならない。', '確率は 2/36＝1/18。'],
          overlay: { highlight: ['3-4', '4-3'], segments: [[[0, 0], [3, 4]]] },
        },
      },
      {
        id: '2',
        question: '線分OP の長さが 5cm 以下になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '5/12' },
        hints: ['OP≦5 ⇔ a²＋b²≦25。', 'a を決めて、b²≦25−a² になる b を数えよう。', 'a＝3 なら b²≦16 で b＝1〜4。a＝5 なら b²≦0 で当てはまらない。'],
        explanation: {
          steps: ['OP≦5 ⇔ a²＋b²≦25。', 'a＝1 → b²≦24 で4通り、a＝2 → b²≦21 で4通り、a＝3 → b²≦16 で4通り、a＝4 → b²≦9 で3通り、a＝5・6 → 0通り。', '15通り。確率は 15/36＝5/12。'],
          overlay: {
            circles: [{ cx: 0, cy: 0, r: 5 }],
            highlight: ['1-1', '1-2', '1-3', '1-4', '2-1', '2-2', '2-3', '2-4', '3-1', '3-2', '3-3', '3-4', '4-1', '4-2', '4-3'],
          },
        },
      },
    ],
    relatedLessons: ['lesson-08'],
    verify: {
      1: () => probability(dicePairs(), ([a, b]) => Number.isInteger(Math.sqrt(a * a + b * b))),
      2: () => probability(dicePairs(), ([a, b]) => a * a + b * b <= 25),
    },
  },
];
