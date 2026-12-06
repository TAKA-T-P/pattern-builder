/**
 * 確率実験室：比較実験の画面（第7-B段階 Ver. 0.8.1。テーマ実験の中で使うための設定は Ver. 0.8.2）。
 *
 * 条件の異なる2つの実験（実験A・実験B）を左右（スマートフォン縦向きでは上下）に並べ、同じ回数ずつ実験して比べる。
 * - 玉：戻す・戻さない（袋の中身は共通。取り出す個数は2個）
 * - じゃんけん：2人・3人（あいこ・勝負がつく・Aさんが勝つ）
 * 実験A・Bのセッションは独立（乱数・度数・履歴を共有しない）。自由実験の結果とは混ぜない。
 * 理論値の表示は自由実験の画面と共有する。予想は「どちらの確率が高いか」（外れても減点しない）。
 * 配色：実験A＝青、実験B＝緑（理論値は同じ色の点線）。凡例と名前を付け、色だけで区別しない。
 */
import { h, clearElement } from '../utils/helpers.js';
import { sfx, soundManager } from '../audio/sound-manager.js';
import { createRng, randomSeed } from '../utils/random.js';
import { LAB_LIMITS, LAB_TIMING } from '../lab/lab-config.js';
import { createComparison } from '../lab/comparison-session.js';
import { targetIdOf } from '../lab/lab-theory.js';
import {
  formatPoints, formatRatio, lineSeries, targetStats, trialComment,
} from '../lab/lab-stats.js';
import {
  batchPlan, graphDuration, graphPrefs, replayFrameMs, replayFrames, sessionAt,
} from '../lab/lab-replay.js';
import { nextVisualState, renderVisual } from '../lab/visuals/index.js';
import {
  SERIES_COLORS, renderBarChart, renderLineChart, renderSeriesLegend,
} from './lab-charts.js';
import { configSummary, notify, planConfigChange, renderConfigFields } from './lab-config-fields.js';
import { openTheoryView } from './lab-theory-view.js';
import { renderFraction, mathifyText } from './fraction-view.js';
import { renderSoundToggle } from './sound-toggle.js';

const num = (n) => n.toLocaleString('ja-JP');
const frac = (p) => renderFraction({ numerator: p.numerator, denominator: p.denominator }, { size: 'sm', integerWhenWhole: true });
const KEYS = ['A', 'B'];

function reducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function defaultRngFactory() {
  const seed = randomSeed();
  return { seed, rng: createRng(seed) };
}

/** 「戻す」→「戻す場合」、「2人」→「2人の場合」（数を表す語のあとは「の」を入れる） */
const caseOf = (label) => (/[0-9０-９][人個本台回枚]$/.test(label) ? `${label}の場合` : `${label}場合`);

export class LabComparisonScreen {
  /**
   * @param {HTMLElement} container
   * @param {object} o { screens, typeId, experiment, baseConfig, targetId, rngFactory, theory: { get, set }, onExit, onHelp,
   *   comparison（Ver. 0.8.2：作成済みの比較セッションを使う。テーマ実験）,
   *   theme（Ver. 0.8.2）: { slot, onUpdate(), onBackRequest(), backLabel, lockConfig, hidePrediction, keepSession } }
   */
  constructor(container, o) {
    this.container = container;
    this.o = o;
    this.screens = o.screens;
    this.exp = o.experiment;
    this.theme = o.theme ?? null;
    if (o.comparison) {
      this.cmp = o.comparison;
    } else {
      const make = o.rngFactory ?? defaultRngFactory;
      const r = [make(), make()];
      this.cmp = createComparison(o.typeId, {
        experiment: o.experiment, baseConfig: o.baseConfig, rngs: r.map((x) => x.rng), seeds: r.map((x) => x.seed), targetId: o.targetId, theory: o.theory,
      });
    }
    this.ui = {
      tab: 'bar', format: 'percent', phase: 'idle', visual: [null, null], zoomChart: 'bar',
    };
    this.timers = new Set();
    this.zoomRender = null;
    this.mount();
    this.refresh();
  }

  get type() {
    return this.cmp.type;
  }

  get busy() {
    return this.cmp.busy;
  }

