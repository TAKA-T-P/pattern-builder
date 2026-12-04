/**
 * 第6-C段階：全ワールド（WORLD 01〜10・50ステージ・50体）・モンスター図鑑・チャプター・全攻略。
 * データの件数と整合・出題条件（難易度の表示・段位認定の登録）・全50ステージの一括生成（100シード以上）・
 * ワールドの解放・スターと完全攻略・図鑑の状態と完成判定・達成の検出・Ver. 0.7.0 の保存データとの互換性。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MISSIONS, MISSION_IDS } from '../js/quest/quest-config.js';
import { createQuestCatalog, stageQuestionCount } from '../js/quest/quest-catalog.js';
import {
  definitionDifficulties, difficultyLabelOf, registeredJudgeTypes, judgeCourse, validateDefinition, validateQuestData,
} from '../js/quest/quest-validator.js';
import { prepareStageQuestions, validateStageGeneration } from '../js/quest/quest-question-manager.js';
import {
  canPlayStage, isWorldCleared, isWorldComplete, isWorldUnlocked, questProgress, worldStatus,
} from '../js/quest/quest-unlocks.js';
import {
  COLLECTION_FILTERS, MONSTER_TYPES, chapterProgress, collectionEntries, collectionSummary, filterCollection, isAllWorldClear,
  isChapterCleared, isPerfectQuest, previewQuestRecords, questAchievements, questSnapshot,
} from '../js/quest/monster-collection.js';
import { recordQuestResult, recordQuestStart } from '../js/quest/quest-records.js';
import { createDefaultSaveData, migrateSaveData, validateSaveData } from '../js/storage/save-schema.js';
import { decodeTransferCode, encodeTransferCode } from '../js/storage/transfer-code.js';
import { getTemplate } from '../js/generators/template-registry.js';
import { createRng } from '../js/utils/random.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const worldsJson = readJson('data/quest-worlds.json');
const stagesJson = readJson('data/quest-stages.json');
const enemiesJson = readJson('data/quest-enemies.json');
const pools = readJson('data/item-pools.json');
const catalog = createQuestCatalog(worldsJson, stagesJson, enemiesJson);
const pad2 = (n) => String(n).padStart(2, '0');
const stageIdsOf = (n) => [1, 2, 3, 4].map((k) => `${pad2(n)}-${k}`).concat(`${pad2(n)}-boss`);
const ALL_STAGE_IDS = Array.from({ length: 10 }, (_, i) => stageIdsOf(i + 1)).flat();

/** ステージID → 最高スター の記録（敵の記録はなし＝Ver. 0.7.0 の記録やステージだけの記録の扱いも確かめられる） */
const recordsWith = (map) => ({
  stages: Object.fromEntries(Object.entries(map).map(([id, bestStars]) => [id, { bestStars, clears: bestStars > 0 ? 1 : 0 }])),
  enemies: {},
});
const allWith = (stars, ids = ALL_STAGE_IDS) => recordsWith(Object.fromEntries(ids.map((id) => [id, stars])));
const bossesOf = (...worlds) => worlds.flatMap((n) => [...stageIdsOf(n)]);

