/**
 * 効果音の設定（js/audio/sound-settings.js）と、保存データ・引継ぎコードとの関係（Ver. 0.5.1）。
 * - 初期値（ON・40%）・範囲外の音量・壊れた値の正規化
 * - Ver. 0.5.0 以前の保存データ（settings.sound がない）を読み込むと初期値を補い、学習記録は消えない
 * - 旧形式・新形式の引継ぎコードを読み込める（PB1 形式は変えない）
 * - 設定の初期化で初期値に戻り、学習記録の削除（設定を残す）では効果音の設定も残る
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SOUND_SETTINGS, isAudible, masterGainFor, normalizeSoundSettings, normalizeVolume,
} from '../js/audio/sound-settings.js';
import { STORAGE_KEY, SaveStore } from '../js/storage/save-store.js';
import {
  SCHEMA_VERSION, createDefaultSaveData, defaultSettings, migrateSaveData, validateSaveData,
} from '../js/storage/save-schema.js';
import { decodeTransferCode, encodeTransferCode } from '../js/storage/transfer-code.js';
import { recordLesson } from '../js/records/statistics.js';
import { MemStorage } from './helpers.js';

const fixedNow = () => new Date('2026-12-03T09:00:00+09:00');

/** Ver. 0.5.0 の保存データ（settings.sound がない）に、学習記録を少し入れたもの */
function legacyData() {
  const d = createDefaultSaveData(fixedNow());
  delete d.settings.sound;
  d.appVersion = '0.5.0';
  d.settings.selectedGrade = 'junior2';
  d.stats.totals['junior2|training'] = {
    sessions: 2, questions: 8, first: 6, final: 7, elapsedMs: 120000,
  };
  d.challengeRecords['junior2:probability-mixed:2'] = {
    attempts: 3, completedAttempts: 3, abandonedAttempts: 0, perfectCount: 2, currentStreak: 2, bestStreak: 2,
    lastPlayedAt: fixedNow().toISOString(), lastPerfectAt: fixedNow().toISOString(), unlockedTitles: ['perfect-title-01', 'perfect-title-02'],
  };
  recordLesson(d, {
    sessionId: 'lesson-x', lessonId: 'lesson-01', grade: 'junior2', label: 'LESSON 01', cleared: true, practiceSolved: 1, practiceTotal: 1, completedAt: fixedNow().getTime(), elapsedMs: 60000,
  });
  return d;
}

test('初期値は ON・40%。保存データの初期状態にも入っている', () => {
  assert.deepEqual(DEFAULT_SOUND_SETTINGS, { enabled: true, volume: 40 });
  assert.deepEqual(defaultSettings().sound, { enabled: true, volume: 40 });
  assert.deepEqual(createDefaultSaveData().settings.sound, { enabled: true, volume: 40 });
  assert.equal(SCHEMA_VERSION, 1, '互換を保てるので schemaVersion は 1 のまま');
});

test('正規化：範囲外の音量は 0〜100 に収め、壊れた値は初期値にする', () => {
  assert.deepEqual(normalizeSoundSettings(undefined), { enabled: true, volume: 40 });
  assert.deepEqual(normalizeSoundSettings(null), { enabled: true, volume: 40 });
  assert.deepEqual(normalizeSoundSettings([1, 2]), { enabled: true, volume: 40 });
  assert.deepEqual(normalizeSoundSettings({ enabled: false, volume: 73.6 }), { enabled: false, volume: 74 });
  assert.deepEqual(normalizeSoundSettings({ enabled: 'yes', volume: 150 }), { enabled: true, volume: 100 });
  assert.deepEqual(normalizeSoundSettings({ volume: -20 }), { enabled: true, volume: 0 });
  assert.deepEqual(normalizeSoundSettings({ volume: 'abc' }), { enabled: true, volume: 40 });
  assert.deepEqual(normalizeSoundSettings({ volume: Infinity }), { enabled: true, volume: 40 });
  assert.equal(normalizeVolume('55'), 55);
  assert.equal(isAudible({ enabled: true, volume: 0 }), false, '0% では鳴らさない');
  assert.equal(isAudible({ enabled: false, volume: 80 }), false);
  assert.equal(isAudible({ enabled: true, volume: 1 }), true);
  assert.equal(masterGainFor(100), 1);
});

/** 移行後のチャレンジの記録（legacyData の 'junior2:probability-mixed:2' をまとめたもの） */
function mergedChallenge(legacy) {
  const r = legacy.challengeRecords['junior2:probability-mixed:2'];
  return { 'junior2:probability-mixed': { ...r, starCount: 4, unlockedTitles: [] } };
}

