/**
 * 出題管理：問題データの読み込み・学年／カテゴリの分類・固定問題と自動生成問題の出題。
 *
 * 出題の優先順位（第2段階）
 * 1. 選択した学年・難易度・カテゴリ・出題形式を守る（別の難易度や未選択のカテゴリの問題は出さない）
 * 2. 実質的に同じ問題（シグネチャが同じ）を重複させずに、指定の問題数を確保する
 * 3. 条件がそろえば、並べ方と組み合わせ方の比較問題（2問続き）を1組入れる
 * 4. カテゴリごとの出題数をできるだけ均等にする（先にカテゴリを決めてから問題を選ぶ）
 * 5. ミックスでは樹形図と表の数をできるだけ均等にする
 *
 * 自動生成に対応したカテゴリでは、自動生成問題を約80%・固定問題を約20%の割合で出題する。
 * 出題する問題はセッション開始時にすべて確定させ、問題オブジェクトをセッションに保持する。
 */
import { QUESTION_COUNT_OPTIONS, QUESTION_FILES, DATA_FILES, GENERATION } from '../config.js';
import { validateQuestionSet } from './question-validator.js';
import { computeSignature } from '../generators/question-signature.js';
import { findTemplates } from '../generators/template-registry.js';
import { generateQuestion } from '../generators/question-generator.js';
import { generateComparisonPair } from '../generators/comparison-generator.js';
import { createRng, randomSeed, shuffled } from '../utils/random.js';

export const DEFAULT_GRADES = Object.freeze(['elementary6', 'junior2']);

export class QuestionBank {
  /**
   * @param {object[]} questions 固定問題
   * @param {object} [options] { categories, pools }
   */
  constructor(questions = [], { categories = null, pools = null } = {}) {
    this.questions = questions.slice();
    this.byId = new Map(this.questions.map((q) => [q.id, q]));
    this.categories = categories;
    this.pools = pools;
    this.signatures = new Map(this.questions.map((q) => [q.id, computeSignature({ ...q, categoryGroup: this.groupOf(q) })]));
    this.availabilityCache = new Map();
  }

  getById(id) {
    return this.byId.get(id) ?? null;
  }

  /** 大カテゴリ（categoryGroup がなければ対応表から） */
  groupOf(q) {
    return q.categoryGroup ?? this.categories?.legacyCategoryMap?.[q.category] ?? q.category;
  }

  gradeMatches(q, grade) {
    return !grade || grade === 'all' || (q.grade ?? DEFAULT_GRADES).includes(grade);
  }

  static typesFor(mode) {
    return mode === 'mix' ? ['tree', 'table'] : [mode];
  }

  /** 大カテゴリの定義（categories.json）。なければ固定問題から作る */
  get groupDefs() {
    if (this.categories?.groups) return this.categories.groups;
    const ids = [...new Set(this.questions.map((q) => this.groupOf(q)))];
    return ids.map((id) => ({ id, label: id, icon: '', grades: DEFAULT_GRADES, types: ['tree', 'table'] }));
  }

  /** 条件に合う固定問題 */
  fixedPool({ grade, group, type, difficulty }) {
    return this.questions.filter((q) => (!type || q.type === type)
      && (difficulty === undefined || q.difficulty === difficulty)
      && (!group || this.groupOf(q) === group)
      && this.gradeMatches(q, grade));
  }

  /** 自動生成できるか（テンプレートと素材がある） */
  canGenerate({ grade, group, type, difficulty }) {
    if (!this.pools) return false;
    return findTemplates({ grade, categoryGroup: group, type, difficulty }).length > 0;
  }

  /** その条件で出題できるか */
  canServe(query) {
    return this.fixedPool(query).length > 0 || this.canGenerate(query);
  }

  /** 学年・出題形式・難易度で出題できる大カテゴリ（表示順は categories.json の順） */
  getAvailableGroups({ grade, mode, difficulty }) {
    const types = QuestionBank.typesFor(mode);
    return this.groupDefs.filter((g) => types.some((type) => this.canServe({
      grade, group: g.id, type, difficulty,
    })));
  }