// 指示書 17-1 のモンスター一覧（名前・アイコン）
const MONSTERS = [
  ['メニュースライム', '🟢'], ['ファッションラビット', '🐰'], ['グルメゴースト', '👻'], ['トリプルゴーレム', '🗿'], ['メニュードラゴン', '🐉'],
  ['カードスライム', '🟦'], ['ナンバーバット', '🦇'], ['イーブンウルフ', '🐺'], ['ミラーフォックス', '🦊'], ['カードゴーレム', '🗿'],
  ['ラインペンギン', '🐧'], ['ロールソルジャー', '💂'], ['ペアフェアリー', '🧚'], ['マッチライオン', '🦁'], ['コンビネーションナイト', '🛡️'],
  ['ゲートゴーレム', '🗿'], ['セレクトファントム', '👻'], ['ミラーナイト', '⚔️'], ['ラビリンスミノタウロス', '🐂'], ['パターンドラゴン', '🐉'],
  ['コインクラブ', '🦀'], ['ダブルタートル', '🐢'], ['コインフィッシュ', '🐠'], ['トリプルオクトパス', '🐙'], ['コインゴースト', '👻'],
  ['ダイススライム', '🟣'], ['ツインバット', '🦇'], ['サムゴースト', '👻'], ['プロダクトゴーレム', '🗿'], ['ダイスドラゴン', '🐲'],
  ['ジェムスライム', '🔴'], ['ラッキーモール', '🦔'], ['リターンフォックス', '🦊'], ['ペアクリスタル', '💠'], ['ジュエルゴーレム', '🗿'],
  ['グースライム', '✊'], ['チョキクラブ', '✌️'], ['パーナイト', '🖐️'], ['トリプルファイター', '🥊'], ['ジャンケンキング', '👑'],
  ['ルーレットスライム', '🎡'], ['ツインオラクル', '🔮'], ['リバースゴースト', '👻'], ['インバースメイジ', '🪄'], ['フォーチュンウィザード', '🧙'],
  ['ツリーガーディアン', '🌳'], ['テーブルガーディアン', '🛡️'], ['ジャッジフェニックス', '🔥'], ['リバースドラゴン', '🐉'], ['カオス・パターン', '🐲'],
];

// ---------------------------------------------------------------- データ
test('データ：10ワールド・50ステージ・50体（通常40・ボス10）、小6は20ステージ・20体・60スター、中2は50・50・150', () => {
  assert.deepEqual(catalog.errors, []);
  assert.equal(catalog.worlds.filter((w) => catalog.isPlayableWorld(w.id)).length, 10);
  assert.equal(catalog.stages.filter((s) => catalog.isPlayableStage(s.id)).length, 50);
  assert.equal(catalog.enemies.length, 50);
  assert.equal(catalog.enemies.filter((e) => !e.isBoss).length, 40);
  assert.equal(catalog.enemies.filter((e) => e.isBoss).length, 10);
  assert.equal(catalog.playableStagesForGrade('elementary6').length, 20);
  assert.equal(collectionEntries(catalog, recordsWith({}), 'elementary6').length, 20);
  assert.equal(catalog.maxStarsForGrade('elementary6'), 60);
  assert.equal(catalog.playableStagesForGrade('junior2').length, 50);
  assert.equal(collectionEntries(catalog, recordsWith({}), 'junior2').length, 50);
  assert.equal(catalog.maxStarsForGrade('junior2'), 150);
  assert.deepEqual(catalog.stages.map((s) => s.id).sort(), [...ALL_STAGE_IDS].sort());
});

test('データ：各ワールドに通常4・ボス1、敵は1ステージに1体、名前・アイコンは指示書の一覧、説明・種類あり、IDの重複なし', () => {
  for (const w of catalog.worlds) {
    const stages = catalog.stagesOfWorld(w.id);
    assert.deepEqual(stages.map((s) => s.id), stageIdsOf(w.number), w.id);
    assert.equal(stages.filter((s) => s.isBoss).length, 1);
    assert.equal(stages.at(-1).isBoss, true);
    assert.deepEqual(stages.at(-1).prerequisiteStageIds, stageIdsOf(w.number).slice(0, 4), 'ボスは STAGE 1〜4 すべて');
    assert.equal(w.chapter, w.number <= 4 ? 1 : 2);
    assert.ok(w.description.length > 10, `${w.id} の紹介文`);
    assert.deepEqual(w.grades, w.number <= 4 ? ['elementary6', 'junior2'] : ['junior2']);
  }
  const enemyIds = new Set();
  catalog.enemies.forEach((e, i) => {
    assert.equal(e.id, `enemy-${String(i + 1).padStart(3, '0')}`);
    assert.equal(e.number, i + 1);
    assert.deepEqual([e.name, e.icon], MONSTERS[i], e.id);
    assert.ok(MONSTER_TYPES[e.type], `${e.id} の種類`);
    // 説明は2〜3文程度（「。」「！」で区切った文の数）
    const sentences = e.description.split(/[。！]/).filter((x) => x.trim()).length;
    assert.ok(sentences >= 2 && sentences <= 3, `${e.id} の説明は2〜3文（${sentences}）`);
    assert.equal(e.image, null);
    assert.ok(!enemyIds.has(e.id));
    enemyIds.add(e.id);
    const stage = catalog.stages.filter((s) => s.enemyId === e.id);
    assert.equal(stage.length, 1, `${e.id} は1ステージ`);
    assert.equal(stage[0].isBoss, e.isBoss);
    assert.equal(stage[0].worldId, e.worldId);
  });
  // 解放条件：WORLD 10 は WORLD 09 だけ（WORLD 04 を必須にしない）
  assert.deepEqual(catalog.world('world-10').unlockAfterWorldIds, ['world-09']);
  assert.equal(catalog.world('world-05').initiallyUnlocked, true);
});

