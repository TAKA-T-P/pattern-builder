/**
 * 第5段階：保存データ（localStorage）の保存・読み込み・検証・破損時・保存失敗時・別のタブとの関係（指示書 31-5）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CORRUPT_KEY_PREFIX, SAVE_STATUS, STORAGE_KEY, SaveStore,
} from '../js/storage/save-store.js';
import {
  SCHEMA_VERSION, createDefaultSaveData, summarizeSaveData, validateSaveData,
} from '../js/storage/save-schema.js';
import { MemStorage } from './helpers.js';


const fixedNow = () => new Date('2026-12-03T09:00:00+09:00');

test('初回起動：初期データを作って保存する。読み込み直すと同じ記録', async () => {
  const storage = new MemStorage();
  const a = new SaveStore({ storage, locks: null, now: fixedNow });
  a.load();
  assert.equal(a.status, SAVE_STATUS.OK);
  assert.ok(storage.getItem(STORAGE_KEY));
  assert.equal(a.data.schemaVersion, SCHEMA_VERSION);
  await a.update((d) => { d.settings.selectedGrade = 'junior2'; });
  const b = new SaveStore({ storage, locks: null, now: fixedNow });
  b.load();
  assert.equal(b.data.settings.selectedGrade, 'junior2', '再読み込み後も設定が残る');
  assert.equal(b.data.revision, a.data.revision);
});

test('ほかのアプリの保存データ（別のキー）は読まない・消さない', async () => {
  const storage = new MemStorage();
  storage.setItem('other-app:data', 'keep');
  const s = new SaveStore({ storage, locks: null, now: fixedNow });
  s.load();
  await s.replaceAll(createDefaultSaveData(fixedNow()));
  assert.equal(storage.getItem('other-app:data'), 'keep');
});

test('壊れた保存データ：上書きせずに退避し、確認するまで書き込まない', async () => {
  const storage = new MemStorage();
  storage.setItem(STORAGE_KEY, '{ broken json');
  const s = new SaveStore({ storage, locks: null, now: fixedNow });
  s.load();
  assert.equal(s.status, SAVE_STATUS.CORRUPT);
  assert.equal(storage.getItem(STORAGE_KEY), '{ broken json', '元のデータは上書きしない');
  assert.ok(storage.keys.some((k) => k.startsWith(CORRUPT_KEY_PREFIX)), '退避した');
  const r = await s.update((d) => { d.settings.selectedGrade = 'junior2'; });
  assert.equal(r.saved, false, '確認前は保存しない（学習はメモリ上で続く）');
  assert.equal(s.data.settings.selectedGrade, 'junior2');
  assert.equal(storage.getItem(STORAGE_KEY), '{ broken json');
  // 確認して新しい記録で始める
  const fresh = await s.replaceAll(createDefaultSaveData(fixedNow()));
  assert.equal(fresh.ok, true);
  assert.equal(s.status, SAVE_STATUS.OK);
});

test('JSONとしては正しいが内容が不正な保存データも壊れたものとして扱う', () => {
  const storage = new MemStorage();
  const bad = createDefaultSaveData(fixedNow());
  bad.stats.totals['elementary6|training'] = { sessions: 1, questions: -3, first: 0, final: 0, elapsedMs: 0 };
  storage.setItem(STORAGE_KEY, JSON.stringify(bad));
  const s = new SaveStore({ storage, locks: null, now: fixedNow });
  s.load();
  assert.equal(s.status, SAVE_STATUS.CORRUPT);
});

test('localStorage が使えない・容量不足：学習は続けられ、保存できたとは扱わない', async () => {
  const none = new SaveStore({ storage: null, locks: null, now: fixedNow });
  none.load();
  assert.equal(none.status, SAVE_STATUS.UNAVAILABLE);
  const r = await none.update((d) => { d.studyDays.push('2026-12-03'); });
  assert.equal(r.saved, false);
  assert.deepEqual(none.data.studyDays, ['2026-12-03'], 'メモリ上には残る');
  assert.match(none.describe().message, /保存できません/);

  const storage = new MemStorage();
  const s = new SaveStore({ storage, locks: null, now: fixedNow });
  s.load();
  storage.setItem = () => { throw new DOMException('quota', 'QuotaExceededError'); };
  const r2 = await s.update((d) => { d.studyDays.push('2026-12-03'); });
  assert.equal(r2.saved, false);
  assert.equal(s.status, SAVE_STATUS.ERROR);
  assert.match(s.describe().message, /保存できませんでした/);
});

test('全体の置き換えに失敗したら元の記録に戻す（引継ぎ・削除で成功と表示しない）', async () => {
  const storage = new MemStorage();
  const s = new SaveStore({ storage, locks: null, now: fixedNow });
  s.load();
  await s.update((d) => { d.studyDays.push('2026-12-01'); });
  storage.setItem = () => { throw new Error('quota'); };
  const r = await s.replaceAll(createDefaultSaveData(fixedNow()));
  assert.equal(r.ok, false);
  assert.deepEqual(s.data.studyDays, ['2026-12-01'], '元の記録のまま');
});

test('別のタブ：古い状態で新しい記録を上書きしない（保存のたびに最新を読み直す）', async () => {
  const storage = new MemStorage();
  const tabA = new SaveStore({ storage, locks: null, now: fixedNow });
  tabA.load();
  const tabB = new SaveStore({ storage, locks: null, now: fixedNow });
  tabB.load();
  await tabB.update((d) => { d.studyDays.push('2026-12-02'); });
  // タブA はまだ古い記録を持っているが、保存するときに最新（タブBの記録）を読み直す
  await tabA.update((d) => { d.studyDays.push('2026-12-03'); });
  const fresh = new SaveStore({ storage, locks: null, now: fixedNow });
  fresh.load();
  assert.deepEqual(fresh.data.studyDays, ['2026-12-02', '2026-12-03']);
  assert.equal(fresh.data.revision, 2, '初期データ(0) → タブB(1) → タブA(2)');
});

test('進行中のチャレンジ：Web Locks API がない環境では、最近の heartbeat があれば別のタブで使用中とみなす', async () => {
  let now = new Date('2026-12-03T10:00:00Z');
  const s = new SaveStore({ storage: new MemStorage(), locks: null, now: () => now, tabId: 'me' });
  s.load();
  const active = { attemptId: 'a', challengeKey: 'junior2:all-mixed', startedAt: now.toISOString(), heartbeatAt: now.toISOString(), tabId: 'other' };
  assert.equal(await s.isChallengeActiveElsewhere(active), true);
  now = new Date('2026-12-03T10:01:00Z');
  assert.equal(await s.isChallengeActiveElsewhere(active), false, '30秒以上更新がなければ中断されたもの');
});

test('検証：必須項目・数値の範囲・矛盾・新しいバージョン・別のアプリを拒否する', () => {
  const ok = createDefaultSaveData(fixedNow());
  assert.deepEqual(validateSaveData(ok), []);
  assert.match(validateSaveData({ ...ok, appId: 'other' })[0], /パターン・ビルダー/);
  assert.match(validateSaveData({ ...ok, schemaVersion: 99 })[0], /新しいバージョン/);
  const bad = structuredClone(ok);
  bad.stats.cells['junior2|dice|1|table|probability|training'] = { q: 2, first: 3, final: 1 };
  assert.ok(validateSaveData(bad).some((e) => e.includes('first')), '初回正解数が出題数より多い');
  const bad2 = structuredClone(ok);
  bad2.challengeRecords['junior2:all-mixed'] = {
    attempts: 1, completedAttempts: 1, abandonedAttempts: 0, perfectCount: 1, starCount: 1, currentStreak: 2, bestStreak: 1, unlockedTitles: [],
  };
  assert.ok(validateSaveData(bad2).some((e) => e.includes('連続記録')));
  const bad3 = structuredClone(ok);
  bad3.lessonProgress['lesson-01'] = { status: 'super', completedCount: 1, clearedCount: 0 };
  assert.ok(validateSaveData(bad3).some((e) => e.includes('状態')));
  const bad4 = structuredClone(ok);
  bad4.challengeRecords['junior2:all-mixed'] = {
    attempts: 1, completedAttempts: 1, abandonedAttempts: 0, perfectCount: 1, starCount: 1, currentStreak: 1, bestStreak: 1, unlockedTitles: ['fake-title'],
  };
  assert.ok(validateSaveData(bad4, { titleIds: ['perfect-title-01'] }).some((e) => e.includes('称号')));
  const bad5 = structuredClone(ok);
  bad5.challengeRecords['junior2:all-mixed'] = {
    attempts: 2, completedAttempts: 2, abandonedAttempts: 0, perfectCount: 2, starCount: 7, currentStreak: 2, bestStreak: 2, unlockedTitles: [],
  };
  assert.ok(validateSaveData(bad5).some((e) => e.includes('★')), '★はパーフェクト1回につき3個まで');
});

test('概要：記録がないとき・あるとき', () => {
  const d = createDefaultSaveData(fixedNow());
  assert.equal(summarizeSaveData(d).hasRecords, false);
  d.stats.totals['junior2|training'] = {
    sessions: 2, questions: 10, first: 6, final: 8, elapsedMs: 1000,
  };
  const s = summarizeSaveData(d);
  assert.deepEqual([s.questions, s.trainingSessions, s.hasRecords], [10, 2, true]);
});
