/**
 * パターン・クエストの1回の挑戦（セッション）とバトルの進行。DOM には依存しない。
 *
 * 状態：preparing（問題の準備）→ intro（敵の出現）→ playing（解答中）⇄ transitioning（次の問題へ）
 *       → cleared（敵のHPが0）／ failed（ハートが0）／ abandoned（途中終了）
 * - 1問のすべてのステップをクリアしたら敵のHP −1（ステップごとには減らさない）
 * - 通常の不正解が確定したら、答え合わせ1回につきハート −1（約分不足・未入力・分母0・ヒントでは減らない）
 * - 同じ答え合わせ・同じ問題で二重に減らさない（キーで1回だけ処理する）
 * - クリア・失敗・途中終了が決まったあとは、ダメージも攻撃も受け付けない
 * HP が負になることはない。スターは誤答の回数とヒントの有無から quest-stars.js で決める。
 */
import { QUEST_RESULT, QUEST_STATUS } from './quest-config.js';
import { computeStars } from './quest-stars.js';
import { createUniqueId } from '../utils/helpers.js';

const ENDED = new Set([QUEST_STATUS.CLEARED, QUEST_STATUS.FAILED, QUEST_STATUS.ABANDONED]);

/**
 * @param {object} o { stage, world, enemy, items（prepareStageQuestions の items）, playerHp, seed, grade,
 *   developer: { startQuestion, startHp }（開発者確認画面。記録しない）, now }
 */
export function createQuestSession({
  stage, world = null, enemy = null, items, playerHp = 3, seed = null, grade = 'elementary6', developer = null, now = Date.now,
}) {
  const startQuestion = Math.max(0, Math.min(items.length - 1, Number(developer?.startQuestion ?? 0) || 0));
  const maxHp = Math.max(1, playerHp);
  const startHp = developer?.startHp ? Math.max(1, Math.min(maxHp, Number(developer.startHp))) : maxHp;
  return {
    sessionId: createUniqueId('quest'),
    worldId: stage.worldId,
    stageId: stage.id,
    enemyId: stage.enemyId,
    isBoss: Boolean(stage.isBoss),
    stage,
    world,
    enemy,
    grade,
    seed,
    status: QUEST_STATUS.PREPARING,
    playerMaxHp: maxHp,
    playerHp: startHp,
    enemyMaxHp: items.length,
    // 開発者確認：途中の問題から始めるときは、それより前の問題は倒したものとして扱う
    enemyHp: items.length - startQuestion,
    items,
    currentQuestionIndex: startQuestion,
    startQuestionIndex: startQuestion,
    correctCount: 0,
    wrongCount: 0,
    hintCount: 0,
    softErrorCount: 0,
    // 問題ごとの結果（出題した順。未出題の問題は結果なし）
    questionResults: items.map(() => null),
    // 二重処理を防ぐ（答え合わせのキー・クリアした問題）
    processedChecks: new Set(),
    startedAt: now(),
    finishedAt: null,
    isDeveloperMode: Boolean(developer),
    persistResults: !developer,
    recorded: false,
    events: [],
  };
}

export function isQuestEnded(session) {
  return ENDED.has(session.status);
}

export function currentItem(session) {
  return session.items[session.currentQuestionIndex] ?? null;
}

export function isLastItem(session) {
  return session.currentQuestionIndex >= session.items.length - 1;
}

/** 敵の出現の演出のあと、解答を始める */
export function beginBattle(session) {
  if (session.status !== QUEST_STATUS.PREPARING && session.status !== QUEST_STATUS.INTRO) return false;
  session.status = QUEST_STATUS.PLAYING;
  return true;
}

export function showIntro(session) {
  if (session.status !== QUEST_STATUS.PREPARING) return false;
  session.status = QUEST_STATUS.INTRO;
  return true;
}

/**
 * 通常の不正解（答え合わせ1回）。key で同じ答え合わせを二度処理しない。
 * @returns {{ accepted, hp, failed, lastHeart }}
 */
export function applyWrong(session, key, now = Date.now) {
  if (session.status !== QUEST_STATUS.PLAYING || session.processedChecks.has(`wrong:${key}`)) {
    return { accepted: false, hp: session.playerHp, failed: session.status === QUEST_STATUS.FAILED, lastHeart: false };
  }
  session.processedChecks.add(`wrong:${key}`);
  session.wrongCount += 1;
  session.playerHp = Math.max(0, session.playerHp - 1);
  const failed = session.playerHp === 0;
  if (failed) {
    session.status = QUEST_STATUS.FAILED;
    session.finishedAt = now();
  }
  session.events.push({ type: 'damage', hp: session.playerHp });
  return {
    accepted: true, hp: session.playerHp, failed, lastHeart: session.playerHp === 1,
  };
}

