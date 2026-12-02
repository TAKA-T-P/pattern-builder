/**
 * カテゴリ① カードの並べ方
 * - permutation-all       : カードをすべて並べる（3枚・樹形図）
 * - permutation-partial   : 何枚かを選んで並べる（樹形図は結果24通りまで、表は2枚のときのみ）
 * - permutation-condition : 指定したカードを含む・指定した位置にカードがある並べ方
 */
import { buildTreeQuestion } from '../tree-config-generator.js';
import { buildTableQuestion } from '../table-config-generator.js';
import { listExplanation, permutationExplanation } from '../explanation-generator.js';
import { rowCellRefs, targetCellRefs } from '../hint-generator.js';
import { pick, randInt } from '../../utils/random.js';
import {
  firstBranchHint, isGoodTarget, joinerFor, labelItems, listText, outcomeLabels, targetExampleHint,
  TEMPLATE_TREE_OUTCOMES,
} from './common.js';
import { enumerateTree } from '../tree-config-generator.js';
import { enumerateTable } from '../table-config-generator.js';

const NOTE = 'ただし、同じカードを2回使うことはできません。';

function pickCards(rng, pools, n, setId) {
  const set = setId ? pools.cardSets.find((s) => s.id === setId) : pick(rng, pools.cardSets);
  const labels = set.items.slice(0, n);
  const describe = set.describe.replace('{list}', listText(labels)).replace('{n}', String(n));
  return { set, labels, describe };
}

function levelLabels(k) {
  return Array.from({ length: k }, (_, i) => `${i + 1}枚目`);
}

/** 並べ方の樹形図問題（条件つきにも対応） */
export function treePermutation({
  difficulty, rng, pools, n, k, condition, templateId, params, setId,
}) {
  const { labels, describe } = pickCards(rng, pools, n, setId);
  const items = labelItems(labels, pools);
  const joiner = joinerFor(labels);
  const cond = condition?.(labels);
  const spec = {
    difficulty, rng, items, depth: k, levelLabels: levelLabels(k),
    choicesByLevel: Array.from({ length: k }, () => labels.slice()), allowReuse: false, resultJoiner: joiner,
    condition: cond?.condition,
  };
  const { all, target } = enumerateTree(spec);
  if (all.length > TEMPLATE_TREE_OUTCOMES) return null;
  if (cond && !isGoodTarget(all.length, target.length)) return null;
  const labelOf = (id) => id;
  const ask = cond ? `このうち、${cond.text}並べ方は何通りありますか。` : '並べ方は全部で何通りありますか。';
  const other = labels.filter((l) => l !== labels[0]);
  spec.text = {
    question: k === n
      ? `${describe}をすべて使って、横一列に並べます。${ask}`
      : `${describe}から${k}枚を取り出し、横一列に並べます。${ask}${NOTE}`,
    outcomeNoun: '並べ方',
    build: {
      hints: [
        { text: '前に使ったカードは、後ろには使えないよ。' },
        { text: `1枚目が${labels[0]}のとき、2枚目には${listText(other)}が使えるね。` },
        firstBranchHint(all, labelOf, '1枚目'),
      ],
    },
    select: cond ? {
      instruction: `${cond.text}並べ方をすべてタップして選ぼう。`,
      hints: [
        { text: cond.hint1 },
        { text: cond.hint2 },
        targetExampleHint(target, labelOf, joiner),
      ],
    } : undefined,
    count: {
      instruction: cond ? `${cond.text}並べ方は何通りあるかな？` : '並べ方は全部で何通りあるかな？',
      hints: cond
        ? [{ text: '選んだ結果の数を数えよう。' }, { text: '1枚目のカードごとに分けて数えよう。' }]
        : [{ text: '樹形図の一番右にある結果を数えよう。' }, { text: '1枚目のカードごとに、同じ数ずつ枝分かれしているね。' }],
    },
    explanation: cond
      ? `並べ方は全部で${all.length}通りあります。このうち、${cond.text}ものは、${outcomeLabels(target, labelOf, joiner).join('、')}の${target.length}通りです。`
      : permutationExplanation({ n, k, word: '枚', levelWords: levelLabels(k) }),
  };
  const q = buildTreeQuestion(spec);
  q.generationParams = { ...params, n, k, cards: labels, structure: 'permutation', rule: cond?.rule ?? null };
  q.templateId = templateId;
  return q;
}

