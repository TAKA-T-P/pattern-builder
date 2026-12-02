/**
 * カテゴリ⑤ 組み合わせ方（順番を区別せずに選ぶ）
 * - combination-choose-two   : 2つ（2人）を選ぶ（樹形図・表）
 * - combination-choose-three : 3つ（3人）を選ぶ（樹形図のみ）
 * - combination-include      : 指定したものを必ず含む
 * - combination-exclude      : 指定したものを含まない
 *
 * 樹形図の整理方法（combinationRule）
 * - ★・★★: ascending（A・B・C…の順に整理する。前に出てきたものは後ろに書かない）
 * - ★★★  : any-orientation（どの順番で作ってもよい。同じ組み合わせを2回作ると重複）
 * 表：順番を区別しない（orderMatters: false）。★は「右上の部分を使う」、★★以上は右上・左下のどちらでもよい。
 */
import { buildTreeQuestion, enumerateTree } from '../tree-config-generator.js';
import { buildTableQuestion, enumerateTable } from '../table-config-generator.js';
import { combinationExplanation } from '../explanation-generator.js';
import { rowCellRefs, targetCellRefs } from '../hint-generator.js';
import { pick } from '../../utils/random.js';
import {
  firstBranchHint, isGoodTarget, joinerFor, labelItems, listText, outcomeLabels, san, targetExampleHint,
  TEMPLATE_TREE_OUTCOMES,
} from './common.js';

/** 題材を選ぶ（人物または物） */
export function pickTheme(rng, pools, { kind } = {}) {
  const themes = pools.combinationThemes.filter((t) => !kind || t.kind === kind);
  return pick(rng, themes);
}

function themeItems(theme, pools, n) {
  return theme.kind === 'people' ? pools.people.slice(0, n) : theme.items.slice(0, n);
}

function introText(theme, labels, k) {
  const list = theme.kind === 'people' ? listText(labels.map(san)) : listText(labels);
  return theme.intro.replace('{list}', list).replace('{n}', String(labels.length)).replace('{k}', String(k));
}

function nameOf(theme, label) {
  return theme.kind === 'people' ? san(label) : label;
}

/**
 * 組み合わせの問題の共通処理
 * cond: (labels) => { rule, text, condition, hint1, hint2 } | null
 */
