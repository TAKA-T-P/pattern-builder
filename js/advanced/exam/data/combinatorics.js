/**
 * 入試チャレンジ：順列・組合せの応用（6問）。高校入試を想定したオリジナル問題。
 * 「計算で求めよう！」の問題のくり返しにならないよう、固定条件・隣り合う・グループ分けなどを組み合わせる。
 * formulaAid は学習モードの「式で計算してみる」（既存の数式入力・自動計算を使う。答えの判定はしない）。
 * answerType 'formula' の小問は、学習モードでは立式を判定する（既存の正規化・別解の判定）。実戦モードでは数値だけで判定する。
 */
import { combinations, count, permutations } from '../math/sample-space.js';

const P6 = ['A', 'B', 'C', 'D', 'E', 'F'];
const P7 = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
const P5 = ['A', 'B', 'C', 'D', 'E'];
const BOYS = ['男1', '男2', '男3', '男4', '男5'];
const GIRLS = ['女1', '女2', '女3', '女4'];
const S = (v) => String(v);
const adjacent = (row, x, y) => Math.abs(row.indexOf(x) - row.indexOf(y)) === 1;

/** 6人を区別しない2組（3人ずつ）に分ける方法の列挙（A をふくむ組を決めれば決まる） */
const halves = () => combinations(P6.slice(1), 2).map((two) => ['A', ...two]);
/** 6人を区別しない3組（2人ずつ）に分ける方法の列挙 */
function pairings(people) {
  if (!people.length) return [[]];
  const [first, ...rest] = people;
  return rest.flatMap((partner) => pairings(rest.filter((p) => p !== partner)).map((ps) => [[first, partner], ...ps]));
}