  mount() {
    this.settingsEl = h('section', { class: 'lab-panel lab-settings', 'aria-label': '比較の設定' });
    this.sidesEl = h('section', { class: 'lab-panel lab-cmp__sides', 'aria-label': '2つの実験' });
    this.resultsEl = h('section', { class: 'lab-panel lab-results', 'aria-label': '比較のグラフ' });
    this.theoryEl = h('section', { class: 'lab-panel lab-theory-panel', 'aria-label': '理論・発見' });
    this.root = h('div', { class: `lab lab-play lab-cmp lab-theme--${this.exp.id.replace('lab-', '')}`, dataset: { labComparison: this.type.id } },
      h('header', { class: 'topbar lab-topbar' },
        h('button', {
          type: 'button', class: 'btn btn--ghost btn--icon topbar__back', onClick: () => this.back(), 'aria-label': this.theme ? 'テーマ実験を終了する' : '自由実験へ戻る', dataset: { action: 'back', labCompareBack: '', sfx: 'cancel' },
        }, this.theme?.backLabel ?? '‹ 自由実験へ'),
        h('h1', { class: 'topbar__title lab-topbar__title' }, `⚖ ${this.type.title}`),
        h('div', { class: 'lab-topbar__tools' },
          renderSoundToggle('lab-topbar__sound'),
          h('button', {
            type: 'button', class: 'btn btn--ghost btn--icon', 'aria-label': 'あそびかた', title: 'あそびかた', onClick: () => this.o.onHelp?.(), dataset: { action: 'lab-help' },
          }, '？'))),
      this.theme?.slot ?? null,
      h('p', { class: 'lab-play__intro' }, `${caseOf(this.labels[0])}と${caseOf(this.labels[1])}で、同じ回数ずつ実験して比べよう。2つの実験の結果は別々に数えます。`),
      h('div', { class: 'lab-play__grid lab-cmp__grid' },
        h('div', { class: 'lab-play__left' }, this.sidesEl, this.settingsEl),
        h('div', { class: 'lab-play__right' }, this.resultsEl, this.theoryEl)));
    this.container.append(this.root);
  }

  get labels() {
    return this.cmp.labels;
  }

  /** グラフ・集計に使う実験A・B（1回目からの変化の再生中は、その時点の結果。Ver. 0.8.3） */
  viewSides() {
    const frames = this.ui.frames;
    return frames ? this.cmp.sides.map((s, i) => sessionAt(s, frames[i])) : this.cmp.sides;
  }

  statsNow() {
    return this.viewSides().map((v) => targetStats(v, this.cmp.targetId));
  }

  sideName(i) {
    return `実験${KEYS[i]}（${this.labels[i]}）`;
  }

  refresh() {
    if (this.cmp.disposed) return;
    this.renderSettings();
    this.renderSides();
    this.renderResults();
    this.renderTheory();
    mathifyText(this.root);
    this.zoomRender?.();
    this.theme?.onUpdate?.();
  }

  // ---------------------------------------------------------------- 設定（共通条件・観察対象・予想）
  renderSettings() {
    const el = this.settingsEl;
    const open = el.querySelector('details.lab-predict')?.open ?? false;
    clearElement(el);
    const cmp = this.cmp;
    el.append(h('h2', { class: 'lab-panel__title' }, '比べる条件'));
    if (this.theme?.lockConfig) {
      el.append(h('div', { class: 'lab-field lab-locked', dataset: { labLocked: '' } },
        h('span', { class: 'lab-field__label' }, '実験条件（このテーマでは固定）'),
        h('p', { class: 'lab-locked__value' }, `🔒 ${this.labels.map((l, i) => `実験${KEYS[i]}：${configSummary(this.exp, cmp.sides[i].config)}`).join('　')}`)));
    } else if (this.type.commonFields.length) {
      el.append(h('p', { class: 'lab-field__label' }, '共通の条件（両方の実験に反映）'),
        ...renderConfigFields({
          experiment: this.exp, config: cmp.sides[0].config, busy: this.busy, only: this.type.commonFields, onChange: (patch) => this.changeCommon(patch),
        }));
    }
    const defs = cmp.targetDefs();
    const [baseId, raw] = cmp.targetId.split(':');
    const current = defs.find((d) => d.id === baseId);
    const select = h('select', {
      class: 'lab-select-input', 'aria-label': '比べる条件', dataset: { labCompareTarget: '' },
      onChange: (e) => {
        const def = defs.find((d) => d.id === e.target.value);
        if (def) this.changeTarget(targetIdOf(def));
      },
    }, defs.map((d) => h('option', { value: d.id, selected: d.id === baseId }, d.param ? (d.optionLabel ?? d.label('○')) : d.label)));
    const param = current?.param ? h('select', {
      class: 'lab-select-input lab-select-input--param', 'aria-label': current.param.label, dataset: { labCompareParam: '' },
      onChange: (e) => this.changeTarget(`${current.id}:${e.target.value}`),
    }, current.param.values.map((v) => h('option', { value: String(v.value), selected: String(v.value) === raw }, v.label))) : null;
    el.append(h('div', { class: 'lab-field' }, h('label', { class: 'lab-field__label' }, '観察する条件（両方共通）'), h('div', { class: 'lab-target' }, select, param)));
    if (this.theme?.hidePrediction) return;
    // 予想：どちらの確率が高いと思う？
    const target = cmp.sides[0].target(cmp.targetId);
    const pred = cmp.predictions.higher;
    const options = [['A', caseOf(this.labels[0])], ['B', caseOf(this.labels[1])], ['same', 'どちらも同じくらい']];
    const predLabel = pred === null ? '予想なし' : options.find(([v]) => v === pred)?.[1];
    el.append(h('details', { class: 'lab-predict', open },
      h('summary', {}, '🔮 どちらが高いか予想する（任意）'),
      h('p', { class: 'lab-predict__q' }, this.type.predictQuestion(target.label)),
      cmp.canPredict ? h('div', { class: 'lab-seg lab-seg--wrap', role: 'group', 'aria-label': '予想' },
        options.map(([v, label]) => h('button', {
          type: 'button',
          class: `lab-seg__btn${pred === v ? ' is-selected' : ''}`,
          'aria-pressed': String(pred === v),
          dataset: { labComparePredict: v, sfx: 'select' },
          onClick: () => { cmp.setPrediction(pred === v ? null : v); this.refresh(); },
        }, label)),
        h('button', {
          type: 'button', class: 'lab-seg__btn', disabled: pred === null, dataset: { labComparePredict: 'none', sfx: 'deselect' }, onClick: () => { cmp.setPrediction(null); this.refresh(); },
        }, '予想しない'))
        : h('p', { class: 'lab-predict__value', dataset: { labComparePredictValue: '' } }, `あなたの予想：${predLabel}（実験を始めたので確定。変えるときはリセット）`),
      h('p', { class: 'lab-predict__note' }, '予想しなくても実験できます。外れても減点はありません。')));
  }

