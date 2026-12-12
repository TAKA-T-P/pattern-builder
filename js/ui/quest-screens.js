/**
 * パターン・クエスト（第6-B段階）の画面：ワールド選択・ステージ選択・ステージ情報・敵の出現・バトルの見出し・結果・ふりかえり。
 * ゲームの進行（ハート・敵のHP・スター・記録）は js/quest/ のモジュールが持ち、ここでは表示と操作の受け付けだけを行う。
 */
import { h, clearElement, prefersReducedMotion } from '../utils/helpers.js';
import { renderQuestionText } from '../utils/question-text.js';
import { renderSoundToggle } from './sound-toggle.js';
import { buildExplanation, openExplanation } from './explanation-view.js';
import { createOptionFigure, renderUniform } from './rank-figure.js';
import { renderFraction } from './fraction-view.js';
import {
  MISSIONS, QUEST_RESULT, QUEST_RESULT_LABELS, QUEST_RESULT_MARKS, QUEST_TIMING, STAR_RULES,
} from '../quest/quest-config.js';
import { stageMission, stageQuestionCount } from '../quest/quest-catalog.js';
import {
  bestStarsOf, stageStatus, unlockConditionText, worldStars, worldStatus,
} from '../quest/quest-unlocks.js';
import { starText } from '../quest/quest-stars.js';
import { QUEST_CHAPTERS, chapterOf, chapterProgress } from '../quest/monster-collection.js';

const pad2 = (n) => String(n).padStart(2, '0');
export const worldCode = (w) => `WORLD ${pad2(w.number)}`;
export const stageCode = (stage) => (stage.isBoss ? 'BOSS' : `STAGE ${stage.number}`);

/** ★の表示（獲得したものは色つき） */
export function renderStars(n, { size = 'md', label = null } = {}) {
  const k = Math.max(0, Math.min(STAR_RULES.max, n));
  return h('span', {
    class: `quest-stars quest-stars--${size}`, 'aria-label': label ?? `スター ${k} / ${STAR_RULES.max}`, dataset: { stars: String(k) },
  }, Array.from({ length: STAR_RULES.max }, (_, i) => h('span', { class: `quest-star${i < k ? ' is-on' : ''}`, 'aria-hidden': 'true' }, i < k ? '★' : '☆')));
}

/** ワールドのテーマ（css/quest.css の [data-world-theme]）。画像が指定されていれば背景に使う */
export function worldThemeAttrs(world) {
  return world ? { 'data-world-theme': world.id } : {};
}

function worldImageStyle(world) {
  return world?.image ? { backgroundImage: `url("${encodeURI(world.image)}")` } : null;
}

/** 敵のアイコン（画像が用意されたら差し替えられるように、image があれば画像を使う） */
export function renderEnemyIcon(enemy, cls = '') {
  if (enemy?.image) return h('img', { class: `quest-enemy-icon ${cls}`, src: enemy.image, alt: '' });
  return h('span', { class: `quest-enemy-icon ${cls}`, 'aria-hidden': 'true' }, enemy?.icon ?? '👾');
}

function topbar(title, english, { onBack, backLabel = '‹ もどる', extra = null }) {
  return h('header', { class: 'quest-topbar' },
    h('button', {
      type: 'button', class: 'btn btn--ghost btn--icon quest-topbar__back', dataset: { action: 'quest-back', sfx: 'cancel' }, onClick: onBack,
    }, backLabel),
    h('div', { class: 'quest-topbar__title' },
      h('h1', { class: 'quest-topbar__name', 'data-autofocus': '', tabindex: '-1' }, title),
      english ? h('span', { class: 'quest-topbar__english' }, english) : null),
    extra,
    renderSoundToggle('quest-topbar__sound'));
}

// ------------------------------------------------------------------ ワールド選択
const WORLD_STATUS = {
  'coming-soon': { label: 'COMING SOON', icon: '🚧' },
  locked: { label: '未解放', icon: '🔒' },
  open: { label: '解放', icon: '🚩' },
  'in-progress': { label: '攻略中', icon: '⚔️' },
  cleared: { label: 'CLEAR!', icon: '🏅' },
  complete: { label: 'COMPLETE!', icon: '👑' },
};

/**
 * @param {object} o { catalog, records, grade, progress（questProgress）, onWorld(worldId), onBack, onHelp }
 */
