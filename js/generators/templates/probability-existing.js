/**
 * 第2段階のカテゴリ（カードの並べ方・整数づくり・人の並び方・メニュー・組み合わせ方）の確率の問題。
 * 「その確率を求めよ」と付けるだけにせず、すべての場合が同様に確からしくなる抽選方法
 * （よくきって無作為に取り出す・くじ引きで決める など）を問題文に明記する。
 * 0を含む数字カードの整数づくりは、抽選方法と「2けたの整数にならない場合」の扱いが複雑になるため作らない。
 * 試合の組み合わせは確率の対象外。
 */
import { buildExperimentQuestion } from '../probability-generator.js';
import { pick, randInt, sampleInOrder, shuffled } from '../../utils/random.js';
import { listText } from './common.js';

const LETTER_COLORS = ['#EF4444', '#2563EB', '#16A34A', '#A855F7', '#EA580C', '#0891B2'];

function letterItems(labels) {
  return labels.map((l, i) => ({ id: l, label: l, color: LETTER_COLORS[i % LETTER_COLORS.length] }));
}

function makeTemplate(id, categoryGroup, category, supports, generate) {
  return {
    id, categoryGroup, category, grades: ['junior2'], learningContents: ['probability'], supports, generate,
  };
}

export const permutationProbability = makeTemplate('permutation-probability', 'permutation', 'card-permutation-probability',
  { tree: [1, 2, 3], table: [1, 2, 3] }, ({ type, difficulty, rng }) => {
    const n = type === 'tree' ? pick(rng, difficulty === 1 ? [3, 4] : [3, 4]) : randInt(rng, 3, 5);
    const k = type === 'tree' && difficulty === 3 && n === 4 && rng() < 0.4 ? 3 : 2;
    const labels = ['A', 'B', 'C', 'D', 'E'].slice(0, n);
    const card = pick(rng, labels);
    const kind = pick(rng, ['first', 'contains', 'position']);
    const index = kind === 'position' ? randInt(rng, 1, k - 1) : 0;
    const cond = kind === 'contains'
      ? { text: `${card}のカードが取り出される`, condition: { operation: 'countItem', item: card, comparison: 'greaterThanOrEqual', value: 1 }, hint1: `${card}がどこかに入っている並べ方を探そう。`, hint2: `${card}が1枚目の場合と、それ以外の位置の場合があるね。` }
      : { text: `${index + 1}枚目が${card}になる`, condition: { operation: 'itemAt', index, comparison: 'equal', value: card }, hint1: `${index + 1}枚目のカードだけに注目しよう。`, hint2: `${index + 1}枚目が${card}になっている結果を探そう。` };
    const levels = Array.from({ length: k }, (_, i) => ({ label: `${i + 1}枚目`, choices: labels.slice() }));
    return buildExperimentQuestion({
      type, difficulty, rng, learningContent: 'probability',
      items: letterItems(labels),
      levels,
      allowReuse: false,
      condition: cond.condition,
      cond,
      noun: '並べ方',
      setup: `${listText(labels)}の${n}枚のカードをよくきって裏返し、そこから1枚ずつ続けて${k}枚取り出し、取り出した順に左から並べます。`,
      note: 'ただし、どのカードが取り出されることも同様に確からしいものとします。',
      table: { cellOperation: 'pair', pairJoiner: '', allowFill: difficulty === 2 },
      totalExplanation: (total) => `並べ方は、${Array.from({ length: k }, (_, i) => n - i).join('×')}＝${total}（通り）です。`,
    });
  });