test('出題条件：ハート3・問題数1〜3（比較は2問）・難易度の表示が生成条件と一致・全13カテゴリと全8ミッションを使う', () => {
  const categories = new Set();
  const missions = new Set();
  for (const s of catalog.stages) {
    assert.equal(s.playerHp, 3, s.id);
    const n = stageQuestionCount(s);
    assert.ok(n >= 1 && n <= 3, `${s.id} の問題数 ${n}`);
    assert.equal(catalog.enemyHpOf(s), n);
    if (s.isBoss) assert.equal(n, 3, `${s.id}：ボスは3問`);
    assert.equal(s.difficultyLabel, difficultyLabelOf(s), `${s.id} の難易度の表示`);
    for (const d of s.questions) {
      assert.deepEqual(validateDefinition(d), [], s.id);
      missions.add(d.mission);
      assert.ok(definitionDifficulties(d).length > 0, `${s.id}：難易度を指定する`);
      for (const id of d.templateId ? [d.templateId] : (d.templateIds ?? [])) categories.add(getTemplate(id).categoryGroup);
      if (d.mission === 'comparison') ['people', 'permutation', 'combination'].forEach((c) => categories.add(c));
      // リバースは確率編（中2以上）のワールドだけ
      if (d.mission === 'reverse') assert.ok(catalog.world(s.worldId).number >= 5);
      if (d.learningContent === 'probability') assert.ok(catalog.world(s.worldId).number >= 5, `${s.id}：確率は中2以上`);
    }
  }
  assert.equal(categories.size, 13, [...categories].join(','));
  assert.deepEqual([...missions].sort(), [...MISSION_IDS].sort());
});

test('ジャッジ：段位認定の3択に登録されたテンプレート・レベル・形式・難易度だけを使う（登録のない組み合わせはデータの検証で拒否）', () => {
  let judges = 0;
  for (const s of catalog.stages) {
    for (const d of s.questions.filter((x) => MISSIONS[x.mission].kind === 'judge')) {
      judges += 1;
      for (const id of d.templateIds) {
        const types = registeredJudgeTypes(judgeCourse(d), d.level, id);
        assert.ok(types?.[d.format]?.includes(d.difficulty), `${s.id}：${id} L${d.level} ${d.format} ★${d.difficulty}`);
      }
    }
  }
  assert.ok(judges >= 15);
  // 登録のない組み合わせ（コイン3回・メニュー・1回だけ投げる など）は使えない
  const bad = (def) => validateDefinition({ mission: 'judge-answer', format: 'tree', difficulty: 2, ...def });
  assert.ok(bad({ learningContent: 'probability', level: 4, templateIds: ['coin-at-least'] }).length > 0, 'レベルに登録がない');
  assert.ok(bad({ learningContent: 'counting', level: 1, templateIds: ['menu-two-groups'] }).length > 0, 'メニューは対象外');
  assert.ok(bad({ learningContent: 'counting', level: 1, templateIds: ['permutation-partial'] }).length > 0, '難易度の登録がない');
  assert.ok(bad({ learningContent: 'counting', level: 2, templateIds: [] }).length > 0, 'テンプレートの指定が必要');
  assert.deepEqual(bad({ learningContent: 'counting', level: 2, templateIds: ['permutation-partial'] }), []);
  // 難易度の表示と出題条件が食い違うステージはプレイできないものとして扱う
  const stages = structuredClone(stagesJson.stages);
  stages.find((s) => s.id === '02-1').difficultyLabel = '★★★';
  const r = validateQuestData({ worlds: worldsJson.worlds, stages, enemies: enemiesJson.enemies });
  assert.ok(r.invalidStageIds.has('02-1'));
});

