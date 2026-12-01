/**
 * 並べ方と組み合わせ方の比較問題。
 * 同じ人物・カードを使って「並べ方（順番・役割を区別する）」と「組み合わせ方（区別しない）」の
 * 2問を作る。1問目が並べ方、2問目が組み合わせ方で、2問は続けて出題する。
 * 2問目には比較解説のための情報（comparison）を持たせる（解説・再挑戦でも同じ内容を表示できる）。
 *
 * 2つを選ぶ場合だけを扱う（2つの並び方は AB・BA の2通りなので、組み合わせは並べ方の半分になる）。
 * 3つを選ぶ場合は6通りずつ重なるため、「組み合わせは並べ方の半分」と一般化しないよう、比較問題には使わない。
 */
import { peopleQuestion, SCENES } from './templates/people.js';
import { combinationQuestion } from './templates/combination.js';
import { tablePermutation, treePermutation } from './templates/permutation.js';
import { getTemplate } from './template-registry.js';
import { finalize, isAcceptable } from './question-generator.js';
import { pick } from '../utils/random.js';

const SIZE = { 1: 3, 2: 4, 3: 5 };

/**
 * 比較のテーマ
 * ordered: 並べ方の問題を作る関数 / unordered: 組み合わせ方の題材
 */
export const COMPARISON_THEMES = [
  {
    id: 'committee',
    orderedGroup: 'people',
    orderedTitle: '委員長・副委員長を選ぶ',
    unorderedTitle: '代表者を2人選ぶ',
    orderedNote: (a, b) => `委員長と副委員長を選ぶときは、${a}・${b}と${b}・${a}は別の選び方だね。`,
    unorderedNote: (a, b) => `でも、代表者を2人選ぶときは、どちらも${a}と${b}の組み合わせだから、同じ1通りになるよ。`,
    ordered: (ctx) => peopleQuestion({ ...ctx, k: 2, scene: SCENES.committee, templateId: 'people-roles' }),
    theme: { id: 'representatives', kind: 'people', intro: '{list}の{n}人の中から、代表者を{k}人選びます', unit: '人' },
    people: true,
  },
  {
    id: 'ranking',
    orderedGroup: 'people',
    orderedTitle: '1位・2位を決める',
    unorderedTitle: '入賞者を2人選ぶ',
    orderedNote: (a, b) => `1位と2位を決めるときは、${a}が1位で${b}が2位の場合と、${b}が1位で${a}が2位の場合は別だね。`,
    unorderedNote: (a, b) => `でも、入賞する2人を選ぶだけなら、どちらも${a}と${b}の2人だから、同じ1通りになるよ。`,
    ordered: (ctx) => peopleQuestion({ ...ctx, k: 2, scene: SCENES.ranking, templateId: 'people-roles' }),
    theme: { id: 'prize', kind: 'people', intro: '{list}の{n}人がかけっこをします。この中から、入賞する{k}人を選びます（順位は考えません）', unit: '人' },
    people: true,
  },
  {
    id: 'relay',
    orderedGroup: 'people',
    orderedTitle: 'リレーの走る順番を決める',
    unorderedTitle: 'リレーの出場者を選ぶ',
    orderedNote: (a, b) => `走る順番を決めるときは、${a}→${b}と${b}→${a}は別の順番だね。`,
    unorderedNote: (a, b) => `でも、出場する2人を選ぶだけなら、どちらも${a}と${b}の2人だから、同じ1通りになるよ。`,
    ordered: (ctx) => peopleQuestion({ ...ctx, k: 2, scene: SCENES.relay, templateId: 'people-relay' }),
    theme: { id: 'relay-members', kind: 'people', intro: '{list}の{n}人の中から、リレーに出場する{k}人を選びます（走る順番は考えません）', unit: '人' },
    people: true,
  },
  {
    id: 'cards',
    orderedGroup: 'permutation',
    orderedTitle: 'カード2枚を並べる',
    unorderedTitle: 'カード2枚を選ぶ',
    orderedNote: (a, b) => `カードを並べるときは、${a}${b}と${b}${a}は別の並べ方だね。`,
    unorderedNote: (a, b) => `でも、2枚を選ぶだけなら、どちらも${a}と${b}の2枚だから、同じ1通りになるよ。`,
    ordered: (ctx) => (ctx.type === 'table'
      ? tablePermutation({ ...ctx, setId: 'letters', templateId: 'permutation-partial', params: {} })
      : treePermutation({ ...ctx, k: 2, setId: 'letters', templateId: 'permutation-partial', params: {} })),
    theme: { id: 'cards', kind: 'things', items: ['A', 'B', 'C', 'D', 'E'], intro: '{list}の{n}枚のカードから、{k}枚を選びます（並べる順番は考えません）', unit: '枚' },
    people: false,
  },
];

/** 選ばれているカテゴリで作れる比較のテーマ */
export function availableComparisonThemes(orderedGroups) {
  return COMPARISON_THEMES.filter((t) => orderedGroups.includes(t.orderedGroup));
}

/**
 * 比較問題の2問を作る。作れない場合は null。
 * @param {object} p { type, difficulty, rng, pools, orderedGroups, exclude }
 */
export function generateComparisonPair({
  type, difficulty, rng, pools, orderedGroups, exclude,
}) {
  const themes = availableComparisonThemes(orderedGroups);
  if (!themes.length) return null;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const theme = pick(rng, themes);
    const n = SIZE[difficulty];
    const labels = theme.people ? pools.people.slice(0, n) : theme.theme.items.slice(0, n);
    const rawOrdered = theme.ordered({ type, difficulty, rng, pools, n, labels });
    const rawUnordered = combinationQuestion({
      type, difficulty, rng, pools, n, k: 2, theme: theme.theme, labels, templateId: 'combination-choose-two',
    });
    if (!rawOrdered || !rawUnordered) continue;
    const ordered = finalize(rawOrdered, getTemplate(rawOrdered.templateId), { type, difficulty });
    const unordered = finalize(rawUnordered, getTemplate('combination-choose-two'), { type, difficulty });
    if (!isAcceptable(ordered, exclude) || !isAcceptable(unordered, exclude)) continue;

    const groupId = `cmp-${ordered.id}`;
    const name = (l) => (theme.people ? `${l}さん` : l);
    const [a, b] = labels;
    ordered.comparisonGroupId = groupId;
    ordered.comparisonRole = 'ordered';
    unordered.comparisonGroupId = groupId;
    unordered.comparisonRole = 'unordered';
    unordered.comparison = {
      orderedTitle: theme.orderedTitle,
      unorderedTitle: theme.unorderedTitle,
      orderedCount: ordered.totalCount,
      unorderedCount: unordered.totalCount,
      sample: [a, b],
      orderedNote: theme.orderedNote(name(a), name(b)),
      unorderedNote: theme.unorderedNote(name(a), name(b)),
      division: `${ordered.totalCount} ÷ 2 ＝ ${unordered.totalCount}`,
    };
    ordered.comparisonNext = theme.unorderedTitle;
    return [ordered, unordered];
  }
  return null;
}
