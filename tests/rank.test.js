/**
 * 第6-A段階：段位認定の段位・レベル・タイマー・セッション（ロスタイム・二重処理）・記録・保存と引継ぎ。
 * 問題の生成の大量検証は rank-generator.test.js。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RANKS, RANK_TIMING, levelForScore, nextRank, rankById, rankCoursesForGrade, rankForScore, requiredScore,
} from '../js/rank/rank-config.js';
import { RankClock, formatClock } from '../js/rank/rank-timer.js';
import {
  RANK_RESULT, RANK_STATUS, RANK_STEPS, abandonRank, canSubmit, chooseOption, createRankSession, passQuestion, pauseForPreparation,
  prefetchNext, prepareFirstQuestion, remainingTime, resumeAfterPreparation, startRankTimer, submitAnswer, summarizeRank, updateClock,
} from '../js/rank/rank-session.js';
import {
  averageScore, readRankRecord, recordRankAbandon, recordRankResult, recordRankStart, rankErrorKinds,
} from '../js/rank/rank-records.js';
import { createDefaultSaveData, migrateSaveData, summarizeSaveData, validateSaveData } from '../js/storage/save-schema.js';
import { decodeTransferCode, encodeTransferCode } from '../js/storage/transfer-code.js';
import { overview } from '../js/records/statistics.js';
import { emptyProbabilityInput } from '../js/utils/probability.js';

// ---------------------------------------------------------------- 段位・レベル
test('段位：得点の境界（5点ごとに1つ上がる。0〜4=未認定・5=9級・45=1級・50=初段・95=十段・100以上=皆伝）', () => {
  const expected = ['unranked', 'kyu-9', 'kyu-8', 'kyu-7', 'kyu-6', 'kyu-5', 'kyu-4', 'kyu-3', 'kyu-2', 'kyu-1',
    'dan-1', 'dan-2', 'dan-3', 'dan-4', 'dan-5', 'dan-6', 'dan-7', 'dan-8', 'dan-9', 'dan-10', 'master'];
  expected.forEach((id, i) => {
    assert.equal(rankForScore(i * 5, 'counting').id, id, `score ${i * 5}`);
    if (i > 0) assert.equal(rankForScore(i * 5 - 1, 'counting').id, expected[i - 1], `score ${i * 5 - 1}`);
  });
  for (const s of [100, 105, 120, 500]) assert.equal(rankForScore(s, 'probability').id, 'master');
  assert.equal(rankForScore(95, 'probability').id, 'dan-10');
  assert.equal(RANKS.length - 1, 20, '20段階');
  assert.equal(rankById('kyu-9').label, '9級');
  assert.equal(rankById('kyu-6').group, 'kyu');
  assert.equal(rankById('dan-1').label, '初段');
  assert.equal(rankById('dan-10').label, '十段');
  assert.equal(rankById('master').label, '皆伝');
  assert.equal(requiredScore('dan-3', 'counting'), 60);
  assert.equal(requiredScore('kyu-1', 'counting'), 45);
  assert.equal(requiredScore('master', 'counting'), 100);
  assert.deepEqual(nextRank(55, 'counting'), { rank: rankById('dan-3'), remaining: 5 });
  assert.deepEqual(nextRank(57, 'counting'), { rank: rankById('dan-3'), remaining: 3 });
  assert.equal(nextRank(100, 'counting'), null);
  assert.equal(nextRank(0, 'counting').rank.id, 'kyu-9');
  // 段位のグループ（バッジのデザイン）
  assert.equal(rankById('kyu-1').group, 'kyu');
  assert.equal(rankById('dan-5').group, 'dan-low');
  assert.equal(rankById('dan-6').group, 'dan-high');
  assert.equal(rankById('master').group, 'master');
});

test('レベル：得点 0〜29=1・30〜59=2・60〜89=3・90〜119=4・120〜149=5・150以上=MAX（3問正解ごと）', () => {
  const table = [[0, 1], [25, 1], [30, 2], [55, 2], [60, 3], [85, 3], [90, 4], [115, 4], [120, 5], [145, 5], [150, 6], [300, 6]];
  for (const [score, level] of table) assert.equal(levelForScore(score), level, `score ${score}`);
});

test('認定コース：小6は場合の数検定のみ、中2は場合の数検定と確率検定', () => {
  assert.deepEqual(rankCoursesForGrade('elementary6').map((c) => c.id), ['counting']);
  assert.deepEqual(rankCoursesForGrade('junior2').map((c) => c.id), ['counting', 'probability']);
});

// ---------------------------------------------------------------- タイマー
test('タイマー：経過時間から計算・ペナルティ・技術的な待ち時間の一時停止・表示（切り上げ・負にしない）', () => {
  const c = new RankClock({ normalMs: 120000, overtimeMs: 15000 });
  assert.equal(c.normalRemaining(5000), 120000, '開始前は進まない');
  c.start(1000);
  assert.equal(c.normalRemaining(11000), 110000);
  c.addPenalty(3000);
  assert.equal(c.normalRemaining(11000), 107000);
  c.pause(11000);
  assert.equal(c.normalRemaining(20000), 107000, '一時停止中は進まない');
  c.resume(20000);
  assert.equal(c.normalRemaining(21000), 106000);
  c.stop(30000);
  assert.equal(c.normalRemaining(99999), 97000, '停止後は進まない');
  assert.equal(formatClock(120000), '02:00');
  assert.equal(formatClock(400), '00:01');
  assert.equal(formatClock(-500), '00:00');
  assert.equal(formatClock(61000), '01:01');
});

// ---------------------------------------------------------------- セッション（偽の問題で進行だけを確かめる）
let serial = 0;
function fakeQuestion(level = 1, { fraction = false, format = 'tree' } = {}) {
  serial += 1;
  return {
    id: `rank-fake-${serial}`,
    signature: `sig-${serial}`,
    format,
    categoryGroup: `group-${serial % 3}`,
    rankLevel: level,
    options: [
      { id: 'A', isCorrect: false, diff: 'order' },
      { id: 'B', isCorrect: true, diff: null },
      { id: 'C', isCorrect: false, diff: 'reuse' },
    ],
    correctOptionId: 'B',
    answer: fraction ? { type: 'fraction', numerator: 1, denominator: 6 } : { type: 'integer', value: 6 },
  };
}

function newSession(o = {}) {
  const requests = [];
  const s = createRankSession({
    course: o.course ?? 'counting',
    grade: 'elementary6',
    seed: 1,
    provider: (req) => {
      requests.push(req);
      return o.empty ? null : fakeQuestion(req.level, o);
    },
    ...(o.timing ? { timing: o.timing } : {}),
    ...(o.developer ? { developer: o.developer } : {}),
  });
  s.requests = requests;
  return s;
}

function started(o = {}) {
  const s = newSession(o);
  assert.equal(prepareFirstQuestion(s), true);
  assert.equal(s.status, RANK_STATUS.COUNTDOWN);
  startRankTimer(s, 0);
  return s;
}

/** いまの問題を正しく解く（みきわめる・もとめるの結果の両方を返すときは both） */
function solve(s, now, input = '6', both = false) {
  const chosen = chooseOption(s, 'B', now);
  assert.equal(chosen.correct, true);
  const answered = submitAnswer(s, s.current.question.answer.type === 'fraction' ? { mode: 'fraction', numerator: '1', denominator: '6', integer: '' } : input, now);
  return both ? [chosen, answered] : answered;
}

