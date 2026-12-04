/**
 * 段位認定の結果画面と、間違えた問題の確認（3つの図・正しい図・選んだ図・誤った図が表すもの・答え・解説）。
 * 確認から「時間制限なしでもう一度解く」ができる（記録には反映しない）。
 */
import { h, clearElement } from '../utils/helpers.js';
import { renderQuestionText } from '../utils/question-text.js';
import { sfx } from '../audio/sound-manager.js';
import { nextRank, rankById, levelInfo, rankCourse } from '../rank/rank-config.js';
import { RANK_RESULT, RANK_RESULT_LABELS, RANK_RESULT_MARKS } from '../rank/rank-session.js';
import { renderRankBadge } from './rank-badge.js';
import { createOptionFigure, renderUniform } from './rank-figure.js';
import { buildExplanation } from './explanation-view.js';
import { renderFraction } from './fraction-view.js';

const FORMAT_LABELS = { tree: '樹形図', table: '表' };

const OVERTIME_TEXT = {
  cleared: 'ロスタイムで正解！',
  timeout: 'ロスタイム：時間切れ',
  passed: 'ロスタイム：パス',
};

/** 確認が必要な問題（誤答・パス・時間切れがあった問題） */
export function reviewTargets(results) {
  return results.filter((r) => r.status === RANK_RESULT.PASS || r.status === RANK_RESULT.TIMEOUT || r.wrongChoices + r.wrongAnswers + (r.softErrors ?? 0) > 0);
}

function answerText(q) {
  if (q.answer.type === 'integer') return `${q.answer.value}${q.countUnit}`;
  return q.answer.denominator === 1 ? String(q.answer.numerator) : `${q.answer.numerator}/${q.answer.denominator}`;
}

function inputText(input) {
  if (input === null || input === undefined) return '';
  if (typeof input === 'string') return input;
  if (input.mode === 'integer') return input.integer;
  return `${input.numerator}/${input.denominator}`;
}

/**
 * @param {HTMLElement} container
 * @param {object} o
 *   session, summary（summarizeRank）, outcome（recordRankResult の返り値。記録しないときは null）, developer
 *   onRetry, onCourses, onRecords, onTitle, onReplay(question)
 *   screens（ScreenManager。確認のモーダル）
 */
