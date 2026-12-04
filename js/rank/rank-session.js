/**
 * 段位認定の1回のプレイ（セッション）の進行。DOM に依存しない（時刻と問題の作り方は外から渡す）。
 *
 * 状態（status）：preparing（問題の準備）→ countdown（3・2・1・START!）→ playing（通常時間）→ overtime（ロスタイム）
 *                → finished（終了）／ abandoned（途中終了）
 * 1問 = STEP 1「みきわめる！」（3択） → STEP 2「もとめる！」（数・確率の入力）。
 * 得点はステップごと：みきわめるの正解で +5点、もとめるの正解で +5点（Ver. 0.6.1）。
 * 誤答の減点は、1回のプレイで n 回目の誤答（図と答えを合わせて数える）が 3秒 × n。
 *
 * 通常時間・ロスタイムの切り替えと終了は updateClock() の1か所で行う。操作はすべて、操作を受け付けた時刻で
 * 時間を判定してから処理する（時間切れと答え合わせがほぼ同時なら、操作を受け付けた時刻が基準）。
 * 終了したセッションに対する操作は何もしない（正解数の二重加算・二重の終了処理・終了後の出題を防ぐ）。
 */
import {
  RANK_TIMING, levelForScore, rankForScore, MAX_RANK_LEVEL, STEP_POINTS, wrongPenaltyFor, noMissBonusFor,
} from './rank-config.js';
import { RankClock } from './rank-timer.js';
import { judgeProbability } from '../utils/probability.js';
import { deriveSeed } from './rank-question-generator.js';
import { createUniqueId } from '../utils/helpers.js';

export const RANK_STATUS = Object.freeze({
  PREPARING: 'preparing',
  COUNTDOWN: 'countdown',
  PLAYING: 'playing',
  OVERTIME: 'overtime',
  FINISHED: 'finished',
  ABANDONED: 'abandoned',
});

export const RANK_STEPS = Object.freeze({ CHOOSE: 'choose-diagram', SOLVE: 'solve' });

/** 問題ごとの結果：◎誤答なしで正解／○誤答後に正解／―パス／△時間切れで未完了 */
export const RANK_RESULT = Object.freeze({
  FIRST_TRY: 'first-try',
  RETRY: 'retry-correct',
  PASS: 'pass',
  TIMEOUT: 'timeout',
});

export const RANK_RESULT_MARKS = Object.freeze({
  'first-try': '◎', 'retry-correct': '○', pass: '―', timeout: '△',
});

export const RANK_RESULT_LABELS = Object.freeze({
  'first-try': '誤答なしで正解', 'retry-correct': '誤答後に正解', pass: 'パス', timeout: '時間切れ',
});

const ACTIVE = new Set([RANK_STATUS.PLAYING, RANK_STATUS.OVERTIME]);

/**
 * @param {object} o
 *   course, grade, seed, provider(request) => rankQuestion | null
 *   timing（省略時は RANK_TIMING）
 *   developer: { startScore, startLevel, startRemainingMs }（開発者確認画面のタイムアタック確認。記録しない）
 */
export function createRankSession({
  course, grade, seed = 1, provider, timing = RANK_TIMING, developer = null, persist = true,
}) {
  const startScore = Math.max(0, Number(developer?.startScore ?? 0) || 0);
  const normalMs = developer?.startRemainingMs ? Math.max(1000, Number(developer.startRemainingMs)) : timing.normalMs;
  return {
    sessionId: createUniqueId('rank'),
    course,
    grade,
    seed,
    status: RANK_STATUS.PREPARING,
    phase: 'normal',
    // 得点（みきわめる・もとめるの正解でそれぞれ STEP_POINTS 点）
    score: startScore,
    startScore,
    // 両方のステップを正解した問題の数
    correct: 0,
    // 開発者確認：開始レベルを指定できる（得点から決まるレベルより低くはしない）
    level: Math.min(MAX_RANK_LEVEL, Math.max(levelForScore(startScore), Number(developer?.startLevel ?? 1) || 1)),
    timing,
    clock: new RankClock({ normalMs, overtimeMs: timing.overtimeMs }),
    provider,
    questionIndex: 0,
    current: null,
    prefetched: {},
    usedSignatures: new Set(),
    formats: [],
    wrongChoices: 0,
    wrongAnswers: 0,
    softErrors: 0,
    passes: 0,
    // ノーミスの正解で増えた時間の合計（ミリ秒）
    bonusMs: 0,
    overtimeUsed: false,
    overtimeResult: null,
    questionResults: [],
    lockUntil: 0,
    endReason: null,
    finishedAt: null,
    startedAtMs: null,
    startedAtDate: null,
    isDeveloperMode: Boolean(developer),
    persistResults: persist && !developer,
    recorded: false,
  };
}

