/**
 * 解説文の共通部品。
 * かけ算・わり算による説明は、数学的に成り立つ場合（同じ数ずつ枝分かれする場合など）だけに使う。
 * 0を含む整数や複数の条件では、列挙や枝ごとの数え上げで説明する。
 * 小学6年生向けのため、順列・組み合わせの記号（nPr、nCr、!）は使わない。
 */

export const TIMES = ' × ';
export const EQUALS = ' ＝ ';

export function joinList(labels, sep = '、') {
  return labels.join(sep);
}

/** 1, 2, 3 番目… の順に「残りから選ぶ」並べ方の説明 */
export function permutationExplanation({ n, k, word, unit = '通り', levelWords }) {
  const factors = [];
  for (let i = 0; i < k; i += 1) factors.push(n - i);
  const total = factors.reduce((a, b) => a * b, 1);
  const lines = factors.map((f, i) => {
    const level = levelWords?.[i] ?? `${i + 1}番目`;
    return i === 0
      ? `${level}には${n}${word}のどれでも使うことができます。`
      : `${level}には、それまでに使ったものを除いた残りの${f}${word}を使うことができます。`;
  });
  return `${lines.join('')}したがって、全部で ${factors.join(TIMES)}${EQUALS}${total}（${unit}）です。`;
}

/**
 * 組み合わせの説明（順番を区別して数えてから、同じ組み合わせの重なりでわる）
 * k=2: 同じ2つの並び方は2通り（AB・BA）。k=3: 同じ3つの並び方は 3×2×1＝6通り。
 */
export function combinationExplanation({ n, k, word, sample, unit = '通り' }) {
  const factors = [];
  for (let i = 0; i < k; i += 1) factors.push(n - i);
  const ordered = factors.reduce((a, b) => a * b, 1);
  const repeats = k === 2 ? 2 : 6;
  const result = ordered / repeats;
  const head = `順番を区別して${k}${word}を選ぶと、${factors.join(TIMES)}${EQUALS}${ordered}（通り）になります。`;
  const why = k === 2
    ? `しかし、選ぶ順番は関係ないので、${sample[0]}・${sample[1]}と${sample[1]}・${sample[0]}は同じ組み合わせです。それぞれの組み合わせを2回ずつ数えているので、`
    : `しかし、選ぶ順番は関係ないので、同じ${k}${word}の組み合わせ（例：${sample.slice(0, 3).join('・')}）を、並べ方の数の 3${TIMES}2${TIMES}1${EQUALS}6（回）ずつ数えています。そのため、`;
  return `${head}${why}${ordered} ÷ ${repeats}${EQUALS}${result}（${unit}）です。`;
}

/** グループから1つずつ選ぶ（かけ算） */
export function productExplanation({ groups, unit = '通り' }) {
  const total = groups.reduce((a, g) => a * g.size, 1);
  const parts = groups.map((g) => `${g.name}が${g.size}通り`).join('、');
  return `${parts}あり、どの選び方にも次の選び方が同じ数ずつあるので、${groups.map((g) => g.size).join(TIMES)}${EQUALS}${total}（${unit}）です。`;
}

/** 条件に合う場合を列挙して説明する */
export function listExplanation({ intro, labels, unit = '通り', noun = '' }) {
  return `${intro}${labels.join('、')}の${labels.length}${unit}${noun}です。`;
}
