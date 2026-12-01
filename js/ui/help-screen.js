/**
 * あそびかた（簡易的な操作説明・スライド形式）。
 */
import { h, s } from '../utils/helpers.js';

function miniTree({ plus = false, blank = false, selected = false }) {
  const svg = s('svg', { class: 'help-figure__svg', viewBox: '0 0 260 150', 'aria-hidden': 'true' });
  const node = (x, y, label, cls = '') => {
    const g = s('g', { class: `help-node ${cls}`, transform: `translate(${x} ${y})` });
    g.append(s('rect', { x: -20, y: -16, width: 40, height: 32, rx: 8 }));
    g.append(s('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', y: 1 }, label));
    return g;
  };
  const line = (x1, y1, x2, y2, cls = '') => s('line', { class: `help-edge ${cls}`, x1, y1, x2, y2 });
  svg.append(s('circle', { class: 'help-root', cx: 18, cy: 75, r: 9 }));
  svg.append(line(27, 75, 50, 75), line(50, 75, 70, 40), line(50, 75, 70, 110));
  svg.append(line(110, 40, 130, 40, selected ? 'is-selected' : ''), line(130, 40, 150, 22, selected ? 'is-selected' : ''), line(130, 40, 150, 58));
  svg.append(node(90, 40, 'A'), node(90, 110, 'B'));
  svg.append(node(170, 22, 'B', selected ? 'is-selected' : ''), node(170, 58, blank ? '？' : 'C', blank ? 'is-blank is-active' : ''));
  if (selected) {
    const g = s('g', { class: 'help-result is-selected', transform: 'translate(198 22)' });
    g.append(s('rect', { x: 0, y: -14, width: 54, height: 28, rx: 14 }));
    g.append(s('text', { x: 27, y: 1, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, '✓AB'));
    svg.append(g);
  }
  if (plus) {
    svg.append(line(110, 110, 132, 110, 'is-stub'));
    const g = s('g', { class: 'help-plus', transform: 'translate(140 110)' });
    g.append(s('circle', { r: 13 }));
    g.append(s('path', { d: 'M -6 0 H 6 M 0 -6 V 6' }));
    svg.append(g);
  }
  return svg;
}

function miniTable({ fill = false, select = false }) {
  const grid = h('div', { class: 'help-table', 'aria-hidden': 'true' });
  const vals = [[2, 3, 4], [3, 4, 5], [4, 5, 6]];
  grid.append(h('div', { class: 'help-table__corner' }, '大＼小'));
  [1, 2, 3].forEach((n) => grid.append(h('div', { class: 'help-table__head' }, n)));
  vals.forEach((row, ri) => {
    grid.append(h('div', { class: 'help-table__head' }, ri + 1));
    row.forEach((v, ci) => {
      const blank = fill && ri === 1 && ci === 2;
      const sel = select && v === 4;
      grid.append(h('div', { class: ['help-table__cell', blank ? 'is-blank' : '', sel ? 'is-selected' : ''].join(' ') },
        blank ? '?' : v, sel ? h('span', { class: 'help-table__check' }, '✓') : null));
    });
  });
  return grid;
}

function chips(labels, cls = '') {
  return h('div', { class: `help-chips ${cls}` }, labels.map((l) => h('span', { class: 'help-chip' }, l)));
}

