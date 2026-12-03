/**
 * 効果音の設定（ON/OFF・音量）。保存データの settings.sound に入れる。
 * Ver. 0.5.0 以前の保存データ・引継ぎコードには無いので、読み込むときに初期値を補う（normalizeSoundSettings）。
 */

export const DEFAULT_SOUND_SETTINGS = Object.freeze({ enabled: true, volume: 40 });

/** 音量（0〜100 の整数）に直す。数でないときは null */
export function normalizeVolume(value) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  return Math.min(100, Math.max(0, Math.round(n)));
}

/**
 * 効果音の設定を正しい形に直す。無い・壊れている項目は初期値（ON・40%）にする。範囲外の音量は 0〜100 に収める。
 * @returns {{enabled:boolean, volume:number}}
 */
export function normalizeSoundSettings(value) {
  const src = value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_SOUND_SETTINGS.enabled,
    volume: normalizeVolume(src.volume) ?? DEFAULT_SOUND_SETTINGS.volume,
  };
}

/** 実際に音が出る設定か（OFF・音量0%では鳴らさない） */
export function isAudible(settings) {
  const s = normalizeSoundSettings(settings);
  return s.enabled && s.volume > 0;
}

/** マスター音量（0〜1）。小さい音量でも聞き取れるように、少し曲線をつける */
export function masterGainFor(volume) {
  const v = (normalizeVolume(volume) ?? 0) / 100;
  return v ** 1.6;
}
