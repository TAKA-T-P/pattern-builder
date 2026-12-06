/**
 * 入試チャレンジ：ゲーム・規則性（6問）。問題独自のルールを読み取る問題。高校入試を想定したオリジナル問題。
 * ルールは game-rules.js の純粋関数で計算する（画面の演出から答えを求めない）。
 */
import { dicePairs, probability, range } from '../math/sample-space.js';
import {
  diceScore, moveOnTrack, rectangleCells, rectangleScore, removeCards, stoneChange,
} from '../math/game-rules.js';

const DICE = range(1, 6);
const RING4 = ['A', 'B', 'C', 'D'];
const COURSE1 = ['A', 'B', 'C', 'D', 'E', 'F'];
const COURSE2 = ['A', 'G', 'D', 'H'];
const CARDS8 = range(1, 8).map(String);
const SCORE = [[1, 1, 1], [1, 3, 1], [1, 1, 1]];

export default [
  {
    id: 'EX-GM-01',
    title: '差と和の得点ゲーム',
    category: 'exam-game',
    difficulty: 1,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability'],
    requiresCombinatorics: false,
    question: '1つのサイコロを2回投げて、次のルールで得点を決めます。どの目が出ることも同様に確からしいものとします。',
    rules: [
      '1回目の目が2回目の目より大きいときは、2つの目の差を得点とする。',
      '1回目の目が2回目の目より小さいときは、2つの目の和を得点とする。',
      '2つの目が等しいときは、0点とする。',
    ],
    visual: { type: 'dice-pair', params: { rowLabel: '1回目', colLabel: '2回目' } },
    explore: {
      title: '目を決めて得点を確かめよう',
      inputs: [{ id: 'a', label: '1回目', options: DICE }, { id: 'b', label: '2回目', options: DICE }],
      run: ({ a, b }) => ({ overlay: { highlight: [`${a}-${b}`] }, message: `${a} と ${b}：${a > b ? `1回目が大きいので差` : a < b ? '1回目が小さいので和' : '等しいので0点'} → ${diceScore(a, b)}点` }),
    },
    parts: [
      {
        id: '1',
        question: '1回目に 5、2回目に 2 が出たときの得点を求めなさい。',
        answerType: 'integer',
        answer: { value: '3' },
        unit: '点',
        hints: ['1回目と2回目、どちらの目が大きいかな？', '1回目のほうが大きいので、ルールの1番目を使うよ。', '差は 5−2。'],
        explanation: { steps: ['1回目の 5 が2回目の 2 より大きいので、差が得点。', '5−2＝3点。'] },
      },
      {
        id: '2',
        question: '得点が6点以上になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '11/36' },
        hints: ['差が得点になるとき、得点は最大で何点かな？', '差は最大5点なので、6点以上になるのは「1回目が小さく、和が6以上」のとき。', '1回目＜2回目 で和が6以上の組を、1回目の目ごとに数えよう。'],
        explanation: {
          steps: [
            '差のときは最大 6−1＝5点なので、6点以上にはならない。',
            '1回目＜2回目 で和≧6：1回目1 → 2回目5・6（2通り）、1回目2 → 4・5・6（3通り）、1回目3 → 4・5・6（3通り）、1回目4 → 5・6（2通り）、1回目5 → 6（1通り）。',
            '11通り。確率は 11/36。',
          ],
          overlay: { cellText: diceScore, highlight: dicePairs().filter(([a, b]) => diceScore(a, b) >= 6).map(([a, b]) => `${a}-${b}`) },
        },
      },
    ],
    relatedLessons: ['lesson-08'],
    verify: {
      1: () => String(diceScore(5, 2)),
      2: () => probability(dicePairs(), ([a, b]) => diceScore(a, b) >= 6),
    },
  },
  {
    id: 'EX-GM-02',
    title: '逆向きに進む2つのコマ',
    category: 'exam-game',
    difficulty: 1,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'integer-properties'],
    requiresCombinatorics: false,
    question: 'A・B・C・D の4つのマスが円形に並んでいます。白いコマと黒いコマは、最初はどちらも A のマスにあります。大小2つのサイコロを同時に投げ、次のルールでコマを動かします。どの目が出ることも同様に確からしいものとします。',
    rules: ['白いコマは、大きいサイコロの目の数だけ A→B→C→D→A の順に進む。', '黒いコマは、小さいサイコロの目の数だけ A→D→C→B→A の順に進む。'],
    visual: {
      type: 'movement-network',
      params: { ring: RING4, tracks: [{ id: 'w', label: '白', path: RING4, color: 'white' }, { id: 'k', label: '黒', path: ['A', 'D', 'C', 'B'], color: 'black' }], pieces: [{ id: 'w', label: '白', at: 'A', color: 'white' }, { id: 'k', label: '黒', at: 'A', color: 'black' }] },
    },
    explore: {
      title: 'サイコロの目を決めて、コマを動かしてみよう',
      inputs: [{ id: 'a', label: '大', options: DICE }, { id: 'b', label: '小', options: DICE }],
      run: ({ a, b }) => {
        const w = moveOnTrack(RING4, 'A', a);
        const k = moveOnTrack(['A', 'D', 'C', 'B'], 'A', b);
        return { overlay: { pieces: [{ id: 'w', at: w }, { id: 'k', at: k }] }, message: `白いコマは ${a}マス進んで ${w}、黒いコマは ${b}マス進んで ${k}。` };
      },
    },
    parts: [
      {
        id: '1',
        question: '大きいサイコロの目が 5、小さいサイコロの目が 3 のとき、白いコマはどのマスに止まりますか。',
        answerType: 'choice',
        options: RING4.map((v) => ({ id: v, label: v })),
        answer: { id: 'B' },
        hints: ['A から A→B→C→D→A の順に、5マス数えよう。', '4マス進むと A にもどってくるよ。', '4マスで A、あと1マスで…？'],
        explanation: { steps: ['白：A→B(1)→C(2)→D(3)→A(4)→B(5)。', 'B に止まる。'] },
      },
      {
        id: '2',
        question: '同じとき（大 5・小 3）、黒いコマはどのマスに止まりますか。',
        answerType: 'choice',
        options: RING4.map((v) => ({ id: v, label: v })),
        answer: { id: 'B' },
        hints: ['黒いコマは逆向き（A→D→C→B）に進むよ。', '3マス数えよう。', 'A→D(1)→C(2)→…'],
        explanation: { steps: ['黒：A→D(1)→C(2)→B(3)。', 'B に止まる。白と同じマス。'] },
      },
      {
        id: '3',
        question: '2つのコマが同じマスに止まる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '1/4' },
        hints: [
          '白は a マス、黒は逆向きに b マス進む。2つ合わせて円を何周すれば同じマスで出会うかな？',
          '白と黒の進んだマス数の和 a＋b が4の倍数のとき、同じマスに止まる。',
          'a＋b＝4・8・12 になる組を数えよう。',
        ],
        explanation: {
          steps: [
            '白が a マス、黒が逆向きに b マス進むと、2つのコマの間（白から黒へ白の向きに数えたマス数）は a＋b だけ変わる。',
            '同じマス ⇔ a＋b が4の倍数。',
            'a＋b＝4：3通り、a＋b＝8：5通り、a＋b＝12：1通り。合わせて 9通り。',
            '確率は 9/36＝1/4。',
          ],
        },
        alternatives: ['大きいサイコロの目ごとに白の位置、小さいサイコロの目ごとに黒の位置を表にして、同じになるマスを数えても 9通り。'],
      },
    ],
    relatedLessons: ['lesson-08'],
    verify: {
      1: () => moveOnTrack(RING4, 'A', 5),
      2: () => moveOnTrack(['A', 'D', 'C', 'B'], 'A', 3),
      3: () => probability(dicePairs(), ([a, b]) => moveOnTrack(RING4, 'A', a) === moveOnTrack(['A', 'D', 'C', 'B'], 'A', b)),
    },
  },
  {
    id: 'EX-GM-03',
    title: 'ふえたりへったりする石',
    category: 'exam-game',
    difficulty: 2,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'integer-properties'],
    requiresCombinatorics: false,
    question: '箱の中に石が10個入っています。1つのサイコロを2回投げ、1回ごとに次のルールで石の数を変えます。どの目が出ることも同様に確からしいものとします。',
    rules: ['出た目が奇数のときは、その数だけ石を箱に入れる。', '出た目が偶数のときは、その数だけ石を箱から取り出す。'],
    visual: { type: 'dice-pair', params: { rowLabel: '1回目', colLabel: '2回目' } },
    explore: {
      title: '目を決めて、石の数を確かめよう',
      inputs: [{ id: 'a', label: '1回目', options: DICE }, { id: 'b', label: '2回目', options: DICE }],
      run: ({ a, b }) => {
        const m = 10 + stoneChange(a);
        return { overlay: { highlight: [`${a}-${b}`] }, message: `10個 → 1回目 ${a}（${a % 2 ? '入れる' : '取り出す'}）で ${m}個 → 2回目 ${b}（${b % 2 ? '入れる' : '取り出す'}）で ${m + stoneChange(b)}個` };
      },
    },
    parts: [
      {
        id: '1',
        question: '1回目に 3、2回目に 4 が出たとき、最後に箱の中にある石は何個ですか。',
        answerType: 'integer',
        answer: { value: '9' },
        unit: '個',
        hints: ['3 は奇数、4 は偶数だね。', '1回目：3個入れる。2回目：4個取り出す。', '10＋3−4。'],
        explanation: { steps: ['1回目は奇数の 3 なので、3個入れて 13個。', '2回目は偶数の 4 なので、4個取り出して 9個。'] },
      },
      {
        id: '2',
        question: '最後に箱の中にある石が、はじめ（10個）より多くなる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '5/12' },
        hints: [
          '1回ごとの石の増え方を「＋1、−2、＋3、−4、＋5、−6」と書いてみよう。',
          '2回の増え方の合計が正になる組を数えよう。2回とも奇数ならいつも増えるね。',
          '奇数と偶数が1回ずつのときは、奇数の目が偶数の目より大きいときだけ増えるよ。',
        ],
        explanation: {
          steps: [
            '目が奇数なら＋その数、偶数なら−その数。増え方の合計が正になる場合を数える。',
            '2回とも奇数：3×3＝9通り（必ず増える）。2回とも偶数：必ず減る。',
            '奇数と偶数が1回ずつ：奇数＞偶数 となる組は (3,2)(5,2)(5,4) の3組。1回目・2回目の入れかえで 3×2＝6通り。',
            '9＋6＝15通り。確率は 15/36＝5/12。',
          ],
          overlay: { cellText: (a, b) => String(10 + stoneChange(a) + stoneChange(b)), highlight: dicePairs().filter(([a, b]) => stoneChange(a) + stoneChange(b) > 0).map(([a, b]) => `${a}-${b}`) },
        },
      },
    ],
    relatedLessons: ['lesson-08'],
    verify: {
      1: () => String(10 + stoneChange(3) + stoneChange(4)),
      2: () => probability(dicePairs(), ([a, b]) => stoneChange(a) + stoneChange(b) > 0),
    },
  },
  {
    id: 'EX-GM-04',
    title: '左右からカードを取り除く',
    category: 'exam-game',
    difficulty: 2,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'algebra', 'linear-function'],
    requiresCombinatorics: false,
    question: '1 から 8 までの数字が書かれた8枚のカードが、左から小さい順に1列に並んでいます。大小2つのサイコロを同時に投げ、大きいサイコロの目の数だけ左はしから、小さいサイコロの目の数だけ右はしから、カードを取り除きます（取り除くカードが足りないときは、残っているカードをすべて取り除きます）。どの目が出ることも同様に確からしいものとします。',
    visual: { type: 'card-removal', params: { cards: CARDS8 } },
    explore: {
      title: '目を決めて、カードを取り除いてみよう',
      inputs: [{ id: 'a', label: '大（左から）', options: DICE }, { id: 'b', label: '小（右から）', options: DICE }],
      run: ({ a, b }) => {
        const rest = removeCards(CARDS8, a, b);
        return { overlay: { removeLeft: a, removeRight: b }, message: rest.length ? `残ったカード：${rest.join('・')}（${rest.length}枚）` : 'カードはすべて取り除かれた。' };
      },
    },
    parts: [
      {
        id: '1',
        question: '左はしから x 枚、右はしから 2 枚のカードを取り除くとき（0≦x≦6）、残ったカードの枚数を y 枚とします。y を x の式で表しなさい。',
        answerType: 'linear',
        answer: { a: '-1', b: '6' },
        hints: ['取り除いたカードは全部で何枚かな？', '取り除いたのは x＋2 枚。', 'y＝8−(x＋2)。かっこをはずして整理しよう。'],
        explanation: { steps: ['取り除いたカードは x＋2 枚。', 'y＝8−(x＋2)＝−x＋6。'] },
      },
      {
        id: '2',
        question: 'サイコロを投げたあと、5 のカードが残っている確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '1/3' },
        hints: ['5 のカードは、左から何枚目、右から何枚目かな？', '5 は左から5枚目、右から4枚目。', '左から取り除く枚数が4以下、右から取り除く枚数が3以下なら残るよ。'],
        explanation: {
          steps: [
            '5 は左から5枚目なので、左から取り除く枚数（大きいサイコロ）が 4 以下なら残る：4通り。',
            '5 は右から4枚目なので、右から取り除く枚数（小さいサイコロ）が 3 以下なら残る：3通り。',
            'このとき取り除く枚数の合計は 7 以下なので、5 は必ず残る。4×3＝12通り。',
            '確率は 12/36＝1/3。',
          ],
          overlay: { removeLeft: 4, removeRight: 3 },
        },
      },
    ],
    relatedLessons: ['lesson-08'],
    verify: {
      1: () => {
        // y を x＝0, 1 で計算して一次式の係数を求める
        const y0 = removeCards(CARDS8, 0, 2).length;
        const y1 = removeCards(CARDS8, 1, 2).length;
        return { a: String(y1 - y0), b: String(y0) };
      },
      2: () => probability(dicePairs(), ([a, b]) => removeCards(CARDS8, a, b).includes('5')),
    },
  },
  {
    id: 'EX-GM-05',
    title: '2つのコースを進むコマ',
    category: 'exam-game',
    difficulty: 3,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'integer-properties'],
    requiresCombinatorics: false,
    question: '図のように、6つのマス A〜F を順に結んだコース1と、A→G→D→H→A と進むコース2があります。2つのコースは A と D のマスを共有しています。コマP はコース1を、コマQ はコース2を、矢印の向きに進みます。はじめ、どちらのコマも A にあります。大小2つのサイコロを同時に投げ、大きいサイコロの目の数だけ P を、小さいサイコロの目の数だけ Q を進めます。どの目が出ることも同様に確からしいものとします。',
    visual: {
      type: 'movement-network',
      params: {
        nodes: [
          { id: 'A', x: 1, y: 0 }, { id: 'B', x: 2, y: 0.5 }, { id: 'C', x: 2, y: 1.5 }, { id: 'D', x: 1, y: 2 }, { id: 'E', x: 0, y: 1.5 }, { id: 'F', x: 0, y: 0.5 },
          { id: 'G', x: 1.35, y: 1 }, { id: 'H', x: 0.65, y: 1 },
        ],
        tracks: [{ id: 'P', label: 'コース1（P）', path: COURSE1, color: 'blue' }, { id: 'Q', label: 'コース2（Q）', path: COURSE2, color: 'red' }],
        pieces: [{ id: 'P', label: 'P', at: 'A', color: 'blue' }, { id: 'Q', label: 'Q', at: 'A', color: 'red' }],
      },
    },
    explore: {
      title: 'サイコロの目を決めて、コマを動かしてみよう',
      inputs: [{ id: 'a', label: '大（P）', options: DICE }, { id: 'b', label: '小（Q）', options: DICE }],
      run: ({ a, b }) => {
        const p = moveOnTrack(COURSE1, 'A', a);
        const q = moveOnTrack(COURSE2, 'A', b);
        return { overlay: { pieces: [{ id: 'P', at: p }, { id: 'Q', at: q }] }, message: `P は ${a}マス進んで ${p}、Q は ${b}マス進んで ${q}。` };
      },
    },
    parts: [
      {
        id: '1',
        question: '小さいサイコロの目が 5 のとき、コマQ はどのマスに止まりますか。',
        answerType: 'choice',
        options: ['A', 'G', 'D', 'H'].map((v) => ({ id: v, label: v })),
        answer: { id: 'G' },
        hints: ['コース2は A→G→D→H→A の4マスで1周。', '4マス進むと A にもどる。', '5マス＝1周（4マス）＋1マス。'],
        explanation: { steps: ['Q：A→G(1)→D(2)→H(3)→A(4)→G(5)。', 'G に止まる。'] },
      },
      {
        id: '2',
        question: '2つのコマが同じマスに止まる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '1/12' },
        hints: [
          '2つのコマが同じマスに止まれるのは、共有している A か D だけ。',
          'P が A・D に止まるのは大きいサイコロの目がいくつのとき？ Q が A・D に止まるのは小さいサイコロの目がいくつのとき？',
          'A で出会う場合と D で出会う場合に分けて数えよう。',
        ],
        explanation: {
          steps: [
            '同じマスになれるのは、2つのコースが共有する A と D だけ。',
            'P（1周6マス）：A に止まるのは a＝6、D に止まるのは a＝3。',
            'Q（1周4マス）：A に止まるのは b＝4、D に止まるのは b＝2・6。',
            'A で出会う：(6, 4) の1通り。D で出会う：(3, 2)・(3, 6) の2通り。',
            '3通り。確率は 3/36＝1/12。',
          ],
        },
      },
    ],
    relatedLessons: ['lesson-08'],
    verify: {
      1: () => moveOnTrack(COURSE2, 'A', 5),
      2: () => probability(dicePairs(), ([a, b]) => moveOnTrack(COURSE1, 'A', a) === moveOnTrack(COURSE2, 'A', b)),
    },
  },
  {
    id: 'EX-GM-06',
    title: '長方形の得点盤',
    category: 'exam-game',
    difficulty: 3,
    minGrade: 'junior2',
    learningContent: 'probability',
    requiredKnowledge: ['probability', 'integer-properties'],
    requiresCombinatorics: false,
    question: '3行3列のマス目があり、中央のマスだけが3点、それ以外のマスは1点です。1・2・3 の数字が書かれた3枚のカードから無作為に1枚取り出し、その数を a とします。カードをもどしてよく混ぜ、もう一度1枚取り出し、その数を b とします。',
    rules: ['上から a 行、左から b 列の長方形の範囲にふくまれるマスの点数を合計し、得点とする。'],
    visual: { type: 'score-grid', params: { values: SCORE } },
    explore: {
      title: 'a・b を決めて、長方形の範囲を確かめよう',
      inputs: [{ id: 'a', label: 'a（行）', options: [1, 2, 3] }, { id: 'b', label: 'b（列）', options: [1, 2, 3] }],
      run: ({ a, b }) => ({ overlay: { highlight: rectangleCells(a, b) }, message: `上から${a}行・左から${b}列の範囲は ${a * b}マス。点数を合計してみよう。` }),
    },
    parts: [
      {
        id: '1',
        question: 'a＝2、b＝3 のときの得点を求めなさい。',
        answerType: 'integer',
        answer: { value: '8' },
        unit: '点',
        hints: ['上から2行・左から3列の範囲は何マスかな？', '6マスのうち、中央の3点のマスは入っているかな？', '1点のマス5個と3点のマス1個。'],
        explanation: { steps: ['範囲は 2×3＝6マス。中央のマスをふくむ。', '1点のマスが5個、3点のマスが1個なので 5＋3＝8点。'], overlay: { highlight: rectangleCells(2, 3) } },
      },
      {
        id: '2',
        question: '得点が偶数になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '5/9' },
        hints: [
          'a・b は 3×3＝9通り。すべての得点を表にまとめよう。',
          '中央のマスが入るのは、a と b がどちらも 2 以上のとき。そのとき得点は (マスの数)＋2。',
          '中央のマスが入らないときの得点は a×b。',
        ],
        explanation: {
          steps: [
            '中央のマスが範囲に入らない（a＝1 または b＝1）とき、得点は a×b。入るときは a×b＋2。',
            '得点表（a＼b＝1・2・3）：a＝1 → 1・2・3、a＝2 → 2・6・8、a＝3 → 3・8・11。',
            '偶数は 2・2・6・8・8 の5通り。確率は 5/9。',
          ],
          overlay: { scoreTable: true },
        },
      },
      {
        id: '3',
        question: '得点が5点以上になる確率を求めなさい。',
        answerType: 'fraction',
        answer: { value: '4/9' },
        hints: ['(2) の得点表を使おう。', '5点以上の得点はどれかな？', '6・8・8・11 の4通り。'],
        explanation: { steps: ['得点表で5点以上は 6・8・8・11 の4通り。', '確率は 4/9。'], overlay: { scoreTable: true } },
      },
    ],
    relatedLessons: ['lesson-03', 'lesson-08'],
    verify: {
      1: () => String(rectangleScore(SCORE, 2, 3)),
      2: () => probability(dicePairs().filter(([a, b]) => a <= 3 && b <= 3), ([a, b]) => rectangleScore(SCORE, a, b) % 2 === 0),
      3: () => probability(dicePairs().filter(([a, b]) => a <= 3 && b <= 3), ([a, b]) => rectangleScore(SCORE, a, b) >= 5),
    },
  },
];