  // ---------------------------------------------------------------- 2つの実験
  renderSides() {
    const el = this.sidesEl;
    clearElement(el);
    const cmp = this.cmp;
    const stats = this.statsNow();
    const views = this.viewSides();
    const show = cmp.showTheory;
    const playing = this.ui.phase === 'play' || this.ui.phase === 'batch';
    const cards = cmp.sides.map((side, i) => {
      const st = stats[i];
      const view = views[i];
      const last = side.lastOutcome;
      return h('div', { class: `lab-cmp__side lab-cmp__side--${KEYS[i].toLowerCase()}`, dataset: { labSide: KEYS[i] } },
        h('h3', { class: 'lab-cmp__side-title' }, h('span', { class: 'lab-series-dot', style: { background: SERIES_COLORS[i] }, 'aria-hidden': 'true' }), this.sideName(i)),
        h('p', { class: 'lab-cmp__cond' }, configSummary(this.exp, side.config)),
        renderVisual(side, {
          values: last && this.ui.phase !== 'batch' ? last.values : null, phase: last ? this.ui.phase : 'idle', wheelState: this.ui.visual[i],
        }),
        h('p', { class: 'lab-cmp__last', dataset: { labSideLast: last?.key ?? '' } }, playing ? '実験中…' : last ? `最後の結果：${this.exp.outcomeLabel(last.values, side.config)}` : 'まだ実験していません'),
        h('dl', { class: 'lab-target-card__list lab-cmp__stats' },
          h('dt', {}, '実験回数'), h('dd', { dataset: { labSideTrials: String(view.totalTrials) } }, `${num(view.totalTrials)}回`),
          h('dt', {}, '条件に合った回数'), h('dd', { dataset: { labSideHits: String(st.hits) } }, `${num(st.hits)}回`),
          h('dt', {}, '相対度数'), h('dd', { dataset: { labSideRelative: '' } }, formatRatio(st.relative, this.ui.format)),
          show ? [h('dt', {}, '理論上の確率'), h('dd', { dataset: { labSideTheory: `${st.theory.probability.numerator}/${st.theory.probability.denominator}` } }, frac(st.theory.probability), `（${st.theory.probability.count}/${side.outcomes.length}通り）`)] : null,
          show ? [h('dt', {}, '理論値との差'), h('dd', {}, formatPoints(st.diffPoints))] : null));
    });
    el.append(
      h('div', { class: 'lab-cmp__target' }, `観察する条件：「${stats[0].target.label}」`),
      h('div', { class: 'lab-cmp__cards' }, cards),
      this.renderRunButtons(),
    );
  }

