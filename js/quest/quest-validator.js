/**
 * パターン・クエストのデータの検証（読み込み時・テスト・開発者確認画面で使う）。DOM には依存しない。
 *
 * ここでは、データの形・ID の参照・解放条件の循環・出題条件とテンプレートの対応を確かめる。
 * 実際に問題を作れるか・数学的に正しいかの確認（生成の検証）は quest-question-manager.js の validateStageGeneration。
 */
import { MISSIONS, QUEST_DEFAULTS } from './quest-config.js';
import { getTemplate, templateContents } from '../generators/template-registry.js';
import { rankEntries } from '../rank/rank-templates.js';

/** ジャッジの出題定義の認定コース（学習内容で決まる） */
export const judgeCourse = (def) => ((def?.learningContent ?? 'counting') === 'probability' ? 'probability' : 'counting');

/**
 * 段位認定の3択に登録されている、テンプレートの形式・難易度（ジャッジの出題定義で使える範囲）。
 * @returns {{ [format]: number[] } | null} 登録がなければ null
 */
export function registeredJudgeTypes(course, level, templateId) {
  const entry = rankEntries(course, level).find((e) => e.templateId === templateId);
  return entry ? entry.types : null;
}

/** 出題定義で実際に出題されうる既存の難易度（難易度の表示と生成条件の一致の確認に使う） */
export function definitionDifficulties(def) {
  const mission = MISSIONS[def?.mission];
  if (!mission) return [];
  if (mission.kind !== 'judge') return def.difficulty !== undefined ? [def.difficulty] : [];
  if (def.difficulty !== undefined) return [def.difficulty];
  const ids = def.templateId ? [def.templateId] : (def.templateIds ?? []);
  const set = new Set();
  for (const id of ids) {
    const types = registeredJudgeTypes(judgeCourse(def), def.level ?? 1, id) ?? {};
    for (const [format, diffs] of Object.entries(types)) if (!def.format || format === def.format) diffs.forEach((d) => set.add(d));
  }
  return [...set].sort();
}

/** 難易度の表示（★／★～★★）。ステージのすべての出題定義の難易度から作る */
export function difficultyLabelOf(stage) {
  const all = (stage?.questions ?? []).flatMap((d) => definitionDifficulties(d));
  if (!all.length) return '';
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  return lo === hi ? '★'.repeat(lo) : `${'★'.repeat(lo)}～${'★'.repeat(hi)}`;
}

const GRADES = ['elementary6', 'junior2'];
const FORMATS = ['tree', 'table'];
const CONTENTS = ['counting', 'probability'];
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** 出題定義を検証する（エラーの文字列の配列） */
export function validateDefinition(def, where = '') {
  const errors = [];
  const at = (m) => errors.push(`${where}${m}`);
  if (!isObj(def)) return [`${where}出題定義がオブジェクトではありません`];
  const mission = MISSIONS[def.mission];
  if (!mission) {
    at(`ミッション「${def.mission}」はありません`);
    return errors;
  }
  if (!CONTENTS.includes(def.learningContent ?? 'counting')) at(`学習内容「${def.learningContent}」は使えません`);
  if (def.format !== undefined && !FORMATS.includes(def.format)) at(`出題形式「${def.format}」は使えません`);
  if (def.difficulty !== undefined && ![1, 2, 3].includes(def.difficulty)) at(`難易度「${def.difficulty}」は使えません`);
  if (def.mission === 'reverse' && (def.learningContent ?? 'counting') !== 'probability') at('リバースミッションは確率の問題だけで使えます');
  if (def.mission === 'comparison') {
    if (!FORMATS.includes(def.format)) at('コンビネーションミッションには出題形式が必要です');
    if (![1, 2, 3].includes(def.difficulty)) at('コンビネーションミッションには難易度が必要です');
    return errors;
  }
  const ids = def.templateId ? [def.templateId] : (def.templateIds ?? []);
  if (mission.kind === 'judge') {
    if (![1, 2, 3, 4, 5, 6].includes(def.level ?? 1)) at(`段位認定の出題レベル「${def.level}」は使えません`);
    // 段位認定の3択に登録された組み合わせだけを使う（プレイ中に別のミッションへ替えないため、データの段階で確かめる）
    if (ids.length === 0) at('ジャッジにはテンプレート（templateIds）を指定してください');
    if (!FORMATS.includes(def.format)) at('ジャッジには出題形式を指定してください');
    for (const id of ids) {
      const types = registeredJudgeTypes(judgeCourse(def), def.level ?? 1, id);
      if (!types) at(`テンプレート「${id}」は段位認定（${judgeCourse(def)}・レベル${def.level ?? 1}）に登録されていません`);
      else if (!types[def.format]) at(`テンプレート「${id}」は段位認定（レベル${def.level ?? 1}）の ${def.format} に登録されていません`);
      else if (def.difficulty !== undefined && !types[def.format].includes(def.difficulty)) at(`テンプレート「${id}」は段位認定（レベル${def.level ?? 1}）の ${def.format}・★${def.difficulty} に登録されていません`);
    }
  } else if (ids.length === 0 && !(def.fixedQuestionIds?.length)) {
    at('テンプレートか固定問題を指定してください');
  }
  for (const id of ids) {
    const t = getTemplate(id);
    if (!t) {
      at(`テンプレート「${id}」はありません`);
      continue;
    }
    if (def.categoryGroup && t.categoryGroup !== def.categoryGroup) at(`テンプレート「${id}」のカテゴリが「${def.categoryGroup}」ではありません`);
    if (!templateContents(t).includes(def.learningContent ?? 'counting')) at(`テンプレート「${id}」は学習内容「${def.learningContent}」に対応していません`);
    if (mission.kind !== 'judge') {
      const diffs = t.supports?.[def.format] ?? [];
      if (!diffs.includes(def.difficulty)) at(`テンプレート「${id}」は ${def.format}・★${def.difficulty} に対応していません`);
    } else if (def.format && !(t.supports?.[def.format]?.length)) {
      at(`テンプレート「${id}」は ${def.format} に対応していません`);
    }
  }
  return errors;
}

