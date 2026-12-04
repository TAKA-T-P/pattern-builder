/**
 * 第6-B段階：パターン・クエストのデータ・ミッション・問題の用意（大量生成）・バトル・スター・解放・記録・保存と引継ぎ。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MISSIONS, MISSION_IDS, QUEST_RESULT, QUEST_STATUS, STAR_RULES,
} from '../js/quest/quest-config.js';
import { createQuestCatalog, stageQuestionCount } from '../js/quest/quest-catalog.js';
import { validateDefinition, validateQuestData } from '../js/quest/quest-validator.js';
import {
  JudgeRun, adaptForMission, createMissionRun, missionQuestionText, runCounters,
} from '../js/quest/quest-missions.js';
import { prepareStageQuestions, validateStageGeneration } from '../js/quest/quest-question-manager.js';
import { computeStars, maxStarsNow, mergeBestStars, starText } from '../js/quest/quest-stars.js';
import {
  abandonQuest, addHint, advanceQuestion, applyWrong, beginBattle, completeCurrent, createQuestSession, isLastItem, recordIncomplete,
  showIntro, summarizeQuest,
} from '../js/quest/quest-session.js';
import {
  canPlayStage, isWorldCleared, isWorldComplete, isWorldUnlocked, nextStageOf, questProgress, stageStatus, worldStatus,
} from '../js/quest/quest-unlocks.js';
import {
  emptyQuestRecords, questTotals, recordQuestAbandon, recordQuestResult, recordQuestStart,
} from '../js/quest/quest-records.js';
import { createDefaultSaveData, migrateSaveData, validateSaveData } from '../js/storage/save-schema.js';
import { decodeTransferCode, encodeTransferCode } from '../js/storage/transfer-code.js';
import { overview } from '../js/records/statistics.js';
import { generateFromTemplate } from '../js/generators/question-generator.js';
import { getTemplate } from '../js/generators/template-registry.js';
import { createRng } from '../js/utils/random.js';
import { STEP_TYPES } from '../js/config.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const worldsJson = readJson('data/quest-worlds.json');
const stagesJson = readJson('data/quest-stages.json');
const enemiesJson = readJson('data/quest-enemies.json');
const pools = readJson('data/item-pools.json');
const catalog = createQuestCatalog(worldsJson, stagesJson, enemiesJson);
const W1 = ['01-1', '01-2', '01-3', '01-4', '01-boss'];

const recordsWith = (map) => ({
  stages: Object.fromEntries(Object.entries(map).map(([id, bestStars]) => [id, { bestStars, clears: bestStars > 0 ? 1 : 0 }])),
  enemies: {},
});

// ---------------------------------------------------------------- データ
test('データ：10ワールド・WORLD 01 の5ステージ・検証エラーなし（Ver. 0.7.4 で全ワールド実装。WORLD 01 のIDは変えない）', () => {
  assert.deepEqual(catalog.errors, []);
  assert.equal(catalog.worlds.length, 10);
  // Ver. 0.7.0 では WORLD 01 だけ実装。第6-C段階で WORLD 02〜10 を実装した（意図した変更）
  assert.equal(catalog.worlds.filter((w) => w.implemented).length, 10);
  assert.deepEqual(catalog.stagesOfWorld('world-01').map((s) => s.id), W1);
  assert.equal(catalog.enemies.length, 50);
  assert.equal(catalog.worldsForGrade('elementary6').length, 4, '小6以上は WORLD 01〜04');
  assert.equal(catalog.worldsForGrade('junior2').length, 10, '中2以上は WORLD 01〜10');
  // 獲得できるスターの最大数は、いまプレイできるステージ × 3
  assert.equal(catalog.maxStarsForGrade('elementary6'), 60);
  assert.equal(catalog.maxStarsForGrade('junior2'), 150);
  const expected = {
    '01-1': ['enemy-001', 2, ['build', 'build']], '01-2': ['enemy-002', 2, ['answer', 'answer']], '01-3': ['enemy-003', 2, ['search', 'search']],
    '01-4': ['enemy-004', 1, ['full-build']], '01-boss': ['enemy-005', 3, ['build', 'search', 'answer']],
  };
  for (const [id, [enemy, n, missions]] of Object.entries(expected)) {
    const s = catalog.stage(id);
    assert.equal(s.enemyId, enemy, id);
    assert.equal(stageQuestionCount(s), n, `${id} の敵のHP＝問題数`);
    assert.equal(catalog.enemyHpOf(s), n);
    assert.equal(catalog.playerHpOf(s), 3);
    assert.deepEqual(s.questions.map((q) => q.mission), missions, id);
  }
  assert.equal(catalog.stage('01-boss').isBoss, true);
  assert.equal(catalog.enemy('enemy-005').isBoss, true);
});

test('データの検証：重複ID・存在しない参照・循環・HP・ミッションの条件を見つける', () => {
  const stages = structuredClone(stagesJson.stages);
  const worlds = structuredClone(worldsJson.worlds);
  const enemies = structuredClone(enemiesJson.enemies);
  stages.push({ ...structuredClone(stages[0]) });
  stages[1].enemyId = 'enemy-999';
  stages[2].playerHp = 0;
  const r = validateQuestData({ worlds, stages, enemies });
  const cyc = structuredClone(stagesJson.stages);
  cyc[0].prerequisiteStageIds = ['01-2'];
  const r2 = validateQuestData({ worlds, stages: cyc, enemies });
  const text = [...r.errors, ...r2.errors].join('\n');
  assert.match(text, /重複/);
  assert.match(text, /enemy-999/);
  assert.match(text, /循環/);
  assert.ok(r.invalidStageIds.size > 0);
  assert.ok(validateDefinition({ mission: 'reverse', learningContent: 'counting', templateId: 'menu-two-groups' }).length > 0, 'リバースは確率だけ');
  assert.ok(validateDefinition({ mission: 'nope' }).length > 0);
  assert.ok(validateDefinition({
    mission: 'build', learningContent: 'counting', templateId: 'menu-two-groups', format: 'table', difficulty: 3,
  }).length > 0, '対応していない難易度');
  assert.deepEqual(validateDefinition({
    mission: 'build', learningContent: 'counting', templateId: 'menu-two-groups', format: 'tree', difficulty: 1,
  }), []);
  assert.deepEqual([...MISSION_IDS].sort(), ['answer', 'build', 'comparison', 'full-build', 'judge', 'judge-answer', 'reverse', 'search'].sort());
});

// ---------------------------------------------------------------- ミッション
function baseQuestion(templateId, type, difficulty, seed = 1, params = {}) {
  const out = generateFromTemplate(getTemplate(templateId), {
    type, difficulty, rng: createRng(seed), pools, params,
  });
  return out;
}

test('ミッション：ステップの範囲・初期状態・元の問題を変更しない', () => {
  const base = baseQuestion('menu-condition', 'tree', 2, 3);
  const snapshot = JSON.stringify(base);
  const plain = baseQuestion('menu-two-groups', 'tree', 1, 3);
  const build = adaptForMission(plain, 'build');
  assert.ok(build.ok);
  assert.ok(build.question.steps.every((s) => s.type === STEP_TYPES.BUILD_TREE), 'ビルド：作るステップだけ');
  const search = adaptForMission(base, 'search');
  assert.ok(search.ok);
  const sRun = createMissionRun(search.question);
  assert.equal(sRun.step.type, STEP_TYPES.SELECT_OUTCOMES, 'サーチ：選ぶステップから始まる');
  assert.ok(Object.keys(sRun.answer.tree.nodes).length > 1, 'サーチ：完成した図が用意されている');
  assert.equal(sRun.answer.tree.selectedOutcomeNodeIds.length, 0, 'サーチ：何も選ばれていない');
  const answer = adaptForMission(base, 'answer');
  assert.ok(answer.ok);
  const aRun = createMissionRun(answer.question);
  assert.equal(aRun.step.type, STEP_TYPES.COUNT_OUTCOMES, 'アンサー：数えるステップ');
  assert.equal(aRun.answer.tree.selectedOutcomeNodeIds.length, 0, 'アンサー：答えになる選択は見せない');
  assert.equal(aRun.answer.count, '');
  assert.equal(runCounters(aRun).wrong, 0, '自動で済ませたステップは数えない');
  const full = adaptForMission(base, 'full-build');
  assert.equal(full.question.steps.length, base.steps.length, 'フルビルド：すべてのステップ');
  assert.equal(JSON.stringify(base), snapshot, '元の問題は変わらない');
  assert.match(missionQuestionText(base, 'build'), /樹形図を完成させて/);
  assert.match(missionQuestionText(base, 'search'), /すべて見つけよう/);
  assert.match(missionQuestionText(base, 'judge'), /A・B・Cから選ぼう/);
  for (const id of MISSION_IDS) assert.ok(MISSIONS[id].label && MISSIONS[id].icon, id);
});

test('ジャッジ：3択の判定・誤答の数・約分不足は誤答に数えない', async () => {
  const p = prepareStageQuestions({ stage: { id: 't', questions: [{ mission: 'judge-answer', learningContent: 'probability', level: 2 }] }, pools, seed: 5 });
  assert.ok(p.ok, JSON.stringify(p));
  const rq = p.items[0].question;
  const run = new JudgeRun(rq, { withAnswer: true });
  const wrong = rq.options.find((o) => !o.isCorrect);
  assert.equal(run.choose(wrong.id).isCorrect, false);
  assert.equal(run.choose(rq.options.find((o) => o.isCorrect).id).isCorrect, true);
  assert.equal(run.step, 'solve');
  const a = rq.answer;
  if (a.type === 'fraction' && a.denominator > 1) {
    const soft = run.submit({ mode: 'fraction', numerator: String(a.numerator * 2), denominator: String(a.denominator * 2) });
    assert.equal(soft.isSoft, true);
  }
  assert.equal(run.counters().wrong, 1);
  const input = a.type === 'integer' ? String(a.value) : { mode: 'fraction', numerator: String(a.numerator), denominator: String(a.denominator) };
  if (a.type === 'fraction' && a.denominator === 1) input.mode = 'integer';
  assert.equal(run.submit(input).isCorrect, true);
  assert.equal(run.isComplete, true);
  assert.equal(run.buildResult().incorrectCount, 1);
  // ジャッジのヒントは正しい選択肢の記号を教えない
  for (const hnt of run.steps.choose.hints) assert.ok(!/[ABC]が正しい|正解は[ABC]/.test(hnt.text));
});

// ---------------------------------------------------------------- 問題の用意（大量生成）
for (const id of W1) {
  test(`問題の用意：${id} を100通りのシードで用意して、すべて正しい（初期状態・解ける・HP＝問題数）`, () => {
    const seeds = Array.from({ length: 100 }, (_, i) => 1000 + i * 37);
    const r = validateStageGeneration(catalog.stage(id), { pools, seeds });
    assert.deepEqual(r.failures, []);
    assert.deepEqual(r.errors.slice(0, 3), []);
    assert.equal(r.ok, 100);
  });
}

test('問題の用意：同じシードなら同じ問題・ステージ内で同じ問題を出さない・テーマの指定（01-2 は服装）', () => {
  const a = prepareStageQuestions({ stage: catalog.stage('01-boss'), pools, seed: 42 });
  const b = prepareStageQuestions({ stage: catalog.stage('01-boss'), pools, seed: 42 });
  assert.deepEqual(a.items.map((x) => x.signature), b.items.map((x) => x.signature));
  assert.equal(new Set(a.items.map((x) => x.signature)).size, a.items.length);
  for (let seed = 1; seed <= 30; seed += 1) {
    const p = prepareStageQuestions({ stage: catalog.stage('01-2'), pools, seed });
    assert.ok(/服|シャツ|ズボン|帽子|スカート|くつ|靴/.test(p.items[0].question.question), p.items[0].question.question);
  }
});

const MISSION_STAGES = [
  { mission: 'judge', learningContent: 'counting', level: 1 },
  { mission: 'judge', learningContent: 'counting', level: 3, format: 'table' },
  { mission: 'judge-answer', learningContent: 'counting', level: 2 },
  { mission: 'judge-answer', learningContent: 'probability', level: 2 },
  { mission: 'reverse', learningContent: 'probability', templateId: 'complement-coin', format: 'tree', difficulty: 2 },
  { mission: 'comparison', format: 'table', difficulty: 1 },
  { mission: 'comparison', format: 'tree', difficulty: 1 },
  { mission: 'full-build', learningContent: 'probability', templateId: 'dice-sum', format: 'table', difficulty: 2 },
  { mission: 'answer', learningContent: 'probability', templateId: 'ball-without-replacement', format: 'tree', difficulty: 2 },
  { mission: 'search', learningContent: 'counting', templateId: 'menu-condition', format: 'table', difficulty: 2 },
];
for (const def of MISSION_STAGES) {
  test(`問題の用意：${def.mission}（${def.learningContent ?? ''} ${def.format ?? ''}）を30通りのシードで用意できる`, () => {
    const stage = { id: `t-${def.mission}`, questions: [def] };
    const r = validateStageGeneration(stage, { pools, seeds: Array.from({ length: 30 }, (_, i) => i + 1) });
    assert.deepEqual(r.failures.slice(0, 2), []);
    assert.deepEqual(r.errors.slice(0, 2), []);
    assert.equal(stageQuestionCount(stage), def.mission === 'comparison' ? 2 : 1, '比較問題は2問（HP 2）');
  });
}

// ---------------------------------------------------------------- スター
test('スター：誤答とヒントから決める（ハートの残りではない）・最高記録は下がらない', () => {
  const table = [
    [{ cleared: true, wrongCount: 0, hintCount: 0 }, 3],
    [{ cleared: true, wrongCount: 1, hintCount: 0 }, 2],
    [{ cleared: true, wrongCount: 2, hintCount: 0 }, 1],
    [{ cleared: true, wrongCount: 0, hintCount: 1 }, 1],
    [{ cleared: true, wrongCount: 1, hintCount: 3 }, 1],
    [{ cleared: false, wrongCount: 0, hintCount: 0 }, 0],
    [{ cleared: false, wrongCount: 3, hintCount: 0 }, 0],
  ];
  for (const [input, stars] of table) assert.equal(computeStars(input), stars, JSON.stringify(input));
  const best = [[0, 1, 1], [1, 3, 3], [3, 1, 3], [2, 2, 2], [3, 0, 3], [undefined, 2, 2]];
  for (const [saved, earned, expected] of best) assert.equal(mergeBestStars(saved, earned), expected);
  assert.equal(maxStarsNow({ wrongCount: 0, hintCount: 1 }), 1);
  assert.equal(starText(2), '★★☆');
  assert.equal(STAR_RULES.max, 3);
});

// ---------------------------------------------------------------- バトル
function fakeItems(n) {
  return Array.from({ length: n }, (_, i) => ({ id: `q${i}`, index: i, mission: 'build', kind: 'run' }));
}

test('バトル：1問クリアで敵のHP −1、答え合わせ1回の誤答でハート −1（同じキーは1回だけ）、HPは負にならない', () => {
  const s = createQuestSession({ stage: catalog.stage('01-1'), items: fakeItems(2), playerHp: 3 });
  assert.equal(s.status, QUEST_STATUS.PREPARING);
  assert.equal(applyWrong(s, 'a').accepted, false, '始まる前はダメージを受けない');
  assert.ok(showIntro(s));
  assert.ok(beginBattle(s));
  assert.equal(applyWrong(s, 'k1').hp, 2);
  assert.equal(applyWrong(s, 'k1').accepted, false, '同じ答え合わせは二重に減らさない');
  const r = applyWrong(s, 'k2');
  assert.equal(r.hp, 1);
  assert.equal(r.lastHeart, true);
  assert.ok(addHint(s));
  assert.equal(s.playerHp, 1, 'ヒントではハートは減らない');
  const c = completeCurrent(s, { incorrectCount: 2, hintCount: 1 });
  assert.equal(c.enemyHp, 1);
  assert.equal(completeCurrent(s, {}).accepted, false, '同じ問題は1回だけ攻撃');
  assert.equal(s.status, QUEST_STATUS.TRANSITIONING);
  assert.ok(advanceQuestion(s));
  assert.ok(isLastItem(s));
  const d = completeCurrent(s, { incorrectCount: 0, hintCount: 0 });
  assert.equal(d.defeated, true);
  assert.equal(s.status, QUEST_STATUS.CLEARED);
  assert.equal(applyWrong(s, 'k3').accepted, false, 'クリアのあとはダメージを受けない');
  assert.equal(abandonQuest(s), false);
  const sum = summarizeQuest(s);
  assert.equal(sum.cleared, true);
  assert.equal(sum.stars, 1, 'ヒントを使ったので★1');
  assert.equal(sum.wrongCount, 2);
  assert.deepEqual(sum.perQuestion.map((p) => p.status), [QUEST_RESULT.RETRY, QUEST_RESULT.FIRST_TRY]);
});

test('バトル：ハート0で失敗（入力を止める）・途中の問題は△、未出題は未挑戦', () => {
  const s = createQuestSession({ stage: catalog.stage('01-boss'), items: fakeItems(3), playerHp: 3 });
  beginBattle(s);
  completeCurrent(s, { incorrectCount: 0 });
  advanceQuestion(s);
  for (const k of ['a', 'b', 'c']) applyWrong(s, k);
  assert.equal(s.status, QUEST_STATUS.FAILED);
  assert.equal(s.playerHp, 0);
  assert.equal(applyWrong(s, 'd').accepted, false);
  assert.equal(s.playerHp, 0, '負にならない');
  assert.equal(completeCurrent(s, {}).accepted, false, '失敗のあとは攻撃できない');
  assert.ok(recordIncomplete(s, { incorrectCount: 3 }));
  const sum = summarizeQuest(s);
  assert.equal(sum.failed, true);
  assert.equal(sum.stars, 0);
  assert.deepEqual(sum.perQuestion.map((p) => p.status), [QUEST_RESULT.FIRST_TRY, QUEST_RESULT.INCOMPLETE, QUEST_RESULT.NOT_REACHED]);
  assert.equal(sum.reachedCount, 2);
});

test('バトル：初期ハートはデータで変えられる・開発者確認（開始する問題・最後のハート）は記録しない', () => {
  const s = createQuestSession({ stage: { ...catalog.stage('01-1'), playerHp: 5 }, items: fakeItems(2), playerHp: 5 });
  assert.equal(s.playerHp, 5);
  assert.equal(s.persistResults, true);
  const dev = createQuestSession({
    stage: catalog.stage('01-boss'), items: fakeItems(3), playerHp: 3, developer: { startQuestion: 2, startHp: 1 },
  });
  assert.equal(dev.currentQuestionIndex, 2);
  assert.equal(dev.enemyHp, 1);
  assert.equal(dev.playerHp, 1);
  assert.equal(dev.persistResults, false);
  const draft = createDefaultSaveData();
  beginBattle(dev);
  completeCurrent(dev, {});
  assert.equal(recordQuestResult(draft, {
    attemptId: dev.sessionId, stageId: '01-boss', grade: 'elementary6', summary: summarizeQuest(dev), persistResults: false,
  }), false);
  assert.deepEqual(draft.questRecords, emptyQuestRecords());
});

// ---------------------------------------------------------------- 解放
test('解放：前のステージを★1でクリアすると次が解放・ボスは1〜4すべて・ワールドクリアとコンプリート', () => {
  let recs = recordsWith({});
  assert.equal(stageStatus(catalog, recs, '01-1'), 'open');
  assert.equal(stageStatus(catalog, recs, '01-2'), 'locked');
  assert.equal(worldStatus(catalog, recs, 'world-01'), 'open');
  assert.equal(worldStatus(catalog, recs, 'world-02'), 'locked', 'WORLD 01 のボスを倒すまで未解放');
  recs = recordsWith({ '01-1': 1 });
  assert.equal(canPlayStage(catalog, recs, '01-2'), true, '★1でも次へ進める');
  assert.equal(worldStatus(catalog, recs, 'world-01'), 'in-progress');
  recs = recordsWith({
    '01-1': 1, '01-2': 1, '01-3': 1,
  });
  assert.equal(stageStatus(catalog, recs, '01-boss'), 'locked', 'ボスは STAGE 1〜4 すべて');
  recs = recordsWith({
    '01-1': 1, '01-2': 2, '01-3': 3, '01-4': 1,
  });
  assert.equal(stageStatus(catalog, recs, '01-boss'), 'open');
  assert.equal(stageStatus(catalog, recs, '01-3'), 'perfect');
  recs = recordsWith({
    '01-1': 1, '01-2': 2, '01-3': 3, '01-4': 1, '01-boss': 1,
  });
  assert.equal(isWorldCleared(catalog, recs, 'world-01'), true);
  assert.equal(isWorldComplete(catalog, recs, 'world-01'), false);
  assert.equal(worldStatus(catalog, recs, 'world-01'), 'cleared');
  assert.equal(isWorldUnlocked(catalog, recs, 'world-02'), true, '条件は満たした');
  assert.equal(worldStatus(catalog, recs, 'world-02'), 'open', 'WORLD 02 に挑戦できる');
  // 未実装のワールドは、条件を満たしてもプレイできない（データで implemented を外したカタログで確かめる）
  const w2off = structuredClone(worldsJson);
  w2off.worlds.find((w) => w.id === 'world-02').implemented = false;
  const partial = createQuestCatalog(w2off, stagesJson, enemiesJson);
  assert.equal(worldStatus(partial, recs, 'world-02'), 'coming-soon', '未実装はプレイできない');
  assert.equal(partial.maxStarsForGrade('elementary6'), 45, '未実装のステージはスターの分母に入れない');
  recs = recordsWith(Object.fromEntries(W1.map((id) => [id, 3])));
  assert.equal(worldStatus(catalog, recs, 'world-01'), 'complete');
  const p = questProgress(catalog, recs, 'elementary6');
  assert.equal(p.stars, 15);
  assert.equal(p.maxStars, 60);
  assert.equal(p.clearedWorlds, 1);
  assert.equal(p.completeWorlds, 1);
  assert.equal(nextStageOf(catalog, '01-1').id, '01-2');
  assert.equal(nextStageOf(catalog, '01-boss'), null);
  // 保存データにある未知のステージは数えない
  const unknown = recordsWith({ '01-1': 3, '99-9': 3 });
  assert.equal(questProgress(catalog, unknown, 'junior2').stars, 3);
});

// ---------------------------------------------------------------- 記録
test('記録：開始・クリア・失敗・途中終了（それぞれ1回だけ）。最高スターは下がらない', () => {
  const d = createDefaultSaveData();
  const start = (id) => recordQuestStart(d, {
    attemptId: id, stageId: '01-1', enemyId: 'enemy-001', startedAt: new Date().toISOString(), tabId: 't',
  });
  const summary = (stars, cleared = true) => ({
    cleared, failed: !cleared, stars, correctCount: cleared ? 2 : 1, wrongCount: 3 - stars, hintCount: 0, playMs: 60000,
  });
  start('a1');
  assert.equal(d.activeQuest.attemptId, 'a1');
  assert.equal(d.questRecords.enemies['enemy-001'].encountered, true);
  const r1 = recordQuestResult(d, {
    attemptId: 'a1', stageId: '01-1', enemyId: 'enemy-001', grade: 'elementary6', summary: summary(2),
  });
  assert.equal(r1.firstClear, true);
  assert.equal(r1.firstDefeat, true);
  assert.equal(d.activeQuest, null);
  assert.equal(recordQuestResult(d, {
    attemptId: 'a1', stageId: '01-1', enemyId: 'enemy-001', grade: 'elementary6', summary: summary(3),
  }), false, '同じ挑戦は1回だけ');
  start('a2');
  const r2 = recordQuestResult(d, {
    attemptId: 'a2', stageId: '01-1', enemyId: 'enemy-001', grade: 'elementary6', summary: summary(1),
  });
  assert.equal(r2.bestStars, 2, '最高記録は下がらない');
  assert.equal(r2.newBest, false);
  start('a3');
  recordQuestResult(d, {
    attemptId: 'a3', stageId: '01-1', enemyId: 'enemy-001', grade: 'elementary6', summary: summary(0, false),
  });
  start('a4');
  assert.equal(recordQuestAbandon(d, 'a4', '01-1'), true);
  assert.equal(recordQuestAbandon(d, 'a4', '01-1'), false, '途中終了も1回だけ');
  const r = d.questRecords.stages['01-1'];
  assert.equal(r.attempts, 4);
  assert.equal(r.clears, 2);
  assert.equal(r.failures, 1);
  assert.equal(r.abandonedAttempts, 1);
  assert.equal(r.bestStars, 2);
  assert.equal(d.questRecords.enemies['enemy-001'].defeats, 2);
  const t = questTotals(d);
  assert.equal(t.attempts, 4);
  assert.equal(t.clears, 2);
  // 学習量（プレイ回数・解答数・時間・学習した日）には入れるが、正解率には入れない
  const ov = overview(d, 'elementary6');
  assert.equal(ov.sessions, 3);
  assert.equal(ov.questions, 2 + 2 + 1);
  assert.equal(ov.firstRate, null);
  assert.equal(d.studyDays.length, 1);
  assert.equal(d.recentSessions[0].playMode, 'quest');
  assert.equal(d.recentSessions[0].questCleared, false);
  assert.equal(d.challengeRecords && Object.keys(d.challengeRecords).length, 0, 'パーフェクトの記録とは別');
});

test('保存：古いデータに初期状態を補う・検証・引継ぎコードに含める（進行中の挑戦は含めない）', async () => {
  const old = createDefaultSaveData();
  delete old.questRecords;
  delete old.activeQuest;
  const migrated = migrateSaveData(old);
  assert.deepEqual(migrated.questRecords, emptyQuestRecords());
  assert.equal(migrated.activeQuest, null);
  assert.ok(validateSaveData(migrated).ok !== false);
  const d = createDefaultSaveData();
  recordQuestStart(d, {
    attemptId: 'x', stageId: '01-1', enemyId: 'enemy-001', startedAt: new Date().toISOString(), tabId: 't',
  });
  recordQuestResult(d, {
    attemptId: 'x',
    stageId: '01-1',
    enemyId: 'enemy-001',
    grade: 'junior2',
    summary: {
      cleared: true, stars: 3, correctCount: 2, wrongCount: 0, hintCount: 0, playMs: 1000,
    },
  });
  recordQuestStart(d, {
    attemptId: 'y', stageId: '01-2', enemyId: 'enemy-002', startedAt: new Date().toISOString(), tabId: 't',
  });
  // 未知のステージの記録は消さずに残す
  d.questRecords.stages['09-9'] = { attempts: 1, clears: 1, bestStars: 3 };
  const { code } = await encodeTransferCode(d);
  const back = await decodeTransferCode(code);
  assert.equal(back.questRecords.stages['01-1'].bestStars, 3);
  assert.equal(back.questRecords.stages['09-9'].bestStars, 3);
  assert.equal(back.activeQuest, null);
});