test('セッション：カウントダウンは時間を使わない（タイマーは第1問が操作できるときに開始）', () => {
  const s = newSession();
  prepareFirstQuestion(s);
  assert.equal(remainingTime(s, 999999).ms, 120000);
  startRankTimer(s, 5000);
  assert.equal(s.status, RANK_STATUS.PLAYING);
  assert.equal(remainingTime(s, 15000).ms, 110000);
  assert.equal(startRankTimer(s, 9000), false, '二重に開始しない');
});

test('セッション：問題を用意できないときは始めない', () => {
  const s = newSession({ empty: true });
  assert.equal(prepareFirstQuestion(s), false);
  assert.equal(s.status, RANK_STATUS.PREPARING);
});

test('セッション：STEP 1 の不正解は減点・入力の停止・同じ選択肢のまま。正解で +5点して STEP 2 へ', () => {
  const s = started();
  const q = s.current.question;
  const r1 = chooseOption(s, 'A', 1000);
  assert.equal(r1.correct, false);
  assert.equal(r1.penaltyMs, 3000);
  assert.equal(s.clock.penaltyMs, 3000);
  assert.equal(chooseOption(s, 'C', 1200).accepted, false, '0.5秒の停止中は選べない');
  assert.equal(s.current.question, q, '同じ問題・同じ選択肢');
  const r2 = chooseOption(s, 'C', 1600);
  assert.equal(r2.correct, false);
  assert.equal(r2.penaltyMs, 6000, '2回目の誤答は −6秒');
  assert.equal(s.clock.penaltyMs, 9000);
  assert.equal(s.score, 0, '誤答で得点は増えない');
  const ok = chooseOption(s, 'B', 2200);
  assert.equal(ok.correct, true);
  assert.equal(ok.points, 5);
  assert.equal(ok.rankUp.id, 'kyu-9', 'みきわめるの正解だけで5点＝9級');
  assert.equal(s.score, 5);
  assert.equal(s.current.step, RANK_STEPS.SOLVE);
  assert.equal(chooseOption(s, 'B', 2300).accepted, false, 'STEP 2 で選び直しはできない');
  assert.equal(s.wrongChoices, 2);
});

