/**
 * レッスンからトレーニングへの誘導：レッスンごとのおすすめ設定（出題形式・難易度・カテゴリ・学習内容・問題数）。
 *
 * - 既存の出題管理（QuestionBank）で、実際に出題できるかを確かめてから設定画面に渡す
 * - おすすめの出題形式で出題できないときは、ほかの出題形式（ミックス → 樹形図 → 表）に変える
 * - 出題できないカテゴリは外し、問題数は出題できる数までにする。変えた内容は設定画面に表示する
 * - 自動でプレイを始めず、生徒が設定画面で確認・変更できるようにする
 * - おすすめ設定は一時的な設定として扱い、通常のトレーニングの直前の設定（app.settings）は上書きしない（app.js）
 */
import { DEFAULT_SETTINGS, MODES } from '../config.js';

/**
 * @param {QuestionBank} bank
 * @param {object} lesson
 * @param {string} grade いまの学習コース
 * @returns {{ settings, notes: string[] } | null} 出題できる設定が見つからないときは null
 */
export function buildRecommendedSettings(bank, lesson, grade) {
  return buildTrainingSettings(bank, lesson.recommendedTraining, grade);
}

/**
 * おすすめのトレーニング設定を、出題できるように調整して作る（レッスン・学習記録のおすすめ復習で共通）。
 * @param {object} rec { mode, difficulty, categories, learningContent, questionCount, includeComparison }
 */
export function buildTrainingSettings(bank, rec, grade) {
  const base = {
    ...DEFAULT_SETTINGS,
    grade,
    mode: rec.mode,
    difficulty: rec.difficulty,
    learningContent: rec.learningContent,
    questionCount: rec.questionCount ?? 3,
    includeComparison: Boolean(rec.includeComparison),
  };
  const modes = [rec.mode, 'mix', 'tree', 'table'].filter((m, i, a) => a.indexOf(m) === i);
  let best = null;
  for (const mode of modes) {
    const available = bank.getAvailableGroups({ ...base, mode }).map((g) => g.id);
    const categories = rec.categories.filter((id) => available.includes(id));
    if (categories.length === 0) continue;
    const settings = { ...base, mode, categories };
    const count = bank.getAvailability(settings).count;
    if (count === 0) continue;
    if (!best || categories.length > best.settings.categories.length) best = { settings, count };
    if (categories.length === rec.categories.length) break;
  }
  if (!best) return null;
  const { settings, count } = best;
  const notes = [];
  if (settings.mode !== rec.mode) {
    notes.push(`おすすめの出題形式「${MODES[rec.mode].short}」では出題できる問題がないため、「${MODES[settings.mode].short}」にしました。`);
  }
  const dropped = rec.categories.filter((id) => !settings.categories.includes(id));
  if (dropped.length) {
    const labels = dropped.map((id) => bank.groupDefs.find((g) => g.id === id)?.label ?? id);
    notes.push(`「${labels.join('」「')}」は、この設定では出題できないため外しました。`);
  }
  if (count < settings.questionCount) {
    notes.push(`出題できる問題が${count}問のため、問題数を${count}問にしました。`);
    settings.questionCount = count;
  }
  return { settings, notes };
}
