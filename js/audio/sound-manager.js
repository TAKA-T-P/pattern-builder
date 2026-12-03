/**
 * 効果音の再生（Web Audio API）。アプリ全体で1つの SoundManager（soundManager）を使う。
 *
 * - AudioContext は1つだけ作り、最初のユーザー操作（pointerdown・keydown・touchend）で作成・再開する（自動再生の制限への対応）。
 *   ページを開いただけでは作らない・鳴らさない。作成や再開に失敗しても例外を外に出さない（学習はそのまま続けられる）。
 * - 出力：効果音ごとの Gain → 効果音（SE）用の Gain → マスター Gain → コンプレッサー → 出力。
 *   将来 BGM を足すときは、BGM 用の Gain をマスター Gain につなぐ（SE と BGM の音量を分けて管理できる）。
 * - 同時に鳴らす効果音は最大4つ。重要な音（優先度1〜3）を鳴らすときは、直前の操作音（4・5）を止める。
 *   同じ効果音は 35ms 以内に続けて鳴らさない（連打・キーの長押しで音が重なりすぎないように。操作そのものはすべて受け付ける）。
 * - 続けて鳴らす演出（sequence）はタイマーで予約し、画面を離れる・OFFにする・タブを隠すときに取り消す。
 * - 公開する API は効果音の ID だけを受け取るので、将来、一部を音源ファイルに差し替えても呼び出し側は変わらない。
 */
import { SOUNDS, BUILD_DEPTH_RATIO, soundDuration } from './sound-definitions.js';
import { DEFAULT_SOUND_SETTINGS, normalizeSoundSettings, masterGainFor } from './sound-settings.js';

export const SOUND_LIMITS = Object.freeze({
  maxVoices: 4,
  minIntervalMs: 35,
  attack: 0.006,
  release: 0.04,
  headroom: 0.42, // 効果音の基本音量にかける余裕（重なってもクリッピングしにくいように）
  resumeWindowMs: 250,
});

function defaultContextFactory() {
  const Ctor = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  return Ctor ? new Ctor() : null;
}

export class SoundManager {
  /**
   * @param {object} [o] { createContext, now, setTimer, clearTimer, limits }（テストで差し替える）
   */
  constructor(o = {}) {
    this.createContext = o.createContext ?? defaultContextFactory;
    this.now = o.now ?? (() => (globalThis.performance?.now?.() ?? Date.now()));
    this.setTimer = o.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = o.clearTimer ?? ((id) => clearTimeout(id));
    this.limits = { ...SOUND_LIMITS, ...(o.limits ?? {}) };
    this.settings = { ...DEFAULT_SOUND_SETTINGS };
    this.ctx = null;
    this.master = null;
    this.seBus = null;
    this.voices = [];
    this.timers = new Set();
    this.lastPlayed = new Map();
    this.unlocked = false;
    this.requestCount = 0; // 効果音の再生を求めた回数（クリック1回で二重に鳴らさないための目印）
    this.log = null; // テスト用：{ id, played, reason } の記録（enableLog で有効）
    this.listeners = new Set();
    this.installed = false;
  }

  // ---------------------------------------------------------------- 設定
  get audible() {
    return this.settings.enabled && this.settings.volume > 0;
  }

  /** 設定を反映する（音は鳴らさない）。OFF・0% にしたときは鳴っている音と予約を止める */
  applySettings(value) {
    this.settings = normalizeSoundSettings(value);
    this.updateMasterGain();
    if (!this.audible) this.stopAll();
    this.emit();
    return this.settings;
  }

  setEnabled(enabled) {
    return this.applySettings({ ...this.settings, enabled: Boolean(enabled) });
  }

  setVolume(volume) {
    return this.applySettings({ ...this.settings, volume });
  }

