/**
 * タイトル画面。学習コース（小学6年生以上／中学2年生以上）の選択・レッスン・トレーニング・あそびかた。
 * 小学6年生以上を選んでいるときは、副題を「場合の数」にし、「もとめる！」を表示しない。
 * レッスン（考え方を基本から学ぶ）とトレーニング（問題に挑戦する）は同じ大きさの主要ボタン、
 * 段位認定（Ver. 0.6.0）は4つ目の主要ボタン。コースごとの最高認定段位を表示する。
 * あそびかた（アプリの操作方法）は補助的なボタンにする。レッスンを受けなくてもトレーニングはできる。
 * Ver. 0.7.0：主要なモードを3つのまとまりに分ける。
 * Ver. 0.7.5：まとまりの見出し（LEARNING・CHALLENGE・ADVENTURE）と、パーフェクトチャレンジの累計・★・称号、
 * クエストの「PATTERN QUEST」・攻略中のワールド・スター数の表示をなくした。並びは上から
 * レッスン・トレーニング・パターン・クエスト・段位認定・パーフェクトチャレンジ（広い画面では3列）。
 * Ver. 0.7.6：エンディングを一度でも見たら、右上（効果音のボタンの左）に👑を出す（押すと見返せる）。
 * Ver. 0.8.0：主要5モードの下（学習記録などの上）に、少しコンパクトな「確率実験室」のカード（Ver. 0.8.2 までは中学2年生以上だけ。Ver. 0.8.3 から両方のコース）。
 *   第8段階で「発展学習」を足したときに、横に並べられるまとまりにした。
 * Ver. 0.9.0：確率実験室の横に「発展学習」（🧠・オレンジ・アンバー系）のカード。両方のコースで表示（Ver. 0.9.1 で「ADVANCED LEARNING」の文字を削除）。
 * Ver. 0.9.1 のあと：ボタンが多くなったので、主要な7つのモードを「学ぶ」「チャレンジ」の2つのボタン（横に並べる）にまとめる。
 *   学ぶ：レッスン・トレーニング・確率実験室・発展学習／チャレンジ：パターン・クエスト・段位認定・パーフェクトチャレンジ。
 *   ボタンを押すと、その下にモードのカードが開く。
 */
import { APP_INFO, TITLE_COURSES } from '../config.js';
import { h, s } from '../utils/helpers.js';
import { renderSoundToggle } from './sound-toggle.js';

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

/** 開いている「学ぶ」「チャレンジ」（モードから戻ったときも同じものを開いておく。アプリを開き直すと閉じた状態） */
let openGroup = null;

/**
 * 「学ぶ」「チャレンジ」の2つのボタン（同じ行に横並び）と、押すと開くモードのカード。
 * もう一度押すと閉じる。もう一方を押すと、そちらに切り替わる。
 */
function modeMenu(groups) {
  const buttons = new Map();
  const panels = new Map();
  const update = () => {
    for (const g of groups) {
      const isOpen = openGroup === g.id;
      buttons.get(g.id).setAttribute('aria-expanded', String(isOpen));
      buttons.get(g.id).classList.toggle('is-open', isOpen);
      panels.get(g.id).hidden = !isOpen;
    }
    root.classList.toggle('has-open', groups.some((g) => g.id === openGroup));
  };
  for (const g of groups) {
    buttons.set(g.id, h('button', {
      type: 'button',
      class: `title__mode-btn title__mode-btn--${g.id}`,
      'aria-controls': `title-modes-${g.id}`,
      dataset: { action: `modes-${g.id}`, sfx: 'select' },
      onClick: () => {
        openGroup = openGroup === g.id ? null : g.id;
        update();
        // スマートフォンでは、開いたカードが画面の下に隠れないようにする
        if (openGroup) panels.get(g.id).lastElementChild?.scrollIntoView?.({ block: 'nearest' });
      },
    },
    h('span', { class: 'title__mode-icon', 'aria-hidden': 'true' }, g.icon),
    h('span', { class: 'title__mode-label' }, g.label),
    h('span', { class: 'title__mode-desc' }, g.desc),
    h('span', { class: 'title__mode-chevron', 'aria-hidden': 'true' }, '▾')));
    panels.set(g.id, h('div', {
      class: `title__mode-panel title__mode-panel--${g.id}`, id: `title-modes-${g.id}`, role: 'group', 'aria-label': g.label,
    }, g.cards.filter(Boolean)));
  }
  const root = h('div', { class: 'title__modes' },
    h('div', { class: 'title__mode-switch' }, groups.map((g) => buttons.get(g.id))),
    groups.map((g) => panels.get(g.id)));
  update();
  return root;
}