// ---------------------------------------------------------------- 一括生成
test('一括生成：全50ステージ × 100シードで、問題数・条件・数学的な正しさ・正しい答えでクリア・重複なし・上限・学習ステップ', () => {
  const seeds = Array.from({ length: 100 }, (_, i) => (i * 7919 + 101) >>> 0);
  let total = 0;
  const all = { maxOutcomes: 0, maxDepth: 0, maxRows: 0, maxColumns: 0 };
  for (const stage of catalog.stages) {
    const world = catalog.world(stage.worldId);
    const grade = world.grades.includes('elementary6') ? 'elementary6' : 'junior2';
    const r = validateStageGeneration(stage, { pools, seeds, grade });
    assert.equal(r.failures.length, 0, `${stage.id}：生成の失敗 ${JSON.stringify(r.failures.slice(0, 3))}`);
    assert.equal(r.errors.length, 0, `${stage.id}：${JSON.stringify(r.errors.slice(0, 3))}`);
    assert.equal(r.ok, seeds.length);
    assert.equal(r.stats.questions, seeds.length * stageQuestionCount(stage));
    assert.equal(r.stats.stepsMissing, 0);
    for (const k of Object.keys(all)) all[k] = Math.max(all[k], r.stats[k]);
    total += r.runs;
  }
  assert.ok(total >= 5000, `検証したステージ数 ${total}`);
  assert.ok(all.maxOutcomes <= 36 && all.maxDepth <= 3 && all.maxRows <= 6 && all.maxColumns <= 6, JSON.stringify(all));
});

test('一括生成：同じシードなら同じ問題、比較問題は同じ題材・人数の2問、WORLD 08 のボスは27通りの樹形図を作らせない', () => {
  for (const id of ['02-boss', '03-3', '06-3', '08-boss', '10-boss']) {
    const a = prepareStageQuestions({ stage: catalog.stage(id), pools, seed: 4242, grade: 'junior2' });
    const b = prepareStageQuestions({ stage: catalog.stage(id), pools, seed: 4242, grade: 'junior2' });
    assert.deepEqual(a.items.map((x) => x.signature), b.items.map((x) => x.signature), id);
  }
  for (let seed = 1; seed <= 30; seed += 1) {
    const p = prepareStageQuestions({ stage: catalog.stage('03-3'), pools, seed, grade: 'elementary6' });
    const [x, y] = p.items;
    assert.equal(p.items.length, 2);
    assert.equal(x.base.totalCount > y.base.totalCount, true, '並べ方のほうが多い（順番を区別する）');
    assert.equal(x.base.type, y.base.type);
    const boss = prepareStageQuestions({ stage: catalog.stage('08-boss'), pools, seed, grade: 'junior2' });
    for (const it of boss.items.filter((i) => i.base?.totalCount === 27)) {
      assert.ok(['answer', 'search'].includes(it.mission), '27通りの樹形図は完成した図で使う');
      assert.ok(it.question.questStartStep > 0);
    }
  }
});

