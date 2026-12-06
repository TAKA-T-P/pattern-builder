/**
 * 開発者確認画面：発展学習タブ（Ver. 0.9.0・第8-A段階）。
 * - チュートリアル確認：PC-01〜PC-08 のページ数・確認問題の検証・任意のページから開く
 * - 問題生成確認：学年・カテゴリ・難易度・解答方式・テンプレート・シード・問題数を指定して生成し、模範解答・許容する数式・
 *   正解値・シグネチャ・検証結果を表示する。生成した問題で通常の演習画面を開ける（もともと保存しない）
 * - 数式エンジン確認：数式（8C3、6!-5!*2、[3C2|7C2] など）から、トークン・AST・表示・値・展開式の入力枠・自動展開・約分・
 *   正規化キー・計算過程を表示する
 * - 判定ケース確認：judge-cases.js の固定ケース（立式・展開式の別判定、数値の偶然の一致、構文エラー 等）
 * - 一括検証：全テンプレート×難易度×シード（既定100）で生成し、問題データの検証・重複率・正解値の範囲を確かめる（画面を止めないよう分割）
 * - 入試チャレンジ（Ver. 0.9.1）：developer-exam-section.js（絞り込み・詳細・任意の小問から試す・全48問の検証）
 * 発展学習は記録を保存しないので、ここでの確認も学習記録には影響しない。
 */
import { h, clearElement } from '../utils/helpers.js';
import {
  ANSWER_MODES, PC_CATEGORIES, PC_DIFFICULTIES, categoriesForGrade,
} from '../advanced/advanced-config.js';
import { PC_TEMPLATES, eligibleTemplates } from '../advanced/generators/pc-template-registry.js';
import { generateByTemplate, generatePracticeSet } from '../advanced/generators/pc-generator.js';
import { buildQuestion, validateQuestion, expansionRequired } from '../advanced/advanced-question.js';
import { PC_LESSONS } from '../advanced/lessons/pc-lesson-registry.js';
import { tokensFromSpec } from '../advanced/expression/expression-schema.js';
import { parseTokens, collectFormulaNodes } from '../advanced/expression/expression-parser.js';
import { evaluateExpression } from '../advanced/expression/expression-evaluator.js';
import { canonicalKey } from '../advanced/expression/expression-normalizer.js';
import {
  autoExpansions, blankExpansion, expectedExpansion,
} from '../advanced/expression/expansion.js';
import { cancelFactors } from '../advanced/math/cancellation.js';
import { buildCalculation, calculationToText } from '../advanced/expression/calculation-steps.js';
import { astToText } from '../advanced/expression/expression-text.js';
import { fractionToString, bigintReplacer } from '../advanced/math/exact-fraction.js';
import { renderCalculation, renderExpressionLine } from './advanced/expression-view.js';
import { runAllJudgeCases } from '../advanced/validation/judge-cases.js';
import { newSeed, parseSeed } from '../developer/developer-generator.js';
import { initialExamState, renderExamSection } from './developer-exam-section.js';

const GRADES = [['elementary6', '小学6年生以上'], ['junior2', '中学2年生以上']];

function initialState() {
  return {
    grade: 'junior2',
    category: 'all',
    difficulty: '1',
    mode: 'jikkuri',
    template: 'auto',
    seedMode: 'auto',
    seed: '12345',
    count: '5',
    generated: null,
    expr: '8C3',
    bulkSeeds: '100',
    bulk: null,
    bulkRunning: false,
    judge: null,
  };
}

function field(label, control) {
  return h('label', { class: 'dev-field' }, h('span', { class: 'dev-field__label' }, label), control);
}
function select(value, options, onChange, devField) {
  return h('select', { class: 'dev-select', dataset: { devField }, onChange: (e) => onChange(e.target.value) },
    options.map(([v, l]) => h('option', { value: String(v), selected: String(v) === String(value) }, l)));
}
function button(label, action, onClick, variant = 'secondary', extra = {}) {
  return h('button', {
    type: 'button', class: `btn btn--small btn--${variant}`, dataset: { action }, onClick, ...extra,
  }, label);
}
const json = (v) => JSON.stringify(v, bigintReplacer, 2);

/** 確認問題（チュートリアル）の検証 */
export function lessonProblems(lesson) {
  const problems = [];
  if (lesson.pages.length < 4 || lesson.pages.length > 8) problems.push(`ページ数 ${lesson.pages.length}（4〜8）`);
  lesson.pages.forEach((p, pi) => (p.exercises ?? []).forEach((spec, qi) => {
    try {
      const q = buildQuestion({
        ...spec, id: `${lesson.id}-p${pi + 1}-q${qi + 1}`, templateId: `${lesson.id}-p${pi + 1}`, category: 'lesson', difficulty: 1,
      });
      for (const x of validateQuestion(q)) problems.push(`${pi + 1}ページ 問${qi + 1}：${x}`);
    } catch (e) {
      problems.push(`${pi + 1}ページ 問${qi + 1}：${e.message}`);
    }
  }));
  return problems;
}