test('セッション：STEP 2 の誤答は減点、未入力は答え合わせできない（ペナルティなし）、正解で +5点して次の問題', () => {
  const s = started();
  chooseOption(s, 'B', 100);
  assert.equal(s.score, 5);
  assert.equal(canSubmit(s.current.question, ''), false);
  assert.equal(submitAnswer(s, '', 200).accepted, false);
  assert.equal(s.clock.penaltyMs, 0);
  const wrong = submitAnswer(s, '5', 300);
  assert.equal(wrong.correct, false);
  assert.equal(s.clock.penaltyMs, 3000);
  assert.equal(s.current.step, RANK_STEPS.SOLVE, '同じ問題のまま');
  const before = s.current.question.id;
  const ok = submitAnswer(s, '6', 400);
  assert.equal(ok.correct, true);
  assert.equal(ok.points, 5);
  assert.equal(s.score, 10, '1問で10点');
  assert.equal(s.correct, 1);
  assert.equal(ok.rankUp.id, 'kyu-8');
  assert.equal(ok.bonusMs, 0, '誤答したあとの正解では時間はふえない');
  assert.equal(s.questionResults[0].points, 10);
  assert.notEqual(s.current.question.id, before, '次の問題');
  assert.equal(s.current.step, RANK_STEPS.CHOOSE);
  assert.equal(s.questionResults[0].status, RANK_RESULT.RETRY, '誤答後の正解は○');
  assert.equal(submitAnswer(s, '6', 500).accepted, false, '同じ答え合わせを二重に処理しない');
  assert.equal(s.score, 10);
});

test('誤答の減点：1回のプレイで n 回目の誤答は 3秒 × n（図・答えを合わせて数え、問題が変わっても続く）', () => {
  const s = started({ timing: { ...RANK_TIMING, normalMs: 10 ** 6 } });
  const penalties = [];
  penalties.push(chooseOption(s, 'A', 1000).penaltyMs);
  chooseOption(s, 'B', 2000);
  penalties.push(submitAnswer(s, '1', 3000).penaltyMs);
  penalties.push(submitAnswer(s, '2', 4000).penaltyMs);
  submitAnswer(s, '6', 5000);
  penalties.push(chooseOption(s, 'C', 6000).penaltyMs);
  assert.deepEqual(penalties, [3000, 6000, 9000, 12000]);
  assert.equal(s.clock.penaltyMs, 30000);
  // パス（−5秒）・約分不足は誤答の回数に数えない
  passQuestion(s, 7000);
  assert.equal(s.clock.penaltyMs, 35000);
  assert.equal(chooseOption(s, 'A', 8000).penaltyMs, 15000, '5回目');
});

test('ノーミスの正解：場合の数検定は +1秒、確率検定は +3秒（誤答があった問題・時間なしでは増えない）', () => {
  const s = started();
  chooseOption(s, 'B', 10000);
  const ok = submitAnswer(s, '6', 11000);
  assert.equal(ok.correct, true);
  assert.equal(ok.bonusMs, 1000);
  assert.equal(s.clock.penaltyMs, -1000);
  assert.equal(remainingTime(s, 11000).ms, 110000);
  // 図の選びまちがいがあった問題は増えない
  chooseOption(s, 'A', 12000);
  chooseOption(s, 'B', 13000);
  assert.equal(submitAnswer(s, '6', 14000).bonusMs, 0);
  assert.equal(s.bonusMs, 1000);
  assert.equal(summarizeRank(s).bonusMs, 1000);
  const p = started({ course: 'probability', fraction: true });
  chooseOption(p, 'B', 20000);
  const pok = submitAnswer(p, { mode: 'fraction', numerator: '1', denominator: '6', integer: '' }, 21000);
  assert.equal(pok.correct, true);
  assert.equal(pok.bonusMs, 3000);
  assert.equal(remainingTime(p, 21000).ms, 102000);
  // 約分不足は誤答に数えないので、そのあと正解しても増える
  const p2 = started({ course: 'probability', fraction: true });
  chooseOption(p2, 'B', 5000);
  assert.equal(submitAnswer(p2, { mode: 'fraction', numerator: '2', denominator: '12', integer: '' }, 6000).soft, true);
  assert.equal(submitAnswer(p2, { mode: 'fraction', numerator: '1', denominator: '6', integer: '' }, 7000).bonusMs, 3000);
  // 制限時間より多くはならない（開始直後の正解）
  const q = started({ course: 'probability', fraction: true });
  chooseOption(q, 'B', 0);
  assert.equal(submitAnswer(q, { mode: 'fraction', numerator: '1', denominator: '6', integer: '' }, 1500).bonusMs, 1000, '1秒単位で、使った時間まで');
  assert.equal(remainingTime(q, 1500).ms, 119500);
  // 時間なし
  const u = started({ timing: { ...RANK_TIMING, noMissBonusMs: { counting: 0, probability: 0 } } });
  chooseOption(u, 'B', 1000);
  assert.equal(submitAnswer(u, '6', 2000).bonusMs, 0);
});

