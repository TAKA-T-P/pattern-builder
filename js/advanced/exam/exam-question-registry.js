/**
 * 入試チャレンジ：問題データの一覧（8カテゴリ × 6問 ＝ 48問。すべて高校入試を想定したオリジナル問題）。
 * 問題データは関数（verify・操作体験・解説の図の色分け）をふくむので、JSON ではなく JS モジュールで持つ。
 */
import integer from './data/integer.js';
import fn from './data/function.js';
import geometry from './data/geometry.js';
import route from './data/route.js';
import game from './data/game.js';
import multi from './data/multi.js';
import combinatorics from './data/combinatorics.js';
import large from './data/large.js';

export const EXAM_SOURCE_LABEL = '高校入試を想定したオリジナル問題';

export const EXAM_QUESTIONS = Object.freeze([
  ...integer, ...fn, ...geometry, ...route, ...game, ...multi, ...combinatorics, ...large,
]);

const byId = new Map(EXAM_QUESTIONS.map((q) => [q.id, q]));
export const findExamQuestion = (id) => byId.get(id) ?? null;
export const findExamPart = (q, partId) => q?.parts.find((p) => p.id === partId) ?? null;
