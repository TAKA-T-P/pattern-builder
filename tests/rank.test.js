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
test('段位：正解数の境界（0=未認定・1〜5=5級〜1級・6〜15=初段〜十段・16以上=皆伝）', () => {
  const expected = ['unranked', 'kyu-5', 'kyu-4', 'kyu-3', 'kyu-2', 'kyu-1',
    'dan-1', 'dan-2', 'dan-3', 'dan-4', 'dan-5', 'dan-6', 'dan-7', 'dan-8', 'dan-9', 'dan-10', 'master'];
  expected.forEach((id, score) => assert.equal(rankForScore(score, 'counting').id, id, `score ${score}`));
  for (const s of [17, 18, 20, 50]) assert.equal(rankForScore(s, 'probability').id, 'master');
  assert.equal(RANKS.length - 1, 16, '16段階');
  assert.equal(rankById('dan-1').label, '初段');
  assert.equal(rankById('dan-10').label, '十段');
  assert.equal(rankById('master').label, '皆伝');
  assert.equal(requiredScore('dan-3', 'counting'), 8);
  assert.deepEqual(nextRank(7, 'counting'), { rank: rankById('dan-3'), remaining: 1 });
  assert.equal(nextRank(16, 'counting'), null);
  assert.equal(nextRank(0, 'counting').rank.id, 'kyu-5');
  // 段位のグループ（バッジのデザイン）
  assert.equal(rankById('kyu-1').group, 'kyu');
  assert.equal(rankById('dan-5').group, 'dan-low');
  assert.equal(rankById('dan-6').group, 'dan-high');
  assert.equal(rankById('master').group, 'master');
});