  renderRunButtons(extraClass = '') {
    const cmp = this.cmp;
    const remaining = cmp.remaining;
    const buttons = LAB_LIMITS.batchSizes.map((n) => h('button', {
      type: 'button',
      class: `btn lab-run__btn${n === 1 ? ' btn--primary' : ' btn--secondary'}`,
      disabled: this.busy || remaining < n,
      dataset: { labCompareRun: String(n), sfx: 'none' },
      onClick: () => this.run(n),
    }, `両方${num(n)}回`));
    if (remaining > 0 && remaining < LAB_LIMITS.batchSizes[LAB_LIMITS.batchSizes.length - 1]) {
      buttons.push(h('button', {
        type: 'button', class: 'btn btn--secondary lab-run__btn', disabled: this.busy, dataset: { labCompareRun: 'rest', sfx: 'none' }, onClick: () => this.run(remaining),
      }, `両方残り${num(remaining)}回`));
    }
    const note = remaining === 0 ? `上限の${num(LAB_LIMITS.maxTrials)}回に達しました。リセットすると、もう一度実験できます。` : '押すたびに、両方の実験に同じ回数を追加します。';
    return h('div', { class: `lab-run ${extraClass}`.trim() },
      h('div', { class: 'lab-run__buttons', role: 'group', 'aria-label': '両方の実験に実験回数を追加する' }, buttons),
      h('div', { class: 'lab-run__foot' },
        h('span', { class: 'lab-run__note' }, note),
        h('button', {
          type: 'button', class: 'btn btn--small btn--ghost lab-run__reset', disabled: this.busy || cmp.totalTrials === 0, dataset: { labCompareReset: '', sfx: 'none' }, onClick: () => this.reset(),
        }, '↺ リセット')));
  }

  // ---------------------------------------------------------------- グラフ
  barChart() {
    const cmp = this.cmp;
    const stats = this.statsNow();
    const show = cmp.showTheory;
    const items = stats.map((st, i) => ({
      id: KEYS[i],
      label: this.labels[i],
      value: st.relative,
      theory: st.theory.probability.value,
      color: SERIES_COLORS[i],
      aria: `${this.sideName(i)}：${formatRatio(st.relative, this.ui.format)}`,
    }));
    const vals = items.flatMap((it) => [it.value ?? 0, show ? it.theory : 0]);
    const yMax = Math.min(1, Math.max(...vals, 0.05) * 1.15);
    return renderBarChart({
      items,
      yMax,
      showTheory: show,
      formatTick: (v) => (this.ui.format === 'decimal' ? v.toFixed(2) : `${Math.round(v * 1000) / 10}%`),
      ariaLabel: `「${stats[0].target.label}」の相対度数の比較`,
      xTitle: '実験',
      yTitle: '相対度数',
    });
  }

  lineChart(width) {
    const cmp = this.cmp;
    const show = cmp.showTheory;
    const stats = this.statsNow();
    return renderLineChart({
      series: this.viewSides().map((side, i) => ({
        points: lineSeries(side, cmp.targetId), color: SERIES_COLORS[i], label: KEYS[i], key: `side-${KEYS[i]}`,
      })),
      theories: show ? stats.map((st, i) => ({ value: st.theory.probability.value, color: SERIES_COLORS[i], key: `theory-${KEYS[i]}` })) : [],
      formatTick: (v) => (this.ui.format === 'decimal' ? v.toFixed(2) : `${Math.round(v * 100)}%`),
      ariaLabel: `「${stats[0].target.label}」の相対度数の変化（実験A・実験B）`,
      width,
    });
  }

  legend(line) {
    const show = this.cmp.showTheory;
    return renderSeriesLegend([
      ...KEYS.map((k, i) => ({ label: this.sideName(i), color: SERIES_COLORS[i], kind: line ? 'line' : 'bar', key: `side-${k}` })),
      ...(show ? (line ? KEYS.map((k, i) => ({
        label: `理論値${k}`, color: SERIES_COLORS[i], theory: true, key: `theory-${k}`,
      })) : [{ label: '理論上の確率（斜線）', color: '#D97706', kind: 'bar', key: 'theory' }]) : []),
    ]);
  }

  renderResults() {
    const el = this.resultsEl;
    clearElement(el);
    const target = this.statsNow()[0].target;
    el.dataset.tab = this.ui.tab;
    el.append(
      h('h2', { class: 'lab-panel__title' }, '比較のグラフ'),
      h('div', { class: 'lab-toolbar' },
        h('div', { class: 'lab-seg lab-seg--small', role: 'group', 'aria-label': '表記' }, [['percent', '％'], ['decimal', '小数']].map(([v, text]) => h('button', {
          type: 'button', class: `lab-seg__btn${this.ui.format === v ? ' is-selected' : ''}`, 'aria-pressed': String(this.ui.format === v), dataset: { sfx: 'select' }, onClick: () => { this.ui.format = v; this.refresh(); },
        }, text))),
        h('button', {
          type: 'button', class: 'btn btn--small btn--secondary lab-toolbar__zoom', dataset: { labCompareZoom: '' }, onClick: () => this.openZoom(),
        }, '⛶ グラフを拡大'),
        this.graphMotionControls()),
      ...[this.motionStatus()].filter(Boolean),
      h('div', { class: 'lab-tabs', role: 'tablist', 'aria-label': 'グラフ' }, [['bar', '棒グラフ'], ['line', '折れ線グラフ']].map(([id, label]) => h('button', {
        type: 'button', role: 'tab', class: `lab-tabs__tab${this.ui.tab === id ? ' is-active' : ''}`, 'aria-selected': String(this.ui.tab === id), dataset: { labTab: id, sfx: 'select' }, onClick: () => { this.ui.tab = id; this.refresh(); },
      }, label))),
      h('div', { class: 'lab-results__panel lab-results__panel--bar', dataset: { labPanel: 'bar' } },
        h('h3', { class: 'lab-chart__title' }, `「${target.label}」の相対度数`),
        this.legend(false),
        h('div', { class: 'lab-chart__scroll' }, this.barChart())),
      h('div', { class: 'lab-results__panel lab-results__panel--line', dataset: { labPanel: 'line' } },
        h('h3', { class: 'lab-chart__title' }, `「${target.label}」の相対度数の変化`),
        this.legend(true),
        h('div', { class: 'lab-chart__line' }, this.lineChart())),
    );
  }

