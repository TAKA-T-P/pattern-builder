/**
 * 結果画面。初回正解率・最終正解数・ヒント使用・プレイ時間・問題別結果を表示する。
 * 解説・再挑戦には、セッションに保持した問題オブジェクト（自動生成問題もそのまま）を使う。
 */
import {
  DIFFICULTIES, LEARNING_CONTENTS, MODES, RESULT_LABELS, learningContentOf,
} from '../config.js';
import { resolveLearningContent } from '../core/question-manager.js';
import { getRetryQuestions, getSessionQuestion, summarizeSession } from '../core/session-manager.js';
import { formatDuration, h } from '../utils/helpers.js';
import { openExplanation } from './explanation-view.js';

const CLASS_ICONS = {
  'first-try': '◎',
  'retry-correct': '○',
  'solution-viewed': '△',
};

export function renderResultScreen(container, {
  session, bank, screens, onRetry, onAgain, onTitle,
}) {
  const summary = summarizeSession(session);
  const retryQuestions = getRetryQuestions(session);
  const mode = MODES[session.settings.mode];
  const diff = DIFFICULTIES[session.settings.difficulty];
  const groupDefs = new Map((bank?.groupDefs ?? []).map((g) => [g.id, g]));
  const groupLabel = (id) => groupDefs.get(id)?.label ?? '';
  const gradeLabel = bank?.categories?.grades?.find((g) => g.id === session.settings.grade)?.label;

  const stat = (label, value, sub, cls = '') => h('div', { class: `stat ${cls}` },
    h('div', { class: 'stat__label' }, label),
    h('div', { class: 'stat__value' }, value),
    sub ? h('div', { class: 'stat__sub' }, sub) : null);

  container.append(
    h('div', { class: 'result' },
      h('header', { class: 'result__head' },
        h('h1', { class: 'result__title', 'data-autofocus': '' }, 'TRAINING COMPLETE!'),
        h('p', { class: 'result__meta' },
          [session.isRetry ? '再挑戦' : null, gradeLabel, LEARNING_CONTENTS[resolveLearningContent(session.settings)]?.label,
            mode.short ?? mode.label, `${diff.stars} ${diff.label}`].filter(Boolean).join('　'))),
      h('div', { class: 'result__stats' },
        stat('初回正解率', `${summary.firstTryRate}%`, `${summary.questionCount}問中${summary.firstTryCount}問正解`, 'stat--main'),
        // 最終正解数・ヒント使用・プレイ時間の3つは、スマートフォン縦向きでも1行に並べる
        h('div', { class: 'result__substats' },
          stat('最終正解数', `${summary.finalCorrectCount} / ${summary.questionCount}`),
          stat('ヒント使用', `${summary.hintCount}回`),
          stat('プレイ時間', formatDuration(summary.elapsedMs)))),
      // 再挑戦・もう一度・タイトルへのボタンは「問題別結果」のすぐ上（もう一度・タイトルへは1行に並べる）
      h('div', { class: 'result__actions' },
        retryQuestions.length > 0
          ? h('button', {
            type: 'button', class: 'btn btn--primary btn--large btn--wide', dataset: { action: 'retry' }, onClick: () => onRetry(retryQuestions),
          }, `間違えた問題に再挑戦（${retryQuestions.length}問）`)
          : h('p', { class: 'result__perfect' }, '🎉 全問初回正解！ すばらしい！'),
        h('div', { class: 'result__actions-row' },
          h('button', {
            type: 'button', class: 'btn btn--secondary', dataset: { action: 'again' }, onClick: onAgain,
          }, 'もう一度トレーニング'),
          h('button', {
            type: 'button', class: 'btn btn--ghost result__to-title', dataset: { action: 'title' }, onClick: onTitle,
          }, 'タイトルへ戻る'))),
      h('section', { class: 'result__list', 'aria-labelledby': 'result-list-title' },
        h('h2', { class: 'result__list-title', id: 'result-list-title' }, '問題別結果'),
        h('ol', { class: 'qresults' }, summary.perQuestion.map((p) => {
          const q = getSessionQuestion(session, p.questionId);
          return h('li', { class: `qresult is-${p.classification}` },
            h('span', { class: 'qresult__num' }, `第${p.index + 1}問`),
            h('span', { class: 'qresult__type', 'aria-hidden': 'true' }, q.type === 'tree' ? '🌳' : '▦'),
            groupLabel(q.categoryGroup) ? h('span', { class: 'qresult__cat' }, groupLabel(q.categoryGroup)) : null,
            // 学習内容のラベル（場合の数・確率・反対の場合）
            h('span', { class: `qresult__content is-${q.complementCondition ? 'complement' : learningContentOf(q)}` },
              q.complementCondition ? '反対の場合' : LEARNING_CONTENTS[learningContentOf(q)].label),
            h('span', { class: 'qresult__badge' },
              h('span', { 'aria-hidden': 'true' }, `${CLASS_ICONS[p.classification] ?? ''} `),
              RESULT_LABELS[p.classification] ?? '―'),
            p.hintCount > 0 ? h('span', { class: 'qresult__hint' }, `ヒント${p.hintCount}回`) : null,
            h('button', {
              type: 'button', class: 'btn btn--small btn--ghost qresult__explain', onClick: () => openExplanation(screens, q),
            }, '解説'));
        })))),
  );
}