/** 一括検証（全テンプレート×難易度×シード）。onProgress で進み具合を返す。分割して実行する */
export async function bulkValidate(seedCount, onProgress = () => {}) {
  const started = performance.now();
  const rows = [];
  const jobs = PC_TEMPLATES.flatMap((t) => t.difficulties.map((d) => ({ t, d })));
  for (let j = 0; j < jobs.length; j += 1) {
    const { t, d } = jobs[j];
    const signatures = new Set();
    const problems = [];
    let min = null;
    let max = null;
    for (let seed = 1; seed <= seedCount; seed += 1) {
      try {
        const q = generateByTemplate(t.id, d, seed);
        for (const p of validateQuestion(q)) problems.push(`seed ${seed}: ${p}`);
        signatures.add(q.signature);
        const v = Number(q.answer.value.includes('/') ? 0 : q.answer.value);
        if (!q.answer.value.includes('/')) { min = min === null ? v : Math.min(min, v); max = max === null ? v : Math.max(max, v); }
      } catch (e) {
        problems.push(`seed ${seed}: ${e.message}`);
      }
    }
    rows.push({
      templateId: t.id, name: t.name, category: t.category, difficulty: d, generated: seedCount, unique: signatures.size, problems, min, max,
    });
    onProgress(j + 1, jobs.length);
    // 画面を止めないよう、テンプレートごとに一度処理を返す
    await new Promise((r) => { setTimeout(r, 0); });
  }
  const problemCount = rows.reduce((a, r) => a + r.problems.length, 0);
  return {
    rows, problemCount, total: rows.reduce((a, r) => a + r.generated, 0), ms: Math.round(performance.now() - started), seedCount,
  };
}

export function renderAdvancedTab(panel, m) {
  m.state.advanced ??= initialState();
  const st = m.state.advanced;
  const rerender = () => { clearElement(panel); renderAdvancedTab(panel, m); };
  panel.append(
    lessonSection(m),
    generatorSection(m, st, rerender),
    engineSection(st, rerender),
    judgeSection(st, rerender),
    bulkSection(m, st, rerender),
    renderExamSection(m, (st.exam ??= initialExamState()), rerender),
  );
}

// ---------------------------------------------------------------- チュートリアル確認
function lessonSection(m) {
  return h('section', { class: 'dev-card', dataset: { devSection: 'adv-lessons' } },
    h('h2', {}, '発展学習：チュートリアル確認'),
    h('div', { class: 'dev-table-wrap' }, h('table', { class: 'dev-table' },
      h('thead', {}, h('tr', {}, ['ID', 'タイトル', '学年', 'ページ', '確認問題', '検証', '開く'].map((t) => h('th', {}, t)))),
      h('tbody', {}, PC_LESSONS.map((l) => {
        const problems = lessonProblems(l);
        const exercises = l.pages.reduce((a, p) => a + (p.exercises?.length ?? 0), 0);
        return h('tr', { dataset: { devAdvLesson: l.id } },
          h('td', {}, l.id),
          h('td', {}, l.title),
          h('td', {}, l.grades.length === 2 ? '両方' : '中2以上'),
          h('td', {}, String(l.pages.length)),
          h('td', {}, String(exercises)),
          h('td', { dataset: { devAdvLessonOk: String(!problems.length) } }, problems.length ? h('details', {}, h('summary', {}, `⚠ ${problems.length}件`), h('ul', {}, problems.map((p) => h('li', {}, p)))) : '✓'),
          h('td', {}, h('div', { class: 'dev-actions' }, l.pages.map((p, i) => button(String(i + 1), 'dev-adv-lesson-open', () => m.ctx.startPcLesson?.(l.id, { startPage: i }), 'secondary', { title: p.title, dataset: { action: 'dev-adv-lesson-open', lesson: l.id, page: String(i) } })))));
      }))),
    ));
}