  /** 選択されているカテゴリのうち、出題できるもの（categories が 'all' ならすべて） */
  resolveCategories(settings) {
    const available = this.getAvailableGroups(settings).map((g) => g.id);
    if (!settings.categories || settings.categories === 'all') return available;
    return available.filter((id) => settings.categories.includes(id));
  }

  /** 比較問題を出題できるカテゴリの組み合わせか（「人の並び方・役割」または「カードの並べ方」と「組み合わせ方」） */
  canIncludeComparison(settings) {
    const groups = this.resolveCategories(settings);
    const cfg = this.categories?.comparison ?? { orderedGroups: ['people', 'permutation'], unorderedGroup: 'combination' };
    if (!this.pools || !groups.includes(cfg.unorderedGroup)) return false;
    return cfg.orderedGroups.some((g) => groups.includes(g));
  }

  /**
   * セッションで出題する問題を確定する（問題オブジェクトの配列）。
   * @param {object} settings { grade, mode, categories, difficulty, questionCount, includeComparison }
   * @param {function} rng 0以上1未満を返す乱数
   */
  buildSessionQuestions(settings, rng = createRng(randomSeed())) {
    const { mode, difficulty, grade } = settings;
    const total = settings.questionCount;
    const groups = this.resolveCategories(settings);
    if (!groups.length || total <= 0) return [];
    const types = QuestionBank.typesFor(mode);
    const used = new Set();
    const usedIds = new Set();
    const counts = { tree: 0, table: 0 };

    // 3. 比較問題（2問続き）
    let pair = null;
    const cmpCfg = this.categories?.comparison ?? { orderedGroups: ['people', 'permutation'], unorderedGroup: 'combination' };
    if (settings.includeComparison !== false && total >= 3 && this.canIncludeComparison(settings)) {
      const pairType = types.length > 1 ? (rng() < 0.5 ? 'tree' : 'table') : types[0];
      const orderedGroups = cmpCfg.orderedGroups.filter((g) => groups.includes(g));
      pair = generateComparisonPair({
        type: pairType, difficulty, rng, pools: this.pools, orderedGroups, exclude: used,
      });
      if (pair) {
        for (const q of pair) {
          used.add(q.signature);
          counts[q.type] += 1;
        }
      }
    }

    // 4. カテゴリごとの出題数（比較問題の分を差し引く）
    const quotas = allocate(total, groups, rng);
    if (pair) {
      for (const q of pair) {
        const g = q.categoryGroup;
        if (quotas.get(g) > 0) quotas.set(g, quotas.get(g) - 1);
        else {
          const max = [...quotas.entries()].sort((a, b) => b[1] - a[1])[0];
          if (max && max[1] > 0) quotas.set(max[0], max[1] - 1);
        }
      }
    }

    const singles = [];
    const take = (group) => {
      // 5. 形式：その形式で出題できるもののうち、これまでの数が少ない方
      const candidates = shuffled(rng, types.filter((type) => this.canServe({
        grade, group, type, difficulty,
      }))).sort((a, b) => counts[a] - counts[b]);
      for (const type of candidates) {
        const q = this.pickQuestion({
          grade, group, type, difficulty, rng, used, usedIds,
        });
        if (q) {
          counts[type] += 1;
          used.add(q.signature ?? this.signatures.get(q.id));
          usedIds.add(q.id);
          singles.push(q);
          return true;
        }
      }
      return false;
    };
    // カテゴリを順番に回して出題数を割り当てる
    let shortfall = 0;
    const order = shuffled(rng, groups);
    let remaining = new Map(quotas);
    let progress = true;
    while (progress) {
      progress = false;
      for (const g of order) {
        if ((remaining.get(g) ?? 0) <= 0) continue;
        remaining.set(g, remaining.get(g) - 1);
        if (take(g)) progress = true;
        else shortfall += 1;
      }
    }
    // 2. 不足分は、選択されたほかのカテゴリから補う（未選択のカテゴリ・別の難易度は使わない）
    while (shortfall > 0) {
      const before = singles.length;
      for (const g of shuffled(rng, groups)) {
        if (shortfall <= 0) break;
        if (take(g)) shortfall -= 1;
      }
      if (singles.length === before) break;
    }
    remaining = null;

    // 並べ替え：単独の問題をシャッフルし、比較問題の2問は続けて（並べ方→組み合わせ方の順に）入れる
    const list = shuffled(rng, singles);
    if (pair) {
      const at = Math.floor(rng() * (list.length + 1));
      list.splice(at, 0, ...pair);
    }
    return list.slice(0, total);
  }

