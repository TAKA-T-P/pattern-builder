/**
 * カテゴリ④ メニュー・服装（異なるグループから1つずつ選ぶ）
 * - menu-two-groups   : 2つのグループから1つずつ（樹形図・表）
 * - menu-three-groups : 3つのグループから1つずつ（樹形図のみ）
 * - menu-condition    : 指定したものを選ぶ・指定した組み合わせを除く
 * 樹形図・表では短い表示ラベル（「ごはん」「赤」など）、問題文では正式な名前を使う。
 * グループの順番（主食→おかず→飲み物）は入れ替えない。
 */
import { buildTreeQuestion, enumerateTree } from '../tree-config-generator.js';
import { buildTableQuestion, enumerateTable } from '../table-config-generator.js';
import { productExplanation } from '../explanation-generator.js';
import { rowCellRefs, targetCellRefs } from '../hint-generator.js';
import { pick, sampleInOrder } from '../../utils/random.js';
import { firstBranchHint, isGoodTarget, listText, outcomeLabels, targetExampleHint, TEMPLATE_TREE_OUTCOMES } from './common.js';

/** テーマから、指定した数のグループ・項目を選ぶ（グループの順番は保つ） */
function chooseGroups(rng, pools, sizes, themeId) {
  const themes = pools.menuThemes.filter((t) => (!themeId || t.id === themeId) && t.groups.length >= sizes.length
    && sizes.every((s, i) => t.groups[i].items.length >= s));
  if (!themes.length) return null;
  const theme = pick(rng, themes);
  const groups = theme.groups.slice(0, sizes.length).map((g, gi) => {
    const chosen = sampleInOrder(rng, g.items, sizes[gi]);
    return {
      name: g.name,
      items: chosen.map((it) => ({ id: `g${gi + 1}-${it.label}`, label: it.label, full: it.full, group: g.name })),
    };
  });
  return { theme, groups };
}

function groupsText(groups) {
  return groups.map((g) => `${listText(g.items.map((i) => i.full))}の${g.items.length}種類の${g.name}`).join('と、');
}

/**
 * パターン・クエストのステージで題材（テーマ）を指定したとき（params.themeIds）に、その中から1つ選ぶ。
 * 指定がなければ undefined（これまでどおり、すべてのテーマから選ぶ。乱数も消費しない）
 */
function themeFromParams(rng, params) {
  const ids = params?.themeIds;
  return Array.isArray(ids) && ids.length ? pick(rng, ids) : undefined;
}

