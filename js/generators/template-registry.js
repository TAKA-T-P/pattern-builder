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
import { COIN_TEMPLATES } from './templates/coin.js';
import { DICE_TEMPLATES } from './templates/dice.js';
import { BALL_TEMPLATES } from './templates/ball.js';
import { LOTTERY_TEMPLATES } from './templates/lottery.js';
import { JANKEN_TEMPLATES } from './templates/janken.js';
import { ROULETTE_TEMPLATES } from './templates/roulette.js';
import { COMPLEMENT_TEMPLATES } from './templates/complement.js';
import { PROBABILITY_EXISTING_TEMPLATES } from './templates/probability-existing.js';

/** 第2段階のテンプレート（場合の数）25種類 */
export const COUNTING_TEMPLATES = Object.freeze([
  ...PERMUTATION_TEMPLATES,
  ...NUMBER_TEMPLATES,
  ...PEOPLE_TEMPLATES,
  ...MENU_TEMPLATES,
  ...COMBINATION_TEMPLATES,
  ...MATCH_TEMPLATES,
]);

/** 第3段階のテンプレート（確率の題材・反対の場合・第2段階のカテゴリの確率） */
export const PROBABILITY_TEMPLATES = Object.freeze([
  ...COIN_TEMPLATES,
  ...DICE_TEMPLATES,
  ...BALL_TEMPLATES,
  ...LOTTERY_TEMPLATES,
  ...JANKEN_TEMPLATES,
  ...ROULETTE_TEMPLATES,
  ...COMPLEMENT_TEMPLATES,
  ...PROBABILITY_EXISTING_TEMPLATES,
]);

export const TEMPLATES = Object.freeze([...COUNTING_TEMPLATES, ...PROBABILITY_TEMPLATES]);

/** テンプレートが対応する学習内容（指定がなければ場合の数だけ） */
export function templateContents(template) {
  return template.learningContents ?? ['counting'];
}

export function getTemplate(id) {
  return TEMPLATES.find((t) => t.id === id) ?? null;
}

export function templateSupports(template, type, difficulty) {
  return (template.supports[type] ?? []).includes(difficulty);
}

/** 学年は 'all' なら制限なし。学習内容を省略したときは場合の数 */
export function findTemplates({
  grade, categoryGroup, type, difficulty, learningContent = 'counting',
} = {}) {
  return TEMPLATES.filter((t) => (!grade || grade === 'all' || t.grades.includes(grade))
    && templateContents(t).includes(learningContent)
    && (!categoryGroup || t.categoryGroup === categoryGroup)
    && (!type || Boolean(t.supports[type]))
    && (difficulty === undefined || !type || templateSupports(t, type, difficulty))
    && (difficulty === undefined || type || Object.values(t.supports).some((d) => d.includes(difficulty))));
}
