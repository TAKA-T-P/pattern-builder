/**
 * 段位認定（RANK CHALLENGE・第6-A段階）の定数：認定コース・20段階の段位・出題レベル・時間。
 * 得点：STEP 1「みきわめる！」の正解で +5点、STEP 2「もとめる！」の正解で +5点（1問で10点）。
 * 段位は5点ごとに1つ上がり（9級〜1級・初段〜十段）、100点で皆伝（Ver. 0.6.3）。
 * 段位の必要得点はコースごとに上書きできる（RANK_COURSES[].thresholds。初期は両コース共通）。
 */

/** 時間とペナルティ（ミリ秒） */
export const RANK_TIMING = Object.freeze({
  normalMs: 120000,
  overtimeMs: 15000,
  // 誤答（図の選びまちがい・答えのまちがい）の減点の単位。1回のプレイで n 回目の誤答は wrongPenaltyMs × n
  wrongPenaltyMs: 3000,
  passPenaltyMs: 5000,
  // ノーミス（その問題で図の選びまちがいも答えのまちがいもなし）で「もとめる！」に正解したときに増える時間（Ver. 0.6.3）
  noMissBonusMs: Object.freeze({ counting: 1000, probability: 3000 }),  // Ver. 0.7.5 で確率検定を +4秒 → +3秒
  countdownSteps: Object.freeze(['3', '2', '1', 'START!']),
  countdownStepMs: 700,
  // 不正解のとき、連打で誤って判定しないよう選択を止める時間
  wrongLockMs: 500,
  // 正解したときの短い強調（3択）
  correctFlashMs: 220,
  // 残り何秒からカウントダウンの音を鳴らすか
  finalCountdownSec: 5,
  // 時間の表示の色（残り秒数）
  warnSec: 30,
  dangerSec: 10,
});

/** 1つのステップ（みきわめる・もとめる）の正解の得点。1問で 2 × STEP_POINTS 点 */
export const STEP_POINTS = 5;

/** 段位が1つ上がるのに必要な得点 */
export const RANK_POINT_STEP = 5;

/** 1回のプレイで n 回目の誤答の減点（ミリ秒）。n = 1 で 3秒、2 で 6秒、3 で 9秒… */
export function wrongPenaltyFor(n, timing = RANK_TIMING) {
  return timing.wrongPenaltyMs * Math.max(1, n);
}

/** ノーミスで正解したときに増える時間（ミリ秒。時間を測らないときは 0） */
export function noMissBonusFor(course, timing = RANK_TIMING) {
  return Math.max(0, Number(timing.noMissBonusMs?.[course] ?? 0) || 0);
}

/** 認定コース（場合の数検定は小6・中2で記録を共有する） */
export const RANK_COURSES = Object.freeze([
  Object.freeze({
    id: 'counting', name: '場合の数検定', short: '場合の数', icon: '🔢', learningContent: 'counting', grades: Object.freeze(['elementary6', 'junior2']),
    description: '正しい樹形図・表を選んで、場合の数を整数で答えよう。',
  }),
  Object.freeze({
    id: 'probability', name: '確率検定', short: '確率', icon: '🎯', learningContent: 'probability', grades: Object.freeze(['junior2']),
    description: '正しい樹形図・表を選んで、確率を分数（既約分数）で答えよう。',
  }),
]);

export function rankCourse(id) {
  return RANK_COURSES.find((c) => c.id === id) ?? null;
}

export function rankCoursesForGrade(grade) {
  return RANK_COURSES.filter((c) => c.grades.includes(grade));
}

const KANJI = ['', '初', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

/**
 * 段位（未認定＋20段階：9級〜1級・初段〜十段・皆伝）。group はバッジのデザイン（級位：緑／前半段位：青と銀／後半段位：紫／皆伝：金）。
 * mark はバッジの中の文字、stars は同じグループの中で見分けるための星の数。
 */
export const RANKS = Object.freeze([
  Object.freeze({ id: 'unranked', label: '未認定', min: 0, group: 'none', mark: '―', stars: 0 }),
  // 9級〜1級（5〜45点）。星の数は 9〜6級が1〜4、5〜1級が1〜5
  ...[9, 8, 7, 6, 5, 4, 3, 2, 1].map((n, i) => Object.freeze({
    id: `kyu-${n}`, label: `${n}級`, min: (i + 1) * RANK_POINT_STEP, group: 'kyu', mark: `${n}`, stars: n >= 6 ? i + 1 : i - 3,
  })),
  // 初段〜十段（50〜95点）
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => Object.freeze({
    id: `dan-${n}`, label: `${KANJI[n]}段`, min: (n + 9) * RANK_POINT_STEP, group: n <= 5 ? 'dan-low' : 'dan-high', mark: KANJI[n], stars: n <= 5 ? n : n - 5,
  })),
  Object.freeze({ id: 'master', label: '皆伝', min: 20 * RANK_POINT_STEP, group: 'master', mark: '皆伝', stars: 5 }),
]);

/** 段位の数（未認定は含めない） */
export const RANK_COUNT = RANKS.length - 1;

export const RANK_GROUP_LABELS = Object.freeze({
  none: '未認定', kyu: '級位', 'dan-low': '段位', 'dan-high': '高段位', master: '最高位',
});

export function rankById(id) {
  return RANKS.find((r) => r.id === id) ?? RANKS[0];
}

/** コースの必要得点（指定がなければ共通の基準） */
function thresholdsFor(courseId) {
  const course = rankCourse(courseId);
  return course?.thresholds ?? null;
}

function minOf(rank, courseId) {
  return thresholdsFor(courseId)?.[rank.id] ?? rank.min;
}

/** 得点から段位（飛び級あり。100点より上も皆伝） */
export function rankForScore(score, courseId) {
  let result = RANKS[0];
  for (const r of RANKS) if (score >= minOf(r, courseId)) result = r;
  return result;
}

export function requiredScore(rankId, courseId) {
  return minOf(rankById(rankId), courseId);
}

/** 次の段位と、あと何点か（皆伝なら null） */
export function nextRank(score, courseId) {
  const current = rankForScore(score, courseId);
  const index = RANKS.indexOf(current);
  const next = RANKS[index + 1];
  if (!next) return null;
  return { rank: next, remaining: Math.max(0, minOf(next, courseId) - score) };
}

/** 段位の順位（比較用。未認定は0） */
export function rankIndex(rankId) {
  return Math.max(0, RANKS.findIndex((r) => r.id === rankId));
}

/** 出題レベル（得点 30・60・90・120・150 点でレベルアップ＝3問正解ごと。下がらない） */
export const RANK_LEVELS = Object.freeze([
  Object.freeze({ level: 1, label: 'LEVEL 1', short: '1', min: 0 }),
  Object.freeze({ level: 2, label: 'LEVEL 2', short: '2', min: 30 }),
  Object.freeze({ level: 3, label: 'LEVEL 3', short: '3', min: 60 }),
  Object.freeze({ level: 4, label: 'LEVEL 4', short: '4', min: 90 }),
  Object.freeze({ level: 5, label: 'LEVEL 5', short: '5', min: 120 }),
  Object.freeze({ level: 6, label: 'LEVEL MAX', short: 'MAX', min: 150 }),
]);

export const MAX_RANK_LEVEL = 6;

export function levelForScore(score) {
  let result = RANK_LEVELS[0];
  for (const l of RANK_LEVELS) if (score >= l.min) result = l;
  return result.level;
}

export function levelInfo(level) {
  return RANK_LEVELS.find((l) => l.level === level) ?? RANK_LEVELS[0];
}
