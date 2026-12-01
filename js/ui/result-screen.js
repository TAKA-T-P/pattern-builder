/**
 * 結果画面。初回正解率・最終正解数・ヒント使用・解説確認・プレイ時間・問題別結果を表示する。
 */
import { DIFFICULTIES, MODES, RESULT_LABELS } from '../config.js';
import { getRetryQuestionIds, summarizeSession } from '../core/session-manager.js';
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
  const retryIds = getRetryQuestionIds(session);
  const mode = MODES[session.settings.mode];
  const diff = DIFFICULTIES[session.settings.difficulty];

  const stat = (label, value, sub, cls = '') => h('div', { class: `stat ${cls}` },
    h('div', { class: 'stat__label' }, label),
    h('div', { class: 'stat__value' }, value),
    sub ? h('div', { class: 'stat__sub' }, sub) : null);

  container.append(
    h('div', { class: 'result' },
      h('header', { class: 'result__head' },
        h('h1', { class: 'result__title', 'data-autofocus': '' }, 'TRAINING COMPLETE!'),
        h('p', { class: 'result__meta' },
          `${session.isRetry ? '再挑戦　' : ''}${mode.label}　${diff.stars} ${diff.label}`)),
      h('div', { class: 'result__stats' },
        stat('初回正解率', `${summary.firstTryRate}%`, `${summary.questionCount}問中${summary.firstTryCount}問正解`, 'stat--main'),
        stat('最終正解数', `${summary.finalCorrectCount} / ${summary.questionCount}`),
        stat('ヒント使用', `${summary.hintCount}回`),
        stat('解説確認', `${summary.solutionViewedCount}問`),
        stat('プレイ時間', formatDuration(summary.elapsedMs))),
      h('section', { class: 'result__list', 'aria-labelledby': 'result-list-title' },
        h('h2', { class: 'result__list-title', id: 'result-list-title' }, '問題別結果'),
        h('ol', { class: 'qresults' }, summary.perQuestion.map((p) => {
          const q = bank.getById(p.questionId);
          return h('li', { class: `qresult is-${p.classification}` },
            h('span', { class: 'qresult__num' }, `第${p.index + 1}問`),
            h('span', { class: 'qresult__type', 'aria-hidden': 'true' }, q.type === 'tree' ? '🌳' : '▦'),
            h('span', { class: 'qresult__badge' },
              h('span', { 'aria-hidden': 'true' }, `${CLASS_ICONS[p.classification] ?? ''} `),
              RESULT_LABELS[p.classification] ?? '―'),
            p.hintCount > 0 ? h('span', { class: 'qresult__hint' }, `ヒント${p.hintCount}回`) : null,
            h('button', {
              type: 'button', class: 'btn btn--small btn--ghost qresult__explain', onClick: () => openExplanation(screens, q),
            }, '解説'));
        }))),
      h('div', { class: 'result__actions' },
        retryIds.length > 0
          ? h('button', {
            type: 'button', class: 'btn btn--primary btn--large btn--wide', dataset: { action: 'retry' }, onClick: () => onRetry(retryIds),
          }, `間違えた問題に再挑戦（${retryIds.length}問）`)
          : h('p', { class: 'result__perfect' }, '🎉 全問初回正解！ すばらしい！'),
        h('button', {
          type: 'button', class: 'btn btn--secondary btn--wide', dataset: { action: 'again' }, onClick: onAgain,
        }, 'もう一度トレーニング'),
        h('button', {
          type: 'button', class: 'btn btn--ghost btn--wide', dataset: { action: 'title' }, onClick: onTitle,
        }, 'タイトルへ戻る'))),
  );
}