/** 次に出題する問題の形式の希望（樹形図と表をおおむね半々に。同じ形式を4問以上続けない） */
function preferredFormat(session) {
  const f = session.formats;
  const last3 = f.slice(-3);
  if (last3.length === 3 && last3.every((x) => x === last3[0])) return last3[0] === 'tree' ? 'table' : 'tree';
  const tree = f.filter((x) => x === 'tree').length;
  const table = f.length - tree;
  if (tree === table) return null;
  return tree < table ? 'tree' : 'table';
}

function makeRequest(session, level, offset = 0) {
  const index = session.questionIndex + offset;
  const last = session.current?.question ?? session.questionResults[session.questionResults.length - 1]?.question;
  return {
    level,
    seed: deriveSeed(session.seed, index),
    exclude: session.usedSignatures,
    preferFormat: preferredFormat(session),
    avoidCategory: last?.categoryGroup ?? null,
  };
}

/** 問題を準備する（先に作ってあればそれを使う）。作れないときは null */
function obtainQuestion(session, level) {
  const cached = session.prefetched[level];
  delete session.prefetched[level];
  if (cached && !session.usedSignatures.has(cached.signature)) return cached;
  return session.provider(makeRequest(session, level)) ?? null;
}

/**
 * 次の問題を先に作っておく（タイムアタック中に生成の待ち時間を出さない）。
 * いまのレベルと、次に正解したときに上がるレベルの両方を用意する。
 */
export function prefetchNext(session) {
  if (!ACTIVE.has(session.status) && session.status !== RANK_STATUS.COUNTDOWN && session.status !== RANK_STATUS.PREPARING) return;
  const levels = new Set([session.level, levelForScore(session.score + STEP_POINTS), levelForScore(session.score + 2 * STEP_POINTS)]
    .map((l) => Math.min(MAX_RANK_LEVEL, Math.max(session.level, l))));
  const exclude = new Set(session.usedSignatures);
  for (const level of levels) {
    if (session.prefetched[level]) continue;
    const q = session.provider({ ...makeRequest(session, level, 1), exclude });
    if (q) {
      session.prefetched[level] = q;
      exclude.add(q.signature);
    }
  }
}

function presentQuestion(session, question, now) {
  session.questionIndex += 1;
  session.usedSignatures.add(question.signature);
  session.formats.push(question.format);
  session.current = {
    question,
    index: session.questionResults.length,
    level: session.level,
    step: RANK_STEPS.CHOOSE,
    wrongChoices: 0,
    wrongAnswers: 0,
    softErrors: 0,
    wrongOptionIds: [],
    wrongInputs: [],
    shownAt: now,
    overtime: session.phase === 'overtime',
  };
  return session.current;
}

/**
 * 最初の問題を用意する（カウントダウンの前に必ず確かめる）。用意できなければ false。
 */
export function prepareFirstQuestion(session) {
  if (session.status !== RANK_STATUS.PREPARING) return Boolean(session.current);
  const q = obtainQuestion(session, session.level);
  if (!q) return false;
  presentQuestion(session, q, 0);
  session.status = RANK_STATUS.COUNTDOWN;
  return true;
}

/** カウントダウンが終わり、第1問が操作できるようになった時刻からタイマーを始める */
export function startRankTimer(session, now, date = new Date()) {
  if (session.status !== RANK_STATUS.COUNTDOWN) return false;
  session.status = RANK_STATUS.PLAYING;
  session.clock.start(now);
  session.current.shownAt = now;
  session.startedAtMs = now;
  session.startedAtDate = date.toISOString();
  return true;
}

