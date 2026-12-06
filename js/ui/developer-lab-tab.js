/**
 * 開発者確認画面：確率実験室タブ（Ver. 0.8.0、全6実験・比較実験・特殊ケースの検証は Ver. 0.8.1、テーマ実験は Ver. 0.8.2）。
 * - 実験ID・実験条件・基本結果（理論上の標本空間と確率）・分類ごとの理論値・観察対象の一覧
 * - シードを指定した大量実験（100〜100万回。100万回は分割して画面を止めない）と、度数・相対度数・理論値・差・最大の差・処理時間・
 *   履歴スナップショット数・データ整合性の検証、同じシードでの再現の確認
 * - 特殊な状態（0回・1回・すべて表・同じ目の連続・上限直前・差が大きい・観察対象が一度も出ない）を、通常の実験画面で開く
 *   （テスト用の結果は「開発者のテスト用データ」と表示し、通常の実験結果と区別する）
 * - 比較実験（玉：戻す・戻さない、じゃんけん：2人・3人）をシード指定で実験し、左右の度数・相対度数・理論値・理論値の差・処理時間・
 *   履歴の点の数・整合性を確認する
 * - 特殊ケースの自動確認（戻さない玉の再出現・同時の組の重複・当たり0本・すべて当たり・3人のあいこ・ルーレットの重複 など）
 * - テーマ実験（Ver. 0.8.2）：テーマの一覧（実験・条件・観察対象・推奨回数・理論値・予想の選択肢・クイズの正解・関連レッスン）、
 *   全テーマの検証、途中の画面（疑問・予想／実験・観察／発見／理解確認／まとめ）からのプレビュー（テスト用データと表示）
 * 確率実験室はもともと記録を保存しないので、ここでの確認も学習記録には一切影響しない（自由実験の画面のセッションにも触れない）。
 */
import { h, clearElement } from '../utils/helpers.js';
import { LAB_LIMITS } from '../lab/lab-config.js';
import { listExperiments } from '../lab/lab-registry.js';
import { createLabSession } from '../lab/lab-session.js';
import { COMPARISON_TYPES, createComparison } from '../lab/comparison-session.js';
import { getExperiment } from '../lab/lab-registry.js';
import { distributionStats, formatPoints, formatRatio, targetStats } from '../lab/lab-stats.js';
import { targetIdOf, theoryForDistribution } from '../lab/lab-theory.js';
import { createRng } from '../utils/random.js';
import { newSeed, parseSeed } from '../developer/developer-generator.js';
import { THEMES, THEME_CHAPTERS, themeCode } from '../lab/themes/theme-data.js';
import { stepConfigs, themeTheory, validateThemes } from '../lab/themes/theme-validator.js';

const fracText = (p) => (p.denominator === 1 ? String(p.numerator) : `${p.numerator}/${p.denominator}`);

