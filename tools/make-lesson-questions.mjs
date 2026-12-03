/**
 * 第4段階：レッスン専用の問題（data/lesson-questions.json）を作るスクリプト（開発用）。
 * 通常のトレーニングと同じ組み立て処理（buildTreeQuestion・buildTableQuestion・buildExperimentQuestion など）に、
 * 題材・条件をはっきり指定して作る。乱数のシードは固定なので、何度実行しても同じ内容になる。
 * レッスン専用の問題は、通常のトレーニングの出題候補には入れない（別のファイルに書き出し、別に読み込む）。
 *
 *   node tools/make-lesson-questions.mjs
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRng } from '../js/utils/random.js';
import { STEP_TYPES } from '../js/config.js';
import { buildTreeQuestion } from '../js/generators/tree-config-generator.js';
import { buildTableQuestion } from '../js/generators/table-config-generator.js';
import { buildExperimentQuestion } from '../js/generators/probability-generator.js';
import { coinQuestion } from '../js/generators/templates/coin.js';
import { drawQuestion } from '../js/generators/templates/draw.js';
import { validateQuestion } from '../js/core/question-validator.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COLORS = ['#EF4444', '#2563EB', '#16A34A', '#A855F7', '#EA580C', '#0891B2'];
const DIGIT = '#0F766E';
const P = 'probability';
const v = (operation, comparison, value) => (value === undefined ? { operation, comparison } : { operation, comparison, value });
const count = (item, comparison, value) => ({ operation: 'countItem', item, comparison, value });
const at = (index, value) => ({ operation: 'itemAt', index, comparison: 'equal', value });

/** 項目（ID・表示ラベル・色） */
const named = (pairs, offset = 0) => pairs.map(([id, label], i) => ({ id, label, color: COLORS[(i + offset) % COLORS.length] }));
const letters = (list) => list.map((x, i) => ({ id: x, label: x, color: COLORS[i % COLORS.length] }));
const digits = (list) => list.map((d) => ({ id: String(d), label: String(d), value: d, color: DIGIT }));
const DICE = [1, 2, 3, 4, 5, 6];
const dieItems = () => DICE.map((f) => ({ id: String(f), label: String(f), value: f, color: DIGIT }));

const BREADS = named([['bread', '食パン'], ['croissant', 'クロワッサン']]);
const DRINKS3 = named([['milk', '牛乳'], ['juice', 'ジュース'], ['tea', 'お茶']], 2);
const TOPS = named([['shirt', 'Tシャツ'], ['parka', 'パーカー'], ['sweater', 'セーター']]);
const BOTTOMS = named([['jeans', 'ジーンズ'], ['shorts', '短パン']], 3);

const countHints = (what) => [
  { text: '樹形図の右はしにある結果を、すべて数えよう。' },
  { text: `${what}ごとに分けて数え、たし合わせよう。` },
];
const tableCountHints = [{ text: '表のマスを数えよう。' }, { text: '行の数 × 列の数 で求めることもできるね。' }];

// ---------------------------------------------------------------- LESSON 01
function menuTree({ difficulty, rng, groups, labels, question, joiner = '・' }) {
  const items = [...groups[0], ...groups[1]];
  return buildTreeQuestion({
    difficulty, rng, items, depth: 2, levelLabels: labels,
    choicesByLevel: groups.map((g) => g.map((i) => i.id)),
    allowReuse: false, resultJoiner: joiner,
    text: {
      question,
      outcomeNoun: '選び方',
      explanation: `${labels[0]}${groups[0].length}種類のそれぞれについて、${labels[1]}が${groups[1].length}種類ずつあるので、${groups[0].length}×${groups[1].length}＝${groups[0].length * groups[1].length}（通り）です。`,
      build: {
        instruction: '樹形図の空欄（？）をタップして、入るものを選ぼう。',
        hints: [
          { text: `${labels[0]}を選んだあと、そこから選べる${labels[1]}へ枝をのばすよ。` },
          { text: `どの${labels[0]}からも、${labels[1]}が${groups[1].length}種類ずつ選べるね。` },
        ],
      },
      count: { instruction: '選び方は全部で何通りあるかな？', hints: countHints(labels[0]) },
    },
  });
}