  /** 1問選ぶ：自動生成できるカテゴリでは約80%を自動生成、約20%を固定問題にする */
  pickQuestion({
    grade, group, type, difficulty, rng, used, usedIds,
  }) {
    const fixed = this.fixedPool({
      grade, group, type, difficulty,
    }).filter((q) => !usedIds.has(q.id) && !used.has(this.signatures.get(q.id)));
    const generatable = this.canGenerate({
      grade, group, type, difficulty,
    });
    const useFixed = fixed.length > 0 && (!generatable || rng() < GENERATION.fixedRatio);
    if (useFixed) return fixed[Math.floor(rng() * fixed.length)];
    if (generatable) {
      const q = generateQuestion({
        grade, categoryGroup: group, type, difficulty, rng, pools: this.pools, exclude: used,
      });
      if (q) return q;
    }
    return fixed.length ? fixed[Math.floor(rng() * fixed.length)] : null;
  }

  /**
   * 出題可能数（最大10問まで実際に重複のない問題を用意できるかで数える）。
   * @returns {{ count: number, atLeastMax: boolean }}
   */
  getAvailability(settings, max = Math.max(...QUESTION_COUNT_OPTIONS)) {
    const key = JSON.stringify({
      g: settings.grade, m: settings.mode, d: settings.difficulty, c: this.resolveCategories(settings),
    });
    if (this.availabilityCache.has(key)) return this.availabilityCache.get(key);
    const list = this.buildSessionQuestions({ ...settings, questionCount: max, includeComparison: false }, createRng(GENERATION.availabilitySeed));
    const result = { count: list.length, atLeastMax: list.length >= max };
    this.availabilityCache.set(key, result);
    return result;
  }

  /** 問題数ボタンの選択可否 */
  getQuestionCountOptions(settings, options = QUESTION_COUNT_OPTIONS) {
    const { count } = this.getAvailability(settings);
    return options.map((n) => ({ count: n, enabled: n <= count }));
  }

  /** 選択できる最大の問題数（希望数以下） */
  resolveQuestionCount(settings, requested, options = QUESTION_COUNT_OPTIONS) {
    const enabled = this.getQuestionCountOptions(settings, options).filter((o) => o.enabled);
    if (enabled.length === 0) return 0;
    if (enabled.some((o) => o.count === requested)) return requested;
    const smaller = enabled.filter((o) => o.count <= requested);
    return (smaller.length ? smaller[smaller.length - 1] : enabled[0]).count;
  }
}

/** total 問をカテゴリにできるだけ均等に割り当てる（余りや、問題数よりカテゴリが多いときはランダム） */
export function allocate(total, groups, rng) {
  const quotas = new Map(groups.map((g) => [g, 0]));
  const base = Math.floor(total / groups.length);
  for (const g of groups) quotas.set(g, base);
  for (const g of shuffled(rng, groups).slice(0, total - base * groups.length)) quotas.set(g, quotas.get(g) + 1);
  return quotas;
}

/**
 * JSONファイルから固定問題・カテゴリ定義・出題素材を読み込み、検証に通った問題だけで QuestionBank を作る。
 * 検証エラーはコンソールに出力し、該当問題は出題しない。
 */
export async function loadQuestionBank(fetchImpl = fetch) {
  const getJson = async (path) => {
    const response = await fetchImpl(path, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`データを読み込めませんでした: ${path}`);
    return response.json();
  };
  const [lists, categories, pools] = await Promise.all([
    Promise.all(Object.values(QUESTION_FILES).map(getJson)),
    getJson(DATA_FILES.categories),
    getJson(DATA_FILES.itemPools),
  ]);
  const all = lists.flat();
  const { validQuestions, errors } = validateQuestionSet(all);
  if (errors.length > 0) {
    console.error('[pattern-builder] 問題データの検証エラー', errors);
  }
  return { bank: new QuestionBank(validQuestions, { categories, pools }), errors };
}
