/**
 * 学習記録画面（まとめ／得意・苦手／チャレンジ／段位認定／レッスン／学習履歴）。
 * 集計は records/statistics.js、苦手分析とおすすめ復習は records/review-recommend.js で行い、この画面は表示だけを行う。
 * 集計の対象は「小6以上」「中2以上」「すべて」で切り替えられる（「すべて」は記録の集計用で、学習コースではない）。
 * グラフは SVG・CSS で描く（外部のライブラリは使わない）。記録がないときは 0% ではなく「―」と表示する。
 */
import {
  DIFFICULTIES, LEARNING_CONTENTS, MODES, PLAY_MODE_LABELS,
} from '../config.js';
import { formatDuration, h, s as svg, clearElement } from '../utils/helpers.js';
import {
  ANALYSIS_MODES, categoryRows, difficultyRows, errorRows, overview, recentDays, recentGrowth, stepRows,
} from '../records/statistics.js';
import { ERROR_GROUPS } from '../records/error-groups.js';
import { challengeKey, nextTitle, titleForStreak } from '../challenge/challenge.js';
import { LESSON_STATUS_LABELS } from '../lessons/lesson-progress.js';
import { lessonCode } from './lesson-screen.js';
import { RANK_COURSES, nextRank, rankById } from '../rank/rank-config.js';
import {
  RANK_ERROR_KINDS, RANK_ERROR_LABELS, averageScore, readRankRecord,
} from '../rank/rank-records.js';
import { renderRankBadge } from './rank-badge.js';
import { renderRankList } from './rank-setup-screen.js';

export const RECORD_TABS = Object.freeze([
  { id: 'summary', label: 'まとめ' },
  { id: 'analysis', label: '得意・苦手' },
  { id: 'challenge', label: 'チャレンジ' },
  { id: 'rank', label: '段位認定' },
  { id: 'lessons', label: 'レッスン' },
  { id: 'history', label: '学習履歴' },
]);

const GRADE_FILTERS = [
  { id: 'elementary6', label: '小6以上' },
  { id: 'junior2', label: '中2以上' },
  { id: 'all', label: 'すべて' },
];

const pct = (v) => (v === null || v === undefined ? '―' : `${v}%`);

function bar(value, { label } = {}) {
  return h('span', { class: 'rec-bar', role: 'img', 'aria-label': label ?? (value === null ? '記録なし' : `${value}%`) },
    h('span', { class: 'rec-bar__fill', style: { width: `${value ?? 0}%` } }));
}

function emptyNote() {
  return h('div', { class: 'rec-empty' },
    h('p', {}, 'もう少し問題を解くと、得意なことや復習したいポイントが分かるようになるよ！'),
    h('p', {}, 'まずは3問トレーニングしてみよう！'));
}

function formatDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 直近7日の解答数の棒グラフ（SVG） */
function weekChart(days) {
  const W = 320;
  const H = 120;
  const max = Math.max(1, ...days.map((d) => d.questions));
  const bw = (W - 20) / days.length;
  const el = svg('svg', { class: 'rec-chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `直近7日の解答数：${days.map((d) => `${d.date.slice(5)} ${d.questions}問`).join('、')}` });
  days.forEach((d, i) => {
    const bh = Math.round((d.questions / max) * (H - 40));
    const x = 10 + i * bw + 6;
    el.append(svg('rect', {
      class: `rec-chart__bar${d.sessions ? ' is-on' : ''}`, x, y: H - 22 - bh, width: bw - 12, height: Math.max(bh, d.sessions ? 3 : 1), rx: 4,
    }));
    const t = svg('text', { class: 'rec-chart__label', x: x + (bw - 12) / 2, y: H - 6, 'text-anchor': 'middle' });
    t.textContent = `${Number(d.date.slice(8))}日`;
    el.append(t);
    if (d.questions) {
      const v = svg('text', { class: 'rec-chart__value', x: x + (bw - 12) / 2, y: H - 26 - bh, 'text-anchor': 'middle' });
      v.textContent = String(d.questions);
      el.append(v);
    }
  });
  return el;
}

/**
 * @param {object} o { data, grade, groupDefs, lessons（全レッスン）, titles, courses, saveMessage,
 *                     recommend(grade) → recommendReview の結果, onLesson(id), onTraining(training), onBack, initialTab }
 */
export function renderRecordsScreen(container, o) {
  const state = {
    tab: o.initialTab ?? 'summary', grade: o.grade, content: 'all', difficulty: 'all', type: 'all', chDifficulty: 1,
  };
  const body = h('div', { class: 'records__body' });
  const tabs = h('div', { class: 'records__tabs', role: 'tablist', 'aria-label': '学習記録' });
  const filter = h('div', { class: 'records__grade', role: 'group', 'aria-label': '集計の対象' });
  container.append(h('div', { class: 'records' },
    h('header', { class: 'topbar' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--icon topbar__back', onClick: o.onBack, 'aria-label': 'タイトルへ戻る', dataset: { action: 'back', sfx: 'cancel' } }, '‹ もどる'),
      h('h1', { class: 'topbar__title' }, '📊 学習記録'),
      h('span', { class: 'topbar__spacer' })),
    h('div', { class: 'records__head' }, tabs, filter),
    o.saveMessage ? h('p', { class: 'records__save-warning', role: 'alert' }, o.saveMessage) : null,
    body));

  const lessonsFor = (grade) => (grade === 'all' ? o.lessons : o.lessons.filter((l) => l.grades.includes(grade)));

  const render = () => {
    clearElement(tabs);
    for (const t of RECORD_TABS) {
      tabs.append(h('button', {
        type: 'button', role: 'tab', class: `records__tab${state.tab === t.id ? ' is-active' : ''}`, 'aria-selected': String(state.tab === t.id),
        dataset: { recordTab: t.id }, onClick: () => { state.tab = t.id; render(); },
      }, t.label));
    }
    clearElement(filter);
    for (const g of GRADE_FILTERS) {
      filter.append(h('button', {
        type: 'button', class: `btn btn--small ${state.grade === g.id ? 'btn--primary' : 'btn--secondary'}`, 'aria-pressed': String(state.grade === g.id),
        dataset: { recordGrade: g.id }, onClick: () => { state.grade = g.id; if (g.id === 'elementary6') state.content = 'all'; render(); },
      }, g.label));
    }
    clearElement(body);
    body.dataset.tab = state.tab;
    const view = { summary: summaryTab, analysis: analysisTab, challenge: challengeTab, rank: rankTab, lessons: lessonsTab, history: historyTab }[state.tab];
    body.append(...view());
  };

  // ---------------------------------------------------------------- まとめ
  function summaryTab() {
    const d = o.data;
    const ov = overview(d, state.grade);
    const lessons = lessonsFor(state.grade);
    const cleared = lessons.filter((l) => d.lessonProgress[l.id]?.status === 'cleared').length;
    const week = recentDays(d, 7);
    const month = recentDays(d, 30);
    const growth = recentGrowth(d, state.grade);
    const cell = (label, value, key) => h('div', { class: 'rec-stat', dataset: { stat: key } }, h('div', { class: 'rec-stat__label' }, label), h('div', { class: 'rec-stat__value' }, value));
    const has = ov.sessions > 0;
    const parts = [
      h('section', { class: 'rec-card' },
        h('h2', { class: 'rec-card__title' }, 'これまでの学習'),
        h('div', { class: 'rec-stats' },
          cell('学習した日', d.studyDays.length ? `${d.studyDays.length}日` : '―', 'days'),
          cell('プレイ回数', has ? `${ov.sessions}回` : '―', 'sessions'),
          cell('解答した問題', has ? `${ov.questions}問` : '―', 'questions'),
          cell('初回正解率', pct(ov.firstRate), 'first-rate'),
          cell('最終正解率', pct(ov.finalRate), 'final-rate'),
          cell('プレイ時間', has ? formatDuration(ov.elapsedMs) : '―', 'time'),
          cell('パーフェクト達成', `${ov.perfectCount}回`, 'perfect'),
          cell('レッスンクリア', `${cleared} / ${lessons.length}`, 'lessons')),
        h('p', { class: 'rec-note' }, '正解率は、トレーニングとパーフェクトチャレンジの記録です（復習とレッスンの確認問題は含みません）。プレイ時間は目安です。学習した日は、学習コースに関係なく数えます。')),
      h('section', { class: 'rec-card' },
        h('h2', { class: 'rec-card__title' }, '最近の学習'),
        weekChart(week.days),
        h('div', { class: 'rec-recent' },
          h('div', {}, h('strong', {}, '直近7日'), `　学習した日 ${week.studyDays}日・${week.questions}問・${week.sessions}回・初回正解率 ${pct(week.firstRate)}`),
          h('div', {}, h('strong', {}, '直近30日'), `　学習した日 ${month.studyDays}日・${month.questions}問・${month.sessions}回・初回正解率 ${pct(month.firstRate)}`)),
        growth ? h('p', { class: 'rec-growth', dataset: { growth: String(growth.diff) } },
          `最近${growth.n}問の初回正解率は${growth.recentRate}%。その前の${growth.n}問${growth.diff > 0 ? `より${growth.diff}ポイントアップ！` : growth.diff < 0 ? `は${growth.previousRate}%でした。難しい問題に挑戦したのかもしれないね。` : 'と同じだね。'}`)
          : null,
        growth ? h('p', { class: 'rec-note' }, '記録の上での変化です（解いた問題の難易度やカテゴリによって変わります）。') : null),
    ];
    if (!has) parts.push(emptyNote());
    return parts;
  }

  // ---------------------------------------------------------------- 得意・苦手
  function analysisTab() {
    const d = o.data;
    const f = {
      grade: state.grade, content: state.content, difficulty: state.difficulty, type: state.type,
    };
    const filterRow = (label, key, options) => h('div', { class: 'rec-filter' },
      h('span', { class: 'rec-filter__label' }, label),
      h('div', { class: 'rec-filter__options' }, options.map(([id, text]) => h('button', {
        type: 'button', class: `btn btn--small ${state[key] === id ? 'btn--primary' : 'btn--secondary'}`, 'aria-pressed': String(state[key] === id),
        dataset: { recordFilter: `${key}:${id}` }, onClick: () => { state[key] = id; render(); },
      }, text))));
    const contents = [['all', 'すべて'], ['counting', LEARNING_CONTENTS.counting.label]];
    if (state.grade !== 'elementary6') contents.push(['probability', LEARNING_CONTENTS.probability.label]);
    const cats = categoryRows(d, o.groupDefs, f);
    const diffs = difficultyRows(d, f);
    const steps = stepRows(d, { grade: state.grade });
    const errors = errorRows(d, { grade: state.grade });
    const soft = errors.find((e) => e.group === 'not-reduced');
    const hard = errors.filter((e) => e.group !== 'not-reduced');
    const points = hard.filter((e) => e.questions >= 3).slice(0, 3);
    const rec = o.recommend(state.grade);
    const total = cats.reduce((s, c) => s + c.q, 0);
    return [
      h('section', { class: 'rec-card' },
        h('h2', { class: 'rec-card__title' }, 'カテゴリ別'),
        h('div', { class: 'rec-filters' },
          filterRow('学習内容', 'content', contents),
          filterRow('難易度', 'difficulty', [['all', 'すべて'], ...Object.values(DIFFICULTIES).map((x) => [x.id, x.stars])]),
          filterRow('出題形式', 'type', [['all', 'すべて'], ['tree', MODES.tree.short], ['table', MODES.table.short]])),
        total === 0 ? emptyNote() : h('div', { class: 'rec-table-wrap' }, h('table', { class: 'rec-table' },
          h('thead', {}, h('tr', {}, ...['カテゴリ', '出題', '初回正解率', '目安', '最終', 'ヒント', '解説確認'].map((x) => h('th', { scope: 'col' }, x)))),
          h('tbody', {}, cats.map((c) => h('tr', { dataset: { category: c.id, mastery: c.mastery.id } },
            h('th', { scope: 'row' }, `${c.icon ?? ''} ${c.label}`),
            h('td', {}, c.q ? `${c.q}問` : '―'),
            h('td', { class: 'rec-table__rate' }, h('span', {}, pct(c.firstRate)), bar(c.firstRate)),
            h('td', {}, h('span', { class: `rec-mastery is-${c.mastery.id}` }, c.mastery.label)),
            h('td', {}, pct(c.finalRate)),
            h('td', {}, c.q ? `${c.hint}問` : '―'),
            h('td', {}, c.q ? `${c.solution}問` : '―')))))),
        h('p', { class: 'rec-note' }, '5問以上解いたカテゴリで「得意・順調・練習しよう・復習しよう」の目安を出します。難易度がちがう記録は、そのまま比べられないことがあります。')),
      h('section', { class: 'rec-card' },
        h('h2', { class: 'rec-card__title' }, '難易度別'),
        h('div', { class: 'rec-bars' }, diffs.map((r) => h('div', { class: 'rec-bars__row', dataset: { difficulty: String(r.difficulty) } },
          h('span', { class: 'rec-bars__label' }, `${DIFFICULTIES[r.difficulty].stars} ${DIFFICULTIES[r.difficulty].label}`),
          bar(r.firstRate),
          h('span', { class: 'rec-bars__value' }, r.q ? `${r.firstRate}%（${r.q}問）` : '―'))))),
      h('section', { class: 'rec-card' },
        h('h2', { class: 'rec-card__title' }, '学習ステップ別'),
        h('div', { class: 'rec-bars' }, steps.map((r) => h('div', { class: 'rec-bars__row', dataset: { step: r.id } },
          h('span', { class: `rec-bars__label phase-badge phase-badge--${r.id}` }, r.label),
          bar(r.firstRate),
          h('span', { class: 'rec-bars__value' }, r.n ? `${r.firstRate}%（${r.n}回・誤答 ${r.wrong}回・ヒント ${r.hint}回）` : '―'))))),
      h('section', { class: 'rec-card' },
        h('h2', { class: 'rec-card__title' }, '気をつけたいポイント'),
        points.length ? h('ul', { class: 'rec-points' }, points.map((p) => h('li', { dataset: { errorGroup: p.group } },
          h('strong', {}, ERROR_GROUPS[p.group]?.label ?? 'その他の誤り'), `（${p.questions}問）`,
          h('div', { class: 'rec-points__advice' }, ERROR_GROUPS[p.group]?.advice ?? '')))) : h('p', { class: 'rec-note' }, '同じ種類のまちがいが3問以上あると、ここに表示します。'),
        soft ? h('p', { class: 'rec-soft', dataset: { errorGroup: 'not-reduced' } }, `確率の計算はできています。最後の約分にも注意しよう！（約分不足 ${soft.questions}問）`) : null,
        hard.length ? h('details', { class: 'rec-details' }, h('summary', {}, 'まちがいの種類をすべて見る'),
          h('ul', {}, hard.map((e) => h('li', {}, `${ERROR_GROUPS[e.group]?.label ?? 'その他の誤り'}：${e.questions}問（${e.occurrences}回）`)))) : null),
      reviewCard(rec),
    ];
  }

  function reviewCard(rec) {
    if (!rec.enough) {
      return h('section', { class: 'rec-card', dataset: { review: 'none' } }, h('h2', { class: 'rec-card__title' }, 'おすすめの復習'), emptyNote());
    }
    const lessonById = new Map(o.lessons.map((l) => [l.id, l]));
    return h('section', { class: 'rec-card', dataset: { review: 'ready' } },
      h('h2', { class: 'rec-card__title' }, 'おすすめの復習'),
      rec.categories.length ? h('p', {}, `復習したいカテゴリ：${rec.categories.map((c) => `${c.icon ?? ''}${c.label}（${c.firstRate}%）`).join('、')}`) : null,
      rec.lessons.length ? h('div', { class: 'rec-actions' }, rec.lessons.slice(0, 3).map((id) => h('button', {
        type: 'button', class: 'btn btn--secondary', dataset: { recommendLesson: id }, onClick: () => o.onLesson(id),
      }, `📘 ${lessonCode(lessonById.get(id))} ${lessonById.get(id).title}`))) : null,
      rec.training ? h('button', {
        type: 'button', class: 'btn btn--primary btn--wide', dataset: { action: 'review-training' }, onClick: () => o.onTraining(rec.training),
      }, `▶ ${rec.training.category.label}を3問トレーニング`) : null,
      h('p', { class: 'rec-note' }, 'おすすめは記録の上での目安です。設定画面で内容を確かめてから始めよう。'));
  }

  // ---------------------------------------------------------------- チャレンジ・称号
  function challengeTab() {
    const grades = state.grade === 'all' ? ['elementary6', 'junior2'] : [state.grade];
    const diff = state.chDifficulty;
    const rows = [];
    for (const g of grades) {
      for (const c of o.courses.filter((x) => x.grades.includes(g))) {
        const r = o.data.challengeRecords[challengeKey(g, c.id, diff)];
        rows.push({ grade: g, course: c, record: r });
      }
    }
    const titleOwners = new Map(o.titles.map((t) => [t.id, []]));
    for (const [key, r] of Object.entries(o.data.challengeRecords)) {
      const [g, courseId, d] = key.split(':');
      if (!grades.includes(g) || Number(d) !== diff) continue;
      const course = o.courses.find((c) => c.id === courseId);
      for (const id of r.unlockedTitles) titleOwners.get(id)?.push(course?.name ?? courseId);
    }
    const gradeLabel = (g) => GRADE_FILTERS.find((x) => x.id === g).label;
    return [
      h('div', { class: 'rec-filter' }, h('span', { class: 'rec-filter__label' }, '難易度'),
        h('div', { class: 'rec-filter__options' }, Object.values(DIFFICULTIES).map((x) => h('button', {
          type: 'button', class: `btn btn--small ${diff === x.id ? 'btn--primary' : 'btn--secondary'}`, 'aria-pressed': String(diff === x.id),
          dataset: { chDifficulty: String(x.id) }, onClick: () => { state.chDifficulty = x.id; render(); },
        }, `${x.stars} ${x.label}`)))),
      h('section', { class: 'rec-card' },
        h('h2', { class: 'rec-card__title' }, 'パーフェクトチャレンジの記録'),
        h('div', { class: 'rec-ch-list' }, rows.map(({ grade, course, record }) => {
          const best = record ? titleForStreak(o.titles, record.bestStreak) : null;
          const next = nextTitle(o.titles, record?.bestStreak ?? 0);
          return h('div', { class: 'rec-ch', dataset: { challengeKey: challengeKey(grade, course.id, diff) } },
            h('div', { class: 'rec-ch__name' }, `${course.icon} ${course.name}`, grades.length > 1 ? h('span', { class: 'rec-ch__grade' }, gradeLabel(grade)) : null),
            record?.attempts ? h('div', { class: 'rec-ch__nums' },
              h('span', {}, `連続 ${record.currentStreak}回`),
              h('span', {}, `最高 ${record.bestStreak}回`),
              h('span', {}, `パーフェクト ${record.perfectCount}回`),
              h('span', {}, `達成率 ${Math.round((record.perfectCount / record.attempts) * 100)}%（${record.attempts}回中）`))
              : h('div', { class: 'rec-ch__nums is-empty' }, 'まだ挑戦していないよ'),
            h('div', { class: 'rec-ch__title' }, best ? `${best.icon} ${best.name}` : '称号なし',
              next ? h('span', { class: 'rec-ch__next' }, `　次：${next.name}（${next.streak}回連続）`) : h('span', { class: 'rec-ch__next' }, '　最高の称号！')));
        }))),
      h('section', { class: 'rec-card' },
        h('h2', { class: 'rec-card__title' }, `称号一覧（${DIFFICULTIES[diff].stars} ${DIFFICULTIES[diff].label}）`),
        h('ul', { class: 'rec-titles' }, o.titles.map((t) => {
          const owners = titleOwners.get(t.id);
          return h('li', { class: `rec-title${owners.length ? ' is-owned' : ''}`, dataset: { title: t.id, owned: String(owners.length > 0) } },
            h('span', { class: 'rec-title__icon', 'aria-hidden': 'true' }, t.icon),
            h('span', { class: 'rec-title__name' }, t.name),
            h('span', { class: 'rec-title__need' }, `${t.streak}回連続`),
            owners.length ? h('span', { class: 'rec-title__owners' }, owners.join('・')) : null);
        })),
        h('p', { class: 'rec-note' }, '称号は、チャレンジコース・難易度ごとに獲得します。一度獲得した称号は、失敗しても失いません。')),
    ];
  }

  // ---------------------------------------------------------------- 段位認定
  function rankTab() {
    // 場合の数検定は小6・中2で同じ記録。確率検定は中2のみ
    const courses = RANK_COURSES.filter((c) => state.grade === 'all' || c.grades.includes(state.grade));
    const history = o.data.recentSessions.filter((x) => x.playMode === 'rank' && courses.some((c) => c.id === x.rankCourse)).slice(0, 10);
    const cards = courses.map((c) => {
      const r = readRankRecord(o.data, c.id);
      const best = rankById(r.bestRank);
      const next = nextRank(r.bestScore, c.id);
      const avg = averageScore(r);
      const errors = RANK_ERROR_KINDS.filter((k) => (r.errorKinds?.[k] ?? 0) > 0);
      return h('section', { class: 'rec-card rec-rank__card', dataset: { recRank: c.id } },
        renderRankBadge(best, { size: 'md' }),
        h('div', {},
          h('h3', {}, `${c.icon} ${c.name}`),
          r.attempts ? h('dl', {},
            h('div', {}, h('dt', {}, '最高認定段位'), h('dd', { dataset: { bestRank: best.id } }, best.label)),
            h('div', {}, h('dt', {}, '最高得点'), h('dd', {}, `${r.bestScore}点`)),
            h('div', {}, h('dt', {}, '挑戦回数'), h('dd', {}, `${r.attempts}回（完了${r.completedAttempts}・途中終了${r.abandonedAttempts}）`)),
            h('div', {}, h('dt', {}, '平均得点'), h('dd', {}, avg === null ? '―' : `${avg}点`)),
            h('div', {}, h('dt', {}, '累計正解数'), h('dd', {}, `${r.totalCorrect}問（${r.totalScore ?? 0}点）`)),
            h('div', {}, h('dt', {}, 'プレイ時間'), h('dd', {}, formatDuration(r.totalPlayTime * 1000))),
            h('div', {}, h('dt', {}, '次の段位まで'), h('dd', {}, next ? `${next.rank.label}まで あと${next.remaining}点` : '皆伝 獲得済み！')))
            : h('p', { class: 'rec-ch__nums is-empty' }, 'まだ挑戦していないよ（未認定）'),
          errors.length ? h('div', {},
            h('p', { class: 'rec-note' }, 'まちがいの内訳（選んだ図・入力から分かる目安です）'),
            h('ul', { class: 'rec-rank__errors' }, errors.map((k) => h('li', { dataset: { rankError: k } }, `${RANK_ERROR_LABELS[k]}：${r.errorKinds[k]}回`))))
            : null,
          h('details', {}, h('summary', {}, '段位一覧'), renderRankList(best.id, c.id))));
    });
    return [
      h('div', { class: 'rec-rank__courses' }, cards),
      h('section', { class: 'rec-card' },
        h('h2', { class: 'rec-card__title' }, '段位認定の履歴'),
        history.length
          ? h('ul', { class: 'rec-history' }, history.map((x) => h('li', { class: 'rec-history__item is-rank', dataset: { history: 'rank' } },
            h('span', { class: 'rec-history__date' }, formatDateTime(x.at)),
            h('span', { class: 'rec-history__what' }, rankHistoryText(x)))))
          : h('p', {}, 'まだ段位認定の記録がないよ。'),
        h('p', { class: 'rec-note' }, '段位認定の結果は、プレイ回数・解答した問題・プレイ時間・学習した日に含めます。初回正解率や得意・苦手の分析には含めません。途中で終了したプレイは認定されません。')),
    ];
  }

  // ---------------------------------------------------------------- レッスン
  function lessonsTab() {
    const lessons = lessonsFor(state.grade);
    const progress = o.data.lessonProgress;
    const cleared = lessons.filter((l) => progress[l.id]?.status === 'cleared').length;
    return [h('section', { class: 'rec-card' },
      h('h2', { class: 'rec-card__title' }, `レッスンのクリア状況 ${cleared} / ${lessons.length}`),
      h('ul', { class: 'rec-lessons' }, lessons.map((l) => {
        const p = progress[l.id];
        const status = p?.status ?? 'not-started';
        return h('li', { class: `rec-lesson is-${status}`, dataset: { lesson: l.id, status } },
          h('span', { class: 'rec-lesson__code' }, lessonCode(l)),
          h('span', { class: 'rec-lesson__title' }, l.title),
          h('span', { class: `rec-lesson__status is-${status}` }, `${status === 'cleared' ? '✓ ' : ''}${LESSON_STATUS_LABELS[status]}`),
          p ? h('span', { class: 'rec-lesson__count' }, `受講 ${p.completedCount}回・クリア ${p.clearedCount}回`) : null);
      })))];
  }

  // ---------------------------------------------------------------- 学習履歴
  function historyTab() {
    const list = o.data.recentSessions.filter((x) => state.grade === 'all' || x.grade === state.grade);
    if (!list.length) return [h('section', { class: 'rec-card' }, h('p', {}, 'まだ学習履歴がないよ。'))];
    return [h('section', { class: 'rec-card' },
      h('h2', { class: 'rec-card__title' }, `最近の学習（${list.length}件）`),
      h('ul', { class: 'rec-history' }, list.map((x) => h('li', { class: `rec-history__item is-${x.playMode}`, dataset: { history: x.playMode } },
        h('span', { class: 'rec-history__date' }, formatDateTime(x.at)),
        h('span', { class: 'rec-history__mode' }, PLAY_MODE_LABELS[x.playMode] ?? ''),
        h('span', { class: 'rec-history__what' }, x.playMode === 'rank'
          ? rankHistoryText(x)
          : x.playMode === 'lesson'
          ? x.label ?? x.lessonId
          : [x.label, LEARNING_CONTENTS[x.learningContent]?.label, x.difficulty ? DIFFICULTIES[x.difficulty]?.stars : null].filter(Boolean).join('・')),
        x.playMode === 'rank'
          ? h('span', { class: 'rec-history__score' }, `解答 ${x.questionCount}問`)
          : x.playMode === 'lesson'
          ? h('span', { class: 'rec-history__score' }, x.questionCount ? `確認問題 ${x.firstTryCount}/${x.questionCount}問` : '')
          : h('span', { class: 'rec-history__score' }, `初回正解 ${x.firstTryCount}/${x.questionCount}問`),
        h('span', { class: 'rec-history__time' }, formatDuration(x.elapsedMs ?? 0)),
        x.notes?.length && x.playMode !== 'rank' ? h('span', { class: 'rec-history__notes' }, x.notes.join('・')) : null))),
      h('p', { class: 'rec-note' }, '学習履歴は最近の100件まで残します。古い履歴を消しても、累計の記録は消えません。'))];
  }

  render();
  return { render, state };
}

/** 段位認定の履歴の1行（例：🥋 段位認定・確率検定 得点：40点 ／ 今回の段位：三段 NEW RECORD!） */
export function rankHistoryText(x) {
  const course = RANK_COURSES.find((c) => c.id === x.rankCourse);
  const notes = (x.notes ?? []).filter((n) => n === 'NEW RECORD!');
  return `🥋 段位認定・${course?.name ?? ''} 得点：${x.score ?? 0}点 ／ 今回の段位：${rankById(x.rankId).label}${notes.length ? ` ${notes.join(' ')}` : ''}`;
}

export { ANALYSIS_MODES };