// ---------------------------------------------------------------- 並べ方（カード・数字）
function cardTree({ difficulty, rng, items, labels, question, noun = '並べ方' }) {
  const ids = items.map((i) => i.id);
  return buildTreeQuestion({
    difficulty, rng, items, depth: 2, levelLabels: labels, choicesByLevel: [ids, ids], allowReuse: false, resultJoiner: '',
    text: {
      question,
      outcomeNoun: noun,
      explanation: `${labels[0]}は${ids.length}通り、${labels[1]}は${labels[0]}で使ったもの以外の${ids.length - 1}通りなので、${ids.length}×${ids.length - 1}＝${ids.length * (ids.length - 1)}（通り）です。`,
      build: {
        instruction: difficulty === 1 ? '樹形図の空欄（？）をタップして、入るものを選ぼう。' : '「＋」をタップして枝を追加し、樹形図を完成させよう。',
        hints: [
          { text: '同じカードは1枚しかないので、1本の枝に同じカードは1回しか出てこないよ。' },
          { text: `${labels[0]}が${items[0].label}のとき、${labels[1]}は${items.slice(1).map((i) => i.label).join('、')}だね。` },
          { text: `${labels[0]}が${items[0].label}の枝はこうなるよ。`, highlightPaths: ids.slice(1).map((x) => [ids[0], x]) },
        ],
      },
      count: { instruction: `${noun}は全部で何通りあるかな？`, hints: countHints(labels[0]) },
    },
  });
}

// ---------------------------------------------------------------- 表（組み合わせ・役割）
function peopleTable({
  difficulty, rng, people, rowTitle, columnTitle, orderMatters = true, question, noun = '選び方', explanation,
}) {
  const items = letters(people);
  const q = buildTableQuestion({
    difficulty, rng, items, rows: people.slice(), columns: people.slice(), rowTitle, columnTitle, cornerLabel: '',
    cellOperation: 'pair', pairJoiner: '', invalidCellPolicy: 'diagonal', orderMatters, allowFill: false,
    text: {
      question, outcomeNoun: noun, explanation,
      mark: {
        instruction: `${noun}を表すマスをすべてタップして選ぼう。`,
        hints: orderMatters
          ? [{ text: '同じ人が2つの役割をすることはできないよ。' }, { text: '左上から右下へのななめのマスは、同じ人どうしだね。' }]
          : [{ text: '選ぶ順番は関係ないので、ABとBAは同じ組み合わせだよ。' }, { text: '同じ組み合わせのマスは、どちらか一方だけを選ぼう。' }],
      },
      count: { instruction: `${noun}は全部で何通りあるかな？`, hints: [{ text: '選んだマスの数を数えよう。' }, { text: '1行ずつ数えて、たし合わせよう。' }] },
    },
  });
  return q;
}

function stripFill(q) {
  delete q.tableConfig.blankCells;
  delete q.tableConfig.fillInput;
  q.steps = q.steps.filter((s) => s.type !== STEP_TYPES.FILL_TABLE);
  return q;
}

// ---------------------------------------------------------------- サイコロ
function dieTree({ difficulty, rng, cond, extreme = false }) {
  return buildExperimentQuestion({
    type: 'tree', difficulty, rng, learningContent: P, items: dieItems(),
    levels: [{ label: '出る目', choices: DICE.map(String) }],
    allowReuse: true, extreme, condition: cond.condition, cond,
    noun: '目の出方',
    setup: '1個のサイコロを1回投げます。',
    note: 'ただし、どの目が出ることも同様に確からしいものとします。',
    totalExplanation: (total) => `目の出方は1〜6の${total}通りです。`,
  });
}

function diceTable({ difficulty, rng, cond, cellOperation = 'sum', extreme = false, complement }) {
  return buildExperimentQuestion({
    type: 'table', difficulty, rng, learningContent: P, items: [],
    levels: [{ label: '大きいサイコロ', choices: DICE.slice() }, { label: '小さいサイコロ', choices: DICE.slice() }],
    allowReuse: true, extreme, condition: cond.condition, cond, complement,
    noun: '目の出方',
    setup: '大小2個のサイコロを同時に投げます。',
    note: 'ただし、どの目が出ることも同様に確からしいものとします。',
    table: { rowTitle: '大きいサイコロ', columnTitle: '小さいサイコロ', cornerLabel: '', cellOperation, allowFill: false },
    totalExplanation: (total) => `目の出方は、6×6＝${total}（通り）です。`,
  });
}

