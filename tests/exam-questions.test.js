/**
 * 入試チャレンジ（Ver. 0.9.1）：全48問の数学的な検証。
 *
 * 問題データの正解値（手計算で求めて書いた値）を、正解値とは別の方法で求めた値と比べる。
 *   1) verify：標本空間の全列挙・経路の数の動的計画法・ルールの再現（math/*.js）で求めた値
 *   2) 立式（formula・formulaAid）：既存の数式エンジンで計算した値
 *   3) このテストの中で書いた独立の計算（最短経路の全列挙・組合せの公式・図形の性質 など）
 *   4) 指示書 38-2 の具体例の期待値（指示書に書かれた値をそのまま期待値にする）
 * 問題データに書いた正解値を、期待値と実際の値の両方に使うだけのテストにはしない。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EXAM_QUESTIONS, findExamQuestion } from '../js/advanced/exam/exam-question-registry.js';
import { validateAllExamQuestions } from '../js/advanced/exam/exam-question-validator.js';
import { EXAM_CATEGORIES } from '../js/advanced/exam/exam-config.js';
import { specToAst } from '../js/advanced/advanced-question.js';
import { evaluateExpression } from '../js/advanced/expression/expression-evaluator.js';
import { fractionToString } from '../js/advanced/math/exact-fraction.js';

const part = (qid, pid) => findExamQuestion(qid).parts.find((p) => p.id === pid);
const verified = (qid, pid) => findExamQuestion(qid).verify[pid]();
const fact = (n) => (n <= 1 ? 1 : n * fact(n - 1));
const C = (n, r) => fact(n) / (fact(r) * fact(n - r));
const P = (n, r) => fact(n) / fact(n - r);
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const frac = (n, d) => (d / gcd(n, d) === 1 ? String(n / gcd(n, d)) : `${n / gcd(n, d)}/${d / gcd(n, d)}`);

test('48問・8カテゴリ × ★・★★・★★★ 各2問・ID の重複なし', () => {
  assert.equal(EXAM_QUESTIONS.length, 48);
  assert.equal(new Set(EXAM_QUESTIONS.map((q) => q.id)).size, 48);
  for (const c of EXAM_CATEGORIES) {
    for (const d of [1, 2, 3]) {
      assert.equal(EXAM_QUESTIONS.filter((q) => q.category === c.id && q.difficulty === d).length, 2, `${c.id} ★${d}`);
    }
  }
});

test('問題データの検証（必須項目・ヒント3段階・解説・図の種類・選択肢・立式の値・verify）に問題がない', () => {
  const r = validateAllExamQuestions();
  assert.equal(r.total, 48);
  assert.deepEqual(r.invalid, []);
});

test('全小問：正解値が、標本空間の列挙・経路の数・ルールの再現（verify）で求めた値と一致する', () => {
  let n = 0;
  for (const q of EXAM_QUESTIONS) {
    for (const p of q.parts) {
      const v = q.verify[p.id]();
      if (p.answerType === 'select') assert.deepEqual([...v].sort(), [...p.answer.ids].sort(), `${q.id}(${p.id})`);
      else if (p.answerType === 'linear') assert.deepEqual({ a: String(v.a), b: String(v.b) }, p.answer, `${q.id}(${p.id})`);
      else if (p.answerType === 'choice') assert.equal(v, p.answer.id, `${q.id}(${p.id})`);
      else assert.equal(v, p.answer.value, `${q.id}(${p.id})`);
      n += 1;
    }
  }
  assert.ok(n >= 96, `小問 ${n}`);
});

test('立式・式で計算の式：既存の数式エンジンで計算した値が、列挙（verify）の値と一致する', () => {
  let n = 0;
  for (const q of EXAM_QUESTIONS) {
    for (const p of q.parts) {
      for (const f of [p.formula, p.formulaAid].filter(Boolean)) {
        for (const spec of new Set([f.expected, ...f.accepted])) {
          const r = evaluateExpression(specToAst(spec));
          assert.ok(r.ok, `${q.id}(${p.id}) ${spec}`);
          assert.equal(fractionToString(r.value), q.verify[p.id](), `${q.id}(${p.id}) ${spec}`);
          n += 1;
        }
      }
    }
  }
  assert.ok(n > 40, `式 ${n}`);
});

test('指示書 38-2：本指示書の具体例の期待値（列挙で求めた値・問題データの値の両方と比べる）', () => {
  const table = [
    ['2a＋b＝10', 'EX-IN-01', '1', 3],
    ['2a＋bが4の倍数', 'EX-IN-01', '2', '1/4'],
    ['4種類と6種類から決まる座標', 'EX-FN-03', '1', '24'],
    ['y＝2x−1上の点', 'EX-FN-03', '2', '1/8'],
    ['正方形でA以外から2頂点を選ぶ', 'EX-GE-01', '1', '3'],
    ['頂点Aの角が直角になる', 'EX-GE-01', '2', '1/3'],
    ['右4回・上3回の最短経路', 'EX-RT-02', '1', '35'],
    ['指定された地点Cを通る経路', 'EX-RT-02', '2', '18'],
    ['4マスを逆方向に進むコマの一致', 'EX-GM-02', '3', '1/4'],
    ['3×3の得点盤面でa＝2、b＝3', 'EX-GM-06', '1', '8'],
    ['得点が偶数になる確率', 'EX-GM-06', '2', '5/9'],
    ['カードの色が異なり和が奇数', 'EX-MC-05', '2', '2/7'],
    ['女子3人が隣り合わない並べ方', 'EX-PC-05', '1', '1440'],
    ['12枚から4枚を選び和が偶数', 'EX-LC-05', '2', '17/33'],
  ];
  for (const [label, qid, pid, expected] of table) {
    const p = part(qid, pid);
    if (p.answerType === 'select') {
      assert.equal(verified(qid, pid).length, expected, label);
      assert.equal(p.answer.ids.length, expected, label);
    } else {
      assert.equal(verified(qid, pid), expected, label);
      assert.equal(p.answer.value, expected, label);
    }
  }
});

// ---------------------------------------------------------------- このテストの中で書いた独立の計算
/** 右（R）・上（U）の並びをすべて書き出して、条件に合う経路を数える（動的計画法を使わない） */
function bruteRoutes(w, hgt, { via = [], avoid = [], blockedEdges = [], first = null } = {}) {
  let count = 0;
  const total = w + hgt;
  for (let mask = 0; mask < 2 ** total; mask += 1) {
    let ups = 0;
    for (let i = 0; i < total; i += 1) if (mask & (1 << i)) ups += 1;
    if (ups !== hgt) continue;
    const pts = [[0, 0]];
    let x = 0;
    let y = 0;
    const moves = [];
    for (let i = 0; i < total; i += 1) {
      if (mask & (1 << i)) { y += 1; moves.push('U'); } else { x += 1; moves.push('R'); }
      pts.push([x, y]);
    }
    const has = ([px, py]) => pts.some(([a, b]) => a === px && b === py);
    if (first && moves[0] !== first) continue;
    if (!via.every(has)) continue;
    if (avoid.some(has)) continue;
    const usesBlocked = blockedEdges.some(([[a, b], [c, d]]) => pts.some(([p1, q1], i) => i > 0 && (
      (pts[i - 1][0] === a && pts[i - 1][1] === b && p1 === c && q1 === d) || (pts[i - 1][0] === c && pts[i - 1][1] === d && p1 === a && q1 === b))));
    if (usesBlocked) continue;
    count += 1;
  }
  return count;
}

