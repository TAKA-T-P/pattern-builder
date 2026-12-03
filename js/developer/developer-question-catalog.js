/**
 * 開発者確認画面：問題の一覧（固定問題・自動生成問題・レッスン専用問題）と、問題の正解情報の取り出し。
 * DOM には依存しない（ユニットテストで確かめる）。
 *
 * 正解情報は手入力で別に持たず、既存の問題データ・正誤判定（QuestionRun）・確率計算・場合の列挙から求める。
 * 問題オブジェクトは変更しない（読み取りだけ）。
 */
import {
  LEARNING_CONTENTS, LEARNING_PHASES, MODES, STEP_TYPES, TABLE_LIMITS, TREE_LIMITS, learningContentOf,
} from '../config.js';
import { QuestionRun } from '../core/game-manager.js';
import { validateQuestionSet } from '../core/question-validator.js';
import { computeTreeOutcomeSets, createItemContext } from '../core/question-validator.js';
import { buildTableModel, CELL_KINDS } from '../builders/table-builder.js';
import { getCorrectTreeOutcomes } from '../core/answer-validator.js';
import { expectedProbability } from '../utils/probability.js';
import { fractionText, reduceFraction } from '../utils/fraction.js';

export const QUESTION_KINDS = Object.freeze({
  fixed: '固定',
  generated: '自動生成',
  lesson: 'レッスン専用',
});

export const GRADE_LABELS = Object.freeze({
  elementary6: '小6以上',
  junior2: '中2以上',
});

export const STEP_LABELS = Object.freeze({
  [STEP_TYPES.BUILD_TREE]: '樹形図を作成',
  [STEP_TYPES.FILL_TABLE]: '表の空欄をうめる',
  [STEP_TYPES.MARK_VALID_CELLS]: '数えるマスを選択',
  [STEP_TYPES.SELECT_OUTCOMES]: '結果を選択',
  [STEP_TYPES.SELECT_CELLS]: 'マスを選択',
  [STEP_TYPES.COUNT_OUTCOMES]: '場合の数を数える',
  [STEP_TYPES.CHOOSE_COMPLEMENT]: '反対の場合の条件を選ぶ',
  [STEP_TYPES.CALCULATE_PROBABILITY]: '確率を求める',
  [STEP_TYPES.CALCULATE_COMPLEMENT]: '1から引いて確率を求める',
});

export const TARGET_LABELS = Object.freeze({
  all: 'すべて',
  target: '条件',
  complement: '反対の場合',
});

const INVALID_REASONS = Object.freeze({
  diagonal: '同じものどうし（対角線）は起こらない',
  rule: '出題の条件（invalidCellRules）で除外',
});

export const SORT_KEYS = Object.freeze({
  id: '問題ID順',
  category: 'カテゴリ順',
  difficulty: '難易度順',
});

/** 空の絞り込み条件 */
export function defaultFilters() {
  return {
    grade: 'all', content: 'all', type: 'all', difficulty: 'all', group: 'all', keyword: '',
  };
}

/** 大カテゴリ（categoryGroup がなければ対応表から） */
export function groupOfQuestion(q, categories) {
  return q.categoryGroup ?? categories?.legacyCategoryMap?.[q.category] ?? q.category;
}

/**
 * 読み込んだ問題ファイルから、確認用の一覧を作る（検証に通らなかった問題も、理由付きで残す）。
 * @param {Array<{file:string, list:object[]}>} files 読み込み元（ファイルごと）
 * @param {object} categories categories.json
 * @param {'fixed'|'lesson'} kind
 */