export default [
  {
    id: 'EX-PC-01',
    title: '委員長が決まっているとき',
    category: 'exam-combinatorics',
    difficulty: 1,
    minGrade: 'elementary6',
    learningContent: 'counting',
    requiredKnowledge: ['counting', 'permutation'],
    requiresCombinatorics: false,
    question: 'A・B・C・D・E・F の6人の中から、委員長・副委員長・書記を1人ずつ選びます（1人が2つ以上の役を兼ねることはできません）。',
    visual: { type: 'arrangement-slots', params: { cards: P6, slots: ['委員長', '副委員長', '書記'] } },
    parts: [
      {
        id: '1',
        question: 'A が委員長に決まっているとき、選び方は何通りありますか。',
        answerType: 'integer',
        answer: { value: '20' },
        unit: '通り',
        formulaAid: { expected: '5P2', accepted: ['5P2'] },
        hints: ['委員長は A に決まっている。残りの役は？', '副委員長と書記を、A 以外の5人から選ぶよ。', '副委員長5通り、書記4通り。'],
        explanation: { steps: ['委員長は A で1通り。', '副委員長は残り5人から5通り、書記は残り4人から4通り。', '5×4＝20通り（5P2）。'] },
      },
      {
        id: '2',
        question: 'A が3つの役のどれかに選ばれるような選び方は何通りありますか。',
        answerType: 'integer',
        answer: { value: '60' },
        unit: '通り',
        formulaAid: { expected: '3*5P2', accepted: ['3*5P2', '6P3-5P3'] },
        hints: ['A がどの役になるかで分けて考えよう。', 'A の役は3通り。残りの2つの役を、A 以外の5人から選ぶ。', 'または、全体（6人から3つの役）から A が選ばれない場合を引こう。'],
        explanation: {
          steps: ['A の役の決め方は3通り。', 'それぞれ、残りの2つの役の選び方は 5×4＝20通り。', '3×20＝60通り。'],
        },
        alternatives: ['全体 6×5×4＝120通りから、A が選ばれない 5×4×3＝60通りを引いて 120−60＝60通り（6P3−5P3）。'],
      },
    ],
    relatedLessons: ['PC-04', 'lesson-05'],
    verify: {
      1: () => S(count(permutations(P6, 3), ([c]) => c === 'A')),
      2: () => S(count(permutations(P6, 3), (t) => t.includes('A'))),
    },
  },
  {
    id: 'EX-PC-02',
    title: '代表の選び方',
    category: 'exam-combinatorics',
    difficulty: 1,
    minGrade: 'elementary6',
    learningContent: 'counting',
    requiredKnowledge: ['counting', 'combination'],
    requiresCombinatorics: false,
    question: 'A・B・C・D・E・F・G の7人の中から、代表を3人選びます（代表の3人に役割の区別はありません）。',
    visual: { type: 'grouped-people', params: { groups: [{ label: '7人', members: P7 }] } },
    parts: [
      {
        id: '1',
        question: '代表の選び方は全部で何通りありますか。',
        answerType: 'integer',
        answer: { value: '35' },
        unit: '通り',
        formulaAid: { expected: '7C3', accepted: ['7C3', '7P3/3!'] },
        hints: ['まず、3人を順番に（1人目・2人目・3人目と）選ぶと何通り？', '7×6×5 通りの中に、同じ3人の組が何回ずつ数えられているかな？', '同じ3人の並べ方は 3×2×1＝6通りあるので、6でわる。'],
        explanation: { steps: ['3人を順番に選ぶと 7×6×5＝210通り。', '同じ3人の組を 3×2×1＝6回ずつ数えているので 210÷6＝35通り（7C3）。'] },
      },
      {
        id: '2',
        question: 'A はふくまれるが、B はふくまれない選び方は何通りありますか。',
        answerType: 'integer',
        answer: { value: '10' },
        unit: '通り',
        formulaAid: { expected: '5C2', accepted: ['5C2', '5C3'] },
        hints: ['A は必ず選ばれ、B は選ばれない。残りは何人の中から何人選ぶ？', 'A・B 以外の5人から、残りの2人を選ぶよ。', '5×4÷2。'],
        explanation: { steps: ['A は決定、B は除く。', '残りの2人を C〜G の5人から選ぶ：5×4÷2＝10通り（5C2）。'] },
      },
    ],
    relatedLessons: ['PC-05', 'lesson-05'],
    verify: {
      1: () => S(combinations(P7, 3).length),
      2: () => S(count(combinations(P7, 3), (t) => t.includes('A') && !t.includes('B'))),
    },
  },
  {
    id: 'EX-PC-03',
    title: 'となり合って並ぶ',
    category: 'exam-combinatorics',
    difficulty: 2,
    minGrade: 'elementary6',
    learningContent: 'counting',
    requiredKnowledge: ['counting', 'permutation', 'factorial'],
    requiresCombinatorics: false,
    question: 'A・B・C・D・E の5人が、横1列に並びます。',
    visual: { type: 'arrangement-slots', params: { cards: P5, slots: ['1', '2', '3', '4', '5'] } },
    parts: [
      {
        id: '1',
        question: 'A と B がとなり合う並び方は何通りありますか。',
        answerType: 'integer',
        answer: { value: '48' },
        unit: '通り',
        formulaAid: { expected: '4!*2!', accepted: ['4!*2!', '4!*2'] },
        hints: ['となり合う A と B を、1つのまとまり（□）と考えよう。', '□・C・D・E の4つを並べる。', 'まとまりの中の A と B の並び方（AB・BA）も忘れずに。'],
        explanation: { steps: ['A と B をひとまとめ（AB）にして、AB・C・D・E の4つを並べる：4×3×2×1＝24通り。', 'まとまりの中は AB・BA の2通り。', '24×2＝48通り。'], overlay: { slots: ['AB', 'C', 'D', 'E'] } },
      },
      {
        id: '2',
        question: 'A と B がとなり合い、しかも C が左はしか右はしにいる並び方は何通りありますか。',
        answerType: 'integer',
        answer: { value: '24' },
        unit: '通り',
        formulaAid: { expected: '2*3!*2!', accepted: ['2*3!*2!', '2*3!*2'] },
        hints: ['(1) と同じように AB をひとまとめにし、4つのまとまりを並べると考えよう。', 'C の場所は左はしか右はしの2通り。', '残りの3つ（AB・D・E）の並べ方と、AB の中の並び方をかけよう。'],
        explanation: {
          steps: ['AB・C・D・E の4つを並べ、C をはしに置く：2通り。', '残りの3つ（AB・D・E）の並べ方：3×2×1＝6通り。', 'AB の中の並び方：2通り。', '2×6×2＝24通り。'],
        },
      },
    ],
    relatedLessons: ['PC-03', 'PC-07'],
    verify: {
      1: () => S(count(permutations(P5), (row) => adjacent(row, 'A', 'B'))),
      2: () => S(count(permutations(P5), (row) => adjacent(row, 'A', 'B') && (row[0] === 'C' || row[4] === 'C'))),
    },
  },
  {
    id: 'EX-PC-04',
    title: '男女を選ぶ',
    category: 'exam-combinatorics',
    difficulty: 2,
    minGrade: 'elementary6',
    learningContent: 'counting',
    requiredKnowledge: ['counting', 'combination'],
    requiresCombinatorics: true,
    question: '男子5人、女子4人の合わせて9人の中から、4人を選んで班をつくります（9人はそれぞれ異なる人です。班の中に役割の区別はありません）。',
    visual: { type: 'grouped-people', params: { groups: [{ label: '男子5人', members: BOYS, color: 'blue' }, { label: '女子4人', members: GIRLS, color: 'red' }] } },
    parts: [
      {
        id: '1',
        question: '男子2人、女子2人を選ぶ選び方は何通りありますか。',
        answerType: 'integer',
        answer: { value: '60' },
        unit: '通り',
        formulaAid: { expected: '5C2*4C2', accepted: ['5C2*4C2'] },
        hints: ['男子の選び方と女子の選び方は別々に考えよう。', '男子5人から2人、女子4人から2人。', '5C2×4C2。'],
        explanation: { steps: ['男子5人から2人：5C2＝10通り。', '女子4人から2人：4C2＝6通り。', '10×6＝60通り。'] },
      },
      {
        id: '2',
        question: '女子が少なくとも1人ふくまれる選び方は何通りありますか。',
        answerType: 'integer',
        answer: { value: '121' },
        unit: '通り',
        formulaAid: { expected: '9C4-5C4', accepted: ['9C4-5C4', '9C4-5C1'] },
        hints: ['「少なくとも1人」は反対の場合を考えよう。', '反対の場合は「4人とも男子」。', '全体（9人から4人）から、4人とも男子の選び方を引く。'],
        explanation: { steps: ['全体：9C4＝126通り。', '4人とも男子：5C4＝5通り。', '126−5＝121通り。'] },
        alternatives: ['女子の人数（1〜4人）で場合分けしても 4C1×5C3＋4C2×5C2＋4C3×5C1＋4C4＝40＋60＋20＋1＝121通り。'],
      },
    ],
    relatedLessons: ['PC-05', 'lesson-12'],
    verify: {
      1: () => S(count(combinations([...BOYS, ...GIRLS], 4), (t) => t.filter((p) => GIRLS.includes(p)).length === 2)),
      2: () => S(count(combinations([...BOYS, ...GIRLS], 4), (t) => t.some((p) => GIRLS.includes(p)))),
    },
  },
  {
    id: 'EX-PC-05',
    title: '女子がとなり合わない並び方',
    category: 'exam-combinatorics',
    difficulty: 3,
    minGrade: 'elementary6',
    learningContent: 'counting',
    requiredKnowledge: ['counting', 'permutation', 'factorial'],
    requiresCombinatorics: true,
    question: '男子4人と女子3人が横1列に並びます。7人はそれぞれ異なる人です。',
    visual: { type: 'arrangement-slots', params: { cards: ['男1', '男2', '男3', '男4', '女1', '女2', '女3'], slots: ['1', '2', '3', '4', '5', '6', '7'] } },
    parts: [
      {
        id: '1',
        question: '女子どうしがとなり合わない並び方は何通りありますか。',
        answerType: 'formula',
        answer: { value: '1440' },
        unit: '通り',
        maxDigits: 6,
        formula: { expected: '4!*5P3', accepted: ['4!*5P3', '4!*5C3*3!', '4*3*2*1*5*4*3', '4P4*5P3'] },
        hints: [
          '先に男子4人を並べて、女子が入れる場所を考えよう。',
          '男子のあいだと両はしに、女子を入れられる場所が5か所できる（□男□男□男□男□）。',
          '5か所から3か所を選んで、異なる女子3人を入れる。男子の並べ方 × 女子の入れ方。',
        ],
        explanation: {
          steps: [
            'まず男子4人を並べる：4!＝24通り。',
            '男子のあいだと両はしの5か所（□男□男□男□男□）から3か所を選び、異なる女子3人を入れる：5P3＝60通り。',
            '4!×5P3＝24×60＝1,440通り。',
          ],
          overlay: { slots: ['□', '男', '□', '男', '□', '男', '□', '男', '□'] },
        },
        alternatives: ['女子を入れる3か所の選び方 5C3＝10通り、女子3人の並べ方 3!＝6通りとして、4!×5C3×3!＝1,440通り。'],
      },
      {
        id: '2',
        question: '男子と女子が交互に並ぶ並び方は何通りありますか。',
        answerType: 'integer',
        answer: { value: '144' },
        unit: '通り',
        formulaAid: { expected: '4!*3!', accepted: ['4!*3!'] },
        hints: ['男子4人・女子3人が交互に並ぶとき、並びの形は決まるかな？', '男女男女男女男 の形しかない。', '男子の並べ方と女子の並べ方をかけよう。'],
        explanation: { steps: ['男子が4人なので、男女男女男女男 の形しかない。', '男子の並べ方 4!＝24通り、女子の並べ方 3!＝6通り。', '24×6＝144通り。'] },
      },
    ],
    relatedLessons: ['PC-04', 'PC-07'],
    verify: {
      1: () => {
        const row = ['B', 'B', 'B', 'B', 'G', 'G', 'G'];
        // 男女の位置のパターン（区別なし）を数え、男子4!・女子3! をかける
        const patterns = new Set(permutations(row).map((r) => r.join('')));
        const ok = [...patterns].filter((p) => !p.includes('GG')).length;
        return S(ok * 24 * 6);
      },
      2: () => {
        const patterns = new Set(permutations(['B', 'B', 'B', 'B', 'G', 'G', 'G']).map((r) => r.join('')));
        return S([...patterns].filter((p) => !p.includes('GG') && !p.includes('BB')).length * 24 * 6);
      },
    },
  },
  {
    id: 'EX-PC-06',
    title: 'チーム分け',
    category: 'exam-combinatorics',
    difficulty: 3,
    minGrade: 'elementary6',
    learningContent: 'counting',
    requiredKnowledge: ['counting', 'combination'],
    requiresCombinatorics: true,
    question: 'A・B・C・D・E・F の6人をいくつかのチームに分けます。チームに名前や順番の区別はありません。',
    visual: { type: 'grouped-people', params: { groups: [{ label: '6人', members: P6 }] } },
    parts: [
      {
        id: '1',
        question: '3人ずつの2チームに分ける方法は何通りありますか。',
        answerType: 'integer',
        answer: { value: '10' },
        unit: '通り',
        formulaAid: { expected: '6C3/2', accepted: ['6C3/2', '5C2'] },
        hints: ['1つのチームの3人を選ぶと、もう1つのチームも決まる。', '6C3＝20通りだけど、チームに区別がないことに注意。', '「ABC と DEF」と「DEF と ABC」は同じ分け方。'],
        explanation: { steps: ['一方のチームの3人の選び方は 6C3＝20通り。', 'チームに区別がないので、同じ分け方を2回ずつ数えている。', '20÷2＝10通り。'] },
        alternatives: ['A が入るチームの残り2人を、B〜F の5人から選ぶと考えて 5C2＝10通り。'],
      },
      {
        id: '2',
        question: '3人ずつの2チームに分けるとき、A と B が別のチームになる分け方は何通りありますか。',
        answerType: 'integer',
        answer: { value: '6' },
        unit: '通り',
        formulaAid: { expected: '4C2', accepted: ['4C2'] },
        hints: ['A のチームの残り2人を選べば、分け方が決まる。', 'A と B は別のチームなので、A のチームに B は入れない。', 'C〜F の4人から2人を選ぶ。'],
        explanation: { steps: ['A のチームの残り2人を、B 以外の C・D・E・F から選ぶ：4C2＝6通り。', 'B は自動的にもう一方のチームになる。6通り。'] },
      },
      {
        id: '3',
        question: '2人ずつの3チームに分ける方法は何通りありますか。',
        answerType: 'integer',
        answer: { value: '15' },
        unit: '通り',
        formulaAid: { expected: '6C2*4C2/3!', accepted: ['6C2*4C2/3!', '5*3'] },
        hints: ['A とペアになる人を決め、次に残りの中で一番前の人のペアを決めていこう。', 'A の相手は5通り、残り4人のうち一番前の人の相手は3通り。', 'または 6C2×4C2×2C2 を、チームの並べ方 3! でわる。'],
        explanation: {
          steps: ['A の相手を選ぶ：5通り。', '残り4人のうち、名前が一番前の人の相手を選ぶ：3通り。', '最後の2人は決まる。5×3＝15通り。'],
        },
        alternatives: ['チームに順番をつけると 6C2×4C2×2C2＝90通り。3チームの並べ方 3!＝6通りでわって 15通り。'],
      },
    ],
    relatedLessons: ['PC-05', 'PC-07'],
    verify: {
      1: () => S(halves().length),
      2: () => S(count(halves(), (team) => !team.includes('B'))),
      3: () => S(pairings(P6).length),
    },
  },
];
