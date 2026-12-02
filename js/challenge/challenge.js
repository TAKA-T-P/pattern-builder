/**
 * パーフェクトチャレンジ（第5段階）：コース・出題・パーフェクト資格・連続記録・称号。DOM・localStorage には依存しない。
 *
 * - 1プレイ5問。すべての問題で「初回正解・ヒントなし・正解を見ていない」ならパーフェクト
 * - カテゴリは選ばせず、コースに合うすべてのカテゴリから出題する（既存の出題管理を使う：5種類以上あれば5問とも別のカテゴリ、
 *   ミックスは樹形図と表を3問・2問に近づける、学習内容がミックスなら場合の数と確率も均等に）。比較問題は出さない
 * - 5問用意できない設定では始められない（4問以下でパーフェクトにはしない）
 * - 連続記録は「学習コース:チャレンジコース:難易度」ごと。ほかのコースを遊んでもリセットしない
 * - 途中でやめたチャレンジ（再読み込み・タブを閉じた場合を含む）は、そのコースの連続記録を0にする
 * - 称号は、そのコース・難易度の最高連続記録が必要な回数に達したときに獲得し、失わない
 */
import { createUniqueId } from '../utils/helpers.js';
import { pushProcessed } from '../records/statistics.js';

export const CHALLENGE_QUESTION_COUNT = 5;

export const FAILURE_REASONS = Object.freeze({
  INCORRECT: 'incorrect',
  HINT: 'hint-used',
  SOLUTION: 'solution-revealed',
  ABANDONED: 'abandoned',
});

export const FAILURE_LABELS = Object.freeze({
  incorrect: 'まちがえた問題がありました',
  'hint-used': 'ヒントを使いました',
  'solution-revealed': '「正解を見る」を使いました',
  abandoned: '途中で終了しました',
});

export function challengeKey(grade, courseId, difficulty) {
  return `${grade}:${courseId}:${difficulty}`;
}

export function parseChallengeKey(key) {
  const [grade, courseId, difficulty] = key.split(':');
  return { grade, courseId, difficulty: Number(difficulty) };
}

export function coursesForGrade(courseData, grade) {
  return (courseData?.courses ?? []).filter((c) => c.grades.includes(grade));
}

/** コースの出題設定（既存のトレーニングの設定と同じ形） */
export function challengeSettings(course, grade, difficulty) {
  return {
    grade,
    mode: course.mode,
    learningContent: course.learningContent,
    difficulty,
    categories: 'all',
    questionCount: CHALLENGE_QUESTION_COUNT,
    includeComparison: false,
  };
}

/** 5問分の重複しない問題を用意できるか */
export function canStartChallenge(bank, settings) {
  return bank.getAvailability(settings).count >= CHALLENGE_QUESTION_COUNT;
}

/**
 * 5問を選ぶ。直前の5問と同じ問題はできるだけ避ける（避けると5問にならないときは、出題の条件を優先する）。
 * @returns {object[]|null} 5問。用意できなければ null
 */
export function buildChallengeQuestions(bank, settings, rng, previousSignatures = []) {
  const opts = { ...settings, questionCount: CHALLENGE_QUESTION_COUNT, includeComparison: false };
  let list = bank.buildSessionQuestions(opts, rng, { excludeSignatures: previousSignatures });
  if (list.length < CHALLENGE_QUESTION_COUNT && previousSignatures.length) list = bank.buildSessionQuestions(opts, rng);
  return list.length >= CHALLENGE_QUESTION_COUNT ? list.slice(0, CHALLENGE_QUESTION_COUNT) : null;
}

export function signatureOf(bank, q) {
  return q.signature ?? bank.signatures.get(q.id) ?? q.id;
}

// ---------------------------------------------------------------- パーフェクト資格（プレイ中）
export function createEligibility() {
  return { perfectEligible: true, firstFailure: null };
}

/** 資格を失う。一度失った資格は、あとで正解しても戻らない。最初に失ったときだけ true */
export function loseEligibility(eligibility, failure) {
  if (!eligibility.perfectEligible) return false;
  eligibility.perfectEligible = false;
  eligibility.firstFailure = { ...failure };
  return true;
}

// ---------------------------------------------------------------- 称号
export function titlesFor(titleData) {
  return (titleData?.titles ?? []).slice().sort((a, b) => a.streak - b.streak);
}