export function renderQuestWorldMap(container, o) {
  const { catalog, records, progress } = o;
  const worlds = catalog.worldsForGrade(o.grade);
  const worldCard = (w) => {
    const status = worldStatus(catalog, records, w.id);
    const st = WORLD_STATUS[status];
    const playable = status !== 'coming-soon' && status !== 'locked';
    const stars = worldStars(catalog, records, w.id);
    const body = [
      h('span', { class: 'quest-world__icon', 'aria-hidden': 'true' }, w.icon),
      h('span', { class: 'quest-world__body' },
        h('span', { class: 'quest-world__code' }, worldCode(w)),
        h('span', { class: 'quest-world__name' }, w.name),
        status === 'locked' ? h('span', { class: 'quest-world__cond' }, `🔒 ${unlockConditionText(catalog, w.id)}`) : null,
        status === 'coming-soon' ? h('span', { class: 'quest-world__cond' }, '開発中のワールドです') : null,
        playable ? h('span', { class: 'quest-world__desc' }, w.description) : null),
      h('span', { class: 'quest-world__side' },
        h('span', { class: `quest-badge quest-badge--${status}` }, `${st.icon} ${st.label}`),
        playable ? h('span', { class: 'quest-world__stars' }, `⭐ ${stars.stars} / ${stars.max}`) : null),
    ];
    const attrs = {
      class: `quest-world is-${status}${w.image ? ' has-image' : ''}`, dataset: { questWorld: w.id, status }, ...worldThemeAttrs(w), style: worldImageStyle(w),
    };
    return h('li', { class: 'quest-world-list__item' }, playable
      ? h('button', { type: 'button', ...attrs, onClick: () => o.onWorld(w.id) }, ...body)
      : h('div', { ...attrs, 'aria-disabled': 'true' }, ...body));
  };
  // CHAPTER 1 場合の数編（WORLD 01〜04）・CHAPTER 2 確率編（WORLD 05〜10）。小6以上は CHAPTER 1 だけ
  const chapters = QUEST_CHAPTERS.map((c) => ({ chapter: c, worlds: worlds.filter((w) => chapterOf(w) === c.id) })).filter((g) => g.worlds.length);
  const root = h('div', { class: 'quest quest-worlds' },
    topbar('パターン・クエスト', 'PATTERN QUEST', {
      onBack: o.onBack,
      extra: h('button', {
        type: 'button', class: 'btn btn--ghost btn--icon quest-topbar__help', 'aria-label': 'クエストのあそびかた', dataset: { action: 'quest-help' }, onClick: o.onHelp,
      }, '？'),
    }),
    h('section', { class: 'quest-summary', 'aria-label': '攻略状況' },
      h('span', { class: 'quest-summary__item quest-summary__stars', dataset: { questTotalStars: `${progress.stars}/${progress.maxStars}` } },
        h('span', { class: 'quest-summary__label' }, 'スター'), `⭐ ${progress.stars} / ${progress.maxStars}`),
      h('span', { class: 'quest-summary__item', dataset: { questWorldsCleared: `${progress.clearedWorlds}/${progress.playableWorlds}` } },
        h('span', { class: 'quest-summary__label' }, 'ワールド'), `${progress.clearedWorlds} / ${progress.playableWorlds} 攻略`),
      // 「ステージ ○ / ○ クリア」はモンスター図鑑の数と同じになるので表示しない
    ),
    // モンスターの数は下の「モンスター図鑑」ボタンに表示する（Ver. 0.7.5 で重複していた「モンスター ○ / ○」を削除）
    o.onCollection ? h('button', {
      type: 'button', class: 'btn btn--secondary quest-collection-link', dataset: { action: 'quest-collection', questCollectionCount: `${progress.defeatedEnemies}/${progress.totalEnemies}` }, onClick: o.onCollection,
    }, h('span', { 'aria-hidden': 'true' }, '📖 '), 'モンスター図鑑', h('span', { class: 'quest-collection-link__count' }, `${progress.defeatedEnemies} / ${progress.totalEnemies}`)) : null,
    ...chapters.map(({ chapter, worlds: list }) => {
      const cp = chapterProgress(catalog, records, chapter.id, o.grade);
      return h('section', { class: `quest-chapter quest-chapter--${chapter.id}`, dataset: { questChapter: String(chapter.id) }, 'aria-label': `${chapter.code} ${chapter.name}` },
        h('h2', { class: 'quest-chapter__title' },
          h('span', { class: 'quest-chapter__code' }, chapter.code),
          h('span', { class: 'quest-chapter__name' }, chapter.name),
          h('span', { class: 'quest-chapter__meta' }, `WORLD ${pad2(list[0].number)}〜${pad2(list[list.length - 1].number)}　⭐ ${cp.stars} / ${cp.maxStars}`),
          cp.worlds > 0 && cp.clearedWorlds === cp.worlds ? h('span', { class: 'quest-badge quest-badge--cleared' }, '🏆 CHAPTER CLEAR!') : null),
        h('ol', { class: 'quest-world-list', 'aria-label': `${chapter.name}のワールド一覧` }, list.map(worldCard)));
    }));
  container.append(root);
  if (o.focusWorldId) {
    const el = root.querySelector(`[data-quest-world="${o.focusWorldId}"]`);
    el?.scrollIntoView?.({ block: 'center' });
    el?.focus?.({ preventScroll: true });
  }
  return root;
}

// ------------------------------------------------------------------ ステージ選択
function stageLockText(catalog, stage) {
  const names = (stage.prerequisiteStageIds ?? []).map((id) => catalog.stage(id)).filter(Boolean);
  if (stage.isBoss) return 'STAGE 1〜4 をすべてクリアすると解放';
  return names.length ? `${names.map((s) => stageCode(s)).join('・')} をクリアすると解放` : '';
}

/**
 * @param {object} o { catalog, records, world, onStage(stageId), onBack, focusStageId }
 */
