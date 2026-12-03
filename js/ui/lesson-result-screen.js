/**
 * レッスン完了画面。
 * - 確認問題をすべて自力で正解した：LESSON CLEAR!
 * - 「正解を見る」を使って終えた　　：LESSON COMPLETE!（学習済み）
 * レッスンのまとめ・確認問題の結果・クリア状況と、「次のレッスンへ」「トレーニングにチャレンジ」
 * 「もう一度レッスン」「レッスン一覧へ」を表示する。正解率・プレイ時間などの詳しい成績は表示しない。
 */
import { h } from '../utils/helpers.js';
import { renderMathText } from './fraction-view.js';
import { lessonCode } from './lesson-screen.js';

export function renderLessonResultScreen(container, {
  lesson, outcome, summary, nextLesson, canTrain, onNext, onTraining, onRetry, onList,
}) {
  const cleared = outcome.cleared;
  const summaryPage = lesson.pages.find((p) => p.type === 'summary');
  const practiceText = cleared
    ? `確認問題：${outcome.total}問すべて自力で正解！`
    : `確認問題：${outcome.solved} / ${outcome.total}問を自力で正解（「正解を見る」を使った問題があります）`;
  container.append(h('div', { class: `lesson-result${cleared ? ' is-cleared' : ''}` },
    h('div', { class: 'lesson-result__burst', 'aria-hidden': 'true' },
      ['★', '★', '★'].map((s, i) => h('span', { class: 'lesson-result__star', style: { animationDelay: `${i * 120}ms` } }, cleared ? s : '✓'))),
    h('h1', { class: 'lesson-result__title', 'data-autofocus': '' }, cleared ? 'LESSON CLEAR!' : 'LESSON COMPLETE!'),
    h('p', { class: 'lesson-result__name' }, h('span', { class: 'lesson-result__code' }, lessonCode(lesson)), lesson.title),
    h('section', { class: 'lesson-result__card' },
      h('h2', { class: 'lesson-result__heading' }, '📝 学習のまとめ'),
      summaryPage?.lead ? h('p', { class: 'lesson-result__lead' }, renderMathText(summaryPage.lead)) : null,
      h('ul', { class: 'lesson-result__points' }, (summaryPage?.points ?? []).map((p) => h('li', {}, renderMathText(p))))),
    h('div', { class: 'lesson-result__facts' },
      h('p', { class: `lesson-result__practice${cleared ? ' is-cleared' : ''}`, dataset: { practiceResult: cleared ? 'cleared' : 'completed' } }, practiceText),
      h('p', { class: 'lesson-result__status', dataset: { clearStatus: '' } }, `クリア状況 ${summary.cleared} / ${summary.total}`),
      !cleared ? h('p', { class: 'lesson-result__note' }, 'もう一度レッスンを受けて、確認問題を自力で正解すると「クリア」になるよ。') : null),
    !nextLesson ? h('p', { class: 'lesson-result__final' }, 'このコースのレッスンは、これで最後だよ。トレーニングで、いろいろな問題にチャレンジしよう！') : null,
    h('div', { class: 'lesson-result__actions' },
      nextLesson ? h('button', {
        type: 'button', class: 'btn btn--primary btn--large btn--wide', dataset: { action: 'next-lesson' }, onClick: onNext,
      }, `次のレッスンへ ▶（${lessonCode(nextLesson)}）`) : null,
      h('button', {
        type: 'button', class: `btn ${nextLesson ? 'btn--secondary' : 'btn--primary btn--large'} btn--wide`, dataset: { action: 'lesson-training' },
        disabled: !canTrain, onClick: onTraining,
      }, '🏃 トレーニングにチャレンジ'),
      h('div', { class: 'lesson-result__row' },
        h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'lesson-retry' }, onClick: onRetry }, '↺ もう一度レッスン'),
        h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'lesson-list' }, onClick: onList }, '📘 レッスン一覧へ')))));
}
