import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadQuestions(type) {
  const file = type === 'tree' ? 'data/tree-questions.json' : 'data/table-questions.json';
  return JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
}

/** 第1・第2段階の固定問題（48問） */
export function loadAllQuestions() {
  return [...loadQuestions('tree'), ...loadQuestions('table')];
}

/** 第3段階の固定問題（確率 24問） */
export function loadProbabilityQuestions() {
  return JSON.parse(fs.readFileSync(path.join(root, 'data/probability-questions.json'), 'utf8'));
}

/** すべての固定問題（72問） */
export function loadEveryQuestion() {
  return [...loadAllQuestions(), ...loadProbabilityQuestions()];
}

export function getQuestion(id) {
  const q = loadEveryQuestion().find((x) => x.id === id);
  if (!q) throw new Error(`question not found: ${id}`);
  return structuredClone(q);
}

/** 決定的な乱数（テスト用） */
export function seededRandom(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export function loadJson(file) {
  return JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
}

export const loadCategories = () => loadJson('data/categories.json');
export const loadPools = () => loadJson('data/item-pools.json');

/** 出題管理（固定問題・カテゴリ・素材をそろえた QuestionBank） */
export async function loadBank() {
  const { QuestionBank } = await import('../js/core/question-manager.js');
  return new QuestionBank(loadEveryQuestion(), { categories: loadCategories(), pools: loadPools() });
}

/** レッスンのデータとレッスン専用の問題（第4段階） */
export async function loadLessonCatalog() {
  const { createLessonCatalog } = await import('../js/lessons/lesson-data.js');
  return createLessonCatalog(loadJson('data/lessons.json'), loadJson('data/lesson-questions.json'));
}

/** localStorage の代わり（テスト用） */
export class MemStorage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
  get keys() { return [...this.m.keys()]; }
}