/** 実験条件の組み合わせ（コイン1〜4枚・サイコロ1〜3個は選択肢から、ほかの実験は devConfigs から） */
export function labConditions() {
  return listExperiments().flatMap((exp) => {
    if (exp.devConfigs) {
      return exp.devConfigs.map((d, i) => ({
        key: `${exp.id}|${i}`, experiment: exp, config: exp.normalizeConfig({ ...exp.defaultConfig, ...d.config }), label: `${exp.name}（${d.label}）`,
      }));
    }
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
  { id: 'lot-zero', label: 'くじ：当たり0本', labId: 'lab-lottery', config: { total: 5, wins: 0, people: 2 }, prepare: () => {} },
  { id: 'lot-all', label: 'くじ：すべて当たり（3人）', labId: 'lab-lottery', config: { total: 4, wins: 4, people: 3 }, prepare: () => {} },
  {
    id: 'janken-two-winners', label: 'じゃんけん3人：勝者2人（30回）', labId: 'lab-janken', config: { players: 3 }, prepare: (s) => s.injectOutcomes(Array.from({ length: 30 }, () => ['rock', 'rock', 'scissors'])),
  },
  {
    id: 'roulette-same', label: 'ルーレット：全区画が同じ色', labId: 'lab-roulette', config: { wheels: 1, kind: 'color', a: ['red', 'red', 'red', 'red'] }, prepare: () => {},
  },
  {
    id: 'ball-zero', label: '玉：理論値0の観察対象（赤1・白3、2個とも赤）', labId: 'lab-ball', config: {
      colorCount: 2, red: 1, white: 3, draws: 2, method: 'without',
    },
    prepare: (s) => s.setObservation({ distributionId: 'count-red', targetId: 'both:red' }),
  },
]);

export function initialLabDevState() {
  return {
    condition: 'lab-dice|2', seedMode: 'auto', seed: '', trials: 10000, running: false, progress: null, report: null, reproduce: null,
    cmpType: 'replacement', cmpTrials: 10000, cmpReport: null, checks: null,
  };
}

/**
 * 比較実験をシード指定で行い、左右の結果をまとめる（同じ回数ずつ。上限・整合性も確かめる）。
 * @returns {{ rows, trials, ms, snapshots: number[], problems: string[] }}
 */
export async function runComparisonValidation({
  typeId, baseConfig, seed, trials, chunk = 50000,
}) {
  const type = COMPARISON_TYPES[typeId];
  const experiment = getExperiment(type.labId);
  const cmp = createComparison(typeId, {
    experiment, baseConfig, rngs: [createRng(seed), createRng((seed + 0x9E3779B1) >>> 0)], seeds: [seed, (seed + 0x9E3779B1) >>> 0],
  });
  const t0 = performance.now();
  let done = 0;
  while (done < trials) {
    const { added } = cmp.run(Math.min(chunk, trials - done));
    if (!added) break;
    done += added;
    await new Promise((r) => { setTimeout(r, 0); });
  }
  const ms = performance.now() - t0;
  const rows = cmp.targetDefs().flatMap((d) => (d.param ? d.param.values.map((v) => `${d.id}:${v.value}`) : [d.id])).map((id) => {
    const [a, b] = cmp.sides.map((s) => targetStats(s, id));
    return {
      id, label: a.target.label, a, b, theoryDiff: (b.theory.probability.value - a.theory.probability.value) * 100,
    };
  });
  const problems = cmp.sides.flatMap((s, i) => checkLabIntegrity(s).map((p) => `実験${'AB'[i]}：${p}`));
  if (cmp.sides[0].totalTrials !== cmp.sides[1].totalTrials) problems.push('左右の実験回数が一致しない');
  return {
    type, rows, trials: cmp.totalTrials, ms, snapshots: cmp.sides.map((s) => s.sampler.size), problems, labels: cmp.labels, configs: cmp.sides.map((s) => s.config),
  };
}

const sessionOf = (labId, config, seed = 7) => {
  const exp = getExperiment(labId);
  return createLabSession(exp, { config: exp.normalizeConfig({ ...exp.defaultConfig, ...config }), rng: createRng(seed), seed });
};
const prob = (s, id) => targetStats(s, id).theory.probability;
const hitsOf = (s, id) => targetStats(s, id).hits;

/**
 * 特殊ケースの自動確認（数学的な性質・抽選の性質）。
 * @param {number} trials それぞれの確認で行う実験回数
 * @returns {{ id, label, ok, detail }[]}
 */
export function runLabSpecialChecks(trials = 20000) {
  const out = [];
  const add = (id, label, ok, detail) => out.push({
    id, label, ok: Boolean(ok), detail,
  });
  {
    const s = sessionOf('lab-ball', { red: 3, white: 2, draws: 2, method: 'without' });
    s.run(trials);
    const repeated = s.outcomes.some((o, i) => o.values[0] === o.values[1] && s.counts[i] > 0) || s.outcomes.some((o) => o.values[0] === o.values[1]);
    add('ball-without', '玉を戻さないとき、同じ玉が再び出ない', !repeated && s.outcomes.length === 20, `基本結果${s.outcomes.length}通り、同じ玉の組 0通り`);
  }
  {
    const s = sessionOf('lab-ball', { red: 3, white: 2, draws: 2, method: 'with' });
    s.run(trials);
    const same = s.outcomes.reduce((n, o, i) => n + (o.values[0] === o.values[1] ? s.counts[i] : 0), 0);
    add('ball-with', '玉を戻すとき、同じ玉が再び出ることがある', same > 0 && s.outcomes.length === 25, `同じ玉を2回取り出した回数 ${same}回`);
  }
  {
    const s = sessionOf('lab-ball', { red: 3, white: 2, draws: 2, method: 'simultaneous' });
    s.run(trials);
    const keys = new Set(s.outcomes.map((o) => [...o.values].sort().join(',')));
    add('ball-simult', '同時に取り出した組に重複がない（AB と BA は同じ結果）', keys.size === s.outcomes.length && s.outcomes.length === 10, `基本結果${s.outcomes.length}通り`);
  }
  {
    const s = sessionOf('lab-ball', { red: 1, white: 3, draws: 2, method: 'without' });
    s.run(trials);
    add('ball-zero', '確率0の結果（赤1個で2個とも赤）が起こらない', prob(s, 'both:red').numerator === 0 && hitsOf(s, 'both:red') === 0, `理論値0、実験${hitsOf(s, 'both:red')}回`);
  }
  {
    const s = sessionOf('lab-lottery', { total: 5, wins: 0, people: 2 });
    s.run(trials);
    add('lot-zero', '当たり0本のくじ：誰も当たらない', hitsOf(s, 'some-win') === 0 && prob(s, 'none-win').denominator === 1 && prob(s, 'none-win').numerator === 1, `少なくとも1人が当たる：${hitsOf(s, 'some-win')}回`);
  }
  {
    const s = sessionOf('lab-lottery', { total: 4, wins: 4, people: 3 });
    s.run(trials);
    add('lot-all', 'すべて当たりのくじ：全員が当たる（確率1）', hitsOf(s, 'all-win') === s.totalTrials, `全員が当たる：${hitsOf(s, 'all-win')}／${s.totalTrials}回`);
  }
  {
    const s = sessionOf('lab-lottery', { total: 5, wins: 2, people: 2 });
    s.run(trials);
    const ok = s.outcomes.every((o) => o.values[0] !== o.values[1]);
    add('lot-remove', 'くじを引いた後は残りのくじから引く（同じくじを2人が引かない）', ok, `基本結果${s.outcomes.length}通り（5×4）`);
  }
  {
    const s = sessionOf('lab-janken', { players: 3 });
    const count = (id) => prob(s, id).numerator * (27 / prob(s, id).denominator);
    add('janken3', '3人のじゃんけん：全員同じ3・全員異なる6・あいこ9・勝者2人9（通り）',
      count('all-same') === 3 && count('all-diff') === 6 && count('draw') === 9 && count('two-winners') === 9,
      `全員同じ${count('all-same')}・全員異なる${count('all-diff')}・あいこ${count('draw')}・勝者2人${count('two-winners')}`);
  }
  {
    const s = sessionOf('lab-roulette', { wheels: 1, kind: 'color', a: ['red', 'red', 'red', 'red'] });
    s.run(trials);
    add('roulette-same', 'ルーレットの全区画が同じ色：その色が出る確率1', hitsOf(s, 'color-eq:red') === s.totalTrials && prob(s, 'color-eq:red').numerator === 1 && prob(s, 'color-eq:red').denominator === 1, `赤：${hitsOf(s, 'color-eq:red')}／${s.totalTrials}回`);
  }
  {
    const s = sessionOf('lab-roulette', {
      wheels: 2, kind: 'number', a: [1, 1, 2, 3], b: [2, 2, 2],
    });
    const pairs = s.outcomes.filter((o) => o.values[0] === 'a1' || o.values[0] === 'a2').length;
    add('roulette-dup', '重複する数字を区画ごとに数える（A「1」2区画 × B「2」3区画 ＝ 6通り）', pairs === 6 && s.outcomes.length === 12, `数字の組(1,2)の基本結果 ${pairs}通り`);
  }
  {
    const s = sessionOf('lab-coin', { coinCount: 1 });
    s.run(LAB_LIMITS.maxTrials - 5);
    const r = s.run(100);
    add('limit', '実験回数の上限に達すると、それ以上は実験しない', r.added === 5 && s.remaining === 0 && s.run(1).added === 0, `最後の実験で追加 ${r.added}回`);
  }
  return out;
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
  const config = exp.normalizeConfig({ ...exp.defaultConfig, ...cond.config });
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
      onClick: () => m.ctx.startLab?.(f.labId, { config: { ...getExperiment(f.labId).defaultConfig, ...f.config }, seed: 1, prepare: f.prepare, onBack: () => m.showHome() }),
    }, f.label))));

  // ---------------------------------------------------------------- 比較実験の検証
  const cr = st.cmpReport;
  const cmpCard = h('section', { class: 'dev-card', dataset: { devSection: 'lab-compare' } },
    h('h2', {}, '比較実験の検証'),
    h('div', { class: 'dev-form' },
      field('比較', select(st.cmpType, Object.values(COMPARISON_TYPES).map((c) => [c.id, `${c.title}（${getExperiment(c.labId).name}）`]), (v) => { st.cmpType = v; st.cmpReport = null; rerender(); }, 'lab-cmp-type')),
      field('実験回数（各側）', select(st.cmpTrials, LAB_LIMITS.developerBatchSizes.map((n) => [n, `${n.toLocaleString('ja-JP')}回`]), (v) => { st.cmpTrials = Number(v); }, 'lab-cmp-trials'))),
    h('div', { class: 'dev-actions' },
      h('button', {
        type: 'button',
        class: 'btn btn--small btn--primary',
        disabled: st.running,
        dataset: { action: 'dev-lab-cmp-run' },
        onClick: async () => {
          const seed = parseSeed(st.seed) ?? newSeed();
          st.running = true;
          rerender();
          const type = COMPARISON_TYPES[st.cmpType];
          const base = type.labId === 'lab-ball' ? {
            colorCount: 2, red: 3, white: 2, blue: 1, draws: 2, method: 'with',
          } : { players: 2 };
          st.cmpReport = await runComparisonValidation({
            typeId: st.cmpType, baseConfig: base, seed, trials: st.cmpTrials,
          });
          st.cmpReport.seed = seed;
          st.running = false;
          if (panel.isConnected) rerender();
        },
      }, '両方の実験をする'),
      h('button', {
        type: 'button',
        class: 'btn btn--small btn--secondary',
        disabled: st.running,
        dataset: { action: 'dev-lab-cmp-open' },
        onClick: () => m.ctx.startLab?.(COMPARISON_TYPES[st.cmpType].labId, {
          preset: { mode: 'comparison', comparisonType: st.cmpType }, onBack: () => m.showHome(),
        }),
      }, '通常の比較画面で開く')),
    cr ? h('div', { dataset: { devLabCmpReport: '' } },
      h('p', {}, `シード ${cr.seed}　${cr.labels.join('・')}　各${cr.trials.toLocaleString('ja-JP')}回　処理時間 ${cr.ms.toFixed(0)}ms　履歴 ${cr.snapshots.join('・')}点`),
      h('p', { class: 'dev-muted' }, `実験A：${JSON.stringify(cr.configs[0])}　実験B：${JSON.stringify(cr.configs[1])}`),
      h('p', { dataset: { devLabCmpIntegrity: cr.problems.length ? 'ng' : 'ok' } }, cr.problems.length ? `整合性の問題：${cr.problems.join(' / ')}` : 'データ整合性：問題なし（左右の実験回数・度数の合計・履歴）'),
      h('div', { class: 'dev-table-wrap' }, h('table', { class: 'dev-table' },
        h('thead', {}, h('tr', {}, ['観察対象', 'A 度数', 'A 相対度数', 'A 理論値', 'B 度数', 'B 相対度数', 'B 理論値', '理論値の差（B−A）'].map((x) => h('th', {}, x)))),
        h('tbody', {}, cr.rows.map((r) => h('tr', {},
          h('td', {}, r.label),
          h('td', {}, r.a.hits.toLocaleString('ja-JP')), h('td', {}, formatRatio(r.a.relative, 'decimal')), h('td', {}, fracText(r.a.theory.probability)),
          h('td', {}, r.b.hits.toLocaleString('ja-JP')), h('td', {}, formatRatio(r.b.relative, 'decimal')), h('td', {}, fracText(r.b.theory.probability)),
          h('td', {}, formatPoints(r.theoryDiff)))))))) : null);

  // ---------------------------------------------------------------- 特殊ケースの自動確認
  const checks = h('section', { class: 'dev-card', dataset: { devSection: 'lab-checks' } },
    h('h2', {}, '特殊ケースの確認'),
    h('div', { class: 'dev-actions' }, h('button', {
      type: 'button', class: 'btn btn--small btn--primary', dataset: { action: 'dev-lab-checks' }, onClick: () => { st.checks = runLabSpecialChecks(); rerender(); },
    }, 'すべて確認する')),
    st.checks ? h('ul', { dataset: { devLabChecks: st.checks.every((c) => c.ok) ? 'ok' : 'ng' } }, st.checks.map((c) => h('li', { dataset: { devLabCheck: c.id } },
      `${c.ok ? '✔' : '✖'} ${c.label}（${c.detail}）`))) : null);

  panel.append(basic, sim, cmpCard, checks, fixtures, renderThemeSection(m, st, rerender));
}