export function buildQuestionCatalog(files, categories, kind = 'fixed') {
  const all = files.flatMap(({ file, list }) => (Array.isArray(list) ? list : []).map((question, index) => ({ file, index, question })));
  const { validQuestions, errors } = validateQuestionSet(all.map((x) => x.question));
  const valid = new Set(validQuestions);
  const byId = new Map();
  for (const e of errors) {
    const id = String(e).split(':')[0];
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(String(e));
  }
  const entries = [];
  const excluded = [];
  for (const x of all) {
    const entry = {
      key: `${kind}:${x.question?.id ?? `${x.file}#${x.index}`}`,
      kind,
      question: x.question,
      file: x.file,
      index: x.index,
      group: x.question && typeof x.question === 'object' ? groupOfQuestion(x.question, categories) : null,
    };
    if (valid.has(x.question)) entries.push(entry);
    else excluded.push({ ...entry, reasons: byId.get(x.question?.id) ?? ['検証エラー（詳細はデータ検証タブ）'] });
  }
  return {
    entries,
    excluded,
    rawCount: all.length,
    validCount: entries.length,
    errors,
  };
}

/** 問題の対象学年（省略時は両方） */
export function gradesOf(q) {
  return q.grade ?? ['elementary6', 'junior2'];
}

function groupLabel(id, categories) {
  return categories?.groups?.find((g) => g.id === id)?.label ?? id ?? '';
}

/** 検索の対象にする文字列（問題ID・問題文・カテゴリ名・カテゴリID・テンプレートID） */
export function searchText(entry, categories) {
  const q = entry.question;
  return [q.id, q.question, q.category, entry.group, groupLabel(entry.group, categories), q.templateId, entry.file]
    .filter(Boolean).join(' ').toLowerCase();
}

/** 絞り込み（複数の条件はすべて満たすもの） */
export function filterEntries(entries, filters, categories) {
  const f = { ...defaultFilters(), ...filters };
  const words = f.keyword.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter((e) => {
    const q = e.question;
    if (f.grade !== 'all' && !gradesOf(q).includes(f.grade)) return false;
    if (f.content !== 'all' && learningContentOf(q) !== f.content) return false;
    if (f.type !== 'all' && q.type !== f.type) return false;
    if (f.difficulty !== 'all' && q.difficulty !== Number(f.difficulty)) return false;
    if (f.group !== 'all' && e.group !== f.group) return false;
    if (words.length) {
      const text = searchText(e, categories);
      if (!words.every((w) => text.includes(w))) return false;
    }
    return true;
  });
}

const collator = new Intl.Collator('ja', { numeric: true });

/** 並べ替え（問題ID順・カテゴリ順（categories.json の順）・難易度順）。元の配列は変更しない */
export function sortEntries(entries, key, categories) {
  const order = new Map((categories?.groups ?? []).map((g, i) => [g.id, i]));
  const byId = (a, b) => collator.compare(a.question.id, b.question.id);
  const list = entries.slice();
  if (key === 'category') {
    list.sort((a, b) => ((order.get(a.group) ?? 999) - (order.get(b.group) ?? 999)) || byId(a, b));
  } else if (key === 'difficulty') {
    list.sort((a, b) => (a.question.difficulty - b.question.difficulty) || byId(a, b));
  } else {
    list.sort(byId);
  }
  return list;
}

/** ページ分け（page は 0 から） */
export function paginate(list, page, size) {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const p = Math.min(Math.max(0, page), pages - 1);
  return {
    page: p, pages, items: list.slice(p * size, p * size + size), from: list.length ? p * size + 1 : 0, to: Math.min(list.length, (p + 1) * size),
  };
}

// ---------------------------------------------------------------- 正解情報
/** 最後の「かぞえる」ステップの対象（なければ最後のステップ） */
function countStepOf(q) {
  return [...q.steps].reverse().find((s) => s.type === STEP_TYPES.COUNT_OUTCOMES) ?? null;
}

/**
 * 問題の正解情報（該当しない項目は null）。
 * 確率は約分前（条件に合う場合の数／すべての場合の数）と約分後を返す。0・1 も分数として返す（表示側で整数にする）。
 */
