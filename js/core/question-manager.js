/**
 * 問題データの読み込み・絞り込み・出題順の決定。
 */
import { QUESTION_COUNT_OPTIONS, QUESTION_FILES } from '../config.js';
import { shuffle } from '../utils/helpers.js';
import { validateQuestionSet } from './question-validator.js';

export class QuestionBank {
  constructor(questions = []) {
    this.questions = questions.slice();
    this.byId = new Map(this.questions.map((q) => [q.id, q]));
  }

  getById(id) {
    return this.byId.get(id) ?? null;
  }

  /** 出題形式・難易度に一致する問題 */
  filter({ mode, difficulty }) {
    return this.questions.filter((q) => (mode === 'mix' || q.type === mode)
      && (difficulty === undefined || q.difficulty === difficulty));
  }

  countAvailable(mode, difficulty) {
    return this.filter({ mode, difficulty }).length;
  }

  /** 問題数ボタンの選択可否 */
  getQuestionCountOptions(mode, difficulty, options = QUESTION_COUNT_OPTIONS) {
    const available = this.countAvailable(mode, difficulty);
    return options.map((count) => ({ count, enabled: count <= available }));
  }

  /** 選択できる最大の問題数（希望数以下） */
  resolveQuestionCount(mode, difficulty, requested, options = QUESTION_COUNT_OPTIONS) {
    const enabled = this.getQuestionCountOptions(mode, difficulty, options).filter((o) => o.enabled);
    if (enabled.length === 0) return 0;
    if (enabled.some((o) => o.count === requested)) return requested;
    const smaller = enabled.filter((o) => o.count <= requested);
    return (smaller.length ? smaller[smaller.length - 1] : enabled[0]).count;
  }

  /**
   * 出題する問題IDをランダムに決める。
   * - 同じ問題は重複しない
   * - ミックスでは樹形図と表をできるだけ均等にする（奇数ならどちらを多くするかランダム）
   */
  pickQuestionIds(settings, random = Math.random) {
    const { mode, difficulty, questionCount } = settings;
    if (mode !== 'mix') {
      const pool = shuffle(this.filter({ mode, difficulty }), random);
      return pool.slice(0, questionCount).map((q) => q.id);
    }
    const trees = shuffle(this.filter({ mode: 'tree', difficulty }), random);
    const tables = shuffle(this.filter({ mode: 'table', difficulty }), random);
    let treeCount = Math.floor(questionCount / 2);
    let tableCount = Math.floor(questionCount / 2);
    if (questionCount % 2 === 1) {
      if (random() < 0.5) treeCount += 1;
      else tableCount += 1;
    }
    // 片方が不足する場合はもう片方で補う
    if (treeCount > trees.length) {
      tableCount += treeCount - trees.length;
      treeCount = trees.length;
    }
    if (tableCount > tables.length) {
      treeCount += tableCount - tables.length;
      tableCount = tables.length;
    }
    treeCount = Math.min(treeCount, trees.length);
    const picked = [...trees.slice(0, treeCount), ...tables.slice(0, tableCount)];
    return shuffle(picked, random).map((q) => q.id);
  }
}

/**
 * JSONファイルから問題を読み込み、検証に通った問題だけで QuestionBank を作る。
 * 検証エラーはコンソールに出力し、該当問題は出題しない。
 */
export async function loadQuestionBank(fetchImpl = fetch) {
  const files = Object.values(QUESTION_FILES);
  const lists = await Promise.all(files.map(async (path) => {
    const response = await fetchImpl(path, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`問題データを読み込めませんでした: ${path}`);
    return response.json();
  }));
  const all = lists.flat();
  const { validQuestions, errors } = validateQuestionSet(all);
  if (errors.length > 0) {
    console.error('[pattern-builder] 問題データの検証エラー', errors);
  }
  return { bank: new QuestionBank(validQuestions), errors };
}
