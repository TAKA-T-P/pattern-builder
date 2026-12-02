/**
 * 第3段階の固定問題（確率 24問）を作るスクリプト（開発用）。
 * 自動生成と同じ組み立て処理（probability-generator.js）に、題材・条件をはっきり指定して作り、
 * data/probability-questions.json に書き出す。乱数のシードは固定なので、何度実行しても同じ内容になる。
 *
 *   node tools/make-probability-questions.mjs
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRng } from '../js/utils/random.js';
import { buildExperimentQuestion } from '../js/generators/probability-generator.js';
import { atLeastOneChoices } from '../js/generators/complement-generator.js';
import { coinQuestion } from '../js/generators/templates/coin.js';
import { pairQuestion } from '../js/generators/templates/dice.js';
import { drawQuestion } from '../js/generators/templates/draw.js';
import { jankenQuestion } from '../js/generators/templates/janken.js';
import { rouletteQuestion, SECTOR_COLORS } from '../js/generators/templates/roulette.js';
import { validateQuestion } from '../js/core/question-validator.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = 'probability';
const v = (operation, comparison, value) => (value === undefined ? { operation, comparison } : { operation, comparison, value });
const count = (item, comparison, value) => ({ operation: 'countItem', item, comparison, value });

const coinSetup = (n) => ({ setup: n === 1 ? '1枚のコインを1回投げます。' : `1枚のコインを${n}回続けて投げます。`, levels: Array.from({ length: n }, (_, i) => `${i + 1}回目`) });

const specs = [
  // ---------------------------------------------------------------- 樹形図
  ['prob-tree-001', 'coin', 'coin-toss', (rng) => coinQuestion({
    type: 'tree', difficulty: 1, rng, learningContent: P, n: 1, setupOverride: coinSetup(1),
    cond: { text: '表が出る', condition: count('H', 'equal', 1), hint1: '表が出ている結果を探そう。', hint2: '1回投げたときの出方は、表か裏のどちらかだね。' },
  })],
  ['prob-tree-002', 'coin', 'coin-toss', (rng) => coinQuestion({
    type: 'tree', difficulty: 1, rng, learningContent: P, n: 2, setupOverride: coinSetup(2),
    cond: { text: '2回とも表が出る', condition: count('H', 'equal', 2), hint1: '1回目も2回目も表の結果を探そう。', hint2: '「表表」の1つだけだね。' },
  })],
  ['prob-tree-003', 'ball', 'ball-single', (rng) => drawQuestion({
    type: 'tree', difficulty: 1, rng, learningContent: P, kind: 'ball', groups: [{ group: 'red', count: 3 }, { group: 'white', count: 2 }], method: 'single',
    cond: { text: '赤玉が出る', condition: count('red', 'equal', 1), hint1: '赤玉は何個あるかな？', hint2: '赤①・赤②・赤③は、それぞれ別の結果として選ぶよ。' },
  })],
  ['prob-tree-004', 'lottery', 'lottery-single', (rng) => drawQuestion({
    type: 'tree', difficulty: 1, rng, learningContent: P, kind: 'lottery', groups: [{ group: 'win', count: 2 }, { group: 'lose', count: 3 }], method: 'single',
    cond: { text: '当たりくじを引く', condition: count('win', 'equal', 1), hint1: '当たりくじは何本あるかな？', hint2: '当①・当②は、それぞれ別の結果として選ぶよ。' },
  })],
  ['prob-tree-005', 'coin', 'coin-exact-count', (rng) => coinQuestion({
    type: 'tree', difficulty: 2, rng, learningContent: P, n: 3, setupOverride: coinSetup(3),
    cond: { text: '表がちょうど2回出る', condition: count('H', 'equal', 2), hint1: '「ちょうど2回」なので、表が3回の結果はふくまないよ。', hint2: '裏が1回だけ出ている結果を探してもいいね。' },
  })],
  ['prob-tree-006', 'ball', 'ball-without-replacement', (rng) => drawQuestion({
    type: 'tree', difficulty: 2, rng, learningContent: P, kind: 'ball', groups: [{ group: 'red', count: 2 }, { group: 'white', count: 2 }], method: 'without',
    cond: { text: '2個とも赤玉になる', condition: count('red', 'equal', 2), hint1: '1個目も2個目も赤玉の結果を探そう。', hint2: '戻さないので、赤①のあとに赤①は出ないね。赤①→赤②、赤②→赤①の2つがあるよ。' },
  })],
  ['prob-tree-007', 'ball', 'ball-with-replacement', (rng) => drawQuestion({
    type: 'tree', difficulty: 2, rng, learningContent: P, kind: 'ball', groups: [{ group: 'red', count: 2 }, { group: 'white', count: 2 }], method: 'with',
    cond: { text: '2個とも赤玉になる', condition: count('red', 'equal', 2), hint1: '1個目も2個目も赤玉の結果を探そう。', hint2: '戻すので、赤①のあとにまた赤①が出ることもあるね。' },
  })],
  ['prob-tree-008', 'number', 'number-probability', (rng) => {
    const items = [1, 2, 3, 4].map((d) => ({ id: String(d), label: String(d), value: d, color: '#0F766E' }));
    return buildExperimentQuestion({
      type: 'tree', difficulty: 2, rng, learningContent: P, items,
      levels: [{ label: '十の位', choices: ['1', '2', '3', '4'] }, { label: '一の位', choices: ['1', '2', '3', '4'] }],
      allowReuse: false,
      condition: v('number', 'isEven'),
      cond: { text: '作った整数が偶数になる', hint1: '偶数かどうかは、一の位の数字で決まるよ。', hint2: '一の位が2か4の整数を探そう。' },
      noun: '整数',
      outcomeFormat: 'join',
      setup: '1、2、3、4の4枚の数字カードをよくきって裏返し、1枚ずつ続けて2枚取り出します。1枚目を十の位、2枚目を一の位として2けたの整数を作ります。',
      note: 'ただし、どのカードが取り出されることも同様に確からしいものとします。',
      totalExplanation: (total) => `できる整数は、4×3＝${total}（通り）です。`,
    });
  }],
  ['prob-tree-009', 'combination', 'person-combination-probability', (rng) => {
    const people = ['A', 'B', 'C', 'D', 'E'];
    return buildExperimentQuestion({
      type: 'tree', difficulty: 3, rng, learningContent: P,
      items: people.map((x, i) => ({ id: x, label: x, color: ['#EF4444', '#2563EB', '#16A34A', '#A855F7', '#EA580C'][i] })),
      levels: [{ label: '1人目', choices: people.slice() }, { label: '2人目', choices: people.slice() }],
      allowReuse: false, orderMatters: false,
      condition: count('A', 'equal', 1),
      cond: { text: 'Aさんが代表に選ばれる', hint1: 'Aさんが入っている組み合わせを探そう。', hint2: 'Aさんと、もう1人はだれでもいいね。' },
      noun: '選び方',
      setup: 'Aさん、Bさん、Cさん、Dさん、Eさんの5人の中から、くじ引きで代表を2人選びます。',
      note: 'ただし、どの2人の組み合わせが選ばれることも同様に確からしいものとします。',
      totalExplanation: (total) => `順番を区別すると 5×4＝20（通り）ですが、選ぶ順番は関係ないので同じ組み合わせを2回ずつ数えています。選び方は 20÷2＝${total}（通り）です。`,
    });
  }],
  ['prob-tree-010', 'ball', 'ball-color-count', (rng) => drawQuestion({
    type: 'tree', difficulty: 3, rng, learningContent: P, kind: 'ball', groups: [{ group: 'red', count: 3 }, { group: 'white', count: 1 }], method: 'without3',
    cond: { text: '赤玉がちょうど2個になる', condition: count('red', 'equal', 2), hint1: '3個のうち、白玉が1個入っている結果を探そう。', hint2: '白玉が1個目・2個目・3個目のどこにあるかで分けて考えよう。' },
  })],
  ['prob-tree-011', 'complement', 'complement-coin', (rng) => coinQuestion({
    type: 'tree', difficulty: 3, rng, learningContent: P, n: 3, setupOverride: coinSetup(3),
    cond: { text: '少なくとも1回は表が出る', condition: count('H', 'greaterThanOrEqual', 1), hint1: '', hint2: '' },
    complement: {
      condition: count('H', 'equal', 0),
      text: '3回とも裏が出る',
      hint: '表が1回も出ない結果を探そう。',
      choices: atLeastOneChoices({
        item: 'H', k: 3,
        words: { correct: '3回とも裏が出る', exactlyOne: '表がちょうど1回出る', otherAtLeastOne: '少なくとも1回は裏が出る', all: '3回とも表が出る' },
      }),
    },
  })],
  ['prob-tree-012', 'dice', 'dice-single', (rng) => {
    const items = [1, 2, 3, 4, 5, 6].map((f) => ({ id: String(f), label: String(f), value: f, color: '#0F766E' }));
    return buildExperimentQuestion({
      type: 'tree', difficulty: 3, rng, learningContent: P, items,
      levels: [{ label: '出る目', choices: items.map((i) => i.id) }],
      allowReuse: true, extreme: true,
      condition: v('sum', 'equal', 7),
      cond: { text: '7の目が出る', hint1: 'サイコロの目は1から6までだね。', hint2: '条件に合う結果がないときは、何も選ばずに答え合わせをしよう。' },
      noun: '目の出方',
      setup: '1個のサイコロを1回投げます。',
      note: 'ただし、どの目が出ることも同様に確からしいものとします。',
      totalExplanation: (total) => `目の出方は1〜6の${total}通りです。`,
    });
  }],
  // ---------------------------------------------------------------- 表
  ['prob-table-001', 'dice', 'dice-sum', (rng) => pairQuestion({
    type: 'table', difficulty: 1, rng, learningContent: P, cellOperation: 'sum', allowFill: false,
    cond: { text: '出る目の和が7になる', condition: v('sum', 'equal', 7), hint1: '和が7になるマスを探そう。', hint2: '和が同じマスは、ななめに並んでいるね。' },
  })],
  ['prob-table-002', 'dice', 'dice-same', (rng) => pairQuestion({
    type: 'table', difficulty: 1, rng, learningContent: P, cellOperation: 'tuple', allowFill: false,
    cond: { text: '2個とも同じ目が出る', condition: v('same', 'equal', true), hint1: '(1,1)のように、同じ目が並ぶマスを探そう。', hint2: '左上から右下への対角線のマスだね。' },
  })],
  ['prob-table-003', 'janken', 'janken-win-lose', (rng) => jankenQuestion({
    type: 'table', difficulty: 1, rng, learningContent: P,
    cond: { text: 'Aさんが勝つ', condition: { operation: 'jankenResult', player: 0, comparison: 'equal', value: 'win' }, hint1: 'グーはチョキに、チョキはパーに、パーはグーに勝つよ。', hint2: 'Aさんの手ごとに、勝てるBさんの手は1つずつだね。' },
  })],
  ['prob-table-004', 'coin', 'coin-exact-count', (rng) => coinQuestion({
    type: 'table', difficulty: 1, rng, learningContent: P, n: 2, setupOverride: coinSetup(2),
    cond: { text: '表がちょうど1回出る', condition: count('H', 'equal', 1), hint1: '表と裏が1回ずつ出ている結果を探そう。', hint2: '「表裏」と「裏表」は別の結果だね。' },
  })],
  ['prob-table-005', 'dice', 'dice-difference', (rng) => pairQuestion({
    type: 'table', difficulty: 2, rng, learningContent: P, cellOperation: 'difference',
    cond: { text: '出る目の差が2になる', condition: v('difference', 'equal', 2), hint1: '差は「大きい方の目 − 小さい方の目」だよ。', hint2: '差が2になるマスは、ななめに並んでいるね。' },
  })],
  ['prob-table-006', 'dice', 'dice-product', (rng) => pairQuestion({
    type: 'table', difficulty: 2, rng, learningContent: P, cellOperation: 'product',
    cond: { text: '出る目の積が偶数になる', condition: v('product', 'isEven'), hint1: 'どちらか一方でも偶数なら、積は偶数になるよ。', hint2: '両方とも奇数のときだけ、積は奇数になるね。' },
  })],
  ['prob-table-007', 'lottery', 'lottery-exact-count', (rng) => drawQuestion({
    type: 'table', difficulty: 2, rng, learningContent: P, kind: 'lottery', groups: [{ group: 'win', count: 2 }, { group: 'lose', count: 3 }], method: 'without',
    cond: { text: '当たりがちょうど1本になる', condition: count('win', 'equal', 1), hint1: '2本の中に当たりが何本あるか数えよう。', hint2: '「当たりとはずれ」と「はずれと当たり」のどちらもあるね。' },
  })],
  ['prob-table-008', 'roulette', 'roulette-color-pair', (rng) => {
    const items = [
      { id: 'red-1', label: '赤①', group: 'red', color: SECTOR_COLORS.red.color },
      { id: 'red-2', label: '赤②', group: 'red', color: SECTOR_COLORS.red.color },
      { id: 'blue-1', label: '青①', group: 'blue', color: SECTOR_COLORS.blue.color },
    ];
    const ids = items.map((i) => i.id);
    return rouletteQuestion({
      type: 'table', difficulty: 2, rng, learningContent: P,
      wheels: [{ name: null, items }],
      setup: '3等分されたルーレットがあり、赤2区画、青1区画にぬり分けられています。このルーレットを2回続けて回します。',
      levels: [{ label: '1回目', choices: ids.slice() }, { label: '2回目', choices: ids.slice() }],
      cond: { text: '2回とも同じ色に止まる', condition: { operation: 'sameGroup', comparison: 'equal', value: true }, hint1: '色だけを見て、2回が同じ色の結果を探そう。', hint2: '赤①と赤②は別の区画だけど、色は同じだね。' },
    });
  }],
  ['prob-table-009', 'dice', 'dice-product', (rng) => pairQuestion({
    type: 'table', difficulty: 3, rng, learningContent: P, cellOperation: 'product',
    cond: { text: '出る目の積が6の倍数になる', condition: v('product', 'multipleOf', 6), hint1: '6の倍数は6でわり切れる数だよ。', hint2: '1行ずつ、積を計算して確かめよう。' },
  })],
  ['prob-table-010', 'complement', 'complement-dice', (rng) => pairQuestion({
    type: 'table', difficulty: 3, rng, learningContent: P, cellOperation: 'tuple', allowFill: false,
    cond: { text: '少なくとも一方のサイコロで6の目が出る', condition: v('max', 'equal', 6), hint1: '', hint2: '' },
    complement: {
      condition: v('max', 'lessThanOrEqual', 5),
      text: '2個とも6以外の目が出る',
      hint: '6の行と6の列を除いたマスだね。',
      choiceHint: '「少なくとも一方が〜」の反対は「どちらも〜でない」だよ。',
      choices: [
        { id: 'c-none', label: '2個とも6以外の目が出る', condition: v('max', 'lessThanOrEqual', 5) },
        { id: 'c-both', label: '2個とも6の目が出る', condition: v('min', 'equal', 6) },
        { id: 'c-one', label: '一方だけ6の目が出る', condition: { logic: 'and', conditions: [v('max', 'equal', 6), v('min', 'lessThanOrEqual', 5)] } },
        { id: 'c-other', label: '少なくとも一方は6以外の目が出る', condition: v('min', 'lessThanOrEqual', 5) },
      ],
    },
  })],
  ['prob-table-011', 'complement', 'complement-ball', (rng) => drawQuestion({
    type: 'table', difficulty: 3, rng, learningContent: P, kind: 'ball', groups: [{ group: 'red', count: 2 }, { group: 'white', count: 3 }], method: 'without',
    cond: { text: '少なくとも1個は赤玉になる', condition: count('red', 'greaterThanOrEqual', 1), hint1: '', hint2: '' },
    complement: {
      condition: count('red', 'equal', 0),
      text: '2個とも白玉になる',
      hint: '赤玉が1個もない結果を探そう。',
      choiceHint: '「少なくとも1個は〜」の反対は「1個も〜でない」だよ。',
      choices: atLeastOneChoices({
        item: 'red', k: 2,
        words: { correct: '2個とも白玉になる', exactlyOne: '赤玉がちょうど1個になる', otherAtLeastOne: '少なくとも1個は白玉になる', all: '2個とも赤玉になる' },
      }),
    },
  })],
  ['prob-table-012', 'dice', 'dice-sum', (rng) => pairQuestion({
    type: 'table', difficulty: 3, rng, learningContent: P, cellOperation: 'sum', extreme: true,
    cond: { text: '出る目の和が12以下になる', condition: v('sum', 'lessThanOrEqual', 12), hint1: '和がいちばん大きくなるのは6と6のときだね。', hint2: 'どのマスの和も12以下だね。' },
  })],
];

const questions = [];
let errors = 0;
for (const [id, group, category, make] of specs) {
  const raw = make(createRng(20261202 + questions.length));
  if (!raw) throw new Error(`${id}: 作れませんでした`);
  const q = {
    id, type: raw.type, difficulty: raw.difficulty, category, categoryGroup: group, grade: ['junior2'], source: 'fixed', ...raw,
  };
  q.id = id;
  q.category = category;
  q.categoryGroup = group;
  q.grade = ['junior2'];
  q.source = 'fixed';
  const problems = validateQuestion(q);
  if (problems.length) {
    errors += 1;
    console.error(id, problems);
  }
  questions.push(q);
}
if (errors) process.exit(1);
const out = path.join(root, 'data', 'probability-questions.json');
writeFileSync(out, `${JSON.stringify(questions, null, 2)}\n`);
console.log(`${questions.length}問を書き出しました: ${path.relative(root, out)}`);
for (const q of questions) console.log(`${q.id}\t★${q.difficulty}\t${q.totalCount}\t${q.targetCount}\t${q.correctProbability.numerator}/${q.correctProbability.denominator}\t${q.question.slice(0, 40)}`);