export function renderRankResult(container, o) {
  const { summary, outcome } = o;
  const course = rankCourse(summary.course);
  const rank = summary.rank;
  const results = o.session.questionResults;
  const targets = reviewTargets(results);
  const isMaster = rank.id === 'master';
  const record = outcome?.record ?? null;
  const bestRank = record ? rankById(record.bestRank) : rank;
  const next = nextRank(record ? record.bestScore : summary.score, summary.course);

  const messages = [];
  if (summary.score === 0) messages.push(h('p', { class: 'rank-result__msg' }, 'まずは図を1つ見きわめて9級（5点）を目指そう！'));
  if (outcome?.newRecord) messages.push(h('p', { class: 'rank-result__new', dataset: { newRecord: '' } }, 'NEW RECORD!'));
  if (outcome?.rankUp) {
    const prev = rankById(outcome.previousRank);
    const now = rankById(record.bestRank);
    messages.push(h('p', { class: 'rank-result__up', dataset: { rankUp: now.id } },
      prev.id === 'unranked' ? '' : `${prev.label} → ${now.label}　`,
      h('strong', {}, `${now.label}認定おめでとう！`)));
    if (now.id === 'master') {
      messages.push(h('p', { class: 'rank-result__master', dataset: { masterCelebration: '' } }, '👑 最高段位「皆伝」に到達！ すばらしい！ これからは自己ベストの更新を目指そう！'));
    }
  }

  const list = h('ol', { class: 'rank-qlist', 'aria-label': '問題ごとの結果' }, results.map((r) => h('li', {
    class: `rank-qlist__item is-${r.status}`, dataset: { resultStatus: r.status },
  },
  h('span', { class: 'rank-qlist__mark', 'aria-hidden': 'true' }, RANK_RESULT_MARKS[r.status]),
  h('span', { class: 'rank-qlist__no' }, `第${r.index + 1}問`),
  h('span', { class: 'rank-qlist__meta' }, `${levelInfo(r.level).label}・${FORMAT_LABELS[r.question.format]}`),
  h('span', { class: 'rank-qlist__label' }, RANK_RESULT_LABELS[r.status]),
  h('span', { class: 'rank-qlist__points', dataset: { resultPoints: String(r.points ?? 0) } }, `+${r.points ?? 0}点`),
  r.wrongChoices + r.wrongAnswers > 0 ? h('span', { class: 'rank-qlist__err' }, `図の選びまちがい${r.wrongChoices}・答えのまちがい${r.wrongAnswers}`) : null)));

  const stat = (label, value, data) => h('div', { class: 'rank-result__stat' }, h('dt', {}, label), h('dd', data ? { dataset: data } : {}, value));
  const root = h('div', { class: ['rank-result', isMaster ? 'is-master' : ''].join(' '), dataset: { rankResult: summary.course } },
    h('header', { class: 'topbar' },
      h('h1', { class: 'topbar__title', 'data-autofocus': '' }, `🥋 段位認定・${course?.name ?? ''} 結果`)),
    h('div', { class: 'rank-result__body' },
      o.developer ? h('p', { class: 'setup__warning' }, '開発者確認のプレイです。記録には反映されません。') : null,
      h('section', { class: 'rank-result__hero', 'aria-label': '今回の認定' },
        renderRankBadge(rank, { size: 'lg' }),
        h('div', { class: 'rank-result__hero-text' },
          h('p', { class: 'rank-result__label' }, '今回の段位'),
          h('p', { class: 'rank-result__rank', dataset: { resultRank: rank.id } }, rank.label),
          h('p', { class: 'rank-result__score' }, '得点 ', h('strong', { dataset: { resultScore: String(summary.score) } }, String(summary.score)), ' 点'),
          h('p', { class: 'rank-result__sub' }, `正解した問題 ${summary.correct ?? summary.answered}問`),
          ...messages)),
      h('dl', { class: 'rank-result__stats' },
        record ? stat('これまでの最高', `${outcome.previousBest}点`) : null,
        record ? stat('最高認定段位', bestRank.label, { bestRank: bestRank.id }) : null,
        record ? stat('最高得点', `${record.bestScore}点`) : null,
        stat('図の選びまちがい', `${summary.wrongChoices}回`),
        stat('答えのまちがい', `${summary.wrongAnswers}回`),
        stat('パス', `${summary.passes}回`),
        stat('約分の注意', `${summary.softErrors}回`),
        stat('ロスタイム', summary.overtimeUsed ? (OVERTIME_TEXT[summary.overtimeResult] ?? 'あり') : 'なし'),
        stat('次の段位まで', next ? `${next.rank.label}まで あと${next.remaining}点` : '最高段位「皆伝」獲得済み！')),
      h('section', { class: 'rank-result__list' },
        h('h2', { class: 'setup__label' }, '問題ごとの結果'),
        h('p', { class: 'setup__note' }, '◎ 誤答なしで正解 ／ ○ 誤答後に正解 ／ ― パス ／ △ 時間切れ'),
        results.length ? list : h('p', { class: 'setup__note' }, '解いた問題はありません。'))),
    h('div', { class: 'rank-result__actions' },
      h('button', {
        type: 'button', class: 'btn btn--primary btn--large', dataset: { action: 'rank-retry', sfx: 'none' }, onClick: o.onRetry,
      }, 'もう一度チャレンジ'),
      h('button', {
        type: 'button',
        class: 'btn btn--secondary',
        disabled: targets.length === 0,
        dataset: { action: 'rank-review' },
        onClick: () => openRankReview(o.screens, targets, { onReplay: o.onReplay }),
      }, targets.length ? `間違えた問題を確認する（${targets.length}問）` : '間違えた問題はありません'),
      h('button', {
        type: 'button', class: 'btn btn--secondary', dataset: { action: 'rank-courses', sfx: 'cancel' }, onClick: o.onCourses,
      }, '段位認定一覧へ戻る'),
      o.onRecords ? h('button', {
        type: 'button', class: 'btn btn--secondary', dataset: { action: 'rank-records' }, onClick: o.onRecords,
      }, '学習記録を見る') : null,
      h('button', {
        type: 'button', class: 'btn btn--ghost', dataset: { action: 'rank-title', sfx: 'cancel' }, onClick: o.onTitle,
      }, 'タイトルへ戻る')));
  container.append(root);

  // 演出の音（1つだけ）：皆伝到達 ＞ 段位アップ ＞ 自己ベスト（確認から戻ったとき（quiet）は鳴らさない）
  if (o.quiet) return root;
  if (outcome?.rankUp && record.bestRank === 'master') sfx('master');
  else if (outcome?.rankUp) sfx('rankUp');
  else if (outcome?.newRecord) sfx('newRecord');
  return root;
}

