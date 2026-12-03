/**
 * クイックミュート（効果音の ON/OFF）ボタン。タイトル・プレイ（トレーニング・チャレンジ）・レッスンの画面に置く。
 * - ON → OFF：鳴っている音と予約を止める（切り替えの音は鳴らさない）。設定を保存する
 * - OFF → ON：AudioContext を再開し、確認の音を1回だけ鳴らす（音量0%なら鳴らさない）。設定を保存する
 * 学習の進行・解答・成績・パーフェクト資格には関係しない。
 */
import { h } from '../utils/helpers.js';
import { soundManager } from '../audio/sound-manager.js';

let changeHandler = (patch) => soundManager.applySettings({ ...soundManager.getSettings(), ...patch });

/** 設定を保存する処理（app.js）を登録する */
export function configureSoundToggle({ change }) {
  if (typeof change === 'function') changeHandler = change;
}

function paint(btn, enabled) {
  btn.textContent = enabled ? '🔊' : '🔇';
  btn.setAttribute('aria-pressed', String(enabled));
  btn.setAttribute('aria-label', enabled ? '効果音：オン（タップでオフ）' : '効果音：オフ（タップでオン）');
  btn.title = enabled ? '効果音をオフにする' : '効果音をオンにする';
  btn.classList.toggle('is-off', !enabled);
}

/** @param {string} [className] 置き場所ごとのクラス */
export function renderSoundToggle(className = '') {
  const btn = h('button', {
    type: 'button',
    class: `btn btn--ghost btn--icon sound-toggle ${className}`.trim(),
    dataset: { action: 'sound-toggle', sfx: 'none' },
    onClick: () => {
      const enabled = !soundManager.getSettings().enabled;
      changeHandler({ enabled }, { confirmSound: enabled });
      paint(btn, soundManager.getSettings().enabled);
    },
  });
  paint(btn, soundManager.getSettings().enabled);
  // 設定画面・別のタブで変わったときも表示を合わせる（画面から外れたら登録を外す）
  const off = soundManager.subscribe((s) => {
    if (!btn.isConnected && btn.dataset.mounted) {
      off();
      return;
    }
    paint(btn, s.enabled);
  });
  queueMicrotask(() => { btn.dataset.mounted = '1'; });
  return btn;
}