function closeCurrent(session, status, now) {
  const c = session.current;
  if (!c) return null;
  const result = {
    index: c.index,
    question: c.question,
    level: c.level,
    status,
    step: c.step,
    wrongChoices: c.wrongChoices,
    wrongAnswers: c.wrongAnswers,
    softErrors: c.softErrors,
    wrongOptionIds: c.wrongOptionIds.slice(),
    wrongInputs: c.wrongInputs.slice(),
    // この問題で得た得点（みきわめる・もとめる）
    points: (c.choosePoints ?? 0) + (c.solvePoints ?? 0),
    overtime: c.overtime || session.phase === 'overtime',
    timeMs: Math.max(0, session.clock.elapsed(now) - session.clock.elapsed(c.shownAt)),
  };
  session.questionResults.push(result);
  session.current = null;
  return result;
}

function finish(session, now, reason) {
  if (!ACTIVE.has(session.status)) return false;
  if (session.current) closeCurrent(session, RANK_RESULT.TIMEOUT, now);
  session.status = RANK_STATUS.FINISHED;
  session.endReason = reason;
  session.clock.stop(now);
  session.finishedAt = now;
  session.prefetched = {};
  return true;
}

/**
 * 時間の判定（操作の前と、画面の定期的な更新で呼ぶ）。
 * 通常時間が0になったとき：解答中の問題があればロスタイム（1回だけ）、なければ終了。
 * ロスタイムが0になったら終了。
 * @returns {string[]} 起きたこと（'overtime' | 'finished'）
 */
export function updateClock(session, now) {
  const events = [];
  if (session.status === RANK_STATUS.PLAYING && session.clock.normalRemaining(now) <= 0) {
    if (session.current && !session.overtimeUsed) {
      session.status = RANK_STATUS.OVERTIME;
      session.phase = 'overtime';
      session.overtimeUsed = true;
      session.current.overtime = true;
      events.push('overtime');
    } else {
      finish(session, now, 'time-up');
      events.push('finished');
      return events;
    }
  }
  if (session.status === RANK_STATUS.OVERTIME && session.clock.overtimeRemaining(now) <= 0) {
    session.overtimeResult = 'timeout';
    finish(session, now, 'overtime-up');
    events.push('finished');
  }
  return events;
}

/** 残り時間（表示用） */
export function remainingTime(session, now) {
  if (session.status === RANK_STATUS.OVERTIME) return { phase: 'overtime', ms: Math.max(0, session.clock.overtimeRemaining(now)) };
  if (session.status === RANK_STATUS.FINISHED || session.status === RANK_STATUS.ABANDONED) {
    return { phase: session.phase, ms: Math.max(0, session.phase === 'overtime' ? session.clock.overtimeRemaining(now) : session.clock.normalRemaining(now)) };
  }
  return { phase: 'normal', ms: Math.max(0, session.clock.normalRemaining(now)) };
}

function penalize(session, ms, now) {
  session.clock.addPenalty(ms);
  return updateClock(session, now);
}

/** 誤答の減点：このプレイで何回目の誤答か（図・答えを合わせて数える）で決める */
function wrongPenalty(session) {
  return wrongPenaltyFor(session.wrongChoices + session.wrongAnswers, session.timing);
}

/** ステップの正解の得点を加える。段位・レベルが上がったかを返す（レベルは下がらない） */
function addPoints(session) {
  const beforeRank = rankForScore(session.score, session.course);
  const beforeLevel = session.level;
  session.score += STEP_POINTS;
  session.level = Math.min(MAX_RANK_LEVEL, Math.max(session.level, levelForScore(session.score)));
  const afterRank = rankForScore(session.score, session.course);
  return {
    points: STEP_POINTS,
    rankUp: afterRank.id !== beforeRank.id ? afterRank : null,
    levelUp: session.level !== beforeLevel ? session.level : null,
    master: afterRank.id === 'master' && beforeRank.id !== 'master',
  };
}

