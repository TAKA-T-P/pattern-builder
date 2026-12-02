/**
 * カテゴリ③ 人の並び方・役割
 * - people-roles     : 役割を決める（委員長・副委員長・書記、1位・2位・3位）
 * - people-lineup    : 何人かを選んで一列に並ぶ
 * - people-relay     : リレーの走順を決める
 * - people-condition : 指定した人が先頭になる・指定した人が選ばれる
 * 同じ2人が選ばれても、役割（順番）が違えば別の場合になることを、ヒント・解説で強調する。
 */
import { buildTreeQuestion, enumerateTree } from '../tree-config-generator.js';
import { buildTableQuestion, enumerateTable } from '../table-config-generator.js';
import { permutationExplanation } from '../explanation-generator.js';
import { rowCellRefs, targetCellRefs } from '../hint-generator.js';
import { pick } from '../../utils/random.js';
import {
  firstBranchHint, isGoodTarget, listText, outcomeLabels, personItems, san, targetExampleHint,
  TEMPLATE_TREE_OUTCOMES,
} from './common.js';

function peopleText(labels) {
  return `${listText(labels.map(san))}の${labels.length}人`;
}

/**
 * 人を順番（役割）つきで選ぶ問題の共通処理
 * scene: { levelLabels, question(labels), ask, noun, roleHint }
 */
export function peopleQuestion({
  type, difficulty, rng, pools, n, k, scene, cond, templateId, labels: fixedLabels,
}) {
  const labels = fixedLabels ?? pools.people.slice(0, n);
  const c = cond ? cond(labels) : null;
  const levelLabels = scene.levelLabels.slice(0, k);
  const ask = c
    ? `このうち、${c.text}${scene.noun}は何通りありますか。`
    : `${scene.noun}は全部で何通りありますか。`;
  const question = `${scene.intro(labels, levelLabels)}${ask}`;
  const params = { n, k, people: labels, structure: 'permutation', scene: scene.id, rule: c?.rule ?? null };
  const roleHint = scene.roleHint(labels, levelLabels);

  if (type === 'table') {
    if (k !== 2) return null;
    const base = {
      rows: labels, columns: labels, rowTitle: levelLabels[0], columnTitle: levelLabels[1], cornerLabel: '',
      cellOperation: 'pair', pairJoiner: '', invalidCellPolicy: 'diagonal', orderMatters: true, condition: c?.condition,
    };
    const { total, target, model } = enumerateTable(base);
    if (c && !isGoodTarget(total, target)) return null;
    const q = buildTableQuestion({
      ...base, difficulty, rng,
      text: {
        question,
        outcomeNoun: scene.outcomeNoun,
        fill: {
          instruction: `表の空欄をタップして、${levelLabels[0]}と${levelLabels[1]}の組を入れよう。`,
          hints: [
            { text: `行の人が${levelLabels[0]}、列の人が${levelLabels[1]}だよ。` },
            { text: `${levelLabels[0]}が${san(labels[0])}、${levelLabels[1]}が${san(labels[1])}なら「${labels[0]}${labels[1]}」だね。` },
            { text: `${levelLabels[0]}が${san(labels[0])}の行を見てみよう。`, highlightCells: rowCellRefs(model, labels[0], 3) },
          ],
        },
        mark: {
          instruction: `${scene.noun}を表すマスをすべてタップして選ぼう。`,
          hints: [
            { text: `1人で${levelLabels[0]}と${levelLabels[1]}の両方になることはできないよ。` },
            { text: roleHint },
            { text: `${levelLabels[0]}が${san(labels[0])}のときはこのマスだね。`, highlightCells: rowCellRefs(model, labels[0], 4) },
          ],
        },
        select: c ? {
          instruction: `${c.text}${scene.noun}のマスをすべてタップして選ぼう。`,
          hints: [{ text: c.hint1 }, { text: c.hint2 }, { text: '例えば、このマスは条件に合うね。', highlightCells: targetCellRefs(model, 1) }],
        } : undefined,
        count: {
          instruction: c ? `${c.text}${scene.noun}は何通りあるかな？` : `${scene.noun}は全部で何通りあるかな？`,
          hints: [{ text: '選んだマスの数を数えよう。' }, { text: '1行ずつ数えて、たし合わせよう。' }],
        },
        explanation: c
          ? `${scene.noun}は全部で${total}通りあります。このうち、${c.text}ものは${target}通りです。`
          : `${permutationExplanation({ n, k: 2, word: '人', levelWords: levelLabels })}${roleHint}`,
      },
    });
    q.generationParams = params;
    q.templateId = templateId;
    return q;
  }

  const items = personItems(labels, pools);
  const spec = {
    difficulty, rng, items, depth: k, levelLabels,
    choicesByLevel: Array.from({ length: k }, () => labels.slice()), allowReuse: false, resultJoiner: '',
    condition: c?.condition,
  };
  const { all, target } = enumerateTree(spec);
  if (all.length > TEMPLATE_TREE_OUTCOMES) return null;
  if (c && !isGoodTarget(all.length, target.length)) return null;
  const labelOf = (id) => id;
  spec.text = {
    question,
    outcomeNoun: scene.outcomeNoun,
    build: {
      hints: [
        { text: `前に選ばれた人は、後ろの${levelLabels[1]}${k > 2 ? 'など' : ''}にはなれないよ。` },
        { text: roleHint },
        firstBranchHint(all, labelOf, levelLabels[0]),
      ],
    },
    select: c ? {
      instruction: `${c.text}${scene.noun}をすべてタップして選ぼう。`,
      hints: [{ text: c.hint1 }, { text: c.hint2 }, targetExampleHint(target, labelOf, '')],
    } : undefined,
    count: {
      instruction: c ? `${c.text}${scene.noun}は何通りあるかな？` : `${scene.noun}は全部で何通りあるかな？`,
      hints: c
        ? [{ text: '選んだ結果の数を数えよう。' }, { text: `${levelLabels[0]}ごとに分けて数えよう。` }]
        : [{ text: '樹形図の一番右にある結果を数えよう。' }, { text: `${levelLabels[0]}ごとに、同じ数ずつ枝分かれしているね。` }],
    },
    explanation: c
      ? `${scene.noun}は全部で${all.length}通りあります。このうち、${c.text}ものは、${outcomeLabels(target, labelOf, '').join('、')}の${target.length}通りです。`
      : `${permutationExplanation({ n, k, word: '人', levelWords: levelLabels })}${roleHint}`,
  };
  const q = buildTreeQuestion(spec);
  q.generationParams = params;
  q.templateId = templateId;
  return q;
}