test('ノーミスの正解：ロスタイム中の正解では時間は増えない（その正解で終了）', () => {
  const s = started();
  chooseOption(s, 'B', 1000);
  updateClock(s, 120500);
  assert.equal(s.status, RANK_STATUS.OVERTIME);
  const ok = submitAnswer(s, '6', 121000);
  assert.equal(ok.correct, true);
  assert.equal(ok.bonusMs, 0);
  assert.equal(s.status, RANK_STATUS.FINISHED);
});

test('誤答の減点：時間なし（減点0）のときは減点しない', () => {
  const s = started({ timing: { ...RANK_TIMING, wrongPenaltyMs: 0 } });
  chooseOption(s, 'A', 1000);
  chooseOption(s, 'C', 2000);
  assert.equal(s.clock.penaltyMs, 0);
});

test('セッション：確率の約分不足は時間を減らさず得点も加えない。分母0は答え合わせできない', () => {
  const s = started({ fraction: true });
  chooseOption(s, 'B', 100);
  const zero = { ...emptyProbabilityInput(), numerator: '1', denominator: '0' };
  assert.equal(canSubmit(s.current.question, zero), false);
  assert.equal(submitAnswer(s, zero, 150).accepted, false);
  const soft = submitAnswer(s, { ...emptyProbabilityInput(), numerator: '2', denominator: '12' }, 200);
  assert.equal(soft.soft, true);
  assert.equal(s.clock.penaltyMs, 0);
  assert.equal(s.score, 5, 'みきわめるの5点だけ');
  assert.equal(s.softErrors, 1);
  const ok = submitAnswer(s, { ...emptyProbabilityInput(), numerator: '1', denominator: '6' }, 300);
  assert.equal(ok.correct, true);
  assert.equal(s.questionResults[0].status, RANK_RESULT.FIRST_TRY, '約分不足は誤答に数えない');
});

test('セッション：パスは −5秒で同じレベルの次の問題（STEP 1・STEP 2 のどちらでも。みきわめるの得点は残る）', () => {
  const s = started();
  const r = passQuestion(s, 1000);
  assert.ok(r.events.includes('pass'));
  assert.equal(s.clock.penaltyMs, 5000);
  chooseOption(s, 'B', 2000);
  passQuestion(s, 3000);
  assert.equal(s.passes, 2);
  assert.equal(s.score, 5);
  assert.deepEqual(s.questionResults.map((x) => x.points), [0, 5]);
  assert.deepEqual(s.questionResults.map((x) => x.status), ['pass', 'pass']);
  assert.equal(s.status, RANK_STATUS.PLAYING);
});

test('ロスタイム：解答中に通常時間が終わると1回だけ15秒。正解で終了（次の問題は出さない）', () => {
  const s = started();
  const ev = updateClock(s, 120000);
  assert.deepEqual(ev, ['overtime']);
  assert.equal(s.status, RANK_STATUS.OVERTIME);
  assert.deepEqual(remainingTime(s, 125000), { phase: 'overtime', ms: 10000 });
  const r = solve(s, 126000);
  assert.equal(r.correct, true);
  assert.equal(s.status, RANK_STATUS.FINISHED);
  assert.equal(s.endReason, 'overtime-cleared');
  assert.equal(s.overtimeResult, 'cleared');
  assert.equal(s.current, null);
  assert.equal(s.score, 10);
});

test('ロスタイム：残り1秒で不正解なら、ロスタイムは13秒から', () => {
  const s = started();
  chooseOption(s, 'A', 119000);
  assert.equal(s.status, RANK_STATUS.OVERTIME);
  assert.deepEqual(remainingTime(s, 119000), { phase: 'overtime', ms: 13000 });
});

test('ロスタイム：時間切れで終了（未完了の問題は△）、ロスタイム中のパスで終了', () => {
  const a = started();
  updateClock(a, 120000);
  updateClock(a, 135000);
  assert.equal(a.status, RANK_STATUS.FINISHED);
  assert.equal(a.endReason, 'overtime-up');
  assert.equal(a.questionResults.at(-1).status, RANK_RESULT.TIMEOUT);
  const b = started();
  updateClock(b, 121000);
  const r = passQuestion(b, 122000);
  assert.ok(r.events.includes('finished'));
  assert.equal(b.endReason, 'overtime-pass');
  assert.equal(b.questionResults.at(-1).status, RANK_RESULT.PASS);
});

test('パスで通常時間が0以下になったら、ロスタイムなしで終了', () => {
  const s = started();
  passQuestion(s, 116000);
  assert.equal(s.status, RANK_STATUS.FINISHED);
  assert.equal(s.endReason, 'pass-time-up');
  assert.equal(s.overtimeUsed, false);
});