/** 新しく表示したヒント（同じヒントの再表示は数えない。呼び出し側で新しいときだけ呼ぶ） */
export function addHint(session, n = 1) {
  if (isQuestEnded(session)) return false;
  session.hintCount += n;
  return true;
}

export function addSoftError(session) {
  if (isQuestEnded(session)) return false;
  session.softErrorCount += 1;
  return true;
}

/**
 * いまの問題をクリアした（必要なステップをすべて正解）。敵のHP −1。同じ問題は1回だけ。
 * @param {object} result { isFirstTryCorrect, incorrectCount, hintCount, ... }
 * @returns {{ accepted, enemyHp, defeated }}
 */
export function completeCurrent(session, result, now = Date.now) {
  const index = session.currentQuestionIndex;
  if (session.status !== QUEST_STATUS.PLAYING || session.processedChecks.has(`clear:${index}`)) {
    return { accepted: false, enemyHp: session.enemyHp, defeated: session.status === QUEST_STATUS.CLEARED };
  }
  session.processedChecks.add(`clear:${index}`);
  session.correctCount += 1;
  session.enemyHp = Math.max(0, session.enemyHp - 1);
  session.questionResults[index] = {
    ...result,
    status: (result.incorrectCount ?? 0) === 0 ? QUEST_RESULT.FIRST_TRY : QUEST_RESULT.RETRY,
  };
  const defeated = session.enemyHp === 0;
  if (defeated) {
    session.status = QUEST_STATUS.CLEARED;
    session.finishedAt = now();
  } else {
    session.status = QUEST_STATUS.TRANSITIONING;
  }
  session.events.push({ type: 'attack', enemyHp: session.enemyHp });
  return { accepted: true, enemyHp: session.enemyHp, defeated };
}

/** 次の問題へ（敵を倒したあと・失敗したあとは出題しない） */
export function advanceQuestion(session) {
  if (session.status !== QUEST_STATUS.TRANSITIONING) return false;
  if (session.currentQuestionIndex >= session.items.length - 1) return false;
  session.currentQuestionIndex += 1;
  session.status = QUEST_STATUS.PLAYING;
  return true;
}

/** ハートがなくなったときの、解答中の問題の途中の結果（△） */
export function recordIncomplete(session, result) {
  const index = session.currentQuestionIndex;
  if (session.status !== QUEST_STATUS.FAILED || session.questionResults[index]) return false;
  session.questionResults[index] = { ...result, status: QUEST_RESULT.INCOMPLETE };
  return true;
}

/** 途中終了（もどる） */
export function abandonQuest(session, now = Date.now) {
  if (isQuestEnded(session)) return false;
  session.status = QUEST_STATUS.ABANDONED;
  session.finishedAt = now();
  return true;
}

/** 結果の集計（結果画面・記録に使う） */
export function summarizeQuest(session) {
  const cleared = session.status === QUEST_STATUS.CLEARED;
  const end = session.finishedAt ?? Date.now();
  const perQuestion = session.items.map((item, i) => {
    const r = session.questionResults[i];
    return {
      index: i,
      item,
      mission: item.mission,
      status: r?.status ?? QUEST_RESULT.NOT_REACHED,
      wrong: r?.incorrectCount ?? 0,
      hints: r?.hintCount ?? 0,
      result: r,
    };
  });
  return {
    sessionId: session.sessionId,
    stageId: session.stageId,
    worldId: session.worldId,
    enemyId: session.enemyId,
    isBoss: session.isBoss,
    status: session.status,
    cleared,
    failed: session.status === QUEST_STATUS.FAILED,
    stars: computeStars({ cleared, wrongCount: session.wrongCount, hintCount: session.hintCount }),
    correctCount: session.correctCount,
    questionCount: session.items.length,
    wrongCount: session.wrongCount,
    hintCount: session.hintCount,
    softErrorCount: session.softErrorCount,
    playerHp: session.playerHp,
    playerMaxHp: session.playerMaxHp,
    enemyHp: session.enemyHp,
    enemyMaxHp: session.enemyMaxHp,
    playMs: Math.max(0, end - session.startedAt),
    perQuestion,
    // 出題した問題の数（未出題は学習量に入れない）
    reachedCount: perQuestion.filter((p) => p.status !== QUEST_RESULT.NOT_REACHED).length,
  };
}