const PAGES = [
  {
    title: 'パターン・ビルダーってなに？',
    figure: () => h('div', { class: 'help-concept' },
      ['つくる', 'さがす', 'かぞえる'].map((t, i) => h('div', { class: 'help-concept__step' },
        h('span', { class: 'help-concept__num' }, String(i + 1)), h('span', {}, t)))),
    text: [
      '樹形図や表を自分で「つくる」ことで、すべての場合をもれなく、重なりなく整理します。',
      '条件に合う場合を「さがす」、場合の数を「かぞえる」の順に進めよう。',
    ],
  },
  {
    title: '学習コース・カテゴリを選ぶ',
    figure: () => [
      chips(['小学6年生', '中学2年生', 'すべて'], 'is-course is-wide'),
      chips(['🃏 カードの並べ方', '🔢 整数づくり', '🤝 組み合わせ方'], 'is-panel is-wide'),
    ],
    text: [
      'トレーニング設定で、学習コース（小学6年生・中学2年生・すべて）と出題形式を選ぼう。',
      '出題カテゴリは、いくつでも選べます（「すべて選択」「すべて解除」も使えます）。問題は毎回つくられるので、何度でも練習できるよ。',
    ],
  },
  {
    title: '樹形図の空欄をうめる',
    figure: () => [miniTree({ blank: true }), chips(['A', 'B', 'C'], 'is-panel')],
    text: [
      '「？」の空欄をタップすると、下（または横）にカードの選択パネルが出ます。',
      'カードをタップすると空欄に入り、次の空欄が自動で選ばれます。入れた内容は、もう一度タップすると変えられます。',
    ],
  },
  {
    title: '枝を追加する・けす',
    figure: () => miniTree({ plus: true }),
    text: [
      'ノードの右の「＋」をタップして、カードを選ぶと枝が増えます。パネルを開いたまま続けてタップすると、同じところに枝がどんどん増えます。',
      '自分で作ったノードをタップすると「変更」「削除」ができます。まちがえたら「1つ戻す」で元に戻せます。',
      '樹形図や表が大きいときは、右上の「－」「＋」で大きさを変えられます。「全体」を押すと全体が見える大きさになります。小さくしたままでも操作できます。',
    ],
  },
  {
    title: '表の空欄をうめる',
    figure: () => [miniTable({ fill: true }), chips(['4', '5', '6'], 'is-panel')],
    text: [
      '表の「?」のマスをタップすると、入れる数やことばの選択パネル（またはテンキー）が出ます。',
      '最初から書いてあるマスは変えられません。',
    ],
  },
  {
    title: '条件に合うマス・結果を選ぶ',
    figure: () => [miniTable({ select: true }), miniTree({ selected: true })],
    text: [
      'マスや樹形図の結果をタップすると選択され、青色と✓で表示されます。もう一度タップすると選択を解除できます。',
      '選ぶ順番は関係ありません。すべて選んだら「答え合わせ」をしよう。',
    ],
  },
  {
    title: '並べ方と組み合わせ方のちがい',
    figure: () => h('div', { class: 'cmp__cols help-cmp', 'aria-hidden': 'true' },
      h('div', { class: 'cmp__col' },
        h('div', { class: 'cmp__head' }, '並べ方（委員長・副委員長）'),
        h('div', { class: 'cmp__rows' },
          h('div', { class: 'cmp__row' }, h('span', { class: 'cmp__chip' }, 'A'), h('span', { class: 'cmp__chip' }, 'B')),
          h('div', { class: 'cmp__row' }, h('span', { class: 'cmp__chip' }, 'B'), h('span', { class: 'cmp__chip' }, 'A'))),
        h('div', { class: 'cmp__count' }, '2通り')),
      h('div', { class: 'cmp__col cmp__col--unordered' },
        h('div', { class: 'cmp__head' }, '組み合わせ方（代表者2人）'),
        h('div', { class: 'cmp__rows' }, h('div', { class: 'cmp__row' }, h('span', { class: 'cmp__chip' }, 'A'), h('span', { class: 'cmp__chip' }, 'B'))),
        h('div', { class: 'cmp__count' }, '1通り'))),
    text: [
      '委員長・副委員長のように順番（役割）を区別するときは、A・BとB・Aは別の場合です。',
      '代表者を2人選ぶときは、A・BもB・Aも同じ組み合わせなので1通りと数えます。組み合わせ方の樹形図では、同じ組み合わせを2回作らないように注意しよう。',
    ],
  },
  {
    title: '数を入れる・ヒント・答え合わせ',
    figure: () => h('div', { class: 'help-pad', 'aria-hidden': 'true' },
      h('div', { class: 'help-pad__display' }, '6 通り'),
      h('div', { class: 'help-pad__keys' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((k) => h('span', {}, k)))),
    text: [
      '場合の数は、画面のテンキーで入力します（パソコンでは数字キーとEnterキーも使えます）。',
      'こまったら「ヒント」。まちがえても何度でも直せます。3回まちがえると「正解を見る」を選べます。',
    ],
  },
];

export function openHelp(screens) {
  let page = 0;
  const body = h('div', { class: 'help' });
  let modal;

  const render = () => {
    const p = PAGES[page];
    body.replaceChildren(
      h('div', { class: 'help__page-title' }, p.title),
      h('div', { class: 'help-figure' }, p.figure()),
      ...p.text.map((t) => h('p', { class: 'help__text' }, t)),
      h('div', { class: 'help__dots', 'aria-hidden': 'true' }, PAGES.map((_, i) => h('span', { class: i === page ? 'is-current' : '' }))),
    );
    const isLast = page === PAGES.length - 1;
    const actions = modal.element.querySelector('.modal__actions');
    actions.replaceChildren(
      h('button', {
        type: 'button', class: 'btn btn--ghost help__close', onClick: () => modal.close(), dataset: { action: 'close-help' },
      }, '閉じる'),
      h('div', { class: 'help__nav' },
        h('button', {
          type: 'button', class: 'btn btn--secondary', disabled: page === 0, onClick: () => { page -= 1; render(); }, dataset: { action: 'prev' },
        }, '前へ'),
        h('span', { class: 'help__page-number', 'aria-live': 'polite' }, `${page + 1} / ${PAGES.length}`),
        h('button', {
          type: 'button',
          class: `btn ${isLast ? 'btn--secondary' : 'btn--primary'}`,
          disabled: isLast,
          onClick: () => { page += 1; render(); },
          dataset: { action: 'next' },
        }, '次へ')),
    );
    // 最後のページでは「閉じる」を強調する
    actions.querySelector('.help__close').classList.toggle('btn--primary', isLast);
    actions.querySelector('.help__close').classList.toggle('btn--ghost', !isLast);
  };

  modal = screens.openModal({
    title: 'あそびかた',
    className: 'modal--help',
    body,
    actions: [{ label: '閉じる', onClick: (close) => close() }],
  });
  render();
  return modal;
}

export const HELP_PAGE_COUNT = PAGES.length;
