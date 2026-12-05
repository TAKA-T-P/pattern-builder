/**
 * エンディング演出の画面（Ver. 0.7.6）。画面の上に全画面で重ねて表示し、終わったら（スキップしたら）onDone を呼ぶ。
 *
 * - 音楽は HTMLAudioElement で流す（効果音の ON/OFF・音量に従う。🔇 のときは音を出さずに演出だけ流す）。
 *   ブラウザの自動再生の制限で音楽を始められないときは「♪ 音楽を再生」ボタンを出す（演出はそのまま進める）
 * - 項目（モンスター・称号）は下から上へスクロールする。パターン・クエストは、画面の中央付近にいるモンスターが
 *   登場するステージに合わせて背景を切り替える（ワールドの色のテーマ＋ステージごとの明るさ・角度）。
 *   パーフェクトチャレンジの背景は星空
 * - 最後に「製作　T.TAKEMOTO / KEC Glows」を表示し、暗くして終わる。Esc・「スキップ」で終了できる
 */
import { h } from '../utils/helpers.js';
import { soundManager } from '../audio/sound-manager.js';
import { renderSoundToggle } from './sound-toggle.js';
import { ENDING_CREDIT, endingTimeline } from '../ending/endings.js';

const pad3 = (n) => String(n).padStart(3, '0');
const pad2 = (n) => String(n).padStart(2, '0');

/** 効果音の設定から音楽の音量を求める（OFF・0% は 0） */
function musicVolume() {
  const s = soundManager.getSettings();
  if (!s.enabled || !(s.volume > 0)) return 0;
  return Math.min(1, (s.volume / 100) ** 1.2);
}

function monsterCard(item) {
  const figure = item.image
    ? h('img', { class: 'ending-card__image', src: item.image, alt: '' })
    : h('span', { class: 'ending-card__icon', 'aria-hidden': 'true' }, item.icon);
  return h('li', { class: `ending-card ending-card--monster${item.isBoss ? ' is-boss' : ''}`, dataset: { key: item.key } },
    figure,
    h('span', { class: 'ending-card__body' },
      h('span', { class: 'ending-card__no' }, `No.${pad3(item.number)}${item.isBoss ? '　BOSS' : ''}`),
      h('span', { class: 'ending-card__name' }, item.name),
      h('span', { class: 'ending-card__place' },
        `${item.worldIcon} WORLD ${pad2(item.worldNumber)} ${item.worldName}　${item.isBoss ? 'BOSS' : `STAGE ${item.stageNumber}`}`)));
}

function titleCard(item) {
  return h('li', { class: 'ending-card ending-card--title', dataset: { key: item.key } },
    h('span', { class: 'ending-card__icon', 'aria-hidden': 'true' }, item.icon),
    h('span', { class: 'ending-card__body' },
      h('span', { class: 'ending-card__no' }, `称号 ${pad2(item.number)}`),
      h('span', { class: 'ending-card__name' }, item.name),
      h('span', { class: 'ending-card__place' }, `パーフェクト累計${item.perfects}回${item.stars ? `・★${item.stars}個` : ''}以上`)));
}

/**
 * エンディングを流す。
 * @param {object} o { ending（endings.js の定義）, items（endingItems の結果）, onDone() }
 * @returns {{ finish: function, element: HTMLElement }}
 */
