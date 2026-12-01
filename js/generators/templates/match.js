/**
 * カテゴリ⑥ 試合の組み合わせ（表のみ）
 * - match-round-robin : 総当たり戦の試合数
 * - match-include     : 指定したチームが出る試合
 * - match-exclude     : 指定したチームが出ない試合
 * ★は「表の右上の部分を使う」整理（upper-triangle）、★★以上は右上・左下のどちらでもよい（any-orientation）。
 * 対称な2マス（AB と BA）を両方選ぶと重複として指摘する。
 */
import { buildTableQuestion, enumerateTable } from '../table-config-generator.js';
import { rowCellRefs, targetCellRefs } from '../hint-generator.js';
import { pick } from '../../utils/random.js';
import { isGoodTarget, listText } from './common.js';

const SPORTS = ['サッカー', 'バスケットボール', 'ドッジボール', 'バレーボール', '卓球'];

export function matchQuestion({
  difficulty, rng, pools, n, cond, templateId,
}) {
  const teams = pools.teams.slice(0, n);
  const sport = pick(rng, SPORTS);
  const c = cond ? cond(teams) : null;
  const base = {
    rows: teams, columns: teams, rowTitle: 'チーム', columnTitle: '対戦相手', cornerLabel: '',
    cellOperation: 'pair', pairJoiner: '', invalidCellPolicy: 'diagonal', orderMatters: false, condition: c?.condition,
  };
  const { total, target, model } = enumerateTable(base);
  if (c && !isGoodTarget(total, target)) return null;
  const upper = difficulty === 1;
  const ask = c ? `このうち、${c.text}試合は何試合ありますか。` : '試合は全部で何試合ありますか。';
  const pairs = n * (n - 1);
  const q = buildTableQuestion({
    ...base, difficulty, rng,
    text: {
      question: `${listText(teams)}の${n}チームで、${sport}の総当たり戦（リーグ戦）をします。どのチームとも1回ずつ試合をします。${ask}`,
      outcomeNoun: '試合',
      countUnit: '試合',
      fill: {
        instruction: '表の空欄をタップして、試合の組み合わせを入れよう。',
        hints: [
          { text: '行のチームと列のチームの試合だよ。' },
          { text: `${teams[0]}と${teams[1]}の試合は「${teams[0]}${teams[1]}」だね。` },
          { text: `${teams[0]}の行を見てみよう。`, highlightCells: rowCellRefs(model, teams[0], 3) },
        ],
      },
      mark: {
        instruction: upper
          ? '表の右上の部分（×の右上）を使って、試合を表すマスを1試合につき1マスずつ選ぼう。'
          : '試合を表すマスを、1試合につき1マスずつ選ぼう。',
        hints: [
          { text: '自分のチームとは試合をしないので、×のマスは使わないよ。' },
          { text: `「${teams[0]}${teams[1]}」と「${teams[1]}${teams[0]}」は同じ試合だね。どちらか一方だけを選ぼう。` },
          { text: `${teams[0]}の試合はこのマスだね。`, highlightCells: rowCellRefs(model, teams[0], 5) },
        ],
      },
      select: c ? {
        instruction: `${c.text}試合のマスを、1試合につき1マスずつ選ぼう。`,
        hints: [{ text: c.hint1 }, { text: c.hint2 }, { text: '例えば、このマスの試合は条件に合うね。', highlightCells: targetCellRefs(model, 1) }],
      } : undefined,
      count: {
        instruction: c ? `${c.text}試合は何試合あるかな？` : '試合は全部で何試合あるかな？',
        hints: [{ text: '選んだマスの数を数えよう。' }, { text: '同じ試合を2回数えていないか確かめよう。' }],
      },
      explanation: c
        ? `試合は全部で${total}試合あります。このうち、${c.text}試合は${target}試合です。${c.explain}`
        : `表の×以外の${pairs}マスでは、「${teams[0]}${teams[1]}」と「${teams[1]}${teams[0]}」のように同じ試合を2回ずつ数えているので、${pairs} ÷ 2 ＝ ${total}（試合）です。`,
      feedback: { 'duplicate-cell': `同じ試合を2回選んでいるよ。「${teams[0]}${teams[1]}」と「${teams[1]}${teams[0]}」は同じ試合だね。` },
    },
  });
  q.generationParams = { n, teams, structure: 'combination', k: 2, rule: c?.rule ?? null };
  q.templateId = templateId;
  return q;
}

const SIZES = { 1: [3, 4], 2: [5], 3: [6] };

export const matchRoundRobin = {
  id: 'match-round-robin',
  categoryGroup: 'match',
  category: 'round-robin',
  grades: ['elementary6', 'junior2'],
  supports: { table: [1, 2, 3] },
  generate({ difficulty, rng, pools }) {
    return matchQuestion({ difficulty, rng, pools, n: pick(rng, SIZES[difficulty]), templateId: this.id });
  },
};

export const matchInclude = {
  id: 'match-include',
  categoryGroup: 'match',
  category: 'round-robin-include',
  grades: ['elementary6', 'junior2'],
  supports: { table: [3] },
  generate({ difficulty, rng, pools }) {
    const n = pick(rng, [5, 6]);
    const cond = (teams) => {
      const x = pick(rng, teams);
      return {
        rule: { type: 'contains', item: x },
        text: `${x}チームが出る`,
        condition: { operation: 'countItem', item: x, comparison: 'greaterThanOrEqual', value: 1 },
        hint1: `${x}チームの試合を探そう。${x}の行と${x}の列に注目しよう。`,
        hint2: `${x}チームは、ほかの${n - 1}チームと1回ずつ試合をするね。`,
        explain: `${x}チームは、ほかの${n - 1}チームと1回ずつ試合をするので${n - 1}試合です。`,
      };
    };
    return matchQuestion({ difficulty, rng, pools, n, cond, templateId: this.id });
  },
};

export const matchExclude = {
  id: 'match-exclude',
  categoryGroup: 'match',
  category: 'round-robin-exclude',
  grades: ['elementary6', 'junior2'],
  supports: { table: [3] },
  generate({ difficulty, rng, pools }) {
    const n = pick(rng, [5, 6]);
    const cond = (teams) => {
      const x = pick(rng, teams);
      return {
        rule: { type: 'excludes', item: x },
        text: `${x}チームが出ない`,
        condition: { operation: 'countItem', item: x, comparison: 'equal', value: 0 },
        hint1: `${x}チームが出ない試合は、${x}以外の${n - 1}チームどうしの試合だね。`,
        hint2: `${x}の行と${x}の列のマスは選ばないよ。`,
        explain: `${x}以外の${n - 1}チームの総当たり戦と同じなので、${(n - 1) * (n - 2)} ÷ 2 ＝ ${((n - 1) * (n - 2)) / 2}（試合）と求めることもできます。`,
      };
    };
    return matchQuestion({ difficulty, rng, pools, n, cond, templateId: this.id });
  },
};

export const MATCH_TEMPLATES = [matchRoundRobin, matchInclude, matchExclude];