/** 正解したあと：次の問題へ（ロスタイム中なら終了） */
function advance(session, now, events) {
  if (session.status === RANK_STATUS.OVERTIME) {
    session.overtimeResult = 'cleared';
    finish(session, now, 'overtime-cleared');
    events.push('finished');
    return;
  }
  const q = obtainQuestion(session, session.level);
  if (!q) {
    // 次の問題を用意できない（通常は起きない）：その時点で終了する（無理な問題は出さない）
    finish(session, now, 'no-question');
    events.push('finished');
    return;
  }
  presentQuestion(session, q, now);
  events.push('next');
}

/**
 * STEP 1：樹形図・表を選ぶ。その場で正誤を判定する。
 * @returns {{ accepted, correct?, events }}
 */
export function chooseOption(session, optionId, now) {
  const events = updateClock(session, now);
  const c = session.current;
  if (!ACTIVE.has(session.status) || !c || c.step !== RANK_STEPS.CHOOSE) return { accepted: false, events };
  if (now < session.lockUntil) return { accepted: false, locked: true, events };
  const option = c.question.options.find((o) => o.id === optionId);
  if (!option) return { accepted: false, events };
  if (option.isCorrect) {
    c.step = RANK_STEPS.SOLVE;
    c.choosePoints = STEP_POINTS;
    session.lockUntil = 0;
    return {
      accepted: true, correct: true, ...addPoints(session), events: [...events, 'choice-correct'],
    };
  }
  c.wrongChoices += 1;
  c.wrongOptionIds.push(option.id);
  session.wrongChoices += 1;
  session.lockUntil = now + session.timing.wrongLockMs;
  const penaltyMs = wrongPenalty(session);
  const more = penalize(session, penaltyMs, now);
  return {
    accepted: true, correct: false, option, penaltyMs, events: [...events, 'choice-wrong', ...more],
  };
}

/** 入力が答え合わせできる状態か（未入力・分母0などは答え合わせできない。ペナルティなし） */
export function canSubmit(question, input) {
  if (question.answer.type === 'integer') return typeof input === 'string' && input !== '';
  return judgeProbability(input, question.answer).isInvalid !== true;
}

/**
 * STEP 2：数・確率の答え合わせ。
 * @param {string|object} input 場合の数は文字列、確率は分数の入力（fraction-pad と同じ形）
 * @returns {{ accepted, correct?, soft?, invalid?, rankUp?, levelUp?, master?, events }}
 */
export function submitAnswer(session, input, now) {
  const events = updateClock(session, now);
  const c = session.current;
  if (!ACTIVE.has(session.status) || !c || c.step !== RANK_STEPS.SOLVE) return { accepted: false, events };
  const q = c.question;
  let correct;
  let errorType = null;
  if (q.answer.type === 'integer') {
    if (typeof input !== 'string' || input === '') return { accepted: false, invalid: true, events };
    correct = Number(input) === q.answer.value;
    if (!correct) errorType = 'count-wrong';
  } else {
    const judged = judgeProbability(input, q.answer);
    if (judged.isInvalid) return { accepted: false, invalid: true, events };
    if (judged.isSoft) {
      // 約分不足：時間は減らさず、得点もまだ加えない（誤答に数えない）
      c.softErrors += 1;
      session.softErrors += 1;
      return { accepted: true, correct: false, soft: true, events: [...events, 'soft'] };
    }
    correct = judged.isCorrect;
    if (!correct) errorType = judged.errors[0]?.type ?? 'probability-wrong-value';
  }
  if (!correct) {
    c.wrongAnswers += 1;
    c.wrongInputs.push({ input: structuredCloneSafe(input), type: errorType });
    session.wrongAnswers += 1;
    const penaltyMs = wrongPenalty(session);
    const more = penalize(session, penaltyMs, now);
    return {
      accepted: true, correct: false, errorType, penaltyMs, events: [...events, 'answer-wrong', ...more],
    };
  }
  const gained = addPoints(session);
  c.solvePoints = STEP_POINTS;
  session.correct += 1;
  const noMiss = c.wrongChoices + c.wrongAnswers === 0;
  // ノーミスで正解したら残り時間が増える（ロスタイム中は、その正解で終了するので増やさない）
  let bonusMs = 0;
  if (noMiss && session.status !== RANK_STATUS.OVERTIME) {
    // 制限時間（開始時の残り時間）より多くはしない（増やす時間は1秒単位）
    const room = Math.floor(Math.max(0, session.clock.normalMs - session.clock.normalRemaining(now)) / 1000) * 1000;
    bonusMs = Math.min(noMissBonusFor(session.course, session.timing), Math.round(room));
    if (bonusMs > 0) {
      session.clock.addPenalty(-bonusMs);
      session.bonusMs += bonusMs;
      c.bonusMs = bonusMs;
    }
  }
  closeCurrent(session, noMiss ? RANK_RESULT.FIRST_TRY : RANK_RESULT.RETRY, now);
  const out = {
    accepted: true,
    correct: true,
    ...gained,
    bonusMs,
    events: [...events, 'answer-correct'],
  };
  advance(session, now, out.events);
  return out;
}

