/**
 * パーフェクトチャレンジの画面：設定（コース・難易度）、プレイ中の5問の進捗、結果。
 * プレイ画面そのものは既存のトレーニング画面（PlayScreen）を使い、ヘッダーに進捗を差し込む。
 */
import { DIFFICULTIES, RESULT_LABELS } from '../config.js';
import { formatDuration, h, clearElement } from '../utils/helpers.js';
import {
  CHALLENGE_QUESTION_COUNT, FAILURE_LABELS, challengeKey, nextTitle, shortfallText, starsForDifficulty, titleConditionText, titleForRecord,
} from '../challenge/challenge.js';
import { isPerfectResult } from '../records/statistics.js';
import { openExplanation } from './explanation-view.js';

const UNAVAILABLE = '現在、この設定では5問分の問題を用意できません。';

function recordLine(record, titles) {
  if (!record || record.attempts === 0) return h('span', { class: 'ch-course__record is-empty' }, 'まだ挑戦していないよ');
  const title = titleForRecord(titles, record);
  return h('span', { class: 'ch-course__record' },
    `パーフェクト累計 ${record.perfectCount}回 ／ ★${record.starCount ?? 0} ／ 連続 ${record.currentStreak}回`,
    title ? h('span', { class: 'ch-course__title' }, ` ${title.icon} ${title.name}`) : null);
}

/**
 * チャレンジ設定画面。
 * @param {object} o { grade, courses, titles, records, selection: { courseId, difficulty }, availability(courseId, difficulty),
 *                     busyMessage, onChange(selection), onStart(selection), onBack }
 */
export function renderChallengeSetup(container, o) {
  const state = { ...o.selection };
  const root = h('div', { class: 'challenge-setup' });
  container.append(root);
  const render = () => {
    clearElement(root);
    const ok = o.availability(state.courseId, state.difficulty);
    const start = h('button', {
      type: 'button',
      class: 'btn btn--primary btn--large btn--wide setup__start',
      disabled: !ok || Boolean(o.busyMessage),
      // 開始の音は、問題を用意できてチャレンジを始めるとき（app.js）に鳴らす
      dataset: { action: 'challenge-start', sfx: 'none' },
      onClick: () => o.onStart({ ...state }),
    }, ok ? '🏆 チャレンジ開始！（5問）' : '出題できる問題が足りません');
    root.append(
      h('div', { class: 'setup__top' },
        h('header', { class: 'topbar' },
          h('button', {
            type: 'button', class: 'btn btn--ghost btn--icon topbar__back', onClick: o.onBack, 'aria-label': 'タイトルへ戻る', dataset: { action: 'back', sfx: 'cancel' },
          }, '‹ もどる'),
          h('h1', { class: 'topbar__title' }, '🏆 パーフェクトチャレンジ'),
          h('span', { class: 'topbar__spacer' })),
        h('div', { class: 'setup__startbar' }, start)),
      h('div', { class: 'setup__body' },
        o.busyMessage ? h('p', { class: 'setup__warning', role: 'alert', dataset: { busy: '' } }, o.busyMessage) : null,
        !ok ? h('p', { class: 'setup__warning', role: 'alert', dataset: { unavailable: '' } }, UNAVAILABLE) : null,
        h('section', { class: 'ch-rules', 'aria-label': 'ルール' },
          h('p', { class: 'ch-rules__lead' }, '5問すべてを初回正解するとパーフェクト！'),
          h('ul', { class: 'ch-rules__list' },
            h('li', {}, '時間の制限はないよ。答え合わせの前なら、何度でも直せるよ。'),
            h('li', {}, '1〜4問目でまちがえると、その問題でチャレンジ終了！（5問目は最後まで解けるよ）'),
            h('li', {}, 'ヒントや「正解を見る」を使うと、パーフェクトの対象外になるよ。'),
            h('li', {}, '約分が足りないだけなら、パーフェクトのまま直せるよ。'),
            h('li', {}, 'パーフェクトすると、難易度の数だけ★がもらえるよ（★1は1個、★2は2個、★3は3個）。'),
            h('li', {}, 'パーフェクトの累計回数と★の数で、コースの称号が上がるよ。'))),
        h('section', { class: 'setup__group', 'aria-labelledby': 'ch-diff' },
          h('div', { class: 'setup__head' }, h('h2', { class: 'setup__label', id: 'ch-diff' }, '難易度'),
            h('p', { class: 'setup__note' }, '記録はコースごとにまとめるよ。むずかしいほど★が多い！')),
          h('div', { class: 'option-row option-row--3' }, Object.values(DIFFICULTIES).map((d) => h('button', {
            type: 'button',
            class: ['option', state.difficulty === d.id ? 'is-selected' : ''].join(' '),
            'aria-pressed': String(state.difficulty === d.id),
            dataset: { group: 'difficulty', value: String(d.id), sfx: 'select' },
            onClick: () => { state.difficulty = d.id; o.onChange?.({ ...state }); render(); },
          }, h('span', { class: 'option__stars', 'aria-hidden': 'true' }, d.stars), h('span', { class: 'option__title' }, d.label))))),
        h('section', { class: 'setup__group', 'aria-labelledby': 'ch-course' },
          h('div', { class: 'setup__head' }, h('h2', { class: 'setup__label', id: 'ch-course' }, 'チャレンジコース'),
            h('p', { class: 'setup__note' }, 'コースの中のいろいろなカテゴリから出題するよ')),
          h('div', { class: 'ch-courses', role: 'radiogroup', 'aria-label': 'チャレンジコース' }, o.courses.map((c) => {
            const available = o.availability(c.id, state.difficulty);
            const record = o.records[challengeKey(o.grade, c.id)];
            return h('button', {
              type: 'button',
              role: 'radio',
              class: ['ch-course', state.courseId === c.id ? 'is-selected' : '', available ? '' : 'is-unavailable'].join(' '),
              'aria-checked': String(state.courseId === c.id),
              dataset: { course: c.id, sfx: 'select' },
              onClick: () => { state.courseId = c.id; o.onChange?.({ ...state }); render(); },
            },
            h('span', { class: 'ch-course__icon', 'aria-hidden': 'true' }, c.icon),
            h('span', { class: 'ch-course__body' },
              h('span', { class: 'ch-course__name' }, c.name),
              h('span', { class: 'ch-course__desc' }, available ? c.description : `${c.description}（この難易度では出題できません）`),
              recordLine(record, o.titles)));
          })))),
    );
  };
  render();
}