/** 場面（問題文・階層の見出し） */
export const SCENES = {
  committee: {
    id: 'committee',
    levelLabels: ['委員長', '副委員長', '書記'],
    noun: '選び方',
    outcomeNoun: '選び方',
    intro: (labels, roles) => `${peopleText(labels)}の中から、${roles.join('と')}を1人ずつ選びます。`,
    roleHint: (labels, roles) => `${san(labels[0])}と${san(labels[1])}が選ばれても、${san(labels[0])}が${roles[0]}の場合と、${san(labels[1])}が${roles[0]}の場合は別の選び方だよ。`,
  },
  ranking: {
    id: 'ranking',
    levelLabels: ['1位', '2位', '3位'],
    noun: '順位のつき方',
    outcomeNoun: '順位のつき方',
    intro: (labels, roles) => `${peopleText(labels)}がかけっこをします。${roles.join('と')}になる人を考えます（同じ順位の人はいないものとします）。`,
    roleHint: (labels) => `${san(labels[0])}が1位で${san(labels[1])}が2位の場合と、${san(labels[1])}が1位で${san(labels[0])}が2位の場合は別のつき方だよ。`,
  },
  lineup: {
    id: 'lineup',
    levelLabels: ['1番目', '2番目', '3番目'],
    noun: '並び方',
    outcomeNoun: '並び方',
    intro: (labels, roles) => `${peopleText(labels)}の中から${roles.length}人を選んで、横一列に並びます。`,
    roleHint: (labels) => `${san(labels[0])}・${san(labels[1])}の順と、${san(labels[1])}・${san(labels[0])}の順は別の並び方だよ。`,
  },
  relay: {
    id: 'relay',
    levelLabels: ['第1走者', '第2走者', '第3走者'],
    noun: '走る順番',
    outcomeNoun: '走る順番',
    intro: (labels, roles) => (labels.length === roles.length
      ? `${peopleText(labels)}でリレーをします。${roles.join('・')}の走る順番を決めます。`
      : `${peopleText(labels)}の中から${roles.length}人を選んで、リレーの${roles.join('・')}を決めます。`),
    roleHint: (labels) => `同じ人たちが走っても、走る順番が変われば別の順番だよ（${san(labels[0])}→${san(labels[1])} と ${san(labels[1])}→${san(labels[0])} は別）。`,
  },
};