const coin3 = { setup: '1枚のコインを3回続けて投げます。', levels: ['1回目', '2回目', '3回目'] };

// ---------------------------------------------------------------- 問題の一覧
const specs = [
  // LESSON 01 樹形図って何だろう？（パン2種類・飲み物3種類 → 6通り）
  ['lesson-01-menu', 'menu', 'menu-choice', (rng) => {
    const q = menuTree({
      difficulty: 1, rng, groups: [BREADS, DRINKS3], labels: ['パン', '飲み物'],
      question: '食パン・クロワッサンの2種類のパンと、牛乳・ジュース・お茶の3種類の飲み物から、それぞれ1つずつ選びます。選び方は全部で何通りありますか。',
    });
    // 樹形図の一部を完成させた状態から始める（クロワッサンの飲み物の2つが空欄）
    q.treeConfig.initialTree = [
      { itemId: 'bread', fixed: true, children: [{ itemId: 'milk', fixed: true }, { itemId: 'juice', fixed: true }, { itemId: 'tea', fixed: true }] },
      { itemId: 'croissant', fixed: true, children: [{ itemId: 'milk', fixed: true }, { itemId: null, fixed: false }, { itemId: null, fixed: false }] },
    ];
    return q;
  }],
  ['lesson-01-practice', 'menu', 'menu-choice', (rng) => menuTree({
    difficulty: 1, rng, labels: ['お菓子', '飲み物'],
    groups: [named([['cookie', 'クッキー'], ['senbei', 'せんべい'], ['choco', 'チョコ']]), named([['milk', '牛乳'], ['tea', 'お茶']], 3)],
    question: 'クッキー・せんべい・チョコの3種類のお菓子と、牛乳・お茶の2種類の飲み物から、それぞれ1つずつ選びます。選び方は全部で何通りありますか。',
  })],

  // LESSON 02 樹形図を作ってみよう！（A・B・Cから2枚 → 6通り、1〜4で2けた → 12通り）
  ['lesson-02-cards', 'permutation', 'card-permutation', (rng) => {
    const q = cardTree({
      difficulty: 2, rng, items: letters(['A', 'B', 'C']), labels: ['1枚目', '2枚目'],
      question: 'A・B・Cの3枚のカードから2枚を取り出して、横一列に並べます。並べ方は全部で何通りありますか。',
    });
    q.treeConfig.initialTree = []; // スタートだけの状態から作る
    q.steps[0].instruction = 'スタートの右の「＋」から、樹形図を作ろう。';
    return q;
  }],
  ['lesson-02-practice', 'number', 'number-making', (rng) => cardTree({
    difficulty: 2, rng, items: digits([1, 2, 3, 4]), labels: ['十の位', '一の位'], noun: '整数',
    question: '1・2・3・4の4枚の数字カードから2枚を使って、2けたの整数を作ります。2けたの整数は全部で何通りできますか。',
  })],

  // LESSON 03 表を使って整理しよう！（上着3種類・ズボン2種類 → 6通り）
  ['lesson-03-clothes', 'menu', 'menu-choice', (rng) => buildTableQuestion({
    difficulty: 1, rng, items: [...TOPS, ...BOTTOMS], rows: TOPS.map((i) => i.id), columns: BOTTOMS.map((i) => i.id),
    rowTitle: '上着', columnTitle: 'ズボン', cornerLabel: '', cellOperation: 'pair', pairJoiner: '・',
    text: {
      question: 'Tシャツ・パーカー・セーターの3種類の上着と、ジーンズ・短パンの2種類のズボンから、それぞれ1つずつ選びます。選び方は全部で何通りありますか。',
      outcomeNoun: '選び方',
      explanation: '上着3種類のそれぞれについて、ズボンが2種類ずつあるので、3×2＝6（通り）です。',
      fill: {
        instruction: '表の空欄をタップして、上着とズボンの組み合わせを入れよう。',
        hints: [{ text: '行（たて）が上着、列（横）がズボンを表しているよ。' }, { text: '行の見出しと列の見出しを、そのまま組み合わせよう。' }],
      },
      count: { instruction: '選び方は全部で何通りあるかな？', hints: tableCountHints },
    },
  })],
  ['lesson-03-tree', 'menu', 'menu-choice', (rng) => menuTree({
    difficulty: 2, rng, groups: [TOPS, BOTTOMS], labels: ['上着', 'ズボン'],
    question: 'Tシャツ・パーカー・セーターの3種類の上着と、ジーンズ・短パンの2種類のズボンから、それぞれ1つずつ選びます。選び方は全部で何通りありますか。',
  })],
  ['lesson-03-select', 'menu', 'menu-choice', (rng) => {
    // 指定した組み合わせのマスを選ぶ体験（マスの中は表示しない）
    const condition = {
      logic: 'or',
      conditions: [
        { logic: 'and', conditions: [at(0, 'parka'), at(1, 'jeans')] },
        { logic: 'and', conditions: [at(0, 'sweater'), at(1, 'shorts')] },
        { logic: 'and', conditions: [at(0, 'shirt'), at(1, 'shorts')] },
      ],
    };
    return buildTableQuestion({
      difficulty: 3, rng, items: [...TOPS, ...BOTTOMS], rows: TOPS.map((i) => i.id), columns: BOTTOMS.map((i) => i.id),
      rowTitle: '上着', columnTitle: 'ズボン', cornerLabel: '', cellOperation: 'pair', pairJoiner: '・', condition,
      text: {
        question: '上着とズボンの組み合わせを、表のマスで探します。',
        outcomeNoun: '選び方', explanation: '行と列が交わるマスが、1つの組み合わせを表します。',
        select: { instruction: '指定された組み合わせのマスを選ぼう。', hints: [{ text: '行の見出しで上着を、列の見出しでズボンを探そう。' }, { text: '行と列が交わるマスだよ。' }] },
        count: { instruction: '選んだマスは何個あるかな？', hints: [{ text: '選んだマスを数えよう。' }, { text: '3個選んだね。' }] },
      },
    });
  }],
  ['lesson-03-practice', 'menu', 'menu-choice', (rng) => {
    const breads = named([['bread', '食パン'], ['melon', 'メロンパン'], ['croissant', 'クロワッサン']]);
    return buildTableQuestion({
      difficulty: 1, rng, items: [...breads, ...DRINKS3], rows: breads.map((i) => i.id), columns: DRINKS3.map((i) => i.id),
      rowTitle: 'パン', columnTitle: '飲み物', cornerLabel: '', cellOperation: 'pair', pairJoiner: '・',
      text: {
        question: '食パン・メロンパン・クロワッサンの3種類のパンと、牛乳・ジュース・お茶の3種類の飲み物から、それぞれ1つずつ選びます。表を完成させて、選び方が全部で何通りあるか求めなさい。',
        outcomeNoun: '選び方',
        explanation: 'パン3種類のそれぞれについて、飲み物が3種類ずつあるので、3×3＝9（通り）です。',
        fill: {
          instruction: '表の空欄をタップして、パンと飲み物の組み合わせを入れよう。',
          hints: [{ text: '行（たて）がパン、列（横）が飲み物を表しているよ。' }, { text: '行の見出しと列の見出しを、そのまま組み合わせよう。' }],
        },
        count: { instruction: '選び方は全部で何通りあるかな？', hints: tableCountHints },
      },
    });
  }],

  // LESSON 04 もれなく、重なりなく調べよう！（A・B・Cから2枚 → 6通り、4人から委員長・副委員長 → 12通り）
  ['lesson-04-cards', 'permutation', 'card-permutation', (rng) => {
    const q = cardTree({
      difficulty: 2, rng, items: letters(['A', 'B', 'C']), labels: ['1枚目', '2枚目'],
      question: 'A・B・Cの3枚のカードから2枚を取り出して、横一列に並べます。並べ方は全部で何通りありますか。',
    });
    q.treeConfig.initialTree = [];
    return q;
  }],
  ['lesson-04-table', 'permutation', 'card-permutation', (rng) => {
    const q = peopleTable({
      difficulty: 2, rng, people: ['A', 'B', 'C'], rowTitle: '1枚目', columnTitle: '2枚目', noun: '並べ方',
      question: 'A・B・Cの3枚のカードから2枚を取り出して、横一列に並べます。表を使って、並べ方を調べよう。',
      explanation: 'AA・BB・CCのように同じカードを2回使う並べ方はないので、3×3＝9から3を引いて6通りです。',
    });
    q.tableConfig.showInvalidCells = false; // ×は自分で判断する（「対角線に×」を使える）
    return q;
  }],
  ['lesson-04-practice', 'people', 'role-assignment', (rng) => {
    const q = peopleTable({
      difficulty: 2, rng, people: ['A', 'B', 'C', 'D'], rowTitle: '委員長', columnTitle: '副委員長',
      question: 'Aさん・Bさん・Cさん・Dさんの4人から、委員長と副委員長を1人ずつ選びます。表を使って、選び方をすべて選び、全部で何通りあるか求めなさい。',
      explanation: '同じ人が委員長と副委員長を両方することはできないので、4×4＝16から同じ人どうしの4を引いて12通りです。',
    });
    q.tableConfig.showInvalidCells = false;
    return q;
  }],

  // LESSON 05 並べ方と組み合わせ方の違い（4人から役割2人 → 12通り、代表2人 → 6通り、5人から代表2人 → 10通り）
  ['lesson-05-roles', 'people', 'role-assignment', (rng) => peopleTable({
    difficulty: 2, rng, people: ['A', 'B', 'C', 'D'], rowTitle: '委員長', columnTitle: '副委員長',
    question: 'Aさん・Bさん・Cさん・Dさんの4人から、委員長と副委員長を1人ずつ選びます。選び方は全部で何通りありますか。',
    explanation: '役割がちがうので、ABとBAは別の選び方です。4×3＝12（通り）です。',
  })],
  ['lesson-05-pairs', 'combination', 'person-combination', (rng) => peopleTable({
    difficulty: 2, rng, people: ['A', 'B', 'C', 'D'], rowTitle: '1人目', columnTitle: '2人目', orderMatters: false,
    question: 'Aさん・Bさん・Cさん・Dさんの4人から、代表者を2人選びます。選び方は全部で何通りありますか。',
    explanation: '選ぶ順番は関係ないので、ABとBAは同じ組み合わせです。12通りの中に同じ組み合わせが2回ずつあるので、12÷2＝6（通り）です。',
  })],
  ['lesson-05-practice', 'combination', 'person-combination', (rng) => peopleTable({
    difficulty: 2, rng, people: ['A', 'B', 'C', 'D', 'E'], rowTitle: '1人目', columnTitle: '2人目', orderMatters: false,
    question: 'Aさん・Bさん・Cさん・Dさん・Eさんの5人から、代表者を2人選びます。表を使って、同じ組み合わせを重ねずに選び、選び方が全部で何通りあるか求めなさい。',
    explanation: '順番を区別すると5×4＝20（通り）ですが、ABとBAのように同じ組み合わせを2回ずつ数えているので、20÷2＝10（通り）です。',
  })],

  // LESSON 06 条件に合う場合を探そう！（1・2・3で偶数 → 2通り、0・1・2・3で偶数 → 5通り）
  ['lesson-06-even', 'number', 'number-making', (rng) => {
    const items = digits([1, 2, 3]);
    return buildTreeQuestion({
      difficulty: 2, rng, items, depth: 2, levelLabels: ['十の位', '一の位'], choicesByLevel: [['1', '2', '3'], ['1', '2', '3']],
      allowReuse: false, resultJoiner: '', condition: v('number', 'isEven'),
      text: {
        question: '1・2・3の3枚の数字カードから2枚を使って2けたの整数を作ります。偶数は何通りできますか。',
        outcomeNoun: '整数',
        explanation: 'できる整数は12、13、21、23、31、32の6通りです。偶数は一の位が2の12、32の2通りです。',
        build: { instruction: '「＋」をタップして枝を追加し、樹形図を完成させよう。', hints: [{ text: '同じカードは2回使えないよ。' }, { text: '十の位が1のとき、一の位は2か3だね。' }] },
        select: { instruction: '偶数になる結果をすべてタップして選ぼう。', hints: [{ text: '偶数かどうかは、一の位の数字を見ると分かるよ。' }, { text: '一の位が2の整数を探そう。' }, { text: '例えば、12は偶数だね。', highlightPaths: [['1', '2']] }] },
        count: { instruction: '偶数は何通りあるかな？', hints: [{ text: '選んだ結果を数えよう。' }, { text: '十の位ごとに分けて数えよう。' }] },
      },
    });
  }],
  ['lesson-06-zero', 'number', 'number-making', (rng) => {
    const q = buildTableQuestion({
      difficulty: 2, rng, rows: [0, 1, 2, 3], columns: [0, 1, 2, 3], rowTitle: '十の位', columnTitle: '一の位', cornerLabel: '',
      cellOperation: 'number', invalidCellPolicy: 'diagonal', invalidCellRules: [{ axis: 'row', disallowValues: [0] }], allowFill: false,
      text: {
        question: '0・1・2・3の4枚の数字カードから2枚を使って、2けたの整数を作ります。',
        outcomeNoun: '整数',
        explanation: '十の位に0は使えず、同じカードも2回使えないので、できる2けたの整数は9通りです。',
        mark: { instruction: '2けたの整数になるマスをすべて選ぼう。', hints: [{ text: '十の位が0の数（01・02・03）は、2けたの整数ではないよ。' }, { text: '同じカードを2回使うマス（11・22・33など）も作れないね。' }] },
        count: { instruction: '2けたの整数は全部で何通りあるかな？', hints: [{ text: '選んだマスを数えよう。' }, { text: '1行ずつ数えよう。' }] },
      },
    });
    q.tableConfig.showInvalidCells = false; // 作れない数も「01」のように表示して、自分で判断する
    return q;
  }],
  ['lesson-06-practice', 'number', 'number-making', (rng) => buildTableQuestion({
    difficulty: 2, rng, rows: [0, 1, 2, 3], columns: [0, 1, 2, 3], rowTitle: '十の位', columnTitle: '一の位', cornerLabel: '',
    cellOperation: 'number', invalidCellPolicy: 'diagonal', invalidCellRules: [{ axis: 'row', disallowValues: [0] }], allowFill: false,
    condition: v('number', 'isEven'),
    text: {
      question: '0・1・2・3の4枚の数字カードから異なる2枚を使って2けたの整数を作ります。偶数になるものをすべて選び、偶数は何通りできるか求めなさい。',
      outcomeNoun: '整数',
      explanation: 'できる2けたの整数は9通りです。そのうち偶数は、一の位が0か2の10、12、20、30、32の5通りです。',
      select: { instruction: '偶数になるマスをすべてタップして選ぼう。', hints: [{ text: '偶数かどうかは、一の位の数字で決まるよ。' }, { text: '一の位が0か2のマスを探そう。' }, { text: '10も偶数だね。一の位が0の数は偶数だよ。' }] },
      count: { instruction: '偶数は何通りあるかな？', hints: [{ text: '選んだマスを数えよう。' }, { text: '1行ずつ数えよう。' }] },
    },
  })],

  // LESSON 07 確率って何だろう？（サイコロ1個：3の目 → 1/6、偶数 → 1/2）
  ['lesson-07-three', 'dice', 'dice-single', (rng) => dieTree({
    difficulty: 1, rng, cond: { text: '3の目が出る', condition: v('sum', 'equal', 3), hint1: '3の目の結果を探そう。', hint2: '3の目は1つだけだね。' },
  })],
  ['lesson-07-practice', 'dice', 'dice-single', (rng) => dieTree({
    difficulty: 1, rng, cond: { text: '偶数の目が出る', condition: v('sum', 'isEven'), hint1: '偶数の目は、2・4・6だよ。', hint2: '偶数の目の結果をすべて選ぼう。' },
  })],

  // LESSON 08 確率を求めてみよう！（大小2個：和が7 → 1/6、同じ目 → 1/6）
  ['lesson-08-sum7', 'dice', 'dice-sum', (rng) => diceTable({
    difficulty: 1, rng, cellOperation: 'sum',
    cond: { text: '出る目の和が7になる', condition: v('sum', 'equal', 7), hint1: '和が7になるマスを探そう。', hint2: '和が同じマスは、ななめに並んでいるね。' },
  })],
  ['lesson-08-practice', 'dice', 'dice-same', (rng) => diceTable({
    difficulty: 1, rng, cellOperation: 'tuple',
    cond: { text: '2個の目が等しくなる', condition: v('same', 'equal', true), hint1: '(1,1)のように、同じ目が並ぶマスを探そう。', hint2: '左上から右下への対角線のマスだね。' },
  })],

  // LESSON 09 同様に確からしいって？（赤2・白1から赤 → 2/3、赤3・白2から赤 → 3/5）
  ['lesson-09-ball', 'ball', 'ball-single', (rng) => drawQuestion({
    type: 'tree', difficulty: 1, rng, learningContent: P, kind: 'ball', groups: [{ group: 'red', count: 2 }, { group: 'white', count: 1 }], method: 'single',
    cond: { text: '赤玉が出る', condition: count('red', 'equal', 1), hint1: '赤玉は何個あるかな？', hint2: '赤①・赤②は、それぞれ別の結果として選ぶよ。' },
  })],
  ['lesson-09-practice', 'ball', 'ball-single', (rng) => drawQuestion({
    type: 'tree', difficulty: 1, rng, learningContent: P, kind: 'ball', groups: [{ group: 'red', count: 3 }, { group: 'white', count: 2 }], method: 'single',
    cond: { text: '赤玉が出る', condition: count('red', 'equal', 1), hint1: '赤玉は何個あるかな？', hint2: '赤①・赤②・赤③は、それぞれ別の結果として選ぶよ。' },
  })],

  // LESSON 10 玉を戻す？ 戻さない？（赤2・白2：戻さない → 1/6、戻す → 1/4、赤2・白1を戻す → 4/9）
  ['lesson-10-without', 'ball', 'ball-without-replacement', (rng) => drawQuestion({
    type: 'tree', difficulty: 2, rng, learningContent: P, kind: 'ball', groups: [{ group: 'red', count: 2 }, { group: 'white', count: 2 }], method: 'without',
    cond: { text: '2個とも赤玉になる', condition: count('red', 'equal', 2), hint1: '1個目も2個目も赤玉の結果を探そう。', hint2: '戻さないので、赤①のあとに赤①は出ないね。' },
  })],
  ['lesson-10-with', 'ball', 'ball-with-replacement', (rng) => drawQuestion({
    type: 'tree', difficulty: 2, rng, learningContent: P, kind: 'ball', groups: [{ group: 'red', count: 2 }, { group: 'white', count: 2 }], method: 'with',
    cond: { text: '2個とも赤玉になる', condition: count('red', 'equal', 2), hint1: '1個目も2個目も赤玉の結果を探そう。', hint2: '戻すので、赤①のあとにまた赤①が出ることもあるね。' },
  })],
  ['lesson-10-practice', 'ball', 'ball-with-replacement', (rng) => drawQuestion({
    type: 'tree', difficulty: 2, rng, learningContent: P, kind: 'ball', groups: [{ group: 'red', count: 2 }, { group: 'white', count: 1 }], method: 'with',
    cond: { text: '2回とも赤玉になる', condition: count('red', 'equal', 2), hint1: '1個目も2個目も赤玉の結果を探そう。', hint2: '戻すので、赤①→赤①のように同じ玉が2回出る場合もあるよ。' },
  })],

  // LESSON 11 確率が0・1になるとき（サイコロ1個：7の目 → 0、6以下 → 1、大小2個：和13 → 0、和12以下 → 1）
  ['lesson-11-zero', 'dice', 'dice-single', (rng) => dieTree({
    difficulty: 1, rng, extreme: true,
    cond: { text: '7の目が出る', condition: v('sum', 'equal', 7), hint1: 'サイコロの目は1から6までだね。', hint2: '条件に合う結果がないときは、何も選ばずに答え合わせをしよう。' },
  })],
  ['lesson-11-one', 'dice', 'dice-single', (rng) => dieTree({
    difficulty: 1, rng, extreme: true,
    cond: { text: '6以下の目が出る', condition: v('sum', 'lessThanOrEqual', 6), hint1: 'サイコロの目は1から6までだね。', hint2: 'どの目も6以下だね。' },
  })],
  ['lesson-11-practice-zero', 'dice', 'dice-sum', (rng) => diceTable({
    difficulty: 1, rng, cellOperation: 'sum', extreme: true,
    cond: { text: '出る目の和が13になる', condition: v('sum', 'equal', 13), hint1: '和がいちばん大きくなるのは、6と6のときだね。', hint2: '条件に合うマスがないときは、何も選ばずに答え合わせをしよう。' },
  })],
  ['lesson-11-practice-one', 'dice', 'dice-sum', (rng) => diceTable({
    difficulty: 1, rng, cellOperation: 'sum', extreme: true,
    cond: { text: '出る目の和が12以下になる', condition: v('sum', 'lessThanOrEqual', 12), hint1: '和がいちばん大きくなるのは、6と6のときだね。', hint2: 'どのマスの和も12以下だね。' },
  })],

  // LESSON 12 反対の場合を考えよう！（コイン3回：少なくとも1回表 → 7/8、大小2個：少なくとも一方の目が偶数 → 3/4）
  ['lesson-12-direct', 'coin', 'coin-at-least', (rng) => coinQuestion({
    type: 'tree', difficulty: 2, rng, learningContent: P, n: 3, setupOverride: coin3,
    cond: { text: '少なくとも1回は表が出る', condition: count('H', 'greaterThanOrEqual', 1), hint1: '表が1回・2回・3回出る結果は、どれも条件に合うよ。', hint2: '表が1回も出ない結果だけが、条件に合わないね。' },
  })],
  ['lesson-12-coin', 'complement', 'complement-coin', (rng) => coinQuestion({
    type: 'tree', difficulty: 2, rng, learningContent: P, n: 3, setupOverride: coin3,
    cond: { text: '少なくとも1回は表が出る', condition: count('H', 'greaterThanOrEqual', 1), hint1: '', hint2: '' },
    complement: { condition: count('H', 'equal', 0), text: '3回とも裏が出る', hint: '表が1回も出ない結果を探そう。' },
  })],
  ['lesson-12-practice', 'complement', 'complement-dice', (rng) => diceTable({
    difficulty: 2, rng, cellOperation: 'tuple',
    // 少なくとも一方の目が偶数 ⇔ 2つの目の積が偶数。反対の場合は、2個とも奇数（積が奇数）
    cond: { text: '少なくとも一方の目が偶数になる', condition: v('product', 'isEven'), hint1: '', hint2: '' },
    complement: { condition: v('product', 'isOdd'), text: '2個とも奇数の目が出る', hint: '大きいサイコロも小さいサイコロも、1・3・5のどれかが出るマスだね。' },
  })],
];

const questions = [];
let errors = 0;
for (const [id, group, category, make] of specs) {
  const raw = make(createRng(20261203 + questions.length));
  if (!raw) throw new Error(`${id}: 作れませんでした`);
  const q = {
    id, ...raw, category, categoryGroup: group, source: 'fixed', lessonOnly: true,
  };
  q.id = id;
  const problems = validateQuestion(q);
  if (problems.length) {
    errors += 1;
    console.error(id, problems);
  }
  questions.push(q);
}
if (errors) process.exit(1);
const out = path.join(root, 'data', 'lesson-questions.json');
writeFileSync(out, `${JSON.stringify(questions, null, 2)}\n`);
console.log(`${questions.length}問を書き出しました: ${path.relative(root, out)}`);
for (const q of questions) {
  const p = q.correctProbability ? `${q.correctProbability.numerator}/${q.correctProbability.denominator}` : `${q.targetCount ?? q.totalCount}通り`;
  console.log(`${q.id}\t${q.type}\t★${q.difficulty}\t${q.totalCount}\t${q.targetCount ?? '-'}\t${p}\t${q.steps.map((s) => s.type).join('>')}`);
}