/** cond: (groups, rng) => { rule, text, condition, hint1, hint2 } */
export function menuQuestion({
  type, difficulty, rng, pools, sizes, cond, templateId, themeId,
}) {
  const chosen = chooseGroups(rng, pools, sizes, themeId);
  if (!chosen) return null;
  const { theme, groups } = chosen;
  const c = cond ? cond(groups) : null;
  const ask = c ? `このうち、${c.text}選び方は何通りありますか。` : '選び方は全部で何通りありますか。';
  const question = `${theme.title}を考えます。${groupsText(groups)}から、それぞれ1つずつ選びます。${ask}`;
  const allItems = groups.flatMap((g) => g.items);
  const labelOf = (id) => allItems.find((i) => i.id === id)?.label ?? id;
  const params = {
    sizes, theme: theme.id, groups: groups.map((g) => g.items.map((i) => i.id)), structure: 'product', rule: c?.rule ?? null,
  };
  const explain = productExplanation({ groups: groups.map((g) => ({ name: g.name, size: g.items.length })) });

  if (type === 'table') {
    if (groups.length !== 2) return null;
    const axis = (g) => g.items.map((i) => ({ id: i.id, label: i.label, value: i.id }));
    const base = {
      rows: axis(groups[0]), columns: axis(groups[1]), rowTitle: groups[0].name, columnTitle: groups[1].name, cornerLabel: '',
      cellOperation: 'pair', pairJoiner: '・', invalidCellPolicy: 'none', orderMatters: true, condition: c?.condition,
    };
    const { total, target, model } = enumerateTable(base);
    if (c && !isGoodTarget(total, target)) return null;
    const first = groups[0].items[0];
    const q = buildTableQuestion({
      ...base, difficulty, rng,
      text: {
        question,
        outcomeNoun: '選び方',
        fill: {
          instruction: '表の空欄をタップして、選び方を入れよう。',
          hints: [
            { text: `行が${groups[0].name}、列が${groups[1].name}だよ。` },
            { text: `${first.label}と${groups[1].items[0].label}を選ぶと「${first.label}・${groups[1].items[0].label}」だね。` },
            { text: `${first.label}の行を見てみよう。`, highlightCells: rowCellRefs(model, first.id, 3) },
          ],
        },
        mark: { instruction: '選び方を表すマスをすべてタップして選ぼう。', hints: [{ text: 'どのマスも1つの選び方を表しているよ。' }] },
        select: c ? {
          instruction: `${c.text}選び方のマスをすべてタップして選ぼう。`,
          hints: [{ text: c.hint1 }, { text: c.hint2 }, { text: '例えば、このマスは条件に合うね。', highlightCells: targetCellRefs(model, 1) }],
        } : undefined,
        count: {
          instruction: c ? `${c.text}選び方は何通りあるかな？` : '選び方は全部で何通りあるかな？',
          hints: [{ text: c ? '選んだマスの数を数えよう。' : '表のマスの数を数えよう。' }, { text: '行の数と列の数に注目しよう。' }],
        },
        explanation: c ? `選び方は全部で${total}通りあります。このうち、${c.text}ものは${target}通りです。${c.explain ?? ''}` : explain,
      },
    });
    q.generationParams = params;
    q.templateId = templateId;
    return q;
  }

  const spec = {
    difficulty, rng, items: allItems, depth: groups.length, levelLabels: groups.map((g) => g.name),
    choicesByLevel: groups.map((g) => g.items.map((i) => i.id)), allowReuse: false, resultJoiner: '・',
    condition: c?.condition,
  };
  const { all, target } = enumerateTree(spec);
  if (all.length > TEMPLATE_TREE_OUTCOMES) return null;
  if (c && !isGoodTarget(all.length, target.length)) return null;
  spec.text = {
    question,
    outcomeNoun: '選び方',
    build: {
      hints: [
        { text: `まず${groups[0].name}を1つ決めて、それぞれに${groups[1].name}を組み合わせよう。` },
        { text: `${groups[0].name}が${groups[0].items[0].label}のとき、${groups[1].name}は${listText(groups[1].items.map((i) => i.label))}の${groups[1].items.length}通りだね。` },
        firstBranchHint(all, labelOf, groups[0].name),
      ],
    },
    select: c ? {
      instruction: `${c.text}選び方をすべてタップして選ぼう。`,
      hints: [{ text: c.hint1 }, { text: c.hint2 }, targetExampleHint(target, labelOf, '・')],
    } : undefined,
    count: {
      instruction: c ? `${c.text}選び方は何通りあるかな？` : '選び方は全部で何通りあるかな？',
      hints: c
        ? [{ text: '選んだ結果の数を数えよう。' }, { text: `${groups[0].name}ごとに分けて数えよう。` }]
        : [{ text: '樹形図の一番右にある結果を数えよう。' }, { text: `${groups[0].name}ごとに、同じ数ずつ枝分かれしているね。` }],
    },
    explanation: c
      ? `選び方は全部で${all.length}通りあります。このうち、${c.text}ものは、${outcomeLabels(target, labelOf, '・').join('、')}の${target.length}通りです。`
      : explain,
  };
  const q = buildTreeQuestion(spec);
  q.generationParams = params;
  q.templateId = templateId;
  return q;
}

const TWO = { 1: [[2, 2], [3, 2], [2, 3]], 2: [[3, 2], [3, 3], [4, 3], [3, 4], [4, 2]], 3: [[4, 4], [4, 3], [3, 4]] };

export const menuTwoGroups = {
  id: 'menu-two-groups',
  categoryGroup: 'menu',
  category: 'menu-choice',
  grades: ['elementary6', 'junior2'],
  supports: { tree: [1, 2, 3], table: [1, 2] },
  generate({ type, difficulty, rng, pools, params }) {
    return menuQuestion({
      type, difficulty, rng, pools, sizes: pick(rng, TWO[difficulty]), templateId: this.id, themeId: themeFromParams(rng, params),
    });
  },
};

