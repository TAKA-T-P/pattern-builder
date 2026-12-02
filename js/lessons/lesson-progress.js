/**
 * レッスンのクリア状況（メモリ上だけで保持する。再読み込みすると消える。永続保存は第5段階）。
 * 小学6年生以上・中学2年生以上で共通のレッスンは、同じレッスンIDで状況を共有する。
 *
 * lessonProgress = { 'lesson-01': { status: 'cleared', completedCount: 2, clearedCount: 1, lastResult: 'cleared' }, ... }
 * status
 *   not-started … まだ最後まで受講していない（途中でやめた場合も含む）
 *   completed   … 最後まで受講したが、確認問題で「正解を見る」を使った（学習済み）
 *   cleared     … 最後まで受講し、確認問題をすべて自力で正解した（クリア）
 * 一度クリアしたレッスンは、もう一度受講して「正解を見る」で終えてもクリアのまま。
 */
export const LESSON_STATUS = Object.freeze({
  NOT_STARTED: 'not-started',
  COMPLETED: 'completed',
  CLEARED: 'cleared',
});

export const LESSON_STATUS_LABELS = Object.freeze({
  'not-started': '未受講',
  completed: '学習済み',
  cleared: 'クリア',
});

export function createLessonProgress() {
  return {};
}

export function getLessonStatus(progress, lessonId) {
  return progress[lessonId]?.status ?? LESSON_STATUS.NOT_STARTED;
}

/** レッスンを最後まで受講したときに記録する（途中でやめたときは記録しない） */
export function recordLessonCompletion(progress, lessonId, { cleared }) {
  const entry = progress[lessonId] ?? {
    status: LESSON_STATUS.NOT_STARTED, completedCount: 0, clearedCount: 0, lastResult: null,
  };
  entry.completedCount += 1;
  if (cleared) {
    entry.clearedCount += 1;
    entry.status = LESSON_STATUS.CLEARED;
  } else if (entry.status !== LESSON_STATUS.CLEARED) {
    entry.status = LESSON_STATUS.COMPLETED;
  }
  entry.lastResult = cleared ? LESSON_STATUS.CLEARED : LESSON_STATUS.COMPLETED;
  progress[lessonId] = entry;
  return entry;
}

/** 表示しているレッスンのクリア数・学習済みの数 */
export function summarizeProgress(progress, lessons) {
  let cleared = 0;
  let completed = 0;
  for (const l of lessons) {
    const s = getLessonStatus(progress, l.id);
    if (s === LESSON_STATUS.CLEARED) cleared += 1;
    else if (s === LESSON_STATUS.COMPLETED) completed += 1;
  }
  return { cleared, completed, total: lessons.length };
}