export function renderQuestStageSelect(container, o) {
  const { catalog, records, world } = o;
  const stages = catalog.stagesOfWorld(world.id);
  const ws = worldStars(catalog, records, world.id);
  const status = worldStatus(catalog, records, world.id);
  const root = h('div', { class: 'quest quest-stages', ...worldThemeAttrs(world) },
    topbar(`${world.icon} ${world.name}`, worldCode(world), {
      onBack: o.onBack,
      extra: h('span', { class: 'quest-topbar__stars', dataset: { questWorldStars: `${ws.stars}/${ws.max}` } }, `⭐ ${ws.stars} / ${ws.max}`),
    }),
    status === 'complete' ? h('p', { class: 'quest-world-banner is-complete' }, '👑 WORLD COMPLETE! すべてのステージで★3を獲得！')
      : status === 'cleared' ? h('p', { class: 'quest-world-banner is-cleared' }, '🏅 WORLD CLEAR! ★3を目指して、もう一度挑戦してみよう！')
        : h('p', { class: 'quest-world-banner' }, `${world.icon} ${world.description}`),
    h('ol', { class: 'quest-path', 'aria-label': 'ステージ一覧' }, stages.map((stage, i) => {
      const st = stageStatus(catalog, records, stage.id);
      const enemy = catalog.enemy(stage.enemyId);
      const mission = stageMission(stage);
      const best = bestStarsOf(records, stage.id);
      const open = st !== 'locked' && st !== 'coming-soon';
      const inner = [
        h('span', { class: 'quest-stage__code' }, stageCode(stage)),
        h('span', { class: 'quest-stage__enemy' }, open ? renderEnemyIcon(enemy) : h('span', { class: 'quest-enemy-icon', 'aria-hidden': 'true' }, st === 'locked' ? '🔒' : '🚧')),
        h('span', { class: 'quest-stage__body' },
          h('span', { class: 'quest-stage__name' }, stage.name),
          open ? h('span', { class: 'quest-stage__mission' }, `${mission.icon} ${mission.label}`) : null,
          open ? h('span', { class: 'quest-stage__meta' }, `難易度 ${stage.difficultyLabel ?? '★'}・${stageQuestionCount(stage)}問`) : null,
          st === 'locked' ? h('span', { class: 'quest-stage__cond' }, stageLockText(catalog, stage)) : null,
          st === 'coming-soon' ? h('span', { class: 'quest-stage__cond' }, 'COMING SOON') : null),
        open ? h('span', { class: 'quest-stage__side' },
          renderStars(best, { size: 'sm' }),
          best === 0 ? h('span', { class: 'quest-badge quest-badge--open' }, 'NEW') : null) : null,
      ];
      return h('li', { class: `quest-path__item${stage.isBoss ? ' is-boss' : ''}`, style: { '--i': String(i) } }, open
        ? h('button', {
          type: 'button', class: `quest-stage is-${st}${stage.isBoss ? ' quest-stage--boss' : ''}`, dataset: { questStage: stage.id, status: st }, onClick: () => o.onStage(stage.id),
        }, ...inner)
        : h('div', { class: `quest-stage is-${st}${stage.isBoss ? ' quest-stage--boss' : ''}`, dataset: { questStage: stage.id, status: st }, 'aria-disabled': 'true' }, ...inner));
    })));
  container.append(root);
  if (o.focusStageId) root.querySelector(`[data-quest-stage="${o.focusStageId}"]`)?.focus?.({ preventScroll: false });
  return root;
}

/** ステージ情報（バトル前の確認）。バトル開始で onStart */
export function openStageInfo(screens, o) {
  const { stage, enemy, world, best } = o;
  const mission = stageMission(stage);
  const count = stageQuestionCount(stage);
  const missions = [...new Set(stage.questions.map((q) => q.mission))].map((id) => MISSIONS[id]).filter(Boolean);
  const body = h('div', { class: `quest-info${stage.isBoss ? ' is-boss' : ''}`, ...worldThemeAttrs(world), dataset: { questInfo: stage.id } },
    h('div', { class: 'quest-info__enemy' },
      renderEnemyIcon(enemy, 'quest-info__icon'),
      h('div', {},
        h('p', { class: 'quest-info__where' }, `${worldCode(world)}　${stageCode(stage)}`),
        h('p', { class: 'quest-info__enemy-name' }, enemy?.name ?? ''),
        h('p', { class: 'quest-info__enemy-desc' }, enemy?.description ?? ''))),
    h('dl', { class: 'quest-info__list' },
      h('dt', {}, 'ミッション'), h('dd', {}, `${mission.icon} ${mission.label}`,
        missions.length > 1 ? h('span', { class: 'quest-info__sub' }, `（${missions.map((m) => m.label).join('・')}）`) : null),
      h('dt', {}, '内容'), h('dd', {}, missions.map((m) => m.description).join('／')),
      h('dt', {}, '問題数'), h('dd', {}, `${count}問`),
      h('dt', {}, 'あなたのハート'), h('dd', { class: 'quest-info__hearts' }, '❤️'.repeat(o.playerHp), ` ${o.playerHp}`),
      h('dt', {}, '敵のHP'), h('dd', {}, `${count}`),
      h('dt', {}, 'クリア条件'), h('dd', {}, `ハートが残っているうちに、${count}問すべてに正解して敵のHPを0にしよう！`),
      h('dt', {}, '最高記録'), h('dd', {}, best > 0 ? renderStars(best, { size: 'sm' }) : 'まだクリアしていません')),
    h('ul', { class: 'quest-info__notes' },
      h('li', {}, 'まちがえるとハートが1つへるよ（約分が足りないときはへらないよ）。'),
      h('li', {}, 'ヒントは使えるけれど、使うと最高評価は★1になるよ。'),
      h('li', {}, '時間制限はないよ。じっくり考えよう！')));
  return screens.openModal({
    title: stage.name,
    className: 'modal--quest-info',
    body,
    actions: [
      { label: 'もどる', variant: 'secondary', id: 'back', sfx: 'cancel', onClick: (close) => close('back') },
      {
        label: '⚔️ バトル開始', variant: 'primary', id: 'start', sfx: 'none', onClick: (close) => { close('start'); o.onStart(); },
      },
    ],
  });
}

