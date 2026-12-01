/**
 * 共通の乱数処理。
 * 問題の自動生成では Math.random() を直接呼ばず、ここで作る rng（0以上1未満を返す関数）を受け渡す。
 * テストでは同じシードから同じ問題を再現できる。
 */

/** シード付き乱数（mulberry32）。同じシードなら同じ列を返す */
export function createRng(seed) {
  let a = (Number(seed) >>> 0) || 0x9e3779b9;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 通常プレイ用のシード（毎回異なる） */
export function randomSeed() {
  return Math.floor(Math.random() * 0xffffffff) >>> 0;
}

/** min 以上 max 以下の整数 */
export function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

export function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

/** 元の配列を変更せずにシャッフルした配列を返す（Fisher-Yates） */
export function shuffled(rng, list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 重複なく k 個を選ぶ（元の順序は保たない） */
export function sample(rng, list, k) {
  return shuffled(rng, list).slice(0, k);
}

/** 重複なく k 個を選び、元の配列での順序に並べる */
export function sampleInOrder(rng, list, k) {
  const chosen = new Set(sample(rng, list.map((_, i) => i), k));
  return list.filter((_, i) => chosen.has(i));
}

/** 重み付きの抽選。weights[i] の割合で i を返す */
export function weightedIndex(rng, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < weights.length; i += 1) {
    r -= weights[i];
    if (r < 0) return i;
  }
  return weights.length - 1;
}