export function combinationQuestion({
  type, difficulty, rng, pools, n, k, theme: fixedTheme, cond, templateId, labels: fixedLabels,
}) {
  const theme = fixedTheme ?? pickTheme(rng, pools);
  const labels = fixedLabels ?? themeItems(theme, pools, n);
  const unit = theme.unit;
  const joiner = joinerFor(labels);
  const c = cond ? cond(labels, theme) : null;
  const ask = c ? `このうち、${c.text}選び方は何通りありますか。` : '選び方は全部で何通りありますか。';
  const question = `${introText(theme, labels, k)}。${ask}`;
  const sample = [nameOf(theme, labels[0]), nameOf(theme, labels[1]), nameOf(theme, labels[2] ?? labels[1])];
  const sameHint = `選ぶ順番は関係ないよ。${sample[0]}と${sample[1]}を選ぶのと、${sample[1]}と${sample[0]}を選ぶのは同じ選び方だね。`;
  const params = {
    n, k, items: labels, theme: theme.id, structure: 'combination', rule: c?.rule ?? null,
  };

  if (type === 'table') {
    if (k !== 2) return null;
    const base = {
      rows: labels, columns: labels, rowTitle: theme.kind === 'people' ? '1人目' : '1つ目',
      columnTitle: theme.kind === 'people' ? '2人目' : '2つ目', cornerLabel: '',
      cellOperation: 'pair', pairJoiner: joiner, invalidCellPolicy: 'diagonal', orderMatters: false, condition: c?.condition,
    };
    const { total, target, model } = enumerateTable(base);
    if (c && !isGoodTarget(total, target)) return null;
    const upper = difficulty === 1;
    const q = buildTableQuestion({
      ...base, difficulty, rng,
      text: {
        question,
        outcomeNoun: '組み合わせ',
        fill: {
          instruction: '表の空欄をタップして、できる組み合わせを入れよう。',
          hints: [
            { text: '行と列のものを組み合わせよう。' },
            { text: `行が${labels[0]}、列が${labels[1]}なら「${labels[0]}${joiner}${labels[1]}」だね。` },
            { text: `${labels[0]}の行を見てみよう。`, highlightCells: rowCellRefs(model, labels[0], 3) },
          ],
        },
        mark: {
          instruction: upper
            ? '表の右上の部分（×の右上）を使って、組み合わせを表すマスを1つずつ選ぼう。'
            : '組み合わせを表すマスを、1つの組み合わせにつき1マスずつ選ぼう。',
          hints: [
            { text: `同じ${theme.kind === 'people' ? '人' : 'もの'}を2回選ぶマス（×）は使わないよ。` },
            { text: upper ? '「AB」と「BA」は同じ組み合わせだから、右上の「AB」だけを選ぼう。' : sameHint },
            { text: `${labels[0]}をふくむ組み合わせはこのマスだね。`, highlightCells: rowCellRefs(model, labels[0], 4) },
          ],
        },
        select: c ? {
          instruction: `${c.text}組み合わせのマスを、1つの組み合わせにつき1マスずつ選ぼう。`,
          hints: [{ text: c.hint1 }, { text: c.hint2 }, { text: '例えば、このマスは条件に合うね。', highlightCells: targetCellRefs(model, 1) }],
        } : undefined,
        count: {
          instruction: c ? `${c.text}選び方は何通りあるかな？` : '選び方は全部で何通りあるかな？',
          hints: [{ text: '選んだマスの数を数えよう。' }, { text: '同じ組み合わせを2回数えていないか確かめよう。' }],
        },
        explanation: c
          ? `選び方は全部で${total}通りあります。このうち、${c.text}ものは${target}通りです。`
          : `${combinationExplanation({ n, k: 2, word: unit, sample })}表では、×以外の${n * (n - 1)}マスのうち、同じ組み合わせが2マスずつあります。`,
        feedback: { 'duplicate-cell': `同じ組み合わせを2回選んでいるよ。${sample[0]}と${sample[1]}、${sample[1]}と${sample[0]}は同じ組み合わせだね。` },
      },
    });
    q.generationParams = params;
    q.templateId = templateId;
    return q;
  }

  const items = labelItems(labels, pools);
  const rule = difficulty === 3 ? 'any-orientation' : 'ascending';
  const levelLabels = Array.from({ length: k }, (_, i) => (theme.kind === 'people' ? `${i + 1}人目` : `${i + 1}つ目`));
  const spec = {
    difficulty, rng, items, depth: k, levelLabels,
    choicesByLevel: Array.from({ length: k }, () => labels.slice()), allowReuse: false,
    orderMatters: false, combinationRule: rule, resultJoiner: joiner, condition: c?.condition,
  };
  const { all, target } = enumerateTree(spec);
  if (all.length > TEMPLATE_TREE_OUTCOMES) return null;
  if (c && !isGoodTarget(all.length, target.length)) return null;
  const labelOf = (id) => id;
  const order = listText(labels);
  spec.text = {
    question,
    outcomeNoun: '組み合わせ',
    buildNote: rule === 'ascending' ? `${labels.join('・')}の順に整理しよう。` : '',
    build: {
      hints: [
        { text: sameHint },
        {
          text: rule === 'ascending'
            ? `${order}の順に整理しよう。${labels[0]}の次には${listText(labels.slice(1))}、${labels[1]}の次には${listText(labels.slice(2))}を書くよ（前に出てきたものは書かない）。`
            : `同じ組み合わせを2回作らないように、${labels[0]}をふくむ組み合わせから順に考えよう。`,
        },
        firstBranchHint(all, labelOf, levelLabels[0]),
      ],
    },
    select: c ? {
      instruction: `${c.text}組み合わせをすべてタップして選ぼう。`,
      hints: [{ text: c.hint1 }, { text: c.hint2 }, targetExampleHint(target, labelOf, joiner)],
    } : undefined,
    count: {
      instruction: c ? `${c.text}選び方は何通りあるかな？` : '選び方は全部で何通りあるかな？',
      hints: c
        ? [{ text: '選んだ結果の数を数えよう。' }, { text: '同じ組み合わせを2回数えていないか確かめよう。' }]
        : [{ text: '樹形図の一番右にある結果を数えよう。' }, { text: '同じ組み合わせが重なっていないか確かめよう。' }],
    },
    explanation: c
      ? `選び方は全部で${all.length}通りあります。このうち、${c.text}ものは、${outcomeLabels(target, labelOf, joiner).join('、')}の${target.length}通りです。`
      : combinationExplanation({ n, k, word: unit, sample }),
    feedback: {
      'duplicate-combination': `同じ組み合わせを2回作っているよ。${sample[0]}と${sample[1]}、${sample[1]}と${sample[0]}は同じ組み合わせだね。`,
      'order-violation': `${labels.join('・')}の順に整理しよう。前に出てきたものは、後ろに書かないよ。`,
    },
  };
  const q = buildTreeQuestion(spec);
  q.generationParams = { ...params, combinationRule: rule };
  q.templateId = templateId;
  return q;
}

