/**
 * カテゴリ② 整数づくり（数字カードで2けた・3けたの整数を作る）
 * 先頭（一番上の位）に0は置けない：樹形図は positionRules、表は invalidCellRules（十の位が0の行を無効）で表す。
 *
 * - number-two-digit      : 2けたの整数（条件なし）
 * - number-three-digit    : 3けたの整数（条件なし・樹形図）
 * - number-even           : 偶数
 * - number-odd            : 奇数
 * - number-multiple       : 3の倍数・5の倍数
 * - number-magnitude      : 大きさ（○より大きい・○以上・範囲）
 * - number-digit-position : 位の数字の指定（十の位が2 など）
 * - number-compound       : 複数の条件（30以上の偶数 など）
 */
import { buildTreeQuestion, enumerateTree } from '../tree-config-generator.js';
import { buildTableQuestion, enumerateTable } from '../table-config-generator.js';
import { TIMES, EQUALS } from '../explanation-generator.js';
import { rowCellRefs, targetCellRefs } from '../hint-generator.js';
import { pick, randInt, sample } from '../../utils/random.js';
import {
  digitItems, firstBranchHint, isGoodTarget, listText, targetExampleHint,
  TEMPLATE_TREE_OUTCOMES,
} from './common.js';

const PLACE = { 2: ['十の位', '一の位'], 3: ['百の位', '十の位', '一の位'] };
const NOTE = 'ただし、同じカードを2回使うことはできません。';

/** 使う数字カードを選ぶ（昇順） */
function chooseDigits(rng, difficulty, length, { zero = 'maybe', count } = {}) {
  let n = count;
  if (!n) {
    if (difficulty === 1) n = 3;
    else if (length === 2) n = difficulty === 2 ? pick(rng, [3, 4]) : pick(rng, [4, 5]);
    else n = difficulty === 2 ? 3 : 4;
  }
  const useZero = zero === 'always' || (zero === 'maybe' && difficulty > 1 && rng() < 0.5);
  const others = sample(rng, [1, 2, 3, 4, 5, 6, 7, 8, 9], useZero ? n - 1 : n);
  return (useZero ? [0, ...others] : others).sort((a, b) => a - b);
}

function cardsText(digits) {
  return `${listText(digits.map(String))}の${digits.length}枚の数字カード`;
}

/** 条件なしのときの数え方（かけ算が成り立つ場合だけ式を使う） */
function countExplanation(digits, length) {
  const n = digits.length;
  const hasZero = digits.includes(0);
  const factors = [];
  for (let i = 0; i < length; i += 1) {
    if (hasZero) factors.push(i === 0 ? n - 1 : n - i);
    else factors.push(n - i);
  }
  const total = factors.reduce((a, b) => a * b, 1);
  const places = PLACE[length];
  const parts = factors.map((f, i) => {
    if (i === 0) return hasZero ? `${places[0]}には0を使えないので${f}通り` : `${places[0]}は${f}通り`;
    return `${places[i]}は残りの${f}通り${hasZero && i === 1 ? '（0も使える）' : ''}`;
  });
  return `${parts.join('、')}あります。だから、${factors.join(TIMES)}${EQUALS}${total}（通り）です。`;
}

/**
 * 整数づくりの問題（樹形図・表）を作る共通処理
 * cond: (digits, ctx) => { rule, text, condition(tree), tableCondition, hint1, hint2 } | null
 */