test('時間切れと答え合わせがほぼ同時：操作を受け付けた時刻で判定する', () => {
  // 通常時間の終わる直前に受け付けた正解は、通常の正解として次の問題へ
  const a = started();
  chooseOption(a, 'B', 100);
  const r = submitAnswer(a, '6', 119999);
  assert.equal(r.correct, true);
  assert.equal(a.status, RANK_STATUS.PLAYING);
  // 通常時間が終わった後に受け付けた操作は、先にロスタイムへ切り替えてから判定する
  const b = started();
  chooseOption(b, 'B', 100);
  const r2 = submitAnswer(b, '6', 120001);
  assert.equal(r2.correct, true);
  assert.equal(b.status, RANK_STATUS.FINISHED);
  assert.equal(b.endReason, 'overtime-cleared');
});

test('ロスタイムは1回だけ・終了後の操作は無効（二重の終了・二重加算をしない）', () => {
  const s = started();
  updateClock(s, 120000);
  updateClock(s, 140000);
  const results = s.questionResults.length;
  assert.deepEqual(updateClock(s, 150000), []);
  assert.equal(chooseOption(s, 'B', 150000).accepted, false);
  assert.equal(passQuestion(s, 150000).accepted, false);
  assert.equal(submitAnswer(s, '6', 150000).accepted, false);
  assert.equal(abandonRank(s, 150000), false, '終了後は途中終了にしない');
  assert.equal(s.questionResults.length, results);
});

test('バックグラウンド：時間は止まらず、戻ったときに経過時間で計算し直す', () => {
  const s = started();
  // 通常時間の途中で長く離れても、戻ったとき（解答中の問題がある）にロスタイムになり、さらに過ぎていれば終了
  const ev = updateClock(s, 10 * 60 * 1000);
  assert.deepEqual(ev, ['overtime', 'finished']);
  assert.equal(s.status, RANK_STATUS.FINISHED);
});

test('問題がない状態で通常時間が終わったら終了（ロスタイムなし）', () => {
  const s = started();
  s.current = null;
  updateClock(s, 120000);
  assert.equal(s.endReason, 'time-up');
});

test('レベルアップ・段位アップ・皆伝到達と、皆伝のあとも記録を伸ばせる', () => {
  const s = started({ timing: { ...RANK_TIMING, normalMs: 10 ** 9 } });
  const ups = [];
  for (let i = 0; i < 9; i += 1) {
    for (const r of solve(s, 1000 + i * 1000, '6', true)) {
      // ステップの正解ごとに5点ずつ増える
      ups.push({ score: (ups.length + 1) * 5, level: r.levelUp, rank: r.rankUp?.id ?? null, master: r.master });
    }
  }
  assert.deepEqual(ups.filter((x) => x.level).map((x) => x.score), [30, 60, 90]);
  assert.equal(ups.filter((x) => x.rank).length, 18, 'ステップの正解ごとに1つずつ上がる');
  assert.deepEqual(ups.filter((x) => x.master), [], '90点ではまだ皆伝ではない');
  assert.equal(s.score, 90);
  assert.equal(rankForScore(s.score, 'counting').id, 'dan-9');
  const masters = [];
  for (let i = 0; i < 9; i += 1) {
    for (const r of solve(s, 20000 + i * 1000, '6', true)) if (r.master) masters.push(s.score);
  }
  assert.deepEqual(masters, [100], '100点で皆伝');
  assert.equal(s.score, 180);
  assert.equal(s.level, 6);
  // 出題の要求は、いまのレベルで行う
  assert.equal(s.requests.at(-1).level, 6);
  const sum = summarizeRank(s);
  assert.equal(sum.rank.id, 'master');
  assert.equal(sum.firstTry, 18);
  assert.equal(sum.correct, 18);
  assert.equal(sum.score, 180);
});

test('先行生成：いまのレベルと次のレベルを用意し、出題に使う（同じ問題は出さない）', () => {
  const s = started();
  solve(s, 100);
  solve(s, 200);
  prefetchNext(s);
  assert.ok(s.prefetched[1], 'いまのレベル（正解2問：LEVEL 1）');
  assert.ok(s.prefetched[2], '次に正解したときのレベル');
  const pre = s.prefetched[2];
  solve(s, 300);
  assert.equal(s.current.question, pre, '用意した問題を使う');
  const sigs = [...s.usedSignatures];
  assert.equal(new Set(sigs).size, sigs.length);
});

test('プレイ時間：時間切れの判定が遅れても、制限時間を超えて数えない', () => {
  const s = started();
  chooseOption(s, 'A', 1000);
  updateClock(s, 10 * 60 * 1000);
  // 通常時間 120秒 − ペナルティ 3秒 ＋ ロスタイム 15秒
  assert.equal(summarizeRank(s).playMs, 132000);
});