// ------------------------------------------------------------------ 敵の出現
/**
 * 敵の出現の演出（0.8〜1.2秒、ボスは1.5秒。動きを減らす設定では短く）。タップで飛ばせる。onDone は1回だけ。
 */
export function renderQuestIntro(container, { session, onDone }) {
  const { enemy, stage, world } = session;
  const mission = stageMission(stage);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    onDone();
  };
  const root = h('div', {
    class: `quest quest-intro${session.isBoss ? ' is-boss' : ''}`, ...worldThemeAttrs(world), dataset: { questIntro: session.stageId }, role: 'button', tabindex: '0', 'aria-label': 'タップしてバトルを始める', onClick: finish,
  },
  h('p', { class: 'quest-intro__where' }, `${worldCode(world)}　${stageCode(stage)}　${stage.name}`),
  session.isBoss ? h('p', { class: 'quest-intro__boss' }, 'BOSS BATTLE!') : null,
  renderEnemyIcon(enemy, 'quest-intro__enemy'),
  h('p', { class: 'quest-intro__text', role: 'status' }, `${enemy?.name ?? 'モンスター'}が あらわれた！`),
  h('p', { class: 'quest-intro__mission' }, `${mission.icon} ${mission.label}`));
  container.append(root);
  const ms = prefersReducedMotion() ? QUEST_TIMING.reducedIntroMs : (session.isBoss ? QUEST_TIMING.bossIntroMs : QUEST_TIMING.introMs);
  const timer = setTimeout(finish, ms);
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); finish(); } });
  root.focus({ preventScroll: true });
  return () => { done = true; clearTimeout(timer); };
}

// ------------------------------------------------------------------ バトルの見出し
function heartsEl(session) {
  return h('span', {
    class: 'quest-hud__hearts', role: 'img', 'aria-label': `ハート ${session.playerHp} / ${session.playerMaxHp}`, dataset: { questHearts: String(session.playerHp) },
  }, Array.from({ length: session.playerMaxHp }, (_, i) => h('span', { class: `quest-heart${i < session.playerHp ? ' is-on' : ''}`, 'aria-hidden': 'true' }, i < session.playerHp ? '❤️' : '🤍')));
}

function enemyHpEl(session) {
  const ratio = session.enemyMaxHp ? session.enemyHp / session.enemyMaxHp : 0;
  return h('span', { class: 'quest-hud__enemy-hp', role: 'img', 'aria-label': `敵のHP ${session.enemyHp} / ${session.enemyMaxHp}`, dataset: { questEnemyHp: String(session.enemyHp) } },
    h('span', { class: 'quest-hpbar', 'aria-hidden': 'true' }, h('span', { class: 'quest-hpbar__fill', style: { width: `${ratio * 100}%` } })),
    h('span', { class: 'quest-hud__hp-text', 'aria-hidden': 'true' }, `HP ${session.enemyHp}/${session.enemyMaxHp}`));
}

/**
 * バトルの見出し（もどる・ワールドとステージ・ミッション・ハート・敵のHP・問題番号・ミュート・あそびかた）。
 * PlayScreen の buildHeader・ジャッジの画面の両方で使う。update() でハートと敵のHPだけを描き直す。
 */