export const numberProbability = makeTemplate('number-probability', 'number', 'number-probability',
  { tree: [1, 2, 3], table: [1, 2, 3] }, ({ type, difficulty, rng }) => {
    const n = type === 'tree' ? pick(rng, [3, 4]) : randInt(rng, 3, 5);
    const digits = sampleInOrder(rng, [1, 2, 3, 4, 5, 6], n);
    const items = digits.map((d) => ({ id: String(d), label: String(d), value: d, color: '#0F766E' }));
    const kind = pick(rng, difficulty === 1 ? ['even', 'odd'] : ['even', 'odd', 'multiple3', 'atLeast']);
    const values = [];
    for (const a of digits) for (const b of digits) if (a !== b) values.push(a * 10 + b);
    const threshold = pick(rng, values.slice().sort((x, y) => x - y).slice(1, -1));
    const cond = {
      even: { text: '作った整数が偶数になる', condition: { operation: 'number', comparison: 'isEven' }, hint1: '偶数かどうかは、一の位の数字で決まるよ。', hint2: '一の位が偶数（2、4、6）の整数を探そう。' },
      odd: { text: '作った整数が奇数になる', condition: { operation: 'number', comparison: 'isOdd' }, hint1: '奇数かどうかは、一の位の数字で決まるよ。', hint2: '一の位が奇数（1、3、5）の整数を探そう。' },
      multiple3: { text: '作った整数が3の倍数になる', condition: { operation: 'number', comparison: 'multipleOf', value: 3 }, hint1: '3の倍数は、各位の数の和が3の倍数になる数だよ。', hint2: '1つずつ3でわり切れるか確かめてもいいね。' },
      atLeast: { text: `作った整数が${threshold}以上になる`, condition: { operation: 'number', comparison: 'greaterThanOrEqual', value: threshold }, hint1: `「${threshold}以上」は${threshold}もふくむよ。`, hint2: 'まず十の位の数字で大きさを比べよう。' },
    }[kind];
    return buildExperimentQuestion({
      type, difficulty, rng, learningContent: 'probability',
      items,
      levels: [{ label: '十の位', choices: items.map((i) => i.id) }, { label: '一の位', choices: items.map((i) => i.id) }],
      allowReuse: false,
      condition: cond.condition,
      cond,
      noun: '整数',
      outcomeFormat: 'join',
      setup: `${listText(digits.map(String))}の${n}枚の数字カードをよくきって裏返し、1枚ずつ続けて2枚取り出します。1枚目を十の位、2枚目を一の位として2けたの整数を作ります。`,
      note: 'ただし、どのカードが取り出されることも同様に確からしいものとします。',
      table: { rowTitle: '十の位', columnTitle: '一の位', cornerLabel: '十＼一', cellOperation: 'number', allowFill: difficulty === 2, fillHint: '行の数字を十の位、列の数字を一の位にしよう。' },
      totalExplanation: (total) => `できる整数は、${n}×${n - 1}＝${total}（通り）です。`,
    });
  });