  // ---------------------------------------------------------------- 理論・発見
  renderTheory() {
    const el = this.theoryEl;
    clearElement(el);
    const cmp = this.cmp;
    const show = cmp.showTheory;
    const stats = this.statsNow();
    el.append(h('div', { class: 'lab-theory-panel__head' },
      h('h2', { class: 'lab-panel__title' }, '理論・発見'),
      h('button', {
        type: 'button',
        class: `btn btn--small lab-theory-toggle ${show ? 'btn--primary' : 'btn--secondary'}`,
        'aria-pressed': String(show),
        dataset: { labTheoryToggle: '' },
        onClick: () => { cmp.showTheory = !cmp.showTheory; this.refresh(); },
      }, show ? '理論値を表示中（タップで隠す）' : '理論値を表示'),
      ...cmp.sides.map((side, i) => h('button', {
        type: 'button', class: 'btn btn--small btn--secondary', dataset: { labCompareWhy: KEYS[i] }, onClick: () => this.openTheory(i),
      }, `${caseOf(this.labels[i])}の${side.experiment.theoryFigure(side.config, side.observation.distributionId).kind === 'table' ? '表' : '図'}`))));
    const comments = [trialComment(this.viewSides()[0].totalTrials), '同じ回数ずつ実験して、2つの相対度数を比べよう。'];
    const pred = cmp.predictions.higher;
    if (pred !== null && cmp.totalTrials > 0) {
      const label = pred === 'same' ? 'どちらも同じくらい' : `${caseOf(this.labels[pred === 'A' ? 0 : 1])}の方が高い`;
      comments.push(`あなたの予想：${label}。実験結果：${this.labels[0]} ${formatRatio(stats[0].relative)}、${this.labels[1]} ${formatRatio(stats[1].relative)}${show ? `。理論上の確率：${formatRatio(stats[0].theory.probability.value)}と${formatRatio(stats[1].theory.probability.value)}` : ''}。`);
    }
    el.append(h('ul', { class: 'lab-comments', dataset: { labComments: '' } }, comments.map((c) => h('li', {}, c))));
    if (show) {
      const [a, b] = stats.map((st) => st.theory.probability.value);
      const diff = (b - a) * 100;
      el.append(
        h('p', { class: 'lab-cmp__theory-diff', dataset: { labTheoryDiff: diff.toFixed(2) } },
          `理論値の差（${this.labels[1]} − ${this.labels[0]}）：${formatPoints(diff)}`),
        h('ul', { class: 'lab-discovery lab-discovery--list', dataset: { labDiscovery: '' } }, this.type.discoveries.map((d) => h('li', {}, `💡 ${d}`))),
      );
    } else {
      el.append(h('p', { class: 'lab-theory-hidden' }, '理論値は隠しています。どちらが高いか予想してから実験し、あとで「理論値を表示」で比べてみよう。'));
    }
  }

  openTheory(i) {
    const side = this.cmp.sides[i];
    openTheoryView({
      screens: this.screens,
      session: side,
      onTheoryShown: () => { this.cmp.showTheory = true; this.refresh(); },
    });
  }

  // ---------------------------------------------------------------- 操作
  changeTarget(id) {
    if (this.cmp.setTarget(id)) this.refresh();
  }

  async changeCommon(patch) {
    if (this.busy) return;
    const cmp = this.cmp;
    const plan = planConfigChange(this.exp, cmp.sides[0].config, patch);
    if (plan.guard) {
      await notify(this.screens, 'この設定にはできません', plan.guard);
      return;
    }
    if (!plan.config) return;
    if (cmp.totalTrials > 0) {
      const ok = await this.screens.confirm({
        title: '実験条件の変更', message: '共通の条件を変更すると、両方の実験結果がリセットされます。', okLabel: '変更する', cancelLabel: 'やめる',
      });
      if (!ok || cmp.disposed || this.busy) return;
    }
    const common = Object.fromEntries(this.type.commonFields.map((f) => [f, plan.config[f]]));
    if (cmp.applyCommon(common).length) return;
    this.ui.visual = [null, null];
    this.ui.phase = 'idle';
    this.refresh();
  }