export function renderBattleHeader(session, o) {
  const item = session.items[session.currentQuestionIndex];
  const mission = MISSIONS[item?.mission] ?? stageMission(session.stage);
  const hearts = heartsEl(session);
  const hp = enemyHpEl(session);
  const toast = h('div', { class: 'quest-hud__toast', 'aria-live': 'assertive' });
  const enemyBox = h('div', { class: 'quest-hud__enemy', dataset: { questEnemy: session.enemyId } },
    renderEnemyIcon(session.enemy, 'quest-hud__enemy-icon'),
    h('span', { class: 'quest-hud__enemy-name' }, session.enemy?.name ?? ''),
    hp);
  const playerBox = h('div', { class: 'quest-hud__player' }, hearts);
  const header = h('header', { class: `play-header quest-hud${session.isBoss ? ' is-boss' : ''}${session.isDeveloperMode ? ' is-dev' : ''}`, ...worldThemeAttrs(session.world), dataset: { questHud: '' } },
    h('button', {
      type: 'button', class: 'btn btn--ghost btn--icon play-header__back quest-hud__back', 'aria-label': 'クエストを途中で終了する', dataset: { action: 'quit', sfx: 'cancel' }, onClick: o.onBack,
    }, '‹ もどる'),
    h('div', { class: 'quest-hud__where' },
      h('span', { class: 'quest-hud__code' }, `${pad2(session.world?.number ?? 0)}-${session.isBoss ? 'BOSS' : session.stage.number}`),
      h('span', { class: 'quest-hud__mission', title: mission.label }, h('span', { 'aria-hidden': 'true' }, `${mission.icon} `), mission.label)),
    playerBox,
    enemyBox,
    o.restoreEl ?? null,
    h('span', { class: 'quest-hud__count', 'aria-label': `${session.items.length}問中${session.currentQuestionIndex + 1}問目` },
      h('strong', {}, String(session.currentQuestionIndex + 1)), ` / ${session.items.length}`),
    session.isDeveloperMode ? h('span', { class: 'quest-hud__dev' }, 'DEV') : null,
    o.devExtra ?? null,
    renderSoundToggle('play-header__sound'),
    o.onHelp ? h('button', {
      type: 'button', class: 'btn btn--ghost btn--icon play-header__help', 'aria-label': 'あそびかた', onClick: o.onHelp,
    }, '？') : null,
    toast);
  // ハートと敵のHPを描き直す（要素を置き換えるので、毎回探し直す）
  header.update = () => {
    playerBox.replaceChildren(heartsEl(session));
    enemyBox.querySelector('.quest-hud__enemy-hp')?.replaceWith(enemyHpEl(session));
  };
  header.effect = (kind) => {
    const target = kind === 'hit' || kind === 'defeat' ? enemyBox : playerBox;
    const cls = `is-${kind}`;
    target.classList.remove(cls);
    void target.offsetWidth;
    target.classList.add(cls);
    const label = { hit: 'HIT!', defeat: 'DEFEAT!', damage: '−1' }[kind];
    if (label) {
      const pop = h('span', { class: `quest-pop quest-pop--${kind}`, 'aria-hidden': 'true' }, label);
      target.append(pop);
      setTimeout(() => pop.remove(), prefersReducedMotion() ? 400 : 900);
    }
  };
  header.toast = (text, kind = 'info', ms = 1800) => {
    clearElement(toast);
    const el = h('div', { class: `quest-toast quest-toast--${kind}`, dataset: { questToast: kind } }, text);
    toast.append(el);
    setTimeout(() => el.remove(), ms);
  };
  return header;
}

// ------------------------------------------------------------------ 結果
const ACHIEVEMENT_ORDER = ['perfectQuest', 'allWorldClear', 'chapterClear', 'allMonsters', 'chapterCollection', 'worldCollection', 'perfectDefeat', 'newMonster'];

/** 攻略状況の数（CHAPTER CLEAR!・PERFECT QUEST COMPLETE!） */
function progressList(rows) {
  return h('dl', { class: 'quest-achieve__stats' }, rows.flatMap(([label, value]) => [h('dt', {}, label), h('dd', {}, value)]));
}

/**
 * 達成をまとめた表示（同時に成立した達成を、1つのかたまりにまとめる。長いポップアップを続けて出さない）。
 * いちばん大きな達成を大きく、そのほかは小さく並べる。
 */