/** 1問の確認の中身 */
export function buildRankReview(result, o = {}) {
  const q = result.question;
  const figures = [];
  const wrapper = h('div', { class: 'rank-review', dataset: { reviewQuestion: q.id } });
  wrapper.append(
    h('div', { class: 'rank-review__head' },
      h('span', { class: 'rank-review__status' }, `${RANK_RESULT_MARKS[result.status]} ${RANK_RESULT_LABELS[result.status]}`),
      h('span', { class: 'rank-review__meta' }, `${levelInfo(result.level).label}・${FORMAT_LABELS[q.format]}`)),
    h('p', { class: 'rank-review__question' }, renderQuestionText(q.question)),
    q.instruction ? h('p', { class: 'rank-review__instruction' }, q.instruction) : null,
  );
  const cards = h('div', { class: 'rank-review__options' });
  for (const opt of q.options) {
    const viewport = h('div', { class: 'rank-option__viewport' });
    const chosen = result.wrongOptionIds.includes(opt.id);
    cards.append(h('article', {
      class: ['rank-option', 'rank-option--review', opt.isCorrect ? 'is-answer' : '', chosen ? 'is-chosen' : ''].join(' '),
      dataset: { reviewOption: opt.id, correct: opt.isCorrect ? '1' : '0' },
    },
    h('div', { class: 'rank-option__head' },
      h('span', { class: 'rank-option__id' }, opt.id),
      opt.isCorrect ? h('span', { class: 'rank-option__tag rank-option__tag--answer' }, '○ 正しい図') : null,
      chosen ? h('span', { class: 'rank-option__tag rank-option__tag--chosen' }, 'あなたが選んだ図') : null),
    viewport,
    h('p', { class: 'rank-option__reason' }, opt.isCorrect ? `問題に合う整理のしかた（${opt.count}通り）` : opt.reason)));
    figures.push({ viewport, opt });
  }
  wrapper.append(cards);
  if (result.wrongInputs.length) {
    wrapper.append(h('p', { class: 'rank-review__inputs' }, `入力した答え：${result.wrongInputs.map((w) => inputText(w.input)).join('、')}`));
  }
  wrapper.append(h('p', { class: 'rank-review__answer' }, '答え：',
    q.answer.type === 'fraction' && q.answer.denominator !== 1
      ? renderFraction({ numerator: q.answer.numerator, denominator: q.answer.denominator }, { size: 'sm' })
      : h('strong', {}, answerText(q))));
  wrapper.append(h('details', { class: 'rank-review__explain', open: true }, h('summary', {}, '解説'), buildExplanation(q.base)));
  if (o.onReplay) {
    wrapper.append(h('button', {
      type: 'button',
      class: 'btn btn--primary rank-review__replay',
      dataset: { action: 'rank-replay' },
      onClick: () => o.onReplay(q),
    }, '時間制限なしでもう一度解く（記録には反映されません）'));
  }
  // 図は要素がページに入ってから描く
  wrapper.drawFigures = () => {
    renderUniform(figures.map((f) => createOptionFigure(f.viewport, q.base, f.opt, { ariaLabel: `選択肢 ${f.opt.id} の図` })));
  };
  return wrapper;
}

/** 間違えた問題の確認（前・次で切り替え） */
export function openRankReview(screens, targets, o = {}) {
  if (!targets.length) return null;
  let index = 0;
  const body = h('div', { class: 'rank-review__wrap' });
  const counter = h('span', { class: 'rank-review__counter' });
  const prev = h('button', {
    type: 'button', class: 'btn btn--secondary btn--small', dataset: { action: 'review-prev', sfx: 'page' }, onClick: () => go(-1),
  }, '‹ 前へ');
  const next = h('button', {
    type: 'button', class: 'btn btn--secondary btn--small', dataset: { action: 'review-next', sfx: 'page' }, onClick: () => go(1),
  }, '次へ ›');
  let modal = null;
  const draw = () => {
    clearElement(body);
    const view = buildRankReview(targets[index], {
      onReplay: o.onReplay ? (q) => { modal?.close('replay'); o.onReplay(q); } : null,
    });
    body.append(view);
    counter.textContent = `${index + 1} / ${targets.length}（第${targets[index].index + 1}問）`;
    prev.disabled = index === 0;
    next.disabled = index === targets.length - 1;
    view.drawFigures();
  };
  const go = (d) => {
    index = Math.max(0, Math.min(targets.length - 1, index + d));
    draw();
  };
  modal = screens.openModal({
    title: '間違えた問題の確認',
    className: 'modal--wide modal--rank-review',
    body,
    headerContent: h('div', { class: 'rank-review__nav' }, prev, counter, next),
    actionsInHeader: true,
    actions: [{
      label: 'とじる', variant: 'primary', sfx: 'cancel', id: 'close', onClick: (close) => close(),
    }],
  });
  draw();
  return modal;
}


