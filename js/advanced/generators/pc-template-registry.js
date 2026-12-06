/**
 * 発展学習：自動生成テンプレートの一覧（26種類・8カテゴリ）。既存の70種類のテンプレート（generators/template-registry.js）とは別。
 */
import multiplication from './templates/multiplication.js';
import factorial from './templates/factorial.js';
import permutation from './templates/permutation.js';
import combination from './templates/combination.js';
import pcChoice from './templates/pc-choice.js';
import countingWord from './templates/counting-word.js';
import conditionalCounting from './templates/conditional-counting.js';
import pcProbability from './templates/pc-probability.js';

export const PC_TEMPLATES = Object.freeze([
  ...multiplication, ...factorial, ...permutation, ...combination, ...pcChoice, ...countingWord, ...conditionalCounting, ...pcProbability,
]);

export const getPcTemplate = (id) => PC_TEMPLATES.find((t) => t.id === id) ?? null;

/** 学年・難易度・カテゴリで出題できるテンプレート */
export function eligibleTemplates({ grade, difficulty, category = null }) {
  return PC_TEMPLATES.filter((t) => (!grade || t.grades.includes(grade))
    && (!difficulty || t.difficulties.includes(Number(difficulty)))
    && (!category || t.category === category));
}