const THREE = { 2: [[2, 2, 2], [3, 2, 2], [2, 3, 2]], 3: [[3, 2, 2], [3, 3, 2], [2, 3, 3], [4, 3, 2]] };

export const menuThreeGroups = {
  id: 'menu-three-groups',
  categoryGroup: 'menu',
  category: 'menu-choice',
  grades: ['elementary6', 'junior2'],
  supports: { tree: [2, 3] },
  generate({ difficulty, rng, pools, params }) {
    return menuQuestion({
      type: 'tree', difficulty, rng, pools, sizes: pick(rng, THREE[difficulty]), templateId: this.id, themeId: themeFromParams(rng, params),
    });
  },
};

function buildMenuCondition(rng, difficulty, kinds = null) {
  // kinds（パターン・クエストのステージで条件の種類を指定するとき）：'chosen'（選ぶ）・'notChosen'（選ばない）・'exclude'（組み合わせを除く）
  const kind = kinds?.length ? pick(rng, kinds) : (difficulty === 3 ? pick(rng, ['chosen', 'exclude']) : 'chosen');
  return (groups) => {
    if (kind === 'notChosen') {
      const g = pick(rng, groups);
      const x = pick(rng, g.items);
      return {
        rule: { type: 'notContains', item: x.id },
        text: `${x.full}を選ばない`,
        condition: { operation: 'countItem', item: x.id, comparison: 'equal', value: 0 },
        hint1: `${g.name}が${x.label}ではない選び方を探そう。`,
        hint2: `${g.name}が${x.label}になっている選び方は、条件に合わないね。`,
      };
    }
    if (kind === 'chosen') {
      const g = pick(rng, groups);
      const x = pick(rng, g.items);
      return {
        rule: { type: 'contains', item: x.id },
        text: `${x.full}を選ぶ`,
        condition: { operation: 'countItem', item: x.id, comparison: 'greaterThanOrEqual', value: 1 },
        hint1: `${g.name}が${x.label}になっている選び方を探そう。`,
        hint2: `${g.name}を${x.label}に決めると、ほかのグループの選び方だけが残るね。`,
      };
    }
    const a = pick(rng, groups[0].items);
    const b = pick(rng, groups[1].items);
    return {
      rule: { type: 'excludePair', items: [a.id, b.id] },
      // 「AとBの組み合わせをふくまない」は「AもBもふくまない」とも読めるので、除くものをはっきり書く
      text: `${a.full}と${b.full}を両方とも選ぶ組み合わせ以外の`,
      condition: {
        logic: 'or',
        conditions: [
          { operation: 'countItem', item: a.id, comparison: 'equal', value: 0 },
          { operation: 'countItem', item: b.id, comparison: 'equal', value: 0 },
        ],
      },
      hint1: `${a.label}と${b.label}を両方とも選んでいる選び方だけを除こう。`,
      hint2: `${a.label}だけ、または${b.label}だけを選んでいるものは除かないよ。`,
      explain: `${a.full}と${b.full}の両方を選ぶ選び方を、全部の選び方から除いて求めることもできます。`,
    };
  };
}

const COND_SIZES = { tree: { 2: [[3, 2], [3, 3]], 3: [[3, 3], [4, 3], [3, 2, 2]] }, table: { 2: [[3, 2], [3, 3]], 3: [[3, 3], [4, 3]] } };

export const menuCondition = {
  id: 'menu-condition',
  categoryGroup: 'menu',
  category: 'menu-condition',
  grades: ['elementary6', 'junior2'],
  supports: { tree: [2, 3], table: [2, 3] },
  generate({ type, difficulty, rng, pools, params }) {
    return menuQuestion({
      type,
      difficulty,
      rng,
      pools,
      sizes: pick(rng, COND_SIZES[type][difficulty]),
      cond: buildMenuCondition(rng, difficulty, params?.conditionKinds),
      templateId: this.id,
      themeId: themeFromParams(rng, params),
    });
  },
};

export const MENU_TEMPLATES = [menuTwoGroups, menuThreeGroups, menuCondition];
