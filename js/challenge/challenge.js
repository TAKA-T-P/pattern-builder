/**
 * パーフェクトチャレンジ（第5段階）：コース・出題・パーフェクト資格・連続記録・称号。DOM・localStorage には依存しない。
 *
 * - 1プレイ5問。すべての問題で「初回正解・ヒントなし・正解を見ていない」ならパーフェクト
 * - カテゴリは選ばせず、コースに合うすべてのカテゴリから出題する（既存の出題管理を使う：5種類以上あれば5問とも別のカテゴリ、
 *   ミックスは樹形図と表を3問・2問に近づける、学習内容がミックスなら場合の数と確率も均等に）。比較問題は出さない
 * - 5問用意できない設定では始められない（4問以下でパーフェクトにはしない）
 * - 1〜4問目でまちがえたら、その問題でチャレンジを終了する（5問目は最後まで解ける）
 * - 記録は「学習コース:チャレンジコース」ごとに1つ（難易度はまとめる）。ほかのコースを遊んでもリセットしない
 * - パーフェクト1回で、難易度の数だけ★がもらえる（★1：1個、★2：2個、★3：3個）。累計の★の数を記録する
 * - 称号は、そのコースのパーフェクトの累計回数と★の累計数で決まる（どちらも減らないので、称号も失わない）
 * - 連続パーフェクトの回数も記録する。パーフェクトにならなかったら0に戻すが、途中でやめた（再読み込み・タブを閉じた場合を含む）ときは戻さない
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

/** 記録のキー（学習コース:チャレンジコース）。難易度ごとには分けない */
export function challengeKey(grade, courseId) {
  return `${grade}:${courseId}`;
}

export function parseChallengeKey(key) {
  const [grade, courseId] = key.split(':');
  return { grade, courseId };
}