// ---------------------------------------------------------------- 問題生成確認
function generatorSection(m, st, rerender) {
  const cats = categoriesForGrade(st.grade);
  const templates = eligibleTemplates({ grade: st.grade, difficulty: Number(st.difficulty), category: st.category === 'all' ? null : st.category });
  if (st.template !== 'auto' && !templates.some((t) => t.id === st.template)) st.template = 'auto';
  const seedInput = h('input', {
    class: 'dev-input', type: 'text', inputmode: 'numeric', value: st.seed, disabled: st.seedMode !== 'manual', dataset: { devField: 'adv-seed' },
    onInput: (e) => { st.seed = e.target.value; },
  });
  const generate = () => {
    const seed = st.seedMode === 'manual' ? parseSeed(st.seed) : newSeed();
    if (seed === null) { m.toast('シードは 0〜4294967295 の整数で入力してください'); return; }
    st.seed = String(seed);
    const count = Number(st.count);
    let questions;
    let message = null;
    if (st.template === 'auto') {
      const res = generatePracticeSet({
        grade: st.grade, difficulty: Number(st.difficulty), categories: st.category === 'all' ? 'all' : [st.category], questionCount: count, seed,
      });
      questions = res.questions;
      message = res.message;
    } else {
      questions = Array.from({ length: count }, (_, i) => generateByTemplate(st.template, Number(st.difficulty), seed + i));
    }
    st.generated = { seed, questions, message };
    rerender();
  };
  const g = st.generated;
  return h('section', { class: 'dev-card', dataset: { devSection: 'adv-generator' } },
    h('h2', {}, '発展学習：問題生成確認'),
    h('div', { class: 'dev-adv-filters' },
      field('学年', select(st.grade, GRADES, (v) => { st.grade = v; if (st.category !== 'all' && !categoriesForGrade(v).some((c) => c.id === st.category)) st.category = 'all'; rerender(); }, 'adv-grade')),
      field('カテゴリ', select(st.category, [['all', 'すべて'], ...cats.map((c) => [c.id, c.label])], (v) => { st.category = v; rerender(); }, 'adv-category')),
      field('難易度', select(st.difficulty, PC_DIFFICULTIES.map((d) => [d.id, `${d.label} ${d.name}`]), (v) => { st.difficulty = v; rerender(); }, 'adv-difficulty')),
      field('解答方式', select(st.mode, ANSWER_MODES.map((x) => [x.id, x.label]), (v) => { st.mode = v; }, 'adv-mode')),
      field('テンプレート', select(st.template, [['auto', '自動（演習と同じ選び方）'], ...templates.map((t) => [t.id, `${t.id}：${t.name}`])], (v) => { st.template = v; }, 'adv-template')),
      field('シード', select(st.seedMode, [['auto', '自動'], ['manual', '指定']], (v) => { st.seedMode = v; seedInput.disabled = v !== 'manual'; }, 'adv-seed-mode')),
      field('シード値', seedInput),
      field('問題数', select(st.count, [1, 3, 5, 10, 20].map((n) => [n, `${n}問`]), (v) => { st.count = v; }, 'adv-count'))),
    h('p', { class: 'dev-muted' }, `出題できるテンプレート：${templates.length}種類（全${PC_TEMPLATES.length}種類・カテゴリ${PC_CATEGORIES.length}種類）`),
    h('div', { class: 'dev-actions' },
      button('生成する', 'dev-adv-generate', generate, 'primary'),
      g?.questions.length ? button('この問題で演習を開く', 'dev-adv-play', () => m.ctx.startPcPractice?.(g.questions, {
        questionCount: g.questions.length, mode: st.mode, difficulty: Number(st.difficulty), categories: st.category === 'all' ? 'all' : [st.category],
      })) : null),
    g ? h('div', { dataset: { devAdvGenerated: String(g.questions.length) } },
      h('p', {}, `シード ${g.seed}：${g.questions.length}問${g.message ? `（${g.message}）` : ''}`),
      h('ol', { class: 'dev-adv-questions' }, g.questions.map((q) => {
        const problems = validateQuestion(q);
        return h('li', { dataset: { devAdvQuestion: q.templateId } },
          h('p', {}, h('strong', {}, `[${q.templateId}] `), q.question),
          h('p', { class: 'dev-muted' }, `模範解答：${q.expected}　許容：${q.accepted.join(' ／ ')}　正解値：${q.answer.value}${q.unit}　展開：${expansionRequired(q, st.mode) ? '必要' : '不要'}　必須：${q.requiredTypes.join('・') || 'なし'}`),
          h('p', { class: 'dev-muted' }, `シグネチャ：${q.signature}`),
          problems.length ? h('p', { class: 'dev-error' }, `⚠ ${problems.join('／')}`) : h('p', { class: 'dev-muted' }, '検証：問題なし'),
          h('details', {}, h('summary', {}, 'JSON'), h('pre', { class: 'dev-json' }, json(q))));
      }))) : null);
}

