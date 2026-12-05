/**
 * パターン・クエストの画面遷移（app.js から使う）。
 * ワールド選択 → ステージ選択 → ステージ情報 → 敵の出現 → バトル（問題ごとに PlayScreen／ジャッジの画面）→ 結果 → ふりかえり
 *
 * - 挑戦は、問題をすべて用意できてから始める（挑戦回数と遭遇を保存し、activeQuest に進行中の挑戦を置く）
 * - クリア・失敗は recordQuestResult で一度だけ記録する。途中終了は recordQuestAbandon（クリア・スター・撃破・解放は変えない）
 * - 開発者確認（developer）のプレイは、記録・activeQuest を一切書き込まない
 * - 効果音は重ならないように、1つの出来事に1つ（続けて鳴らすときは sequence で順番に）
 */
import { h } from '../utils/helpers.js';
import { sfx, soundManager } from '../audio/sound-manager.js';
import { PlayScreen } from './play-screen.js';
import { QuestJudgeScreen } from './quest-judge-screen.js';
import {
  openQuestReview, openStageInfo, renderBattleHeader, renderQuestIntro, renderQuestResult, renderQuestStageSelect, renderQuestWorldMap, stageCode,
} from './quest-screens.js';
import { lessonCode } from './lesson-screen.js';
import { QUEST_RESULT, QUEST_STATUS } from '../quest/quest-config.js';
import { prepareStageQuestions } from '../quest/quest-question-manager.js';
import { JudgeRun, createMissionRun, runCounters } from '../quest/quest-missions.js';
import {
  abandonQuest, addHint, addSoftError, advanceQuestion, applyWrong, beginBattle, completeCurrent, createQuestSession, currentItem,
  isLastItem, isQuestEnded, recordIncomplete, showIntro, summarizeQuest,
} from '../quest/quest-session.js';
import {
  bestStarsOf, canPlayStage, isWorldCleared, isWorldComplete, nextStageOf, questProgress,
} from '../quest/quest-unlocks.js';
import { recordQuestAbandon, recordQuestResult, recordQuestStart } from '../quest/quest-records.js';
import {
  chapterProgress, previewQuestRecords, questAchievements, questSnapshot,
} from '../quest/monster-collection.js';
import { openMonsterCollection } from './monster-collection-screen.js';
import { endingForWorld } from '../ending/endings.js';

export const QUEST_BUSY_MESSAGE = '別のタブでパターン・ビルダーのチャレンジ・段位認定・クエストが使用されています。1つのタブでプレイしてください。';
const LAST_HEART_MESSAGE = 'あと1つ！ 落ち着いて考えよう。';
const FAILED_NOTICE = 'ハートがなくなった…。「結果を見る」で確かめよう。';

/** 結果からすすめるレッスン（まちがえた・ヒントを使ったミッションの内容から） */
export function recommendQuestLessons(summary) {
  const ids = [];
  const add = (id) => { if (!ids.includes(id)) ids.push(id); };
  for (const p of summary.perQuestion) {
    if (p.status === QUEST_RESULT.NOT_REACHED) continue;
    if (p.status === QUEST_RESULT.FIRST_TRY && p.hints === 0) continue;
    const type = p.item.base?.type ?? p.item.question?.base?.type ?? p.item.question?.type;
    switch (p.item.mission) {
      case 'build':
      case 'full-build':
        add(type === 'table' ? 'lesson-03' : 'lesson-02');
        add('lesson-04');
        break;
      case 'search': add('lesson-06'); break;
      case 'answer': add(type === 'table' ? 'lesson-03' : 'lesson-01'); break;
      case 'judge':
      case 'judge-answer': add('lesson-04'); break;
      case 'comparison': add('lesson-05'); break;
      case 'reverse': add('lesson-12'); break;
      default: break;
    }
  }
  if (!ids.length && !summary.cleared) add('lesson-01');
  return ids;
}

/**
 * @param {object} ctx {
 *   screens, store, bank, catalog, grade(), lessons(), showTitle(), startLesson(id), applyCourseTheme(), openQuestHelp(),
 *   isBusyElsewhere(), startHeartbeat(attemptId, field), stopHeartbeat(), setPlay(screen)
 * }
 */