test('道順：最短経路をすべて書き出して数えた値と一致する（6問）', () => {
  const v = (qid, pid) => part(qid, pid).answer.value;
  assert.equal(v('EX-RT-01', '1'), String(bruteRoutes(3, 2)));
  assert.equal(v('EX-RT-01', '2'), String(bruteRoutes(3, 2, { first: 'R' })));
  assert.equal(v('EX-RT-02', '1'), String(bruteRoutes(4, 3)));
  assert.equal(v('EX-RT-02', '2'), String(bruteRoutes(4, 3, { via: [[2, 1]] })));
  assert.equal(v('EX-RT-03', '1'), String(bruteRoutes(5, 2)));
  assert.equal(v('EX-RT-03', '2'), String(bruteRoutes(5, 2, { blockedEdges: [[[2, 1], [3, 1]]] })));
  assert.equal(v('EX-RT-04', '1'), String(bruteRoutes(5, 3, { via: [[1, 1], [3, 2]] })));
  assert.equal(v('EX-RT-04', '2'), String(bruteRoutes(5, 3) - bruteRoutes(5, 3, { avoid: [[1, 1], [3, 2]] })));
  assert.equal(v('EX-RT-05', '1'), String(bruteRoutes(6, 5)));
  assert.equal(v('EX-RT-05', '2'), String(bruteRoutes(6, 5) - bruteRoutes(6, 5, { avoid: [[3, 2], [4, 3]] })));
  assert.equal(v('EX-RT-06', '1'), String(bruteRoutes(5, 4, { via: [[2, 2]] })));
  assert.equal(v('EX-RT-06', '2'), String(bruteRoutes(5, 4, { avoid: [[2, 2], [3, 1]] })));
  // 組合せの公式とも比べる（右 a 回・上 b 回の最短経路は (a+b)C b）
  assert.equal(v('EX-RT-05', '1'), String(C(11, 5)));
  assert.equal(v('EX-RT-02', '2'), String(C(3, 1) * C(4, 2)));
});