function renderAchievements(o) {
  const a = o.achievements;
  if (!a) return null;
  const enemy = o.enemy;
  const items = [];
  const chapterName = (id) => (id === 1 ? '場合の数編' : '確率編');
  if (a.perfectQuest) {
    items.push(['perfectQuest', h('div', { class: 'quest-achieve quest-achieve--perfect-quest', dataset: { questAchieve: 'perfect-quest' } },
      h('p', { class: 'quest-achieve__title' }, '👑 PERFECT QUEST COMPLETE!'),
      h('p', { class: 'quest-achieve__lead' }, 'すべてのステージを完全攻略した！'),
      o.progress ? progressList([
        ['ワールド', `${o.progress.clearedWorlds} / ${o.progress.playableWorlds}`],
        ['ステージ', `${o.progress.clearedStages} / ${o.progress.totalStages}`],
        ['スター', `${o.progress.stars} / ${o.progress.maxStars}`],
        ['モンスター', `${o.progress.defeatedEnemies} / ${o.progress.totalEnemies}`],
      ]) : null)]);
  }
  if (a.allWorldClear) {
    items.push(['allWorldClear', h('div', { class: 'quest-achieve quest-achieve--all-world', dataset: { questAchieve: 'all-world-clear' } },
      h('p', { class: 'quest-achieve__title' }, '🏆 ALL WORLD CLEAR!'),
      h('p', { class: 'quest-achieve__lead' }, 'パターン・クエスト 全ワールド攻略！'))]);
  }
  if (a.chapterClear) {
    const c = o.chapter;
    const lastForCourse = a.chapterClear === 1 && o.grade !== 'junior2';
    items.push(['chapterClear', h('div', { class: 'quest-achieve quest-achieve--chapter', dataset: { questAchieve: `chapter-${a.chapterClear}` } },
      h('p', { class: 'quest-achieve__title' }, '🚩 CHAPTER CLEAR!'),
      h('p', { class: 'quest-achieve__lead' }, `${chapterName(a.chapterClear)}を攻略した！`),
      c ? progressList([
        ['攻略済みワールド', `${c.clearedWorlds} / ${c.worlds}`],
        ['攻略済みステージ', `${c.clearedStages} / ${c.stages}`],
        ['獲得スター', `${c.stars} / ${c.maxStars}`],
        ['撃破したモンスター', `${c.defeatedMonsters} / ${c.monsters}`],
      ]) : null,
      lastForCourse ? h('p', { class: 'quest-achieve__guide' }, 'つぎは、全20ステージの★3と、モンスター図鑑の完成を目指そう！') : null,
      a.chapterClear === 1 && o.grade === 'junior2' ? h('p', { class: 'quest-achieve__guide' }, '確率編のワールドにも挑戦してみよう！') : null)]);
  }
  if (a.allMonsters) {
    items.push(['allMonsters', h('div', { class: 'quest-achieve quest-achieve--collection', dataset: { questAchieve: 'all-monsters' } },
      h('p', { class: 'quest-achieve__title' }, '📖 ALL MONSTERS COMPLETE!'),
      h('p', { class: 'quest-achieve__lead' }, 'モンスター図鑑を完全制覇した！'))]);
  }
  for (const c of a.chapterCollection ?? []) {
    items.push(['chapterCollection', h('div', { class: 'quest-achieve quest-achieve--collection', dataset: { questAchieve: `collection-${c}` } },
      h('p', { class: 'quest-achieve__title' }, '📖 COLLECTION COMPLETE!'),
      h('p', { class: 'quest-achieve__lead' }, `${chapterName(c)}のモンスター図鑑完成！`))]);
  }
  if (a.worldCollection) {
    items.push(['worldCollection', h('div', { class: 'quest-achieve quest-achieve--world-collection', dataset: { questAchieve: 'world-collection' } },
      h('p', { class: 'quest-achieve__title' }, '📗 WORLD COLLECTION COMPLETE!'),
      h('p', { class: 'quest-achieve__lead' }, 'ワールドのモンスターをすべて集めた！'))]);
  }
  if (a.perfectDefeat) {
    items.push(['perfectDefeat', h('div', { class: 'quest-achieve quest-achieve--perfect-defeat', dataset: { questAchieve: 'perfect-defeat' } },
      h('p', { class: 'quest-achieve__title' }, '✨ PERFECT DEFEAT!'),
      h('p', { class: 'quest-achieve__lead' }, `${enemy?.name ?? 'モンスター'}を★3で倒した！ 図鑑のカードが金色の枠になったよ。`))]);
  }
  if (a.newMonster) {
    items.push(['newMonster', h('div', { class: 'quest-achieve quest-achieve--new-monster', dataset: { questAchieve: 'new-monster' } },
      h('p', { class: 'quest-achieve__title' }, '🆕 NEW MONSTER!'),
      h('p', { class: 'quest-achieve__monster' },
        renderEnemyIcon(enemy, 'quest-achieve__icon'),
        h('span', { class: 'quest-achieve__no' }, `No.${String(enemy?.number ?? 0).padStart(3, '0')}`),
        h('span', { class: 'quest-achieve__name' }, enemy?.name ?? '')),
      h('p', { class: 'quest-achieve__lead' }, `${enemy?.name ?? 'モンスター'}が図鑑に登録された！`))]);
  }
  if (!items.length) return null;
  items.sort((x, y) => ACHIEVEMENT_ORDER.indexOf(x[0]) - ACHIEVEMENT_ORDER.indexOf(y[0]));
  items[0][1].classList.add('is-top');
  const box = h('section', { class: 'quest-result__achievements', 'aria-label': '達成したこと', role: 'status' }, items.map((x) => x[1]));
  box.dataset.top = { perfectQuest: 'perfect-quest', allWorldClear: 'all-world', chapterClear: 'chapter' }[items[0][0]] ?? 'achieve';
  return box;
}

/**
 * @param {object} o {
 *   summary（summarizeQuest）, outcome（recordQuestResult の結果。記録しないときは null）, stage, world, enemy,
 *   unlocked: [stage], worldCleared, worldComplete, nextWorld, nextStage（次に遊べるステージ。なければ null）,
 *   onNext, onRetry, onReview, onStages, onWorlds, onTitle, onLesson, quiet
 * }
 */
