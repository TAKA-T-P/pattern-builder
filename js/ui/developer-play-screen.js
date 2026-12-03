/**
 * 開発者確認画面：試し解き（既存のプレイ画面 PlayScreen をそのまま使う）・試し解きの結果・レッスンプレビュー。
 *
 * - 樹形図・表の操作、テンキー・分数入力、約分、反対の場合、正誤判定、ヒント、解説、効果音は通常のプレイと同じ
 * - ヘッダーに「DEV MODE」と開発者用の操作（最初から・ステップを選ぶ・正解状態にする・ヒント・解説・戻る）を加える
 *   （通常の学習画面には表示しない。PlayScreen の headerExtra から差し込む）
 * - 結果は学習記録に保存しない（DEVELOPER_SESSION のセッション。app.js の保存処理を通らない）
 * - 開発者用の操作（正解状態にする・ステップの移動）では効果音を鳴らさない
 */
import { h } from '../utils/helpers.js';
import { formatDuration } from '../utils/helpers.js';
import { PlayScreen } from './play-screen.js';
import { LessonScreen, lessonCode } from './lesson-screen.js';
import { renderHintCard } from './hint-manager.js';
import { openExplanation } from './explanation-view.js';
import { soundManager } from '../audio/sound-manager.js';
import {
  STATUS_LABELS, createDeveloperSession, createPreviewLessonSession, createRunAtStep, fillCurrentStep, summarizeTrial,
} from '../developer/developer-preview.js';
import { stepSummaries } from '../developer/developer-question-catalog.js';
import { toast } from '../developer/developer-io.js';

export const DEV_NOTICE = '開発者確認用のプレイです。学習記録には反映されません。';

/**
 * 試し解きを始める。
 * @param {object} o { screens, entry, startStep, onBack(), onFinish(summary), onRestart(startStep) }
 */
export function showDeveloperPlay(o) {
  const q = o.entry.question;
  const run = createRunAtStep(q, o.startStep ?? 0);
  const session = createDeveloperSession(q);
  const steps = stepSummaries(q);
  let result = null;
  o.screens.show('developer-play', (el) => {
    el.dataset.questionId = q.id;
    el.dataset.playMode = session.playMode;
    const play = new PlayScreen(el, {
      run,
      session,
      screens: o.screens,
      isLastQuestion: true,
      devMode: true,
      headerExtra: () => [
        h('span', { class: 'dev-badge dev-badge--play', dataset: { devMode: '' } }, 'DEV MODE'),
        h('button', {
          type: 'button', class: 'btn btn--small btn--secondary dev-play-menu', dataset: { action: 'dev-menu', sfx: 'none' }, 'aria-label': '開発者用の操作',
          onClick: () => openMenu(play),
        }, h('span', { 'aria-hidden': 'true' }, '🛠'), h('span', { class: 'dev-play-menu__text', 'aria-hidden': 'true' }, ' 開発')),
      ],
      onQuit: o.onBack,
      // 結果は画面の表示にだけ使う（保存しない）
      onQuestionComplete: (r) => { result = r; },
      onNext: () => o.onFinish(summarizeTrial(run, result ?? run.buildResult())),
    });
    o.onPlay?.(play, run);
    return () => play.destroy();
  });

  function openMenu(play) {
    const modal = o.screens.openModal({
      title: '開発者用の操作（DEV MODE）',
      className: 'modal--dev',
      body: h('div', { class: 'dev-menu' },
        h('p', { class: 'dev-note' }, `${q.id}　STEP ${run.stepIndex + 1} / ${run.steps.length}`),
        h('div', { class: 'dev-menu__group' },
          menuButton('dev-restart', '↺ 最初からやり直す', () => { modal.close('action'); o.onRestart(0); }),
          menuButton('dev-fill', '✓ 正解状態にする（このステップ）', () => {
            modal.close('action');
            if (fillCurrentStep(run)) {
              play.ui.activeNodeId = null;
              play.ui.activeParentId = null;
              play.ui.activeCellKey = null;
              play.ui.countPadOpen = false;
              play.ui.notice = '開発者操作：このステップを正しい状態にしました（「答え合わせ」で確認できます。「1つ戻す」で取り消せます）。';
              play.render();
            } else toast('このステップは、いまは変更できません');
          }, !run.isEditable),
          menuButton('dev-hints', '💡 ヒントを確認（このステップ）', () => { modal.close('action'); openHints(); }),
          menuButton('dev-explain', '📖 解説を見る', () => { modal.close('action'); openExplanation(o.screens, q); }),
          menuButton('dev-back', '‹ 開発者確認画面へ戻る', () => { modal.close('action'); o.onBack(); })),
        h('div', { class: 'dev-sub' }, 'ステップを選ぶ（前のステップは正しい状態にして始めます）'),
        h('div', { class: 'dev-menu__group' }, steps.map((s) => menuButton(`dev-step-${s.number}`, `STEP ${s.number} ${s.phase}：${s.typeLabel}`, () => {
          modal.close('action');
          o.onRestart(s.index);
        })))),
      actions: [{ label: 'とじる', variant: 'secondary', sfx: 'cancel', onClick: (close) => close() }],
    });
  }

  function openHints() {
    const hints = run.step.def.hints ?? [];
    o.screens.openModal({
      title: `ヒント（STEP ${run.stepIndex + 1}・開発者確認）`,
      className: 'modal--dev',
      body: h('div', { class: 'dev-hints-modal' },
        h('p', { class: 'dev-note' }, 'ここで見たヒントは、ヒントの使用回数に数えません。'),
        hints.length ? renderHintCard({
          hints, total: hints.length, itemsById: run.itemContext.itemsById, treeConfig: q.treeConfig, onNext: () => {}, onClose: () => {},
        }) : h('p', {}, 'このステップにはヒントがありません。')),
      actions: [{ label: 'とじる', variant: 'primary', sfx: 'cancel', onClick: (close) => close() }],
    });
  }
}

