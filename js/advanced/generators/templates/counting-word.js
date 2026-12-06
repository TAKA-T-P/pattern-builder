/**
 * 発展学習テンプレート：場合の数の文章題（word-roles・word-selection・word-arrangement・word-round-robin）。
 */
import {
  BOTH, fallingText, pick, randInt,
} from './common.js';

const ROLE_SETS = [
  { roles: ['部長', '副部長'], group: '部員' },
  { roles: ['部長', '副部長', '会計'], group: '部員' },
  { roles: ['班長', '副班長'], group: '班の人' },
  { roles: ['司会', '記録', 'タイムキーパー'], group: '委員' },
  { roles: ['キャプテン', '副キャプテン', 'マネージャー', '記録係'], group: '部員' },
];

export const wordRoles = {
  id: 'word-roles',
  category: 'counting-word',
  name: '異なる役割を持つ人を選ぶ',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    const sets = ROLE_SETS.filter((s) => (d === 1 ? s.roles.length === 2 : d === 2 ? s.roles.length <= 3 : s.roles.length >= 3));
    const s = pick(rng, sets);
    const r = s.roles.length;
    const n = d === 1 ? randInt(rng, 4, 6) : d === 2 ? randInt(rng, 6, 10) : randInt(rng, 8, 12);
    return {
      params: { n, r },
      question: `${n}人の${s.group}の中から、${s.roles.join('・')}を1人ずつ選びます。選び方は何通りありますか（1人が2つの役を兼ねることはありません）。`,
      expected: `${n}P${r}`,
      conditions: [`${s.roles.join('・')}は役割がちがうので、選ぶ順番を区別する（順列）。`, `${n}P${r} ＝ ${fallingText(n, r)}`],
      hints: ['AさんとBさんの役割を入れかえたら、別の選び方になるかな？', '役割がちがうので、順列（P）を使うよ。', `${n}人の中から${r}人を選んで、役割の順に並べると考えよう。`],
    };
  },
};

export const wordSelection = {
  id: 'word-selection',
  category: 'counting-word',
  name: '同じ役割の代表者を選ぶ',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    const n = d === 1 ? randInt(rng, 4, 6) : d === 2 ? randInt(rng, 6, 10) : randInt(rng, 9, 12);
    const r = d === 1 ? 2 : d === 2 ? randInt(rng, 2, 4) : randInt(rng, 3, 5);
    const ctx = pick(rng, [`${n}人の中から、${r}人の代表を選ぶ`, `${n}人のクラブから、大会に出る${r}人を選ぶ`, `${n}人の中から、${r}人の実行委員を選ぶ`]);
    return {
      params: { n, r },
      question: `${ctx}方法は、何通りありますか。`,
      expected: `${n}C${r}`,
      accepted: [`[${n}P${r}|${r}!]`],
      conditions: [`選ばれた${r}人は同じ役割なので、順番を区別しない（組合せ）。`, `${n}C${r} ＝ (${fallingText(n, r)})/(${fallingText(r, r)})`],
      hints: ['選ばれた人の順番が変わったら、別の選び方になるかな？', '今回は順番を区別しないので、組合せを使うよ。', `${n}人の中から${r}人を選ぶ式を考えよう。`],
    };
  },
};

export const wordArrangement = {
  id: 'word-arrangement',
  category: 'counting-word',
  name: 'カード・本・人物を並べる',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    if (d === 1 && rng() < 0.5) {
      const n = randInt(rng, 3, 5);
      return {
        params: { n, r: n },
        question: `${n}人が写真をとるために横一列に並びます。並び方は何通りありますか。`,
        expected: `${n}!`,
        conditions: [`${n}人をすべて並べるので ${n}!。`, `${n}! ＝ ${fallingText(n, n)}`],
        hints: ['左はしに並ぶ人は何通りかな？', '1人並ぶごとに、選べる人が1人ずつ減るよ。', `${n}人すべてを並べるので、${n}! だよ。`],
      };
    }
    const n = d === 1 ? randInt(rng, 4, 6) : d === 2 ? randInt(rng, 6, 10) : randInt(rng, 8, 12);
    const r = d === 1 ? 2 : d === 2 ? 3 : randInt(rng, 3, 5);
    const ctx = pick(rng, [
      { t: `異なる${n}冊の本の中から${r}冊を選んで、本棚に左から並べる`, w: '本' },
      { t: `異なる${n}枚の絵の中から${r}枚を選んで、かべに横一列にかざる`, w: '絵' },
      { t: `${n}人の中から${r}人を選んで、横一列に並べる`, w: '人' },
    ]);
    return {
      params: { n, r },
      question: `${ctx.t}方法は、何通りありますか。`,
      expected: `${n}P${r}`,
      conditions: [`並べる順番を区別する（順列）。左から${n}通り、${n - 1}通り、…。`, `${n}P${r} ＝ ${fallingText(n, r)}`],
      hints: ['並べる順番が変わったら、別の並べ方になるかな？', '順番を区別するので、順列（P）を使うよ。', `${n}個から${r}個を選んで並べる式を考えよう。`],
    };
  },
};

export const wordRoundRobin = {
  id: 'word-round-robin',
  category: 'counting-word',
  name: '総当たり戦の試合数',
  grades: BOTH,
  difficulties: [1, 2, 3],
  generate(rng, d) {
    if (d === 3) {
      const n = randInt(rng, 5, 10);
      return {
        params: { n, polygon: true },
        question: `${n}角形の対角線は、全部で何本ありますか。`,
        expected: `${n}C2-${n}`,
        accepted: [`[${n}*${n - 3}|2]`],
        unit: '本',
        tags: ['complement'],
        conditions: [`${n}個の頂点から2つを選んで結ぶ線は ${n}C2 本。`, `そのうち${n}本は辺なので、対角線は ${n}C2 − ${n} 本。`],
        hints: ['2つの頂点を選ぶと、線が1本決まるよ。', '頂点を2つ選ぶ方法は組合せで数えられるよ。', '選んだ2点を結ぶ線のうち、辺になるものを引こう。'],
        feedback: { 'complement-missing': '2つの頂点を結ぶ線には、辺も入っているよ。辺の数を引いたかな？' },
      };
    }
    const n = d === 1 ? randInt(rng, 4, 6) : randInt(rng, 6, 10);
    return {
      params: { n },
      question: `${n}チームが、どのチームとも1回ずつ試合をします（総当たり戦）。試合は全部で何試合ありますか。`,
      expected: `${n}C2`,
      unit: '試合',
      conditions: [`試合をする2チームを選べば1試合が決まる。AとBの試合とBとAの試合は同じ。`, `${n}C2 ＝ (${n}×${n - 1})/(2×1)`],
      hints: ['1試合は、何チームの組で決まるかな？', 'AとBの試合と、BとAの試合は同じ試合だね。', `${n}チームから2チームを選ぶ組合せを考えよう。`],
    };
  },
};

export default [wordRoles, wordSelection, wordArrangement, wordRoundRobin];