export function answerInfo(q) {
  const unit = q.countUnit ?? '通り';
  const isProbability = learningContentOf(q) === 'probability';
  const hasCondition = Boolean(q.condition);
  const hasComplement = Boolean(q.complementCondition);
  const target = hasCondition ? q.targetCount : null;
  const info = {
    unit,
    learningContent: learningContentOf(q),
    totalCount: q.totalCount,
    targetCount: target,
    complementCount: hasComplement ? q.complementCount : null,
    probabilityRaw: null,
    probability: null,
    complementRaw: null,
    complementProbability: null,
    finalProbability: null,
    finalCount: null,
    finalText: '',
  };
  if (isProbability) {
    const numerator = q.targetCount ?? q.totalCount;
    info.probabilityRaw = { numerator, denominator: q.totalCount };
    info.probability = reduceFraction(numerator, q.totalCount);
    if (hasComplement) {
      info.complementRaw = { numerator: q.complementCount, denominator: q.totalCount };
      info.complementProbability = expectedProbability(q, 'complement');
    }
    info.finalProbability = expectedProbability(q, 'target');
    info.finalText = fractionText(info.finalProbability);
  } else {
    const step = countStepOf(q);
    const which = step?.countTarget ?? (hasCondition ? 'target' : 'all');
    info.finalCount = which === 'target' ? q.targetCount : (which === 'complement' ? q.complementCount : q.totalCount);
    info.finalText = `${info.finalCount}${unit}`;
  }
  return info;
}

/** 一覧に表示する要約 */
export function summaryRow(entry, categories) {
  const q = entry.question;
  const a = answerInfo(q);
  return {
    id: q.id,
    question: q.question,
    grades: gradesOf(q).map((g) => GRADE_LABELS[g] ?? g).join('・'),
    group: groupLabel(entry.group, categories),
    content: LEARNING_CONTENTS[learningContentOf(q)]?.label ?? learningContentOf(q),
    difficulty: '★'.repeat(q.difficulty),
    type: MODES[q.type]?.short ?? q.type,
    total: `${q.totalCount}${a.unit}`,
    target: a.targetCount === null ? '' : `${a.targetCount}${a.unit}`,
    answer: a.finalText,
  };
}

/** 確率の対象の表示名 */
function targetOfStep(def) {
  return def.countTarget ?? def.selectTarget ?? def.probabilityTarget ?? (def.type === STEP_TYPES.CALCULATE_COMPLEMENT ? 'target' : null);
}

/**
 * 学習ステップの一覧（問題データの steps だけ。存在しないステップは追加しない）。
 * 正解となる値は QuestionRun（正誤判定と同じ処理）から求める。
 */
export function stepSummaries(q) {
  const run = new QuestionRun(q);
  const model = q.type === 'table' ? run.model : null;
  const sets = q.type === 'tree' ? run.outcomeSets : null;
  return run.steps.map((step, index) => {
    const def = step.def;
    const phase = LEARNING_PHASES.find((p) => p.steps.includes(def.type));
    const target = targetOfStep(def);
    let expected = '';
    switch (def.type) {
      case STEP_TYPES.BUILD_TREE:
        expected = `正しい樹形図（結果 ${getCorrectTreeOutcomes(q).length} 個）`;
        break;
      case STEP_TYPES.SELECT_OUTCOMES:
        expected = `${def.selectTarget === 'complement' ? sets.complement.length : sets.target.length} 個の結果を選ぶ`;
        break;
      case STEP_TYPES.FILL_TABLE:
        expected = `空欄 ${(q.tableConfig.blankCells ?? []).length} マスをうめる`;
        break;
      case STEP_TYPES.MARK_VALID_CELLS:
        expected = `${model.validOutcomeKeys.length} 通り分のマスを選ぶ`;
        break;
      case STEP_TYPES.SELECT_CELLS:
        expected = `${(def.selectTarget === 'complement' ? model.complementOutcomeKeys : model.targetOutcomeKeys).length} 通り分のマスを選ぶ`;
        break;
      case STEP_TYPES.COUNT_OUTCOMES:
        expected = `${run.getExpectedCount(step)}${q.countUnit ?? '通り'}`;
        break;
      case STEP_TYPES.CALCULATE_PROBABILITY:
      case STEP_TYPES.CALCULATE_COMPLEMENT:
        expected = fractionText(run.getExpectedProbability(step));
        break;
      case STEP_TYPES.CHOOSE_COMPLEMENT:
        expected = `「${q.complementChoices?.find((c) => c.id === q.complementChoiceAnswer)?.label ?? q.complementChoiceAnswer}」`;
        break;
      default:
        expected = '';
    }
    return {
      index,
      number: index + 1,
      type: def.type,
      typeLabel: STEP_LABELS[def.type] ?? def.type,
      phase: phase?.label ?? '',
      instruction: def.instruction ?? '',
      expected,
      target: target ? (TARGET_LABELS[target] ?? target) : '',
      hints: def.hints ?? [],
    };
  });
}