// ---------------------------------------------------------------- 数式エンジン確認
/** 数式（式の記法）を解析し、エンジンの各段階の結果を返す（テストからも使う） */
export function inspectExpression(spec) {
  const tokens = tokensFromSpec(spec, { idPrefix: 'dev-' });
  const parsed = parseTokens(tokens);
  if (!parsed.ok) return { ok: false, tokens, errors: parsed.errors };
  const ast = parsed.ast;
  const value = evaluateExpression(ast);
  const nodes = collectFormulaNodes(ast);
  const slots = nodes.map((n) => ({ node: n, blank: blankExpansion(n), expected: expectedExpansion(n.type, n.n, n.r) }));
  const cancellations = nodes.filter((n) => n.type === 'combination' && n.r > 0).map((n) => {
    const e = expectedExpansion(n.type, n.n, n.r);
    return { node: n, result: cancelFactors(e.numerator, e.denominator) };
  });
  const calc = buildCalculation(ast, { mode: 'jikkuri', expansions: autoExpansions(ast) });
  return {
    ok: true,
    tokens,
    ast,
    text: astToText(ast),
    value,
    slots,
    cancellations,
    canonical: canonicalKey(ast),
    canonicalOrdered: canonicalKey(ast, { symmetricCombination: false }),
    calc,
  };
}

function engineSection(st, rerender) {
  const input = h('input', {
    class: 'dev-input dev-input--wide', type: 'text', value: st.expr, dataset: { devField: 'adv-expr' }, onInput: (e) => { st.expr = e.target.value; },
    onKeydown: (e) => { if (e.key === 'Enter') rerender(); },
  });
  let out;
  try {
    const r = inspectExpression(st.expr.trim());
    if (!r.ok) {
      out = h('p', { class: 'dev-error', dataset: { devAdvExprOk: 'false' } }, `構文エラー：${r.errors.map((e) => `${e.code}（${e.message}）`).join('／')}`);
    } else {
      out = h('div', { dataset: { devAdvExprOk: 'true' } },
        h('p', {}, '表示：', renderExpressionLine(r.ast)),
        h('p', {}, `読み上げ：${r.text}　値：${r.value.ok ? fractionToString(r.value.value) : r.value.message}`),
        h('p', { class: 'dev-muted' }, `正規化キー：${r.canonical}`),
        r.canonical !== r.canonicalOrdered ? h('p', { class: 'dev-muted' }, `正規化キー（nCr ＝ nC(n−r) を使わない）：${r.canonicalOrdered}`) : null,
        h('p', {}, `展開式の入力枠：${r.slots.length ? r.slots.map((s) => `${s.node.type}(${s.node.n}${s.node.r != null ? `,${s.node.r}` : ''}) → 分子${s.blank.numerator.length}枠・分母${s.blank.denominator.length}枠${s.blank.special ? '（0個の特別な場合＝1）' : ''}　正しい展開：${s.expected.numerator.join('×') || '1'}${s.expected.denominator.length ? ` ／ ${s.expected.denominator.join('×')}` : ''}`).join('　｜　') : 'なし'}`),
        r.cancellations.length ? h('ul', {}, r.cancellations.map((c) => h('li', {}, `約分（${c.node.n}C${c.node.r}）：${c.result.steps.map((s) => `${s.numBefore}/${s.denBefore} ÷${s.divisor}`).join('、') || 'なし'} → ${c.result.value}`))) : null,
        r.calc.ok ? h('div', { class: 'dev-adv-calc' }, renderCalculation(r.calc)) : h('p', { class: 'dev-error' }, r.calc.message),
        r.calc.ok ? h('details', {}, h('summary', {}, '計算過程（文字）'), h('pre', { class: 'dev-json' }, calculationToText(r.calc))) : null,
        h('details', {}, h('summary', {}, 'トークン'), h('pre', { class: 'dev-json' }, json(r.tokens))),
        h('details', {}, h('summary', {}, 'AST'), h('pre', { class: 'dev-json' }, json(r.ast))));
    }
  } catch (e) {
    out = h('p', { class: 'dev-error' }, `エラー：${e.message}`);
  }
  return h('section', { class: 'dev-card', dataset: { devSection: 'adv-engine' } },
    h('h2', {}, '発展学習：数式エンジン確認'),
    h('p', { class: 'dev-muted' }, '記法：8C3・8P3・5!・整数・＋ − * /・( )・分数は [分子|分母]（例：6!-5!*2、[3C2|7C2]、1-[4C2|9C2]）'),
    h('div', { class: 'dev-adv-filters' }, field('数式', input), button('確認する', 'dev-adv-expr', rerender, 'primary')),
    out);
}