// ---------------------------------------------------------------- 解放
test('解放：小6は WORLD 01 だけ・中2は 01 と 05。ボスを倒すと次のワールド。WORLD 10 は 09 だけ（04 は不要）', () => {
  const open = (recs, grade) => catalog.worldsForGrade(grade).filter((w) => isWorldUnlocked(catalog, recs, w.id)).map((w) => w.number);
  assert.deepEqual(open(recordsWith({}), 'elementary6'), [1]);
  assert.deepEqual(open(recordsWith({}), 'junior2'), [1, 5]);
  const cases = [[1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10]];
  for (const [n, next] of cases) {
    const before = n <= 4 ? Array.from({ length: n - 1 }, (_, i) => i + 1) : Array.from({ length: n - 5 }, (_, i) => i + 5);
    const recsBefore = allWith(1, bossesOf(...before));
    assert.equal(isWorldUnlocked(catalog, recsBefore, `world-${pad2(next)}`), next === 5, `WORLD ${next} は WORLD ${n} の前は未解放`);
    const recs = allWith(1, bossesOf(...before, n));
    assert.equal(isWorldUnlocked(catalog, recs, `world-${pad2(next)}`), true, `WORLD ${n} 撃破 → WORLD ${next}`);
    // ボス以外の4ステージだけでは解放しない
    const noBoss = allWith(1, [...bossesOf(...before), ...stageIdsOf(n).slice(0, 4)]);
    if (next !== 5) assert.equal(isWorldUnlocked(catalog, noBoss, `world-${pad2(next)}`), false);
  }
  // WORLD 04 を攻略していなくても、確率編を最後まで進められる
  const prob = allWith(1, bossesOf(5, 6, 7, 8, 9));
  assert.equal(isWorldCleared(catalog, prob, 'world-04'), false);
  assert.equal(canPlayStage(catalog, prob, '10-1'), true);
  assert.equal(isChapterCleared(catalog, allWith(1, bossesOf(5, 6, 7, 8, 9, 10)), 2), true, '確率編の攻略');
  assert.equal(isAllWorldClear(catalog, allWith(1, bossesOf(5, 6, 7, 8, 9, 10))), false, '確率編だけでは全ワールド攻略ではない');
  assert.equal(isChapterCleared(catalog, allWith(1, bossesOf(1, 2, 3, 4)), 1, 'elementary6'), true, '場合の数編の攻略');
  // ステージ：STAGE 1 はワールドの解放時、STAGE 2〜4 は直前を★1、ボスは4つすべて
  const w2 = allWith(1, bossesOf(1));
  assert.equal(canPlayStage(catalog, w2, '02-1'), true);
  assert.equal(canPlayStage(catalog, w2, '02-2'), false);
  assert.equal(canPlayStage(catalog, allWith(1, [...bossesOf(1), '02-1']), '02-2'), true);
  assert.equal(canPlayStage(catalog, allWith(1, [...bossesOf(1), '02-1', '02-2', '02-3']), '02-boss'), false);
});

// ---------------------------------------------------------------- スター・完全攻略
test('スター・完全攻略：全ステージ★1で全ワールド攻略、ボスだけでは完全攻略にならない、149と150、小6は60', () => {
  const allOne = allWith(1);
  assert.equal(isAllWorldClear(catalog, allOne), true, '全ステージ★1で全ワールド攻略');
  assert.equal(isPerfectQuest(catalog, allOne), false);
  const bossOnly = allWith(3, catalog.stages.filter((s) => s.isBoss).map((s) => s.id));
  assert.equal(isPerfectQuest(catalog, bossOnly), false, 'ボスの★3だけでは完全攻略にならない');
  assert.equal(isWorldComplete(catalog, bossOnly, 'world-01'), false);
  const almost = allWith(3);
  almost.stages['07-3'].bestStars = 2;
  assert.equal(questProgress(catalog, almost, 'junior2').stars, 149);
  assert.equal(isPerfectQuest(catalog, almost), false, '149スターでは完全攻略にならない');
  const full = allWith(3);
  assert.equal(questProgress(catalog, full, 'junior2').stars, 150);
  assert.equal(isPerfectQuest(catalog, full), true, '150スターで完全攻略');
  // 小6：WORLD 01〜04 の60スターで完全攻略。確率編のスターは数えない
  const e6 = allWith(3, bossesOf(1, 2, 3, 4));
  assert.equal(questProgress(catalog, e6, 'elementary6').stars, 60);
  assert.equal(isPerfectQuest(catalog, e6, 'elementary6'), true);
  assert.equal(isPerfectQuest(catalog, e6, 'junior2'), false);
  const mixed = allWith(3);
  assert.equal(questProgress(catalog, mixed, 'elementary6').stars, 60, '小6では確率編のスターを加えない');
  assert.equal(questProgress(catalog, mixed, 'elementary6').maxStars, 60);
});