export function numberQuestion({
  type, difficulty, rng, pools, length, digits, cond, templateId,
}) {
  const hasZero = digits.includes(0);
  const places = PLACE[length];
  const c = cond ? cond(digits, { length, type }) : null;
  if (cond && !c) return null;
  const ask = c ? `このうち、${c.text}ものは何通りありますか。` : `${length}けたの整数は全部で何通りできますか。`;
  const useAll = length === digits.length;
  const questionText = `${cardsText(digits)}${useAll ? 'をすべて使って' : `から${length}枚を取り出して`}並べ、${length}けたの整数を作ります。${ask}${useAll ? '' : NOTE}`;
  const params = { digits, length, structure: 'number', rule: c?.rule ?? null };

  if (type === 'table') {
    if (length !== 2) return null;
    const base = {
      rows: digits, columns: digits, rowTitle: '十の位', columnTitle: '一の位', cornerLabel: '十＼一',
      cellOperation: 'number', invalidCellPolicy: 'diagonal',
      invalidCellRules: hasZero ? [{ axis: 'row', disallowValues: [0] }] : [],
      orderMatters: true, condition: c?.tableCondition,
    };
    const { total, target, model } = enumerateTable(base);
    if (c && !isGoodTarget(total, target)) return null;
    const first = digits.find((d) => d !== 0);
    const q = buildTableQuestion({
      ...base, difficulty, rng,
      text: {
        question: questionText,
        outcomeNoun: '整数',
        fill: {
          instruction: '表の空欄をタップして、できる整数をテンキーで入れよう。',
          hints: [
            { text: '行の数字が十の位、列の数字が一の位だよ。' },
            { text: `十の位が${first}、一の位が${digits.find((d) => d !== first)}なら${first}${digits.find((d) => d !== first)}だね。` },
            { text: `十の位が${first}の行を見てみよう。`, highlightCells: rowCellRefs(model, first, 3) },
          ],
        },
        mark: {
          instruction: '2けたの整数になるマスをすべてタップして選ぼう。',
          hints: [
            { text: '同じカードを2回使うマスは選べないよ。' },
            { text: hasZero ? '十の位が0のマスは、2けたの整数にならないよ。' : `「${first}${first}」のように同じ数字が並ぶマスは使えないね。` },
            { text: `十の位が${first}の整数はこのマスだね。`, highlightCells: rowCellRefs(model, first, 4) },
          ],
        },
        select: c ? {
          instruction: `${c.text}整数のマスをすべてタップして選ぼう。`,
          hints: [{ text: c.hint1 }, { text: c.hint2 }, { text: '例えば、このマスの整数は条件に合うね。', highlightCells: targetCellRefs(model, 1) }],
        } : undefined,
        count: {
          instruction: c ? `${c.text}整数は何通りあるかな？` : '2けたの整数は全部で何通りあるかな？',
          hints: [{ text: '選んだマスの数を数えよう。' }, { text: '十の位ごと（1行ずつ）に数えて、たし合わせよう。' }],
        },
        explanation: c
          ? `できる2けたの整数は全部で${total}通りです。このうち、${c.text}ものは、${listTargets(model)}の${target}通りです。`
          : `${countExplanation(digits, 2)}表では、同じ数字が並ぶマス${hasZero ? 'と、十の位が0のマス' : ''}を除いた${total}マスになります。`,
      },
    });
    q.generationParams = params;
    q.templateId = templateId;
    return q;
  }

  const items = digitItems(digits, pools);
  const ids = digits.map(String);
  const spec = {
    difficulty, rng, items, depth: length, levelLabels: places,
    choicesByLevel: Array.from({ length }, () => ids.slice()), allowReuse: false, resultJoiner: '',
    positionRules: hasZero ? [{ level: 0, disallowItems: ['0'] }] : [],
    condition: c?.condition,
  };
  const { all, target } = enumerateTree(spec);
  if (all.length > TEMPLATE_TREE_OUTCOMES || all.length === 0) return null;
  if (c && !isGoodTarget(all.length, target.length)) return null;
  const labelOf = (id) => id;
  const firstTop = ids.find((d) => d !== '0');
  spec.text = {
    question: questionText,
    outcomeNoun: '整数',
    build: {
      hints: [
        { text: hasZero ? `${places[0]}に0は使えないよ。0から始まる数は${length}けたの整数ではないね。` : `まず${places[0]}を決めて、残りのカードで次の位を考えよう。` },
        { text: `${places[0]}が${firstTop}のとき、${places[1]}には${listText(ids.filter((d) => d !== firstTop))}が使えるね。` },
        firstBranchHint(all, labelOf, places[0]),
      ],
    },
    select: c ? {
      instruction: `${c.text}整数をすべてタップして選ぼう。`,
      hints: [{ text: c.hint1 }, { text: c.hint2 }, targetExampleHint(target, labelOf, '')],
    } : undefined,
    count: {
      instruction: c ? `${c.text}整数は何通りあるかな？` : `${length}けたの整数は全部で何通りあるかな？`,
      hints: c
        ? [{ text: '選んだ結果の数を数えよう。' }, { text: `${places[0]}ごとに分けて数えよう。` }]
        : [{ text: '樹形図の一番右にある整数を数えよう。' }, { text: `${places[0]}ごとに、いくつずつ枝分かれしているかな？` }],
    },
    explanation: c
      ? `できる${length}けたの整数は全部で${all.length}通りです。このうち、${c.text}ものは、${target.map((p) => p.join('')).join('、')}の${target.length}通りです。`
      : countExplanation(digits, length),
  };
  const q = buildTreeQuestion(spec);
  q.generationParams = params;
  q.templateId = templateId;
  return q;
}