test('順列・組合せの応用・大きな場合の数：組合せの公式で求めた値と一致する', () => {
  const v = (qid, pid) => part(qid, pid).answer.value;
  assert.equal(v('EX-PC-01', '1'), String(P(5, 2)));
  assert.equal(v('EX-PC-01', '2'), String(P(6, 3) - P(5, 3)));
  assert.equal(v('EX-PC-02', '1'), String(C(7, 3)));
  assert.equal(v('EX-PC-02', '2'), String(C(5, 2)));
  assert.equal(v('EX-PC-03', '1'), String(fact(4) * 2));
  assert.equal(v('EX-PC-03', '2'), String(2 * fact(3) * 2));
  assert.equal(v('EX-PC-04', '1'), String(C(5, 2) * C(4, 2)));
  assert.equal(v('EX-PC-04', '2'), String(C(9, 4) - C(5, 4)));
  assert.equal(v('EX-PC-05', '1'), String(fact(4) * P(5, 3)));
  assert.equal(v('EX-PC-05', '2'), String(fact(4) * fact(3)));
  assert.equal(v('EX-PC-06', '1'), String(C(6, 3) / 2));
  assert.equal(v('EX-PC-06', '2'), String(C(4, 2)));
  assert.equal(v('EX-PC-06', '3'), String((C(6, 2) * C(4, 2)) / fact(3)));
  assert.equal(v('EX-LC-01', '1'), String(10 ** 4));
  assert.equal(v('EX-LC-01', '2'), String(P(10, 4)));
  assert.equal(v('EX-LC-02', '1'), String(P(30, 2)));
  assert.equal(v('EX-LC-02', '2'), String(C(30, 2)));
  assert.equal(v('EX-LC-03', '1'), frac(C(5, 3) + C(4, 3) + C(3, 3), C(12, 3)));
  assert.equal(v('EX-LC-03', '2'), frac(5 * 4 * 3, C(12, 3)));
  assert.equal(v('EX-LC-04', '1'), frac(2 ** 6 - 1, 2 ** 6));
  assert.equal(v('EX-LC-04', '2'), frac(2 ** 6 - 1 - 6, 2 ** 6));
  assert.equal(v('EX-LC-05', '1'), String(C(12, 4)));
  assert.equal(v('EX-LC-05', '2'), frac(C(6, 4) + C(6, 2) * C(6, 2) + C(6, 4), C(12, 4)));
  assert.equal(v('EX-LC-06', '1'), frac(C(20, 2) - C(14, 2), C(20, 2)));
  assert.equal(v('EX-LC-06', '2'), frac(C(6, 2) + 7 * 7, C(20, 2)));
});

test('図形：円周上の8点（直径の数 × 残りの点）・正六角形・格子点の三角形を図形の性質で数える', () => {
  // 円周上の8点：直角三角形 ⇔ 斜辺が直径（4本）。残りの6点のどれでもよい → 24個。全体 8C3＝56
  assert.equal(part('EX-GE-05', '1').answer.value, frac(4 * 6, C(8, 3)));
  // 正六角形：正三角形は1つおきの2個。全体 6C3＝20
  assert.equal(part('EX-GE-04', '1').answer.value, frac(2, C(6, 3)));
  // 2×3 の格子点6個：3点の選び方 6C3＝20 から一直線（上の行・下の行）の2組を除く
  assert.equal(part('EX-GE-03', '1').answer.value, String(C(6, 3) - 2));
});

test('学習範囲・学習内容の整合：確率の問題は小6までにしない・平方根・三平方・二次関数・円周角は中3', () => {
  const j3 = ['square-root', 'pythagorean-theorem', 'quadratic-function', 'quadratic-equation', 'inscribed-angle', 'similarity'];
  for (const q of EXAM_QUESTIONS) {
    if (q.learningContent === 'probability') assert.notEqual(q.minGrade, 'elementary6', q.id);
    if (q.requiredKnowledge.some((k) => j3.includes(k))) assert.equal(q.minGrade, 'junior3', q.id);
    if (q.minGrade === 'elementary6') assert.equal(q.learningContent, 'counting', q.id);
  }
  // 順列・組合せを使わなくても解ける問題が十分にある（各難易度で半分以上）
  for (const d of [1, 2, 3]) {
    const list = EXAM_QUESTIONS.filter((q) => q.difficulty === d);
    assert.ok(list.filter((q) => !q.requiresCombinatorics).length * 2 >= list.length, `★${d}`);
  }
});