/** パーフェクト1回でもらえる★の数（難易度の数） */
export function starsForDifficulty(difficulty) {
  return Number(difficulty) || 0;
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
/** 称号の一覧（条件の低い順）。条件：パーフェクトの累計 perfects 回以上、かつ★の累計 stars 個以上 */
export function titlesFor(titleData) {
  return (titleData?.titles ?? []).map((t) => ({ ...t, stars: t.stars ?? 0 }))
    .sort((a, b) => (a.perfects - b.perfects) || (a.stars - b.stars));
}

/** 記録 record（perfectCount・starCount）が称号 title の条件を満たすか */
export function meetsTitle(title, record) {
  return (record?.perfectCount ?? 0) >= title.perfects && (record?.starCount ?? 0) >= title.stars;
}

/** 記録で獲得している最も上の称号 */
export function titleForRecord(titles, record) {
  return titles.filter((t) => meetsTitle(t, record)).at(-1) ?? null;
}

/** 次の称号（最高の称号まで獲得していれば null） */
export function nextTitle(titles, record) {
  return titles.find((t) => !meetsTitle(t, record)) ?? null;
}

/** 次の称号までに足りないもの { perfects: あと何回, stars: あと何個 } */
export function titleShortfall(title, record) {
  return {
    perfects: Math.max(0, title.perfects - (record?.perfectCount ?? 0)),
    stars: Math.max(0, title.stars - (record?.starCount ?? 0)),
  };
}

/** 称号の条件の文（例：「パーフェクト累計5回・★8個以上」） */
export function titleConditionText(title) {
  return `パーフェクト累計${title.perfects}回${title.stars ? `・★${title.stars}個` : ''}以上`;
}

/** 次の称号までの文（例：「あと2回・★3個」） */
export function shortfallText(title, record) {
  const s = titleShortfall(title, record);
  const parts = [];
  if (s.perfects) parts.push(`パーフェクトあと${s.perfects}回`);
  if (s.stars) parts.push(`★あと${s.stars}個`);
  return parts.join('・');
}

// ---------------------------------------------------------------- 記録（保存データ draft を変更する）
export function emptyChallengeRecord() {
  return {
    attempts: 0,
    completedAttempts: 0,
    abandonedAttempts: 0,
    perfectCount: 0,
    starCount: 0,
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
  // 途中でやめても、連続パーフェクトの回数は0に戻さない
  r.lastPlayedAt = now.toISOString();
  if (draft.activeChallenge?.attemptId === attemptId) draft.activeChallenge = null;
  pushProcessed(draft, attemptId);
  return true;
}

/**
 * 終わったチャレンジ（最後まで解いた・まちがえて終了した）の結果。
 * パーフェクトなら累計回数・★（難易度の数）・連続記録を増やし、そうでなければ連続記録を0にする。
 * @returns {false | { record, newTitles, newRecord, previousBest, starsEarned }}
 */
export function recordChallengeResult(draft, {
  attemptId, challengeKey: key, perfect, difficulty, completedAt,
}, titles) {
  if (draft.processedIds.includes(attemptId)) return false;
  const r = recordOf(draft, key);
  const before = { perfectCount: r.perfectCount, starCount: r.starCount ?? 0 };
  const previousBest = r.bestStreak;
  const starsEarned = perfect ? starsForDifficulty(difficulty) : 0;
  r.completedAttempts += 1;
  r.lastPlayedAt = new Date(completedAt).toISOString();
  r.starCount = before.starCount;
  if (perfect) {
    r.perfectCount += 1;
    r.starCount += starsEarned;
    r.currentStreak += 1;
    r.bestStreak = Math.max(r.bestStreak, r.currentStreak);
    r.lastPerfectAt = r.lastPlayedAt;
  } else {
    r.currentStreak = 0;
  }
  // 今回の結果で新しく条件を満たした称号
  const newTitles = titles.filter((t) => meetsTitle(t, r) && !meetsTitle(t, before));
  for (const t of titles) if (meetsTitle(t, r) && !r.unlockedTitles.includes(t.id)) r.unlockedTitles.push(t.id);
  if (draft.activeChallenge?.attemptId === attemptId) draft.activeChallenge = null;
  pushProcessed(draft, attemptId);
  return {
    record: { ...r, unlockedTitles: [...r.unlockedTitles] }, newTitles, newRecord: perfect && r.bestStreak > previousBest, previousBest, starsEarned,
  };
}

/**
 * Ver. 0.6.3 より前の記録（学年:コース:難易度 ごと）を、学年:コース ごとの1つの記録にまとめる。
 * 回数は合計、★はパーフェクトの回数 × 難易度、連続記録・最高記録は難易度ごとの値の最大。
 * 獲得済みの称号は新しい条件で求め直す（ここでは空にし、次の結果の記録で補う。表示は回数から求める）。
 */
export function mergeLegacyChallengeRecords(records) {
  const out = {};
  const legacy = /^([a-z0-9]+):([a-z-]+):([123])$/;
  for (const [key, r] of Object.entries(records ?? {})) {
    const m = legacy.exec(key);
    if (!m) {
      out[key] = { ...r, starCount: r?.starCount ?? 0 };
      continue;
    }
    const k = challengeKey(m[1], m[2]);
    const t = out[k] ?? (out[k] = { ...emptyChallengeRecord(), legacy: true });
    t.attempts += r.attempts ?? 0;
    t.completedAttempts += r.completedAttempts ?? 0;
    t.abandonedAttempts += r.abandonedAttempts ?? 0;
    t.perfectCount += r.perfectCount ?? 0;
    t.starCount += (r.perfectCount ?? 0) * starsForDifficulty(m[3]);
    t.currentStreak = Math.max(t.currentStreak, r.currentStreak ?? 0);
    t.bestStreak = Math.max(t.bestStreak, r.bestStreak ?? 0);
    const later = (a, b) => (!a ? b ?? null : !b ? a : (a > b ? a : b));
    t.lastPlayedAt = later(t.lastPlayedAt, r.lastPlayedAt);
    t.lastPerfectAt = later(t.lastPerfectAt, r.lastPerfectAt);
  }
  for (const r of Object.values(out)) delete r.legacy;
  return out;
}

/** 古い形式の進行中のチャレンジのキー（学年:コース:難易度）を、学年:コース に直す */
export function migrateChallengeKey(key) {
  const m = /^([a-z0-9]+):([a-z-]+):[123]$/.exec(key ?? '');
  return m ? challengeKey(m[1], m[2]) : key;
}

/**
 * 学習コースの記録のまとめ（タイトル画面の表示用）：パーフェクトの累計・★の累計・いちばん上の称号。
 * courseIds を渡すと、そのチャレンジコースの記録だけをまとめる（いまは遊べないコースの古い記録を数えない）
 */
export function bestForGrade(data, grade, titles, courseIds = null) {
  let perfectCount = 0;
  let starCount = 0;
  let title = null;
  for (const [key, r] of Object.entries(data.challengeRecords ?? {})) {
    if (!key.startsWith(`${grade}:`)) continue;
    if (courseIds && !courseIds.includes(parseChallengeKey(key).courseId)) continue;
    perfectCount += r.perfectCount;
    starCount += r.starCount ?? 0;
    const t = titleForRecord(titles, r);
    if (t && (!title || titles.indexOf(t) > titles.indexOf(title))) title = t;
  }
  return { perfectCount, starCount, title };
}