/** 1問ごとの状態：pending（未解答）／current（解答中）／perfect（パーフェクト対象の正解）／retry（誤答・ヒントの後に正解）／solution（解説確認） */
export function questionStates(session, currentIndex, done = false) {
  return session.questionIds.map((id, i) => {
    const r = session.questionResults.find((x) => x.questionId === id);
    if (r) {
      if (r.usedSolution) return 'solution';
      return isPerfectResult(r) ? 'perfect' : 'retry';
    }
    return i === currentIndex && !done ? 'current' : 'pending';
  });
}

const STATE_MARK = {
  pending: { mark: '○', label: '未解答' },
  current: { mark: '●', label: '解答中' },
  perfect: { mark: '✓', label: 'パーフェクト対象の正解' },
  retry: { mark: '△', label: '誤答・ヒントの後に正解' },
  solution: { mark: '📖', label: '解説確認' },
};

/** プレイ中のヘッダーの進捗（5つの印）とパーフェクト資格 */
export function renderChallengeProgress(states, eligible) {
  return h('span', { class: `ch-progress${eligible ? ' is-eligible' : ''}`, dataset: { challengeProgress: '' } },
    h('span', { class: 'ch-progress__dots', role: 'list', 'aria-label': 'チャレンジの進み具合' }, states.map((s, i) => h('span', {
      class: `ch-dot is-${s}`, role: 'listitem', 'aria-label': `${i + 1}問目：${STATE_MARK[s].label}`, dataset: { state: s },
    }, STATE_MARK[s].mark))),
    h('span', { class: 'ch-progress__status', dataset: { eligible: String(eligible) } }, eligible ? 'パーフェクト継続中！' : '最後までチャレンジしよう！'));
}

/**
 * チャレンジの結果画面。
 * @param {object} o { session, course, outcome: { perfect, newRecord, newTitles, record, previousBest }, eligibility, titles, bank, screens,
 *                     onAgain, onReview, onSetup, onRecords, onTitle }
 */