const THEME_PREVIEWS = [['intro', '疑問・予想'], ['experiment', '実験・観察'], ['discovery', '発見'], ['quiz', '理解確認'], ['complete', 'まとめ']];

/** テーマ実験の確認（一覧・全テーマの検証・プレビュー）。記録には何も保存しない */
function renderThemeSection(m, st, rerender) {
  st.themeId ??= THEMES[0].id;
  const theme = THEMES.find((t) => t.id === st.themeId) ?? THEMES[0];
  const chapter = THEME_CHAPTERS.find((c) => c.id === theme.chapterId);
  const result = st.themeCheck;
  return h('section', { class: 'dev-card', dataset: { devSection: 'lab-themes' } },
    h('h2', {}, `確率実験室：テーマ実験（${THEMES.length}テーマ）`),
    h('div', { class: 'dev-actions' }, h('button', {
      type: 'button', class: 'btn btn--small btn--primary', dataset: { action: 'dev-lab-theme-validate' },
      onClick: () => { st.themeCheck = validateThemes({ lessonIds: m.ctx.lessonIds?.() }); rerender(); },
    }, '全テーマを検証')),
    result ? h('p', { dataset: { devThemeValidate: result.errors.length ? 'ng' : 'ok' } },
      result.errors.length
        ? `✖ ${result.errors.length}件の問題：${result.errors.map((e) => `${e.themeId ?? '-'} ${e.message}`).join(' / ')}`
        : `✔ ${result.checked}テーマ・理論値 ${result.theoryChecks}件を確認しました（問題なし）`) : null,
    h('details', {}, h('summary', {}, 'テーマの一覧'),
      h('div', { class: 'dev-table-wrap' }, h('table', { class: 'dev-table', dataset: { devThemeTable: '' } },
        h('thead', {}, h('tr', {}, ['テーマ', 'チャプター', '実験・条件', '観察対象・理論値', '推奨回数', '予想の選択肢', 'クイズの正解', '関連レッスン'].map((x) => h('th', {}, x)))),
        h('tbody', {}, THEMES.map((t) => h('tr', { dataset: { devTheme: t.id } },
          h('td', {}, `${themeCode(t)} ${t.title}（${t.id}）`),
          h('td', {}, t.chapterId),
          h('td', {}, t.experiments.map((d) => {
            const { preset, configs } = stepConfigs(d);
            return `${d.label ? `${d.label}：` : ''}${preset?.labId}${preset?.mode === 'comparison' ? `［比較 ${preset.comparisonType}］` : ''} ${configs.map((c) => JSON.stringify(c)).join(' / ')}`;
          }).join('　')),
          h('td', {}, (t.checks ?? []).map((c) => {
            const p = themeTheory(t.experiments[c.step], c.targetId, c.side);
            return `${c.targetId}${c.side !== undefined ? `（${'AB'[c.side]}）` : ''}=${p ? fracText(p) : '？'}`;
          }).join('　')),
          h('td', {}, t.experiments.map((d) => d.recommended.join('→')).join(' / ')),
          h('td', {}, t.prediction.options.map((o) => o.label).join(' / ')),
          h('td', {}, t.quiz.map((q) => q.options.find((o) => o.id === q.answer)?.label).join(' / ')),
          h('td', {}, t.relatedLessonIds.join(', ')))))))),
    field('プレビューするテーマ', select(st.themeId, THEMES.map((t) => [t.id, `${themeCode(t)} ${t.title}`]), (v) => { st.themeId = v; rerender(); }, 'lab-theme')),
    h('p', { class: 'dev-muted' }, `${chapter?.title ?? ''}　使う実験：${theme.labName}　発見・理解確認・まとめは、各条件に100回ずつの開発者のテスト用データを入れて開きます（シード 1。保存しません）。`),
    h('div', { class: 'dev-actions' }, THEME_PREVIEWS.map(([phase, label]) => h('button', {
      type: 'button', class: 'btn btn--small btn--secondary', dataset: { action: `dev-lab-theme-${phase}` },
      onClick: () => m.ctx.startTheme?.(theme.id, { developer: { phase }, seed: 1, onExit: () => m.showHome() }),
    }, `${label}から確認`))));
}