function menuButton(action, label, onClick, disabled = false) {
  return h('button', {
    type: 'button', class: 'btn btn--secondary btn--small dev-menu__btn', dataset: { action, sfx: 'none' }, disabled, onClick,
  }, label);
}

/**
 * 試し解きの結果。
 * @param {object} o { screens, entry, summary, onAgain, onDetail, prev, next, onOpen(entry, index), version }
 */
export function showDeveloperTrialResult(o) {
  const s = o.summary;
  o.screens.show('developer-result', (el) => {
    el.append(h('div', { class: 'dev dev--result' },
      h('header', { class: 'dev-header' },
        h('h1', { class: 'dev-header__title', 'data-autofocus': '' }, '試し解きの結果'),
        h('span', { class: 'dev-badge' }, 'DEV MODE'),
        h('span', { class: 'dev-header__ver' }, `Ver. ${o.version}`)),
      h('main', { class: 'dev-main' },
        h('p', { class: 'dev-notice', role: 'status', dataset: { devNotice: '' } }, DEV_NOTICE),
        h('section', { class: 'dev-card' },
          h('h2', { class: 'dev-card__title' }, s.questionId),
          h('dl', { class: 'dev-dl' },
            h('dt', {}, '開始したステップ'), h('dd', {}, `STEP ${s.startStep + 1}`),
            h('dt', {}, '初回正解'), h('dd', {}, s.firstTryCorrect ? 'はい' : 'いいえ（途中から開始したときは「いいえ」）'),
            h('dt', {}, '最終正解'), h('dd', {}, s.finalCorrect ? 'はい' : 'いいえ'),
            h('dt', {}, '誤答'), h('dd', {}, `${s.incorrectCount}回`),
            h('dt', {}, 'ヒント'), h('dd', {}, `${s.hintCount}回`),
            h('dt', {}, '正解を見る'), h('dd', {}, s.usedSolution ? '使った' : '使っていない'),
            h('dt', {}, '時間'), h('dd', {}, formatDuration(s.elapsedMs))),
          h('ol', { class: 'dev-steps dev-steps--result' }, s.steps.map((st) => h('li', { class: `dev-step is-${st.status}` },
            `STEP ${st.number}（${st.type}）：${st.skipped ? '自動で正しい状態にした' : STATUS_LABELS[st.status] ?? st.status}`,
            st.skipped ? '' : `　誤答${st.incorrectCount}・ヒント${st.hintCount}${st.softErrors ? `・約分不足${st.softErrors}` : ''}`)))),
        h('div', { class: 'dev-actions dev-actions--result' },
          h('button', { type: 'button', class: 'btn btn--primary', dataset: { action: 'dev-again' }, onClick: o.onAgain }, '同じ問題をもう一度解く'),
          h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'dev-to-detail' }, onClick: o.onDetail }, '問題詳細へ戻る'),
          h('button', {
            type: 'button', class: 'btn btn--secondary', disabled: !o.prev, dataset: { action: 'dev-result-prev' }, onClick: () => o.prev && o.onOpen(o.prev.entry, o.prev.index),
          }, '‹ 前の問題を確認'),
          h('button', {
            type: 'button', class: 'btn btn--secondary', disabled: !o.next, dataset: { action: 'dev-result-next' }, onClick: () => o.next && o.onOpen(o.next.entry, o.next.index),
          }, '次の問題を確認 ›')))));
  });
}