  getSettings() {
    return { ...this.settings };
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) {
      try { fn(this.getSettings()); } catch { /* 表示の更新の失敗は無視 */ }
    }
  }

  updateMasterGain() {
    if (!this.master || !this.ctx) return;
    try {
      const g = masterGainFor(this.settings.volume);
      // 再生中の音にもすぐ反映する（急な変化でノイズが出ないよう、短い時定数で近づける）
      this.master.gain.cancelScheduledValues?.(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(g, this.ctx.currentTime, 0.015);
    } catch { /* 無視 */ }
  }

  // ---------------------------------------------------------------- 初期化・再開
  /**
   * 最初のユーザー操作で AudioContext を作る・再開するためのリスナーと、タブを隠したときに止めるリスナーを付ける。
   * 何度呼んでもよい。
   */
  initialize(target = globalThis.document) {
    if (this.installed || !target?.addEventListener) return;
    this.installed = true;
    const unlock = () => this.unlock();
    for (const type of ['pointerdown', 'keydown', 'touchend']) target.addEventListener(type, unlock, { capture: true, passive: true });
    target.addEventListener('visibilitychange', () => {
      if (target.visibilityState === 'hidden') this.stopAll();
    });
    globalThis.addEventListener?.('pagehide', () => this.stopAll());
  }

  /** ユーザー操作の中で呼ぶ。鳴らす設定のときだけ AudioContext を作り、止まっていれば再開する */
  unlock() {
    this.unlocked = true;
    if (!this.audible) return;
    const ctx = this.ensureContext();
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') {
      try { ctx.resume?.().catch?.(() => {}); } catch { /* 無視 */ }
    }
  }

  ensureContext() {
    if (this.ctx && this.ctx.state !== 'closed') return this.ctx;
    if (!this.unlocked) return null;
    try {
      const ctx = this.createContext();
      if (!ctx) return null;
      const master = ctx.createGain();
      const seBus = ctx.createGain();
      seBus.gain.value = 1;
      master.gain.value = masterGainFor(this.settings.volume);
      seBus.connect(master);
      let out = master;
      if (typeof ctx.createDynamicsCompressor === 'function') {
        const comp = ctx.createDynamicsCompressor();
        try {
          comp.threshold.value = -10;
          comp.knee.value = 8;
          comp.ratio.value = 6;
          comp.attack.value = 0.003;
          comp.release.value = 0.15;
        } catch { /* 古いブラウザ */ }
        master.connect(comp);
        out = comp;
      }
      out.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      this.seBus = seBus;
      this.voices = [];
      return ctx;
    } catch {
      this.ctx = null;
      return null;
    }
  }

  get contextState() {
    return this.ctx?.state ?? 'none';
  }

  // ---------------------------------------------------------------- 再生
  record(id, played, reason) {
    if (!this.log) return;
    this.log.push({ id, played, reason, at: Math.round(this.now()) });
    if (this.log.length > 300) this.log.splice(0, this.log.length - 300);
  }

  enableLog() {
    this.log = [];
  }

  /**
   * 効果音を鳴らす。鳴らさなかったときは false（OFF・未初期化・間引き・未定義）。例外は出さない。
   * @param {string} id SOUNDS のID
   * @param {object} [opts] { depth: 枝の追加の階層（1〜3）, tempo: 長さの倍率（1 より小さいと短く）,
   *   exclusive: 同じ重要度以下の鳴っている音を止める }
   */
  play(id, opts = {}) {
    this.requestCount += 1;
    const def = SOUNDS[id];
    if (!def) {
      this.record(id, false, 'unknown');
      return false;
    }
    if (!this.audible) {
      this.record(id, false, 'muted');
      return false;
    }
    const t = this.now();
    const last = this.lastPlayed.get(id);
    if (last !== undefined && t - last < this.limits.minIntervalMs) {
      this.record(id, false, 'throttled');
      return false;
    }
    try {
      const ctx = this.ensureContext();
      if (!ctx) {
        this.record(id, false, 'no-context');
        return false;
      }
      this.lastPlayed.set(id, t);
      if (ctx.state === 'running') {
        this.render(def, id, opts);
        this.record(id, true, 'ok');
        return true;
      }
      if (ctx.state === 'closed') {
        this.record(id, false, 'closed');
        return false;
      }
      // suspended・interrupted：再開を試み、すぐに再開できたときだけ鳴らす（あとから古い音をまとめて鳴らさない）
      const requested = t;
      const p = ctx.resume?.();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (this.ctx === ctx && ctx.state === 'running' && this.audible && this.now() - requested <= this.limits.resumeWindowMs) {
            this.render(def, id, opts);
          }
        }).catch(() => {});
      }
      this.record(id, true, 'resuming');
      return true;
    } catch {
      this.record(id, false, 'error');
      return false;
    }
  }

  /**
   * このクリックでは汎用のボタンの音を鳴らさない（このあと、完了の音などを別に鳴らすとき）
   */
  suppressClick() {
    this.requestCount += 1;
  }

  /** 指定した効果音を、ms ミリ秒以内に鳴らしたか（同じ出来事の音を二重に鳴らさないため） */
  playedWithin(ids, ms) {
    const t = this.now();
    return ids.some((id) => {
      const last = this.lastPlayed.get(id);
      return last !== undefined && t - last <= ms;
    });
  }

  /** 終わった音を一覧から外す */
  prune() {
    const t = this.now();
    this.voices = this.voices.filter((v) => !v.stopped && v.endAt > t);
  }

  render(def, id, opts) {
    const ctx = this.ctx;
    this.prune();
    // 重要な音（正解・不正解・完了・達成）を鳴らすときは、直前の操作音を止める
    if (def.priority <= 3) {
      for (const v of this.voices.filter((x) => x.priority >= 4)) this.stopVoice(v);
    }
    // exclusive：同じ重要度以下の音も止めて、この音だけを聞かせる（レッスンの目標達成など）
    if (opts.exclusive) {
      for (const v of this.voices.filter((x) => x.priority >= def.priority)) this.stopVoice(v);
    }
    // 同時再生数の上限：優先度の低い（数が大きい）・古い音から止める。新しい音のほうが優先度が低いときは鳴らさない
    while (this.voices.length >= this.limits.maxVoices) {
      const victim = [...this.voices].sort((a, b) => (b.priority - a.priority) || (a.startedAt - b.startedAt))[0];
      if (victim.priority < def.priority) return false;
      this.stopVoice(victim);
    }
    const tempo = opts.tempo > 0 ? opts.tempo : 1;
    const depthIndex = Math.min(BUILD_DEPTH_RATIO.length, Math.max(1, Math.round(opts.depth ?? 1))) - 1;
    const ratio = id === 'build' ? BUILD_DEPTH_RATIO[depthIndex] : 1;
    const start = ctx.currentTime + 0.005;
    const voiceGain = ctx.createGain();
    voiceGain.gain.value = def.gain * this.limits.headroom;
    voiceGain.connect(this.seBus);
    const voice = {
      id, priority: def.priority, startedAt: this.now(), endAt: this.now() + soundDuration(id, tempo) * 1000 + 80,
      gain: voiceGain, oscs: [], stopped: false, pending: 0,
    };
    const { attack, release } = this.limits;
    for (const tn of def.tones) {
      const t0 = start + tn.t * tempo;
      const d = Math.max(0.02, tn.d * tempo);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = tn.type ?? 'sine';
      osc.frequency.setValueAtTime(tn.f * ratio, t0);
      if (tn.f2) osc.frequency.exponentialRampToValueAtTime(tn.f2 * ratio, t0 + d);
      const peak = tn.g ?? 1;
      const a = Math.min(attack, d / 3);
      const r = Math.min(release, d / 2);
      // 立ち上がりと終わりをなめらかにして、クリックノイズを防ぐ
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + a);
      g.gain.setValueAtTime(peak, t0 + Math.max(a, d - r));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      osc.connect(g);
      g.connect(voiceGain);
      voice.pending += 1;
      osc.onended = () => {
        try { osc.disconnect(); g.disconnect(); } catch { /* 無視 */ }
        voice.pending -= 1;
        if (voice.pending <= 0) {
          try { voiceGain.disconnect(); } catch { /* 無視 */ }
          voice.stopped = true;
          this.voices = this.voices.filter((x) => x !== voice);
        }
      };
      osc.start(t0);
      osc.stop(t0 + d + 0.02);
      voice.oscs.push(osc);
    }
    this.voices.push(voice);
    return true;
  }

  stopVoice(voice) {
    if (voice.stopped) return;
    voice.stopped = true;
    this.voices = this.voices.filter((x) => x !== voice);
    try {
      const now = this.ctx.currentTime;
      voice.gain.gain.cancelScheduledValues?.(now);
      voice.gain.gain.setTargetAtTime(0, now, 0.008);
      for (const osc of voice.oscs) {
        try { osc.stop(now + 0.04); } catch { /* すでに止まっている */ }
      }
    } catch { /* 無視 */ }
  }

  /**
   * 続けて鳴らす演出。steps = [{ id, at: 開始（秒）, opts }]。予約は cancelScheduled・stopAll で取り消す。
   * 最初の音（at が 0）はすぐに鳴らす。
   */
  sequence(steps) {
    for (const s of steps) {
      if (!s.at) {
        this.play(s.id, s.opts);
        continue;
      }
      const timer = this.setTimer(() => {
        this.timers.delete(timer);
        this.play(s.id, s.opts);
      }, s.at * 1000);
      this.timers.add(timer);
    }
  }

  /** 予約している効果音を取り消す（鳴っている音はそのまま） */
  cancelScheduled() {
    for (const t of this.timers) this.clearTimer(t);
    this.timers.clear();
  }

  /** 鳴っている音と予約をすべて止める */
  stopAll() {
    this.cancelScheduled();
    for (const v of [...this.voices]) this.stopVoice(v);
    this.voices = [];
  }

  get activeVoiceCount() {
    this.prune();
    return this.voices.length;
  }
}

