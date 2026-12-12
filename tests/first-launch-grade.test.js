/**
 * 初回起動の「あなたは何年生？」：まだ選んでいないか（settings.gradeConfirmed）の保存と移行。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STORAGE_KEY, SaveStore } from '../js/storage/save-store.js';
import { createDefaultSaveData, migrateSaveData, validateSaveData } from '../js/storage/save-schema.js';
import { MemStorage } from './helpers.js';

test('初めての起動：保存データを作り、学年はまだ選んでいない（gradeConfirmed: false）', () => {
  const storage = new MemStorage();
  const store = new SaveStore({ storage, locks: null });
  store.load();
  assert.equal(store.data.settings.gradeConfirmed, false);
  // 選ばずに閉じたときは、次の起動でもまだ選んでいない
  const again = new SaveStore({ storage, locks: null });
  again.load();
  assert.equal(again.data.settings.gradeConfirmed, false);
});

test('学年を選んだら保存され、次の起動ではたずねない', async () => {
  const storage = new MemStorage();
  const store = new SaveStore({ storage, locks: null });
  store.load();
  await store.update((d) => { d.settings.selectedGrade = 'junior2'; d.settings.gradeConfirmed = true; });
  const next = new SaveStore({ storage, locks: null });
  next.load();
  assert.equal(next.data.settings.gradeConfirmed, true);
  assert.equal(next.data.settings.selectedGrade, 'junior2');
});

test('この機能より前の保存データ（gradeConfirmed なし）は、選択済みとして扱う', () => {
  const old = createDefaultSaveData();
  delete old.settings.gradeConfirmed;
  const storage = new MemStorage();
  storage.setItem(STORAGE_KEY, JSON.stringify(old));
  const store = new SaveStore({ storage, locks: null });
  store.load();
  assert.equal(store.data.settings.gradeConfirmed, true);
  const m = migrateSaveData(old);
  assert.equal(m.settings.gradeConfirmed, true);
  assert.deepEqual(validateSaveData(m), []);
});