export function renderChallengeResult(container, o) {
  const { session, outcome, titles } = o;
  const results = session.questionIds.map((id) => session.questionResults.find((r) => r.questionId === id));
  // まちがえて途中で終わったときは、出題した問題（結果のある問題）だけを表示する
  const asked = results.filter(Boolean).length;
  const endedEarly = asked < CHALLENGE_QUESTION_COUNT;
  const perfectCount = results.filter((r) => isPerfectResult(r)).length;
  const firstCount = results.filter((r) => r?.isFirstTryCorrect).length;
  const finalCount = results.filter((r) => r?.isFinalCorrect).length;
  const hintCount = results.reduce((s, r) => s + (r?.hintCount ?? 0), 0);
  const elapsed = (session.completedAt ?? Date.now()) - session.startedAt;
  const record = outcome.record;
  const current = titleForRecord(titles, record);
  const next = nextTitle(titles, record);
  const newTitle = outcome.newTitles.at(-1) ?? null;
  const reviewQuestions = session.questions.filter((q, i) => results[i] && !isPerfectResult(results[i]));
  const failure = o.eligibility.firstFailure;
  const diff = DIFFICULTIES[o.difficulty];

  let message;
  if (outcome.perfect) message = `5問すべて初回正解！ ★${starsForDifficulty(o.difficulty)}個ゲット！${outcome.newRecord ? ' 連続記録も自己ベスト更新！' : ''}`;
  else if (endedEarly) message = `第${asked}問でまちがえたので、チャレンジ終了！ 解説で確かめて、もう一度挑戦しよう。`;
  else if (failure?.reason === 'hint-used') message = `ヒントを使って最後まで解けたね。次は自分の力で挑戦してみよう！（パーフェクト正解 ${perfectCount}問）`;
  else if (perfectCount >= CHALLENGE_QUESTION_COUNT - 1) message = `5問中${perfectCount}問をパーフェクト正解！ あと少しだね。`;
  else message = `5問中${perfectCount}問をパーフェクト正解！ まちがえた問題を復習して、もう一度挑戦しよう。`;

  const stat = (label, value, cls = '') => h('div', { class: `stat ${cls}` }, h('div', { class: 'stat__label' }, label), h('div', { class: 'stat__value' }, value));
  container.append(h('div', { class: `result ch-result${outcome.perfect ? ' is-perfect' : ''}` },
    h('header', { class: 'result__head' },
      outcome.perfect ? h('div', { class: 'ch-result__burst', 'aria-hidden': 'true' }, ['★', '★', '★', '★', '★'].map((s, i) => h('span', { style: { animationDelay: `${i * 80}ms` } }, s))) : null,
      h('h1', { class: 'result__title ch-result__title', 'data-autofocus': '' }, outcome.perfect ? 'PERFECT!' : (endedEarly ? 'NICE TRY!' : 'CHALLENGE COMPLETE!')),
      outcome.newRecord ? h('p', { class: 'ch-result__new', dataset: { newRecord: '' } }, 'NEW RECORD!') : null,
      h('p', { class: 'result__meta' }, `${o.course.icon} ${o.course.name}　${diff.stars} ${diff.label}`),
      h('p', { class: 'ch-result__message' }, message)),
    newTitle ? h('section', { class: 'ch-newtitle', role: 'status', dataset: { newTitle: newTitle.id } },
      h('div', { class: 'ch-newtitle__label' }, 'NEW TITLE!'),
      h('div', { class: 'ch-newtitle__name' }, `${newTitle.icon} ${newTitle.name}`),
      h('div', { class: 'ch-newtitle__sub' }, `${titleConditionText(newTitle)}を達成！`)) : null,
    h('section', { class: 'ch-streak' },
      h('div', { class: 'ch-streak__item' }, h('div', { class: 'ch-streak__label' }, 'パーフェクト累計'), h('div', { class: 'ch-streak__value', dataset: { perfectCount: String(record.perfectCount) } }, `${record.perfectCount}回`)),
      h('div', { class: 'ch-streak__item' }, h('div', { class: 'ch-streak__label' }, '★の数'),
        h('div', { class: 'ch-streak__value', dataset: { starCount: String(record.starCount ?? 0) } }, `★${record.starCount ?? 0}`,
          outcome.starsEarned ? h('span', { class: 'ch-streak__gain' }, ` +${outcome.starsEarned}`) : null)),
      h('div', { class: 'ch-streak__item' }, h('div', { class: 'ch-streak__label' }, '連続パーフェクト'),
        h('div', { class: 'ch-streak__value', dataset: { currentStreak: String(record.currentStreak), bestStreak: String(record.bestStreak) } }, `${record.currentStreak}回`),
        h('div', { class: 'ch-streak__next' }, `最高 ${record.bestStreak}回`)),
      h('div', { class: 'ch-streak__item ch-streak__item--title' },
        h('div', { class: 'ch-streak__label' }, '称号'),
        h('div', { class: 'ch-streak__value' }, current ? `${current.icon} ${current.name}` : '―'),
        h('div', { class: 'ch-streak__next' }, next ? `次の「${next.name}」まで ${shortfallText(next, record)}` : '最高の称号を獲得！ 連続記録の更新を目指そう！'))),
    h('div', { class: 'result__substats ch-result__stats' },
      stat('パーフェクト対象の正解', `${perfectCount} / 5`),
      stat('初回正解', `${firstCount} / 5`),
      endedEarly ? stat('解いた問題', `${asked} / 5`) : stat('最終正解', `${finalCount} / 5`),
      stat('ヒント使用', `${hintCount}回`),
      stat('プレイ時間', formatDuration(elapsed))),
    !outcome.perfect && failure ? h('p', { class: 'ch-result__reason' }, `今回パーフェクトにならなかった理由：第${failure.questionIndex + 1}問で${FAILURE_LABELS[failure.reason] ?? ''}`) : null,
    h('div', { class: 'result__actions' },
      h('button', { type: 'button', class: 'btn btn--primary btn--large btn--wide', dataset: { action: 'challenge-again' }, onClick: o.onAgain }, '🏆 もう一度チャレンジ'),
      reviewQuestions.length ? h('button', {
        type: 'button', class: 'btn btn--secondary btn--wide', dataset: { action: 'challenge-review' }, onClick: () => o.onReview(reviewQuestions),
      }, `間違えた問題を復習（${reviewQuestions.length}問）`) : null,
      h('div', { class: 'result__actions-row' },
        h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'challenge-setup' }, onClick: o.onSetup }, 'チャレンジ設定へ'),
        h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'records' }, onClick: o.onRecords }, '📊 学習記録を見る')),
      h('button', { type: 'button', class: 'btn btn--ghost result__to-title', dataset: { action: 'title' }, onClick: o.onTitle }, 'タイトルへ戻る')),
    h('section', { class: 'result__list' },
      h('h2', { class: 'result__list-title' }, '問題別結果'),
      h('ol', { class: 'qresults' }, session.questions.map((q, i) => {
        const r = results[i];
        if (!r) return null;
        const st = r?.usedSolution ? 'solution' : (isPerfectResult(r) ? 'perfect' : 'retry');
        const cls = r?.usedSolution ? 'solution-viewed' : (r?.isFirstTryCorrect ? 'first-try' : 'retry-correct');
        return h('li', { class: `qresult is-${cls}` },
          h('span', { class: 'qresult__num' }, `第${i + 1}問`),
          h('span', { class: 'qresult__type', 'aria-hidden': 'true' }, q.type === 'tree' ? '🌳' : '▦'),
          h('span', { class: 'qresult__cat' }, o.bank.groupDefs.find((g) => g.id === o.bank.groupOf(q))?.label ?? ''),
          h('span', { class: `qresult__badge ch-badge is-${st}` }, `${STATE_MARK[st].mark} ${st === 'perfect' ? 'パーフェクト' : RESULT_LABELS[cls]}`),
          r?.hintCount ? h('span', { class: 'qresult__hint' }, `ヒント${r.hintCount}回`) : null,
          h('button', { type: 'button', class: 'btn btn--small btn--ghost qresult__explain', onClick: () => openExplanation(o.screens, q) }, '解説'));
      })))));
}
