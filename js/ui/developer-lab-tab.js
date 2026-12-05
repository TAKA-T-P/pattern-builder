/**
 * 開発者確認画面：確率実験室タブ（Ver. 0.8.0）。
 * - 実験ID・実験条件・基本結果（理論上の標本空間と確率）・分類ごとの理論値・観察対象の一覧
 * - シードを指定した大量実験（100〜100万回。100万回は分割して画面を止めない）と、度数・相対度数・理論値・差・最大の差・処理時間・
 *   履歴スナップショット数・データ整合性の検証、同じシードでの再現の確認
 * - 特殊な状態（0回・1回・すべて表・同じ目の連続・上限直前・差が大きい・観察対象が一度も出ない）を、通常の実験画面で開く
 *   （テスト用の結果は「開発者のテスト用データ」と表示し、通常の実験結果と区別する）
 * 確率実験室はもともと記録を保存しないので、ここでの確認も学習記録には一切影響しない。
 */
import { h, clearElement } from '../utils/helpers.js';
import { LAB_LIMITS } from '../lab/lab-config.js';
import { listExperiments } from '../lab/lab-registry.js';
import { createLabSession } from '../lab/lab-session.js';
import { distributionStats, formatPoints, formatRatio, targetStats } from '../lab/lab-stats.js';
import { targetIdOf, theoryForDistribution } from '../lab/lab-theory.js';
import { createRng } from '../utils/random.js';
import { newSeed, parseSeed } from '../developer/developer-generator.js';

const fracText = (p) => (p.denominator === 1 ? String(p.numerator) : `${p.numerator}/${p.denominator}`);

/** 実験条件の組み合わせ（コイン1〜3枚・サイコロ1〜2個） */
export function labConditions() {
  return listExperiments().flatMap((exp) => {
    const field = exp.configFields[0];
    return field.options.map((opt) => ({
      key: `${exp.id}|${opt.value}`, experiment: exp, config: { [field.id]: opt.value }, label: `${exp.name}（${opt.label}）`,
    }));
  });
}

/**
 * 大量実験の結果のデータ整合性（度数の合計・分類ごとの合計・履歴の順序と各時点の合計・履歴の点の数）。
 * @returns {string[]} 問題点（なければ空）
 */
export function checkLabIntegrity(session) {
  const problems = [];
  const sum = session.counts.reduce((a, b) => a + b, 0);
  if (sum !== session.totalTrials) problems.push(`基本結果の度数の合計 ${sum} が実験回数 ${session.totalTrials} と一致しない`);
  for (const d of session.distributions()) {
    const st = distributionStats(session, d.id);
    if (st.total !== session.totalTrials) problems.push(`分類「${d.label}」の度数の合計 ${st.total} が実験回数と一致しない`);
    for (const c of st.categories) if (c.relative !== null && (c.relative < 0 || c.relative > 1)) problems.push(`相対度数が範囲外：${c.label}`);
  }
  let prev = 0;
  for (const snap of session.sampler.snapshots) {
    if (snap.trials <= prev) problems.push(`履歴の実験回数の順序が正しくない（${prev} → ${snap.trials}）`);
    prev = snap.trials;
    const s = snap.counts.reduce((a, b) => a + b, 0);
    if (s !== snap.trials) problems.push(`履歴（${snap.trials}回）の度数の合計 ${s} が一致しない`);
  }
  if (session.sampler.size > session.sampler.maxSnapshots) problems.push(`履歴の点が上限 ${session.sampler.maxSnapshots} を超えた（${session.sampler.size}）`);
  if (session.totalTrials > session.maxTrials) problems.push('実験回数が上限を超えた');
  return problems;
}