const ROLES = { tree: { 1: [[3, 2]], 2: [[4, 2], [4, 3]], 3: [[5, 2]] }, table: { 1: 3, 2: 4, 3: 5 } };

export const peopleRoles = {
  id: 'people-roles',
  categoryGroup: 'people',
  category: 'role-assignment',
  grades: ['elementary6', 'junior2'],
  supports: { tree: [1, 2, 3], table: [1, 2, 3] },
  generate({ type, difficulty, rng, pools }) {
    const scene = SCENES[pick(rng, ['committee', 'ranking'])];
    const [n, k] = type === 'table' ? [ROLES.table[difficulty], 2] : pick(rng, ROLES.tree[difficulty]);
    return peopleQuestion({ type, difficulty, rng, pools, n, k, scene, templateId: this.id });
  },
};

const LINEUP = { tree: { 2: [[4, 2], [4, 3]], 3: [[5, 2], [4, 3]] }, table: { 2: 4, 3: 5 } };

export const peopleLineup = {
  id: 'people-lineup',
  categoryGroup: 'people',
  category: 'person-permutation',
  grades: ['elementary6', 'junior2'],
  supports: { tree: [2, 3], table: [2, 3] },
  generate({ type, difficulty, rng, pools }) {
    const [n, k] = type === 'table' ? [LINEUP.table[difficulty], 2] : pick(rng, LINEUP.tree[difficulty]);
    return peopleQuestion({ type, difficulty, rng, pools, n, k, scene: SCENES.lineup, templateId: this.id });
  },
};

export const peopleRelay = {
  id: 'people-relay',
  categoryGroup: 'people',
  category: 'relay-order',
  grades: ['elementary6', 'junior2'],
  supports: { tree: [1, 2, 3] },
  generate({ difficulty, rng, pools }) {
    // ★：3人全員の走順（6通り）／★★・★★★：4人から3人を選んで走順を決める（24通り）
    const [n, k] = difficulty === 1 ? [3, 3] : [4, 3];
    return peopleQuestion({ type: 'tree', difficulty, rng, pools, n, k, scene: SCENES.relay, templateId: this.id });
  },
};

/** 条件：指定した人が先頭（1つ目の役割）になる／指定した人が選ばれる */
function personCondition(rng, scene) {
  const kind = pick(rng, ['first', 'chosen']);
  return (labels) => {
    const p = pick(rng, labels);
    const role = scene.levelLabels[0];
    if (kind === 'first') {
      return {
        rule: { type: 'itemAt', index: 0, item: p },
        text: `${san(p)}が${role}になる`,
        condition: { operation: 'itemAt', index: 0, comparison: 'equal', value: p },
        hint1: `${role}が${san(p)}の結果だけを探そう。`,
        hint2: `樹形図（表）の${role}の位置に${p}がある結果だね。`,
      };
    }
    return {
      rule: { type: 'contains', item: p },
      text: `${san(p)}が選ばれる`,
      condition: { operation: 'countItem', item: p, comparison: 'greaterThanOrEqual', value: 1 },
      hint1: `${san(p)}がどこかに入っている結果を探そう。`,
      hint2: `${san(p)}が${role}の場合と、それ以外の場合があるね。`,
    };
  };
}

const COND = { tree: { 2: [[4, 2]], 3: [[4, 3], [5, 2]] }, table: { 2: 4, 3: 5 } };

export const peopleCondition = {
  id: 'people-condition',
  categoryGroup: 'people',
  category: 'person-permutation-condition',
  grades: ['elementary6', 'junior2'],
  supports: { tree: [2, 3], table: [2, 3] },
  generate({ type, difficulty, rng, pools }) {
    const [n, k] = type === 'table' ? [COND.table[difficulty], 2] : pick(rng, COND.tree[difficulty]);
    const scene = k === 3 ? SCENES.lineup : SCENES[pick(rng, ['committee', 'ranking', 'lineup'])];
    return peopleQuestion({ type, difficulty, rng, pools, n, k, scene, cond: personCondition(rng, scene), templateId: this.id });
  },
};

export const PEOPLE_TEMPLATES = [peopleRoles, peopleLineup, peopleRelay, peopleCondition];