// ---------------------------------------------------------------- 判定ケース確認
function judgeSection(st, rerender) {
  const rows = st.judge;
  return h('section', { class: 'dev-card', dataset: { devSection: 'adv-judge' } },
    h('h2', {}, '発展学習：判定ケース確認'),
    h('div', { class: 'dev-actions' }, button('すべて判定する', 'dev-adv-judge', () => { st.judge = runAllJudgeCases(); rerender(); }, 'primary')),
    rows ? h('div', { class: 'dev-table-wrap' },
      h('p', { dataset: { devAdvJudgeOk: String(rows.every((r) => r.ok)) } }, `${rows.filter((r) => r.ok).length} / ${rows.length} 件が期待どおり`),
      h('table', { class: 'dev-table' },
        h('thead', {}, h('tr', {}, ['ID', 'ケース', '入力', '判定', '立式', '展開', 'メッセージ', '結果'].map((t) => h('th', {}, t)))),
        h('tbody', {}, rows.map((r) => h('tr', { dataset: { devAdvJudge: r.case.id } },
          h('td', {}, r.case.id),
          h('td', {}, r.case.label),
          h('td', {}, `${r.case.formula}（${r.case.mode === 'jikkuri' ? 'じっくり' : '立式'}）`),
          h('td', {}, r.verdict),
          h('td', {}, r.result.formula ? `${r.result.formula.correct ? '○' : '×'}${r.result.formula.code ? ` ${r.result.formula.code}` : ''}` : '—'),
          h('td', {}, r.result.expansion ? (r.result.expansion.correct ? '○' : '×') : '—'),
          h('td', {}, (r.result.messages ?? r.result.errors?.map((e) => e.message) ?? []).join(' ')),
          h('td', {}, r.ok ? '✓' : `⚠ ${r.problems.join('／')}`)))))) : null);
}

// ---------------------------------------------------------------- 一括検証
function bulkSection(m, st, rerender) {
  const run = async () => {
    if (st.bulkRunning) return;
    st.bulkRunning = true;
    st.bulk = null;
    rerender();
    const seeds = Math.max(1, Math.min(1000, Number(st.bulkSeeds) || 100));
    const report = await bulkValidate(seeds, (done, total) => {
      const p = document.querySelector('[data-dev-adv-progress]');
      if (p) p.textContent = `検証中… ${done} / ${total}`;
    });
    st.bulk = report;
    st.bulkRunning = false;
    if (panelAlive(m)) m.showHome();
  };
  const b = st.bulk;
  return h('section', { class: 'dev-card', dataset: { devSection: 'adv-bulk' } },
    h('h2', {}, '発展学習：一括検証'),
    h('div', { class: 'dev-adv-filters' },
      field('テンプレートごとのシード数', select(st.bulkSeeds, [[20, '20'], [100, '100'], [300, '300']], (v) => { st.bulkSeeds = v; }, 'adv-bulk-seeds')),
      button('一括検証する', 'dev-adv-bulk', run, 'primary', { disabled: st.bulkRunning })),
    st.bulkRunning ? h('p', { dataset: { devAdvProgress: '' } }, '検証中…') : null,
    b ? h('div', { dataset: { devAdvBulkProblems: String(b.problemCount) } },
      h('p', {}, `${b.rows.length}組（テンプレート×難易度）・${b.total.toLocaleString()}問を生成：問題点 ${b.problemCount}件（${b.ms} ms）`),
      h('div', { class: 'dev-table-wrap' }, h('table', { class: 'dev-table' },
        h('thead', {}, h('tr', {}, ['テンプレート', 'カテゴリ', '難易度', '生成', '異なる問題', '正解値の範囲', '問題点'].map((t) => h('th', {}, t)))),
        h('tbody', {}, b.rows.map((r) => h('tr', {},
          h('td', {}, r.templateId),
          h('td', {}, r.category),
          h('td', {}, '★'.repeat(r.difficulty)),
          h('td', {}, String(r.generated)),
          h('td', {}, `${r.unique}（${Math.round((r.unique / r.generated) * 100)}%）`),
          h('td', {}, r.min === null ? '確率（分数）' : `${r.min}〜${r.max}`),
          h('td', {}, r.problems.length ? h('details', {}, h('summary', {}, `⚠ ${r.problems.length}`), h('ul', {}, r.problems.slice(0, 20).map((p) => h('li', {}, p)))) : '✓'))))))) : null);
}

const panelAlive = (m) => m.screens.currentName === 'developer' && m.state.tab === 'advanced';