/** 並べ方の表（2枚を並べる）問題 */
export function tablePermutation({
  difficulty, rng, pools, n, condition, templateId, params, setId,
}) {
  const { labels, describe } = pickCards(rng, pools, n, setId);
  const joiner = joinerFor(labels);
  const cond = condition?.(labels);
  const base = {
    rows: labels, columns: labels, rowTitle: '1枚目', columnTitle: '2枚目', cornerLabel: '1枚目＼2枚目',
    cellOperation: 'pair', pairJoiner: joiner, invalidCellPolicy: 'diagonal', orderMatters: true, condition: cond?.condition,
  };
  const { total, target, model } = enumerateTable(base);
  if (cond && !isGoodTarget(total, target)) return null;
  const ask = cond ? `このうち、${cond.text}並べ方は何通りありますか。` : '並べ方は全部で何通りありますか。';
  const spec = {
    ...base, difficulty, rng,
    text: {
      question: `${describe}から2枚を取り出し、横一列に並べます。${ask}${NOTE}`,
      outcomeNoun: '並べ方',
      fill: {
        instruction: '表の空欄をタップして、できる並べ方を入れよう。',
        hints: [
          { text: '行のカードが1枚目、列のカードが2枚目だよ。' },
          { text: `1枚目が${labels[0]}、2枚目が${labels[1]}なら「${labels[0]}${joiner}${labels[1]}」だね。` },
          { text: `1枚目が${labels[0]}の行を見てみよう。`, highlightCells: rowCellRefs(model, labels[0], 3) },
        ],
      },
      mark: {
        instruction: '並べ方を表すマスをすべてタップして選ぼう。',
        hints: [
          { text: '同じカードを2回使うマスは、並べ方にならないよ。' },
          { text: `「${labels[0]}${joiner}${labels[0]}」のように同じカードが並ぶマスは選ばないよ。` },
          { text: `1枚目が${labels[0]}の並べ方はこのマスだね。`, highlightCells: rowCellRefs(model, labels[0], 4) },
        ],
      },
      select: cond ? {
        instruction: `${cond.text}並べ方のマスをすべてタップして選ぼう。`,
        hints: [{ text: cond.hint1 }, { text: cond.hint2 }, { text: '例えば、このマスは条件に合うね。', highlightCells: targetCellRefs(model, 1) }],
      } : undefined,
      count: {
        instruction: cond ? `${cond.text}並べ方は何通りあるかな？` : '並べ方は全部で何通りあるかな？',
        hints: [{ text: '選んだマスの数を数えよう。' }, { text: '1行ずつ数えて、たし合わせよう。' }],
      },
      explanation: cond
        ? `並べ方は全部で${total}通りあります。このうち、${cond.text}ものは${target}通りです。表で条件に合うマスを1行ずつ数えると確かめられます。`
        : `${permutationExplanation({ n, k: 2, word: '枚', levelWords: ['1枚目', '2枚目'] })}表では、同じカードが並ぶ×のマスを除いた${total}マスになります。`,
    },
  };
  const q = buildTableQuestion(spec);
  q.generationParams = { ...params, n, k: 2, cards: labels, structure: 'permutation', rule: cond?.rule ?? null };
  q.templateId = templateId;
  return q;
}

export const permutationAll = {
  id: 'permutation-all',
  categoryGroup: 'permutation',
  category: 'card-permutation',
  grades: ['elementary6', 'junior2'],
  supports: { tree: [1, 2, 3] },
  generate({ difficulty, rng, pools }) {
    return treePermutation({ difficulty, rng, pools, n: 3, k: 3, templateId: this.id, params: {} });
  },
};

const PARTIAL_TREE = { 1: [[3, 2]], 2: [[4, 2], [4, 3]], 3: [[5, 2], [4, 3]] };
const PARTIAL_TABLE = { 1: 3, 2: 4, 3: 5 };

export const permutationPartial = {
  id: 'permutation-partial',
  categoryGroup: 'permutation',
  category: 'card-permutation',
  grades: ['elementary6', 'junior2'],
  supports: { tree: [1, 2, 3], table: [1, 2, 3] },
  generate({ type, difficulty, rng, pools }) {
    if (type === 'table') return tablePermutation({ difficulty, rng, pools, n: PARTIAL_TABLE[difficulty], templateId: this.id, params: {} });
    const [n, k] = pick(rng, PARTIAL_TREE[difficulty]);
    return treePermutation({ difficulty, rng, pools, n, k, templateId: this.id, params: {} });
  },
};

/** 条件：指定したカードを含む／指定した位置にある */
function cardCondition(rng, k) {
  const kind = pick(rng, ['contains', 'position']);
  return (labels) => {
    const card = pick(rng, labels);
    if (kind === 'contains') {
      return {
        rule: { type: 'contains', item: card },
        text: `${card}のカードを使う`,
        condition: { operation: 'countItem', item: card, comparison: 'greaterThanOrEqual', value: 1 },
        hint1: `${card}のカードがどこかに入っている並べ方を探そう。`,
        hint2: `${card}が1枚目にある場合と、それ以外の位置にある場合があるね。`,
      };
    }
    const index = randInt(rng, 0, k - 1);
    return {
      rule: { type: 'itemAt', index, item: card },
      text: `${index + 1}枚目が${card}になる`,
      condition: { operation: 'itemAt', index, comparison: 'equal', value: card },
      hint1: `${index + 1}枚目のカードだけに注目しよう。`,
      hint2: `${index + 1}枚目が${card}になっている結果を探そう。`,
    };
  };
}

const COND_TREE = { 2: [[4, 2]], 3: [[4, 3], [5, 2]] };
const COND_TABLE = { 2: 4, 3: 5 };

export const permutationCondition = {
  id: 'permutation-condition',
  categoryGroup: 'permutation',
  category: 'card-permutation-condition',
  grades: ['elementary6', 'junior2'],
  supports: { tree: [2, 3], table: [2, 3] },
  generate({ type, difficulty, rng, pools }) {
    if (type === 'table') {
      return tablePermutation({
        difficulty, rng, pools, n: COND_TABLE[difficulty], condition: cardCondition(rng, 2), templateId: this.id, params: {},
      });
    }
    const [n, k] = pick(rng, COND_TREE[difficulty]);
    return treePermutation({ difficulty, rng, pools, n, k, condition: cardCondition(rng, k), templateId: this.id, params: {} });
  },
};

export const PERMUTATION_TEMPLATES = [permutationAll, permutationPartial, permutationCondition];