export function playEnding({ ending, items, onDone }) {
  soundManager.stopAll();
  const timeline = endingTimeline(ending.seconds);
  const isQuest = ending.kind === 'quest';
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;

  const bgLayers = isQuest
    ? [h('div', { class: 'ending__bg' }), h('div', { class: 'ending__bg' })]
    : [h('div', { class: 'ending__sky' }), h('div', { class: 'ending__stars ending__stars--a' }), h('div', { class: 'ending__stars ending__stars--b' })];
  const header = h('li', { class: 'ending__head' },
    h('span', { class: 'ending__brand' }, isQuest ? 'PATTERN QUEST' : 'PATTERN BUILDER'),
    h('span', { class: 'ending__heading' }, ending.heading),
    h('span', { class: 'ending__subheading' }, ending.subheading),
    h('span', { class: 'ending__lead' }, isQuest ? '冒険で出会ったモンスターたち' : '10の称号をすべて手に入れた！'));
  const track = h('ol', { class: 'ending__track' }, header, items.map((it) => (it.kind === 'monster' ? monsterCard(it) : titleCard(it))));
  const viewport = h('div', { class: 'ending__viewport', 'aria-hidden': 'true' }, track);
  const credit = h('p', { class: 'ending__credit' }, ENDING_CREDIT);
  const curtain = h('div', { class: 'ending__curtain' });
  const musicButton = h('button', {
    type: 'button', class: 'btn btn--primary ending__music', hidden: true, dataset: { sfx: 'none', action: 'ending-music' },
    onClick: () => startMusic(true),
  }, '♪ 音楽を再生');
  const skip = h('button', {
    type: 'button', class: 'btn ending__skip', dataset: { action: 'ending-skip', sfx: 'none' }, onClick: () => finish('skip'),
  }, 'スキップ ⏭');
  const root = h('div', {
    class: `ending ending--${ending.kind}${reduced ? ' is-reduced' : ''}`,
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': `エンディング：${ending.label}`,
    dataset: { ending: ending.id },
  },
  ...bgLayers,
  viewport,
  credit,
  curtain,
  h('div', { class: 'ending__controls' }, renderSoundToggle('ending__sound'), skip),
  musicButton,
  h('p', { class: 'visually-hidden', role: 'status' }, `${ending.heading} ${ending.subheading} ${ENDING_CREDIT}`));
  document.body.append(root);
  document.body.classList.add('is-ending');
  skip.focus({ preventScroll: true });

  // ---------------------------------------------------------------- 音楽
  const audio = new Audio();
  audio.preload = 'auto';
  audio.src = ending.audio;
  let fade = 1;
  const applyVolume = () => {
    const v = musicVolume();
    audio.muted = v === 0;
    audio.volume = Math.max(0, Math.min(1, v * fade));
  };
  applyVolume();
  const offSound = soundManager.subscribe(() => applyVolume());
  function startMusic(fromButton = false) {
    if (done) return;
    try {
      // 途中から再生するときも、演出の経過時間に合わせる
      if (started) audio.currentTime = Math.min(elapsed(), ending.seconds);
    } catch { /* 読み込み前 */ }
    const p = audio.play();
    if (p?.then) {
      p.then(() => { musicButton.hidden = true; }).catch(() => {
        // 音を出さない設定のときは、ボタンを出さない（演出だけ流す）
        musicButton.hidden = fromButton ? musicButton.hidden : musicVolume() === 0;
      });
    }
  }

  // ---------------------------------------------------------------- 進行
  let done = false;
  let started = false;
  let startAt = 0;
  let raf = 0;
  let currentKey = null;
  let activeLayer = 0;
  const elapsed = () => (started ? (performance.now() - startAt) / 1000 : 0);

  function setBackground(item) {
    if (!isQuest || !item || item.key === currentKey) return;
    currentKey = item.key;
    const next = bgLayers[1 - activeLayer];
    next.dataset.worldTheme = item.worldId;
    next.dataset.stage = String(item.stageNumber);
    next.classList.add('is-active');
    bgLayers[activeLayer].classList.remove('is-active');
    activeLayer = 1 - activeLayer;
  }
  const cards = [...track.querySelectorAll('.ending-card')];
  const itemByKey = new Map(items.map((it) => [it.key, it]));
  setBackground(items[0]);

  function frame() {
    if (done) return;
    const t = elapsed();
    const vh = viewport.clientHeight;
    const th = track.scrollHeight;
    const p = Math.max(0, Math.min(1, t / timeline.scrollEnd));
    const y = vh - p * (vh + th);
    track.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
    // 画面の中央に最も近いモンスターのステージの背景
    if (isQuest) {
      const center = vh / 2;
      let best = null;
      let bestD = Infinity;
      for (const c of cards) {
        const mid = c.offsetTop + y + c.offsetHeight / 2;
        const d = Math.abs(mid - center);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      if (best && (best.offsetTop + y) < vh) setBackground(itemByKey.get(best.dataset.key));
    }
    if (t >= timeline.creditAt) credit.classList.add('is-shown');
    if (t >= timeline.total - 1.2) curtain.classList.add('is-shown');
    const f = t >= timeline.fadeOutAt ? Math.max(0, 1 - (t - timeline.fadeOutAt) / timeline.fadeOut) : 1;
    if (f !== fade) {
      fade = f;
      applyVolume();
    }
    if (t >= timeline.total) {
      finish('end');
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  function begin() {
    if (started || done) return;
    started = true;
    startAt = performance.now();
    raf = requestAnimationFrame(frame);
  }

  // 音楽の読み込みを少しだけ待ってから始める（読み込めない・自動再生できないときも演出は始める）
  const waitTimer = setTimeout(begin, 1500);
  audio.addEventListener('playing', () => {
    clearTimeout(waitTimer);
    begin();
  }, { once: true });
  audio.addEventListener('error', () => {
    clearTimeout(waitTimer);
    begin();
  }, { once: true });
  startMusic();

  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      finish('skip');
    } else if (e.key === 'Tab') {
      // フォーカスを演出の中に留める
      const focusables = [...root.querySelectorAll('button:not([hidden])')];
      if (!focusables.length) return;
      const i = focusables.indexOf(document.activeElement);
      e.preventDefault();
      focusables[(i + (e.shiftKey ? -1 : 1) + focusables.length) % focusables.length].focus();
    }
  };
  document.addEventListener('keydown', onKey, true);

  function finish(reason = 'end') {
    if (done) return;
    done = true;
    clearTimeout(waitTimer);
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey, true);
    offSound();
    try {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    } catch { /* 無視 */ }
    root.remove();
    document.body.classList.remove('is-ending');
    onDone?.(reason);
  }

  return { finish, element: root, get elapsed() { return elapsed(); } };
}

/**
 * 見たエンディングを選んで見返す（タイトル画面の👑）。
 * @param {ScreenManager} screens
 * @param {object} o { endings（見たエンディングの定義）, onPlay(id) }
 */
export function openEndingPicker(screens, { endings, onPlay }) {
  const modal = screens.openModal({
    title: '👑 エンディングを見る',
    className: 'ending-picker',
    body: h('div', { class: 'ending-picker__body' },
      h('p', { class: 'ending-picker__lead' }, 'これまでに見たエンディングを、もう一度見られます。'),
      h('ul', { class: 'ending-picker__list' },
        endings.map((e) => h('li', {},
          h('button', {
            type: 'button',
            class: 'btn btn--secondary ending-picker__item',
            dataset: { endingId: e.id, sfx: 'confirm' },
            onClick: () => {
              modal.close('select');
              onPlay(e.id);
            },
          },
          h('span', { class: 'ending-picker__icon', 'aria-hidden': 'true' }, e.icon),
          h('span', { class: 'ending-picker__text' },
            h('span', { class: 'ending-picker__name' }, e.label),
            h('span', { class: 'ending-picker__meta' }, `${e.condition}（${e.seconds}秒）`))))))),
    actions: [{ label: '閉じる', id: 'close', sfx: 'cancel', onClick: (close) => close('button') }],
  });
  return modal;
}
