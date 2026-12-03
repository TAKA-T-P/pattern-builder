/**
 * レッスン選択画面。学習コースに合わせて、小学6年生以上は LESSON 01〜06、中学2年生以上は LESSON 01〜12 を表示する。
 * すべてのレッスンを最初から選べる（前のレッスンをクリアしないと選べない、という制限はしない）。
 * 画面の上に、表示しているレッスンのクリア状況（例：クリア状況 2 / 6）を表示する。
 */
import { TITLE_COURSES } from '../config.js';
import { h } from '../utils/helpers.js';
import { lessonsForGrade } from '../lessons/lesson-data.js';
import { LESSON_STATUS_LABELS, getLessonStatus, summarizeProgress } from '../lessons/lesson-progress.js';
import { lessonCode } from './lesson-screen.js';

export function renderLessonSelectScreen(container, {
  catalog, grade, progress, onBack, onStart,
}) {
  const lessons = lessonsForGrade(catalog, grade);
  const course = TITLE_COURSES.find((c) => c.id === grade) ?? TITLE_COURSES[0];
  const summary = summarizeProgress(progress, lessons);
  const chapters = catalog.chapters
    .map((c) => ({ ...c, lessons: lessons.filter((l) => l.chapterId === c.id) }))
    .filter((c) => c.lessons.length > 0);

  const lessonCard = (lesson) => {
    const status = getLessonStatus(progress, lesson.id);
    return h('button', {
      type: 'button',
      class: `lesson-card is-${status}`,
      dataset: { lesson: lesson.id, status },
      'aria-label': `${lessonCode(lesson)} ${lesson.title}（${lesson.summary}・約${lesson.estimatedMinutes}分・${LESSON_STATUS_LABELS[status]}）`,
      onClick: () => onStart(lesson.id),
    },
    h('span', { class: 'lesson-card__icon', 'aria-hidden': 'true' }, lesson.icon ?? '📘'),
    h('span', { class: 'lesson-card__body' },
      h('span', { class: 'lesson-card__code' }, lessonCode(lesson)),
      h('span', { class: 'lesson-card__title' }, lesson.title),
      h('span', { class: 'lesson-card__summary' }, lesson.summary),
      h('span', { class: 'lesson-card__time' }, `⏱ 約${lesson.estimatedMinutes}分`)),
    h('span', { class: `lesson-card__status is-${status}`, 'aria-hidden': 'true' },
      status === 'cleared' ? '✓' : status === 'completed' ? '済' : ''));
  };

  container.append(h('div', { class: 'lessons' },
    h('header', { class: 'topbar' },
      h('button', {
        type: 'button', class: 'btn btn--ghost btn--icon topbar__back', onClick: onBack, 'aria-label': 'タイトルへ戻る', dataset: { action: 'back', sfx: 'cancel' },
      }, '‹ もどる'),
      h('h1', { class: 'topbar__title' }, '📘 レッスン'),
      h('span', { class: 'topbar__spacer' })),
    h('div', { class: 'lessons__body' },
      h('div', { class: 'lessons__status' },
        h('span', { class: 'lessons__course' }, course.label),
        h('span', { class: 'lessons__clear', dataset: { clearStatus: '' } }, 'クリア状況 ', h('strong', {}, String(summary.cleared)), ` / ${summary.total}`),
        summary.completed ? h('span', { class: 'lessons__done' }, `（学習済み ${summary.completed}）`) : null),
      h('p', { class: 'lessons__lead' }, '図や操作を通して、考え方を基本から学ぼう。どのレッスンからでも始められるよ。'),
      chapters.map((c) => h('section', { class: 'lessons__chapter', 'aria-labelledby': `chapter-${c.number}` },
        h('h2', { class: 'lessons__chapter-title', id: `chapter-${c.number}` },
          h('span', { class: 'lessons__chapter-num' }, `CHAPTER ${c.number}`), c.title),
        h('div', { class: 'lessons__grid' }, c.lessons.map(lessonCard)))))));
}
