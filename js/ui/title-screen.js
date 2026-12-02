/**
 * タイトル画面。学習コース（小学6年生以上／中学2年生以上）の選択・レッスン・トレーニング・あそびかた。
 * 小学6年生以上を選んでいるときは、副題を「場合の数」にし、「もとめる！」を表示しない。
 * レッスン（考え方を基本から学ぶ）とトレーニング（問題に挑戦する）は同じ大きさの主要ボタン、
 * あそびかた（アプリの操作方法）は補助的なボタンにする。レッスンを受けなくてもトレーニングはできる。
 */
import { APP_INFO, TITLE_COURSES } from '../config.js';
import { h, s } from '../utils/helpers.js';

/** 樹形図とマス目をモチーフにした簡易ロゴ */
export function buildLogo() {
  const svg = s('svg', { class: 'logo', viewBox: '0 0 220 120', role: 'img', 'aria-label': 'パターン・ビルダーのロゴ' });
  const edges = [
    [22, 60, 60, 26], [22, 60, 60, 60], [22, 60, 60, 94],
    [84, 26, 118, 12], [84, 26, 118, 40], [84, 60, 118, 60], [84, 94, 118, 82], [84, 94, 118, 106],
  ];
  for (const [x1, y1, x2, y2] of edges) svg.append(s('line', { class: 'logo__edge', x1, y1, x2, y2 }));
  svg.append(s('circle', { class: 'logo__root', cx: 18, cy: 60, r: 8 }));
  const box = (x, y, cls, label) => {
    const g = s('g', { class: `logo__node ${cls}`, transform: `translate(${x} ${y})` });
    g.append(s('rect', { x: -12, y: -11, width: 24, height: 22, rx: 6 }));
    if (label) g.append(s('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', y: 1 }, label));
    return g;
  };
  svg.append(box(72, 26, 'is-a', 'A'), box(72, 60, 'is-b', 'B'), box(72, 94, 'is-c', 'C'));
  svg.append(box(130, 12, 'is-b small'), box(130, 40, 'is-c small'), box(130, 60, 'is-a small'),
    box(130, 82, 'is-a small'), box(130, 106, 'is-b small'));
  // マス目（表）
  const grid = s('g', { class: 'logo__grid', transform: 'translate(158 34)' });
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      grid.append(s('rect', {
        class: (r === 0 && c === 2) || (r === 1 && c === 1) || (r === 2 && c === 0) ? 'is-on' : '',
        x: c * 18, y: r * 18, width: 16, height: 16, rx: 3,
      }));
    }
  }
  svg.append(grid);
  return svg;
}

export function renderTitleScreen(container, {
  onTraining, onHelp, onLessons, lessonsAvailable = true, warning, grade = 'elementary6', onGrade,
}) {
  const course = TITLE_COURSES.find((c) => c.id === grade) ?? TITLE_COURSES[0];
  container.append(
    h('div', { class: 'title' },
      h('div', { class: 'title__hero' },
        buildLogo(),
        h('h1', { class: 'title__name', 'data-autofocus': '' }, APP_INFO.name),
        h('p', { class: 'title__subtitle' }, `～ ${course.subtitle} ～`),
        h('p', { class: 'title__english', 'aria-label': APP_INFO.english }, APP_INFO.english.split('').join(' ').replace(/ {3}/g, '　')),
        h('p', { class: 'title__catch' },
          course.steps.map((t, i) => h('span', { class: `title__catch-word is-${i + 1}` }, t)))),
      warning ? h('p', { class: 'title__warning', role: 'alert' }, warning) : null,
      h('div', { class: 'title__menu' },
        // 学習コース（トレーニング設定ではなく、タイトル画面で選ぶ）
        h('div', { class: 'title__courses', role: 'group', 'aria-label': '学習コース' },
          TITLE_COURSES.map((c) => h('button', {
            type: 'button',
            class: ['title__course', c.id === course.id ? 'is-selected' : ''].join(' '),
            'aria-pressed': String(c.id === course.id),
            dataset: { course: c.id },
            onClick: () => { if (c.id !== course.id) onGrade?.(c.id); },
          }, c.label))),
        h('div', { class: 'title__main-menu' },
          h('button', {
            type: 'button', class: 'menu-card menu-card--lesson', onClick: onLessons, dataset: { action: 'lessons' }, disabled: !lessonsAvailable,
          },
          h('span', { class: 'menu-card__icon', 'aria-hidden': 'true' }, '📘'),
          h('span', { class: 'menu-card__body' },
            h('span', { class: 'menu-card__title' }, 'レッスン'),
            h('span', { class: 'menu-card__desc' }, lessonsAvailable ? '基本から学んでみよう！' : 'レッスンのデータを読み込めませんでした')),
          h('span', { class: 'menu-card__arrow', 'aria-hidden': 'true' }, '›')),
          h('button', {
            type: 'button', class: 'menu-card', onClick: onTraining, dataset: { action: 'training' },
          },
          h('span', { class: 'menu-card__icon', 'aria-hidden': 'true' }, '▶'),
          h('span', { class: 'menu-card__body' },
            h('span', { class: 'menu-card__title' }, 'トレーニング'),
            h('span', { class: 'menu-card__desc' }, 'いろいろな問題にチャレンジ！')),
          h('span', { class: 'menu-card__arrow', 'aria-hidden': 'true' }, '›'))),
        h('button', {
          type: 'button', class: 'btn btn--secondary btn--wide title__help', onClick: onHelp, dataset: { action: 'help' },
        }, h('span', { 'aria-hidden': 'true' }, '❔ '), 'あそびかた',
        h('span', { class: 'title__help-desc' }, 'アプリの操作方法を確認しよう！'))),
      h('footer', { class: 'title__footer' }, `${APP_INFO.credit} ｜ Ver. ${APP_INFO.version}`)),
  );
}