export const peopleProbability = makeTemplate('people-probability', 'people', 'role-probability',
  { tree: [1, 2, 3], table: [1, 2, 3] }, ({ type, difficulty, rng }) => {
    const n = type === 'tree' ? pick(rng, [3, 4]) : randInt(rng, 3, 5);
    const people = ['A', 'B', 'C', 'D', 'E'].slice(0, n);
    const roles = pick(rng, [['委員長', '副委員長'], ['リーダー', 'サブリーダー']]);
    const p = pick(rng, people);
    const q = pick(rng, people.filter((x) => x !== p));
    const kind = pick(rng, difficulty === 1 ? ['role'] : ['role', 'chosen', 'notChosen']);
    const cond = {
      role: { text: `${p}さんが${roles[0]}になる`, condition: { operation: 'itemAt', index: 0, comparison: 'equal', value: p }, hint1: `${roles[0]}が${p}さんの結果を探そう。`, hint2: `${roles[1]}はだれでもいいよ。` },
      chosen: { text: `${p}さんが${roles[0]}か${roles[1]}のどちらかに選ばれる`, condition: { operation: 'countItem', item: p, comparison: 'equal', value: 1 }, hint1: `${p}さんが入っている結果をすべて選ぼう。`, hint2: `${p}さんが${roles[0]}の場合と${roles[1]}の場合があるね。` },
      notChosen: { text: `${p}さんも${q}さんも選ばれない`, condition: { logic: 'and', conditions: [{ operation: 'countItem', item: p, comparison: 'equal', value: 0 }, { operation: 'countItem', item: q, comparison: 'equal', value: 0 }] }, hint1: `${p}さんと${q}さんが1人も入っていない結果を探そう。`, hint2: 'ほかの人だけで役割が決まる結果だね。' },
    }[kind];
    return buildExperimentQuestion({
      type, difficulty, rng, learningContent: 'probability',
      items: letterItems(people),
      levels: [{ label: roles[0], choices: people.slice() }, { label: roles[1], choices: people.slice() }],
      allowReuse: false,
      condition: cond.condition,
      cond,
      noun: '決め方',
      setup: `${listText(people.map((x) => `${x}さん`))}の${n}人の中から、くじ引きで${roles[0]}と${roles[1]}を1人ずつ決めます（1人が両方を兼ねることはできません）。`,
      note: 'ただし、どの決まり方も同様に確からしいものとします。',
      table: { rowTitle: roles[0], columnTitle: roles[1], cornerLabel: '', cellOperation: 'pair', pairJoiner: '', allowFill: difficulty === 2 },
      totalExplanation: (total) => `${roles[0]}の決め方が${n}通り、そのそれぞれについて${roles[1]}の決め方が${n - 1}通りあるので、${n}×${n - 1}＝${total}（通り）です。`,
    });
  });

export const menuProbability = makeTemplate('menu-probability', 'menu', 'menu-probability',
  { tree: [1, 2, 3], table: [1, 2, 3] }, ({ type, difficulty, rng, pools }) => {
    const theme = pick(rng, pools.menuThemes);
    const [g1, g2] = theme.groups;
    const a = sampleInOrder(rng, g1.items, randInt(rng, 2, Math.min(4, g1.items.length)));
    const b = sampleInOrder(rng, g2.items, randInt(rng, 2, Math.min(4, g2.items.length)));
    const items = [
      ...a.map((x, i) => ({ id: `a${i + 1}`, label: x.label, full: x.full, color: '#0F766E' })),
      ...b.map((x, i) => ({ id: `b${i + 1}`, label: x.label, full: x.full, color: '#7C3AED' })),
    ];
    const pa = pick(rng, items.filter((i) => i.id.startsWith('a')));
    const pb = pick(rng, items.filter((i) => i.id.startsWith('b')));
    const kind = pick(rng, difficulty === 1 ? ['one'] : ['one', 'both', 'notPair']);
    const cond = {
      one: { text: `${g1.name}が「${pa.full}」になる`, condition: { operation: 'itemAt', index: 0, comparison: 'equal', value: pa.id }, hint1: `${g1.name}が「${pa.label}」の結果を探そう。`, hint2: `${g2.name}は何でもいいよ。` },
      both: { text: `「${pa.full}」と「${pb.full}」の組み合わせになる`, condition: { logic: 'and', conditions: [{ operation: 'itemAt', index: 0, comparison: 'equal', value: pa.id }, { operation: 'itemAt', index: 1, comparison: 'equal', value: pb.id }] }, hint1: '両方とも指定されたものになる結果は1つだけだね。', hint2: `${g1.name}が「${pa.label}」で、${g2.name}が「${pb.label}」の結果を探そう。` },
      notPair: { text: `「${pa.full}」と「${pb.full}」の組み合わせにならない`, condition: { logic: 'not', condition: { logic: 'and', conditions: [{ operation: 'itemAt', index: 0, comparison: 'equal', value: pa.id }, { operation: 'itemAt', index: 1, comparison: 'equal', value: pb.id }] } }, hint1: '指定された組み合わせ以外は、すべて条件に合うね。', hint2: `${g1.name}が「${pa.label}」で、${g2.name}が「${pb.label}」の結果だけを除こう。` },
    }[kind];
    return buildExperimentQuestion({
      type, difficulty, rng, learningContent: 'probability',
      items,
      levels: [{ label: g1.name, choices: items.filter((i) => i.id.startsWith('a')).map((i) => i.id) }, { label: g2.name, choices: items.filter((i) => i.id.startsWith('b')).map((i) => i.id) }],
      allowReuse: true,
      condition: cond.condition,
      cond,
      noun: '選び方',
      setup: `${g1.name}（${listText(a.map((x) => x.full))}）と${g2.name}（${listText(b.map((x) => x.full))}）から、それぞれくじ引きで1つずつ選びます。`,
      note: `ただし、どの${g1.name}・${g2.name}が選ばれることも同様に確からしいものとします。`,
      resultJoiner: '・',
      table: { cellOperation: 'pair', pairJoiner: '・', allowFill: false },
      totalExplanation: (total) => `${g1.name}が${a.length}通り、${g2.name}が${b.length}通りなので、選び方は ${a.length}×${b.length}＝${total}（通り）です。`,
    });
  });