export function renderTitleScreen(container, {
  onTraining, onHelp, onLessons, onChallenge, onRecords, onSettings, lessonsAvailable = true, warning, saveWarning = null,
  grade = 'elementary6', onGrade, onRank = null, onQuest = null, onEnding = null, onLab = null, onAdvanced = null,
}) {
  const course = TITLE_COURSES.find((c) => c.id === grade) ?? TITLE_COURSES[0];
  const menuCard = ({ action, icon, title, desc, onClick, cls = '', extra = null, disabled = false }) => h('button', {
    type: 'button', class: `menu-card ${cls}`, onClick, dataset: { action }, disabled,
  },
  h('span', { class: 'menu-card__icon', 'aria-hidden': 'true' }, icon),
  h('span', { class: 'menu-card__body' },
    h('span', { class: 'menu-card__title' }, title),
    h('span', { class: 'menu-card__desc' }, desc),
    extra),
  h('span', { class: 'menu-card__arrow', 'aria-hidden': 'true' }, '›'));
  const subButton = (action, icon, label, desc, onClick) => h('button', {
    type: 'button', class: `btn btn--secondary title__sub title__${action}`, onClick, dataset: { action },
  }, h('span', { class: 'title__sub-icon', 'aria-hidden': 'true' }, icon), h('span', { class: 'title__sub-label' }, label),
  h('span', { class: 'title__sub-desc' }, desc));
  container.append(
    h('div', { class: 'title' },
      // クイックミュート（効果音の ON/OFF）。タイトル画面を表示しただけでは音は鳴らない
      renderSoundToggle('title__sound'),
      onEnding ? h('button', {
        type: 'button',
        class: 'btn btn--ghost btn--icon title__ending',
        dataset: { action: 'ending' },
        'aria-label': 'エンディングを見る',
        title: 'エンディングを見る',
        onClick: onEnding,
      }, '👑') : null,
      h('div', { class: 'title__hero' },
        buildLogo(),
        h('h1', { class: 'title__name', 'data-autofocus': '' }, APP_INFO.name),
        h('p', { class: 'title__subtitle' }, `～ ${course.subtitle} ～`),
        h('p', { class: 'title__english', 'aria-label': APP_INFO.english }, APP_INFO.english.split('').join(' ').replace(/ {3}/g, '　')),
        h('p', { class: 'title__catch' },
          course.steps.map((t, i) => h('span', { class: `title__catch-word is-${i + 1}` }, t)))),
      warning ? h('p', { class: 'title__warning', role: 'alert' }, warning) : null,
      saveWarning ? h('p', { class: 'title__warning title__save-warning', role: 'alert', dataset: { saveWarning: '' } }, saveWarning) : null,
      h('div', { class: 'title__menu' },
        // 学習コース（トレーニング設定ではなく、タイトル画面で選ぶ）
        h('div', { class: 'title__courses', role: 'group', 'aria-label': '学習コース' },
          TITLE_COURSES.map((c) => h('button', {
            type: 'button',
            class: ['title__course', c.id === course.id ? 'is-selected' : ''].join(' '),
            'aria-pressed': String(c.id === course.id),
            dataset: { course: c.id, sfx: 'select' },
            onClick: () => { if (c.id !== course.id) onGrade?.(c.id); },
          }, c.label))),
        // 主要な7つのモードは「学ぶ」「チャレンジ」の2つのボタンにまとめる（押すと、その下にモードのカードが開く）
        modeMenu([
          {
            id: 'learn', icon: '📚', label: '学ぶ', desc: '基本・練習・実験・発展',
            cards: [
              menuCard({
                action: 'lessons', icon: '📘', title: 'レッスン', cls: 'menu-card--lesson', onClick: onLessons, disabled: !lessonsAvailable,
                desc: lessonsAvailable ? '基本から学んでみよう！' : 'レッスンのデータを読み込めませんでした',
              }),
              menuCard({ action: 'training', icon: '▶', title: 'トレーニング', desc: 'いろいろな問題にチャレンジ！', onClick: onTraining }),
              onLab ? menuCard({
                action: 'lab', icon: '🧪', title: '確率実験室', desc: '予想して、試して、発見しよう！', cls: 'menu-card--lab', onClick: onLab,
              }) : null,
              onAdvanced ? menuCard({
                action: 'advanced', icon: '🧠', title: '発展学習', desc: 'もう一歩先の数学にチャレンジ！', cls: 'menu-card--advanced', onClick: onAdvanced,
              }) : null,
            ],
          },
          {
            id: 'challenge', icon: '⚔️', label: 'チャレンジ', desc: 'クエスト・段位・パーフェクト',
            cards: [
              onQuest ? menuCard({
                action: 'quest', icon: '🗺️', title: 'パターン・クエスト', desc: 'モンスターを倒して、冒険の世界を攻略しよう！', cls: 'menu-card--quest', onClick: onQuest,
              }) : null,
              onRank ? menuCard({
                action: 'rank', icon: '🥋', title: '段位認定', desc: '2分間で何点取れるか挑戦！', cls: 'menu-card--rank', onClick: onRank,
              }) : null,
              menuCard({
                action: 'challenge', icon: '🏆', title: 'パーフェクトチャレンジ', desc: '5問すべての正解を目指そう！', cls: 'menu-card--challenge', onClick: onChallenge,
              }),
            ],
          },
        ]),
        // 学習記録・あそびかた・設定（コンパクトなボタン）
        h('div', { class: 'title__sub-menu' },
          subButton('records', '📊', '学習記録', '自分の成長を確認しよう！', onRecords),
          subButton('help', '❔', 'あそびかた', 'アプリの操作方法を確認しよう！', onHelp),
          subButton('settings', '⚙', '設定・管理', '記録の引継ぎなど', onSettings))),
      // 著作権表示（開発者確認画面を開く隠し操作は app.js で付ける。見た目は変えない）
      h('footer', { class: 'title__footer', dataset: { credit: '' } }, `${APP_INFO.credit} ｜ Ver. ${APP_INFO.version}`)),
  );
}
