/**
 * 段位認定：認定コースの選択画面。最高認定段位・最高得点・挑戦回数・次の段位まで・段位一覧・遊び方の概要。
 * 各段位を個別に選ぶ試験ではない（すべてのプレイは0点・LEVEL 1 から始まる）。
 */
import { h, clearElement } from '../utils/helpers.js';
import {
  RANKS, RANK_GROUP_LABELS, RANK_TIMING, STEP_POINTS, nextRank, rankById, requiredScore, wrongPenaltyFor,
} from '../rank/rank-config.js';
import { averageScore, readRankRecord } from '../rank/rank-records.js';
import { renderRankBadge } from './rank-badge.js';

/** 遊び方の概要（設定画面・あそびかたで共通） */
export function rankRulesSummary() {
  return h('section', { class: 'rank-rules', 'aria-label': '遊び方' },
    h('p', { class: 'rank-rules__lead' }, '2分間で何点取れるかな？'),
    h('ol', { class: 'rank-rules__steps' },
      h('li', {}, h('strong', {}, 'STEP 1　'), `正しい樹形図・表を3つの中から選ぼう！（正解で +${STEP_POINTS}点）`),
      h('li', {}, h('strong', {}, 'STEP 2　'), `場合の数や確率を求めよう！（正解で +${STEP_POINTS}点）`)),
    h('p', { class: 'rank-rules__note' }, '5点ごとに段位が上がるよ。80点で最高段位「皆伝」！ 正解するほど問題が難しくなるよ。'),
    h('details', { class: 'rank-rules__details' },
      h('summary', {}, '詳しいルール'),
      h('ul', {},
        h('li', {}, `制限時間は${RANK_TIMING.normalMs / 1000}秒。3・2・1・START! のあと、問題が出てから時間が進むよ。`),
        h('li', {}, `STEP 1「みきわめる！」の正解で +${STEP_POINTS}点、STEP 2「もとめる！」の正解で +${STEP_POINTS}点（1問で${STEP_POINTS * 2}点）。`),
        h('li', {}, `まちがえると残り時間がへるよ。1回目は${wrongPenaltyFor(1) / 1000}秒、2回目は${wrongPenaltyFor(2) / 1000}秒、3回目は${wrongPenaltyFor(3) / 1000}秒…と、まちがえるたびに大きくなるよ。同じ問題にもう一度チャレンジできるよ。`),
        h('li', {}, `「パス」で次の問題へ（残り時間が${RANK_TIMING.passPenaltyMs / 1000}秒へる。STEP 1 の得点はそのまま）。`),
        h('li', {}, '約分が足りないときは時間はへらないよ。「約分する」で直そう。'),
        h('li', {}, `時間切れのときに解いている問題は、最大${RANK_TIMING.overtimeMs / 1000}秒のロスタイムで最後までチャレンジできるよ。`),
        h('li', {}, 'ヒント・「正解を見る」は使えないよ。解説は終わったあとに見られるよ。'),
        h('li', {}, '3問正解するごと（30・60・90・120・150点）に問題のレベルが上がるよ（下がらない）。'),
        h('li', {}, '最高認定段位は下がらないよ。皆伝になっても、時間まで記録を伸ばせるよ。'))));
}

/** 段位一覧（獲得済みは色つき） */
export function renderRankList(bestRankId, courseId) {
  const best = rankById(bestRankId);
  return h('ol', { class: 'rank-list', 'aria-label': '段位一覧' }, RANKS.filter((r) => r.id !== 'unranked').map((r) => {
    const got = best.min >= r.min && best.id !== 'unranked';
    return h('li', {
      class: ['rank-list__item', `rank-list__item--${r.group}`, got ? 'is-achieved' : ''].join(' '),
      dataset: { rankItem: r.id, achieved: got ? '1' : '0' },
    },
    renderRankBadge(r, { size: 'sm' }),
    h('span', { class: 'rank-list__name' }, r.label),
    h('span', { class: 'rank-list__req' }, `${requiredScore(r.id, courseId)}点${r.id === 'master' ? '以上' : ''}`),
    got ? h('span', { class: 'rank-list__got' }, '獲得済み') : null);
  }));
}

/**
 * @param {object} o { courses, data, selection, busyMessage, onChange(courseId), onStart(courseId), onBack }
 */
