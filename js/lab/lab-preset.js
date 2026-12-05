/**
 * 確率実験室：外部の設定データから実験画面を初期化する（第7-C段階のテーマ実験に向けた準備。Ver. 0.8.1）。
 *
 * テーマ実験専用のエンジンは作らず、自由実験の画面・比較実験の画面をそのまま使う。
 * 設定データの例：
 *   { labId: 'lab-ball', mode: 'comparison', comparisonType: 'replacement',
 *     config: { red: 3, white: 2, draws: 2 }, targetId: 'both:red', showTheory: false }
 * 今回はテーマの一覧・進行・クリア判定はない。
 */
import { getExperiment } from './lab-registry.js';
import { COMPARISON_TYPES } from './comparison-session.js';

/**
 * 設定データを確かめて、実験画面に渡す形にする。問題があれば errors に入れる（黙って別の設定にしない）。
 * @returns {{ preset: object|null, errors: string[] }}
 */
export function normalizeLabPreset(raw = {}) {
  const errors = [];
  const experiment = getExperiment(raw.labId);
  if (!experiment) return { preset: null, errors: [`未対応の実験: ${raw.labId}`] };
  const config = experiment.normalizeConfig({ ...experiment.defaultConfig, ...(raw.config ?? {}) });
  errors.push(...experiment.validateConfig(config));
  const mode = raw.mode === 'comparison' ? 'comparison' : 'free';
  if (mode === 'comparison') {
    const type = COMPARISON_TYPES[raw.comparisonType];
    if (!type || type.labId !== experiment.id) errors.push(`この実験では使えない比較: ${raw.comparisonType}`);
  }
  return {
    preset: errors.length ? null : {
      labId: experiment.id,
      mode,
      comparisonType: mode === 'comparison' ? raw.comparisonType : null,
      config,
      distributionId: raw.distributionId ?? null,
      targetId: raw.targetId ?? null,
      showTheory: Boolean(raw.showTheory),
      // 第7-C段階で使う予定の項目（今回は保持するだけ）
      predictQuestion: raw.predictQuestion ?? null,
      recommendedTrials: raw.recommendedTrials ?? null,
      lockConfig: Boolean(raw.lockConfig),
    },
    errors,
  };
}

/** 自由実験のセッションに、観察する分類・対象・理論値の表示を当てはめる（使えない指定は無視して false を返す） */
export function applyPresetToSession(session, preset) {
  let ok = true;
  if (preset.distributionId) ok = session.setObservation({ distributionId: preset.distributionId }) && ok;
  if (preset.targetId && preset.mode !== 'comparison') ok = session.setObservation({ targetId: preset.targetId }) && ok;
  session.showTheory = preset.showTheory;
  return ok;
}