/** 解放条件（前提ステージ）の循環を見つける（見つかった循環のステージIDの列） */
function findCycles(stages) {
  const edges = new Map(stages.map((s) => [s.id, s.prerequisiteStageIds ?? []]));
  const state = new Map();
  const cycles = [];
  const visit = (id, path) => {
    if (state.get(id) === 'done') return;
    if (state.get(id) === 'visiting') {
      cycles.push([...path.slice(path.indexOf(id)), id]);
      return;
    }
    state.set(id, 'visiting');
    for (const p of edges.get(id) ?? []) if (edges.has(p)) visit(p, [...path, id]);
    state.set(id, 'done');
  };
  for (const s of stages) visit(s.id, []);
  return cycles;
}

/**
 * クエストのデータ全体を検証する。
 * @returns {{ errors: string[], invalidStageIds: Set<string> }} エラーのあるステージはプレイできないものとして扱う
 */
export function validateQuestData({ worlds = [], stages = [], enemies = [] }) {
  const errors = [];
  const invalidStageIds = new Set();
  const stageError = (s, m) => {
    errors.push(`ステージ ${s?.id ?? '?'}：${m}`);
    if (s?.id) invalidStageIds.add(s.id);
  };
  const dup = (list, label) => {
    const seen = new Set();
    for (const x of list) {
      if (typeof x?.id !== 'string' || !x.id) errors.push(`${label}の ID がありません`);
      else if (seen.has(x.id)) errors.push(`${label}の ID「${x.id}」が重複しています`);
      seen.add(x?.id);
    }
    return seen;
  };
  const worldIds = dup(worlds, 'ワールド');
  const stageIds = dup(stages, 'ステージ');
  const enemyIds = dup(enemies, '敵キャラクター');
  for (const w of worlds) {
    if (!Number.isInteger(w.number) || w.number < 1) errors.push(`ワールド ${w.id}：番号が不正です`);
    if (!Array.isArray(w.grades) || w.grades.length === 0 || w.grades.some((g) => !GRADES.includes(g))) errors.push(`ワールド ${w.id}：対象の学習コースが不正です`);
    for (const id of w.unlockAfterWorldIds ?? []) if (!worldIds.has(id)) errors.push(`ワールド ${w.id}：解放条件のワールド「${id}」がありません`);
    for (const id of w.stageIds ?? []) {
      const s = stages.find((x) => x.id === id);
      if (!s) errors.push(`ワールド ${w.id}：ステージ「${id}」がありません`);
      else if (s.worldId !== w.id) errors.push(`ワールド ${w.id}：ステージ「${id}」のワールドが違います`);
    }
    if (w.implemented && !(w.stageIds ?? []).length) errors.push(`ワールド ${w.id}：実装済みですがステージがありません`);
  }
  for (const e of enemies) {
    if (!e.name || !e.icon) errors.push(`敵キャラクター ${e.id}：名前・アイコンがありません`);
    if (e.worldId && !worldIds.has(e.worldId)) errors.push(`敵キャラクター ${e.id}：ワールド「${e.worldId}」がありません`);
  }
  for (const s of stages) {
    const world = worlds.find((w) => w.id === s.worldId);
    if (!world) stageError(s, `ワールド「${s.worldId}」がありません`);
    else if (!(world.stageIds ?? []).includes(s.id)) stageError(s, 'ワールドのステージ一覧にありません');
    if (!enemyIds.has(s.enemyId)) stageError(s, `敵キャラクター「${s.enemyId}」がありません`);
    if (s.playerHp !== undefined && (!Number.isInteger(s.playerHp) || s.playerHp < 1 || s.playerHp > QUEST_DEFAULTS.maxPlayerHp)) stageError(s, 'プレイヤーのHPが不正です');
    for (const p of s.prerequisiteStageIds ?? []) {
      if (!stageIds.has(p)) stageError(s, `前提ステージ「${p}」がありません`);
      if (p === s.id) stageError(s, '自分自身が前提ステージになっています');
    }
    if (!Array.isArray(s.questions) || s.questions.length === 0) {
      if (s.implemented) stageError(s, '出題定義がありません');
      continue;
    }
    if (s.implemented && s.difficultyLabel !== difficultyLabelOf(s)) stageError(s, `難易度の表示「${s.difficultyLabel}」が出題条件（${difficultyLabelOf(s)}）と一致しません`);
    const count = s.questions.reduce((n, d) => n + (MISSIONS[d?.mission]?.pair ? 2 : 1), 0);
    if (count > QUEST_DEFAULTS.maxQuestions) stageError(s, `問題数（${count}）が多すぎます`);
    s.questions.forEach((d, i) => {
      for (const m of validateDefinition(d, `第${i + 1}問：`)) stageError(s, m);
      if (d?.mission === 'reverse' && world && world.grades.includes('elementary6')) stageError(s, `第${i + 1}問：リバースミッションは中学2年生以上のワールドだけで使えます`);
    });
  }
  for (const c of findCycles(stages)) {
    errors.push(`解放条件が循環しています：${c.join(' → ')}`);
    for (const id of c) invalidStageIds.add(id);
  }
  return { errors, invalidStageIds };
}
