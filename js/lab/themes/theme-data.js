/**
 * 確率実験室：テーマ実験（THEME LAB・第7-C段階 Ver. 0.8.2）のテーマ定義（4チャプター・18テーマ）。
 *
 * テーマごとの画面は作らず、共通の進行（theme-session.js）とこの定義データで動かす。
 * 実験は既存の自由実験・比較実験をそのまま使う（preset は lab-preset.js の normalizeLabPreset で確かめる）。
 *
 * テーマの形
 *   id・chapterId・number・title・icon・summary（答えを含まない紹介文）・labName（使う実験）・minutes（目安）
 *   question（疑問）・prediction: { question, options: [{ id, label, mode?（最も出やすい結果の予想として棒グラフに印）, higher?（比較の予想） }] }
 *   experiments: [{ id, label, preset: { labId, mode, comparisonType, config, distributionId, targetId },
 *                   minimumTrials, recommended（追加する回数の目安）, initialTab, guides: [{ at（累計の実験回数）, text }] }]
 *   animateGraph（グラフの変化の初期。省略時はいまの設定のまま。テーマを終えると元に戻す）
 *   streak（THEME 02：同じ面が続いた直後の集計）
 *   observe（発見の画面で比べる観察対象）・checks（独立に求めた期待値。理論値の計算と照合する。表示には計算した値を使う）
 *   discoveries（数学的な発見）・quiz（理解確認：1〜2問の3択）・relatedLessonIds
 * スター・クリア・達成率・称号はない。テーマの進み具合・予想・実験結果・クイズの答えは保存しない。
 */

export const THEME_CHAPTERS = Object.freeze([
  { id: 'chapter-01', number: 1, title: '確率と実験結果' },
  { id: 'chapter-02', number: 2, title: '結果の分布を調べよう' },
  { id: 'chapter-03', number: 3, title: '条件を変えて比べよう' },
  { id: 'chapter-04', number: 4, title: '確率を使いこなそう' },
]);

const BALL = { colorCount: 2, red: 3, white: 2, blue: 1 };
const ROULETTE_COLOR = ['red', 'red', 'red', 'blue', 'blue', 'yellow'];

/** 追加の目安：100回 → 1,000回 */
const R100_1000 = [100, 1000];
/** 追加の目安：10回 → 100回 → 1,000回 */
const R10_100_1000 = [10, 100, 1000];

const three = (a, b, c) => [{ id: 'a', label: a }, { id: 'b', label: b }, { id: 'c', label: c }];

