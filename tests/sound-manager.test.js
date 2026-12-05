/**
 * 効果音の再生（js/audio/sound-manager.js）。AudioContext をモックにして、再生の要求・OFF・音量・間引き・優先度・
 * 同時再生数・予約の取り消し・音声ノードの解放・例外を外に出さないことを確かめる。
 * （音色の心地よさや、実際に聞こえるかどうかは、ブラウザで聴いて確認する）
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SoundManager, installClickSounds } from '../js/audio/sound-manager.js';
import {
  SOUNDS, SOUND_IDS, PREVIEW_SOUNDS, BUILD_DEPTH_RATIO, soundDuration,
} from '../js/audio/sound-definitions.js';
import { masterGainFor } from '../js/audio/sound-settings.js';

// ---------------------------------------------------------------- AudioContext のモック
function param(value = 0) {
  return {
    value,
    events: [],
    setValueAtTime(v, t) { this.events.push(['set', v, t]); this.value = v; },
    linearRampToValueAtTime(v, t) { this.events.push(['linear', v, t]); },
    exponentialRampToValueAtTime(v, t) { this.events.push(['exp', v, t]); },
    setTargetAtTime(v, t, c) { this.events.push(['target', v, t, c]); this.value = v; },
    cancelScheduledValues(t) { this.events.push(['cancel', t]); },
  };
}

class FakeNode {
  constructor(ctx, kind) {
    this.ctx = ctx;
    this.kind = kind;
    this.outputs = [];
    this.connected = true;
    ctx.nodes.push(this);
  }

  connect(n) { this.outputs.push(n); return n; }

  disconnect() { this.connected = false; this.outputs = []; }
}

class FakeOsc extends FakeNode {
  constructor(ctx) {
    super(ctx, 'osc');
    this.frequency = param(440);
    this.type = 'sine';
    this.started = null;
    this.stopAt = null;
    this.onended = null;
  }

  start(t) { this.started = t; }

  stop(t) { this.stopAt = t; }

  end() { this.onended?.(); }
}

class FakeContext {
  constructor({ state = 'running', failCreate = false } = {}) {
    this.state = state;
    this.currentTime = 0;
    this.nodes = [];
    this.destination = { kind: 'destination' };
    this.resumeCalls = 0;
    this.failCreate = failCreate;
  }

  createGain() {
    const g = new FakeNode(this, 'gain');
    g.gain = param(1);
    return g;
  }

  createOscillator() {
    if (this.failCreate) throw new Error('boom');
    return new FakeOsc(this);
  }

  createDynamicsCompressor() {
    const c = new FakeNode(this, 'comp');
    for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) c[k] = param(0);
    return c;
  }

  resume() {
    this.resumeCalls += 1;
    this.state = 'running';
    return Promise.resolve();
  }

  get oscillators() { return this.nodes.filter((n) => n.kind === 'osc'); }
}

function setup(o = {}) {
  let now = 1000;
  const ctx = new FakeContext(o.ctx);
  const timers = new Map();
  let nextTimer = 1;
  const m = new SoundManager({
    createContext: o.noContext ? () => null : () => ctx,
    now: () => now,
    setTimer: (fn, ms) => { const id = nextTimer++; timers.set(id, { fn, ms }); return id; },
    clearTimer: (id) => timers.delete(id),
  });
  m.enableLog();
  return {
    m, ctx, timers, advance: (ms) => { now += ms; }, runTimers: () => { for (const [id, t] of [...timers]) { timers.delete(id); t.fn(); } },
  };
}

test('定義：指示書の24種類＋段位認定の7種類＋パターン・クエストの13種類＋全ワールド・図鑑の5種類＋確率実験室の6種類の効果音があり、長さ・優先度・音量が範囲内', () => {
  const expected = ['tap', 'select', 'deselect', 'confirm', 'cancel', 'input', 'erase', 'undo', 'reset',
    'build', 'reduce', 'hint', 'page', 'stepCorrect', 'questionCorrect', 'incorrect', 'softError',
    'start', 'lessonClear', 'lessonComplete', 'trainingComplete', 'perfect', 'newRecord', 'titleUnlock',
    // Ver. 0.6.0 段位認定
    'countdown', 'timeTick', 'levelUp', 'rankUp', 'lastChance', 'finish', 'master',
    // Ver. 0.7.0 パターン・クエスト
    'questStart', 'enemyAppear', 'bossAppear', 'questHit', 'questDamage', 'lastHeart', 'enemyDefeat', 'bossDefeat',
    'questStar', 'questBest', 'stageUnlock', 'worldClear', 'questFail',
    // Ver. 0.7.4 全ワールド・モンスター図鑑
    'monsterNew', 'collectionComplete', 'chapterClear', 'allWorldClear', 'perfectQuest',
    // Ver. 0.8.0 確率実験室
    'labCoinToss', 'labCoinLand', 'labDiceRoll', 'labDiceLand', 'labBatch', 'labBatchDone',
    'labBallDraw', 'labBallReturn', 'labLotShuffle', 'labLotDraw', 'labJankenStart', 'labJankenShow', 'labRouletteSpin', 'labRouletteStop'];
  assert.equal(SOUND_IDS.length, 63);
  assert.deepEqual([...SOUND_IDS].sort(), [...expected].sort());
  for (const id of SOUND_IDS) {
    const def = SOUNDS[id];
    assert.ok(def.gain > 0 && def.gain <= 1, id);
    assert.ok(def.priority >= 1 && def.priority <= 5, id);
    assert.ok(def.tones.length > 0, id);
    for (const t of def.tones) {
      assert.ok(['sine', 'triangle'].includes(t.type), `${id}：柔らかい波形`);
      assert.ok(t.f >= 200 && t.f <= 2200, `${id}：耳障りな高さにしない`);
    }
  }
  // 日常の操作音は短く、達成の音は長く（パーフェクトは1〜1.5秒）
  for (const id of ['tap', 'input', 'select', 'deselect', 'build']) assert.ok(soundDuration(id) <= 0.13, `${id} は短い`);
  assert.ok(soundDuration('perfect') >= 1 && soundDuration('perfect') <= 1.5);
  assert.ok(soundDuration('incorrect') <= 0.25, '不正解の音は短い');
  // 相対音量：数字入力 < ボタン < 選択 < 枝の追加 < ヒント < ステップ正解 < 1問正解 < パーフェクト
  const g = (id) => SOUNDS[id].gain;
  assert.ok(g('input') < g('tap') && g('tap') < g('select') && g('select') < g('build') && g('build') < g('hint'));
  assert.ok(g('hint') < g('stepCorrect') && g('stepCorrect') < g('questionCorrect') && g('questionCorrect') < g('perfect'));
  assert.ok(g('incorrect') <= g('hint'), '不正解の音を大きくしない');
  assert.equal(PREVIEW_SOUNDS.length, 6);
  assert.ok(PREVIEW_SOUNDS.every((p) => SOUNDS[p.id]));
});

test('ページを開いただけでは AudioContext を作らない。最初のユーザー操作で作る', () => {
  const { m, ctx } = setup();
  assert.equal(m.play('tap'), false, 'ユーザー操作の前は鳴らさない');
  assert.equal(m.ctx, null);
  m.unlock();
  assert.equal(m.ctx, ctx);
  assert.equal(m.play('tap'), true);
  assert.equal(ctx.oscillators.length, 1);
});

test('OFF・音量0%では再生処理をしない（AudioContext も作らない）', () => {
  const { m, ctx } = setup();
  m.applySettings({ enabled: false, volume: 40 });
  m.unlock();
  assert.equal(m.ctx, null, 'OFF なら作らない');
  assert.equal(m.play('tap'), false);
  m.applySettings({ enabled: true, volume: 0 });
  m.unlock();
  assert.equal(m.play('questionCorrect'), false);
  assert.equal(ctx.oscillators.length, 0);
  assert.deepEqual(m.log.map((x) => x.reason), ['muted', 'muted']);
});

test('音量：マスター Gain に反映され、再生中の音にもすぐ反映する', () => {
  const { m } = setup();
  m.unlock();
  assert.equal(m.master.gain.value, masterGainFor(40));
  m.play('perfect');
  m.setVolume(100);
  const last = m.master.gain.events.at(-1);
  assert.equal(last[0], 'target');
  assert.equal(last[1], 1);
  m.setVolume(250);
  assert.equal(m.getSettings().volume, 100, '範囲外は収める');
  m.setVolume(-5);
  assert.equal(m.getSettings().volume, 0);
  assert.ok(masterGainFor(20) < masterGainFor(40) && masterGainFor(40) < masterGainFor(80));
  assert.equal(masterGainFor(0), 0);
});

test('すべての音を共通のマスター Gain につなぎ、立ち上がりと終わりをなめらかにする', () => {
  const { m, ctx } = setup();
  m.unlock();
  m.play('select');
  const osc = ctx.oscillators[0];
  const toneGain = osc.outputs[0];
  const voiceGain = toneGain.outputs[0];
  assert.equal(voiceGain.outputs[0], m.seBus, '効果音ごとの Gain → SE 用の Gain');
  assert.equal(m.seBus.outputs[0], m.master, 'SE 用の Gain → マスター Gain');
  const ev = toneGain.gain.events;
  assert.deepEqual(ev[0].slice(0, 2), ['set', 0], '0 から始める');
  assert.equal(ev[1][0], 'linear', '短い立ち上がり');
  assert.ok(ev[1][2] - ev[0][2] <= 0.011, 'Attack は10ms以下');
  assert.equal(ev.at(-1)[0], 'exp', '指数的に小さくして終える（クリックノイズを防ぐ）');
  assert.ok(voiceGain.gain.value < 0.5, '余裕を残した音量');
});

test('枝の追加：階層で少し音程を上げる（正誤では変えない）', () => {
  const { m, ctx, advance } = setup();
  m.unlock();
  const freq = () => ctx.oscillators.at(-1).frequency.events[0][1];
  m.play('build', { depth: 1 });
  const f1 = freq();
  advance(100);
  m.play('build', { depth: 2 });
  const f2 = freq();
  advance(100);
  m.play('build', { depth: 3 });
  const f3 = freq();
  assert.ok(f1 < f2 && f2 < f3);
  assert.ok(Math.abs(f2 / f1 - BUILD_DEPTH_RATIO[1]) < 1e-9);
  advance(100);
  m.play('build', { depth: 9 });
  assert.equal(freq(), f3, '上限は第3階層');
});

test('同じ効果音は35ms以内に続けて鳴らさない（連打・キーの長押し）。別の音や時間をおいた音は鳴らす', () => {
  const { m, advance } = setup();
  m.unlock();
  assert.equal(m.play('input'), true);
  advance(10);
  assert.equal(m.play('input'), false);
  assert.equal(m.play('erase'), true, '別の音は鳴らす');
  advance(40);
  assert.equal(m.play('input'), true, '通常の速さの操作では鳴る');
  assert.ok(m.log.some((x) => x.reason === 'throttled'));
});

test('同時に鳴らす効果音は最大4つ。重要な音は直前の操作音を止める', () => {
  const { m, advance } = setup();
  m.unlock();
  for (const id of ['tap', 'select', 'input', 'erase', 'build', 'page']) {
    m.play(id);
    advance(1);
  }
  assert.equal(m.activeVoiceCount, 4);
  m.play('stepCorrect');
  assert.equal(m.activeVoiceCount, 1, '操作音（優先度4・5）は止めて正解の音だけ');
  // 重要な音が4つ鳴っているときに、操作音は割り込まない
  for (const id of ['questionCorrect', 'incorrect', 'softError']) { advance(1); m.play(id); }
  assert.equal(m.activeVoiceCount, 4);
  advance(1);
  m.play('tap');
  assert.equal(m.activeVoiceCount, 4);
  assert.ok(!m.voices.some((v) => v.id === 'tap'));
  advance(1);
  m.play('perfect');
  assert.ok(m.voices.some((v) => v.id === 'perfect'), '最も重要な音は鳴らす');
  assert.equal(m.activeVoiceCount, 4);
});

test('exclusive：同じ重要度の音も止めて、その音だけにする（レッスンの目標達成）', () => {
  const { m, advance } = setup();
  m.unlock();
  m.play('build');
  advance(1);
  m.play('softError');
  advance(1);
  m.play('stepCorrect', { exclusive: true });
  assert.deepEqual(m.voices.map((v) => v.id), ['stepCorrect']);
});

test('音が終わったら音声ノードを切断して一覧から外す（ノードが増え続けない）', () => {
  const { m, ctx } = setup();
  m.unlock();
  m.play('questionCorrect');
  const oscs = ctx.oscillators;
  assert.equal(oscs.length, SOUNDS.questionCorrect.tones.length, '和音・ジングルの音は1つの効果音の構成要素');
  assert.equal(m.voices.length, 1);
  for (const o of oscs) {
    assert.ok(o.stopAt > o.started, '終わりの時刻を決めて止める');
    o.end();
  }
  assert.ok(oscs.every((o) => !o.connected));
  assert.equal(m.voices.length, 0);
});

test('予約（続けて鳴らす演出）：画面を離れる・OFF・タブを隠すと取り消す。後からまとめて鳴らさない', () => {
  const { m, timers, runTimers } = setup();
  m.unlock();
  m.sequence([{ id: 'perfect', at: 0 }, { id: 'titleUnlock', at: 1.15, opts: { tempo: 0.75 } }]);
  assert.equal(m.voices.length, 1);
  assert.equal(timers.size, 1);
  assert.equal([...timers.values()][0].ms, 1150);
  m.cancelScheduled();
  assert.equal(timers.size, 0);
  runTimers();
  assert.ok(!m.log.some((x) => x.id === 'titleUnlock'));
  // 予約どおりに鳴らす
  m.sequence([{ id: 'newRecord', at: 1.15 }]);
  runTimers();
  assert.ok(m.log.some((x) => x.id === 'newRecord' && x.played));
  // OFF にすると鳴っている音も予約も止める
  m.sequence([{ id: 'perfect', at: 0.5 }]);
  m.setEnabled(false);
  assert.equal(timers.size, 0);
  assert.equal(m.voices.length, 0);
});

test('短くした称号獲得音（tempo）とパーフェクトの組み合わせは2.5秒以内', () => {
  const total = 1.15 + soundDuration('titleUnlock', 0.75);
  assert.ok(total <= 2.5, `${total}秒`);
  assert.ok(1.15 + soundDuration('newRecord') <= 2.5);
});

test('AudioContext が suspended のときは再開を試み、すぐに再開できたときだけ鳴らす', async () => {
  const { m, ctx } = setup({ ctx: { state: 'suspended' } });
  m.unlock();
  assert.equal(ctx.resumeCalls, 1, 'ユーザー操作で再開');
  ctx.state = 'suspended';
  m.play('tap');
  assert.equal(ctx.resumeCalls, 2);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(ctx.oscillators.length, 1);
  // closed（閉じられた）で作り直せないときは鳴らさない（例外も出さない）
  ctx.state = 'closed';
  assert.equal(m.play('select'), false);
});

test('再生や初期化に失敗しても例外を外に出さない（学習の処理を止めない）', () => {
  const broken = new SoundManager({ createContext: () => { throw new Error('no audio'); } });
  broken.unlock();
  assert.doesNotThrow(() => broken.play('tap'));
  assert.equal(broken.play('tap'), false);
  const { m, ctx } = setup({ ctx: { failCreate: true } });
  m.unlock();
  assert.doesNotThrow(() => m.play('build'));
  assert.equal(m.play('select'), false);
  assert.ok(ctx);
  const none = setup({ noContext: true });
  none.m.unlock();
  assert.equal(none.m.play('tap'), false, 'Web Audio API がないブラウザ');
  assert.doesNotThrow(() => none.m.stopAll());
  assert.equal(new SoundManager().play('unknown-id'), false);
});

test('playedWithin・suppressClick：同じ出来事の音を二重に鳴らさないための目印', () => {
  const { m, advance } = setup();
  m.unlock();
  m.play('stepCorrect');
  advance(100);
  assert.equal(m.playedWithin(['stepCorrect', 'questionCorrect'], 400), true);
  advance(400);
  assert.equal(m.playedWithin(['stepCorrect'], 400), false);
  const before = m.requestCount;
  m.suppressClick();
  assert.equal(m.requestCount, before + 1);
});

test('ボタンの汎用の音：専用の音を鳴らしたクリックでは鳴らさない・data-sfx・無効のボタン', () => {
  const { m } = setup();
  m.unlock();
  // document の代わりに、click の捕捉・通常の2段階を再現する簡単なターゲット
  const listeners = { capture: [], bubble: [] };
  const target = {
    addEventListener: (type, fn, capture) => { if (type === 'click') listeners[capture ? 'capture' : 'bubble'].push(fn); },
  };
  installClickSounds(m, target);
  const button = (dataset = {}, extra = {}) => {
    const el = {
      dataset, disabled: false, getAttribute: () => null, ...extra, closest(sel) { return sel.includes('data-sfx-default') ? (extra.defaultParent ?? null) : el; },
    };
    return el;
  };
  const click = (el, handler) => {
    const e = { target: el };
    listeners.capture.forEach((fn) => fn(e));
    handler?.();
    listeners.bubble.forEach((fn) => fn(e));
  };
  click(button());
  assert.equal(m.log.at(-1).id, 'tap', '指定がなければボタンの音');
  click(button({ sfx: 'page' }));
  assert.equal(m.log.at(-1).id, 'page');
  const n = m.log.length;
  click(button(), () => m.play('build'));
  assert.equal(m.log.length, n + 1, '処理の中で鳴らした音だけ（汎用の音は鳴らさない）');
  click(button({ sfx: 'none' }));
  assert.equal(m.log.length, n + 1);
  click(button({}, { disabled: true }));
  assert.equal(m.log.length, n + 1, '無効のボタンでは鳴らさない');
  click(button({}, { defaultParent: { dataset: { sfxDefault: 'none' } } }));
  assert.equal(m.log.length, n + 1, '祖先の data-sfx-default');
});
