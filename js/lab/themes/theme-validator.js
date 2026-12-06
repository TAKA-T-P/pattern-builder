/**
 * 確率実験室：テーマ実験の定義の検証（第7-C段階 Ver. 0.8.2）。テスト・開発者確認画面で使う。
 *
 * - テーマID・番号の重複、チャプター、疑問・予想の選択肢
 * - 実験の設定（normalizeLabPreset）・実験条件の範囲・観察する分類と条件・比較実験の種類
 * - 期待値（checks）と、既存の標本空間・条件判定・約分から求めた理論値の一致
 * - 理解確認クイズの正解が1つに決まること、関連レッスンが存在すること、追加集計（streak）の対象
 * 問題があればテーマを開始させない（app 側で startTheme が null を返す）。
 */
import { getExperiment } from '../lab-registry.js';
import { COMPARISON_TYPES } from '../comparison-session.js';
import { normalizeLabPreset } from '../lab-preset.js';
import { resolveTarget, theoryForTarget } from '../lab-theory.js';
import { THEMES, THEME_CHAPTERS } from './theme-data.js';

const fracText = (p) => (p.denominator === 1 ? String(p.numerator) : `${p.numerator}/${p.denominator}`);

/** 実験ステップの実験条件（比較実験は実験A・Bの条件） */
export function stepConfigs(def) {
  const { preset, errors } = normalizeLabPreset(def.preset);
  if (!preset) return { preset: null, errors, configs: [] };
  const experiment = getExperiment(preset.labId);
  if (preset.mode === 'comparison') {
    const type = COMPARISON_TYPES[preset.comparisonType];
    return { preset, errors, configs: type.sides.map((side) => experiment.normalizeConfig({ ...preset.config, ...side.patch })) };
  }
  return { preset, errors, configs: [preset.config] };
}

/** 観察対象の理論上の確率（既存の計算。表示・検証の両方で同じ処理を使う） */
export function themeTheory(def, targetId, side = 0) {
  const { preset, configs } = stepConfigs(def);
  if (!preset) return null;
  const experiment = getExperiment(preset.labId);
  const config = configs[side ?? 0];
  if (!config) return null;
  const target = resolveTarget(experiment, config, targetId);
  if (!target) return null;
  return theoryForTarget(experiment.enumerateOutcomes(config), target).probability;
}

/**
 * @param {object} [o] { themes, chapters, lessonIds（存在するレッスンID。省略すると関連レッスンは確かめない） }
 * @returns {{ errors: { themeId, message }[], checked: number, theoryChecks: number }}
 */