const CHOOSE_TWO = { 1: [3, 4], 2: [5], 3: [6] };

export const combinationChooseTwo = {
  id: 'combination-choose-two',
  categoryGroup: 'combination',
  category: 'combination-choose',
  grades: ['elementary6', 'junior2'],
  supports: { tree: [1, 2, 3], table: [1, 2, 3] },
  generate({ type, difficulty, rng, pools }) {
    return combinationQuestion({ type, difficulty, rng, pools, n: pick(rng, CHOOSE_TWO[difficulty]), k: 2, templateId: this.id });
  },
};

export const combinationChooseThree = {
  id: 'combination-choose-three',
  categoryGroup: 'combination',
  category: 'combination-choose',
  grades: ['elementary6', 'junior2'],
  supports: { tree: [2, 3] },
  generate({ difficulty, rng, pools }) {
    return combinationQuestion({ type: 'tree', difficulty, rng, pools, n: difficulty === 2 ? 4 : 5, k: 3, templateId: this.id });
  },
};

function includeCondition(rng, include) {
  return (labels, theme) => {
    const x = pick(rng, labels);
    const name = theme.kind === 'people' ? san(x) : x;
    return include ? {
      rule: { type: 'contains', item: x },
      text: `${name}を必ずふくむ`,
      condition: { operation: 'countItem', item: x, comparison: 'greaterThanOrEqual', value: 1 },
      hint1: `${name}が入っている組み合わせを探そう。`,
      hint2: `${name}と、もう1つ（ほかのもの）の組み合わせを考えよう。`,
    } : {
      rule: { type: 'excludes', item: x },
      text: `${name}をふくまない`,
      condition: { operation: 'countItem', item: x, comparison: 'equal', value: 0 },
      hint1: `${name}が入っていない組み合わせを探そう。`,
      hint2: `${name}以外のものだけでできる組み合わせを考えよう。`,
    };
  };
}

const INCLUDE = { tree: { 2: [[4, 2], [5, 2]], 3: [[6, 2], [5, 3]] }, table: { 2: 5, 3: 6 } };

export const combinationInclude = {
  id: 'combination-include',
  categoryGroup: 'combination',
  category: 'combination-include',
  grades: ['elementary6', 'junior2'],
  supports: { tree: [2, 3], table: [2, 3] },
  generate({ type, difficulty, rng, pools }) {
    const [n, k] = type === 'table' ? [INCLUDE.table[difficulty], 2] : pick(rng, INCLUDE.tree[difficulty]);
    return combinationQuestion({ type, difficulty, rng, pools, n, k, cond: includeCondition(rng, true), templateId: this.id });
  },
};

export const combinationExclude = {
  id: 'combination-exclude',
  categoryGroup: 'combination',
  category: 'combination-exclude',
  grades: ['elementary6', 'junior2'],
  supports: { tree: [2, 3], table: [2, 3] },
  generate({ type, difficulty, rng, pools }) {
    const [n, k] = type === 'table' ? [INCLUDE.table[difficulty], 2] : pick(rng, INCLUDE.tree[difficulty]);
    return combinationQuestion({ type, difficulty, rng, pools, n, k, cond: includeCondition(rng, false), templateId: this.id });
  },
};

export const COMBINATION_TEMPLATES = [combinationChooseTwo, combinationChooseThree, combinationInclude, combinationExclude];