test('スター：再挑戦の低い成績で最高スターは下がらず、★3の金の枠も残る', () => {
  const d = createDefaultSaveData();
  const play = (id, stars) => {
    recordQuestStart(d, {
      attemptId: id, stageId: '02-1', enemyId: 'enemy-006', startedAt: new Date().toISOString(), tabId: 't',
    });
    return recordQuestResult(d, {
      attemptId: id,
      stageId: '02-1',
      enemyId: 'enemy-006',
      grade: 'elementary6',
      summary: {
        cleared: true, failed: false, stars, correctCount: 2, wrongCount: 3 - stars, hintCount: 0, playMs: 1000,
      },
    });
  };
  play('p1', 3);
  play('p2', 1);
  assert.equal(d.questRecords.stages['02-1'].bestStars, 3);
  const e = collectionEntries(catalog, d.questRecords, 'elementary6').find((x) => x.enemy.id === 'enemy-006');
  assert.equal(e.state, 'perfect');
  assert.equal(e.defeats, 2);
});

// ---------------------------------------------------------------- 図鑑
test('図鑑：最初は0体、遭遇で遭遇済み（負けても残る）、初回撃破で登録、再撃破で増えない、絞り込み', () => {
  const d = createDefaultSaveData();
  const grade = 'junior2';
  const sum = () => collectionSummary(collectionEntries(catalog, d.questRecords, grade));
  assert.deepEqual([sum().collected, sum().total, sum().perfect, sum().rate], [0, 50, 0, 0]);
  const start = (id, stageId, enemyId) => recordQuestStart(d, {
    attemptId: id, stageId, enemyId, startedAt: new Date().toISOString(), tabId: 't',
  });
  const result = (id, stageId, enemyId, stars) => recordQuestResult(d, {
    attemptId: id,
    stageId,
    enemyId,
    grade,
    summary: {
      cleared: stars > 0, failed: stars === 0, stars, correctCount: 1, wrongCount: 1, hintCount: 0, playMs: 1000,
    },
  });
  start('a', '05-1', 'enemy-021');
  const entry = () => collectionEntries(catalog, d.questRecords, grade).find((x) => x.enemy.id === 'enemy-021');
  assert.equal(entry().state, 'seen');
  result('a', '05-1', 'enemy-021', 0);
  assert.equal(entry().state, 'seen', '負けても遭遇済みのまま');
  assert.equal(sum().collected, 0);
  const before = questSnapshot(catalog, d.questRecords, grade);
  start('b', '05-1', 'enemy-021');
  result('b', '05-1', 'enemy-021', 2);
  const after = questSnapshot(catalog, d.questRecords, grade);
  assert.equal(entry().state, 'defeated');
  assert.equal(sum().collected, 1);
  assert.equal(sum().rate, 2);
  assert.equal(questAchievements(before, after, { enemyId: 'enemy-021', worldId: 'world-05' }).newMonster, true, 'NEW MONSTER!');
  start('c', '05-1', 'enemy-021');
  result('c', '05-1', 'enemy-021', 3);
  const after2 = questSnapshot(catalog, d.questRecords, grade);
  const a2 = questAchievements(after, after2, { enemyId: 'enemy-021', worldId: 'world-05' });
  assert.equal(a2.newMonster, false, '再撃破では NEW MONSTER! を出さない');
  assert.equal(a2.perfectDefeat, true, '初めての★3で PERFECT DEFEAT!');
  assert.equal(sum().collected, 1, '再撃破で収集数は増えない');
  assert.equal(sum().perfect, 1);
  start('d', '05-1', 'enemy-021');
  result('d', '05-1', 'enemy-021', 1);
  assert.equal(questAchievements(after2, questSnapshot(catalog, d.questRecords, grade), { enemyId: 'enemy-021' }).perfectDefeat, false);
  assert.equal(entry().state, 'perfect', '★1で倒しても金の枠は残る');
  assert.equal(entry().encounters, 4);
  assert.equal(entry().defeats, 3);
  assert.ok(entry().firstDefeatedAt && entry().lastDefeatedAt);
  // 絞り込み
  const list = collectionEntries(catalog, d.questRecords, grade);
  assert.deepEqual(COLLECTION_FILTERS.map((f) => f.id), ['all', 'defeated', 'undefeated', 'not-perfect']);
  assert.equal(filterCollection(list, { state: 'defeated' }).length, 1);
  assert.equal(filterCollection(list, { state: 'undefeated' }).length, 49);
  assert.equal(filterCollection(list, { state: 'not-perfect' }).length, 49);
  assert.equal(filterCollection(list, { worldId: 'world-05' }).length, 5);
  assert.equal(filterCollection(list, { worldId: 'world-05', state: 'defeated' }).length, 1);
  assert.equal(filterCollection(list, { worldId: 'world-02', state: 'defeated' }).length, 0);
});