/** アプリ全体で使う SoundManager */
export const soundManager = new SoundManager();

/** 効果音を鳴らす（呼び出し側の短い書き方） */
export function sfx(id, opts) {
  return soundManager.play(id, opts);
}

/**
 * ボタンのクリックに効果音を付ける（イベントの委譲）。
 * - ボタンの処理の中で専用の効果音を鳴らした場合は、汎用の音は鳴らさない（1回の操作で1つの音）。
 * - data-sfx="ID" のボタンはその音、data-sfx="none" は鳴らさない。指定がなければ、祖先の data-sfx-default、なければ tap。
 * - 無効（disabled）のボタンはクリックが起きないので鳴らない。
 */
export function installClickSounds(manager = soundManager, target = globalThis.document) {
  if (!target?.addEventListener || target.__pbClickSounds) return;
  target.__pbClickSounds = true;
  let mark = -1;
  target.addEventListener('click', () => { mark = manager.requestCount; }, true);
  target.addEventListener('click', (e) => {
    if (manager.requestCount !== mark) return; // 専用の効果音をすでに鳴らした
    const el = e.target?.closest?.('button, [role="button"], [role="tab"], a[href], summary');
    if (!el || el.disabled || el.getAttribute?.('aria-disabled') === 'true') return;
    const id = el.dataset?.sfx ?? el.closest('[data-sfx-default]')?.dataset.sfxDefault ?? 'tap';
    if (id === 'none') return;
    manager.play(id);
  });
}