function structuredCloneSafe(v) {
  return v && typeof v === 'object' ? { ...v } : v;
}

/**
 * パス：得点は増やさず（みきわめるで得た得点はそのまま）、残り時間を5秒減らして、同じレベルの次の問題へ。
 * ロスタイム中のパス・パスで通常時間が0になったときは、そのまま終了（ロスタイムはなし）。
 */
export function passQuestion(session, now) {
  const events = updateClock(session, now);
  if (!ACTIVE.has(session.status) || !session.current) return { accepted: false, events };
  session.passes += 1;
  closeCurrent(session, RANK_RESULT.PASS, now);
  session.clock.addPenalty(session.timing.passPenaltyMs);
  if (session.status === RANK_STATUS.OVERTIME) {
    session.overtimeResult = 'passed';
    finish(session, now, 'overtime-pass');
    return { accepted: true, events: [...events, 'pass', 'finished'] };
  }
  if (session.clock.normalRemaining(now) <= 0) {
    finish(session, now, 'pass-time-up');
    return { accepted: true, events: [...events, 'pass', 'finished'] };
  }
  const out = [...events, 'pass'];
  advance(session, now, out);
  return { accepted: true, events: out };
}

/** 途中終了（戻る） */
export function abandonRank(session, now) {
  if (session.status === RANK_STATUS.FINISHED || session.status === RANK_STATUS.ABANDONED) return false;
  session.clock.stop(now);
  session.status = RANK_STATUS.ABANDONED;
  session.endReason = 'abandoned';
  session.finishedAt = now;
  session.current = null;
  session.prefetched = {};
  return true;
}

/** 技術的な待ち時間（問題の描画の準備など）の間はタイマーを止める */
export function pauseForPreparation(session, now) {
  session.clock.pause(now);
}

export function resumeAfterPreparation(session, now) {
  session.clock.resume(now);
}

/**
 * プレイ時間：経過時間。ただし時間切れの判定が遅れた（タブを長く隠していた）ときも、
 * 制限時間（通常時間 − ペナルティ ＋ 使ったロスタイム）を超えては数えない。
 */
function playTime(session) {
  const c = session.clock;
  const elapsed = c.elapsed(session.finishedAt ?? 0);
  const limit = Math.max(0, c.normalMs - c.penaltyMs + (session.overtimeUsed ? c.overtimeMs : 0));
  return Math.round(Math.min(elapsed, limit));
}

/** 結果の集計（結果画面・記録に使う） */
export function summarizeRank(session) {
  const finalRank = rankForScore(session.score, session.course);
  const results = session.questionResults;
  return {
    sessionId: session.sessionId,
    course: session.course,
    score: session.score,
    correct: session.correct,
    rank: finalRank,
    wrongChoices: session.wrongChoices,
    wrongAnswers: session.wrongAnswers,
    softErrors: session.softErrors,
    passes: session.passes,
    bonusMs: session.bonusMs,
    overtimeUsed: session.overtimeUsed,
    overtimeResult: session.overtimeResult,
    endReason: session.endReason,
    playMs: playTime(session),
    questions: results.length,
    answered: results.filter((r) => r.status === RANK_RESULT.FIRST_TRY || r.status === RANK_RESULT.RETRY).length,
    firstTry: results.filter((r) => r.status === RANK_RESULT.FIRST_TRY).length,
    timeouts: results.filter((r) => r.status === RANK_RESULT.TIMEOUT).length,
    maxLevel: Math.max(session.level, ...results.map((r) => r.level)),
  };
}