test('図鑑の完成：小6は20体・中2は50体。ワールド5体・場合の数編20体・確率編30体・全50体の判定', () => {
  const none = recordsWith({});
  const w1 = allWith(1, stageIdsOf(1));
  const ch1 = allWith(1, bossesOf(1, 2, 3, 4));
  const ch2 = allWith(1, bossesOf(5, 6, 7, 8, 9, 10));
  const all = allWith(2);
  const snap = (r) => questSnapshot(catalog, r, 'junior2');
  const ach = (a, b, worldId) => questAchievements(snap(a), snap(b), { worldId });
  assert.equal(ach(none, w1, 'world-01').worldCollection, true, 'WORLD COLLECTION COMPLETE!');
  assert.deepEqual(ach(w1, ch1, 'world-04').chapterCollection, [1], '場合の数編の図鑑完成');
  assert.equal(ach(w1, ch1, 'world-04').chapterClear, 1, 'CHAPTER CLEAR!（場合の数編）');
  assert.deepEqual(ach(none, ch2, 'world-10').chapterCollection, [2], '確率編の図鑑完成');
  assert.equal(ach(none, ch2, 'world-10').allWorldClear, false, 'WORLD 10 だけでは全ワールド攻略にならない');
  assert.equal(ach(ch2, all, 'world-04').allMonsters, true, 'ALL MONSTERS COMPLETE!');
  assert.equal(ach(ch2, all, 'world-04').allWorldClear, true);
  assert.equal(ach(all, allWith(3), 'world-04').perfectQuest, true, 'PERFECT QUEST COMPLETE!');
  assert.equal(collectionSummary(collectionEntries(catalog, ch1, 'elementary6')).complete, true, '小6は20体で完成');
  assert.equal(collectionSummary(collectionEntries(catalog, ch1, 'junior2')).complete, false);
  assert.equal(collectionSummary(collectionEntries(catalog, all, 'junior2')).complete, true);
  assert.equal(collectionSummary(collectionEntries(catalog, allWith(3), 'junior2')).perfectComplete, true, '全50体★3で図鑑もパーフェクト');
  const cp = chapterProgress(catalog, ch1, 1, 'elementary6');
  assert.deepEqual([cp.clearedWorlds, cp.worlds, cp.clearedStages, cp.stages, cp.stars, cp.maxStars, cp.defeatedMonsters, cp.monsters], [4, 4, 20, 20, 20, 60, 20, 20]);
});

test('図鑑のプレビュー用の一時的な記録：未遭遇・一部・ワールド・20体・30体・50体・150スター', () => {
  const s = (kind, grade = 'junior2') => collectionSummary(collectionEntries(catalog, previewQuestRecords(catalog, kind), grade));
  assert.equal(s('none').seen, 0);
  assert.ok(s('partial').collected > 0 && s('partial').seen > s('partial').collected);
  assert.equal(s('world').collected, 5);
  assert.equal(s('chapter1', 'elementary6').collected, 20);
  assert.equal(s('chapter2').collected, 30);
  assert.equal(s('all').collected, 50);
  assert.equal(questProgress(catalog, previewQuestRecords(catalog, 'perfect'), 'junior2').stars, 150);
  // 一時的な記録は保存データの検証にも通る（形が同じ）
  const d = createDefaultSaveData();
  d.questRecords = previewQuestRecords(catalog, 'perfect');
  assert.deepEqual(validateSaveData(d), []);
});

