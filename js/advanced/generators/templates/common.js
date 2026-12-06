/**
 * 発展学習のテンプレートで共通に使う部品（乱数・数の並び・名前）。
 * テンプレートは generate(rng, difficulty) で buildQuestion に渡す素の値を返す。
 */
import { pick, randInt, sample } from '../../../utils/random.js';

export { pick, randInt, sample };

export const BOTH = Object.freeze(['elementary6', 'junior2']);
export const JUNIOR = Object.freeze(['junior2']);

/** n から 1 ずつ減らした count 個の数の「8×7×6」 */
export const fallingText = (n, count) => Array.from({ length: count }, (_, i) => n - i).join('×') || '1';

/** 人の名前（特定の人。問題文の「Aさん」など） */
export const PERSON = Object.freeze(['A', 'B', 'C']);

/** 難易度ごとの範囲から整数を選ぶ（ranges: { 1: [min, max], 2: …, 3: … }） */
export const inRange = (rng, ranges, d) => randInt(rng, ranges[d][0], ranges[d][1]);

/** 3段階のヒントの既定（テンプレートで足りないとき） */
export const formulaHints = (a, b, c) => [a, b, c];