  async reset() {
    const cmp = this.cmp;
    if (this.busy || cmp.totalTrials === 0) return;
    const ok = await this.screens.confirm({
      title: 'リセット', message: '両方の実験結果をリセットしますか？', okLabel: 'リセットする', cancelLabel: 'やめる', okSfx: 'reset',
    });
    if (!ok || cmp.disposed || this.busy) return;
    cmp.reset();
    this.ui.visual = [null, null];
    this.ui.phase = 'idle';
    this.refresh();
  }

  /** 両方の実験に同じ回数を加える。効果音は1組だけ鳴らす（左右で重ねて鳴らさない） */
  run(n) {
    const cmp = this.cmp;
    if (this.busy) return;
    if (graphPrefs.animate && n > 1) {
      this.runWithGraphMotion(n);
      return;
    }
    const generations = cmp.sides.map((s) => s.generation);
    const { added } = cmp.run(n);
    if (!added) return;
    const single = added === 1;
    const reduced = reducedMotion();
    cmp.setStatus('animating');
    this.ui.phase = single && !reduced ? 'play' : 'batch';
    this.ui.visual = cmp.sides.map((s, i) => nextVisualState(this.ui.visual[i], s, single && !reduced));
    const sounds = this.exp.sounds ?? { start: 'labBatch', end: 'labBatchDone' };
    sfx(single ? sounds.start : 'labBatch');
    if (single && !reduced) {
      for (const cue of this.exp.soundCues?.(cmp.sides[0].config) ?? []) {
        const t = setTimeout(() => {
          this.timers.delete(t);
          if (!cmp.disposed && this.ui.phase === 'play') sfx(cue.id);
        }, cue.at);
        this.timers.add(t);
      }
    }
    this.refresh();
    const singleMs = Math.max(...cmp.sides.map((s) => this.exp.singleMs?.(s.config) ?? LAB_TIMING.singleMs));
    const ms = reduced ? LAB_TIMING.reducedMs : single ? singleMs : LAB_TIMING.batchMs;
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (cmp.disposed || cmp.sides.some((s, i) => s.generation !== generations[i])) return;
      this.ui.phase = 'static';
      cmp.setStatus('idle');
      const end = single ? sounds.end : 'labBatchDone';
      if (end) sfx(end);
      this.refresh();
    }, ms);
    this.timers.add(timer);
  }

  // ---------------------------------------------------------------- グラフの変化（Ver. 0.8.3：自由実験と同じしくみを比較実験でも使う）
  /** 「グラフの変化を見る」の切り替え（自由実験と共通の設定）と「1回目からの変化を見る」 */
  graphMotionControls() {
    const on = graphPrefs.animate;
    return h('div', { class: 'lab-motion' },
      h('button', {
        type: 'button',
        class: `btn btn--small lab-motion__toggle ${on ? 'btn--primary' : 'btn--secondary'}`,
        'aria-pressed': String(on),
        title: 'オンにすると、両方10回・100回・1,000回の実験で、2つのグラフが変化していく様子を見られます',
        dataset: { labGraphAnim: on ? 'on' : 'off', sfx: 'select' },
        onClick: () => { graphPrefs.animate = !graphPrefs.animate; this.refresh(); },
      }, `🎞 グラフの変化を見る：${on ? 'オン' : 'オフ'}`),
      h('button', {
        type: 'button',
        class: 'btn btn--small btn--secondary lab-motion__replay',
        disabled: this.busy || this.cmp.totalTrials < 2,
        title: this.cmp.totalTrials < 2 ? '2回以上実験すると見られます' : '',
        dataset: { labReplay: '', sfx: 'none' },
        onClick: () => this.replay(),
      }, '▶ 1回目からの変化を見る'));
  }

  motionStatus() {
    const a = this.ui.anim;
    if (!a) return null;
    const replay = a.kind === 'replay';
    const shown = replay ? this.ui.frames?.[0]?.trials ?? 0 : a.done;
    const text = replay
      ? `▶ 1回目からの変化：${num(shown)}回目までの結果（各実験 全${num(a.total)}回）`
      : `🎞 グラフの変化を表示中：両方 ${num(a.done)}回／${num(a.total)}回`;
    return h('div', { class: `lab-motion-status${replay ? ' is-replay' : ''}`, dataset: { labMotion: a.kind, labMotionTrials: String(shown) } },
      h('span', { class: 'lab-motion-status__text' }, text),
      h('button', {
        type: 'button', class: 'btn btn--small btn--secondary', dataset: { labMotionStop: '', sfx: 'none' }, onClick: () => this.stopMotion(),
      }, replay ? '■ 再生を止める' : '⏭ 結果まで進める'));
  }

  /** 変化の表示中に描き直す部分（実験の図は描き直さず、カードの数・グラフ・理論の欄を更新する） */
  renderMotionFrame() {
    this.updateSideNumbers();
    this.renderResults();
    this.renderTheory();
    mathifyText(this.root);
    this.zoomRender?.();
    this.theme?.onUpdate?.();
  }

  /** カードの実験回数・条件に合った回数・相対度数だけを書き換える（実験の図の演出を途切れさせない） */
  updateSideNumbers() {
    const stats = this.statsNow();
    const views = this.viewSides();
    KEYS.forEach((k, i) => {
      const card = this.sidesEl.querySelector(`[data-lab-side="${k}"]`);
      if (!card) return;
      const set = (sel, key, value, text) => {
        const dd = card.querySelector(sel);
        if (!dd) return;
        if (key) dd.dataset[key] = value;
        dd.textContent = text;
      };
      set('[data-lab-side-trials]', 'labSideTrials', String(views[i].totalTrials), `${num(views[i].totalTrials)}回`);
      set('[data-lab-side-hits]', 'labSideHits', String(stats[i].hits), `${num(stats[i].hits)}回`);
      set('[data-lab-side-relative]', null, '', formatRatio(stats[i].relative, this.ui.format));
    });
  }

  /** 両方に同じ回数を加える（変化の表示中は処理中の状態なので、いったん待機に戻して行う） */
  runChunk(chunk) {
    const cmp = this.cmp;
    cmp.setStatus('idle');
    const { added } = cmp.run(chunk);
    cmp.setStatus('animating');
    if (this.ui.anim) this.ui.anim.done += added;
    return added;
  }

  scheduleMotion(fn, ms) {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      this.animTimer = null;
      fn();
    }, ms);
    this.animTimer = timer;
    this.timers.add(timer);
  }

  /** 両方の一括実験を少しずつ実際に行い、そのたびにグラフを描き直す（まとめて行う場合と同じ乱数の列。結果は調整しない） */
  runWithGraphMotion(n) {
    const cmp = this.cmp;
    const count = Math.min(Math.max(0, Math.floor(n)), cmp.remaining);
    if (this.busy || count === 0) return;
    const plan = batchPlan(count, LAB_TIMING.graphFrames);
    const frameMs = Math.max(16, Math.round(graphDuration(count) / plan.length));
    const generations = cmp.sides.map((s) => s.generation);
    const alive = () => !cmp.disposed && cmp.sides.every((s, i) => s.generation === generations[i]);
    cmp.setStatus('animating');
    this.ui.anim = { kind: 'batch', total: count, done: 0, plan, index: 0 };
    this.ui.phase = 'batch';
    sfx('labBatch');
    const step = () => {
      const a = this.ui.anim;
      if (!alive() || !a || a.kind !== 'batch') return;
      const added = this.runChunk(a.plan[a.index]);
      a.index += 1;
      if (a.index >= a.plan.length || added === 0) {
        this.finishMotion('labBatchDone');
        return;
      }
      this.renderMotionFrame();
      this.scheduleMotion(step, frameMs);
    };
    this.refresh();
    this.scheduleMotion(step, frameMs);
  }

  /** 1回目からの変化を見る：両方の記録した履歴を、同じ実験回数の時点で並べて再生する（実験結果は変えない） */
  replay() {
    const cmp = this.cmp;
    if (this.busy || cmp.totalTrials < 2) return;
    // 左右の実験回数は常に同じで、履歴の時点も同じ。念のため、両方にある時点だけを使う
    const all = cmp.sides.map((s) => replayFrames(s, LAB_TIMING.replayFrames));
    const common = all[0].filter((f) => all[1].some((g) => g.trials === f.trials));
    const frames = common.map((f) => [f, all[1].find((g) => g.trials === f.trials)]);
    if (frames.length < 2) return;
    const frameMs = replayFrameMs(frames.length, LAB_TIMING.replayMs, LAB_TIMING.replayFrameMs);
    const generations = cmp.sides.map((s) => s.generation);
    cmp.setStatus('animating');
    this.ui.anim = { kind: 'replay', total: cmp.totalTrials, index: 0, frames };
    this.ui.frames = frames[0];
    sfx('labBatch');
    this.refresh();
    const step = () => {
      const a = this.ui.anim;
      if (cmp.disposed || cmp.sides.some((s, i) => s.generation !== generations[i]) || !a || a.kind !== 'replay') return;
      a.index += 1;
      if (a.index >= a.frames.length) {
        this.finishMotion('labBatchDone');
        return;
      }
      this.ui.frames = a.frames[a.index];
      this.renderMotionFrame();
      this.scheduleMotion(step, frameMs);
    };
    this.scheduleMotion(step, frameMs);
  }

  /** 「結果まで進める」（残りをまとめて行う）・「再生を止める」（いまの結果に戻る） */
  stopMotion() {
    const a = this.ui.anim;
    if (!a) return;
    if (this.animTimer) {
      clearTimeout(this.animTimer);
      this.timers.delete(this.animTimer);
      this.animTimer = null;
    }
    if (a.kind === 'batch') {
      const rest = a.plan.slice(a.index).reduce((x, y) => x + y, 0);
      a.index = a.plan.length;
      if (rest > 0) this.runChunk(rest);
      this.finishMotion('labBatchDone');
    } else {
      sfx('cancel');
      this.finishMotion(null);
    }
  }

  finishMotion(endSound) {
    const cmp = this.cmp;
    if (cmp.disposed) return;
    const batch = this.ui.anim?.kind === 'batch';
    this.ui.anim = null;
    this.ui.frames = null;
    if (batch) {
      this.ui.phase = 'static';
      this.ui.visual = cmp.sides.map((s, i) => nextVisualState(this.ui.visual[i], s, false));
    }
    cmp.setStatus('idle');
    if (endSound) sfx(endSound);
    this.refresh();
  }

  async back() {
    if (this.theme?.onBackRequest) {
      this.theme.onBackRequest();
      return;
    }
    if (this.cmp.totalTrials > 0) {
      const ok = await this.screens.confirm({
        title: '比較実験の終了', message: '比較実験を終了して、自由実験に戻りますか？ 比較実験の結果は保存されません（自由実験の結果はそのまま残っています）。', okLabel: '終了する', cancelLabel: 'つづける',
      });
      if (!ok) return;
    }
    this.o.onExit();
  }

  // ---------------------------------------------------------------- グラフの拡大
  openZoom() {
    const body = h('div', { class: 'lab-zoom', dataset: { labZoomView: 'comparison' } });
    this.zoomRender = () => {
      if (!body.isConnected) return;
      const cmp = this.cmp;
      const stats = this.statsNow();
      const trials = this.viewSides()[0].totalTrials;
      const line = this.ui.zoomChart === 'line';
      body.replaceChildren(
        h('div', { class: 'lab-zoom__info' },
          h('span', { class: 'lab-zoom__name' }, `${this.exp.icon} ${this.type.title}`),
          h('span', { class: 'lab-zoom__trials', dataset: { labZoomTrials: String(trials) } }, `各実験 ${num(trials)}回`),
          h('span', { class: 'lab-zoom__last' }, `「${stats[0].target.label}」　${this.labels[0]} ${formatRatio(stats[0].relative)}　／　${this.labels[1]} ${formatRatio(stats[1].relative)}`)),
        h('div', { class: 'lab-zoom__controls' },
          h('div', { class: 'lab-seg lab-seg--small', role: 'group', 'aria-label': 'グラフの種類' }, [['bar', '棒グラフ'], ['line', '折れ線グラフ']].map(([v, label]) => h('button', {
            type: 'button', class: `lab-seg__btn${this.ui.zoomChart === v ? ' is-selected' : ''}`, 'aria-pressed': String(this.ui.zoomChart === v), dataset: { labZoomChart: v, sfx: 'select' }, onClick: () => { this.ui.zoomChart = v; this.zoomRender(); },
          }, label))),
          h('button', {
            type: 'button', class: `btn btn--small lab-theory-toggle ${cmp.showTheory ? 'btn--primary' : 'btn--secondary'}`, 'aria-pressed': String(cmp.showTheory), dataset: { labZoomTheory: '' }, onClick: () => { cmp.showTheory = !cmp.showTheory; this.refresh(); },
          }, cmp.showTheory ? '理論値を表示中' : '理論値を表示'),
          this.graphMotionControls()),
        this.motionStatus(),
        this.legend(line),
        h('div', { class: 'lab-zoom__chart' }, line ? this.lineChart(760) : this.barChart()),
        this.renderRunButtons('lab-run--zoom'),
      );
    };
    this.screens.openModal({
      title: 'グラフの拡大（比較実験）',
      className: 'modal--lab-zoom',
      body,
      actionsInHeader: true,
      actions: [{ label: 'とじる', id: 'close-zoom', sfx: 'cancel', onClick: (close) => close() }],
      onClose: () => { this.zoomRender = null; },
    });
    this.zoomRender();
  }

  dispose() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.zoomRender = null;
    if (!this.theme?.keepSession) this.cmp.dispose();
    soundManager.cancelScheduled();
    this.root.remove();
  }
}