test('Ver. 0.5.0 以前の保存データ：効果音の設定を補い、学習記録・称号・レッスン・設定はそのまま', async () => {
  const storage = new MemStorage();
  const legacy = legacyData();
  storage.setItem(STORAGE_KEY, JSON.stringify(legacy));
  const store = new SaveStore({ storage, locks: null, now: fixedNow });
  store.load();
  assert.equal(store.status, 'ok');
  assert.deepEqual(store.data.settings.sound, { enabled: true, volume: 40 });
  assert.equal(store.data.settings.selectedGrade, 'junior2');
  assert.deepEqual(store.data.stats, legacy.stats);
  // Ver. 0.6.3：チャレンジの記録は難易度ごとからコースごとにまとめる（回数はそのまま、★はパーフェクト回数 × 難易度）
  assert.deepEqual(store.data.challengeRecords, mergedChallenge(legacy));
  assert.deepEqual(store.data.lessonProgress, legacy.lessonProgress);
  assert.deepEqual(store.data.recentSessions, legacy.recentSessions);
  assert.equal(store.data.profileId, legacy.profileId, '初期化しない');
  // 効果音の設定を変えて保存し、読み込み直しても残る
  await store.update((d) => { d.settings.sound = { enabled: false, volume: 70 }; });
  const again = new SaveStore({ storage, locks: null, now: fixedNow });
  again.load();
  assert.deepEqual(again.data.settings.sound, { enabled: false, volume: 70 });
  assert.deepEqual(again.data.challengeRecords, mergedChallenge(legacy));
});

test('保存データの効果音の設定が壊れていても、記録は読み込める（設定だけ直す）', () => {
  const d = legacyData();
  d.settings.sound = { enabled: 'x', volume: 999 };
  const m = migrateSaveData(d);
  assert.deepEqual(m.settings.sound, { enabled: true, volume: 100 });
  assert.deepEqual(validateSaveData(m), []);
});

test('引継ぎコード：旧形式（効果音の設定なし）も読み込め、新しいコードでは効果音の設定も移る', async () => {
  const legacy = legacyData();
  const oldCode = (await encodeTransferCode(legacy, { legacy: true })).code;
  assert.ok(oldCode.startsWith('PB1.'));
  const fromOld = await decodeTransferCode(oldCode);
  assert.deepEqual(fromOld.settings.sound, { enabled: true, volume: 40 }, '初期値を補う');
  assert.deepEqual(fromOld.challengeRecords, mergedChallenge(legacy));
  const current = createDefaultSaveData(fixedNow());
  current.settings.sound = { enabled: false, volume: 15 };
  const code = (await encodeTransferCode(current)).code;
  assert.ok(/^PB2\.[zn]\./.test(code));
  const decoded = await decodeTransferCode(code);
  assert.deepEqual(decoded.settings.sound, { enabled: false, volume: 15 });
  const plain = await decodeTransferCode((await encodeTransferCode(current, { compress: false })).code);
  assert.deepEqual(plain.settings.sound, { enabled: false, volume: 15 }, '圧縮なしでも同じ');
  // 範囲外の音量が入っていても、正規化して読み込む
  const odd = createDefaultSaveData(fixedNow());
  odd.settings.sound = { enabled: true, volume: 500 };
  assert.deepEqual((await decodeTransferCode((await encodeTransferCode(odd)).code)).settings.sound, { enabled: true, volume: 100 });
});

test('設定の初期化で効果音も初期値に戻り、学習記録の削除（設定を残す）では効果音の設定も残る', () => {
  const d = legacyData();
  d.settings.sound = { enabled: false, volume: 10 };
  // 設定の初期化（app.js：d.settings = defaultSettings()）
  const reset = structuredClone(d);
  reset.settings = defaultSettings();
  assert.deepEqual(reset.settings.sound, { enabled: true, volume: 40 });
  assert.deepEqual(reset.challengeRecords, d.challengeRecords, '学習記録は残る');
  // 学習記録の削除（app.js：新しい記録に、いまの設定をそのまま移す）
  const fresh = createDefaultSaveData(fixedNow());
  fresh.settings = structuredClone(d.settings);
  assert.deepEqual(fresh.settings.sound, { enabled: false, volume: 10 });
  assert.deepEqual(fresh.challengeRecords, {});
});

test('localStorage が使えないときも、メモリ上で効果音の設定を変えられる', async () => {
  const store = new SaveStore({ storage: null, locks: null, now: fixedNow });
  store.load();
  const res = await store.update((d) => { d.settings.sound = { enabled: false, volume: 20 }; });
  assert.equal(res.saved, false, '保存はできない');
  assert.deepEqual(store.data.settings.sound, { enabled: false, volume: 20 }, 'このプレイ中は反映');
});