/**
 * レッスンプレビュー（既存のレッスン画面をそのまま使う。受講・クリアの記録には入れない）。
 * @param {object} o { screens, lesson, catalog, startIndex, onExit, onFinish(outcome) }
 */
export function showDeveloperLessonPreview(o) {
  const session = createPreviewLessonSession(o.lesson, o.startIndex ?? 0);
  o.screens.show('developer-lesson', (el) => {
    el.append(h('div', { class: 'dev-floating-badge', dataset: { devMode: '' }, 'aria-hidden': 'true' }, 'DEV MODE'));
    // レッスン画面はページごとに中身を作り直すので、DEV MODE の表示とは別の要素に描く
    const host = h('div', { class: 'dev-lesson-host' });
    el.append(host);
    const screen = new LessonScreen(host, {
      lesson: o.lesson,
      catalog: o.catalog,
      session,
      screens: o.screens,
      onExit: o.onExit,
      onFinish: (outcome) => {
        // 受講回数・クリア・学習履歴・学習時間は記録しない。完了の音（LESSON CLEAR! など）も鳴らさない
        soundManager.cancelScheduled();
        o.onFinish(outcome, session);
      },
    });
    o.onScreen?.(screen, session);
    return () => screen.destroy();
  });
}

/** レッスンプレビューの終了 */
export function showDeveloperLessonResult(o) {
  const { lesson, outcome } = o;
  o.screens.show('developer-result', (el) => {
    el.append(h('div', { class: 'dev dev--result' },
      h('header', { class: 'dev-header' },
        h('h1', { class: 'dev-header__title', 'data-autofocus': '' }, 'レッスンプレビューの結果'),
        h('span', { class: 'dev-badge' }, 'DEV MODE')),
      h('main', { class: 'dev-main' },
        h('p', { class: 'dev-notice', role: 'status', dataset: { devNotice: '' } }, DEV_NOTICE),
        h('section', { class: 'dev-card' },
          h('h2', { class: 'dev-card__title' }, `${lessonCode(lesson)} ${lesson.title}`),
          h('p', {}, `確認問題：${outcome.solved} / ${outcome.total} 問を自力で正解（${outcome.cleared ? 'クリアの条件を満たしています' : 'クリアの条件は満たしていません'}）`),
          h('p', { class: 'dev-note' }, '受講回数・クリア回数・クリア状態・初回クリア日時・学習履歴・累計学習時間は変更していません。')),
        h('div', { class: 'dev-actions dev-actions--result' },
          h('button', { type: 'button', class: 'btn btn--primary', dataset: { action: 'dev-lesson-again' }, onClick: o.onAgain }, 'もう一度プレビュー'),
          h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'dev-lesson-detail' }, onClick: o.onDetail }, 'レッスン詳細へ戻る'),
          h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'dev-to-list' }, onClick: o.onList }, '一覧へ戻る')))));
  });
}
