/**
 * 第7-B段階：比較実験の共通基盤・外部の設定データ（テーマ実験の準備）・特殊ケースの確認。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createComparison, comparisonTypesFor } from '../js/lab/comparison-session.js';
import { normalizeLabPreset, applyPresetToSession } from '../js/lab/lab-preset.js';
import { getExperiment } from '../js/lab/lab-registry.js';
import { createLabSession } from '../js/lab/lab-session.js';
import { createRng } from '../js/utils/random.js';
import { runLabSpecialChecks } from '../js/ui/developer-lab-tab.js';
import { LAB_LIMITS } from '../js/lab/lab-config.js';

const ball = getExperiment('lab-ball');
const janken = getExperiment('lab-janken');
const make = (typeId, experiment, baseConfig, targetId) => createComparison(typeId, {
  experiment, baseConfig, rngs: [createRng(1), createRng(2)], targetId,
});
const frac = (st) => `${st.theory.probability.numerator}/${st.theory.probability.denominator}`;

test('玉：戻す・戻さないの比較（共通の袋・2個取り出す・理論値は条件から計算）', () => {
  const c = make('replacement', ball, { red: 3, white: 2, draws: 1 }, 'both:red');
  assert.deepEqual(c.sides.map((s) => [s.config.draws, s.config.method]), [[2, 'with'], [2, 'without']]);
  assert.deepEqual(c.stats().map(frac), ['9/25', '3/10']);
  assert.ok(c.setTarget('same'));
  assert.deepEqual(c.stats().map(frac), ['13/25', '2/5']);
  assert.ok(c.setTarget('some:red'));
  assert.deepEqual(c.stats().map(frac), ['21/25', '9/10']);
});

test('両方1000回で各側1000回ずつ増え、左右の度数・履歴は混ざらない', () => {
  const c = make('replacement', ball, { red: 3, white: 2 }, 'same');
  c.run(1000);
  assert.deepEqual(c.sides.map((s) => s.totalTrials), [1000, 1000]);
  assert.notDeepEqual(c.sides[0].counts.length, c.sides[1].counts.length, '標本空間が別（25通りと20通り）');
  assert.notEqual(c.sides[0].sampler, c.sides[1].sampler);
  c.sides.forEach((s) => assert.equal(s.counts.reduce((a, b) => a + b, 0), 1000));
});

test('上限：少ない方の残りに合わせ、左右の実験回数に差が出ない', () => {
  const c = make('players', janken, { players: 2 }, 'draw');
  c.sides[0].run(LAB_LIMITS.maxTrials - 3);
  c.sides[1].run(LAB_LIMITS.maxTrials - 3);
  const r = c.run(1000);
  assert.equal(r.added, 3);
  assert.equal(c.remaining, 0);
  assert.equal(c.run(1).added, 0);
});

test('じゃんけん：2人・3人の比較は共通して意味のある条件だけ。あいこはどちらも1/3', () => {
  const c = make('players', janken, { players: 2 });
  assert.deepEqual(c.targetDefs().map((d) => d.id), ['draw', 'decided', 'a-win']);
  assert.deepEqual(c.stats().map(frac), ['1/3', '1/3']);
  assert.ok(!c.setTarget('all-same'));
});

test('共通条件の変更は両方に反映してリセット。予想は最初の実験の前だけ', () => {
  const c = make('replacement', ball, { red: 3, white: 2 });
  assert.ok(c.setPrediction('B'));
  c.run(10);
  assert.ok(!c.setPrediction('A'));
  assert.deepEqual(c.applyCommon({ red: 2 }), []);
  assert.deepEqual(c.sides.map((s) => [s.config.red, s.totalTrials]), [[2, 0], [2, 0]]);
  assert.ok(c.applyCommon({ red: 5 }).length, '合計6個をこえる条件は受け付けない');
});

test('理論値の表示は外から共有できる（自由実験の画面と同じ設定）', () => {
  const shared = { v: false };
  const c = createComparison('players', {
    experiment: janken, baseConfig: { players: 2 }, rngs: [createRng(1), createRng(2)], theory: { get: () => shared.v, set: (v) => { shared.v = v; } },
  });
  c.showTheory = true;
  assert.equal(shared.v, true);
});

test('比較の種類：玉とじゃんけんだけ（くじの順番は同じ実験の中の条件別比較）', () => {
  assert.deepEqual(comparisonTypesFor('lab-ball').map((t) => t.id), ['replacement']);
  assert.deepEqual(comparisonTypesFor('lab-janken').map((t) => t.id), ['players']);
  assert.deepEqual(comparisonTypesFor('lab-lottery'), []);
});

test('外部の設定データ（第7-C段階のテーマ実験）から初期化できる', () => {
  const { preset, errors } = normalizeLabPreset({
    labId: 'lab-ball', mode: 'comparison', comparisonType: 'replacement', config: { red: 3, white: 2, draws: 2 }, targetId: 'both:red', showTheory: false,
  });
  assert.deepEqual(errors, []);
  assert.equal(preset.mode, 'comparison');
  assert.ok(normalizeLabPreset({ labId: 'lab-coin', mode: 'comparison', comparisonType: 'replacement' }).errors.length);
  assert.ok(normalizeLabPreset({ labId: 'lab-ball', config: { red: 9 } }).errors.length);
  const free = normalizeLabPreset({
    labId: 'lab-lottery', config: { total: 5, wins: 2, people: 2 }, distributionId: 'pattern', targetId: 'person-win:1', showTheory: true,
  }).preset;
  const s = createLabSession(getExperiment('lab-lottery'), { config: free.config, rng: createRng(1) });
  assert.ok(applyPresetToSession(s, free));
  assert.deepEqual([s.observation.distributionId, s.observation.targetId, s.showTheory], ['pattern', 'person-win:1', true]);
});

test('特殊ケースの確認（開発者確認画面と同じ処理）がすべて成功する', () => {
  const checks = runLabSpecialChecks(4000);
  assert.ok(checks.length >= 10);
  for (const c of checks) assert.ok(c.ok, `${c.label}：${c.detail}`);
});