export const THEMES = Object.freeze([
  // ================================================================ CHAPTER 1：確率と実験結果
  {
    id: 'theme-01',
    chapterId: 'chapter-01',
    number: 1,
    title: 'コインは本当に半分ずつ？',
    icon: '🪙',
    summary: 'コインを何度も投げて、表が出る割合を調べよう。',
    labName: 'コイン実験（1枚）',
    minutes: 3,
    question: 'コインを10回投げたら、必ず5回表が出るのかな？',
    prediction: {
      question: 'コインを10回投げると、表は何回出ると思う？',
      options: [
        { id: 'always5', label: '必ず5回になる' },
        { id: 'varies', label: '5回より多いときや少ないときもある' },
        { id: 'more', label: 'いつも表の方が多くなる' },
      ],
    },
    animateGraph: true,
    experiments: [{
      id: 'main',
      label: 'コイン1枚',
      preset: { labId: 'lab-coin', config: { coinCount: 1 }, distributionId: 'face', targetId: 'heads' },
      minimumTrials: 1,
      recommended: R10_100_1000,
      initialTab: 'line',
      guides: [
        { at: 0, text: 'まずは「10回」で実験してみよう！' },
        { at: 10, text: '表が出た回数と割合を確かめよう。ぴったり5回だったかな？ 次は「100回」を追加しよう。' },
        { at: 100, text: '「1,000回」を追加して、折れ線グラフの変化を観察しよう。' },
        { at: 1000, text: '「1回目からの変化を見る」で、割合がどう変わってきたかを再生してみよう。「理論値を表示」で理論上の確率とも比べよう。' },
      ],
    }],
    observe: [{ step: 0, targetId: 'heads' }],
    checks: [{ step: 0, targetId: 'heads', expect: '1/2' }, { step: 0, targetId: 'tails', expect: '1/2' }],
    discoveries: [
      '表が出る確率は1/2でも、10回のうち必ず5回表が出るわけではないよ。',
      '実験回数を増やすと、一般に表が出る割合（相対度数）は理論上の確率1/2に近づく傾向があるよ。',
      'ただし、実験回数を増やすたびに、必ず理論値との差が小さくなるわけではないよ。',
    ],
    quiz: [{
      question: 'コインを100回投げると、必ず50回表が出る？',
      options: three('必ず50回になる', '必ず50回になるわけではない', '必ず50回より多くなる'),
      answer: 'b',
      hint: '10回の実験でも、表がぴったり5回にならないことがあったね。',
      explanation: '表が出る確率は1/2でも、実際に表が出る回数は実験のたびに変わるよ。100回投げても、必ず50回になるわけではないんだ。',
    }],
    relatedLessonIds: ['lesson-07'],
  },
  {
    id: 'theme-02',
    chapterId: 'chapter-01',
    number: 2,
    title: '表が続いたら次は裏？',
    icon: '🔁',
    summary: '表が続いたあとのコインの結果を集計してみよう。',
    labName: 'コイン実験（1枚）',
    minutes: 4,
    question: '表が3回続いたら、次は裏が出やすくなるのかな？',
    prediction: {
      question: '表が3回続いたあと、次のコインはどうなると思う？',
      options: [
        { id: 'tails', label: '次は裏が出やすい' },
        { id: 'heads', label: '次も表が出やすい' },
        { id: 'same', label: 'どちらも同じ確率' },
      ],
    },
    experiments: [{
      id: 'main',
      label: 'コイン1枚',
      preset: { labId: 'lab-coin', config: { coinCount: 1 }, distributionId: 'face', targetId: 'heads' },
      minimumTrials: 1,
      recommended: [{ n: 1, times: 10 }, 100, 1000],
      initialTab: 'bar',
      guides: [
        { at: 0, text: 'まずは「1回」ずつ投げて、同じ面が続くことがあるか見てみよう。' },
        { at: 10, text: '「100回」「1,000回」と追加して、「表が3回続いた直後」の結果を集計しよう。' },
        { at: 1000, text: '表が3回続いた直後に、表と裏はどのくらいの割合で出たかな？ 下の集計を確かめよう。' },
      ],
    }],
    streak: { step: 0, value: 'H', length: 3, valueLabel: '表', otherLabel: '裏' },
    observe: [{ step: 0, targetId: 'heads' }],
    checks: [{ step: 0, targetId: 'heads', expect: '1/2' }],
    discoveries: [
      '公平なコインを投げるとき、前の結果に関係なく、次に表が出る確率は1/2だよ。',
      'コインは前の結果を覚えていないので、表が続いたからといって、次に裏が出やすくなるわけではないよ。',
    ],
    quiz: [{
      question: '表が10回続いたとき、次に裏が出る確率は？',
      options: three('1/2より大きい', '1/2', '1/2より小さい'),
      answer: 'b',
      hint: '「表が3回続いた直後」の集計で、表と裏の割合はどうだったかな？',
      explanation: '公平なコインなら、前に何回表が続いていても、次に裏が出る確率は1/2だよ。',
    }],
    relatedLessonIds: ['lesson-07'],
  },
  {
    id: 'theme-03',
    chapterId: 'chapter-01',
    number: 3,
    title: 'サイコロの目は均等に出る？',
    icon: '🎲',
    summary: 'サイコロを振って、1〜6の目の出方を比べよう。',
    labName: 'サイコロ実験（1個）',
    minutes: 3,
    question: 'サイコロを6回振ると、1〜6の目が1回ずつ出るのかな？',
    prediction: {
      question: 'サイコロを6回振ると、どうなると思う？',
      options: [
        { id: 'once', label: '必ず1回ずつ出る' },
        { id: 'repeat', label: '同じ目が何度も出ることがある' },
        { id: 'six', label: '6の目が最も出やすい', mode: '6' },
      ],
    },
    animateGraph: true,
    experiments: [{
      id: 'main',
      label: 'サイコロ1個',
      preset: { labId: 'lab-dice', config: { diceCount: 1 }, distributionId: 'face', targetId: 'face-eq:1' },
      minimumTrials: 1,
      recommended: [{ n: 1, times: 6 }, 100, 1000],
      initialTab: 'table',
      guides: [
        { at: 0, text: 'まずは「1回」ずつ、6回くらい振ってみよう。' },
        { at: 6, text: '度数表を見てみよう。1〜6の目が1回ずつ出たかな？ 次は「100回」を追加しよう。' },
        { at: 100, text: '「1,000回」を追加して、6種類の目の割合（相対度数）を棒グラフで比べよう。' },
      ],
    }],
    observe: [1, 2, 3, 4, 5, 6].map((n) => ({ step: 0, targetId: `face-eq:${n}` })),
    checks: [1, 2, 3, 4, 5, 6].map((n) => ({ step: 0, targetId: `face-eq:${n}`, expect: '1/6' })),
    discoveries: [
      '公平なサイコロでは、1〜6の目は同様に確からしく、どの目が出る確率も1/6だよ。',
      'それぞれの目の確率が等しくても、少ない実験では、度数に差が生じることがあるよ。',
    ],
    quiz: [{
      question: '1の目が一度も出なかったとき、次に1の目が出る確率は高くなる？',
      options: three('高くなる', '公平なサイコロなら1/6のまま', '低くなる'),
      answer: 'b',
      hint: 'サイコロは、それまでに出た目を覚えているかな？',
      explanation: '公平なサイコロなら、それまでの結果に関係なく、1の目が出る確率は1/6のままだよ。',
    }],
    relatedLessonIds: ['lesson-07'],
  },

  // ================================================================ CHAPTER 2：結果の分布を調べよう
  {
    id: 'theme-04',
    chapterId: 'chapter-02',
    number: 4,
    title: 'コイン2枚の表は何枚？',
    icon: '🪙',
    summary: 'コイン2枚を投げて、表の枚数の出方を調べよう。',
    labName: 'コイン実験（2枚）',
    minutes: 3,
    question: '表が0枚・1枚・2枚になる場合は、どれも同じ確率なのかな？',
    prediction: {
      question: '最も出やすいのは、表が何枚のときだと思う？',
      options: [
        { id: '0', label: '表が0枚', mode: '0' },
        { id: '1', label: '表が1枚', mode: '1' },
        { id: '2', label: '表が2枚', mode: '2' },
        { id: 'same', label: 'どれも同じくらい', mode: 'same' },
      ],
    },
    experiments: [{
      id: 'main',
      label: 'コイン2枚',
      preset: { labId: 'lab-coin', config: { coinCount: 2 }, distributionId: 'heads', targetId: 'heads-eq:1' },
      minimumTrials: 1,
      recommended: R100_1000,
      initialTab: 'bar',
      guides: [
        { at: 0, text: 'まずは「100回」実験して、表の枚数の分布を観察しよう。' },
        { at: 100, text: '「1,000回」を追加しよう。表が0枚・1枚・2枚の割合は同じくらいかな？' },
        { at: 1000, text: '「観察する結果」を「表裏の組み合わせ」に変えて、4通りの結果と表の枚数の関係を確かめよう。' },
      ],
    }],
    observe: [0, 1, 2].map((k) => ({ step: 0, targetId: `heads-eq:${k}` })),
    checks: [{ step: 0, targetId: 'heads-eq:0', expect: '1/4' }, { step: 0, targetId: 'heads-eq:1', expect: '1/2' }, { step: 0, targetId: 'heads-eq:2', expect: '1/4' }],
    discoveries: [
      '表が1枚になる場合は「表・裏」と「裏・表」の2通りあるよ。',
      '結果の分け方が3種類（0枚・1枚・2枚）でも、それぞれの確率が1/3になるとは限らないんだ。同様に確からしいのは、コインA・Bを区別した4通りだよ。',
    ],
    quiz: [{
      question: '表が1枚になる確率が1/2なのはなぜ？',
      options: three('表の枚数は2種類だから', '4通りのうち2通りあるから', '3種類のうちの1つだから'),
      answer: 'b',
      hint: '「表裏の組み合わせ」で、表が1枚になる結果はいくつあったかな？',
      explanation: 'コイン2枚の結果は「表表・表裏・裏表・裏裏」の4通り。表が1枚になるのは「表裏」と「裏表」の2通りなので、2/4＝1/2だよ。',
    }],
    relatedLessonIds: ['lesson-08'],
  },
  {
    id: 'theme-05',
    chapterId: 'chapter-02',
    number: 5,
    title: 'コイン4枚で最も出やすい結果は？',
    icon: '🪙',
    summary: 'コイン4枚を同時に投げて、表の枚数の分布を調べよう。',
    labName: 'コイン実験（4枚）',
    minutes: 4,
    question: 'コイン4枚を同時に投げると、表は何枚出る場合が最も多いのかな？',
    prediction: {
      question: '最も出やすいのは、表が何枚のときだと思う？',
      options: [
        ...[0, 1, 2, 3, 4].map((k) => ({ id: String(k), label: `${k}枚`, mode: String(k) })),
        { id: 'same', label: 'どれも同じくらい', mode: 'same' },
      ],
    },
    animateGraph: true,
    experiments: [{
      id: 'main',
      label: 'コイン4枚',
      preset: { labId: 'lab-coin', config: { coinCount: 4 }, distributionId: 'heads', targetId: 'heads-eq:2' },
      minimumTrials: 1,
      recommended: R100_1000,
      initialTab: 'bar',
      guides: [
        { at: 0, text: 'まずは「100回」実験して、表の枚数の棒グラフを見てみよう。' },
        { at: 100, text: '「1,000回」を追加しよう。表が1枚の場合と3枚の場合の割合を比べてみよう。' },
        { at: 1000, text: '「なぜこの確率になるの？」で、4段・16通りの樹形図を確かめよう。' },
      ],
    }],
    observe: [0, 1, 2, 3, 4].map((k) => ({ step: 0, targetId: `heads-eq:${k}` })),
    checks: [
      { step: 0, targetId: 'heads-eq:0', expect: '1/16' }, { step: 0, targetId: 'heads-eq:1', expect: '1/4' }, { step: 0, targetId: 'heads-eq:2', expect: '3/8' },
      { step: 0, targetId: 'heads-eq:3', expect: '1/4' }, { step: 0, targetId: 'heads-eq:4', expect: '1/16' },
    ],
    discoveries: [
      'コイン4枚の結果は16通り。表が2枚になる場合が6通りで最も多いよ。',
      '表が0枚と4枚（1通りずつ）、表が1枚と3枚（4通りずつ）は、それぞれ同じ確率になるね。',
      '表と裏を入れ替えて考えても、対応する場合の数は同じになるんだ。',
    ],
    quiz: [{
      question: '表が1枚になる確率と、表が3枚になる確率はどちらが大きい？',
      options: three('表が1枚', '表が3枚', '同じ'),
      answer: 'c',
      hint: '表と裏を入れ替えると、「表が1枚」は「裏が1枚」＝「表が3枚」になるね。',
      explanation: 'どちらも16通りのうち4通りなので、確率はどちらも4/16＝1/4で同じだよ。',
    }],
    relatedLessonIds: ['lesson-08'],
  },
  {
    id: 'theme-06',
    chapterId: 'chapter-02',
    number: 6,
    title: '2つのサイコロで7が出やすい理由',
    icon: '🎲',
    summary: '2個のサイコロの目の和の分布を調べよう。',
    labName: 'サイコロ実験（2個）',
    minutes: 4,
    question: '2個のサイコロの目の和は、2〜12のどの数も同じ確率で出るのかな？',
    prediction: {
      question: '最も出やすい和は、どれだと思う？',
      options: [
        ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => ({ id: String(n), label: String(n), mode: String(n) })),
        { id: 'same', label: 'どれも同じくらい', mode: 'same' },
      ],
    },
    animateGraph: true,
    experiments: [{
      id: 'main',
      label: 'サイコロ2個',
      preset: { labId: 'lab-dice', config: { diceCount: 2 }, distributionId: 'sum', targetId: 'sum-eq:7' },
      minimumTrials: 1,
      recommended: R100_1000,
      initialTab: 'bar',
      guides: [
        { at: 0, text: 'まずは「100回」実験して、目の和の棒グラフを観察しよう。' },
        { at: 100, text: '「1,000回」を追加しよう。和が2・7・12の割合を比べてみよう（棒をタップすると、その和を観察できるよ）。' },
        { at: 1000, text: '「なぜこの確率になるの？」で、6×6の表を使ってそれぞれの場合の数を確かめよう。' },
      ],
    }],
    observe: [2, 7, 12].map((n) => ({ step: 0, targetId: `sum-eq:${n}` })),
    checks: [{ step: 0, targetId: 'sum-eq:7', expect: '1/6' }, { step: 0, targetId: 'sum-eq:2', expect: '1/36' }, { step: 0, targetId: 'sum-eq:12', expect: '1/36' }],
    discoveries: [
      '和が7になる目の組は (1,6)(2,5)(3,4)(4,3)(5,2)(6,1) の6通りあるけれど、和が2になるのは (1,1) の1通りだけだよ。',
      '同様に確からしいのは「和の種類（11種類）」ではなく、2個のサイコロの目の組36通りだよ。',
    ],
    quiz: [{
      question: '2〜12の11種類の和があるから、和が7になる確率は1/11？',
      options: three('その通り、1/11', '違う。36通りのうち6通りなので1/6', '違う。12通りのうち1通りなので1/12'),
      answer: 'b',
      hint: '和の11種類は、同じように起こりやすいかな？ 6×6の表で数えてみよう。',
      explanation: '目の組36通りが同様に確からしく、そのうち和が7になるのは6通り。だから確率は6/36＝1/6だよ。',
    }],
    relatedLessonIds: ['lesson-08'],
  },
  {
    id: 'theme-07',
    chapterId: 'chapter-02',
    number: 7,
    title: '和が6と8、どちらが出やすい？',
    icon: '⚖',
    summary: '同じ実験結果から、和が6と8の割合を比べよう。',
    labName: 'サイコロ実験（2個）',
    minutes: 3,
    question: '2個のサイコロの目の和が6になる場合と、8になる場合では、どちらが出やすいのかな？',
    prediction: {
      question: 'どちらが出やすいと思う？',
      options: [{ id: '6', label: '和が6' }, { id: '8', label: '和が8' }, { id: 'same', label: '同じ' }],
    },
    experiments: [{
      id: 'main',
      label: 'サイコロ2個',
      preset: { labId: 'lab-dice', config: { diceCount: 2 }, distributionId: 'sum', targetId: 'sum-eq:6' },
      minimumTrials: 1,
      recommended: R100_1000,
      initialTab: 'bar',
      guides: [
        { at: 0, text: 'まずは「100回」実験しよう。同じ実験結果から、和が6と和が8の両方を集計するよ。' },
        { at: 100, text: '下の集計で、和が6と和が8の相対度数を比べよう。次は「1,000回」を追加しよう。' },
        { at: 1000, text: '「なぜこの確率になるの？」で、和が6・8になるマスを確かめよう（観察する条件を「和が8」に切り替えると強調が変わるよ）。' },
      ],
    }],
    observe: [{ step: 0, targetId: 'sum-eq:6' }, { step: 0, targetId: 'sum-eq:8' }],
    liveObserve: true,
    checks: [{ step: 0, targetId: 'sum-eq:6', expect: '5/36' }, { step: 0, targetId: 'sum-eq:8', expect: '5/36' }, { step: 0, targetId: 'sum-eq:5', expect: '1/9' }, { step: 0, targetId: 'sum-eq:9', expect: '1/9' }],
    discoveries: [
      '和が6も和が8も、36通りのうち5通りで、確率はどちらも5/36だよ。',
      '目の和の分布は、和が7を中心に左右対称になるね。',
      '各サイコロの目を 1と6、2と5、3と4 で入れ替えると、和が6の結果は和が8の結果に1つずつ対応するんだ。',
    ],
    quiz: [{
      question: '和が5になる確率と同じなのは、和がいくつになる確率？',
      options: three('6', '9', '10'),
      answer: 'b',
      hint: '和が7を中心に、左右対称になっていたね。',
      explanation: '7を中心に対称なので、和が5（7−2）と和が9（7＋2）は同じ確率（どちらも4/36＝1/9）だよ。',
    }],
    relatedLessonIds: ['lesson-08'],
  },
  {
    id: 'theme-08',
    chapterId: 'chapter-02',
    number: 8,
    title: 'サイコロ3個では何が出やすい？',
    icon: '🎲',
    summary: 'サイコロ3個の目の和の分布を調べよう。',
    labName: 'サイコロ実験（3個）',
    minutes: 4,
    question: 'サイコロを3個振ると、目の和は何になる場合が最も多いのかな？',
    prediction: {
      question: '最も出やすい和は、どれだと思う？',
      options: [
        { id: '3', label: '3', mode: '3' },
        { id: '7', label: '7', mode: '7' },
        { id: '10-11', label: '10・11' },
        { id: '18', label: '18', mode: '18' },
        { id: 'same', label: 'どれも同じくらい', mode: 'same' },
      ],
    },
    animateGraph: true,
    experiments: [{
      id: 'main',
      label: 'サイコロ3個',
      preset: { labId: 'lab-dice', config: { diceCount: 3 }, distributionId: 'sum', targetId: 'sum-eq:10' },
      minimumTrials: 1,
      recommended: R100_1000,
      initialTab: 'bar',
      guides: [
        { at: 0, text: 'まずは「100回」実験して、和3〜18の分布を観察しよう。' },
        { at: 100, text: '「1,000回」を追加しよう。サイコロ2個のときの分布と比べて、どんなところが似ているかな？' },
        { at: 1000, text: '「なぜこの確率になるの？」で、サイコロCの目ごとの6枚の表を確かめよう。' },
      ],
    }],
    observe: [3, 7, 10, 11, 18].map((n) => ({ step: 0, targetId: `sum-eq:${n}` })),
    checks: [
      { step: 0, targetId: 'sum-eq:10', expect: '1/8' }, { step: 0, targetId: 'sum-eq:11', expect: '1/8' },
      { step: 0, targetId: 'sum-eq:3', expect: '1/216' }, { step: 0, targetId: 'sum-eq:18', expect: '1/216' }, { step: 0, targetId: 'sum-eq:7', expect: '5/72' },
    ],
    discoveries: [
      'サイコロ3個の結果は 6×6×6＝216通り。和は3〜18の16種類になるよ。',
      '和が10・11になる場合がそれぞれ27通りで最も多いよ（確率はどちらも27/216＝1/8）。',
      'サイコロ2個のときと同じように、真ん中あたりの和が出やすいね。',
      '216通りあっても、サイコロCの目ごとに表を分ければ整理できるよ。',
    ],
    quiz: [{
      question: 'サイコロ3個を振ったとき、すべての場合は何通り？',
      options: three('18通り', '36通り', '216通り'),
      answer: 'c',
      hint: 'サイコロA・B・Cの目は、それぞれ6通りずつあるね。',
      explanation: '6×6×6＝216通りだよ。サイコロCの目ごとに、6×6＝36通りの表が6枚あると考えられるね。',
    }],
    relatedLessonIds: ['lesson-08'],
  },

  // ================================================================ CHAPTER 3：条件を変えて比べよう
  {
    id: 'theme-09',
    chapterId: 'chapter-03',
    number: 9,
    title: '赤玉と白玉、どちらが出やすい？',
    icon: '🔴',
    summary: '袋から玉を1個取り出して、色の出方を調べよう。',
    labName: '玉の取り出し実験（赤3個・白2個）',
    minutes: 3,
    question: '玉の色は赤と白の2種類だから、どちらも確率は1/2なのかな？',
    prediction: {
      question: '赤玉3個・白玉2個の袋から1個取り出すとき、どちらが出やすいと思う？',
      options: [
        { id: 'red', label: '赤玉の方が出やすい', mode: 'red' },
        { id: 'white', label: '白玉の方が出やすい', mode: 'white' },
        { id: 'same', label: 'どちらも同じ', mode: 'same' },
      ],
    },
    experiments: [{
      id: 'main',
      label: '赤3個・白2個から1個',
      preset: { labId: 'lab-ball', config: { ...BALL, draws: 1 }, distributionId: 'color', targetId: 'color-eq:red' },
      minimumTrials: 1,
      recommended: R100_1000,
      initialTab: 'bar',
      guides: [
        { at: 0, text: 'まずは「100回」取り出して、赤玉と白玉の割合を比べよう。' },
        { at: 100, text: '「1,000回」を追加しよう。' },
        { at: 1000, text: '「観察する結果」を「玉別」に変えて、赤①・赤②・赤③・白①・白②の割合を確かめよう。' },
      ],
    }],
    observe: [{ step: 0, targetId: 'color-eq:red' }, { step: 0, targetId: 'color-eq:white' }],
    checks: [{ step: 0, targetId: 'color-eq:red', expect: '3/5' }, { step: 0, targetId: 'color-eq:white', expect: '2/5' }, { step: 0, targetId: 'ball-eq:red-1', expect: '1/5' }, { step: 0, targetId: 'ball-eq:white-2', expect: '1/5' }],
    discoveries: [
      '同様に確からしいのは「赤・白」の2種類の色ではなく、5個の玉1つ1つだよ（どの玉も1/5）。',
      '赤玉は3個あるので、赤玉が出る確率は3/5、白玉は2/5になるね。',
    ],
    quiz: [{
      question: '赤玉4個・白玉2個なら、赤玉が出る確率は？',
      options: three('1/2', '2/3', '4/2'),
      answer: 'b',
      hint: '玉は全部で何個あって、そのうち赤玉は何個かな？',
      explanation: '玉は全部で6個、そのうち赤玉は4個なので、4/6＝2/3だよ。',
    }],
    relatedLessonIds: ['lesson-09'],
  },
  {
    id: 'theme-10',
    chapterId: 'chapter-03',
    number: 10,
    title: '玉を戻すと確率はどう変わる？',
    icon: '↩️',
    summary: '玉を戻す場合と戻さない場合を、並べて実験しよう。',
    labName: '玉の取り出し実験（比較：戻す・戻さない）',
    minutes: 5,
    question: '2個とも赤玉になる確率は、玉を戻す場合と戻さない場合でどちらが大きいのかな？',
    prediction: {
      question: '赤玉3個・白玉2個から2個取り出すとき、2個とも赤玉になりやすいのは？',
      options: [
        { id: 'with', label: '戻す場合', higher: 'A' },
        { id: 'without', label: '戻さない場合', higher: 'B' },
        { id: 'same', label: '同じ', higher: 'same' },
      ],
    },
    experiments: [{
      id: 'main',
      label: '戻す・戻さないの比較',
      preset: {
        labId: 'lab-ball', mode: 'comparison', comparisonType: 'replacement', config: { ...BALL, draws: 2 }, targetId: 'both:red',
      },
      minimumTrials: 1,
      recommended: R100_1000,
      guides: [
        { at: 0, text: 'まずは「両方100回」実験して、2個とも赤玉になる割合を比べよう。' },
        { at: 100, text: '「両方1,000回」を追加しよう。' },
        { at: 1000, text: '「観察する条件」を「2個が異なる色」に変えて、もう一度比べよう（同じ実験結果から集計し直すよ）。最後に、それぞれの「なぜ」で表を確かめよう。' },
      ],
    }],
    observe: [
      { step: 0, side: 0, targetId: 'both:red' }, { step: 0, side: 1, targetId: 'both:red' },
      { step: 0, side: 0, targetId: 'different' }, { step: 0, side: 1, targetId: 'different' },
    ],
    checks: [
      { step: 0, side: 0, targetId: 'both:red', expect: '9/25' }, { step: 0, side: 1, targetId: 'both:red', expect: '3/10' },
      { step: 0, side: 0, targetId: 'both:white', expect: '4/25' }, { step: 0, side: 1, targetId: 'both:white', expect: '1/10' },
      { step: 0, side: 0, targetId: 'same', expect: '13/25' }, { step: 0, side: 1, targetId: 'same', expect: '2/5' },
      { step: 0, side: 0, targetId: 'different', expect: '12/25' }, { step: 0, side: 1, targetId: 'different', expect: '3/5' },
    ],
    discoveries: [
      '2個とも赤玉になる確率は、戻す場合 9/25、戻さない場合 6/20＝3/10。戻す方が高いね。',
      '2個が異なる色になる確率は、戻す場合 12/25、戻さない場合 12/20＝3/5。こちらは戻さない方が高いよ。',
      '1個目を戻すかどうかで、2個目を取り出すときの袋の中身が変わるんだ。',
    ],
    quiz: [{
      question: '玉を戻さない場合、2個目を取り出すときの袋の中の玉の合計は？',
      options: three('1個少なくなる', '変わらない', '1個多くなる'),
      answer: 'a',
      hint: '1個目に取り出した玉は、袋に戻っているかな？',
      explanation: '戻さないので、2個目を取り出すときの袋の中は1個少ない4個になるよ。だから2個目の確率が変わるんだ。',
    }],
    relatedLessonIds: ['lesson-10'],
  },
  {
    id: 'theme-11',
    chapterId: 'chapter-03',
    number: 11,
    title: '同時に取り出すと確率は変わる？',
    icon: '✋',
    summary: '順番に取り出す場合と同時に取り出す場合を、順に実験しよう。',
    labName: '玉の取り出し実験（戻さない・同時）',
    minutes: 5,
    question: '順番に取り出す場合と、同時に取り出す場合では、2個とも赤玉になる確率は変わるのかな？',
    prediction: {
      question: '赤玉3個・白玉2個から2個取り出すとき、2個とも赤玉になりやすいのは？',
      options: [
        { id: 'order', label: '順番に取り出す方が高い' },
        { id: 'together', label: '同時に取り出す方が高い' },
        { id: 'same', label: '同じ' },
      ],
    },
    experiments: [
      {
        id: 'a',
        label: '条件A：戻さず順番に',
        preset: { labId: 'lab-ball', config: { ...BALL, draws: 2, method: 'without' }, distributionId: 'combo', targetId: 'both:red' },
        minimumTrials: 1,
        recommended: R100_1000,
        initialTab: 'bar',
        guides: [
          { at: 0, text: '条件A（戻さず順番に取り出す）で「100回」または「1,000回」実験しよう。結果はテーマの中に残るよ。' },
          { at: 100, text: '上の「条件B：同時に」を押して、同じくらいの回数だけ実験しよう。' },
        ],
      },
      {
        id: 'b',
        label: '条件B：同時に',
        preset: { labId: 'lab-ball', config: { ...BALL, draws: 2, method: 'simultaneous' }, distributionId: 'combo', targetId: 'both:red' },
        minimumTrials: 1,
        recommended: R100_1000,
        initialTab: 'bar',
        guides: [
          { at: 0, text: '条件B（同時に取り出す）で、条件Aと同じくらいの回数だけ実験しよう。' },
          { at: 100, text: '2つの条件の「2個とも赤」の割合を比べよう。「なぜこの確率になるの？」で、20通りの表と10通りの表も比べてみよう。' },
        ],
      },
    ],
    observe: [{ step: 0, targetId: 'both:red' }, { step: 1, targetId: 'both:red' }],
    checks: [{ step: 0, targetId: 'both:red', expect: '3/10' }, { step: 1, targetId: 'both:red', expect: '3/10' }],
    discoveries: [
      '戻さず順番に取り出す場合は20通りのうち6通り、同時に取り出す場合は10通りのうち3通りで、どちらも確率は3/10だよ。',
      '順番を区別しないと、すべての場合の数も、条件に合う場合の数も、ちょうど半分になるね。',
      'そのため、今回のように順番に関係しない条件では、確率は等しくなるんだ。',
    ],
    quiz: [{
      question: 'すべての場合の数が半分になったから、確率も必ず半分になる？',
      options: three('必ず半分になる', 'ならない。分子と分母がともに半分になるため', '必ず2倍になる'),
      answer: 'b',
      hint: '確率は「条件に合う場合の数 ÷ すべての場合の数」だね。分子はどうなったかな？',
      explanation: '同時に取り出すと、分母（20→10）も分子（6→3）も半分になるので、確率 6/20＝3/10 と 3/10 は同じだよ。',
    }],
    relatedLessonIds: ['lesson-05'],
  },
  {
    id: 'theme-12',
    chapterId: 'chapter-03',
    number: 12,
    title: 'くじは先に引く方が有利？',
    icon: '🎫',
    summary: '2人が順番にくじを引いて、当たりの割合を比べよう。',
    labName: 'くじ引き実験（5本中当たり2本・2人）',
    minutes: 4,
    question: '当たりくじがなくなる前に、先に引いた方が当たりやすいのかな？',
    prediction: {
      question: '当たりやすいのは、何番目に引く人だと思う？',
      options: [
        { id: 'first', label: '1番目の人（Aさん）' },
        { id: 'second', label: '2番目の人（Bさん）' },
        { id: 'same', label: 'どちらも同じ' },
      ],
    },
    experiments: [{
      id: 'main',
      label: 'くじ5本・当たり2本・2人',
      preset: { labId: 'lab-lottery', config: { total: 5, wins: 2, people: 2 }, distributionId: 'wins', targetId: 'person-win:0' },
      minimumTrials: 1,
      recommended: R100_1000,
      initialTab: 'group-order',
      guides: [
        { at: 0, text: 'まずは「100回」実験して、「引く順番ごとの当たり」でAさん・Bさんの当たりの割合を比べよう。' },
        { at: 100, text: '「1,000回」を追加して、2人の折れ線グラフを観察しよう。' },
        { at: 1000, text: '「なぜこの確率になるの？」で、Aさん・Bさんが当たる場合を表で確かめよう（観察する条件を「Bさんが当たる」にもしてみよう）。' },
      ],
    }],
    observe: [{ step: 0, targetId: 'person-win:0' }, { step: 0, targetId: 'person-win:1' }],
    checks: [{ step: 0, targetId: 'person-win:0', expect: '2/5' }, { step: 0, targetId: 'person-win:1', expect: '2/5' }, { step: 0, targetId: 'all-win', expect: '1/10' }],
    discoveries: [
      'Aさんが当たる確率は2/5、Bさんが当たる確率も 8/20＝2/5。前の人の結果を知らない段階では、どの順番でも当たる確率は同じだよ。',
      'ただし、Aさんの結果を知った後では、残っているくじの当たりの割合が変わるよ。Aさんが当たり → 残り4本中1本、Aさんがはずれ → 残り4本中2本。',
    ],
    quiz: [{
      question: '誰が当たりを引いたか分からない状態では、先に引く方が必ず有利？',
      options: three('先に引く方が必ず有利', 'どちらも当たる確率は同じ', '後に引く方が必ず有利'),
      answer: 'b',
      hint: '「引く順番ごとの当たり」の割合と、理論上の確率を比べてみよう。',
      explanation: 'Aさんも Bさんも、当たる確率は2/5で同じだよ。前の人の結果を知らなければ、引く順番で有利・不利はないんだ。',
    }],
    relatedLessonIds: ['lesson-08'],
  },
  {
    id: 'theme-13',
    chapterId: 'chapter-03',
    number: 13,
    title: '2人と3人、どちらがあいこになりやすい？',
    icon: '✊',
    summary: '2人と3人のじゃんけんを、並べて実験しよう。',
    labName: 'じゃんけん実験（比較：2人・3人）',
    minutes: 4,
    question: '3人でじゃんけんすると、2人の場合よりもあいこが多くなるのかな？',
    prediction: {
      question: 'あいこになりやすいのは？',
      options: [
        { id: 'two', label: '2人の方が多い', higher: 'A' },
        { id: 'three', label: '3人の方が多い', higher: 'B' },
        { id: 'same', label: '同じ', higher: 'same' },
      ],
    },
    experiments: [{
      id: 'main',
      label: '2人・3人の比較',
      preset: { labId: 'lab-janken', mode: 'comparison', comparisonType: 'players', config: { players: 2 }, targetId: 'draw' },
      minimumTrials: 1,
      recommended: R100_1000,
      guides: [
        { at: 0, text: 'まずは「両方100回」実験して、あいこの割合を比べよう。' },
        { at: 100, text: '「両方1,000回」を追加しよう。' },
        { at: 1000, text: '3人の「なぜ」で、あいこになる場合（全員同じ手・全員異なる手）を樹形図で確かめよう。' },
      ],
    }],
    observe: [{ step: 0, side: 0, targetId: 'draw' }, { step: 0, side: 1, targetId: 'draw' }],
    checks: [{ step: 0, side: 0, targetId: 'draw', expect: '1/3' }, { step: 0, side: 1, targetId: 'draw', expect: '1/3' }, { step: 0, side: 1, targetId: 'all-diff', expect: '2/9' }],
    discoveries: [
      '2人のじゃんけんのあいこは 3/9＝1/3。',
      '3人のじゃんけんでは、全員が同じ手（3通り）のほかに、全員が異なる手（6通り）でもあいこになるよ。9/27＝1/3。',
      '各人が3種類の手を同じ確率で、互いに関係なく出すと考えると、2人も3人もあいこの確率は1/3になるんだ。',
    ],
    quiz: [{
      question: '3人のじゃんけんで、全員が異なる手を出した場合は？',
      options: three('あいこ', '1人が勝つ', '2人が勝つ'),
      answer: 'a',
      hint: 'グー・チョキ・パーが全部出ると、どの手が勝つと決められるかな？',
      explanation: 'グー・チョキ・パーがすべて出ると、勝つ手が決まらないので、あいこになるよ。',
    }],
    relatedLessonIds: ['lesson-08'],
  },
  {
    id: 'theme-14',
    chapterId: 'chapter-03',
    number: 14,
    title: '3種類の色なら確率は1/3ずつ？',
    icon: '🎯',
    summary: '色の区画数が違うルーレットを回して、色の出方を調べよう。',
    labName: 'ルーレット実験（赤3・青2・黄1）',
    minutes: 3,
    question: '赤・青・黄の3種類の色があるから、どの色も確率は1/3なのかな？',
    prediction: {
      question: '赤3区画・青2区画・黄1区画のルーレットで、最も出やすい色は？',
      options: [
        { id: 'red', label: '赤が最も出やすい', mode: 'red' },
        { id: 'blue', label: '青が最も出やすい', mode: 'blue' },
        { id: 'yellow', label: '黄が最も出やすい', mode: 'yellow' },
        { id: 'same', label: 'すべて同じ', mode: 'same' },
      ],
    },
    experiments: [{
      id: 'main',
      label: 'ルーレット1台（赤3・青2・黄1）',
      preset: { labId: 'lab-roulette', config: { wheels: 1, kind: 'color', a: ROULETTE_COLOR }, distributionId: 'color', targetId: 'color-eq:red' },
      minimumTrials: 1,
      recommended: R100_1000,
      initialTab: 'bar',
      guides: [
        { at: 0, text: 'まずは「100回」ルーレットを回して、色別の割合を比べよう。' },
        { at: 100, text: '「1,000回」を追加しよう。' },
        { at: 1000, text: '「観察する結果」を「区画別」に変えて、6つの区画それぞれの割合を確かめよう。' },
      ],
    }],
    observe: [{ step: 0, targetId: 'color-eq:red' }, { step: 0, targetId: 'color-eq:blue' }, { step: 0, targetId: 'color-eq:yellow' }],
    checks: [
      { step: 0, targetId: 'color-eq:red', expect: '1/2' }, { step: 0, targetId: 'color-eq:blue', expect: '1/3' }, { step: 0, targetId: 'color-eq:yellow', expect: '1/6' },
      { step: 0, targetId: 'sector-eq:a1', expect: '1/6' }, { step: 0, targetId: 'sector-eq:a6', expect: '1/6' },
    ],
    discoveries: [
      '6つの区画は同じ大きさなので、どの区画に止まる確率も1/6だよ。',
      '色の種類の数ではなく、それぞれの色が占める区画の数で確率が決まるね（赤 3/6＝1/2、青 2/6＝1/3、黄 1/6）。',
    ],
    quiz: [{
      question: '6等分されたルーレットで、青が4区画なら青が出る確率は？',
      options: three('1/3', '2/3', '4/2'),
      answer: 'b',
      hint: '区画は全部で6つ、そのうち青はいくつかな？',
      explanation: '6区画のうち4区画が青なので、4/6＝2/3だよ。',
    }],
    relatedLessonIds: ['lesson-09'],
  },

  // ================================================================ CHAPTER 4：確率を使いこなそう
  {
    id: 'theme-15',
    chapterId: 'chapter-04',
    number: 15,
    title: '絶対に起こらない？ 必ず起こる？',
    icon: '0️⃣',
    summary: '当たりの本数を変えて、くじ引きを繰り返そう。',
    labName: 'くじ引き実験（5本・2人。当たり0本・5本）',
    minutes: 4,
    question: '実験を何度も繰り返せば、どんな結果でも起こるのかな？',
    prediction: {
      question: '当たりくじが1本もない状態で、1,000回くじ引きをすると当たりが出る？',
      options: [{ id: 'yes', label: '出ることがある' }, { id: 'no', label: '絶対に出ない' }],
    },
    experiments: [
      {
        id: 'a',
        label: '条件A：当たり0本',
        preset: { labId: 'lab-lottery', config: { total: 5, wins: 0, people: 2 }, distributionId: 'wins', targetId: 'some-win' },
        minimumTrials: 1,
        recommended: R100_1000,
        initialTab: 'table',
        guides: [
          { at: 0, text: '条件A（当たり0本）で「100回」「1,000回」と実験しよう。' },
          { at: 100, text: '当たりは出たかな？ 次は上の「条件B：当たり5本」を押して実験しよう。' },
        ],
      },
      {
        id: 'b',
        label: '条件B：当たり5本',
        preset: { labId: 'lab-lottery', config: { total: 5, wins: 5, people: 2 }, distributionId: 'wins', targetId: 'some-win' },
        minimumTrials: 1,
        recommended: R100_1000,
        initialTab: 'table',
        guides: [
          { at: 0, text: '条件B（5本すべて当たり）で実験しよう。' },
          { at: 100, text: '毎回、全員が当たったかな？ 度数表で確かめよう。' },
        ],
      },
    ],
    observe: [{ step: 0, targetId: 'some-win' }, { step: 1, targetId: 'some-win' }],
    checks: [{ step: 0, targetId: 'some-win', expect: '0' }, { step: 1, targetId: 'some-win', expect: '1' }, { step: 1, targetId: 'all-win', expect: '1' }],
    discoveries: [
      '起こる場合が1つもなければ、確率は0。当たりが0本なら、何回くじを引いても当たりは出ないよ。',
      'すべての場合で起こるなら、確率は1。当たりが5本なら、必ず全員が当たるね。',
      'ただし、実験で一度も起こらなかったことと、理論上絶対に起こらないこと（確率0）は違うよ。',
    ],
    quiz: [{
      question: 'サイコロを6回振って6が一度も出なかった。6が出る理論上の確率は0？',
      options: three('0になる', '違う。1/6', '1になる'),
      answer: 'b',
      hint: '実験で起こらなかったことと、起こる場合がないことは同じかな？',
      explanation: '6の目が出る場合はあるので、理論上の確率は1/6だよ。実験でたまたま出なかっただけなんだ。',
    }],
    relatedLessonIds: ['lesson-11'],
  },
  {
    id: 'theme-16',
    chapterId: 'chapter-04',
    number: 16,
    title: '少なくとも1枚は表が出る？',
    icon: '🔄',
    summary: 'コイン4枚で「少なくとも1枚が表」になる割合を調べよう。',
    labName: 'コイン実験（4枚）',
    minutes: 4,
    question: '4枚のコインを投げたとき、少なくとも1枚が表になる確率はどのくらい高いのかな？',
    prediction: {
      question: '少なくとも1枚が表になる割合は、どのくらいだと思う？',
      options: [
        { id: '25', label: '約25％' }, { id: '50', label: '約50％' }, { id: '75', label: '約75％' }, { id: '90', label: '90％より高い' },
      ],
    },
    experiments: [{
      id: 'main',
      label: 'コイン4枚',
      preset: { labId: 'lab-coin', config: { coinCount: 4 }, distributionId: 'heads', targetId: 'heads-gte1' },
      minimumTrials: 1,
      recommended: R100_1000,
      initialTab: 'line',
      guides: [
        { at: 0, text: 'まずは「100回」実験して、少なくとも1枚が表になる割合を確かめよう。' },
        { at: 100, text: '「1,000回」を追加しよう。棒グラフで、表が0枚の場合に注目してみよう。' },
        { at: 1000, text: '「なぜこの確率になるの？」で、直接数える方法と「反対の場合を使う」を比べよう。' },
      ],
    }],
    observe: [{ step: 0, targetId: 'heads-gte1' }, { step: 0, targetId: 'heads-eq:0' }],
    checks: [{ step: 0, targetId: 'heads-gte1', expect: '15/16' }, { step: 0, targetId: 'heads-eq:0', expect: '1/16' }],
    discoveries: [
      'コイン4枚の結果16通りのうち、少なくとも1枚が表になるのは15通り。反対の場合（4枚とも裏）は1通りだけだよ。',
      '求める確率は 1 − 1/16 ＝ 15/16。15通りを直接数えるより、反対の場合の1通りを数える方が効率的だね。',
    ],
    quiz: [{
      question: '「少なくとも1枚が表」になる場合の反対は？',
      options: three('4枚とも表', '4枚とも裏', '表がちょうど1枚'),
      answer: 'b',
      hint: '「少なくとも1枚が表」にならないのは、表が何枚のときかな？',
      explanation: '表が1枚もない、つまり4枚とも裏になる場合が反対の場合だよ。',
    }],
    relatedLessonIds: ['lesson-12'],
  },
  {
    id: 'theme-17',
    chapterId: 'chapter-04',
    number: 17,
    title: 'サイコロ3個で少なくとも1個が6になる確率',
    icon: '🎲',
    summary: 'サイコロ3個で「少なくとも1個が6」になる割合を調べよう。',
    labName: 'サイコロ実験（3個）',
    minutes: 4,
    question: '3個のサイコロを振ったとき、少なくとも1個が6になる確率は1/2より大きいのかな？',
    prediction: {
      question: '少なくとも1個が6になる確率は、1/2と比べてどうだと思う？',
      options: three('1/2より小さい', '1/2と同じ', '1/2より大きい'),
    },
    experiments: [{
      id: 'main',
      label: 'サイコロ3個',
      preset: { labId: 'lab-dice', config: { diceCount: 3 }, distributionId: 'sixes', targetId: 'some-six' },
      minimumTrials: 1,
      recommended: R100_1000,
      initialTab: 'bar',
      guides: [
        { at: 0, text: 'まずは「100回」実験して、少なくとも1個が6になる割合を確かめよう。' },
        { at: 100, text: '「1,000回」を追加しよう。6が1個も出なかった割合（6の目が0個）も見てみよう。' },
        { at: 1000, text: '「なぜこの確率になるの？」の「反対の場合を使う」で、6枚の表の中の反対の場合を確かめよう。' },
      ],
    }],
    observe: [{ step: 0, targetId: 'some-six' }, { step: 0, targetId: 'six-eq:0' }],
    checks: [{ step: 0, targetId: 'some-six', expect: '91/216' }, { step: 0, targetId: 'six-eq:0', expect: '125/216' }],
    discoveries: [
      'すべての場合は 6×6×6＝216通り。3個とも6以外になるのは 5×5×5＝125通りだよ。',
      '少なくとも1個が6になるのは 216−125＝91通り。確率は91/216（約42.1％）で、1/2より小さいね。',
      '6が2個・3個出る場合も「少なくとも1個」に含まれるよ。多くの場合を直接数えるより、反対の場合を使うと効率的だね。',
    ],
    quiz: [{
      question: '「少なくとも1個が6」の反対の場合を数えるとき、各サイコロには何通りの目がある？',
      options: three('1通り', '5通り', '6通り'),
      answer: 'b',
      hint: '反対の場合は「3個とも6以外」だね。6以外の目はいくつあるかな？',
      explanation: '6以外の目は1〜5の5通り。だから反対の場合は 5×5×5＝125通りになるよ。',
    }],
    relatedLessonIds: ['lesson-12'],
  },
  {
    id: 'theme-18',
    chapterId: 'chapter-04',
    number: 18,
    title: '同じ数字の区画があるルーレット',
    icon: '🔢',
    summary: '同じ数字の区画がある2台のルーレットで、数字の和を調べよう。',
    labName: 'ルーレット実験（2台・数字）',
    minutes: 5,
    question: '同じ数字が書かれた区画がいくつもあるとき、どのように場合の数を数えればよいのかな？',
    prediction: {
      question: 'ルーレットA（1・1・2・3）とB（1・2・2）を回すとき、最も出やすい和は？',
      options: [
        ...[2, 3, 4, 5].map((n) => ({ id: String(n), label: String(n), mode: String(n) })),
        { id: 'same', label: 'どれも同じくらい', mode: 'same' },
      ],
    },
    experiments: [{
      id: 'main',
      label: 'ルーレットA（1・1・2・3）とB（1・2・2）',
      preset: {
        labId: 'lab-roulette', config: { wheels: 2, kind: 'number', a: [1, 1, 2, 3], b: [1, 2, 2] }, distributionId: 'sum', targetId: 'sum-eq:3',
      },
      minimumTrials: 1,
      recommended: R100_1000,
      initialTab: 'bar',
      guides: [
        { at: 0, text: 'まずは「100回」実験して、数字の和の分布を観察しよう。' },
        { at: 100, text: '「1,000回」を追加しよう。和が3になる割合を確かめよう。' },
        { at: 1000, text: '「なぜこの確率になるの？」で、区画番号の付いた4×3の表を確かめよう。' },
      ],
    }],
    observe: [2, 3, 4, 5].map((n) => ({ step: 0, targetId: `sum-eq:${n}` })),
    checks: [
      { step: 0, targetId: 'sum-eq:2', expect: '1/6' }, { step: 0, targetId: 'sum-eq:3', expect: '5/12' },
      { step: 0, targetId: 'sum-eq:4', expect: '1/4' }, { step: 0, targetId: 'sum-eq:5', expect: '1/6' },
    ],
    discoveries: [
      '区画は全部で 4×3＝12通り。和が3になるのは5通り（5/12）で最も多いよ。',
      '同じ数字が書かれていても、異なる区画は別々の場合として考えるよ。数字の種類だけで重複を取り除くと、正しい確率を求められないんだ。',
      'サイコロ・玉・くじ・ルーレットに共通する考え方は「同様に確からしい場合を正しく数えること」だよ。',
    ],
    quiz: [{
      question: 'ルーレットAには1の区画が2つ、Bには2の区画が2つある。Aが1、Bが2になる場合は何通り？',
      options: three('1通り', '2通り', '4通り'),
      answer: 'c',
      hint: 'Aの1の区画（①・②）と、Bの2の区画（②・③）の組を全部数えよう。',
      explanation: 'Aの1の区画が2つ、Bの2の区画が2つなので、2×2＝4通りだよ。',
    }],
    relatedLessonIds: ['lesson-09'],
  },
]);

export function getTheme(id) {
  return THEMES.find((t) => t.id === id) ?? null;
}

export function nextTheme(id) {
  const i = THEMES.findIndex((t) => t.id === id);
  return i >= 0 ? THEMES[i + 1] ?? null : null;
}

export function themeCode(theme) {
  return `THEME ${String(theme.number).padStart(2, '0')}`;
}

/** 追加の目安の文（例：100回 → 1,000回を追加（累計1,100回）） */
export function recommendedText(recommended, comparison = false) {
  if (!recommended?.length) return '';
  let total = 0;
  const parts = recommended.map((r) => {
    const n = typeof r === 'number' ? r : r.n;
    const times = typeof r === 'number' ? 1 : r.times;
    total += n * times;
    const label = `${comparison ? '両方' : ''}${n.toLocaleString('ja-JP')}回`;
    return times > 1 ? `${label}ずつ${times}回` : label;
  });
  return `おすすめ：${parts.join(' → ')}を追加（累計${total.toLocaleString('ja-JP')}回${comparison ? 'ずつ' : ''}）`;
}