test('レベル：0〜2=1・3〜5=2・6〜8=3・9〜11=4・12〜14=5・15以上=MAX', () => {
  const table = [[0, 1], [2, 1], [3, 2], [5, 2], [6, 3], [8, 3], [9, 4], [11, 4], [12, 5], [14, 5], [15, 6], [30, 6]];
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
    course: 'counting',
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

/** いまの問題を正しく解く */
function solve(s, now, input = '6') {
  assert.equal(chooseOption(s, 'B', now).correct, true);
  return submitAnswer(s, s.current.question.answer.type === 'fraction' ? { mode: 'fraction', numerator: '1', denominator: '6', integer: '' } : input, now);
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

test('セッション：STEP 1 の不正解は −3秒・入力の停止・同じ選択肢のまま。正解で STEP 2 へ', () => {
  const s = started();
  const q = s.current.question;
  const r1 = chooseOption(s, 'A', 1000);
  assert.equal(r1.correct, false);
  assert.equal(s.clock.penaltyMs, 3000);
  assert.equal(chooseOption(s, 'C', 1200).accepted, false, '0.5秒の停止中は選べない');
  assert.equal(s.current.question, q, '同じ問題・同じ選択肢');
  assert.equal(chooseOption(s, 'C', 1600).correct, false);
  assert.equal(s.clock.penaltyMs, 6000);
  assert.equal(chooseOption(s, 'B', 2200).correct, true);
  assert.equal(s.current.step, RANK_STEPS.SOLVE);
  assert.equal(chooseOption(s, 'B', 2300).accepted, false, 'STEP 2 で選び直しはできない');
  assert.equal(s.wrongChoices, 2);
});

test('セッション：STEP 2 の誤答は −3秒、未入力は答え合わせできない（ペナルティなし）、正解で +1 して次の問題', () => {
  const s = started();
  chooseOption(s, 'B', 100);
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
  assert.equal(s.score, 1);
  assert.equal(ok.rankUp.id, 'kyu-5');
  assert.notEqual(s.current.question.id, before, '次の問題');
  assert.equal(s.current.step, RANK_STEPS.CHOOSE);
  assert.equal(s.questionResults[0].status, RANK_RESULT.RETRY, '誤答後の正解は○');
  assert.equal(submitAnswer(s, '6', 500).accepted, false, '同じ答え合わせを二重に処理しない');
  assert.equal(s.score, 1);
});

test('セッション：確率の約分不足は時間を減らさず正解数も加えない。分母0は答え合わせできない', () => {
  const s = started({ fraction: true });
  chooseOption(s, 'B', 100);
  const zero = { ...emptyProbabilityInput(), numerator: '1', denominator: '0' };
  assert.equal(canSubmit(s.current.question, zero), false);
  assert.equal(submitAnswer(s, zero, 150).accepted, false);
  const soft = submitAnswer(s, { ...emptyProbabilityInput(), numerator: '2', denominator: '12' }, 200);
  assert.equal(soft.soft, true);
  assert.equal(s.clock.penaltyMs, 0);
  assert.equal(s.score, 0);
  assert.equal(s.softErrors, 1);
  const ok = submitAnswer(s, { ...emptyProbabilityInput(), numerator: '1', denominator: '6' }, 300);
  assert.equal(ok.correct, true);
  assert.equal(s.questionResults[0].status, RANK_RESULT.FIRST_TRY, '約分不足は誤答に数えない');
});

test('セッション：パスは −5秒で同じレベルの次の問題（STEP 1・STEP 2 のどちらでも）', () => {
  const s = started();
  const r = passQuestion(s, 1000);
  assert.ok(r.events.includes('pass'));
  assert.equal(s.clock.penaltyMs, 5000);
  chooseOption(s, 'B', 2000);
  passQuestion(s, 3000);
  assert.equal(s.passes, 2);
  assert.equal(s.score, 0);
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
  assert.equal(s.score, 1);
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
  for (let i = 0; i < 18; i += 1) {
    const r = solve(s, 1000 + i * 1000);
    ups.push({ score: s.score, level: r.levelUp, rank: r.rankUp?.id ?? null, master: r.master });
  }
  assert.deepEqual(ups.filter((x) => x.level).map((x) => x.score), [3, 6, 9, 12, 15]);
  assert.equal(ups.filter((x) => x.rank).length, 16);
  assert.deepEqual(ups.filter((x) => x.master).map((x) => x.score), [16]);
  assert.equal(s.score, 18);
  assert.equal(s.level, 6);
  // 出題の要求は、いまのレベルで行う
  assert.equal(s.requests.at(-1).level, 6);
  const sum = summarizeRank(s);
  assert.equal(sum.rank.id, 'master');
  assert.equal(sum.firstTry, 18);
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

test('開発者確認：開始正解数・残り時間を指定でき、記録しない', () => {
  const s = newSession({ developer: { startScore: 8, startRemainingMs: 30000 } });
  prepareFirstQuestion(s);
  startRankTimer(s, 0);
  assert.equal(s.score, 8);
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
  const r1 = playOnce(d, 8, { id: 'a1' });
  assert.equal(r1.newRecord, true);
  assert.equal(r1.rankUp, true);
  let rec = readRankRecord(d, 'counting');
  assert.equal(rec.bestScore, 8);
  assert.equal(rec.bestRank, 'dan-3');
  assert.ok(rec.rankAchievedAt['kyu-5'] && rec.rankAchievedAt['dan-3'], '飛び級しても下の段位も獲得');
  assert.equal(recordRankResult(d, { attemptId: 'a1', course: 'counting', grade: 'junior2', summary: { score: 20 } }), false, '二重に数えない');
  const r2 = playOnce(d, 3, { id: 'a2' });
  assert.equal(r2.newRecord, false);
  rec = readRankRecord(d, 'counting');
  assert.equal(rec.bestScore, 8);
  assert.equal(rec.bestRank, 'dan-3', '最高段位は下がらない');
  assert.equal(rec.attempts, 2);
  assert.equal(rec.completedAttempts, 2);
  assert.equal(rec.totalCorrect, 11);
  assert.equal(averageScore(rec), 5.5);
  assert.equal(d.activeRank, null);
  // コースごとに独立
  assert.equal(readRankRecord(d, 'probability').attempts, 0);
  // 学習履歴
  assert.equal(d.recentSessions[0].playMode, 'rank');
  assert.equal(d.recentSessions[1].notes[0], 'NEW RECORD!');
});

test('記録：途中終了は1回だけ数え、正解数は認定しない', () => {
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

test('保存データ：古い記録（rankRecords なし）を読み込むと初期値を補い、最高段位は最高正解数と一致させる', () => {
  const old = createDefaultSaveData();
  delete old.rankRecords;
  delete old.activeRank;
  const m = migrateSaveData(structuredClone(old));
  assert.deepEqual(m.rankRecords, {});
  assert.equal(m.activeRank, null);
  assert.deepEqual(validateSaveData(m), []);
  const broken = createDefaultSaveData();
  playOnce(broken, 9, { id: 'c1' });
  broken.rankRecords.counting.bestRank = 'master';
  const fixed = migrateSaveData(structuredClone(broken));
  assert.equal(fixed.rankRecords.counting.bestRank, rankForScore(9).id);
  assert.ok(summarizeSaveData(fixed).hasRecords);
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

test('引継ぎコード：PB1 形式のまま段位認定の記録を引き継ぐ（進行中の段位認定は入れない）', async () => {
  const d = createDefaultSaveData();
  playOnce(d, 12, { id: 'e1', course: 'probability' });
  recordRankStart(d, {
    attemptId: 'e2', course: 'counting', grade: 'junior2', startedAt: new Date().toISOString(), tabId: 't',
  });
  const { code } = await encodeTransferCode(d);
  assert.ok(code.startsWith('PB1.'));
  const back = await decodeTransferCode(code);
  assert.equal(back.rankRecords.probability.bestScore, 12);
  assert.equal(back.rankRecords.probability.bestRank, 'dan-7');
  assert.equal(back.activeRank, null);
});

test('学習記録の削除：初期データには段位認定の記録がない（設定の初期化は app.js で記録を残す）', () => {
  const fresh = createDefaultSaveData();
  assert.deepEqual(fresh.rankRecords, {});
  assert.equal(fresh.activeRank, null);
});