// ---------------------------------------------------------------- 互換性
test('Ver. 0.7.0 の保存データ：WORLD 01 のスター・撃破を維持し、図鑑に登録済み、WORLD 02 に挑戦できる。引継ぎコードで復元', async () => {
  // Ver. 0.7.0 で WORLD 01 をすべてクリアした保存データ（questRecords に WORLD 01 だけ）
  const old = createDefaultSaveData();
  const at = '2026-12-04T10:00:00.000Z';
  for (const [i, id] of stageIdsOf(1).entries()) {
    old.questRecords.stages[id] = {
      attempts: 1, clears: 1, failures: 0, abandonedAttempts: 0, bestStars: (i % 3) + 1, bestWrongCount: 0, totalCorrect: 2, totalIncomplete: 0, totalPlayTime: 60, totalWrongCount: 0, totalHintCount: 0, firstClearedAt: at, lastClearedAt: at, bestStarsAt: at, lastPlayedAt: at,
    };
    old.questRecords.enemies[`enemy-00${i + 1}`] = {
      encountered: true, defeated: true, encounters: 1, defeats: 1, firstEncounteredAt: at, firstDefeatedAt: at, lastDefeatedAt: at,
    };
  }
  const data = migrateSaveData(structuredClone(old));
  const recs = data.questRecords;
  assert.equal(questProgress(catalog, recs, 'elementary6').stars, 1 + 2 + 3 + 1 + 2);
  assert.equal(worldStatus(catalog, recs, 'world-02'), 'open', 'WORLD 01 のボスを倒していれば WORLD 02 に挑戦できる');
  const entries = collectionEntries(catalog, recs, 'elementary6');
  assert.equal(entries.filter((e) => e.defeated).length, 5, '撃破済みのモンスターは図鑑に登録済み');
  // 図鑑を初めて開いても NEW MONSTER! は出ない（達成は挑戦の前後の差だけで判定する）
  const snap = questSnapshot(catalog, recs, 'elementary6');
  assert.equal(questAchievements(snap, snap, { enemyId: 'enemy-001' }).newMonster, false);
  // 敵の記録がない古い記録でも、ステージのクリアから撃破済みとして扱う
  const stagesOnly = { stages: recs.stages, enemies: {} };
  assert.equal(collectionEntries(catalog, stagesOnly, 'elementary6').filter((e) => e.defeated).length, 5);
  // 新しい引継ぎコード：全攻略の記録を復元
  const full = createDefaultSaveData();
  full.questRecords = previewQuestRecords(catalog, 'perfect');
  const { code } = await encodeTransferCode(full);
  const back = await decodeTransferCode(code);
  assert.equal(questProgress(catalog, back.questRecords, 'junior2').stars, 150);
  assert.equal(collectionSummary(collectionEntries(catalog, back.questRecords, 'junior2')).perfect, 50);
  // 古い（0.7.0 の）引継ぎコードも読める
  const { code: oldCode } = await encodeTransferCode(old);
  const oldBack = await decodeTransferCode(oldCode);
  assert.equal(worldStatus(catalog, oldBack.questRecords, 'world-02'), 'open');
});

test('問題文：「AとBの組み合わせをふくまない」は使わない（クエストは「〜を選ばない」、トレーニングは「両方とも選ぶ組み合わせ以外」）', () => {
  // クエストのステージでは、組み合わせを除く条件（exclude）を出さない
  for (const s of stagesJson.stages) {
    for (const d of s.questions) assert.ok(!(d.params?.conditionKinds ?? []).includes('exclude'), `${s.id} に exclude`);
  }
  // トレーニング（★★★）で出るときも、除くものをはっきり書く
  const t = getTemplate('menu-condition');
  for (let seed = 1; seed <= 20; seed += 1) {
    for (const type of ['tree', 'table']) {
      const q = t.generate({ type, difficulty: 3, rng: createRng(seed), pools, params: { conditionKinds: ['exclude'] } });
      if (!q) continue;
      assert.ok(!q.question.includes('の組み合わせをふくまない'), q.question);
      assert.match(q.question, /を両方とも選ぶ組み合わせ以外の選び方/);
    }
  }
});

test('クエスト：すべての場合のマスをタップするだけのステップ（数えるマスを選ぶ）は出さない', () => {
  for (const id of ['03-3', '03-4', '04-1', '02-1']) {
    for (let seed = 1; seed <= 20; seed += 1) {
      const p = prepareStageQuestions({ stage: catalog.stage(id), pools, seed, grade: 'junior2' });
      assert.ok(p.ok, `${id} seed ${seed}`);
      for (const item of p.items) {
        if (item.kind === 'judge') continue;
        assert.ok(!item.question.steps.some((st) => st.type === 'mark-valid-cells'), `${id} seed ${seed} ${item.question.templateId}`);
      }
    }
  }
});
