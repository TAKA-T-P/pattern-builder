/**
 * 入試チャレンジ：大きな場合の数（6問）。高校入試を想定したオリジナル問題。
 * 答えが数百〜数万通りになる問題。表や樹形図で全部を書き出さず、積・和・余事象・グループの数で考える。
 * プレイ中は全列挙しない（verify はデータ検証・テスト用。どれも数万通り以下）。
 */
import { combinations, count, permutations, probability, product, range } from '../math/sample-space.js';

const S = (v) => String(v);
const DIGITS = range(0, 9).map(String);
const MEMBERS30 = range(1, 30).map(String);
const COLOR_BALLS = [
  ...range(1, 5).map((n) => ({ id: `R${n}`, label: String(n), color: 'red' })),
  ...range(1, 4).map((n) => ({ id: `W${n}`, label: String(n), color: 'white' })),
  ...range(1, 3).map((n) => ({ id: `B${n}`, label: String(n), color: 'blue' })),
];
const CARDS12 = range(1, 12);
const COIN = ['表', '裏'];
const CARDS20 = range(1, 20);

export default [
  {
    id: 'EX-LC-01',
    title: '4けたの暗証番号',
    category: 'exam-large-count',
    difficulty: 1,
    minGrade: 'elementary6',
    learningContent: 'counting',
    requiredKnowledge: ['counting'],
    requiresCombinatorics: false,
    question: '0〜9 の数字を使って、4けたの暗証番号をつくります。暗証番号は 0000 のように、先頭が 0 でもかまいません。',
    visual: { type: 'arrangement-slots', params: { cards: DIGITS, slots: ['1けた目', '2けた目', '3けた目', '4けた目'] } },
    parts: [
      {
        id: '1',
        question: '同じ数字を何回使ってもよいとき、暗証番号は全部で何通りありますか。',
        answerType: 'integer',
        answer: { value: '10000' },
        unit: '通り',
        formulaAid: { expected: '10*10*10*10', accepted: ['10*10*10*10'] },
        hints: ['1けた目に入る数字は何通り？', 'どのけたにも 0〜9 の10通りが入る。', '10×10×10×10。'],
        explanation: { steps: ['どのけたも 0〜9 の10通り。', '10×10×10×10＝10,000通り（0000〜9999）。'] },
        alternatives: ['0000〜9999 の数の個数と考えて、9999−0＋1＝10,000通り。'],
      },
      {
        id: '2',
        question: '4つのけたの数字がすべて異なるとき、暗証番号は何通りありますか。',
        answerType: 'integer',
        answer: { value: '5040' },
        unit: '通り',
        formulaAid: { expected: '10P4', accepted: ['10P4', '10*9*8*7'] },
        hints: ['1けた目は10通り。2けた目は？', '2けた目は1けた目と違う数字なので9通り。', '10×9×8×7。'],
        explanation: { steps: ['1けた目10通り、2けた目9通り、3けた目8通り、4けた目7通り。', '10×9×8×7＝5,040通り（10P4）。'] },
      },
    ],
    relatedLessons: ['PC-02', 'PC-04', 'lesson-04'],
    verify: {
      1: () => S(product(DIGITS, DIGITS, DIGITS, DIGITS).length),
      2: () => S(count(product(DIGITS, DIGITS, DIGITS, DIGITS), (t) => new Set(t).size === 4)),
    },
  },
  {
    id: 'EX-LC-02',
    title: '30人のクラスの代表',
    category: 'exam-large-count',
    difficulty: 1,
    minGrade: 'elementary6',
    learningContent: 'counting',
    requiredKnowledge: ['counting'],
    requiresCombinatorics: false,
    question: '出席番号 1〜30 の30人のクラスがあります。',
    visual: { type: 'grouped-people', params: { groups: [{ label: '30人', members: MEMBERS30 }] } },
    parts: [
      {
        id: '1',
        question: '学級委員長と副委員長を1人ずつ選ぶ選び方は何通りありますか（1人が両方を兼ねることはできません）。',
        answerType: 'integer',
        answer: { value: '870' },
        unit: '通り',
        formulaAid: { expected: '30*29', accepted: ['30*29'] },
        hints: ['委員長の選び方は30通り。', '副委員長は委員長以外の29人から。', '30×29。'],
        explanation: { steps: ['委員長30通り、副委員長29通り。', '30×29＝870通り。'] },
      },
      {
        id: '2',
        question: '体育祭の代表を2人選ぶ選び方は何通りありますか（2人に役割の区別はありません）。',
        answerType: 'integer',
        answer: { value: '435' },
        unit: '通り',
        formulaAid: { expected: '30*29/2', accepted: ['30*29/2', '[30*29|2]'] },
        hints: ['(1) との違いは「役割の区別がない」こと。', '(1) では、同じ2人の組を何回ずつ数えている？', '1番と2番の組は「1番が委員長」「2番が委員長」の2回。870÷2。'],
        explanation: { steps: ['役割を区別すると 870通り。', '同じ2人の組を2回ずつ数えているので 870÷2＝435通り（30C2＝30×29÷2）。'] },
      },
    ],
    relatedLessons: ['PC-04', 'PC-05'],
    verify: {
      1: () => S(permutations(MEMBERS30, 2).length),
      2: () => S(combinations(MEMBERS30, 2).length),
    },
  },
  {
    id: 'EX-LC-03',
    title: '3色の玉を3個取り出す',
    category: 'exam-large-count',
    difficulty: 2,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'combination'],
    requiresCombinatorics: false,
    question: '袋の中に、赤玉5個、白玉4個、青玉3個の合わせて12個の玉が入っています。この袋から玉を3個同時に取り出します。どの玉を取り出すことも同様に確からしいものとします。',
    visual: { type: 'numbered-balls', params: { balls: COLOR_BALLS } },
    parts: [
      {
        id: '1',
        question: '3個とも同じ色になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '3/44' },
        formulaAid: { expected: '(5C3+4C3+3C3)/12C3', accepted: ['(5C3+4C3+3C3)/12C3', '[5C3+4C3+3C3|12C3]'] },
        hints: ['まず、12個から3個を取り出す方法の総数を求めよう（12×11×10÷(3×2×1)）。', '3個とも赤・3個とも白・3個とも青 に分けて数えよう。', '赤5個から3個は 10通り、白4個から3個は 4通り、青3個から3個は 1通り。'],
        explanation: { steps: ['総数：12×11×10÷6＝220通り。', '3個とも赤 10通り、白 4通り、青 1通り、合わせて 15通り。', '確率は 15/220＝3/44。'] },
      },
      {
        id: '2',
        question: '3個の色がすべて異なる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '3/11' },
        formulaAid: { expected: '5*4*3/12C3', accepted: ['5*4*3/12C3', '[5*4*3|12C3]'] },
        hints: ['赤・白・青を1個ずつ取り出す。', '赤の選び方5通り、白4通り、青3通り。', '5×4×3＝60通り。総数220通りでわる。'],
        explanation: { steps: ['赤・白・青を1個ずつ：5×4×3＝60通り。', '確率は 60/220＝3/11。'] },
      },
    ],
    relatedLessons: ['PC-05', 'lesson-09', 'lesson-12'],
    verify: {
      1: () => probability(combinations(COLOR_BALLS, 3), (t) => new Set(t.map((b) => b.color)).size === 1),
      2: () => probability(combinations(COLOR_BALLS, 3), (t) => new Set(t.map((b) => b.color)).size === 3),
    },
  },
  {
    id: 'EX-LC-04',
    title: '硬貨を6回投げる',
    category: 'exam-large-count',
    difficulty: 2,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability'],
    requiresCombinatorics: false,
    question: '1枚の硬貨を6回続けて投げます。硬貨の表と裏の出方は同様に確からしいものとします。',
    visual: { type: 'arrangement-slots', params: { cards: COIN, slots: ['1回目', '2回目', '3回目', '4回目', '5回目', '6回目'] } },
    parts: [
      {
        id: '1',
        question: '少なくとも1回は表が出る確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '63/64' },
        formulaAid: { expected: '1-[1|64]', accepted: ['1-[1|64]', '1-1/64', '(64-1)/64'] },
        hints: ['表と裏の出方は全部で何通り？（2×2×2×2×2×2）', '「少なくとも1回は表」の反対は？', '反対は「6回とも裏」の1通りだけ。'],
        explanation: { steps: ['出方の総数：2を6回かけて 64通り。', '6回とも裏は1通り。', '確率は 1−1/64＝63/64。'] },
      },
      {
        id: '2',
        question: '表が2回以上出る確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '57/64' },
        formulaAid: { expected: '1-(1+6)/64', accepted: ['1-(1+6)/64', '1-[7|64]', '(64-1-6)/64'] },
        hints: ['反対の場合は「表が0回」と「表が1回」。', '表が1回だけ出るのは、何回目に表が出るかで6通り。', '64−1−6 を数えよう。'],
        explanation: { steps: ['表が0回：1通り。表が1回：表が出るのが何回目かで 6通り。', '表が2回以上：64−1−6＝57通り。', '確率は 57/64。'] },
      },
    ],
    relatedLessons: ['lesson-10', 'lesson-11'],
    verify: {
      1: () => probability(product(COIN, COIN, COIN, COIN, COIN, COIN), (t) => t.includes('表')),
      2: () => probability(product(COIN, COIN, COIN, COIN, COIN, COIN), (t) => t.filter((c) => c === '表').length >= 2),
    },
  },
  {
    id: 'EX-LC-05',
    title: '12枚から4枚、和が偶数',
    category: 'exam-large-count',
    difficulty: 3,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'combination', 'integer-properties'],
    requiresCombinatorics: true,
    question: '1〜12 の数が1つずつ書かれた12枚のカードがあります。この中から4枚を同時に取り出します。どのカードを取り出すことも同様に確からしいものとします。',
    visual: { type: 'number-cards', params: { cards: CARDS12.map((n) => ({ id: String(n), label: String(n), color: n % 2 ? 'red' : 'blue' })) } },
    parts: [
      {
        id: '1',
        question: '4枚のカードの取り出し方は、全部で何通りありますか。',
        answerType: 'integer',
        answer: { value: '495' },
        unit: '通り',
        formulaAid: { expected: '12C4', accepted: ['12C4'] },
        hints: ['順番を考えないで、12枚から4枚を選ぶ。', '4枚を順に取り出すと 12×11×10×9 通り。同じ4枚の組を何回ずつ数えている？', '12×11×10×9 を 4×3×2×1 でわる。'],
        explanation: { steps: ['12C4＝(12×11×10×9)÷(4×3×2×1)＝495通り。'] },
      },
      {
        id: '2',
        question: '取り出した4枚のカードに書かれた数の和が偶数になる確率を求めなさい。',
        answerType: 'formula',
        answer: { value: '17/33' },
        formula: {
          expected: '(6C4+6C2*6C2+6C4)/12C4',
          accepted: ['(6C4+6C2*6C2+6C4)/12C4', '(2*6C4+6C2*6C2)/12C4', '1-(6C1*6C3+6C3*6C1)/12C4', '(6C0*6C4+6C2*6C2+6C4*6C0)/12C4'],
        },
        hints: [
          '和が偶数になるのは、奇数のカードが何枚のときかな？（偶数をいくつたしても偶数）',
          '奇数のカード（1,3,…,11）は6枚、偶数のカードも6枚。和が偶数 ⇔ 奇数のカードが0枚・2枚・4枚。',
          '6C4＋6C2×6C2＋6C4 を 12C4 でわる。',
        ],
        explanation: {
          steps: [
            '和が偶数 ⇔ 奇数のカードが偶数枚（0枚・2枚・4枚）。奇数のカード6枚、偶数のカード6枚。',
            '奇数0枚（偶数4枚）：6C4＝15通り。',
            '奇数2枚・偶数2枚：6C2×6C2＝15×15＝225通り。',
            '奇数4枚：6C4＝15通り。',
            '合わせて 255通り。確率は 255/495＝17/33。',
          ],
        },
        alternatives: ['反対の「和が奇数（奇数のカードが1枚・3枚）」は 6C1×6C3＋6C3×6C1＝120＋120＝240通り。1−240/495＝17/33。'],
      },
    ],
    relatedLessons: ['PC-05', 'PC-06', 'lesson-12'],
    verify: {
      1: () => S(combinations(CARDS12, 4).length),
      2: () => probability(combinations(CARDS12, 4), (t) => t.reduce((a, b) => a + b, 0) % 2 === 0),
    },
  },
  {
    id: 'EX-LC-06',
    title: '20枚のカードから2枚',
    category: 'exam-large-count',
    difficulty: 3,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'integer-properties'],
    requiresCombinatorics: false,
    question: '1〜20 の数が1つずつ書かれた20枚のカードから、2枚を同時に取り出します。どのカードを取り出すことも同様に確からしいものとします。',
    visual: { type: 'number-cards', params: { cards: CARDS20.map((n) => ({ id: String(n), label: String(n), color: n % 3 === 0 ? 'red' : undefined })) } },
    parts: [
      {
        id: '1',
        question: '2枚のカードの数の積が3の倍数になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '99/190' },
        formulaAid: { expected: '1-14C2/20C2', accepted: ['1-14C2/20C2', '(20C2-14C2)/20C2'] },
        hints: ['2枚の取り出し方は 20×19÷2＝190通り。', '積が3の倍数にならないのは、2枚とも3の倍数でないとき。', '3の倍数でないカードは 20−6＝14枚。14枚から2枚の選び方は 14×13÷2。'],
        explanation: { steps: ['総数：20×19÷2＝190通り。', '1〜20 の3の倍数は 3・6・9・12・15・18 の6枚、それ以外は14枚。', '2枚とも3の倍数でない：14×13÷2＝91通り。', '積が3の倍数：190−91＝99通り。確率は 99/190。'] },
      },
      {
        id: '2',
        question: '2枚のカードの数の和が3の倍数になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '32/95' },
        formulaAid: { expected: '(6C2+7*7)/20C2', accepted: ['(6C2+7*7)/20C2'] },
        hints: [
          'カードを「3でわった余り」で3つのグループに分けよう。',
          '余り0：6枚、余り1：7枚（1,4,…,19）、余り2：7枚（2,5,…,20）。',
          '和が3の倍数になるのは「余り0どうし」か「余り1と余り2」。',
        ],
        explanation: {
          steps: ['余り0 のグループ 6枚、余り1 のグループ 7枚、余り2 のグループ 7枚。', '余り0どうし：6×5÷2＝15通り。', '余り1と余り2：7×7＝49通り。', '合わせて 64通り。確率は 64/190＝32/95。'],
        },
      },
    ],
    relatedLessons: ['lesson-09', 'lesson-12'],
    verify: {
      1: () => probability(combinations(CARDS20, 2), ([x, y]) => (x * y) % 3 === 0),
      2: () => probability(combinations(CARDS20, 2), ([x, y]) => (x + y) % 3 === 0),
    },
  },
];