function listTargets(model) {
  const keys = new Set(model.targetOutcomeKeys);
  return model.cellOrder.map((k) => model.cells[k])
    .filter((c) => c.kind === 'valid' && keys.has(c.outcomeKey))
    .map((c) => String(c.expectedValue)).join('、');
}

/** 樹形図・表で値の型が違う条件（itemAt）を作るための補助 */
function itemAtCondition(index, digit, type) {
  return { operation: 'itemAt', index, comparison: 'equal', value: type === 'table' ? digit : String(digit) };
}

function numberCondition(comparison, value) {
  const c = { operation: 'number', comparison };
  if (value !== undefined) c.value = value;
  return c;
}

/** 同じ条件を樹形図・表の両方で使う */
function same(condition) {
  return { condition, tableCondition: condition };
}

export const evenCond = () => ({
  rule: { type: 'even' }, text: '偶数になる', ...same(numberCondition('isEven')),
  hint1: '偶数は2でわり切れる数だよ。一の位を見ればわかるね。',
  hint2: '一の位が0、2、4、6、8のどれかなら偶数だね。',
});
const oddCond = () => ({
  rule: { type: 'odd' }, text: '奇数になる', ...same(numberCondition('isOdd')),
  hint1: '奇数は2でわり切れない数だよ。一の位を見ればわかるね。',
  hint2: '一の位が1、3、5、7、9のどれかなら奇数だね。',
});

function makeTemplate(id, category, supports, generate) {
  return {
    id, categoryGroup: 'number', category, grades: ['elementary6', 'junior2'], supports, generate,
  };
}

export const numberTwoDigit = makeTemplate('number-two-digit', 'number-making', { tree: [1, 2, 3], table: [1, 2, 3] },
  function generate({ type, difficulty, rng, pools }) {
    const digits = chooseDigits(rng, difficulty, 2, { zero: difficulty === 1 ? 'never' : 'maybe' });
    return numberQuestion({ type, difficulty, rng, pools, length: 2, digits, templateId: this.id });
  });

export const numberThreeDigit = makeTemplate('number-three-digit', 'number-making', { tree: [1, 2, 3] },
  function generate({ difficulty, rng, pools }) {
    const digits = chooseDigits(rng, difficulty, 3, { zero: difficulty === 1 ? 'never' : 'maybe' });
    return numberQuestion({ type: 'tree', difficulty, rng, pools, length: 3, digits, templateId: this.id });
  });

export const numberEven = makeTemplate('number-even', 'number-even', { tree: [2, 3], table: [2, 3] },
  function generate({ type, difficulty, rng, pools }) {
    const length = type === 'tree' && difficulty === 3 && rng() < 0.4 ? 3 : 2;
    const digits = chooseDigits(rng, difficulty, length);
    return numberQuestion({ type, difficulty, rng, pools, length, digits, cond: evenCond, templateId: this.id });
  });

export const numberOdd = makeTemplate('number-odd', 'number-odd', { tree: [2, 3], table: [2, 3] },
  function generate({ type, difficulty, rng, pools }) {
    const length = type === 'tree' && difficulty === 3 && rng() < 0.4 ? 3 : 2;
    const digits = chooseDigits(rng, difficulty, length);
    return numberQuestion({ type, difficulty, rng, pools, length, digits, cond: oddCond, templateId: this.id });
  });

export const numberMultiple = makeTemplate('number-multiple', 'number-multiple', { tree: [2, 3], table: [2, 3] },
  function generate({ type, difficulty, rng, pools }) {
    const m = pick(rng, [3, 5]);
    const length = type === 'tree' && difficulty === 3 && m === 3 && rng() < 0.5 ? 3 : 2;
    // 5の倍数は一の位が0か5なので、0か5のカードを入れておく
    let digits = chooseDigits(rng, difficulty, length);
    if (m === 5 && !digits.includes(0) && !digits.includes(5)) {
      digits = [...digits.slice(0, -1), 5].sort((a, b) => a - b);
      if (new Set(digits).size !== digits.length) return null;
    }
    const cond = () => ({
      rule: { type: 'multipleOf', value: m },
      text: `${m}の倍数になる`,
      ...same(numberCondition('multipleOf', m)),
      hint1: m === 3 ? '3の倍数は、各位の数字をたした数が3でわり切れる数だよ。' : '5の倍数は、一の位が0か5の数だよ。',
      hint2: m === 3 ? '例えば、12は1＋2＝3なので3の倍数だね。' : '一の位のカードに注目しよう。',
    });
    return numberQuestion({ type, difficulty, rng, pools, length, digits, cond, templateId: this.id });
  });

