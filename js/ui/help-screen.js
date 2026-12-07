/**
 * あそびかた（項目の一覧から選び、項目ごとのスライドで説明する）。
 */
import { h, s } from '../utils/helpers.js';
import { renderExpression, renderFraction } from './fraction-view.js';
import { renderStars } from './quest-screens.js';
import { renderMonsterCard } from './monster-collection-screen.js';

/** あそびかたの図：チャプターとワールド（実際のスターの表示を使う） */
function questWorldsFigure() {
  const world = (icon, code, name, stars, status) => h('div', { class: `help-quest-world is-${status}` },
    h('span', { class: 'help-quest-world__icon' }, icon),
    h('span', { class: 'help-quest-world__name' }, h('small', {}, code), name),
    stars === null ? h('span', { class: 'help-quest-world__lock' }, '🔒') : renderStars(stars, { size: 'sm' }));
  return h('div', { class: 'help-quest', 'aria-hidden': 'true' },
    h('p', { class: 'help-quest__chapter' }, 'CHAPTER 1 場合の数編（WORLD 01〜04）'),
    world('🏡', 'WORLD 01', 'はじまりの村', 3, 'complete'),
    world('🌳', 'WORLD 02', 'カードの森', 1, 'cleared'),
    h('p', { class: 'help-quest__chapter is-2' }, 'CHAPTER 2 確率編（WORLD 05〜10・中学2年生以上）'),
    world('🏝️', 'WORLD 05', 'コインの島', 2, 'open'),
    world('🎲', 'WORLD 06', 'サイコロの洞窟', null, 'locked'));
}

/** あそびかたの図：図鑑のカード（未遭遇・遭遇済み・撃破済み・★3の金色の枠） */
function questCollectionFigure() {
  const card = (number, name, icon, state, bestStars) => renderMonsterCard({
    enemy: { id: `help-${number}`, number, name, icon, isBoss: false, image: null },
    world: null,
    state,
    defeated: state === 'defeated' || state === 'perfect',
    perfect: state === 'perfect',
    bestStars,
  });
  return h('ol', { class: 'monster-grid help-monster-grid', 'aria-hidden': 'true' },
    card(1, 'メニュースライム', '🟢', 'perfect', 3),
    card(2, 'ファッションラビット', '🐰', 'defeated', 2),
    card(3, 'グルメゴースト', '👻', 'seen', 0),
    card(4, 'トリプルゴーレム', '🗿', 'unseen', 0));
}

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
  // 1〜2文字のラベル（A・B・C など）は正方形、長いラベルは折り返せる横長の札にする
  const wide = !cls.includes('is-wide') && labels.some((l) => [...l].length > 2) ? ' is-wide' : '';
  return h('div', { class: `help-chips ${cls}${wide}` }, labels.map((l) => h('span', { class: 'help-chip' }, l)));
}

/** 袋の中の玉（番号付き） */
function miniBag(labels) {
  return h('div', { class: 'exp exp--bag', 'aria-hidden': 'true' },
    h('div', { class: 'exp__bag' }, labels.map(([label, color, text]) => h('span', {
      class: 'exp__ball', style: { '--ball': color, '--ball-text': text ?? '#fff' },
    }, label))));
}

