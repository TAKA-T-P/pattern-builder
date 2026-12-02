/**
 * 学習記録の永続保存（localStorage）。保存に関する処理はこのモジュールだけで行い、画面から直接 localStorage を使わない。
 *
 * - 保存キーはアプリ専用（STORAGE_KEY）。ほかのキーは読まない・消さない（localStorage.clear() は使わない）
 * - 書き込みは「最新の保存データを読み直す → 変更する → revision を1つ上げて書く」。別のタブが保存した新しい記録を、
 *   古い状態で上書きしない。Web Locks API が使える環境では、保存処理をタブをまたいで1つずつ実行する
 * - 別のタブが保存したことは storage イベントで知り、手元の記録を読み直す
 * - localStorage が使えない・容量が足りない・保存データが壊れている場合も、学習はメモリ上で続けられる。
 *   保存できなかったときは「保存しました」と表示しない（status で知らせる）
 * - 壊れた保存データは無断で上書きせず、別のキーに退避する。新しい記録で始めるのは、生徒が確認してから
 */
import { APP_INFO, SAVE_LIMITS } from '../config.js';
import { createDefaultSaveData, migrateSaveData, validateSaveData } from './save-schema.js';

export const STORAGE_KEY = 'pattern-builder:save:v1';
export const CORRUPT_KEY_PREFIX = 'pattern-builder:save:v1:corrupt:';
export const SAVE_LOCK = 'pattern-builder:save';
export const CHALLENGE_LOCK = 'pattern-builder:challenge';
/** Web Locks API が使えない環境で、進行中のチャレンジを「別のタブで使用中」とみなす時間 */
export const HEARTBEAT_STALE_MS = 30000;

export const SAVE_STATUS = Object.freeze({
  OK: 'ok',
  UNAVAILABLE: 'unavailable', // localStorage が使えない
  CORRUPT: 'corrupt', // 保存データが壊れている（確認するまで書き込まない）
  ERROR: 'error', // 書き込みに失敗した（容量不足など）
});

export const SAVE_MESSAGES = Object.freeze({
  unavailable: 'このブラウザでは学習記録を保存できません。画面を閉じる前に引継ぎコードを発行してください。',
  corrupt: '保存されていた学習記録が壊れているため、読み込めませんでした（元のデータは別に保管しました）。設定・データ管理から、新しい記録で始めることができます。',
  error: '学習記録を保存できませんでした（保存できる容量が足りない可能性があります）。画面を閉じる前に引継ぎコードを発行してください。',
});