test('技術的な待ち時間だけ時計を止める', () => {
  const s = started();
  pauseForPreparation(s, 1000);
  resumeAfterPreparation(s, 1500);
  assert.equal(remainingTime(s, 2000).ms, 118500);
});

test('形式のバランス：同じ形式が3問続いたら、次は別の形式を希望する', () => {
  const s = started({ timing: { ...RANK_TIMING, normalMs: 10 ** 9 } });
  for (let i = 0; i < 3; i += 1) solve(s, 100 + i);
  // 偽の問題はすべて樹形図なので、次の要求は表を希望する
  assert.equal(s.requests.at(-1).preferFormat, 'table');
});

test('開発者確認：開始得点・残り時間を指定でき、記録しない', () => {
  const s = newSession({ developer: { startScore: 60, startRemainingMs: 30000 } });
  prepareFirstQuestion(s);
  startRankTimer(s, 0);
  assert.equal(s.score, 60);
  assert.equal(s.level, 3);
  assert.equal(remainingTime(s, 0).ms, 30000);
  assert.equal(s.persistResults, false);
});

test('途中終了：状態が abandoned になり、以降の操作は無効', () => {
  const s = started();
  assert.equal(abandonRank(s, 5000), true);
  assert.equal(s.status, RANK_STATUS.ABANDONED);
  assert.equal(abandonRank(s, 6000), false);
  assert.equal(chooseOption(s, 'B', 7000).accepted, false);
});

// ---------------------------------------------------------------- 記録
function finishedSession(score, { course = 'counting' } = {}) {
  const s = started({ timing: { ...RANK_TIMING, normalMs: 10 ** 6 } });
  s.course = course;
  for (let i = 0; i < score; i += 1) solve(s, 100 + i);
  chooseOption(s, 'A', 5000);
  passQuestion(s, 6000);
  // 時間を大きく進めて終了させる（解答中の問題は時間切れ）
  updateClock(s, 10 ** 7);
  assert.equal(s.status, RANK_STATUS.FINISHED);
  return s;
}

function playOnce(d, score, { course = 'counting', id = `a-${Math.random()}` } = {}) {
  const s = finishedSession(score, { course });
  recordRankStart(d, {
    attemptId: id, course, grade: 'junior2', startedAt: '2026-12-03T00:00:00.000Z', tabId: 't',
  });
  return recordRankResult(d, {
    attemptId: id, course, grade: 'junior2', summary: summarizeRank(s), results: s.questionResults, completedAt: new Date(2026, 11, 3, 10), courseName: 'x',
  });
}

test('記録：開始で挑戦回数、終了で最高記録・段位（下がらない）・累計。同じ挑戦は二重に数えない', () => {
  const d = createDefaultSaveData(new Date(2026, 11, 1));
  const r1 = playOnce(d, 4, { id: 'a1' });
  assert.equal(r1.newRecord, true);
  assert.equal(r1.rankUp, true);
  let rec = readRankRecord(d, 'counting');
  assert.equal(rec.bestScore, 40, '4問 × 10点');
  assert.equal(rec.bestRank, 'kyu-2');
  assert.ok(rec.rankAchievedAt['kyu-9'] && rec.rankAchievedAt['kyu-2'], '飛び級しても下の段位も獲得');
  assert.equal(rec.rankAchievedAt['kyu-1'], undefined);
  assert.equal(recordRankResult(d, { attemptId: 'a1', course: 'counting', grade: 'junior2', summary: { score: 20 } }), false, '二重に数えない');
  const r2 = playOnce(d, 3, { id: 'a2' });
  assert.equal(r2.newRecord, false);
  rec = readRankRecord(d, 'counting');
  assert.equal(rec.bestScore, 40);
  assert.equal(rec.bestRank, 'kyu-2', '最高段位は下がらない');
  assert.equal(rec.attempts, 2);
  assert.equal(rec.completedAttempts, 2);
  assert.equal(rec.totalCorrect, 7, '両方のステップを正解した問題の累計');
  assert.equal(rec.totalScore, 70);
  assert.equal(averageScore(rec), 35);
  assert.equal(d.activeRank, null);
  // コースごとに独立
  assert.equal(readRankRecord(d, 'probability').attempts, 0);
  // 学習履歴
  assert.equal(d.recentSessions[0].playMode, 'rank');
  assert.equal(d.recentSessions[1].notes[0], 'NEW RECORD!');
  assert.equal(d.recentSessions[1].score, 40);
  assert.deepEqual(validateSaveData(d), []);
});