const HELP_ITEMS = [
  topic('basics', '🔰', 'はじめに', '4つの学習ステップ・コースの選び方・ヒントと答え合わせ'),
  {
    title: 'パターン・ビルダーってなに？（4つの学習ステップ）',
    figure: () => h('div', { class: 'help-concept' },
      ['つくる', 'さがす', 'かぞえる', 'もとめる'].map((t, i) => h('div', { class: 'help-concept__step' },
        h('span', { class: 'help-concept__num' }, String(i + 1)), h('span', {}, t)))),
    text: [
      '樹形図や表を自分で「つくる」ことで、すべての場合をもれなく、重なりなく整理します。',
      '条件に合う場合を「さがす」、場合の数を「かぞえる」、確率を分数で「もとめる」の順に進めよう。いまのステップは、図の左上に表示されます。',
    ],
  },
  {
    title: '学習コース・学習内容・カテゴリを選ぶ',
    figure: () => [
      chips(['小学6年生以上', '中学2年生以上'], 'is-course is-wide'),
      chips(['🔢 場合の数', '🎯 確率', '🔀 ミックス'], 'is-course is-wide'),
      chips(['🪙 コイン', '🎲 サイコロ', '🔴 袋から玉'], 'is-panel is-wide'),
    ],
    text: [
      'タイトル画面で、学習コース（小学6年生以上・中学2年生以上）を選ぼう。中学2年生以上のコースでは、トレーニング設定で学習内容（場合の数・確率・ミックス）も選べます。',
      '「出題形式」のミックスは樹形図と表の両方、「学習内容」のミックスは場合の数と確率の両方から出題する、という意味です。',
      '出題カテゴリは、いくつでも選べます。問題は毎回つくられるので、何度でも練習できるよ。',
    ],
  },
  {
    title: 'ヒント・答え合わせ・再挑戦',
    figure: () => h('div', { class: 'help-pad', 'aria-hidden': 'true' },
      h('div', { class: 'help-pad__display' }, '6 通り'),
      h('div', { class: 'help-pad__keys' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((k) => h('span', {}, k)))),
    text: [
      '場合の数は、画面のテンキーで入力します（パソコンでは数字キーとEnterキーも使えます）。',
      'こまったら「ヒント」。まちがえても何度でも直せます。3回まちがえると「正解を見る」を選べます。',
      '結果画面の「間違えた問題に再挑戦」では、同じ問題にもう一度挑戦できます。',
      '効果音は、画面右上の🔊ボタンでオン・オフできます。音量は「設定・データ管理」の「サウンド設定」で変えられます。',
    ],
  },
  topic('operate', '🌳', '樹形図・表の操作', '空欄・枝の追加・マスの選択・表示の大きさ'),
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
    title: '表の空欄・マスの選択・対角線に×',
    figure: () => [miniTable({ fill: true }), miniTable({ select: true })],
    text: [
      '表の「?」のマスをタップすると、入れる数やことばの選択パネル（またはテンキー）が出ます。最初から書いてあるマスは変えられません。',
      'マスや樹形図の結果をタップすると選択され、青色と✓で表示されます。もう一度タップすると解除できます。',
      '同じ人やカードを2回選べない表では「対角線に×」で、左上から右下のマスにまとめて×（メモ）を付けられます。もう一度押す（「下半分に×」）と、その左下のマスにも×が付き、「×を消す」ですべての×が消えます。',
    ],
  },
  topic('counting', '🔢', '場合の数', '並べ方と組み合わせ方のちがい'),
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
  topic('probability', '🎯', '確率', '確率の求め方・分数の入れ方・反対の場合'),
  {
    title: 'すべての場合と条件に合う場合',
    figure: () => h('div', { class: 'help-pad', 'aria-hidden': 'true' },
      h('div', { class: 'help-pad__display' }, 'すべて 36 通り'),
      h('div', { class: 'help-pad__display' }, '条件に合う 6 通り')),
    text: [
      '確率の問題では、樹形図や表を見て、すべての場合が何通りあるかを数えます。',
      '次に、「さがす」で選んだ、条件に合う場合が何通りあるかを数えます。この2つの数を使って、「もとめる」で確率を分数で答えます。',
    ],
  },
  {
    title: '確率の求め方',
    figure: () => h('div', { class: 'help-prob', 'aria-hidden': 'true' },
      renderExpression(['確率 ＝', { numerator: '条件に合う場合の数', denominator: 'すべての場合の数' }], { size: 'sm' }),
      renderExpression(['例：', { numerator: 6, denominator: 36 }, '＝', { numerator: 1, denominator: 6 }], { size: 'md' })),
    text: [
      'それぞれの場合が同様に確からしいとき、確率は「条件に合う場合の数 ÷ すべての場合の数」で求めます。',
      '確率は0以上1以下の数です。決して起こらないことの確率は0、必ず起こることの確率は1です。',
    ],
  },
  {
    title: '分数の入れ方・約分',
    figure: () => h('div', { class: 'help-prob', 'aria-hidden': 'true' },
      h('div', { class: 'help-pad__display' }, '分子 ▶ 分母へ ▼ ▶ 分母 ▶ 約分する ▶ 決定'),
      renderFraction({ numerator: 1, denominator: 6 }, { size: 'lg' })),
    text: [
      '「もとめる」では、分子・分母の箱をタップしてから数字を入れます。「分母へ」「分子へ」でも切り替えられます（パソコンではTabキー）。',
      '分数を入れたあと「約分する」を押すと、分子と分母を同じ数で割って約分できます（約分できないときは押せません）。約分できる分数は、これ以上約分できない分数にして答えよう（約分だけが足りないときは、まちがいの回数に数えません）。',
      '答えが0や1のときは「整数」に切り替えて入れられます。',
    ],
  },
  {
    title: '同様に確からしい場合（同じ色の玉も区別する）',
    figure: () => miniBag([['赤①', '#EF4444'], ['赤②', '#EF4444'], ['白①', '#E5E7EB', '#334155']]),
    text: [
      '赤玉2個と白玉1個から1個取り出すとき、色は「赤」「白」の2種類ですが、赤が出る確率は1/2ではありません。',
      'どの玉が出ることも同じように起こるので、赤①・赤②・白①の3通りを区別して数えます。赤は3通り中2通りなので、確率は2/3です。',
      '取り出した玉を戻すか戻さないか、同時に取り出すかでも、すべての場合が変わるよ。',
    ],
  },
  {
    title: '反対の場合を考える',
    figure: () => h('div', { class: 'help-prob', 'aria-hidden': 'true' },
      h('div', { class: 'help-pad__display' }, '少なくとも1回は表 ⇔ 3回とも裏'),
      renderExpression(['1 −', { numerator: 1, denominator: 8 }, '＝', { numerator: 7, denominator: 8 }], { size: 'md' })),
    text: [
      '「少なくとも1回は表が出る」のように直接数えるのが大変なときは、反対の場合「3回とも裏が出る」を考えます。',
      'あることが起こる確率と起こらない確率をたすと1になるので、求めたい確率 ＝ 1 − 反対の場合の確率 です。反対の場合はオレンジ色で選ばれます。',
    ],
  },
  // ---------------------------------------------------------------- 第5段階
  topic('challenge', '🏆', 'パーフェクトチャレンジ', '5問パーフェクト・★と称号'),
  {
    title: 'パーフェクトチャレンジの遊び方',
    figure: () => h('div', { class: 'help-dots', 'aria-hidden': 'true' }, ['✓', '✓', '✓', '●', '○'].map((m) => h('span', { class: 'help-dots__dot' }, m))),
    text: [
      '1プレイは5問。5問すべてを初回正解するとパーフェクトです。時間の制限はありません。',
      'ヒントや「正解を見る」を使った問題は、パーフェクトになりません。答え合わせの前なら何度でも直せます。約分が足りないだけなら、パーフェクトのまま直せます。',
      '1〜4問目でまちがえると、その問題でチャレンジ終了です（5問目は最後まで解けます）。ヒントを使ったときは、最後まで続けられます。',
    ],
  },
  {
    title: 'パーフェクトの★と称号',
    figure: () => chips(['🌱 パターンルーキー', '🏅 パターンマスター', '🌟 パターン・ゴッド']),
    text: [
      'パーフェクトすると、難易度の数だけ★がもらえます（★1は1個、★2は2個、★3は3個）。記録はコースごとにまとめます。',
      'パーフェクトの累計回数と★の数で、称号が10段階で上がります（例：5回以上かつ★8個以上で「パターンマスター」、10回以上かつ★24個以上で「パターン・ゴッド」）。獲得した称号は失いません。',
    ],
  },
  // ---------------------------------------------------------------- 第6-A段階：段位認定
  topic('rank', '🥋', '段位認定', '2分間のタイムアタック・段位'),
  {
    title: '段位認定（RANK CHALLENGE）の遊び方',
    figure: () => h('div', { class: 'help-rank3', 'aria-hidden': 'true' },
      ['A', 'B', 'C'].map((id) => h('div', { class: `help-rank3__card${id === 'B' ? ' is-correct' : ''}` },
        h('span', { class: 'help-rank3__id' }, id), id === 'B' ? h('span', { class: 'help-rank3__ok' }, '✓') : null))),
    text: [
      '2分間で何点取れるかに挑戦します。1問は2つのステップで、それぞれ正解すると +5点（1問で10点）です。',
      'STEP 1「みきわめる！」（+5点）：問題に合う正しい樹形図・表を、3つの中から選びます。「拡大」で図を大きくして見られます（拡大しただけでは選んだことになりません）。',
      'STEP 2「もとめる！」（+5点）：場合の数（整数）や確率（約分した分数・整数）を入力して「答え合わせ」。図をタップすると、数えるときのメモ（青）ができます。',
    ],
  },
  {
    title: '時間・パス・ロスタイム',
    figure: () => chips(['残り時間 02:00', 'ノーミス +1秒（確率 +3秒）', 'まちがい −3秒・−6秒・−9秒…', 'パス −5秒', 'LOST TIME 00:15']),
    text: [
      '3・2・1・START! のあと、問題が出てから時間が進みます。まちがえると残り時間がへります。へる時間は、1回目が3秒、2回目が6秒、3回目が9秒…と、まちがえるたびに3秒ずつ大きくなります（図の選びまちがいと答えのまちがいを合わせて数えます）。同じ問題にもう一度チャレンジできます。約分が足りないだけなら時間はへりません。',
      '1問をノーミス（図の選びまちがいも答えのまちがいもなし）で「もとめる！」まで正解すると、残り時間がふえます（場合の数検定は +1秒、確率検定は +3秒）。',
      '「パス」で次の問題へ進めます（残り時間が5秒へります。STEP 1 で取った得点はそのままです）。ヒント・「正解を見る」は使えません。',
      '時間切れのときに解いている問題があれば、最大15秒のロスタイムで最後の1問にチャレンジできます（LAST CHANCE!）。',
    ],
  },
  {
    title: '段位と認定バッジ',
    figure: () => chips(['9級〜1級（5〜45点）', '初段〜十段（50〜95点）', '👑 皆伝（100点以上）']),
    text: [
      '得点で今回の段位が決まります（全20段階）。5点ごとに段位が1つ上がり、100点で皆伝です。最高認定段位は下がりません。皆伝になっても、時間まで得点の自己ベストを伸ばせます。',
      '得点が30・60・90・120・150点になると（3問正解するごとに）、問題のレベルが上がります（下がりません）。毎回 LEVEL 1 から始まります。',
      '「場合の数検定」と「確率検定（中学2年生以上）」の記録は別々です。途中で終了したプレイは認定されません。',
    ],
  },
  // ---------------------------------------------------------------- パターン・クエスト（Ver. 0.7.0）
  topic('quest', '🗺️', 'パターン・クエスト', 'ミッション・スター・モンスター図鑑'),
  {
    id: 'quest',
    title: '🗺️ 冒険の世界へ！（パターン・クエスト）',
    figure: () => chips(['🏡 WORLD 01', '🟢 STAGE 1', '🐰 STAGE 2', '👻 STAGE 3', '🗿 STAGE 4', '🐉 BOSS']),
    text: [
      'タイトル画面の「チャレンジ」→「パターン・クエスト」で、冒険の世界（ワールド）を進んでいきます。ワールドの中のステージをクリアすると、次のステージが解放されます。',
      'STAGE 1〜4 をすべてクリアするとボスに挑戦できます。ボスを倒すとワールドクリア！ 時間制限はないので、じっくり考えよう。',
    ],
  },
  {
    title: '正解してモンスターを倒そう！',
    figure: () => chips(['❤️❤️❤️ あなたのハート', '👾 HP 2/2 敵のHP']),
    text: [
      '1問すべてに正解すると、モンスターに攻撃！ 敵のHPが1へります。敵のHPを0にすればクリアです。',
      'まちがえて答え合わせをすると、ハートが1つへります（1回の答え合わせで1つ）。約分が足りないだけのとき・ヒントを見たとき・入力を直したときは、ハートはへりません。',
      'ハートが0になるとクエスト失敗。間違えた問題を確認して、もう一度挑戦しよう！「正解を見る」「パス」は使えません。',
    ],
  },
  {
    title: 'いろいろなミッション！',
    figure: () => chips(['🔨 ビルド', '🔍 サーチ', '⚖️ ジャッジ', '🔢 アンサー', '🏗️ フルビルド']),
    text: [
      'ビルド：樹形図・表を完成させる／サーチ：完成した図から条件に合う場合を選ぶ／ジャッジ：正しい図を3つから選ぶ／アンサー：完成した図から場合の数・確率を求める／フルビルド：つくる・さがす・かぞえるを全部行う。',
      'アンサーミッションでは、図をタップしてメモの印を付けられます（答え合わせには使いません）。',
    ],
  },
  {
    title: 'スターを集めよう！',
    figure: () => chips(['★★★ ノーミス・ヒントなし', '★★☆ ミス1回・ヒントなし', '★☆☆ クリア']),
    text: [
      '★3：まちがいなし・ヒントなしでクリア／★2：まちがい1回・ヒントなしでクリア／★1：それ以外のクリア（ヒントを使うと★1まで）。',
      '★1でも次のステージへ進めます。最高記録のスターは下がらないので、何度でも★3に挑戦しよう！ 約分が足りないだけのときは、まちがいに数えません。',
    ],
  },
  // ---------------------------------------------------------------- 全ワールド・モンスター図鑑（Ver. 0.7.4）
  {
    id: 'quest-worlds',
    title: 'ワールドを攻略しよう！',
    figure: questWorldsFigure,
    text: [
      'ワールドは「場合の数編」（WORLD 01〜04）と「確率編」（WORLD 05〜10。中学2年生以上）に分かれています。中学2年生以上は、確率編の WORLD 05 からも始められます。',
      '通常のステージ（STAGE 1〜4）をすべてクリアすると、ボスに挑戦できます。ボスを倒すと、次のワールドが解放されます。★1でも次のステージへ進めます。',
      'ワールドのすべてのステージで★3を取ると、完全攻略（COMPLETE!）です。全部のワールドのボスを倒すと ALL WORLD CLEAR! を目指せます。',
    ],
  },
  {
    id: 'quest-collection',
    title: 'モンスター図鑑を完成させよう！',
    figure: questCollectionFigure,
    text: [
      'モンスターを倒すと、モンスター図鑑に登録されます（NEW MONSTER!）。モンスターは全部で50種類。小学6年生以上のコースでは、場合の数編の20体が図鑑の対象です。',
      '★3で倒すと、図鑑のカードが金色の枠になります。まだ出会っていないモンスターは「？？？」、出会っただけのモンスターは影だけが表示されます。',
      '図鑑でモンスターを選ぶと、説明や記録を見られます。「もう一度戦う」から、そのステージに再挑戦できます。',
    ],
  },
  // ---------------------------------------------------------------- 確率実験室（Ver. 0.8.0〜。Ver. 0.8.3 から小学6年生以上・中学2年生以上の両方で表示）
  topic('lab', '🧪', '確率実験室', '実験・グラフ・理論上の確率'),
  {
    id: 'lab',
    grades: ['elementary6', 'junior2'],
    title: '🧪 実験して確率を調べよう！',
    figure: () => chips(['🪙 コイン', '🎲 サイコロ', '🔴 玉', '🎫 くじ', '✊ じゃんけん', '🎯 ルーレット']),
    text: [
      '確率実験室では、コイン・サイコロ・玉・くじ・じゃんけん・ルーレットの6種類の実験ができるよ！ タイトル画面の「学ぶ」→「確率実験室」から実験の種類を選ぼう。',
      '実験の条件を決めて、結果を予想してみよう（予想しなくても実験できます。外れても減点はありません）。',
    ],
  },
  {
    grades: ['elementary6', 'junior2'],
    title: '玉・くじ引きの実験',
    figure: () => chips(['＋ － で玉の個数', '戻す・戻さない・同時', '1番目・2番目・3番目']),
    text: [
      '玉の取り出し実験では、玉の色と個数を＋・－で変えられるよ。2個取り出すときは「戻す」「戻さない」「同時に取り出す」を選べます。同じ色の玉も、赤①・赤②のように1個ずつ区別して取り出します。',
      'くじ引き実験では、くじの本数・当たりの本数・引く人数を変えられるよ。「引く順番ごとの当たり」で、先に引く人と後に引く人の当たりの割合を比べよう。',
    ],
  },
  {
    grades: ['elementary6', 'junior2'],
    title: 'じゃんけん・ルーレットの実験',
    figure: () => chips(['✊ グー', '✌️ チョキ', '🖐️ パー', '🎯 区画をタップ']),
    text: [
      'じゃんけん実験は2人・3人でできるよ。全員がグー・チョキ・パーを同じ確率で出すと考えて、あいこや勝つ人の人数を調べよう。',
      'ルーレット実験では、台数（1台・2台）・区画数（2〜6区画）を変えられるよ。区画をタップすると色や数字が変わります。すぐに試せるプリセットもあるよ。',
    ],
  },
  {
    grades: ['elementary6', 'junior2'],
    title: '2つの実験を比べよう！',
    figure: () => chips(['⚖ 戻す・戻さないを比べる', '⚖ 2人と3人を比べる', '両方1000回']),
    text: [
      '玉の取り出し実験の「戻す・戻さないを比べる」、じゃんけん実験の「2人と3人を比べる」で、条件だけが違う2つの実験を並べて行えるよ。',
      '「両方1回」「両方10回」などのボタンで、2つの実験に同じ回数ずつ追加します。グラフで2つの相対度数を比べよう。「グラフの変化を見る」がオンなら、2つのグラフが変わっていく様子も見られます（「1回目からの変化を見る」で再生もできます）。比較実験を終えると、もとの自由実験の結果に戻ります。',
    ],
  },
  {
    grades: ['elementary6', 'junior2'],
    title: '何度も実験しよう！',
    figure: () => chips(['1回', '10回', '100回', '1000回', '↺ リセット']),
    text: [
      '「1回」「10回」「100回」「1000回」のボタンで実験を繰り返せるよ！ 実験結果はどんどん加算されます（10回 → 100回で、合わせて110回）。',
      '「リセット」で最初からやり直せます。実験回数を増やして、結果を比べてみよう。実験結果は保存されません。',
    ],
  },
  {
    grades: ['elementary6', 'junior2'],
    title: 'グラフを見てみよう！',
    figure: () => chips(['■ 棒グラフ：結果の分布', '📈 折れ線グラフ：割合の変化', '▦ 度数表']),
    text: [
      'どんな結果が出やすかったかな？ 棒グラフで結果の分布を、折れ線グラフで割合（相対度数）の変化を確かめよう。',
      '「観察する結果」を切り替えると、同じ実験結果を、目の和・差・積などの別の見方で集計し直せます。棒をタップすると、その結果の割合の変化を折れ線グラフで見られます。',
      '「グラフの変化を見る」がオン（はじめはオン）のときは、10回・100回・1,000回の実験の途中でグラフが少しずつ変わる様子を見られます。オフにすると、結果をまとめて表示します。「1回目からの変化を見る」で、これまでの実験の1回目からグラフがどう変わってきたかを再生できます。',
    ],
  },
  {
    grades: ['elementary6', 'junior2'],
    title: '理論上の確率と比べよう！',
    figure: () => chips(['青：実験結果', 'オレンジ：理論上の確率', 'なぜこの確率になるの？']),
    text: [
      '「理論値を表示」で、樹形図や表で求めた確率（理論上の確率）と実験結果を比べられます。「なぜこの確率になるの？」で、樹形図・表を使った理由を確認しよう。',
      '実験回数を増やすと、一般に相対度数は理論上の確率に近づく傾向があります。ただし、増やすたびに必ず差が小さくなるわけではありません。「グラフを拡大」で大きく表示することもできます。',
    ],
  },
  // ---------------------------------------------------------------- テーマ実験（Ver. 0.8.2）
  topic('theme', '💡', 'テーマ実験', '予想・実験・発見・理解確認'),
  {
    grades: ['elementary6', 'junior2'],
    title: '💡 テーマ実験で数学のひみつを発見！',
    figure: () => chips(['🔬 自由実験', '💡 テーマ実験', '18のテーマ', '4つのチャプター']),
    text: [
      '確率実験室の上にある「テーマ実験」のタブを選ぶと、「表が続いたら次は裏？」のような疑問を、実験で確かめるテーマが18個並んでいるよ。どのテーマからでも始められます。',
      'まず疑問を読んで、結果を予想してみよう。「予想して実験する」「予想せずに実験する」のどちらでも進めます。予想が外れても減点はありません。',
    ],
  },
  {
    grades: ['elementary6', 'junior2'],
    title: '実験して、結果を観察しよう！',
    figure: () => chips(['👉 観察のポイント', 'おすすめの実験回数', '🔒 実験条件は固定', '💡 発見へ進む']),
    text: [
      'テーマ実験では、実験の条件が決まっているよ（🔒）。画面の上の「観察のポイント」を読みながら、おすすめの回数を目安に実験しよう。',
      'すべての条件で1回以上実験すると「発見へ進む」を押せます。条件が2つあるテーマは、上のボタンで条件を切り替えて、それぞれ実験しよう。同じ条件で自由に試したいときは、テーマの最後の「この条件で自由実験する」を使おう。',
    ],
  },
  {
    grades: ['elementary6', 'junior2'],
    title: 'なぜそうなるのか考えよう！',
    figure: () => chips(['📊 実験結果と理論上の確率', '✅ 理解確認', 'THEME COMPLETE!']),
    text: [
      '発見の画面では、今回の実験結果と理論上の確率を比べて、「なぜこの確率になるの？」で樹形図や表を確かめよう。実験結果は毎回変わるので、理論上の確率とぴったり同じにならなくても大丈夫です。',
      '最後に理解確認の問題に答えよう。間違えても何度でも答え直せます。「解説を見る」で答えを確かめることもできます。テーマ実験の結果や成績は保存されません。',
    ],
  },
  // ---------------------------------------------------------------- 発展学習（Ver. 0.9.0。小学6年生以上・中学2年生以上の両方）
  topic('advanced', '🧠', '発展学習', '順列・組合せ・式の組み立て・自動計算・入試チャレンジ'),
  {
    id: 'advanced',
    title: '🧮 数式を組み立てよう！',
    figure: () => chips(['考える！', '式をつくる！', '式をひろげる！', '自動計算！', '答え合わせ！']),
    text: [
      'タイトル画面の「学ぶ」→「発展学習」から「計算で求めよう！ ～順列・組合せ～」を選ぼう。樹形図や表にすべて書き出さなくても、順列・組合せを使って場合の数を計算できるよ。',
      '「チュートリアル」で階乗・順列・組合せの意味を学び、「問題演習」で式を作る練習をしよう。どちらも最初から選べます。結果は保存されません。',
    ],
  },
  {
    title: '公式を作ろう！',
    figure: () => chips(['nPr（順列）', 'nCr（組合せ）', 'n!（階乗）', '整数', '＋ − × ÷', '（ ）', '分数']),
    text: [
      '入力パネルの部品をタップして、問題に合った式を作ろう。数は 0〜9 のキーでそのまま入れられます。nPr・nCr・n! を押すと、n・r を入力する画面が開きます。',
      '入れた部品をタップすると、n・r の変更・P と C の切り替え・削除ができます。「分数」で分子と分母に別々の式を入れられます（確率の問題）。',
    ],
  },
  {
    title: '式をひろげよう！',
    figure: () => chips(['8P3 → □ × □ × □', '8C3 → 分子□□□／分母□□□']),
    text: [
      'じっくりモードでは、入力した公式に合わせて展開式の入力枠が出るよ。8P3 なら3個の枠に 8・7・6 を入れよう。',
      '組合せでは、分子に n から r 個、分母に r から 1 までを入れます。まずは約分する前の式を入力しよう！ 公式がいくつかある式は「式をひろげる」を押すと枠が出ます。',
    ],
  },
  {
    title: '自動計算・答え合わせ',
    figure: () => chips(['🧮 自動計算する', '答え合わせ', '🐢 じっくりモード', '⚡ 立式モード']),
    text: [
      '「自動計算する」で、入力した式をアプリが計算・約分して、途中の式も見せてくれます。何回使っても大丈夫。正しいかどうかは「答え合わせ」で確かめよう（立式と展開式を別々に判定します）。',
      'じっくりモードは展開式も自分で入力します。立式モードは式を作ることに集中でき、展開・約分・計算はアプリが行います。',
    ],
  },
  {
    id: 'exam',
    title: '🎓 入試チャレンジ',
    figure: () => chips(['🔢 整数', '📈 関数', '📐 図形', '🛤️ 道順', '🎮 ゲーム', '🎯 複数条件', '🧮 順列・組合せ', '🚀 大きな数']),
    text: [
      '発展学習メニューの「入試チャレンジ」では、高校入試を想定したオリジナル問題（大問48問・8カテゴリ）に挑戦できるよ。どちらの学習コースでも最初から選べます。結果は保存されません。',
      '設定画面で、問題数・解答方式・学習範囲・難易度（★標準・★★発展・★★★難関・ミックス）・出題方式を選ぼう。出題できる問題の数が表示されます。足りないときは、出せる数だけ出題します。',
    ],
  },
  {
    title: '学習モードと実戦モード',
    figure: () => chips(['📘 学習モード', '✍️ 実戦モード']),
    text: [
      '学習モードでは、小問を順番に解きます。ヒント（3段階）・図の操作体験・「式で計算してみる」（自動計算）・「約分する」が使えます。正解するか解説を見ると、次の小問に進めます。',
      '実戦モードでは、ノートで考えて答えだけを入力します。小問を自由に行き来して入力し、「まとめて答え合わせ」で大問ごとに判定します。答え合わせのあとで、解説を見たり解き直したりできます。',
    ],
  },
  {
    title: '答えの入力',
    figure: () => chips(['整数', '分数（約分して答える）', '図・表をタップして選ぶ', '選択肢', 'y＝ax＋b']),
    text: [
      '答えの形は小問ごとにちがいます。整数・分数はテンキーで入力します。分数は約分して答えよう（約分していないときは「おしい！」と教えてくれます）。',
      '「あてはまる組をすべて選ぼう」のような小問は、左の図や表をタップして選びます。もう一度タップすると選択を外せます。式を作る小問（学習モード）は、「計算で求めよう！」と同じ入力パネルで式を組み立てます。',
    ],
  },
  {
    title: '結果と解き直し',
    figure: () => chips(['◎ 初回で正解', '○ 再挑戦で正解', '△ 解説を確認']),
    text: [
      '結果画面では、初回正解率・自力で正解した小問・解説を確認した小問・ヒントを使った問題・学習時間と、小問ごとの ◎○△ を確認できます。',
      '「間違えた問題を解き直す」（大問ごと）・「同じ問題でもう一度」・「同じ設定で別の問題」から続けて練習しよう。解説から関連するレッスンも開けます。',
    ],
  },
  topic('records', '📊', '学習記録・引継ぎ', '記録の見方・引継ぎコード'),
  {
    title: '学習記録の見方',
    figure: () => h('div', { class: 'help-bars', 'aria-hidden': 'true' }, [['★', 92], ['★★', 78], ['★★★', 55]].map(([l, v]) => h('div', { class: 'help-bars__row' },
      h('span', {}, l), h('span', { class: 'help-bars__bar' }, h('span', { style: { width: `${v}%` } })), h('span', {}, `${v}%`)))),
    text: [
      'タイトル画面の「学習記録」で、解いた問題の数・正解率・カテゴリごとの得意と苦手・まちがえやすいところを確認できます。',
      'おすすめのレッスンやトレーニングから、すぐに復習できます。',
      '学習記録はこのブラウザに保存されます（プレイ途中の解答は保存されません）。',
    ],
  },
  {
    title: '学習記録の引継ぎ',
    figure: () => h('div', { class: 'help-code', 'aria-hidden': 'true' }, 'PB2.z.H4sIAAAA…'),
    text: [
      '「設定・データ管理」で引継ぎコードを発行すると、別の端末やブラウザに学習記録を引き継げます。',
      'コードは発行した時点の記録です。新しく学習したら、もう一度発行してください。',
      '学習履歴（最近の学習の一覧）と、記録の日時は引き継ぎません。',
      'コードには学習記録が入っているので、他の人に見せないようにしましょう。',
    ],
  },
];