export function createQuestFlow(ctx) {
  const state = {
    session: null, screen: null, header: null, warnedLastHeart: false, attempt: null, opts: {}, lastResult: null,
  };

  const records = () => ctx.store.data.questRecords;
  const catalog = () => ctx.catalog;

  // ------------------------------------------------------------------ ワールド・ステージ
  function showWorlds(opt = {}) {
    ctx.applyCourseTheme();
    const cat = catalog();
    ctx.screens.show('quest-worlds', (el) => renderQuestWorldMap(el, {
      catalog: cat,
      records: records(),
      grade: ctx.grade(),
      progress: questProgress(cat, records(), ctx.grade()),
      onWorld: (id) => showStages(id),
      onBack: ctx.showTitle,
      onHelp: ctx.openQuestHelp,
      onCollection: () => showCollection({ onBack: showWorlds }),
      focusWorldId: opt.focusWorldId ?? null,
    }));
  }

  /**
   * モンスター図鑑。records を渡すと、その記録で表示する（開発者確認画面のプレビュー。保存データは変えない）。
   * @param {object} [o] { onBack, records, preview }
   */
  function showCollection(o = {}) {
    ctx.applyCourseTheme();
    const cat = catalog();
    const preview = Boolean(o.records);
    ctx.screens.show('quest-collection', (el) => openMonsterCollection(el, {
      screens: ctx.screens,
      catalog: cat,
      records: o.records ?? records(),
      grade: ctx.grade(),
      preview,
      onBack: o.onBack ?? showWorlds,
      // 「もう一度戦う」：ステージ情報を開く（通常の解放条件・学習コースの範囲を守る。プレビューでは開かない）
      canFight: (stageId) => !preview && canPlayStage(cat, records(), stageId)
        && cat.worldsForGrade(ctx.grade()).some((w) => w.id === cat.stage(stageId)?.worldId),
      onFight: (stageId) => {
        const stage = cat.stage(stageId);
        if (!stage || preview || !canPlayStage(cat, records(), stageId)) return;
        showStages(stage.worldId, stageId);
        openStage(stageId);
      },
    }));
  }

  function showStages(worldId, focusStageId = null) {
    const cat = catalog();
    const world = cat.world(worldId);
    if (!world) {
      showWorlds();
      return;
    }
    ctx.applyCourseTheme();
    ctx.screens.show('quest-stages', (el) => renderQuestStageSelect(el, {
      catalog: cat,
      records: records(),
      world,
      focusStageId,
      onStage: (id) => openStage(id),
      onBack: showWorlds,
    }));
  }

  /** ステージ情報（バトル前の確認） */
  function openStage(stageId, opt = {}) {
    const cat = catalog();
    const stage = cat.stage(stageId);
    if (!stage || (!opt.developer && !canPlayStage(cat, records(), stageId))) return null;
    return openStageInfo(ctx.screens, {
      stage,
      enemy: cat.enemy(stage.enemyId),
      world: cat.world(stage.worldId),
      best: bestStarsOf(records(), stageId),
      playerHp: cat.playerHpOf(stage),
      onStart: () => startStage(stageId, opt),
    });
  }

  // ------------------------------------------------------------------ 挑戦の開始
  /**
   * ステージを始める。問題を用意できてから挑戦回数を記録する。
   * @param {object} [opt] { seed, developer: { startQuestion, startHp }, onExit（開発者確認の戻り先）,
   *   stage（開発者確認のミッションの試しプレイ：データにないステージ。developer と一緒に使う） }
   */
  async function startStage(stageId, opt = {}) {
    const cat = catalog();
    const developer = opt.developer ?? null;
    const custom = developer && opt.stage ? opt.stage : null;
    const stage = custom ?? cat.stage(stageId);
    if (!stage || (!custom && !cat.isPlayableStage(stageId))) return false;
    if (!developer && !canPlayStage(cat, records(), stageId)) return false;
    if (!developer && (await ctx.isBusyElsewhere() || !(await ctx.store.acquireChallengeLock()))) {
      await ctx.screens.confirm({
        title: 'パターン・クエスト', message: QUEST_BUSY_MESSAGE, okLabel: 'OK', cancelLabel: '閉じる',
      });
      return false;
    }
    const seed = opt.seed ?? ((Math.random() * 0xffffffff) >>> 0);
    const prepared = prepareStageQuestions({
      stage, pools: ctx.bank.pools, bank: ctx.bank, seed, grade: ctx.grade(),
    });
    if (!prepared.ok) {
      if (!developer) ctx.store.releaseChallenge();
      console.error('quest: 問題を用意できませんでした', stageId, prepared);
      await ctx.screens.confirm({
        title: 'パターン・クエスト', message: '現在、このステージの問題を用意できません。', okLabel: 'OK', cancelLabel: '閉じる',
      });
      return false;
    }
    const session = createQuestSession({
      stage,
      world: cat.world(stage.worldId) ?? cat.worlds[0],
      enemy: opt.enemy ?? cat.enemy(stage.enemyId),
      items: prepared.items,
      playerHp: cat.playerHpOf(stage),
      seed,
      grade: ctx.grade(),
      developer,
    });
    state.session = session;
    state.opts = opt;
    state.warnedLastHeart = false;
    // 解放の確認のため、挑戦の前に遊べたステージ・攻略していたワールドを覚えておく
    state.before = {
      playable: new Set(cat.stages.filter((x) => canPlayStage(cat, records(), x.id)).map((x) => x.id)),
      worldCleared: isWorldCleared(cat, records(), stage.worldId),
      worldComplete: isWorldComplete(cat, records(), stage.worldId),
      snapshot: questSnapshot(cat, records(), ctx.grade()),
    };
    if (session.persistResults) {
      state.attempt = {
        attemptId: session.sessionId, stageId: stage.id, enemyId: stage.enemyId, startedAt: new Date().toISOString(), tabId: ctx.store.tabId,
      };
      // 始めた時点で保存する（再読み込みしても、失敗した挑戦をなかったことにできないように）
      await ctx.store.update((d) => { recordQuestStart(d, state.attempt); });
      ctx.startHeartbeat(state.attempt.attemptId, 'activeQuest');
    } else {
      state.attempt = null;
    }
    showIntroScreen(session);
    return true;
  }

  function showIntroScreen(session) {
    showIntro(session);
    soundManager.sequence([{ id: 'questStart', at: 0 }, { id: session.isBoss ? 'bossAppear' : 'enemyAppear', at: 0.3 }]);
    ctx.screens.show('quest-intro', (el) => renderQuestIntro(el, {
      session,
      onDone: () => {
        if (state.session !== session || !beginBattle(session)) return;
        showBattleQuestion();
      },
    }));
  }

  // ------------------------------------------------------------------ バトル
  function header(session, extra = {}) {
    const el = renderBattleHeader(session, {
      onBack: () => confirmQuit(),
      onHelp: ctx.openQuestHelp,
      ...extra,
    });
    state.header = el;
    return el;
  }

  function lastHeartWarning(res) {
    if (!res.lastHeart || state.warnedLastHeart || res.failed) return;
    state.warnedLastHeart = true;
    state.header?.toast(LAST_HEART_MESSAGE, 'warn', 2200);
  }

  /** 通常の不正解（答え合わせ1回）：ハート −1。HP 0 で失敗（入力を止める） */
  function onWrong(session, key, partial) {
    const res = applyWrong(session, `${session.currentQuestionIndex}:${key}`);
    if (!res.accepted) return res;
    state.header?.update();
    state.header?.effect('damage');
    if (res.failed) {
      sfx('questFail');
      recordIncomplete(session, partial());
    } else if (res.lastHeart && !state.warnedLastHeart) {
      soundManager.sequence([{ id: 'questDamage', at: 0 }, { id: 'lastHeart', at: 0.35 }]);
    } else {
      sfx('questDamage');
    }
    lastHeartWarning(res);
    return res;
  }

  /** 1問クリア：敵のHP −1 */
  function onCleared(session, result) {
    const res = completeCurrent(session, result);
    if (!res.accepted) return res;
    state.header?.update();
    state.header?.effect(res.defeated ? 'defeat' : 'hit');
    if (res.defeated) {
      soundManager.sequence([{ id: 'questHit', at: 0 }, { id: session.isBoss ? 'bossDefeat' : 'enemyDefeat', at: 0.3 }]);
    } else {
      sfx('questHit');
    }
    return res;
  }

  /** ヒント：このプレイで初めてのヒントのときだけ確かめる（★1までになる） */
  async function beforeHint(session) {
    if (isQuestEnded(session)) return false;
    if (session.hintCount === 0) {
      const ok = await ctx.screens.confirm({
        title: 'ヒント',
        message: 'ヒントを使うと、このステージの評価は最高★1になります。ヒントを見ますか？',
        okLabel: 'ヒントを見る',
        cancelLabel: '自分で考える',
        okSfx: 'none',
      });
      if (!ok) return false;
    }
    addHint(session);
    return true;
  }

  function goNext(session) {
    if (session.status === QUEST_STATUS.CLEARED) {
      finish();
      return;
    }
    if (advanceQuestion(session)) showBattleQuestion();
  }

  function showBattleQuestion() {
    const session = state.session;
    const item = currentItem(session);
    if (!item) return;
    if (item.kind === 'judge') {
      showJudge(session, item);
      return;
    }
    const run = createMissionRun(item.question);
    ctx.screens.show('play', (el) => {
      el.dataset.questionId = item.question.id;
      el.dataset.playMode = 'quest';
      el.dataset.questMission = item.mission;
      const play = new PlayScreen(el, {
        run,
        session: { currentQuestionIndex: session.currentQuestionIndex, questionIds: session.items.map((x) => x.id) },
        screens: ctx.screens,
        isLastQuestion: isLastItem(session),
        extraClass: 'play--quest',
        noReveal: true,
        hideExplain: true,
        memo: item.mission === 'answer',
        // アンサーミッションなど、最初から数・確率を入力する問題でも入力パネルは閉じて始める（問題文を先に読めるように）
        padClosedAtStart: true,
        buildHeader: ({ restoreEl }) => header(session, { restoreEl }),
        checkSound: (result, p) => {
          if (result.isSoft) return false;
          // 不正解の音はダメージの音（onCheck で鳴らす）。最後のステップの正解は攻撃の音（問題のクリアで鳴らす）
          if (!result.isCorrect) return true;
          return p.run.isLastStep;
        },
        challenge: {
          beforeHint: () => beforeHint(session),
          onCheck: (result, p) => {
            if (result.isCorrect) return;
            if (result.isSoft) {
              addSoftError(session);
              return;
            }
            const res = onWrong(session, `${p.run.stepIndex}:${p.run.step.incorrectCount}`, () => {
              const c = runCounters(p.run);
              return { ...p.run.buildResult(), questionId: item.id, incorrectCount: c.wrong, hintCount: c.hints };
            });
            if (res.failed) {
              p.run.locked = true;
              p.ui.hintOpen = false;
              p.ui.notice = FAILED_NOTICE;
            }
          },
          isEnded: () => session.status === QUEST_STATUS.FAILED,
          onEnd: () => finish(),
        },
        onQuit: () => confirmQuit(),
        onQuestionComplete: (result) => {
          const c = runCounters(run);
          onCleared(session, {
            ...result, questionId: item.id, incorrectCount: c.wrong, hintCount: c.hints,
          });
        },
        onNext: () => goNext(session),
      });
      state.screen = play;
      ctx.setPlay(play, run);
      return () => play.destroy();
    });
  }

  function showJudge(session, item) {
    const run = new JudgeRun(item.question, { withAnswer: item.withAnswer });
    ctx.screens.show('quest-judge', (el) => {
      el.dataset.questMission = item.mission;
      const screen = new QuestJudgeScreen(el, {
        screens: ctx.screens,
        run,
        header: header(session),
        isLast: () => isLastItem(session),
        hooks: {
          beforeHint: () => beforeHint(session),
          onWrong: ({ key }) => onWrong(session, key, () => ({ ...run.buildResult(), questionId: item.id })),
          onSoft: () => addSoftError(session),
          onComplete: (result) => onCleared(session, { ...result, questionId: item.id }),
          isEnded: () => session.status === QUEST_STATUS.FAILED,
          onEnd: () => finish(),
          onNext: () => goNext(session),
        },
      });
      state.screen = screen;
      ctx.setPlay(screen, run);
      return () => screen.destroy();
    });
  }

  // ------------------------------------------------------------------ 途中終了・終了
  async function confirmQuit() {
    const session = state.session;
    if (!session) return;
    // ハートがなくなった・敵を倒したあとは、結果へ
    if (isQuestEnded(session)) {
      finish();
      return;
    }
    const ok = await ctx.screens.confirm({
      title: 'パターン・クエスト',
      message: 'クエストを途中で終了しますか？ 今回の攻略結果は保存されません。',
      okLabel: '終了する',
      cancelLabel: '続ける',
      danger: true,
      okSfx: 'cancel',
    });
    if (!ok || state.session !== session || !abandonQuest(session)) return;
    ctx.stopHeartbeat();
    if (session.persistResults && state.attempt) {
      await ctx.store.update((d) => recordQuestAbandon(d, state.attempt.attemptId, session.stageId));
      ctx.store.releaseChallenge();
    }
    state.session = null;
    exit(session);
  }

  function exit(session) {
    if (state.opts.onExit) state.opts.onExit();
    else showStages(session.worldId, session.stageId);
  }

  async function finish() {
    const session = state.session;
    if (!session || !isQuestEnded(session) || session.status === QUEST_STATUS.ABANDONED) return;
    if (session.finishing) return;
    session.finishing = true;
    ctx.stopHeartbeat();
    const summary = summarizeQuest(session);
    let outcome = null;
    if (session.persistResults && !session.recorded && state.attempt) {
      session.recorded = true;
      const { result } = await ctx.store.update((d) => recordQuestResult(d, {
        attemptId: state.attempt.attemptId,
        stageId: session.stageId,
        enemyId: session.enemyId,
        grade: session.grade,
        summary,
        completedAt: new Date(),
        label: `${String(session.world?.number ?? 0).padStart(2, '0')}-${session.isBoss ? 'BOSS' : session.stage.number} ${session.stage.name}`,
      }));
      outcome = result || null;
      ctx.store.releaseChallenge();
    }
    const cat = catalog();
    const recs = records();
    const unlocked = session.persistResults && summary.cleared
      ? cat.stages.filter((s) => canPlayStage(cat, recs, s.id) && !state.before.playable.has(s.id))
      : [];
    const worldCleared = session.persistResults && summary.cleared && !state.before.worldCleared && isWorldCleared(cat, recs, session.worldId);
    const worldComplete = session.persistResults && summary.cleared && !state.before.worldComplete && isWorldComplete(cat, recs, session.worldId);
    const next = cat.stage(session.stageId) ? nextStageOf(cat, session.stageId) : null;
    const nextWorld = cat.worlds.find((w) => w.number === (session.world?.number ?? 0) + 1) ?? null;
    // 図鑑・チャプター・全攻略の達成（挑戦の前後の記録から求める。保存はしない）
    const achievements = session.persistResults && summary.cleared && state.before.snapshot
      ? questAchievements(state.before.snapshot, questSnapshot(cat, recs, ctx.grade()), { enemyId: session.enemyId, worldId: session.worldId })
      : null;
    // 学習コースで表示しないチャプター（小6の確率編）のクリアは出さない
    if (achievements?.chapterClear && !cat.worldsForGrade(ctx.grade()).some((w) => (w.chapter ?? 1) === achievements.chapterClear)) achievements.chapterClear = null;
    if (achievements && ctx.grade() !== 'junior2') {
      achievements.allWorldClear = false;
      achievements.allMonsters = false;
      achievements.chapterCollection = achievements.chapterCollection.filter((c) => c === 1);
    }
    const chapter = achievements?.chapterClear ? chapterProgress(cat, recs, achievements.chapterClear, ctx.grade()) : null;
    // 次のワールドの案内（同じチャプターで、学習コースで遊べるワールドだけ。チャプターの最後は CHAPTER CLEAR! で案内する）
    let nextWorldMessage = null;
    if (worldCleared && nextWorld && (nextWorld.chapter ?? 1) === (session.world?.chapter ?? 1)
      && cat.worldsForGrade(ctx.grade()).some((w) => w.id === nextWorld.id)) {
      nextWorldMessage = cat.isPlayableWorld(nextWorld.id)
        ? `次の冒険の舞台「${nextWorld.name}」へ進めるようになった！`
        : `次の冒険の舞台「${nextWorld.name}」は開発予定です。`;
    }
    state.lastResult = {
      session,
      summary,
      outcome,
      unlocked,
      worldCleared,
      worldComplete,
      nextWorldMessage,
      achievements,
      chapter,
      progress: achievements?.perfectQuest ? questProgress(cat, recs, ctx.grade()) : null,
      grade: ctx.grade(),
      nextStage: next && (session.isDeveloperMode ? cat.isPlayableStage(next.id) : canPlayStage(cat, recs, next.id)) ? next : null,
    };
    // エンディング（Ver. 0.7.6）：WORLD 04・WORLD 10 のボスを倒して攻略していて、まだ見ていなければ、先に流す
    const ending = session.persistResults && summary.cleared && session.isBoss && isWorldCleared(cat, recs, session.worldId)
      ? endingForWorld(session.world?.number ?? 0) : null;
    if (ending && ctx.playEnding && !ctx.isEndingSeen?.(ending.id)) {
      ctx.playEnding(ending.id, () => showResult(false));
      return;
    }
    showResult(false);
  }

  /** 結果画面の音（達成が重なっても、いちばん大きな達成の音を1つだけ鳴らす） */
  function resultSound(r) {
    if (!r.summary.cleared) return;
    const a = r.achievements ?? {};
    if (a.perfectQuest) sfx('perfectQuest');
    else if (a.allWorldClear) sfx('allWorldClear');
    else if (a.chapterClear) sfx('chapterClear');
    else if (a.allMonsters || a.chapterCollection?.length) sfx('collectionComplete');
    else if (r.worldCleared || r.worldComplete) sfx('worldClear');
    // 初めての撃破は図鑑登録の音（PERFECT DEFEAT! は金色の枠とスターの表示で知らせ、音は重ねない）
    else if (a.newMonster) sfx('monsterNew');
    else if (r.outcome?.newBest && !r.outcome.firstClear) sfx('questBest');
    else if (r.unlocked.length) sfx('stageUnlock');
    else sfx('questStar');
  }

  function showResult(quiet = true) {
    const r = state.lastResult;
    if (!r) return;
    const { session } = r;
    const lessons = lessonsFor(r.summary);
    const back = () => exit(session);
    ctx.screens.show('quest-result', (el) => renderQuestResult(el, {
      summary: r.summary,
      outcome: r.outcome,
      stage: session.stage,
      world: session.world,
      enemy: session.enemy,
      unlocked: r.unlocked,
      worldCleared: r.worldCleared,
      worldComplete: r.worldComplete,
      nextWorldMessage: r.nextWorldMessage,
      achievements: r.achievements,
      chapter: r.chapter,
      progress: r.progress,
      grade: r.grade ?? ctx.grade(),
      nextStage: r.nextStage,
      isDeveloperMode: session.isDeveloperMode,
      onCollection: r.preview ? null : () => showCollection({ onBack: () => showResult(true) }),
      onChapter2: () => (r.preview ? state.opts.onExit?.() : showWorlds({ focusWorldId: 'world-05' })),
      lesson: lessons[0] ?? null,
      onNext: () => {
        if (session.isDeveloperMode) {
          startStage(r.nextStage.id, { ...state.opts, developer: {}, seed: undefined });
          return;
        }
        showStages(session.worldId, r.nextStage.id);
        openStage(r.nextStage.id);
      },
      onRetry: () => (r.preview ? state.opts.onExit?.() : startStage(session.stageId, { ...state.opts, seed: undefined })),
      onReview: () => (r.preview ? null : review(r)),
      onStages: back,
      onWorlds: () => (state.opts.onExit ? state.opts.onExit() : showWorlds()),
      onTitle: () => (state.opts.onExit ? state.opts.onExit() : ctx.showTitle()),
      onLesson: () => lessons[0] && ctx.startLesson(lessons[0].lessonId),
    }));
    if (!quiet) resultSound(r);
  }

  function lessonsFor(summary) {
    const all = ctx.lessons();
    return recommendQuestLessons(summary)
      .map((id) => all.find((l) => l.id === id))
      .filter(Boolean)
      .slice(0, 3)
      .map((l) => ({ lessonId: l.id, label: l.title, code: lessonCode(l) }));
  }

  function review(r) {
    return openQuestReview(ctx.screens, r.summary, {
      lessons: lessonsFor(r.summary),
      onLesson: (id) => ctx.startLesson(id),
      onReplay: (item) => replay(item, () => showResult(true)),
    });
  }

  /** 時間制限・ハートなしでもう一度解く（同じ問題。記録しない） */
  function replay(item, onDone) {
    if (item.kind === 'judge') {
      const run = new JudgeRun(item.question, { withAnswer: item.withAnswer });
      ctx.screens.show('quest-practice', (el) => {
        const practiceHeader = h('header', { class: 'play-header quest-hud is-practice' },
          h('button', {
            type: 'button', class: 'btn btn--ghost btn--icon play-header__back', dataset: { action: 'quit', sfx: 'cancel' }, onClick: onDone,
          }, '‹ もどる'),
          h('span', { class: 'quest-hud__practice' }, 'もう一度解く（記録には反映されません）'));
        const screen = new QuestJudgeScreen(el, {
          screens: ctx.screens, run, header: practiceHeader, practice: true, onBack: onDone, isLast: () => true,
        });
        ctx.setPlay(screen, run);
        return () => screen.destroy();
      });
      return;
    }
    const run = createMissionRun(item.question);
    ctx.screens.show('play', (el) => {
      el.dataset.questionId = item.question.id;
      el.dataset.playMode = 'quest-practice';
      const play = new PlayScreen(el, {
        run,
        session: { currentQuestionIndex: 0, questionIds: [item.id] },
        screens: ctx.screens,
        isLastQuestion: true,
        extraClass: 'play--quest-practice',
        memo: item.mission === 'answer',
        padClosedAtStart: true,
        headerExtra: () => h('span', { class: 'quest-practice-badge' }, '練習（記録なし）'),
        onQuit: onDone,
        onQuestionComplete: () => {},
        onNext: onDone,
      });
      ctx.setPlay(play, run);
      return () => play.destroy();
    });
  }

  /**
   * 開発者確認：結果画面の演出を確かめる（記録しない。一時的な記録だけを使う）。
   * @param {string} kind 'star1' | 'star2' | 'star3' | 'fail' | 'unlock' | 'world-clear' | 'world-complete' | 'boss'
   *   | 'world-unlock' | 'new-monster' | 'perfect-defeat' | 'chapter1-clear' | 'chapter2-clear' | 'all-world-clear'
   *   | 'collection-complete' | 'all-monsters' | 'perfect-quest'
   */
  function previewResult(kind, opt = {}) {
    const cat = catalog();
    const stageId = {
      boss: '01-boss', 'world-clear': '01-boss', 'world-complete': '01-boss', 'world-unlock': '01-boss',
      'chapter1-clear': '04-boss', 'collection-complete': '04-boss',
      'chapter2-clear': '10-boss', 'all-world-clear': '10-boss', 'all-monsters': '10-boss', 'perfect-quest': '10-boss',
    }[kind] ?? '01-1';
    const stage = cat.stage(stageId) ?? cat.stage('01-1');
    const items = stage.questions.map((def, i) => ({ id: `preview-${i}`, index: i, mission: def.mission, kind: 'run', question: { question: '（演出の確認）' } }));
    const session = createQuestSession({
      stage, world: cat.world(stage.worldId), enemy: cat.enemy(stage.enemyId), items, playerHp: cat.playerHpOf(stage), developer: {},
    });
    const cleared = kind !== 'fail';
    const stars = { star1: 1, star2: 2, fail: 0 }[kind] ?? 3;
    session.status = cleared ? QUEST_STATUS.CLEARED : QUEST_STATUS.FAILED;
    session.finishedAt = Date.now();
    session.correctCount = cleared ? items.length : 0;
    session.wrongCount = { star1: 2, star2: 1, fail: 3 }[kind] ?? 0;
    session.playerHp = cleared ? session.playerMaxHp - session.wrongCount : 0;
    session.enemyHp = cleared ? 0 : session.enemyMaxHp;
    items.forEach((_, i) => {
      session.questionResults[i] = cleared ? { status: i === 0 && stars < 3 ? QUEST_RESULT.RETRY : QUEST_RESULT.FIRST_TRY, incorrectCount: 0, hintCount: 0 } : null;
    });
    if (!cleared) session.questionResults[0] = { status: QUEST_RESULT.INCOMPLETE, incorrectCount: 3, hintCount: 0 };
    const summary = { ...summarizeQuest(session), stars };
    const none = {
      newMonster: false, perfectDefeat: false, worldCollection: false, chapterCollection: [], allMonsters: false, chapterClear: null, allWorldClear: false, perfectQuest: false,
    };
    const bossKinds = ['world-clear', 'world-complete', 'world-unlock', 'chapter1-clear', 'chapter2-clear', 'all-world-clear', 'collection-complete', 'all-monsters', 'perfect-quest'];
    const achievements = cleared ? {
      ...none,
      newMonster: ['unlock', 'new-monster', 'world-unlock', 'chapter1-clear', 'chapter2-clear', 'collection-complete', 'all-monsters'].includes(kind),
      perfectDefeat: ['perfect-defeat', 'world-complete', 'perfect-quest'].includes(kind),
      worldCollection: ['world-unlock', 'chapter1-clear', 'chapter2-clear', 'collection-complete', 'all-monsters'].includes(kind),
      chapterCollection: { 'collection-complete': [1], 'chapter1-clear': [1], 'chapter2-clear': [2], 'all-monsters': [2] }[kind] ?? [],
      allMonsters: kind === 'all-monsters',
      chapterClear: { 'chapter1-clear': 1, 'collection-complete': 1, 'chapter2-clear': 2, 'all-world-clear': 2, 'all-monsters': 2 }[kind] ?? null,
      allWorldClear: ['all-world-clear', 'all-monsters'].includes(kind),
      perfectQuest: kind === 'perfect-quest',
    } : null;
    const previewRecs = previewQuestRecords(cat, kind === 'perfect-quest' ? 'perfect' : (kind === 'chapter2-clear' ? 'chapter2' : 'all'));
    const grade = opt.grade ?? ctx.grade();
    state.session = session;
    state.opts = { onExit: opt.onExit };
    const nextWorld = cat.worlds.find((w) => w.number === (session.world?.number ?? 0) + 1);
    state.lastResult = {
      session,
      summary,
      preview: true,
      grade,
      outcome: cleared ? {
        firstClear: achievements.newMonster, firstDefeat: achievements.newMonster, newBest: kind === 'star2', previousBest: 1, bestStars: stars,
      } : null,
      unlocked: kind === 'unlock' ? [cat.stage('01-2')] : [],
      worldCleared: bossKinds.includes(kind),
      worldComplete: ['world-complete', 'perfect-quest'].includes(kind),
      nextWorldMessage: ['world-clear', 'world-complete', 'world-unlock'].includes(kind) && nextWorld ? `次の冒険の舞台「${nextWorld.name}」へ進めるようになった！` : null,
      achievements,
      chapter: achievements?.chapterClear ? chapterProgress(cat, previewRecs, achievements.chapterClear, achievements.chapterClear === 2 ? 'junior2' : grade) : null,
      progress: achievements?.perfectQuest ? questProgress(cat, previewRecs, 'junior2') : null,
      nextStage: null,
    };
    showResult(false);
  }

  /** 開発者確認：図鑑のプレビュー（一時的な記録。kind は previewQuestRecords の種類） */
  function previewCollection(kind, opt = {}) {
    showCollection({ records: previewQuestRecords(catalog(), kind), onBack: opt.onExit ?? showWorlds });
  }

  return {
    state,
    previewResult,
    previewCollection,
    showCollection,
    showWorlds,
    showStages,
    openStage,
    startStage,
    finish,
    confirmQuit,
    replay,
    /** タイトル画面の表示用 */
    progress: () => questProgress(catalog(), records(), ctx.grade()),
    stageCode,
  };
}