export function renderQuestResult(container, o) {
  const { summary: sm, stage, enemy } = o;
  const cleared = sm.cleared;
  const btn = (action, label, onClick, variant = 'secondary') => h('button', {
    type: 'button', class: `btn btn--${variant} quest-result__btn`, dataset: { action }, onClick,
  }, label);
  const notes = [];
  if (cleared) {
    if (o.outcome?.firstDefeat && !o.achievements) notes.push(h('p', { class: 'quest-result__note is-defeat' }, '新しいモンスターを撃破した！'));
    if (o.outcome?.firstClear) notes.push(h('p', { class: 'quest-result__note is-first', dataset: { questFirstClear: '' } }, 'FIRST CLEAR!'));
    if (o.outcome?.newBest && !o.outcome.firstClear) {
      notes.push(h('p', { class: 'quest-result__note is-best', dataset: { questNewRecord: '' } },
        'NEW RECORD!　', h('span', { class: 'quest-result__from' }, starText(o.outcome.previousBest)), ' → ', h('span', { class: 'quest-result__to' }, starText(o.outcome.bestStars))));
    }
    for (const s of o.unlocked ?? []) {
      notes.push(h('p', { class: 'quest-result__note is-unlock', dataset: { questUnlocked: s.id } }, `🔓 次のステージが解放された！ ${stageCode(s)}「${s.name}」`));
    }
    if (o.worldCleared) notes.push(h('p', { class: 'quest-result__note is-world', dataset: { questWorldClear: '' } }, '🏅 WORLD CLEAR!'));
    if (o.worldComplete) {
      notes.push(h('p', { class: 'quest-result__note is-complete', dataset: { questWorldComplete: '' } }, '👑 WORLD COMPLETE! すべてのステージで★3を獲得した！'));
    }
    if (o.worldCleared && o.nextWorldMessage) notes.push(h('p', { class: 'quest-result__note' }, o.nextWorldMessage));
    if (sm.stars < STAR_RULES.max) {
      notes.push(h('p', { class: 'quest-result__tip' }, sm.hintCount > 0
        ? '★3を目指すには、ヒントを使わず、まちがえずにクリアしよう！'
        : '★3を目指すには、まちがえずにクリアしよう！'));
    }
  }
  const achievements = cleared ? renderAchievements(o) : null;
  const stats = h('dl', { class: 'quest-result__stats' },
    h('dt', {}, '正解した問題'), h('dd', {}, `${sm.correctCount} / ${sm.questionCount}問`),
    h('dt', {}, 'まちがえた回数'), h('dd', {}, `${sm.wrongCount}回`),
    h('dt', {}, 'ヒント'), h('dd', {}, sm.hintCount > 0 ? '使った' : '使っていない'),
    h('dt', {}, '残りのハート'), h('dd', {}, `${sm.playerHp} / ${sm.playerMaxHp}`));
  const marks = h('ol', { class: 'quest-result__marks', 'aria-label': '問題ごとの結果' }, sm.perQuestion.map((p) => h('li', {
    class: `quest-mark is-${p.status}`, dataset: { questMark: p.status }, title: QUEST_RESULT_LABELS[p.status],
  }, h('span', { class: 'quest-mark__no' }, `第${p.index + 1}問`), h('span', { class: 'quest-mark__sym' }, QUEST_RESULT_MARKS[p.status]),
  p.hints > 0 ? h('span', { class: 'quest-mark__hint', 'aria-label': 'ヒントを使った' }, '💡') : null)));
  // ボスを倒したとき（次のステージがない）は、もう一度挑戦するより「ワールドマップへ戻る」を強調する
  const worldsFirst = cleared && stage?.isBoss && !o.nextStage;
  const buttons = cleared
    ? [
      o.nextStage ? btn('quest-next', `▶ 次のステージへ（${stageCode(o.nextStage)}）`, o.onNext, 'primary') : null,
      o.achievements?.chapterClear === 1 && o.grade === 'junior2' && o.onChapter2 ? btn('quest-chapter2', '▶ 確率編へ進む', o.onChapter2, 'primary') : null,
      worldsFirst ? btn('quest-worlds', 'ワールドマップへ戻る', o.onWorlds, 'primary') : null,
      btn('quest-retry', 'もう一度挑戦する', o.onRetry, o.nextStage || worldsFirst ? 'secondary' : 'primary'),
      btn('quest-review', '問題を確認する', o.onReview),
      o.onCollection ? btn('quest-collection', '📖 モンスター図鑑', o.onCollection) : null,
      btn('quest-stages', 'ステージ一覧へ戻る', o.onStages),
      worldsFirst ? null : btn('quest-worlds', 'ワールドマップへ戻る', o.onWorlds),
      btn('quest-title', 'タイトルへ戻る', o.onTitle),
    ]
    : [
      btn('quest-retry', 'もう一度挑戦する', o.onRetry, 'primary'),
      btn('quest-review', '間違えた問題を確認する', o.onReview),
      o.lesson ? btn('quest-lesson', `おすすめレッスンを見る（${o.lesson.label}）`, o.onLesson) : null,
      btn('quest-stages', 'ステージ一覧へ戻る', o.onStages),
    ];
  const top = achievements?.dataset.top ?? '';
  const root = h('div', {
    class: `quest quest-result ${cleared ? 'is-clear' : 'is-fail'}${stage.isBoss ? ' is-boss' : ''}${top ? ` has-${top}` : ''}`, ...worldThemeAttrs(o.world), dataset: { questResult: cleared ? 'clear' : 'fail' },
  },
    h('header', { class: 'quest-result__head' },
      h('p', { class: 'quest-result__where' }, `${worldCode(o.world)}　${stageCode(stage)}　${stage.name}`),
      h('h1', { class: 'quest-result__title', 'data-autofocus': '', tabindex: '-1' }, cleared ? (stage.isBoss ? 'BOSS CLEAR!' : 'QUEST CLEAR!') : 'QUEST FAILED'),
      renderSoundToggle('quest-result__sound')),
    h('div', { class: 'quest-result__body' },
      h('div', { class: 'quest-result__main' },
        renderEnemyIcon(enemy, `quest-result__enemy${cleared ? ' is-defeated' : ''}`),
        cleared
          ? h('p', { class: 'quest-result__lead' }, `${enemy?.name ?? 'モンスター'}を倒した！`)
          : h('div', { class: 'quest-result__lead' },
            h('p', {}, 'おしい！ あと少しでクリアできそうだね。'),
            h('p', {}, '間違えた問題を確認して、もう一度挑戦しよう！')),
        cleared ? renderStars(sm.stars, { size: 'lg', label: `獲得スター ${sm.stars} / ${STAR_RULES.max}` }) : null,
        achievements,
        ...notes),
      h('div', { class: 'quest-result__side' }, stats, marks,
        o.isDeveloperMode ? h('p', { class: 'quest-result__dev' }, '開発者確認のプレイです（記録には反映されません）') : null)),
    h('div', { class: 'quest-result__actions' }, buttons));
  container.append(root);
  return root;
}