/** 特殊な状態（開発者のテスト用データ） */
export const LAB_FIXTURES = Object.freeze([
  { id: 'zero', label: '実験回数0', labId: 'lab-coin', config: { coinCount: 1 }, prepare: () => {} },
  { id: 'one', label: '実験回数1', labId: 'lab-coin', config: { coinCount: 1 }, prepare: (s) => s.injectOutcomes([['H']]) },
  { id: 'all-heads', label: 'すべて表（50回）', labId: 'lab-coin', config: { coinCount: 1 }, prepare: (s) => s.injectOutcomes(Array.from({ length: 50 }, () => ['H'])) },
  { id: 'dice-streak', label: '6の目が10回連続', labId: 'lab-dice', config: { diceCount: 1 }, prepare: (s) => s.injectOutcomes(Array.from({ length: 10 }, () => [6])) },
  {
    id: 'near-limit',
    label: '上限の直前（999,500回）',
    labId: 'lab-dice',
    config: { diceCount: 2 },
    prepare: (s) => { s.run(LAB_LIMITS.maxTrials - 500); s.synthetic = true; },
  },
  {
    id: 'big-diff', label: '理論値との差が大きい（表90・裏10）', labId: 'lab-coin', config: { coinCount: 1 }, prepare: (s) => s.injectOutcomes([...Array(90).fill(['H']), ...Array(10).fill(['T'])]),
  },
  {
    id: 'never',
    label: '和が12が一度も出ない（200回）',
    labId: 'lab-dice',
    config: { diceCount: 2 },
    prepare: (s) => {
      const list = [];
      for (let i = 0; list.length < 200; i += 1) {
        const v = [1 + (i % 6), 1 + (Math.floor(i / 6) % 6)];
        if (v[0] + v[1] !== 12) list.push(v);
      }
      s.injectOutcomes(list);
      s.setObservation({ distributionId: 'sum', targetId: 'sum-eq:12' });
    },
  },
]);

export function initialLabDevState() {
  return {
    condition: 'lab-dice|2', seedMode: 'auto', seed: '', trials: 10000, running: false, progress: null, report: null, reproduce: null,
  };
}

/** シードを指定して大量実験を行い、結果をまとめる（分割して実行する） */
export async function runLabValidation({ experiment, config, seed, trials, onProgress, shouldStop }) {
  const session = createLabSession(experiment, { config, rng: createRng(seed), seed });
  const t0 = performance.now();
  await session.runChunked(trials, { onProgress, shouldStop });
  const ms = performance.now() - t0;
  const total = session.outcomes.length;
  const rows = session.outcomes.map((o, i) => {
    const relative = session.totalTrials ? session.counts[i] / session.totalTrials : null;
    return {
      label: o.label, count: session.counts[i], relative, theory: 1 / total, diffPoints: relative === null ? null : (relative - 1 / total) * 100,
    };
  });
  return {
    session,
    seed,
    trials: session.totalTrials,
    ms,
    rows,
    maxDiff: Math.max(0, ...rows.map((r) => Math.abs(r.diffPoints ?? 0))),
    snapshots: session.sampler.size,
    problems: checkLabIntegrity(session),
  };
}

function field(label, control) {
  return h('label', { class: 'dev-field' }, h('span', { class: 'dev-field__label' }, label), control);
}

function select(value, options, onChange, devField) {
  return h('select', { class: 'dev-select', dataset: { devField }, onChange: (e) => onChange(e.target.value) },
    options.map(([v, l]) => h('option', { value: String(v), selected: String(v) === String(value) }, l)));
}