export const combinationProbability = makeTemplate('combination-probability', 'combination', 'person-combination-probability',
  { tree: [1, 2, 3], table: [1, 2, 3] }, ({ type, difficulty, rng }) => {
    const n = randInt(rng, 4, type === 'tree' ? 6 : 6);
    const people = ['A', 'B', 'C', 'D', 'E', 'F'].slice(0, n);
    const [p, q] = shuffled(rng, people);
    const kind = pick(rng, difficulty === 1 ? ['include'] : ['include', 'both', 'exclude']);
    const cond = {
      include: { text: `${p}さんが代表に選ばれる`, condition: { operation: 'countItem', item: p, comparison: 'equal', value: 1 }, hint1: `${p}さんが入っている組み合わせを探そう。`, hint2: `${p}さんと、もう1人はだれでもいいね。` },
      both: { text: `${p}さんと${q}さんの2人が選ばれる`, condition: { logic: 'and', conditions: [{ operation: 'countItem', item: p, comparison: 'equal', value: 1 }, { operation: 'countItem', item: q, comparison: 'equal', value: 1 }] }, hint1: `${p}さんと${q}さんの組み合わせは1つだけだね。`, hint2: '選ぶ順番は関係ないよ。' },
      exclude: { text: `${p}さんが代表に選ばれない`, condition: { operation: 'countItem', item: p, comparison: 'equal', value: 0 }, hint1: `${p}さんが入っていない組み合わせを探そう。`, hint2: `${p}さん以外の${n - 1}人から2人を選ぶ場合だね。` },
    }[kind];
    return buildExperimentQuestion({
      type, difficulty, rng, learningContent: 'probability',
      items: letterItems(people),
      levels: [{ label: '1人目', choices: people.slice() }, { label: '2人目', choices: people.slice() }],
      allowReuse: false,
      orderMatters: false,
      condition: cond.condition,
      cond,
      noun: '選び方',
      setup: `${listText(people.map((x) => `${x}さん`))}の${n}人の中から、くじ引きで代表を2人選びます。`,
      note: 'ただし、どの2人の組み合わせが選ばれることも同様に確からしいものとします。',
      table: { rowTitle: '1人', columnTitle: 'もう1人', cornerLabel: '', cellOperation: 'pair', pairJoiner: '', allowFill: difficulty === 2 },
      totalExplanation: (total) => `順番を区別すると ${n}×${n - 1}＝${n * (n - 1)}（通り）ですが、選ぶ順番は関係ないので同じ組み合わせを2回ずつ数えています。選び方は ${n * (n - 1)}÷2＝${total}（通り）です。`,
    });
  });

export const PROBABILITY_EXISTING_TEMPLATES = [permutationProbability, numberProbability, peopleProbability, menuProbability, combinationProbability];