function defaultStorage() {
  try {
    const s = globalThis.localStorage;
    if (!s) return null;
    const probe = `${STORAGE_KEY}:probe`;
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

export class SaveStore {
  /**
   * @param {object} [o] { storage, locks, now, validateOptions, tabId }
   */
  constructor(o = {}) {
    this.storage = o.storage === undefined ? defaultStorage() : o.storage;
    this.locks = o.locks === undefined ? (globalThis.navigator?.locks ?? null) : o.locks;
    this.now = o.now ?? (() => new Date());
    this.validateOptions = o.validateOptions ?? {};
    this.tabId = o.tabId ?? `tab-${Math.random().toString(36).slice(2, 10)}`;
    this.listeners = new Set();
    this.status = this.storage ? SAVE_STATUS.OK : SAVE_STATUS.UNAVAILABLE;
    this.lastSavedAt = null;
    this.lastError = null;
    this.data = createDefaultSaveData(this.now());
    this.onStorage = (e) => {
      if (e.key !== STORAGE_KEY || this.status === SAVE_STATUS.CORRUPT) return;
      const fresh = this.readStored();
      if (fresh.ok && fresh.data && fresh.data.revision >= this.data.revision) {
        this.data = fresh.data;
        for (const fn of this.listeners) fn(this.data, 'external');
      }
    };
    if (typeof window !== 'undefined' && this.storage) window.addEventListener('storage', this.onStorage);
  }

  /** 別のタブで保存データが変わったときに呼ぶ関数を登録する */
  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** 保存されている記録を読む（JSONの解析・検証・移行まで） */
  readStored() {
    if (!this.storage) return { ok: true, data: null };
    let raw;
    try {
      raw = this.storage.getItem(STORAGE_KEY);
    } catch (e) {
      return { ok: false, reason: 'unavailable', error: e };
    }
    if (raw === null) return { ok: true, data: null };
    try {
      if (raw.length > SAVE_LIMITS.maxJsonBytes * 2) throw new Error('too large');
      const parsed = migrateSaveData(JSON.parse(raw));
      const errors = validateSaveData(parsed, this.validateOptions);
      if (errors.length) return { ok: false, reason: 'corrupt', raw, errors };
      return { ok: true, data: parsed };
    } catch (e) {
      return { ok: false, reason: 'corrupt', raw, error: e };
    }
  }

  /** 起動時に読み込む。保存データがなければ初期データを作って保存する */
  load() {
    if (!this.storage) {
      this.status = SAVE_STATUS.UNAVAILABLE;
      return this.data;
    }
    const r = this.readStored();
    if (r.ok && r.data) {
      this.data = r.data;
      this.status = SAVE_STATUS.OK;
    } else if (r.ok) {
      this.data = createDefaultSaveData(this.now());
      this.write(this.data);
    } else if (r.reason === 'corrupt') {
      // 壊れた元のデータは上書きせずに退避する（退避できなくても元のキーには書き込まない）
      try {
        this.storage.setItem(`${CORRUPT_KEY_PREFIX}${this.now().toISOString()}`, r.raw);
      } catch { /* 退避できない */ }
      this.status = SAVE_STATUS.CORRUPT;
      this.data = createDefaultSaveData(this.now());
    } else {
      this.status = SAVE_STATUS.UNAVAILABLE;
    }
    return this.data;
  }

  write(data) {
    if (!this.storage || this.status === SAVE_STATUS.CORRUPT) return false;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(data));
      this.status = SAVE_STATUS.OK;
      this.lastSavedAt = data.updatedAt;
      this.lastError = null;
      return true;
    } catch (e) {
      this.status = SAVE_STATUS.ERROR;
      this.lastError = e;
      return false;
    }
  }

  async withLock(name, fn) {
    if (this.locks?.request) return this.locks.request(name, async () => fn());
    return fn();
  }

  /**
   * 記録を変更して保存する。mutator(draft) は最新の保存データの複製を受け取り、変更する（false を返すと保存しない）。
   * @returns {Promise<{ ok: boolean, saved: boolean, data, result }>}
   */
  async update(mutator) {
    return this.withLock(SAVE_LOCK, () => {
      let base = this.data;
      if (this.status !== SAVE_STATUS.CORRUPT) {
        const fresh = this.readStored();
        if (fresh.ok && fresh.data && fresh.data.revision >= base.revision) base = fresh.data;
      }
      const draft = structuredClone(base);
      const result = mutator(draft);
      if (result === false) return { ok: true, saved: false, data: this.data, result };
      draft.revision = (base.revision ?? 0) + 1;
      draft.updatedAt = this.now().toISOString();
      draft.appVersion = APP_INFO.version;
      // 保存できなくても、学習はメモリ上の記録で続ける
      this.data = draft;
      const saved = this.write(draft);
      return { ok: true, saved, data: draft, result };
    });
  }

  /** 記録全体を置き換える（引継ぎコードの読み込み・学習記録の削除）。保存に失敗したら元の記録に戻す */
  async replaceAll(next) {
    return this.withLock(SAVE_LOCK, () => {
      const previous = this.data;
      const prevStatus = this.status;
      const draft = structuredClone(next);
      const current = this.readStored();
      const baseRevision = Math.max(previous.revision ?? 0, current.ok && current.data ? current.data.revision : 0);
      draft.revision = baseRevision + 1;
      draft.updatedAt = this.now().toISOString();
      draft.appVersion = APP_INFO.version;
      if (this.status === SAVE_STATUS.CORRUPT) this.status = SAVE_STATUS.OK; // 確認のうえで新しい記録にするとき
      const saved = this.storage ? this.write(draft) : false;
      if (!saved) {
        this.status = this.storage ? (prevStatus === SAVE_STATUS.CORRUPT ? SAVE_STATUS.CORRUPT : SAVE_STATUS.ERROR) : SAVE_STATUS.UNAVAILABLE;
        this.data = previous;
        return { ok: false, data: previous };
      }
      this.data = draft;
      return { ok: true, data: draft };
    });
  }

  // ---------------------------------------------------------------- 進行中のチャレンジ（別のタブとの区別）
  /**
   * チャレンジ中であることを示すロックを取る（タブを閉じると自動で外れる）。
   * 別のタブがチャレンジ中なら false。Web Locks API がない環境では true（保存データの heartbeat で判断する）
   */
  async acquireChallengeLock() {
    if (!this.locks?.request) return true;
    return new Promise((resolve) => {
      this.locks.request(CHALLENGE_LOCK, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(false);
          return null;
        }
        resolve(true);
        return new Promise((release) => { this.releaseChallengeLock = release; });
      });
    });
  }

  releaseChallenge() {
    this.releaseChallengeLock?.();
    this.releaseChallengeLock = null;
  }

  /** 別のタブでチャレンジが進行中か */
  async isChallengeActiveElsewhere(active = this.data.activeChallenge) {
    if (!active) return false;
    if (active.tabId === this.tabId && this.releaseChallengeLock) return false;
    if (this.locks?.query) {
      try {
        const q = await this.locks.query();
        return (q.held ?? []).some((l) => l.name === CHALLENGE_LOCK) && !this.releaseChallengeLock;
      } catch { /* 下の方法で判断する */ }
    }
    const beat = Date.parse(active.heartbeatAt ?? active.startedAt ?? 0);
    return Number.isFinite(beat) && this.now().getTime() - beat < HEARTBEAT_STALE_MS && active.tabId !== this.tabId;
  }

  /** 保存の状態（設定画面・案内の表示用） */
  describe() {
    return {
      status: this.status,
      message: SAVE_MESSAGES[this.status] ?? null,
      lastSavedAt: this.lastSavedAt ?? (this.status === SAVE_STATUS.OK ? this.data.updatedAt : null),
    };
  }
}
