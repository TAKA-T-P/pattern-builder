import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadQuestions(type) {
  const file = type === 'tree' ? 'data/tree-questions.json' : 'data/table-questions.json';
  return JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
}

export function loadAllQuestions() {
  return [...loadQuestions('tree'), ...loadQuestions('table')];
}

export function getQuestion(id) {
  const q = loadAllQuestions().find((x) => x.id === id);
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