test('記録：途中終了は1回だけ数え、得点は認定しない', () => {
  const d = createDefaultSaveData();
  recordRankStart(d, {
    attemptId: 'x1', course: 'probability', grade: 'junior2', startedAt: new Date().toISOString(), tabId: 't',
  });
  assert.equal(d.activeRank.attemptId, 'x1');
  assert.equal(recordRankAbandon(d, 'x1', 'probability'), true);
  assert.equal(recordRankAbandon(d, 'x1', 'probability'), false);
  const rec = readRankRecord(d, 'probability');
  assert.equal(rec.attempts, 1);
  assert.equal(rec.abandonedAttempts, 1);
  assert.equal(rec.bestScore, 0);
  assert.equal(rec.bestRank, 'unranked');
  assert.equal(d.activeRank, null);
  assert.deepEqual(validateSaveData(d), []);
});

test('記録：正解率・カテゴリ別には入れず、プレイ回数・解答数・学習した日には入れる', () => {
  const d = createDefaultSaveData(new Date(2026, 11, 1));
  playOnce(d, 5, { id: 'b1' });
  const ov = overview(d, 'junior2');
  assert.equal(ov.sessions, 1);
  assert.equal(ov.questions, 6, '正解5＋パス1（時間切れの問題は数えない）');
  assert.equal(ov.firstRate, null, '初回正解率には入れない');
  assert.equal(d.studyDays.length, 1);
  assert.deepEqual(Object.keys(d.stats.cells ?? {}).length, 0);
});

test('記録：誤答の分類（順番・再使用・入力・パス・時間切れ）', () => {
  const s = started();
  chooseOption(s, 'A', 100); // order
  chooseOption(s, 'C', 700); // reuse
  chooseOption(s, 'B', 1300);
  submitAnswer(s, '1', 1400); // count
  submitAnswer(s, '6', 1500);
  passQuestion(s, 2000);
  updateClock(s, 120000);
  updateClock(s, 200000);
  const kinds = rankErrorKinds(s.questionResults);
  assert.deepEqual(kinds, {
    order: 1, reuse: 1, count: 1, pass: 1, timeout: 1,
  });
});

test('保存データ：古い記録（rankRecords なし）を読み込むと初期値を補い、最高段位は最高得点と一致させる', () => {
  const old = createDefaultSaveData();
  delete old.rankRecords;
  delete old.activeRank;
  const m = migrateSaveData(structuredClone(old));
  assert.deepEqual(m.rankRecords, {});
  assert.equal(m.activeRank, null);
  assert.deepEqual(validateSaveData(m), []);
  const broken = createDefaultSaveData();
  playOnce(broken, 4, { id: 'c1' });
  broken.rankRecords.counting.bestRank = 'master';
  const fixed = migrateSaveData(structuredClone(broken));
  assert.equal(fixed.rankRecords.counting.bestRank, rankForScore(40).id);
  assert.equal(fixed.rankRecords.counting.bestScore, 40, '得点制の記録はそのまま');
  assert.ok(summarizeSaveData(fixed).hasRecords);
});

test('保存データ：Ver. 0.6.0（正解数制）の記録は得点制に直す（正解数 × 10点。何度読み込んでも同じ）', () => {
  const old = createDefaultSaveData();
  old.rankRecords = {
    counting: {
      attempts: 3, completedAttempts: 2, abandonedAttempts: 1, bestScore: 6, bestRank: 'dan-1', totalCorrect: 9, totalPlayTime: 240,
      totalWrongChoices: 1, totalWrongAnswers: 2, totalPasses: 1, totalSoftErrors: 0, totalTimeouts: 1, totalQuestions: 11,
      errorKinds: { order: 1 }, firstPlayedAt: '2026-12-03T00:00:00.000Z', lastPlayedAt: '2026-12-03T01:00:00.000Z',
      bestRecordAt: '2026-12-03T01:00:00.000Z', rankAchievedAt: { 'kyu-5': '2026-12-03T01:00:00.000Z', 'dan-1': '2026-12-03T01:00:00.000Z' },
    },
  };
  old.recentSessions = [{
    id: 'r1', playMode: 'rank', at: '2026-12-03T01:00:00.000Z', grade: 'junior2', rankCourse: 'counting', score: 6, rankId: 'dan-1', questionCount: 7, firstTryCount: 0, elapsedMs: 120000, label: 'x', notes: [],
  }];
  const m = migrateSaveData(structuredClone(old));
  const r = m.rankRecords.counting;
  assert.equal(r.bestScore, 60);
  assert.equal(r.totalScore, 90);
  assert.equal(r.totalCorrect, 9);
  assert.equal(r.bestRank, 'dan-3');
  assert.equal(r.scoreVersion, 3);
  assert.equal(r.rankAchievedAt['dan-3'], '2026-12-03T01:00:00.000Z', '新しく届いた段位の日時を補う');
  assert.equal(r.rankAchievedAt['dan-4'], undefined);
  assert.equal(m.recentSessions[0].score, 60);
  assert.equal(m.recentSessions[0].rankId, 'dan-3');
  assert.deepEqual(validateSaveData(m), []);
  const again = migrateSaveData(structuredClone(m));
  assert.equal(again.rankRecords.counting.bestScore, 60, '2回目は変えない');
  assert.equal(again.recentSessions[0].score, 60);
});