/** 項目の一覧に並べる順（タイトル画面のモードの並びに合わせる） */
const TOPIC_ORDER = ['basics', 'operate', 'counting', 'probability', 'quest', 'rank', 'challenge', 'lab', 'theme', 'advanced', 'records'];

/** HELP_ITEMS を項目ごとにまとめる（項目の目印のあとに続くページが、その項目のページ） */
const ALL_TOPICS = (() => {
  const topics = [];
  for (const item of HELP_ITEMS) {
    if (item.topicId) topics.push({ ...item, pages: [] });
    else topics.at(-1).pages.push(item);
  }
  return topics.sort((a, b) => TOPIC_ORDER.indexOf(a.topicId) - TOPIC_ORDER.indexOf(b.topicId));
})();

/** 項目の目印 */
function topic(topicId, icon, name, description) {
  return { topicId, icon, name, description };
}

/**
 * あそびかた。最初に項目の一覧（メニュー）を開き、選んだ項目のページだけを順に見る。
 * @param {object} [o] { startAt: 最初に開く項目またはページの id（'quest'・'lab' など。指定するとメニューを通さずにその項目を開く）,
 *   grade: 学習コース（grades の指定があるページは、そのコースのときだけ表示する。確率実験室は両方のコース） }
 */
export function openHelp(screens, o = {}) {
  // 学習コースの指定がなければ、いま選んでいる学習コース（app.js が html の data-course-theme に入れる）
  const TOPICS = topicsForGrade(o.grade ?? globalThis.document?.documentElement?.dataset.courseTheme);
  const body = h('div', { class: 'help' });
  let modal;
  /** いま開いている項目（null ならメニュー）とページ */
  let current = null;
  let page = 0;

  const start = o.startAt ? TOPICS.find((t) => t.topicId === o.startAt || t.pages.some((p) => p.id === o.startAt)) : null;
  if (start) {
    current = start;
    page = Math.max(0, start.pages.findIndex((p) => p.id === o.startAt));
  }

  const closeButton = (primary) => h('button', {
    type: 'button', class: `btn ${primary ? 'btn--primary' : 'btn--ghost'} help__close`, onClick: () => modal.close(), dataset: { action: 'close-help', sfx: 'cancel' },
  }, '閉じる');

  const openTopic = (t) => { current = t; page = 0; render(); };
  const toMenu = () => { current = null; render(); };

  const renderMenu = () => {
    body.replaceChildren(
      h('p', { class: 'help__lead' }, '知りたい項目を選ぼう！'),
      h('ul', { class: 'help-menu' }, TOPICS.map((t) => h('li', {},
        h('button', {
          type: 'button', class: 'help-menu__item', onClick: () => openTopic(t), dataset: { helpTopic: t.topicId, sfx: 'page' },
        },
        h('span', { class: 'help-menu__icon', 'aria-hidden': 'true' }, t.icon),
        h('span', { class: 'help-menu__text' },
          h('span', { class: 'help-menu__name' }, t.name),
          h('span', { class: 'help-menu__desc' }, t.description)),
        h('span', { class: 'help-menu__count' }, `${t.pages.length}ページ`))))),
    );
    modal.element.querySelector('.modal__actions').replaceChildren(closeButton(false));
  };

  const renderTopic = () => {
    const pages = current.pages;
    const p = pages[page];
    const isLast = page === pages.length - 1;
    body.replaceChildren(
      h('div', { class: 'help__topic-bar' },
        h('button', {
          type: 'button', class: 'btn btn--ghost btn--small help__back', onClick: toMenu, dataset: { action: 'help-menu', sfx: 'cancel' },
        }, '‹ 項目一覧'),
        h('span', { class: 'help__topic-name' }, `${current.icon} ${current.name}`)),
      h('div', { class: 'help__page-title' }, p.title),
      h('div', { class: 'help-figure' }, p.figure()),
      ...p.text.map((t) => h('p', { class: 'help__text' }, t)),
      pages.length > 1
        ? h('div', { class: 'help__dots', 'aria-hidden': 'true' }, pages.map((_, i) => h('span', { class: i === page ? 'is-current' : '' })))
        : null,
    );
    const actions = modal.element.querySelector('.modal__actions');
    actions.replaceChildren(
      closeButton(false),
      h('div', { class: 'help__nav' },
        h('button', {
          type: 'button', class: 'btn btn--secondary', disabled: page === 0, onClick: () => { page -= 1; render(); }, dataset: { action: 'prev', sfx: 'page' },
        }, '前へ'),
        h('span', { class: 'help__page-number', 'aria-live': 'polite' }, `${page + 1} / ${pages.length}`),
        // 項目の最後のページでは「次へ」の代わりに「項目一覧へ」
        isLast
          ? h('button', {
            type: 'button', class: 'btn btn--primary', onClick: toMenu, dataset: { action: 'help-menu-end', sfx: 'cancel' },
          }, '項目一覧へ')
          : h('button', {
            type: 'button', class: 'btn btn--primary', onClick: () => { page += 1; render(); }, dataset: { action: 'next', sfx: 'page' },
          }, '次へ')),
    );
  };

  const render = () => {
    if (current) renderTopic();
    else renderMenu();
    // ページ・項目を切り替えたら、本文を先頭から表示する
    const scroller = body.closest('.modal__body');
    if (scroller) scroller.scrollTop = 0;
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

/** 学習コースに合わせた項目（ページが1つもない項目は除く） */
export function topicsForGrade(grade) {
  return ALL_TOPICS
    .map((t) => ({ ...t, pages: t.pages.filter((p) => !p.grades || p.grades.includes(grade)) }))
    .filter((t) => t.pages.length > 0);
}

/** 学習コースに合わせたページ（grade を指定しないときは、コースの指定があるページを除く） */
export function pagesForGrade(grade) {
  return topicsForGrade(grade).flatMap((t) => t.pages);
}

export const HELP_PAGE_COUNT = pagesForGrade().length;