export const numberMagnitude = makeTemplate('number-magnitude', 'number-magnitude', { tree: [2, 3], table: [2, 3] },
  function generate({ type, difficulty, rng, pools }) {
    const length = type === 'tree' && difficulty === 3 && rng() < 0.5 ? 3 : 2;
    const digits = chooseDigits(rng, difficulty, length);
    const unit = length === 2 ? 10 : 100;
    const tops = digits.filter((d) => d !== 0);
    const cond = () => {
      if (length === 3) {
        // 範囲：○00以上△00未満
        const lo = pick(rng, tops) * unit;
        const hi = lo + unit * randInt(rng, 1, 2);
        const c = { logic: 'and', conditions: [numberCondition('greaterThanOrEqual', lo), numberCondition('lessThan', hi)] };
        return {
          rule: { type: 'range', min: lo, max: hi }, text: `${lo}以上${hi}未満になる`, ...same(c),
          hint1: `${lo}以上${hi}未満の整数は、百の位の数字で決まるよ。`,
          hint2: `百の位が${lo / 100}${hi - lo > 100 ? `か${lo / 100 + 1}` : ''}の整数を探そう。`,
        };
      }
      const t = pick(rng, tops) * unit;
      const strict = rng() < 0.5;
      return strict ? {
        rule: { type: 'greaterThan', value: t }, text: `${t}より大きい`, ...same(numberCondition('greaterThan', t)),
        hint1: `${t}より大きい整数を探そう。${t}そのものは入らないよ。`,
        hint2: '十の位の数字に注目しよう。',
      } : {
        rule: { type: 'greaterThanOrEqual', value: t }, text: `${t}以上になる`, ...same(numberCondition('greaterThanOrEqual', t)),
        hint1: `${t}以上の整数を探そう。${t}も入るよ。`,
        hint2: `十の位が${t / 10}以上の整数を探そう。`,
      };
    };
    return numberQuestion({ type, difficulty, rng, pools, length, digits, cond, templateId: this.id });
  });

export const numberDigitPosition = makeTemplate('number-digit-position', 'number-digit-position', { tree: [2, 3], table: [2, 3] },
  function generate({ type, difficulty, rng, pools }) {
    const length = type === 'tree' && difficulty === 3 && rng() < 0.4 ? 3 : 2;
    const digits = chooseDigits(rng, difficulty, length);
    const places = PLACE[length];
    const cond = () => {
      const index = randInt(rng, 0, length - 1);
      const candidates = index === 0 ? digits.filter((d) => d !== 0) : digits;
      const d = pick(rng, candidates);
      return {
        rule: { type: 'digitAt', index, digit: d },
        text: `${places[index]}が${d}である`,
        condition: itemAtCondition(index, d, 'tree'),
        tableCondition: itemAtCondition(index, d, 'table'),
        hint1: `${places[index]}の数字だけに注目しよう。`,
        hint2: `${places[index]}が${d}になっている整数を探そう。`,
      };
    };
    return numberQuestion({ type, difficulty, rng, pools, length, digits, cond, templateId: this.id });
  });

export const numberCompound = makeTemplate('number-compound', 'number-compound', { tree: [3], table: [3] },
  function generate({ type, difficulty, rng, pools }) {
    const digits = chooseDigits(rng, difficulty, 2);
    const cond = () => {
      const t = pick(rng, digits.filter((d) => d !== 0)) * 10;
      const parity = pick(rng, ['isEven', 'isOdd']);
      const word = parity === 'isEven' ? '偶数' : '奇数';
      const c = { logic: 'and', conditions: [numberCondition('greaterThanOrEqual', t), numberCondition(parity)] };
      return {
        rule: { type: 'compound', min: t, parity }, text: `${t}以上の${word}である`, ...same(c),
        hint1: `「${t}以上」と「${word}」の2つの条件に、両方とも合う整数を探そう。`,
        hint2: `まず${t}以上の整数を見つけて、その中から${word}を選ぼう。`,
      };
    };
    return numberQuestion({ type, difficulty, rng, pools, length: 2, digits, cond, templateId: this.id });
  });

export const NUMBER_TEMPLATES = [
  numberTwoDigit, numberThreeDigit, numberEven, numberOdd, numberMultiple, numberMagnitude, numberDigitPosition, numberCompound,
];
