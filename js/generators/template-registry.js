/**
 * 問題テンプレートの登録・検索。
 * カテゴリを追加するときは templates/ にファイルを作り、ここに登録するだけでよい
 * （設定画面・出題管理のコードを変更する必要はない）。
 */
import { PERMUTATION_TEMPLATES } from './templates/permutation.js';
import { NUMBER_TEMPLATES } from './templates/number.js';
import { PEOPLE_TEMPLATES } from './templates/people.js';
import { MENU_TEMPLATES } from './templates/menu.js';
import { COMBINATION_TEMPLATES } from './templates/combination.js';
import { MATCH_TEMPLATES } from './templates/match.js';

export const TEMPLATES = Object.freeze([
  ...PERMUTATION_TEMPLATES,
  ...NUMBER_TEMPLATES,
  ...PEOPLE_TEMPLATES,
  ...MENU_TEMPLATES,
  ...COMBINATION_TEMPLATES,
  ...MATCH_TEMPLATES,
]);

export function getTemplate(id) {
  return TEMPLATES.find((t) => t.id === id) ?? null;
}

export function templateSupports(template, type, difficulty) {
  return (template.supports[type] ?? []).includes(difficulty);
}

/** 学年は 'all' なら制限なし */
export function findTemplates({ grade, categoryGroup, type, difficulty } = {}) {
  return TEMPLATES.filter((t) => (!grade || grade === 'all' || t.grades.includes(grade))
    && (!categoryGroup || t.categoryGroup === categoryGroup)
    && (!type || Boolean(t.supports[type]))
    && (difficulty === undefined || !type || templateSupports(t, type, difficulty))
    && (difficulty === undefined || type || Object.values(t.supports).some((d) => d.includes(difficulty))));
}