test('保存データ：Ver. 0.6.1〜0.6.2（16段階）の記録は、得点はそのままで20段階の段位に付け直す（何度読み込んでも同じ）', () => {
  const old = createDefaultSaveData();
  const d1 = '2026-12-01T00:00:00.000Z';
  const d2 = '2026-12-02T00:00:00.000Z';
  const d3 = '2026-12-03T00:00:00.000Z';
  old.rankRecords = {
    counting: {
      scoreVersion: 2, attempts: 3, completedAttempts: 3, abandonedAttempts: 0, bestScore: 60, bestRank: 'dan-7', totalScore: 120, totalCorrect: 10,
      totalPlayTime: 360, totalWrongChoices: 0, totalWrongAnswers: 0, totalPasses: 0, totalSoftErrors: 0, totalTimeouts: 0, totalQuestions: 12,
      errorKinds: {}, firstPlayedAt: d1, lastPlayedAt: d3, bestRecordAt: d3,
      // 旧16段階：5級=5点（12/1）、初段=30点（12/2）、七段=60点（12/3）
      rankAchievedAt: { 'kyu-5': d1, 'kyu-1': d1, 'dan-1': d2, 'dan-7': d3 },
    },
  };
  old.recentSessions = [{
    id: 'r2', playMode: 'rank', scoreVersion: 2, at: d3, grade: 'junior2', rankCourse: 'counting', score: 60, correct: 6, rankId: 'dan-7', questionCount: 7, firstTryCount: 6, elapsedMs: 120000, label: 'x', notes: [],
  }];
  const m = migrateSaveData(structuredClone(old));
  const r = m.rankRecords.counting;
  assert.equal(r.bestScore, 60, '得点は変えない');
  assert.equal(r.totalScore, 120);
  assert.equal(r.bestRank, 'dan-3', '60点は20段階では三段');
  assert.equal(r.scoreVersion, 3);
  assert.equal(r.rankAchievedAt['kyu-9'], d1, '5点に届いた日');
  assert.equal(r.rankAchievedAt['kyu-4'], d2, '30点に届いた日（旧初段）');
  assert.equal(r.rankAchievedAt['kyu-3'], d3, '35点以上は旧七段の日');
  assert.equal(r.rankAchievedAt['dan-3'], d3);
  assert.equal(r.rankAchievedAt['dan-4'], undefined, '届いていない段位は付けない');
  assert.equal(r.rankAchievedAt['dan-7'], undefined);
  assert.equal(m.recentSessions[0].score, 60);
  assert.equal(m.recentSessions[0].correct, 6);
  assert.equal(m.recentSessions[0].rankId, 'dan-3');
  assert.deepEqual(validateSaveData(m), []);
  assert.deepEqual(migrateSaveData(structuredClone(m)).rankRecords, m.rankRecords, '2回目は変えない');
});

test('保存データ：記録の不整合（完了＋中断が挑戦回数より多い など）を検出する', () => {
  const d = createDefaultSaveData();
  playOnce(d, 2, { id: 'd1' });
  d.rankRecords.counting.completedAttempts = 5;
  assert.ok(validateSaveData(d).length > 0);
  const e = createDefaultSaveData();
  e.rankRecords = { unknown: {} };
  assert.ok(validateSaveData(e).length > 0);
});

test('引継ぎコード：段位認定の記録を引き継ぐ（進行中の段位認定は入れない。認定された段位は日時を除いて運ぶ）', async () => {
  const d = createDefaultSaveData();
  playOnce(d, 6, { id: 'e1', course: 'probability' });
  recordRankStart(d, {
    attemptId: 'e2', course: 'counting', grade: 'junior2', startedAt: new Date().toISOString(), tabId: 't',
  });
  const { code } = await encodeTransferCode(d);
  assert.ok(code.startsWith('PB2.'));
  const back = await decodeTransferCode(code);
  assert.deepEqual(Object.keys(back.rankRecords.probability.rankAchievedAt), Object.keys(d.rankRecords.probability.rankAchievedAt));
  assert.deepEqual(back.rankRecords.probability.errorKinds, d.rankRecords.probability.errorKinds, '誤答の分類は画面に出るので運ぶ');
  assert.equal(back.rankRecords.probability.totalScore, d.rankRecords.probability.totalScore);
  assert.equal(back.rankRecords.probability.bestScore, 60);
  assert.equal(back.rankRecords.probability.bestRank, 'dan-3');
  assert.equal(back.activeRank, null);
});

test('学習記録の削除：初期データには段位認定の記録がない（設定の初期化は app.js で記録を残す）', () => {
  const fresh = createDefaultSaveData();
  assert.deepEqual(fresh.rankRecords, {});
  assert.equal(fresh.activeRank, null);
});