/** 連続記録 streak で獲得できる最も上の称号 */
export function titleForStreak(titles, streak) {
  return titles.filter((t) => t.streak <= streak).at(-1) ?? null;
}

/** 次の称号（最高の称号まで獲得していれば null） */
export function nextTitle(titles, best) {
  return titles.find((t) => t.streak > best) ?? null;
}

// ---------------------------------------------------------------- 記録（保存データ draft を変更する）
export function emptyChallengeRecord() {
  return {
    attempts: 0,
    completedAttempts: 0,
    abandonedAttempts: 0,
    perfectCount: 0,
    currentStreak: 0,
    bestStreak: 0,
    lastPlayedAt: null,
    lastPerfectAt: null,
    unlockedTitles: [],
  };
}

function recordOf(draft, key) {
  if (!draft.challengeRecords[key]) draft.challengeRecords[key] = emptyChallengeRecord();
  return draft.challengeRecords[key];
}

export function newAttempt(key, now = new Date(), tabId = null) {
  return {
    attemptId: createUniqueId('attempt'),
    challengeKey: key,
    startedAt: now.toISOString(),
    heartbeatAt: now.toISOString(),
    status: 'in-progress',
    eligible: true,
    firstFailure: null,
    tabId,
  };
}

/** チャレンジを始めたことを記録する（再読み込みで、失敗をなかったことにできないように、始めた時点で保存する） */
export function recordChallengeStart(draft, attempt) {
  const r = recordOf(draft, attempt.challengeKey);
  r.attempts += 1;
  r.lastPlayedAt = attempt.startedAt;
  draft.activeChallenge = { ...attempt };
  return r;
}

/** プレイ中に資格を失ったことを記録する */
export function recordEligibilityLoss(draft, attemptId, failure) {
  const a = draft.activeChallenge;
  if (!a || a.attemptId !== attemptId || !a.eligible) return false;
  a.eligible = false;
  a.firstFailure = { ...failure };
  return true;
}

/** 途中でやめたチャレンジ（同じチャレンジを2回集計しない） */
export function recordChallengeAbandon(draft, attemptId, key, now = new Date()) {
  if (draft.processedIds.includes(attemptId)) {
    if (draft.activeChallenge?.attemptId === attemptId) draft.activeChallenge = null;
    return false;
  }
  const r = recordOf(draft, key);
  r.abandonedAttempts += 1;
  r.currentStreak = 0;
  r.lastPlayedAt = now.toISOString();
  if (draft.activeChallenge?.attemptId === attemptId) draft.activeChallenge = null;
  pushProcessed(draft, attemptId);
  return true;
}

/**
 * 最後まで解いたチャレンジの結果。パーフェクトなら連続記録を1つ増やし、そうでなければ0にする。
 * @returns {false | { record, newTitles, newRecord, previousBest }}
 */
export function recordChallengeResult(draft, { attemptId, challengeKey: key, perfect, completedAt }, titles) {
  if (draft.processedIds.includes(attemptId)) return false;
  const r = recordOf(draft, key);
  const previousBest = r.bestStreak;
  r.completedAttempts += 1;
  r.lastPlayedAt = new Date(completedAt).toISOString();
  if (perfect) {
    r.perfectCount += 1;
    r.currentStreak += 1;
    r.bestStreak = Math.max(r.bestStreak, r.currentStreak);
    r.lastPerfectAt = r.lastPlayedAt;
  } else {
    r.currentStreak = 0;
  }
  const newTitles = titles.filter((t) => t.streak <= r.bestStreak && !r.unlockedTitles.includes(t.id));
  r.unlockedTitles.push(...newTitles.map((t) => t.id));
  if (draft.activeChallenge?.attemptId === attemptId) draft.activeChallenge = null;
  pushProcessed(draft, attemptId);
  return {
    record: { ...r, unlockedTitles: [...r.unlockedTitles] }, newTitles, newRecord: perfect && r.bestStreak > previousBest, previousBest,
  };
}

/** 学習コースの最高記録（タイトル画面の表示用） */
export function bestForGrade(data, grade, titles) {
  let best = 0;
  let title = null;
  for (const [key, r] of Object.entries(data.challengeRecords ?? {})) {
    if (!key.startsWith(`${grade}:`)) continue;
    best = Math.max(best, r.bestStreak);
    const t = titleForStreak(titles, r.bestStreak);
    if (t && (!title || t.streak > title.streak)) title = t;
  }
  return { bestStreak: best, title };
}
