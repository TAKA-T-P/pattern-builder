/**
 * Ver. 0.7.6：エンディング演出の定義・条件・記録（保存データ・引継ぎコード）・並べる項目・時間配分。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createQuestCatalog } from '../js/quest/quest-catalog.js';
import { titlesFor } from '../js/challenge/challenge.js';
import {
  ENDINGS, ENDING_CREDIT, endingForWorld, endingItems, endingTimeline, findEnding, hasTopChallengeTitle, isEndingSeen, markEndingSeen,
  seenEndings,
} from '../js/ending/endings.js';
import { createDefaultSaveData, migrateSaveData, validateSaveData } from '../js/storage/save-schema.js';
import { decodeTransferCode, encodeTransferCode } from '../js/storage/transfer-code.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const catalog = createQuestCatalog(readJson('data/quest-worlds.json'), readJson('data/quest-stages.json'), readJson('data/quest-enemies.json'));
const titles = titlesFor(readJson('data/challenge-titles.json'));

test('エンディングは3種類（20秒・100秒・20秒）で、音源ファイルがある', () => {
  assert.deepEqual(ENDINGS.map((e) => [e.id, e.seconds]), [['quest-chapter1', 20], ['quest-all', 100], ['challenge', 20]]);
  for (const e of ENDINGS) assert.ok(fs.existsSync(path.join(root, e.audio)), e.audio);
  assert.equal(findEnding('quest-chapter1').audio, findEnding('challenge').audio);
  assert.notEqual(findEnding('quest-all').audio, findEnding('challenge').audio);
  assert.equal(ENDING_CREDIT, '製作　T.TAKEMOTO / KEC Glows');
});

test('WORLD 04 → 20秒、WORLD 10 → 100秒。ほかのワールドでは流さない', () => {
  assert.equal(endingForWorld(4).id, 'quest-chapter1');
  assert.equal(endingForWorld(10).id, 'quest-all');
  for (const n of [1, 2, 3, 5, 6, 7, 8, 9]) assert.equal(endingForWorld(n), null);
});

test('クエストのエンディングはモンスター No.001〜020・No.001〜050 を図鑑番号の順に、ステージの背景の情報つきで並べる', () => {
  const short = endingItems(findEnding('quest-chapter1'), { catalog });
  assert.equal(short.length, 20);
  assert.deepEqual(short.map((i) => i.number), Array.from({ length: 20 }, (_, i) => i + 1));
  const long = endingItems(findEnding('quest-all'), { catalog });
  assert.equal(long.length, 50);
  for (const it of long) {
    assert.ok(catalog.world(it.worldId), it.key);
    assert.ok(it.stageNumber >= 1 && it.stageNumber <= 5);
    assert.equal(it.isBoss, it.stageNumber === 5);
  }
  // No.020 は WORLD 04 のボス
  assert.equal(short.at(-1).worldNumber, 4);
  assert.equal(short.at(-1).isBoss, true);
});

test('チャレンジのエンディングは10種類の称号を条件の低い順に並べる', () => {
  const items = endingItems(findEnding('challenge'), { titles });
  assert.equal(items.length, 10);
  assert.equal(items[0].name, 'パターンルーキー');
  assert.equal(items.at(-1).name, 'パターン・ゴッド');
});

test('最高の称号の判定（いずれかのコース）', () => {
  assert.equal(hasTopChallengeTitle({}, titles), false);
  assert.equal(hasTopChallengeTitle({ 'junior2:counting-mixed': { perfectCount: 10, starCount: 23 } }, titles), false);
  assert.equal(hasTopChallengeTitle({
    'elementary6:counting-mixed': { perfectCount: 2, starCount: 2 },
    'junior2:probability-mixed': { perfectCount: 10, starCount: 24 },
  }, titles), true);
});

test('見たことの記録：初めての日時だけを残し、保存データの検証に通る', () => {
  const d = createDefaultSaveData();
  assert.deepEqual(d.endings, {});
  assert.equal(isEndingSeen(d, 'challenge'), false);
  assert.equal(markEndingSeen(d, 'challenge', new Date('2026-12-01T00:00:00Z')), true);
  assert.equal(markEndingSeen(d, 'challenge', new Date('2026-12-02T00:00:00Z')), false);
  assert.equal(d.endings.challenge, '2026-12-01T00:00:00.000Z');
  assert.equal(markEndingSeen(d, 'unknown'), false);
  markEndingSeen(d, 'quest-chapter1');
  assert.deepEqual(seenEndings(d).map((e) => e.id), ['quest-chapter1', 'challenge']);
  assert.deepEqual(validateSaveData(d), []);
});

test('Ver. 0.7.5 以前の保存データは endings を補う。壊れた値は取り除き、未知のIDは残す', () => {
  const old = createDefaultSaveData();
  delete old.endings;
  assert.deepEqual(migrateSaveData(old).endings, {});
  const broken = createDefaultSaveData();
  broken.endings = { challenge: 'x', 'future-ending': '2026-12-01T00:00:00.000Z', 'quest-all': 3 };
  const fixed = migrateSaveData(broken);
  assert.deepEqual(fixed.endings, { 'future-ending': '2026-12-01T00:00:00.000Z' });
  const invalid = createDefaultSaveData();
  invalid.endings = ['quest-all'];
  assert.ok(validateSaveData(invalid).length > 0);
});

test('引継ぎコードに見たエンディングを含める', async () => {
  const d = createDefaultSaveData();
  markEndingSeen(d, 'quest-all', new Date('2026-12-03T00:00:00Z'));
  const { code } = await encodeTransferCode(d);
  const back = await decodeTransferCode(code);
  // PB2 は見たエンディングの ID だけを運び、日時はコードの最終更新で補う
  assert.equal(back.endings['quest-all'], d.updatedAt);
  assert.equal(Object.keys(back.endings).length, 1);
  const legacy = await decodeTransferCode((await encodeTransferCode(d, { legacy: true })).code);
  assert.equal(legacy.endings['quest-all'], '2026-12-03T00:00:00.000Z', 'PB1 は日時もそのまま');
});

test('時間配分：スクロールのあとに製作の表示、最後に音楽を小さくして終わる', () => {
  for (const s of [20, 100]) {
    const t = endingTimeline(s);
    assert.equal(t.total, s);
    assert.ok(t.scrollEnd > s * 0.7 && t.scrollEnd < s);
    assert.ok(t.creditAt > t.scrollEnd && t.creditAt < t.fadeOutAt);
    assert.ok(t.fadeOutAt + t.fadeOut === s);
  }
});