export function renderRankSetup(container, o) {
  let courseId = o.courses.some((c) => c.id === o.selection) ? o.selection : o.courses[0]?.id;
  const root = h('div', { class: 'rank-setup' });
  container.append(root);
  const render = () => {
    clearElement(root);
    const record = readRankRecord(o.data, courseId);
    const best = rankById(record.bestRank);
    const next = nextRank(record.bestScore, courseId);
    const avg = averageScore(record);
    root.append(
      h('div', { class: 'setup__top' },
        h('header', { class: 'topbar' },
          h('button', {
            type: 'button', class: 'btn btn--ghost btn--icon topbar__back', onClick: o.onBack, 'aria-label': 'タイトルへ戻る', dataset: { action: 'back', sfx: 'cancel' },
          }, '‹ もどる'),
          h('h1', { class: 'topbar__title' }, '🥋 段位認定 ', h('span', { class: 'rank-setup__en' }, 'RANK CHALLENGE')),
          h('span', { class: 'topbar__spacer' })),
        h('div', { class: 'setup__startbar' }, h('button', {
          type: 'button',
          class: 'btn btn--large btn--wide rank-start',
          disabled: Boolean(o.busyMessage) || !courseId,
          // 開始の音は、問題を用意できて始めるとき（app.js）に鳴らす
          dataset: { action: 'rank-start', sfx: 'none' },
          onClick: () => o.onStart(courseId),
        }, '🥋 チャレンジ開始！（2分間）'))),
      h('div', { class: 'setup__body rank-setup__body' },
        o.busyMessage ? h('p', { class: 'setup__warning', role: 'alert', dataset: { busy: '' } }, o.busyMessage) : null,
        h('section', { class: 'setup__group', 'aria-labelledby': 'rank-course' },
          h('div', { class: 'setup__head' }, h('h2', { class: 'setup__label', id: 'rank-course' }, '認定コース')),
          h('div', { class: 'rank-courses', role: 'radiogroup', 'aria-label': '認定コース' }, o.courses.map((c) => {
            const r = readRankRecord(o.data, c.id);
            return h('button', {
              type: 'button',
              role: 'radio',
              class: ['rank-course', courseId === c.id ? 'is-selected' : ''].join(' '),
              'aria-checked': String(courseId === c.id),
              dataset: { rankCourse: c.id, sfx: 'select' },
              onClick: () => { courseId = c.id; o.onChange?.(c.id); render(); },
            },
            h('span', { class: 'rank-course__icon', 'aria-hidden': 'true' }, c.icon),
            h('span', { class: 'rank-course__body' },
              h('span', { class: 'rank-course__name' }, c.name),
              h('span', { class: 'rank-course__desc' }, c.description),
              h('span', { class: 'rank-course__best' }, `最高認定段位：${rankById(r.bestRank).label}`)));
          }))),
        h('section', { class: 'rank-status', 'aria-label': 'これまでの記録', dataset: { rankStatus: courseId } },
          renderRankBadge(best, { size: 'lg' }),
          h('dl', { class: 'rank-status__list' },
            h('div', {}, h('dt', {}, '最高認定段位'), h('dd', { dataset: { bestRank: best.id } }, best.label)),
            h('div', {}, h('dt', {}, '最高得点'), h('dd', { dataset: { bestScore: String(record.bestScore) } }, `${record.bestScore}点`)),
            h('div', {}, h('dt', {}, '挑戦回数'), h('dd', {}, `${record.attempts}回`)),
            h('div', {}, h('dt', {}, '平均得点'), h('dd', {}, avg === null ? '―' : `${avg}点`)),
            h('div', { class: 'rank-status__next' }, h('dt', {}, '次の段位まで'), h('dd', {}, next
              ? `${next.rank.label}まで あと${next.remaining}点`
              : '最高段位「皆伝」を獲得！ 自己ベスト更新を目指そう！')))),
        rankRulesSummary(),
        h('section', { class: 'setup__group', 'aria-labelledby': 'rank-list-head' },
          h('div', { class: 'setup__head' }, h('h2', { class: 'setup__label', id: 'rank-list-head' }, '段位一覧（全16段階）'),
            h('p', { class: 'setup__note' }, `${RANK_GROUP_LABELS.kyu}：5級〜1級 ／ 段位：初段〜十段 ／ 最高位：皆伝`)),
          renderRankList(best.id, courseId))),
    );
  };
  render();
}
