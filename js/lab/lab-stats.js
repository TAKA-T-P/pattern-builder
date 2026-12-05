/**
 * 確率実験室の集計（度数・相対度数・理論値との差・折れ線グラフの系列・コメント）。
 * 基本結果ごとの累計度数（session.counts）から求める。実験回数0のときは相対度数を null（画面では「―」）にし、0で割らない。
 * 理論値との差は、丸める前の値で計算する（パーセントポイント）。
 */
import { theoryForDistribution, theoryForTarget } from './lab-theory.js';

/** 相対度数（実験回数0なら null） */
export function relativeFrequency(count, trials) {
  return trials > 0 ? count / trials : null;
}

/** 分類ごとの度数・相対度数・理論値・期待される回数・差 */
export function distributionStats(session, distributionId) {
  const dist = session.distribution(distributionId);
  const trials = session.totalTrials;
  const categories = theoryForDistribution(session.outcomes, dist).map((cat) => {
    const count = cat.outcomeIndices.reduce((sum, i) => sum + session.counts[i], 0);
    const relative = relativeFrequency(count, trials);
    return {
      id: cat.id,
      label: cat.label,
      outcomeIndices: cat.outcomeIndices,
      count,
      relative,
      theory: cat.theory,
      expected: trials * cat.theory.value,
      diffPoints: relative === null ? null : (relative - cat.theory.value) * 100,
    };
  });
  return {
    distribution: dist, trials, categories, total: categories.reduce((s, c) => s + c.count, 0),
  };
}

/** 観察対象の度数（条件に合った回数・合わなかった回数）・相対度数・理論値・差 */
export function targetStats(session, targetId) {
  const target = session.target(targetId);
  if (!target) return null;
  const theory = theoryForTarget(session.outcomes, target);
  const hits = theory.matchedIndices.reduce((s, i) => s + session.counts[i], 0);
  const trials = session.totalTrials;
  const relative = relativeFrequency(hits, trials);
  return {
    target,
    trials,
    hits,
    misses: trials - hits,
    relative,
    theory,
    diffPoints: relative === null ? null : (relative - theory.probability.value) * 100,
  };
}

/** 折れ線グラフの系列（間引いた履歴＋いまの累計。実験回数0の点は作らない） */
export function lineSeries(session, targetId) {
  const target = session.target(targetId);
  if (!target) return [];
  const mask = session.outcomes.map((o) => target.test(o.values));
  return session.sampler.points(session.totalTrials, session.counts)
    .filter((p) => p.trials > 0)
    .map((p) => {
      let hits = 0;
      for (let i = 0; i < mask.length; i += 1) if (mask[i]) hits += p.counts[i];
      return { trials: p.trials, value: hits / p.trials };
    });
}

/**
 * 条件別比較（くじの引く順番ごとの当たりなど）。1回の実験が複数の条件に当てはまることがあるので、
 * 各行の分母は実験回数だが、割合の合計は100％になるとは限らない（度数分布とは別の表示にする）。
 */
export function conditionGroupStats(session, group) {
  const rows = group.rows.map((row) => {
    const t = targetStats(session, row.id);
    return {
      ...row, label: row.label, hits: t.hits, relative: t.relative, theory: t.theory.probability, diffPoints: t.diffPoints, targetLabel: t.target.label,
    };
  });
  return { group, trials: session.totalTrials, rows, exclusive: false };
}

/** 実験回数に応じた観察のヒント（理論値を含まない） */
export function trialComment(trials) {
  if (trials === 0) return 'まずは10回実験してみよう。どんな結果になるかな？';
  if (trials < 10) return 'まだ実験回数が少ないので、結果が大きく偏ることもあるよ。';
  if (trials < 100) return 'さらに実験を繰り返すと、割合はどう変わるかな？';
  if (trials < 1000) return '最初の実験結果と比べて、割合の変化を観察してみよう。';
  return 'たくさん実験できたね。理論上の確率と比べてみよう。';
}

/**
 * 理論値との差に関するコメント（理論値を表示しているときだけ使う）。
 * 実験回数が多いという理由だけで「近づいた」とは言わず、いまの実際の差で言い方を変える。
 */
export function theoryComment(stats) {
  if (!stats || stats.trials === 0) return '実験すると、理論上の確率と比べられるよ。';
  const diff = Math.abs(stats.diffPoints);
  const lines = [];
  if (stats.trials >= 100 && diff <= 2) lines.push(`いまは理論上の確率との差が${diff.toFixed(1)}ポイントで、近い値になっているね。`);
  else if (stats.trials < 100) lines.push('実験回数が少ないうちは、理論上の確率との差が大きくなることもあるよ。');
  else lines.push('今回は理論値との差がまだあるね。別の実験結果とも比べてみよう。');
  lines.push('実験回数を増やすと、一般に相対度数は理論上の確率に近づく傾向があるよ。ただし、実験回数を増やすたびに必ず理論値との差が小さくなるわけではないよ。');
  return lines.join('');
}

/** 割合の表示（百分率は小数第1位、小数は小数第3位）。null は「―」 */
export function formatRatio(value, format = 'percent') {
  if (value === null || value === undefined || Number.isNaN(value)) return '―';
  return format === 'decimal' ? value.toFixed(3) : `${(value * 100).toFixed(1)}％`;
}

/** 差の表示（パーセントポイント。符号付き） */
export function formatPoints(points) {
  if (points === null || points === undefined) return '―';
  const r = Math.round(points * 10) / 10;
  const sign = r > 0 ? '+' : r < 0 ? '−' : '±';
  return `${sign}${Math.abs(r).toFixed(1)}ポイント`;
}

/** 期待される回数（小数第1位まで。整数ならそのまま） */
export function formatExpected(value) {
  const r = Math.round(value * 10) / 10;
  return Number.isInteger(r) ? `${r}回` : `${r.toFixed(1)}回`;
}