export function validateThemes(o = {}) {
  const themes = o.themes ?? THEMES;
  const chapters = o.chapters ?? THEME_CHAPTERS;
  const errors = [];
  let theoryChecks = 0;
  const err = (themeId, message) => errors.push({ themeId, message });
  const ids = new Set();
  const numbers = new Set();
  for (const t of themes) {
    if (ids.has(t.id)) err(t.id, 'テーマIDが重複している');
    ids.add(t.id);
    if (numbers.has(t.number)) err(t.id, `テーマ番号 ${t.number} が重複している`);
    numbers.add(t.number);
    if (!chapters.some((c) => c.id === t.chapterId)) err(t.id, `存在しないチャプター：${t.chapterId}`);
    for (const key of ['title', 'icon', 'summary', 'labName', 'question']) if (!t[key]) err(t.id, `${key} がない`);
    if (!(t.minutes > 0)) err(t.id, '所要時間の目安がない');
    // 予想
    const opts = t.prediction?.options ?? [];
    if (opts.length < 2) err(t.id, '予想の選択肢が2つ未満');
    if (new Set(opts.map((x) => x.id)).size !== opts.length) err(t.id, '予想の選択肢のIDが重複している');
    if (new Set(opts.map((x) => x.label)).size !== opts.length) err(t.id, '予想の選択肢の文が重複している');
    // 実験
    if (!t.experiments?.length) err(t.id, '実験がない');
    (t.experiments ?? []).forEach((def, i) => {
      const { preset, errors: pe, configs } = stepConfigs(def);
      if (!preset) {
        err(t.id, `実験${i + 1}の設定が正しくない：${pe.join(' / ')}`);
        return;
      }
      const experiment = getExperiment(preset.labId);
      let outOfRange = false;
      for (const c of configs) {
        const ve = experiment.validateConfig(c);
        if (ve.length) {
          outOfRange = true;
          err(t.id, `実験${i + 1}の条件が対応範囲外：${ve.join(' / ')}`);
        }
      }
      // 範囲外の値は既存の処理で範囲内に直されるので、指定した値のまま使えるかも確かめる
      for (const [key, value] of Object.entries(def.preset.config ?? {})) {
        if (JSON.stringify(preset.config[key]) !== JSON.stringify(value)) {
          outOfRange = true;
          err(t.id, `実験${i + 1}の条件が対応範囲外：${key}=${JSON.stringify(value)}`);
        }
      }
      if (outOfRange) return;
      if (preset.mode !== 'comparison' && preset.distributionId && !experiment.distributions(configs[0]).some((d) => d.id === preset.distributionId)) {
        err(t.id, `実験${i + 1}：存在しない分類 ${preset.distributionId}`);
      }
      if (preset.targetId && configs.some((c) => !resolveTarget(experiment, c, preset.targetId))) err(t.id, `実験${i + 1}：存在しない観察対象 ${preset.targetId}`);
      if (preset.mode === 'comparison') {
        const type = COMPARISON_TYPES[preset.comparisonType];
        if (type.targetIds && !type.targetIds.includes(preset.targetId.split(':')[0])) err(t.id, `実験${i + 1}：比較で使えない観察対象 ${preset.targetId}`);
      }
      // 予想の印（最も出やすい結果）が分類の項目にあるか
      if (i === 0 && preset.mode !== 'comparison') {
        const dist = experiment.distributions(configs[0]).find((d) => d.id === (preset.distributionId ?? experiment.defaultObservation(configs[0]).distributionId));
        if (!dist) return;
        const catIds = new Set(experiment.enumerateOutcomes(configs[0]).map((x) => dist.categoryOf(x.values).id));
        for (const opt of opts) if (opt.mode !== undefined && opt.mode !== 'same' && !catIds.has(opt.mode)) err(t.id, `予想「${opt.label}」の印 ${opt.mode} が分類にない`);
      }
      if (!(def.minimumTrials >= 1)) err(t.id, `実験${i + 1}：最低の実験回数がない`);
      if (!def.recommended?.length) err(t.id, `実験${i + 1}：推奨する実験回数がない`);
      const guides = def.guides ?? [];
      if (!guides.length || guides[0].at !== 0) err(t.id, `実験${i + 1}：最初（0回）のガイドがない`);
      for (let k = 1; k < guides.length; k += 1) if (guides[k].at <= guides[k - 1].at) err(t.id, `実験${i + 1}：ガイドの回数が増えていない`);
    });
    // 観察・期待値
    for (const ob of t.observe ?? []) {
      const def = t.experiments?.[ob.step];
      if (!def || !themeTheory(def, ob.targetId, ob.side)) err(t.id, `観察対象 ${ob.targetId}（実験${ob.step + 1}）が使えない`);
    }
    if (!t.checks?.length) err(t.id, '期待値（checks）がない');
    for (const c of t.checks ?? []) {
      const def = t.experiments?.[c.step];
      const p = def ? themeTheory(def, c.targetId, c.side) : null;
      theoryChecks += 1;
      if (!p) err(t.id, `期待値の観察対象 ${c.targetId} が使えない`);
      else if (fracText(p) !== c.expect) err(t.id, `理論値が期待値と一致しない：${c.targetId}${c.side !== undefined ? `（実験${'AB'[c.side]}）` : ''} 計算 ${fracText(p)}・期待 ${c.expect}`);
    }
    // 追加集計
    if (t.streak) {
      const def = t.experiments?.[t.streak.step];
      if (!def || def.preset.labId !== 'lab-coin' || def.preset.config?.coinCount !== 1) err(t.id, '連続の集計はコイン1枚の実験だけ');
      if (!(t.streak.length >= 1)) err(t.id, '連続の回数が正しくない');
    }
    // クイズ
    const quiz = t.quiz ?? [];
    if (quiz.length < 1 || quiz.length > 2) err(t.id, '理解確認クイズは1〜2問');
    quiz.forEach((q, i) => {
      if (!q.question || !q.hint || !q.explanation) err(t.id, `クイズ${i + 1}：問い・ヒント・解説のどれかがない`);
      if (new Set(q.options.map((x) => x.id)).size !== q.options.length) err(t.id, `クイズ${i + 1}：選択肢のIDが重複`);
      if (new Set(q.options.map((x) => x.label)).size !== q.options.length) err(t.id, `クイズ${i + 1}：同じ文の選択肢がある`);
      if (q.options.filter((x) => x.id === q.answer).length !== 1) err(t.id, `クイズ${i + 1}：正解が1つに決まらない`);
    });
    // 関連レッスン
    if (!t.relatedLessonIds?.length) err(t.id, '関連レッスンがない');
    if (o.lessonIds) for (const id of t.relatedLessonIds ?? []) if (!o.lessonIds.includes(id)) err(t.id, `存在しないレッスン：${id}`);
  }
  for (const c of chapters) if (!themes.some((t) => t.chapterId === c.id)) errors.push({ themeId: null, message: `テーマのないチャプター：${c.id}` });
  return { errors, checked: themes.length, theoryChecks };
}