/** 樹形図の経路を表示用の文字列にする */
function pathLabel(path, items, joiner = '') {
  return path.map((id) => items[id]?.label ?? String(id)).join(joiner || '');
}

/**
 * 経路・マスの一覧（すべて・条件・反対の場合・無効なマス）と、順番の区別・再使用の可否。
 * 内部ID（ids）と生徒向けの表示ラベル（label）の両方を返す。
 */
export function outcomeDetails(q) {
  if (q.type === 'tree') {
    const cfg = q.treeConfig;
    const items = createItemContext(q).itemsById;
    const sets = computeTreeOutcomeSets(q);
    const map = (list) => list.map((path) => ({ ids: path, label: pathLabel(path, items, cfg.resultJoiner) }));
    return {
      type: 'tree',
      orderMatters: cfg.orderMatters !== false,
      reuse: Boolean(cfg.allowReuse),
      all: map(getCorrectTreeOutcomes(q)),
      target: q.condition ? map(sets.target) : [],
      complement: q.complementCondition ? map(sets.complement) : [],
      invalid: [],
      duplicates: [],
    };
  }
  const model = buildTableModel(q);
  const cellLabel = (cell) => {
    const row = model.rows.find((r) => r.id === cell.rowId);
    const col = model.columns.find((c) => c.id === cell.columnId);
    return `${row.label} × ${col.label}`;
  };
  const byOutcome = (keys) => keys.map((k) => {
    const cell = model.cells[model.canonicalCellByOutcome[k]];
    return { ids: cell.outcome, label: cellLabel(cell), key: k };
  });
  const cells = model.cellOrder.map((k) => model.cells[k]);
  return {
    type: 'table',
    orderMatters: model.orderMatters,
    reuse: (q.tableConfig.invalidCellPolicy ?? 'none') !== 'diagonal',
    all: byOutcome(model.validOutcomeKeys),
    target: q.condition ? byOutcome(model.targetOutcomeKeys) : [],
    complement: q.complementCondition ? byOutcome(model.complementOutcomeKeys) : [],
    invalid: cells.filter((c) => c.kind === CELL_KINDS.INVALID)
      .map((c) => ({ ids: c.outcome, label: cellLabel(c), reason: INVALID_REASONS[c.invalidReason] ?? c.invalidReason })),
    duplicates: cells.filter((c) => c.kind === CELL_KINDS.DUPLICATE)
      .map((c) => ({ ids: c.outcome, label: cellLabel(c), reason: '順番を区別しないので、ほかのマスと同じ組み合わせ' })),
  };
}

/** 使用する項目（カード・数字・人物など）の表示 */
export function itemsSummary(q) {
  if (q.items?.length) return q.items.map((i) => `${i.label}${i.label !== i.id ? `（${i.id}）` : ''}`).join('、');
  if (q.type === 'tree') return q.treeConfig.choicesByLevel.map((c) => c.join('・')).join(' ／ ');
  const axis = (list) => list.map((e) => (e !== null && typeof e === 'object' ? (e.label ?? e.value ?? e.id) : e)).join('・');
  return `行：${axis(q.tableConfig.rows)} ／ 列：${axis(q.tableConfig.columns)}`;
}

/** 現在の制限（樹形図27通り・表6×6）以内か */
export function withinCurrentLimits(q) {
  if (q.type === 'tree') return q.totalCount <= TREE_LIMITS.maxOutcomes && q.treeConfig.depth <= TREE_LIMITS.maxDepth;
  return q.tableConfig.rows.length <= TABLE_LIMITS.maxRows && q.tableConfig.columns.length <= TABLE_LIMITS.maxColumns;
}