// ------------------------------------------------------------------ ふりかえり
function answerText(rq) {
  const a = rq.answer;
  if (a.type === 'integer') return `${a.value}${rq.countUnit ?? '通り'}`;
  return null;
}

/** ジャッジの1問の確認（正しい図・選んだ図・解説） */
function buildJudgeReview(item, result) {
  const q = item.question;
  const figures = [];
  const wrap = h('div', { class: 'quest-review__judge' },
    h('p', { class: 'quest-review__q' }, renderQuestionText(q.question)));
  const cards = h('div', { class: 'rank-review__options' });
  for (const opt of q.options) {
    const viewport = h('div', { class: 'rank-option__viewport' });
    const chosen = result?.wrongOptionIds?.includes(opt.id);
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
  wrap.append(cards);
  if (item.withAnswer) {
    wrap.append(h('p', { class: 'rank-review__answer' }, '答え：',
      q.answer.type === 'fraction' && q.answer.denominator !== 1
        ? renderFraction({ numerator: q.answer.numerator, denominator: q.answer.denominator }, { size: 'sm' })
        : h('strong', {}, answerText(q) ?? String(q.answer.numerator))));
  }
  wrap.append(h('details', { class: 'rank-review__explain', open: true }, h('summary', {}, '解説'), buildExplanation(q.base)));
  wrap.drawFigures = () => renderUniform(figures.map((f) => createOptionFigure(f.viewport, q.base, f.opt, { ariaLabel: `選択肢 ${f.opt.id} の図` })));
  return wrap;
}

/** 問題の文（ふりかえり用。ミッションに合わせた文） */
export function itemQuestionText(item) {
  return item.question?.question ?? item.base?.question ?? '';
}

/**
 * ふりかえり（問題ごとの結果・解説・時間制限とハートなしでもう一度解く）。
 * @param {object} o { onReplay(item), onLesson(lessonId), lessons: [{ lessonId, label }], onlyMissed }
 */
export function openQuestReview(screens, summary, o = {}) {
  const list = h('ol', { class: 'quest-review', dataset: { questReview: '' } });
  let modal = null;
  for (const p of summary.perQuestion) {
    const item = p.item;
    const mission = MISSIONS[item.mission];
    const missed = p.status !== QUEST_RESULT.FIRST_TRY || p.hints > 0;
    const row = h('li', { class: `quest-review__item is-${p.status}${missed ? ' is-missed' : ''}`, dataset: { questReviewItem: String(p.index), status: p.status } },
      h('div', { class: 'quest-review__head' },
        h('span', { class: 'quest-review__mark' }, QUEST_RESULT_MARKS[p.status]),
        h('span', { class: 'quest-review__no' }, `第${p.index + 1}問`),
        h('span', { class: 'quest-review__mission' }, `${mission.icon} ${mission.label}`),
        h('span', { class: 'quest-review__status' }, QUEST_RESULT_LABELS[p.status]),
        p.wrong > 0 ? h('span', { class: 'quest-review__wrong' }, `誤答${p.wrong}回`) : null,
        p.hints > 0 ? h('span', { class: 'quest-review__hint' }, '💡 ヒント') : null),
      h('p', { class: 'quest-review__q' }, renderQuestionText(itemQuestionText(item))),
      h('div', { class: 'quest-review__actions' },
        h('button', {
          type: 'button',
          class: 'btn btn--secondary btn--small',
          dataset: { action: 'quest-explain', index: String(p.index) },
          onClick: () => {
            if (item.kind === 'judge') {
              const view = buildJudgeReview(item, p.result);
              screens.openModal({
                title: `第${p.index + 1}問の解説`,
                className: 'modal--wide modal--rank-review',
                body: view,
                actionsInHeader: true,
                actions: [{ label: 'とじる', variant: 'primary', sfx: 'cancel', onClick: (close) => close() }],
              });
              view.drawFigures();
            } else {
              openExplanation(screens, item.base ?? item.question);
            }
          },
        }, '📖 解説を見る'),
        o.onReplay ? h('button', {
          type: 'button',
          class: 'btn btn--primary btn--small',
          dataset: { action: 'quest-replay', index: String(p.index) },
          onClick: () => { modal?.close('replay'); o.onReplay(item); },
        }, 'もう一度解く') : null));
    list.append(row);
  }
  const body = h('div', { class: 'quest-review__wrap' },
    h('p', { class: 'quest-review__lead' }, '「もう一度解く」は時間制限・ハートなしで練習できます（記録には反映されません）。'),
    list,
    o.lessons?.length ? h('section', { class: 'quest-review__lessons' },
      h('h3', {}, '📘 おすすめのレッスン'),
      h('div', { class: 'quest-review__lesson-list' }, o.lessons.map((l) => h('button', {
        type: 'button', class: 'btn btn--secondary btn--small', dataset: { action: 'quest-lesson', lesson: l.lessonId }, onClick: () => { modal?.close('lesson'); o.onLesson?.(l.lessonId); },
      }, `${l.code ?? ''} ${l.label}`)))) : null);
  modal = screens.openModal({
    title: '問題の確認',
    className: 'modal--wide modal--quest-review',
    body,
    actionsInHeader: true,
    actions: [{ label: 'とじる', variant: 'primary', sfx: 'cancel', id: 'close', onClick: (close) => close() }],
  });
  return modal;
}