export function renderLabTab(panel, m) {
  m.state.lab ??= initialLabDevState();
  const st = m.state.lab;
  const conditions = labConditions();
  const cond = conditions.find((c) => c.key === st.condition) ?? conditions[0];
  const exp = cond.experiment;
  const config = exp.normalizeConfig(cond.config);
  const probe = createLabSession(exp, { config, rng: createRng(1) });
  const rerender = () => { clearElement(panel); renderLabTab(panel, m); };

  // ---------------------------------------------------------------- 基本確認
  const dists = probe.distributions();
  const targets = exp.targets(config);
  const basic = h('section', { class: 'dev-card', dataset: { devSection: 'lab-basic' } },
    h('h2', {}, '確率実験室：基本確認'),
    field('実験条件', select(st.condition, conditions.map((c) => [c.key, c.label]), (v) => { st.condition = v; st.report = null; st.reproduce = null; rerender(); }, 'lab-condition')),
    h('p', {}, `実験ID：${exp.id}　条件：${JSON.stringify(config)}　基本結果：${probe.outcomes.length}通り（それぞれ 1/${probe.outcomes.length}。合計 1）`),
    h('p', { class: 'dev-muted' }, `標本空間：${probe.outcomes.map((o) => o.label).join('・')}`),
    h('details', {}, h('summary', {}, `分類ごとの理論値（${dists.length}種類）`),
      dists.map((d) => h('p', {}, h('strong', {}, `${d.label}：`), theoryForDistribution(probe.outcomes, d).map((c) => `${c.label}=${c.theory.count}通り(${fracText(c.theory)})`).join('　')))),
    h('details', {}, h('summary', {}, `観察対象（${targets.length}種類）`),
      h('ul', {}, targets.flatMap((t) => (t.param ? t.param.values.map((v) => targetIdOf(t, v.value)) : [t.id])).map((id) => {
        const ts = targetStats(probe, id);
        return h('li', { dataset: { devLabTarget: id } }, `${id}：${ts.target.label} … ${ts.theory.probability.count}/${probe.outcomes.length}通り＝${fracText(ts.theory.probability)}${ts.theory.complement ? `（反対の場合「${ts.theory.complement.label}」${ts.theory.complement.probability.count}通り）` : ''}`);
      }))),
    h('div', { class: 'dev-actions' },
      h('button', {
        type: 'button', class: 'btn btn--small btn--secondary', dataset: { action: 'dev-lab-open' }, onClick: () => m.ctx.startLab?.(exp.id, { config, onBack: () => m.showHome() }),
      }, '通常の実験画面で開く')));

  // ---------------------------------------------------------------- シード指定の大量実験
  const seedInput = h('input', {
    class: 'dev-input', type: 'text', inputmode: 'numeric', value: st.seed, placeholder: '0〜4294967295', disabled: st.seedMode !== 'manual', dataset: { devField: 'lab-seed' },
    onInput: (e) => { st.seed = e.target.value; },
  });
  const run = async () => {
    const seed = st.seedMode === 'manual' ? parseSeed(st.seed) : newSeed();
    if (seed === null) {
      m.toast('シードは 0〜4294967295 の整数で入力してください');
      return;
    }
    st.seed = String(seed);
    st.running = true;
    st.stop = false;
    st.progress = { done: 0, total: st.trials };
    rerender();
    st.report = await runLabValidation({
      experiment: exp,
      config,
      seed,
      trials: st.trials,
      onProgress: (done, total) => {
        st.progress = { done, total };
        const el = panel.querySelector('[data-dev-lab-progress]');
        if (el) el.textContent = `${done.toLocaleString('ja-JP')} / ${total.toLocaleString('ja-JP')} 回`;
      },
      shouldStop: () => st.stop,
    });
    st.running = false;
    if (panel.isConnected) rerender();
  };
  const reproduce = async () => {
    const seed = parseSeed(st.seed) ?? 12345;
    const n = Math.min(st.trials, 100000);
    const a = await runLabValidation({ experiment: exp, config, seed, trials: n });
    const b = await runLabValidation({ experiment: exp, config, seed, trials: n });
    st.reproduce = { seed, trials: n, same: a.session.counts.join(',') === b.session.counts.join(',') && a.session.lastOutcome?.key === b.session.lastOutcome?.key };
    rerender();
  };
  const r = st.report;
  const sim = h('section', { class: 'dev-card', dataset: { devSection: 'lab-sim' } },
    h('h2', {}, 'シードを指定した大量実験'),
    h('div', { class: 'dev-form' },
      field('シード', select(st.seedMode, [['auto', '自動'], ['manual', '手動']], (v) => { st.seedMode = v; rerender(); }, 'lab-seed-mode')),
      field('シードの値', seedInput),
      field('実験回数', select(st.trials, LAB_LIMITS.developerBatchSizes.map((n) => [n, `${n.toLocaleString('ja-JP')}回`]), (v) => { st.trials = Number(v); }, 'lab-trials'))),
    h('div', { class: 'dev-actions' },
      h('button', {
        type: 'button', class: 'btn btn--small btn--primary', disabled: st.running, dataset: { action: 'dev-lab-run' }, onClick: run,
      }, '実験する'),
      st.running ? h('button', {
        type: 'button', class: 'btn btn--small btn--secondary', dataset: { action: 'dev-lab-stop' }, onClick: () => { st.stop = true; },
      }, '中止') : null,
      h('button', {
        type: 'button', class: 'btn btn--small btn--secondary', disabled: st.running, dataset: { action: 'dev-lab-reproduce' }, onClick: reproduce,
      }, '同じシードで再現を確認')),
    st.running ? h('p', { dataset: { devLabProgress: '' } }, '実験中…') : null,
    st.reproduce ? h('p', { dataset: { devLabReproduce: st.reproduce.same ? 'ok' : 'ng' } },
      `シード ${st.reproduce.seed}・${st.reproduce.trials.toLocaleString('ja-JP')}回を2回：${st.reproduce.same ? '同じ結果（再現できた）' : '結果が異なる'}`) : null,
    r ? h('div', { dataset: { devLabReport: '' } },
      h('p', {}, `シード ${r.seed}　実験回数 ${r.trials.toLocaleString('ja-JP')}回　処理時間 ${r.ms.toFixed(0)}ms　履歴スナップショット ${r.snapshots}点　基本結果の最大の差 ${r.maxDiff.toFixed(2)}ポイント`),
      h('p', { dataset: { devLabIntegrity: r.problems.length ? 'ng' : 'ok' } }, r.problems.length ? `整合性の問題：${r.problems.join(' / ')}` : 'データ整合性：問題なし（度数の合計・分類ごとの合計・履歴の順序と合計・履歴の点の数）'),
      h('div', { class: 'dev-table-wrap' }, h('table', { class: 'dev-table' },
        h('thead', {}, h('tr', {}, ['基本結果', '度数', '相対度数', '理論上の確率', '差'].map((x) => h('th', {}, x)))),
        h('tbody', {}, r.rows.map((row) => h('tr', {},
          h('td', {}, row.label), h('td', {}, row.count.toLocaleString('ja-JP')), h('td', {}, formatRatio(row.relative, 'decimal')),
          h('td', {}, `1/${r.rows.length}`), h('td', {}, formatPoints(row.diffPoints)))))))) : null);

  // ---------------------------------------------------------------- 特殊な状態
  const fixtures = h('section', { class: 'dev-card', dataset: { devSection: 'lab-fixtures' } },
    h('h2', {}, '特殊な状態（開発者のテスト用データ）'),
    h('p', { class: 'dev-muted' }, '通常の実験画面で開きます。テスト用の結果は「開発者のテスト用データ」と表示し、通常の実験結果とは区別します（保存はしません）。'),
    h('div', { class: 'dev-actions' }, LAB_FIXTURES.map((f) => h('button', {
      type: 'button',
      class: 'btn btn--small btn--secondary',
      dataset: { action: `dev-lab-fixture-${f.id}` },
      onClick: () => m.ctx.startLab?.(f.labId, { config: f.config, seed: 1, prepare: f.prepare, onBack: () => m.showHome() }),
    }, f.label))));

  panel.append(basic, sim, fixtures);
}
