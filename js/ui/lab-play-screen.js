/**
 * 確率実験室：実験画面（コイン・サイコロで共通。第7-B段階の実験も同じ画面で扱う）。
 *
 * 実験設定（条件・観察する結果・予想）→ 実験（1回・10回・100回・1000回を加算）→ 結果（度数表・棒グラフ・折れ線グラフ）
 * → 理論（理論値の表示・「なぜこの確率になるの？」）を、同じ画面で自由に行き来できる（順番に進める必要はない）。
 * 結果は保存しない。スコア・称号・当たりの演出・不正解の音はない。
 *
 * 状態は LabSession（js/lab/lab-session.js）が正本。画面の再描画で乱数を作り直すことはしない。
 */
import { h, clearElement } from '../utils/helpers.js';
import { sfx, soundManager } from '../audio/sound-manager.js';
import { LAB_LIMITS, LAB_TIMING } from '../lab/lab-config.js';
import { categoryTargetId, targetIdOf } from '../lab/lab-theory.js';
import {
  distributionStats, formatExpected, formatPoints, formatRatio, lineSeries, targetStats, theoryComment, trialComment,
} from '../lab/lab-stats.js';
import { renderBarChart, renderLegend, renderLineChart } from './lab-charts.js';
import { renderApparatus } from './lab-figures.js';
import { openTheoryView } from './lab-theory-view.js';
import { renderFraction } from './fraction-view.js';
import { renderSoundToggle } from './sound-toggle.js';

const frac = (p, size = 'sm') => renderFraction({ numerator: p.numerator, denominator: p.denominator }, { size, integerWhenWhole: true });
const num = (n) => n.toLocaleString('ja-JP');

function reducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** 選んでいる分類に合わせた、最後の結果の計算（例：3＋4＝7） */
export function outcomeDetail(session, values) {
  const exp = session.experiment;
  const names = exp.partNames(session.config);
  const parts = names.map((n, i) => `${n ? `${n}：` : ''}${exp.faceLabel(values[i])}`);
  if (exp.id !== 'lab-dice' || values.length !== 2) return { parts, calc: null };
  const [a, b] = values;
  const calc = {
    sum: `目の和：${a}＋${b}＝${a + b}`,
    diff: `目の差：${Math.max(a, b)}－${Math.min(a, b)}＝${Math.abs(a - b)}`,
    product: `目の積：${a}×${b}＝${a * b}`,
    same: a === b ? '同じ目' : '異なる目',
    parity: session.distribution().categoryOf(values).label,
  }[session.observation.distributionId] ?? null;
  return { parts, calc };
}

export class LabPlayScreen {
  /**
   * @param {HTMLElement} container
   * @param {object} o { screens, session, onBack(), onHelp() }
   */
  constructor(container, o) {
    this.container = container;
    this.o = o;
    this.screens = o.screens;
    this.session = o.session;
    this.ui = {
      valueMode: 'relative', scale: 'auto', format: 'percent', tab: 'bar', zoomChart: 'bar', selectedBar: null, rolling: false,
    };
    this.timers = new Set();
    this.zoomModal = null;
    this.mount();
    this.refresh();
  }

  get exp() {
    return this.session.experiment;
  }

  // ---------------------------------------------------------------- 画面の枠
  mount() {
    const exp = this.exp;
    this.settingsEl = h('section', { class: 'lab-panel lab-settings', 'aria-label': '実験設定' });
    this.stageEl = h('section', { class: 'lab-panel lab-stage', 'aria-label': '実験' });
    this.resultsEl = h('section', { class: 'lab-panel lab-results', 'aria-label': '実験結果' });
    this.theoryEl = h('section', { class: 'lab-panel lab-theory-panel', 'aria-label': '理論上の確率と発見' });
    this.root = h('div', { class: 'lab lab-play', dataset: { labPlay: exp.id } },
      h('header', { class: 'topbar lab-topbar' },
        h('button', {
          type: 'button', class: 'btn btn--ghost btn--icon topbar__back', onClick: () => this.back(), 'aria-label': '実験選択へ戻る', dataset: { action: 'back', sfx: 'cancel' },
        }, '‹ もどる'),
        h('h1', { class: 'topbar__title lab-topbar__title' }, `${exp.icon} ${exp.name}`),
        h('div', { class: 'lab-topbar__tools' },
          renderSoundToggle('lab-topbar__sound'),
          h('button', {
            type: 'button', class: 'btn btn--ghost btn--icon', 'aria-label': 'あそびかた', title: 'あそびかた', onClick: () => this.o.onHelp?.(), dataset: { action: 'lab-help' },
          }, '？'))),
      h('p', { class: 'lab-play__intro' }, exp.intro),
      h('div', { class: 'lab-play__grid' },
        h('div', { class: 'lab-play__left' }, this.settingsEl, this.stageEl),
        h('div', { class: 'lab-play__right' }, this.resultsEl, this.theoryEl)));
    this.container.append(this.root);
  }

  /** すべての部分を描き直す（状態から作る。乱数は使わない） */
  refresh() {
    if (this.session.status === 'disposed') return;
    this.renderSettings();
    this.renderStage();
    this.renderResults();
    this.renderTheoryPanel();
    this.zoomRender?.();
  }

  get busy() {
    return this.session.status !== 'idle';
  }

  // ---------------------------------------------------------------- 実験設定（条件・観察する結果・予想）
  renderSettings() {
    const s = this.session;
    const el = this.settingsEl;
    const open = el.querySelector('details.lab-predict')?.open ?? false;
    clearElement(el);
    for (const field of this.exp.configFields) {
      el.append(h('div', { class: 'lab-field' },
        h('span', { class: 'lab-field__label' }, field.label),
        h('div', { class: 'lab-seg', role: 'group', 'aria-label': field.label }, field.options.map((opt) => h('button', {
          type: 'button',
          class: `lab-seg__btn${s.config[field.id] === opt.value ? ' is-selected' : ''}`,
          'aria-pressed': String(s.config[field.id] === opt.value),
          disabled: this.busy,
          dataset: { labConfig: `${field.id}:${opt.value}`, sfx: 'select' },
          onClick: () => this.changeConfig(field.id, opt.value),
        }, opt.label)))));
    }
    // 観察する結果（分類）：実験結果はそのまま、同じ基本結果から集計し直す
    const dists = s.distributions();
    el.append(h('div', { class: 'lab-field' },
      h('span', { class: 'lab-field__label' }, '観察する結果'),
      h('div', { class: 'lab-seg lab-seg--wrap', role: 'group', 'aria-label': '観察する結果' }, dists.map((d) => h('button', {
        type: 'button',
        class: `lab-seg__btn${s.observation.distributionId === d.id ? ' is-selected' : ''}`,
        'aria-pressed': String(s.observation.distributionId === d.id),
        dataset: { labDist: d.id, sfx: 'select' },
        onClick: () => this.changeDistribution(d.id),
      }, d.label)))));
    el.append(this.renderTargetPicker());
    el.append(this.renderPrediction(open));
  }

  renderTargetPicker() {
    const s = this.session;
    const defs = this.exp.targets(s.config);
    const current = s.target();
    const [baseId] = s.observation.targetId.split(':');
    const currentDef = defs.find((d) => d.id === baseId && !s.observation.targetId.startsWith('cat:'));
    const groups = [...new Set(defs.map((d) => d.group))];
    const select = h('select', {
      class: 'lab-select-input',
      'aria-label': '観察する条件',
      dataset: { labTarget: '' },
      onChange: (e) => {
        const def = defs.find((d) => d.id === e.target.value);
        if (def) this.changeTarget(targetIdOf(def));
      },
    },
    currentDef ? null : h('option', { value: '', selected: true }, `（グラフで選んだ）${current?.label ?? ''}`),
    groups.map((g) => h('optgroup', { label: g }, defs.filter((d) => d.group === g).map((d) => h('option', {
      value: d.id, selected: currentDef?.id === d.id,
    }, d.param ? (d.optionLabel ?? d.label('○')) : d.label)))));
    const paramSelect = currentDef?.param ? h('select', {
      class: 'lab-select-input lab-select-input--param',
      'aria-label': currentDef.param.label,
      dataset: { labParam: '' },
      onChange: (e) => this.changeTarget(`${currentDef.id}:${e.target.value}`),
    }, currentDef.param.values.map((v) => h('option', { value: String(v.value), selected: String(v.value) === String(current.param) }, v.label))) : null;
    return h('div', { class: 'lab-field' },
      h('label', { class: 'lab-field__label' }, '観察する条件（折れ線グラフ）'),
      h('div', { class: 'lab-target' }, select, paramSelect));
  }

  renderPrediction(open) {
    const s = this.session;
    const dist = s.distribution();
    const target = s.target();
    const cats = distributionStats(s, dist.id).categories;
    const mode = s.modePrediction();
    const ratio = s.ratioPrediction();
    const can = s.canPredict;
    const modeLabel = mode === null ? '予想なし' : mode === 'same' ? 'どれも同じくらい' : cats.find((c) => c.id === mode)?.label ?? '予想なし';
    const children = [
      h('summary', {}, '🔮 結果を予想する（任意）'),
      can ? h('p', { class: 'lab-predict__note' }, '予想しなくても、すぐに実験できます。予想が外れても、減点はありません。')
        : h('p', { class: 'lab-predict__note' }, '実験を始めたので、予想は確定しました（変えるときはリセット）。'),
      h('p', { class: 'lab-predict__q' }, dist.predictQuestion),
    ];
    if (can) {
      children.push(h('div', { class: 'lab-seg lab-seg--wrap', role: 'group', 'aria-label': '最も出やすい結果の予想' },
        cats.map((c) => h('button', {
          type: 'button',
          class: `lab-seg__btn${mode === c.id ? ' is-selected' : ''}`,
          'aria-pressed': String(mode === c.id),
          dataset: { labPredictMode: c.id, sfx: 'select' },
          onClick: () => { s.setModePrediction(dist.id, mode === c.id ? null : c.id); this.refresh(); },
        }, c.label)),
        h('button', {
          type: 'button',
          class: `lab-seg__btn${mode === 'same' ? ' is-selected' : ''}`,
          'aria-pressed': String(mode === 'same'),
          dataset: { labPredictMode: 'same', sfx: 'select' },
          onClick: () => { s.setModePrediction(dist.id, mode === 'same' ? null : 'same'); this.refresh(); },
        }, 'どれも同じくらい'),
        h('button', {
          type: 'button', class: 'lab-seg__btn', dataset: { labPredictMode: 'none', sfx: 'deselect' }, disabled: mode === null,
          onClick: () => { s.setModePrediction(dist.id, null); this.refresh(); },
        }, '予想しない')));
    } else {
      children.push(h('p', { class: 'lab-predict__value', dataset: { labPredictModeValue: '' } }, `あなたの予想：${modeLabel}`));
    }
    children.push(h('p', { class: 'lab-predict__q' }, `何度も実験すると、「${target.label}」は何％くらいになると思う？`));
    if (can) {
      const valueEl = h('output', { class: 'lab-predict__ratio', dataset: { labPredictRatioValue: '' } }, ratio === null ? '未設定' : `${ratio}％`);
      children.push(h('div', { class: 'lab-predict__slider' },
        h('input', {
          type: 'range', min: '0', max: '100', step: '1', value: String(ratio ?? 50), 'aria-label': '割合の予想（％）', dataset: { labPredictRatio: '' },
          onInput: (e) => { valueEl.textContent = `${e.target.value}％`; },
          onChange: (e) => { s.setRatioPrediction(s.observation.targetId, Number(e.target.value)); sfx('select'); this.refresh(); },
        }),
        valueEl,
        h('button', {
          type: 'button', class: 'btn btn--small btn--secondary', disabled: ratio === null, dataset: { labPredictRatioClear: '', sfx: 'deselect' },
          onClick: () => { s.setRatioPrediction(s.observation.targetId, null); this.refresh(); },
        }, '予想しない')));
    } else {
      children.push(h('p', { class: 'lab-predict__value' }, `あなたの予想：${ratio === null ? '予想なし' : `${ratio}％`}`));
    }
    return h('details', { class: 'lab-predict', open }, ...children);
  }

  // ---------------------------------------------------------------- 実験エリア
  renderStage() {
    const s = this.session;
    const el = this.stageEl;
    clearElement(el);
    const last = s.lastOutcome;
    const values = this.ui.rolling || !last ? null : last.values;
    el.append(renderApparatus(s, { values, rolling: this.ui.rolling }));
    const detail = values ? outcomeDetail(s, values) : null;
    el.append(h('div', { class: 'lab-last', 'aria-live': 'polite', dataset: { labLast: last ? last.key : '' } },
      this.ui.rolling ? h('span', { class: 'lab-last__main' }, '実験中…')
        : last ? [
          h('span', { class: 'lab-last__label' }, '最後の結果'),
          h('span', { class: 'lab-last__main' }, this.exp.outcomeLabel(last.values)),
          detail.parts.length > 1 ? h('span', { class: 'lab-last__parts' }, detail.parts.join('　')) : null,
          detail.calc ? h('span', { class: 'lab-last__calc', dataset: { labCalc: '' } }, detail.calc) : null,
        ] : h('span', { class: 'lab-last__label' }, 'まだ実験していません')));
    const parts = this.exp.partNames(s.config).length;
    el.append(h('div', { class: 'lab-count' },
      h('span', { class: 'lab-count__label' }, '実験回数'),
      h('span', { class: 'lab-count__value', dataset: { labTrials: String(s.totalTrials) } }, `${num(s.totalTrials)}回`),
      parts > 1 ? h('span', { class: 'lab-count__sub' }, `（${this.exp.unitNoun}を${this.exp.id === 'lab-coin' ? '投げた' : '振った'}延べ回数：${num(s.totalTrials * parts)}回）`) : null,
      s.synthetic ? h('span', { class: 'lab-count__synthetic', dataset: { labSynthetic: '' } }, '開発者のテスト用データ') : null));
    // 直近の結果
    if (s.recent.length && !this.ui.rolling) {
      el.append(h('div', { class: 'lab-recent', 'aria-label': '直近の結果' },
        h('span', { class: 'lab-recent__label' }, '直近の結果'),
        h('ol', { class: 'lab-recent__list' }, s.recent.map((i) => h('li', { class: 'lab-recent__chip' }, this.exp.outcomeLabel(s.outcomes[i].values))))));
    }
    // 連続出現（コイン1枚）。次に出やすくなるような説明はしない
    if (this.exp.showsStreak(s.config) && s.streak.length >= 2 && !this.ui.rolling) {
      const label = this.exp.outcomeLabel(s.outcomes[s.indexByKey.get(s.streak.key)].values);
      el.append(h('p', { class: 'lab-streak', dataset: { labStreak: String(s.streak.length) } }, `${label}が${s.streak.length}回連続で出ています！`));
    }
    el.append(this.renderRunButtons());
  }

  renderRunButtons(extraClass = '') {
    const s = this.session;
    const remaining = s.remaining;
    const buttons = LAB_LIMITS.batchSizes.map((n) => h('button', {
      type: 'button',
      class: `btn lab-run__btn${n === 1 ? ' btn--primary' : ' btn--secondary'}`,
      disabled: this.busy || remaining < n,
      dataset: { labRun: String(n), sfx: 'none' },
      onClick: () => this.run(n),
    }, `${num(n)}回`));
    if (remaining > 0 && remaining < LAB_LIMITS.batchSizes[LAB_LIMITS.batchSizes.length - 1]) {
      buttons.push(h('button', {
        type: 'button', class: 'btn btn--secondary lab-run__btn', disabled: this.busy, dataset: { labRun: 'rest', sfx: 'none' }, onClick: () => this.run(remaining),
      }, `残り${num(remaining)}回`));
    }
    let note = '押すたびに、これまでの結果に実験回数を追加します。';
    if (remaining === 0) note = `上限の${num(LAB_LIMITS.maxTrials)}回に達しました。リセットすると、もう一度実験できます。`;
    else if (remaining < LAB_LIMITS.batchSizes[LAB_LIMITS.batchSizes.length - 1]) note = `あと${num(remaining)}回まで実験できます。`;
    return h('div', { class: `lab-run ${extraClass}`.trim() },
      h('div', { class: 'lab-run__buttons', role: 'group', 'aria-label': '実験回数を追加する' }, buttons),
      h('div', { class: 'lab-run__foot' },
        h('span', { class: 'lab-run__note', dataset: { labRunNote: '' } }, note),
        h('button', {
          type: 'button', class: 'btn btn--small btn--ghost lab-run__reset', disabled: this.busy || s.totalTrials === 0, dataset: { labReset: '', sfx: 'none' }, onClick: () => this.reset(),
        }, '↺ リセット')));
  }

  // ---------------------------------------------------------------- 結果エリア（グラフ・度数表）
  chartToolbar() {
    const seg = (key, options, label) => h('div', { class: 'lab-seg lab-seg--small', role: 'group', 'aria-label': label }, options.map(([v, text]) => h('button', {
      type: 'button',
      class: `lab-seg__btn${this.ui[key] === v ? ' is-selected' : ''}`,
      'aria-pressed': String(this.ui[key] === v),
      dataset: { labUi: `${key}:${v}`, sfx: 'select' },
      onClick: () => { this.ui[key] = v; this.refresh(); },
    }, text)));
    return h('div', { class: 'lab-toolbar' },
      seg('valueMode', [['relative', '割合'], ['count', '回数']], '縦軸'),
      seg('scale', [['auto', '自動'], ['fixed', '固定']], '目盛り'),
      seg('format', [['percent', '％'], ['decimal', '小数']], '表記'),
      h('button', {
        type: 'button', class: 'btn btn--small btn--secondary lab-toolbar__zoom', dataset: { labZoom: '' }, onClick: () => this.openZoom(),
      }, '⛶ グラフを拡大'));
  }

  barChart() {
    const s = this.session;
    const st = distributionStats(s, s.observation.distributionId);
    const rel = this.ui.valueMode === 'relative';
    const show = s.showTheory;
    const items = st.categories.map((c) => ({
      id: c.id,
      label: c.label,
      value: rel ? c.relative : (st.trials ? c.count : null),
      theory: rel ? c.theory.value : c.expected,
      aria: `${c.label}：${num(c.count)}回（${formatRatio(c.relative, this.ui.format)}）`,
    }));
    let yMax;
    if (this.ui.scale === 'fixed') yMax = rel ? 1 : Math.max(1, st.trials);
    else {
      const vals = items.flatMap((i) => [i.value ?? 0, show ? i.theory : 0]);
      yMax = Math.max(...vals, rel ? 0.05 : 1) * 1.1;
      if (rel) yMax = Math.min(1, yMax);
    }
    const mode = s.modePrediction();
    const formatTick = rel
      ? (v) => (this.ui.format === 'decimal' ? v.toFixed(2) : `${Math.round(v * 1000) / 10}%`)
      : (v) => num(Math.round(v));
    const svg = renderBarChart({
      items, yMax, formatTick, showTheory: show, selectedId: this.ui.selectedBar, predictedId: mode && mode !== 'same' ? mode : null,
      onSelect: (id) => this.selectBar(id), ariaLabel: `${st.distribution.label}の棒グラフ`, xTitle: st.distribution.label, yTitle: rel ? '相対度数' : '度数（回）',
    });
    return { svg, st };
  }

  barInfo(st) {
    const c = st.categories.find((x) => x.id === this.ui.selectedBar);
    if (!c) return h('p', { class: 'lab-barinfo is-empty' }, '棒をタップすると、その結果の数値を表示します（折れ線グラフで観察する条件にもなります）。');
    return h('div', { class: 'lab-barinfo', dataset: { labBarInfo: c.id } },
      h('strong', {}, `${st.distribution.label}：${c.label}`),
      h('span', {}, `実験結果：${num(c.count)}回／${num(st.trials)}回`),
      h('span', {}, `相対度数：${formatRatio(c.relative, this.ui.format)}`),
      this.session.showTheory ? h('span', {}, '理論上の確率：', frac(c.theory), `（約${formatRatio(c.theory.value)}）`) : null);
  }

  lineChart(width) {
    const s = this.session;
    const t = targetStats(s, s.observation.targetId);
    const pred = s.ratioPrediction();
    return renderLineChart({
      points: lineSeries(s, s.observation.targetId),
      theory: s.showTheory ? t.theory.probability.value : null,
      prediction: pred === null ? null : pred / 100,
      formatTick: (v) => (this.ui.format === 'decimal' ? v.toFixed(2) : `${Math.round(v * 100)}%`),
      ariaLabel: `「${t.target.label}」の相対度数の変化`,
      width,
    });
  }

  frequencyTable(st) {
    const show = this.session.showTheory;
    const f = this.ui.format;
    return h('div', { class: 'lab-freq__wrap' },
      h('table', { class: 'lab-freq', dataset: { labFreq: '' } },
        h('caption', {}, `${st.distribution.label}の度数表（相対度数＝その結果が出た回数÷実験回数。実験でその結果が出た割合）`),
        h('thead', {}, h('tr', {},
          h('th', { scope: 'col' }, '結果'), h('th', { scope: 'col' }, '度数'), h('th', { scope: 'col' }, '相対度数'),
          show ? h('th', { scope: 'col' }, '理論値') : null,
          show ? h('th', { scope: 'col' }, '理論値との差') : null)),
        h('tbody', {}, st.categories.map((c) => h('tr', { dataset: { labFreqRow: c.id } },
          h('th', { scope: 'row' }, c.label),
          h('td', { dataset: { labCount: '' } }, `${num(c.count)}回`),
          h('td', {}, formatRatio(c.relative, f)),
          show ? h('td', {}, frac(c.theory), ' ', h('small', {}, formatRatio(c.theory.value, f))) : null,
          show ? h('td', {}, formatPoints(c.diffPoints)) : null))),
        h('tfoot', {}, h('tr', {},
          h('th', { scope: 'row' }, '合計'),
          h('td', { dataset: { labTotal: '' } }, `${num(st.total)}回`),
          h('td', {}, st.trials ? (f === 'decimal' ? '1.000' : '100％') : '―'),
          show ? h('td', {}, f === 'decimal' ? '1.000' : '100％') : null,
          show ? h('td', {}, '') : null))),
      st.trials && f === 'percent' ? h('p', { class: 'lab-freq__note' }, '※ 表示の丸めにより、相対度数の合計が 99.9％ や 100.1％ になることがあります。') : null,
      !show ? null : h('p', { class: 'lab-freq__note' }, '※ 回数で見るときの理論値は「実験回数 × 理論上の確率」（理論上期待される回数）です。必ずその回数になるという意味ではありません。'));
  }

  renderResults() {
    const el = this.resultsEl;
    const keepScroll = el.querySelector('.lab-chart__scroll')?.scrollLeft ?? 0;
    clearElement(el);
    const s = this.session;
    const { svg, st } = this.barChart();
    const target = s.target();
    const tabs = [['bar', '棒グラフ'], ['line', '折れ線グラフ'], ['table', '度数表']];
    el.dataset.tab = this.ui.tab;
    el.append(
      h('h2', { class: 'lab-panel__title' }, '実験結果'),
      this.chartToolbar(),
      h('div', { class: 'lab-tabs', role: 'tablist', 'aria-label': '結果の表示' }, tabs.map(([id, label]) => h('button', {
        type: 'button',
        role: 'tab',
        class: `lab-tabs__tab${this.ui.tab === id ? ' is-active' : ''}`,
        'aria-selected': String(this.ui.tab === id),
        dataset: { labTab: id, sfx: 'select' },
        onClick: () => { this.ui.tab = id; this.refresh(); },
      }, label))),
      h('div', { class: 'lab-results__panel lab-results__panel--bar', dataset: { labPanel: 'bar' } },
        h('h3', { class: 'lab-chart__title' }, `${st.distribution.label}の分布`),
        renderLegend({ theory: s.showTheory }),
        h('div', { class: 'lab-chart__scroll' }, svg),
        this.barInfo(st)),
      h('div', { class: 'lab-results__panel lab-results__panel--line', dataset: { labPanel: 'line' } },
        h('h3', { class: 'lab-chart__title' }, `「${target.label}」の相対度数の変化`),
        renderLegend({ theory: s.showTheory, prediction: s.ratioPrediction() !== null, line: true }),
        h('div', { class: 'lab-chart__line' }, this.lineChart())),
      h('div', { class: 'lab-results__panel lab-results__panel--table', dataset: { labPanel: 'table' } }, this.frequencyTable(st)),
    );
    const scroller = el.querySelector('.lab-chart__scroll');
    if (scroller) scroller.scrollLeft = keepScroll;
  }

  // ---------------------------------------------------------------- 理論・発見
  renderTheoryPanel() {
    const el = this.theoryEl;
    clearElement(el);
    const s = this.session;
    const t = targetStats(s, s.observation.targetId);
    const show = s.showTheory;
    const pred = s.ratioPrediction();
    const rows = [
      ['条件に合った回数', `${num(t.hits)}回`, 'hits'],
      ['条件に合わなかった回数', `${num(t.misses)}回`, 'misses'],
      ['相対度数（実験結果）', formatRatio(t.relative, this.ui.format), 'relative'],
    ];
    el.append(
      h('div', { class: 'lab-theory-panel__head' },
        h('h2', { class: 'lab-panel__title' }, '理論・発見'),
        h('button', {
          type: 'button',
          class: `btn btn--small lab-theory-toggle ${show ? 'btn--primary' : 'btn--secondary'}`,
          'aria-pressed': String(show),
          dataset: { labTheoryToggle: '' },
          onClick: () => { s.showTheory = !s.showTheory; this.refresh(); },
        }, show ? '理論値を表示中（タップで隠す）' : '理論値を表示'),
        h('button', {
          type: 'button', class: 'btn btn--small btn--secondary', dataset: { labWhy: '' }, onClick: () => this.openTheory(),
        }, 'なぜこの確率になるの？')),
      h('div', { class: 'lab-target-card', dataset: { labTargetCard: t.target.id } },
        h('p', { class: 'lab-target-card__title' }, `観察する条件：「${t.target.label}」`),
        h('dl', { class: 'lab-target-card__list' }, rows.map(([k, v, key]) => [h('dt', {}, k), h('dd', { dataset: { labStat: key } }, v)]),
          show ? [h('dt', {}, '理論上の確率'), h('dd', { dataset: { labStat: 'theory' } }, frac(t.theory.probability), `（約${formatRatio(t.theory.probability.value, this.ui.format)}）`)] : null,
          show ? [h('dt', {}, '理論値との差'), h('dd', { dataset: { labStat: 'diff' } }, formatPoints(t.diffPoints))] : null),
        // 予想・実験結果・理論上の確率の比較
        pred !== null ? h('p', { class: 'lab-compare', dataset: { labCompare: '' } },
          `あなたの予想：${pred}％　／　実験結果：${formatRatio(t.relative)}${show ? `　／　理論上の確率：${formatRatio(t.theory.probability.value)}` : ''}`) : null),
    );
    const comments = [trialComment(s.totalTrials)];
    if (show) comments.push(theoryComment(t));
    if (show && this.exp.showsStreak(s.config) && s.streak.length >= 3) {
      comments.push('表が何回続いても、次に表が出る確率は1/2、裏が出る確率も1/2だよ。');
    }
    el.append(h('ul', { class: 'lab-comments', dataset: { labComments: '' } }, comments.map((c) => h('li', {}, c))));
    if (show) {
      el.append(h('p', { class: 'lab-discovery', dataset: { labDiscovery: '' } }, '💡 ', this.exp.discovery(s.config, s.observation.distributionId)));
    } else {
      el.append(h('p', { class: 'lab-theory-hidden' }, '理論値は隠しています。予想してから実験し、あとで「理論値を表示」で比べてみよう。'));
    }
  }

  openTheory() {
    openTheoryView({ screens: this.screens, session: this.session, onTheoryShown: () => this.refresh() });
  }

  // ---------------------------------------------------------------- 操作
  selectBar(categoryId) {
    const s = this.session;
    const dist = s.distribution();
    this.ui.selectedBar = categoryId;
    const cat = distributionStats(s, dist.id).categories.find((c) => c.id === categoryId);
    if (cat) s.setObservation({ targetId: categoryTargetId(dist, cat) });
    sfx('select');
    this.refresh();
  }

  /** 分類を変えると、観察する条件もその分類の項目にする（理論の表のマスの内容と強調をそろえる）。実験結果はそのまま */
  changeDistribution(id) {
    const dist = this.session.distributions().find((d) => d.id === id);
    if (this.session.setObservation({ distributionId: id, ...(dist?.defaultTarget ? { targetId: dist.defaultTarget } : {}) })) {
      this.ui.selectedBar = null;
      this.refresh();
    }
  }

  changeTarget(targetId) {
    if (this.session.setObservation({ targetId })) this.refresh();
  }

  async changeConfig(fieldId, value) {
    const s = this.session;
    if (this.busy || s.config[fieldId] === value) return;
    if (s.totalTrials > 0) {
      const ok = await this.screens.confirm({
        title: '実験条件の変更', message: '実験条件を変更すると、これまでの実験結果がリセットされます。', okLabel: '変更する', cancelLabel: 'やめる',
      });
      if (!ok || s.status === 'disposed') return;
    }
    s.applyConfig({ ...s.config, [fieldId]: value });
    this.ui.selectedBar = null;
    this.refresh();
  }

  async reset() {
    const s = this.session;
    if (this.busy || s.totalTrials === 0) return;
    const ok = await this.screens.confirm({
      title: 'リセット', message: '実験結果をリセットしますか？', okLabel: 'リセットする', cancelLabel: 'やめる', okSfx: 'reset',
    });
    if (!ok || s.status === 'disposed' || this.busy) return;
    s.reset();
    this.ui.selectedBar = null;
    this.refresh();
  }

  /** n 回の実験を加える。演出の間は実験・リセットを受け付けない（連打で二重に実行しない） */
  run(n) {
    const s = this.session;
    if (this.busy) return;
    const generation = s.generation;
    const { added } = s.run(n);
    if (!added) return;
    const single = added === 1;
    const coin = this.exp.id === 'lab-coin';
    s.setStatus('animating');
    this.ui.rolling = true;
    sfx(single ? (coin ? 'labCoinToss' : 'labDiceRoll') : 'labBatch');
    this.renderStage();
    this.renderSettings();
    this.zoomRender?.();
    const ms = reducedMotion() ? LAB_TIMING.reducedMs : single ? LAB_TIMING.singleMs : LAB_TIMING.batchMs;
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (s.status === 'disposed' || generation !== s.generation) return;
      this.ui.rolling = false;
      s.setStatus('idle');
      sfx(single ? (coin ? 'labCoinLand' : 'labDiceLand') : 'labBatchDone');
      this.refresh();
    }, ms);
    this.timers.add(timer);
  }

  async back() {
    if (this.session.totalTrials > 0) {
      const ok = await this.screens.confirm({
        title: '実験の終了', message: '実験を終了しますか？ 今回の実験結果は保存されません。', okLabel: '終了する', cancelLabel: 'つづける',
      });
      if (!ok) return;
    }
    this.o.onBack();
  }

  // ---------------------------------------------------------------- グラフの拡大（授業での実演）
  openZoom() {
    const s = this.session;
    const body = h('div', { class: 'lab-zoom', dataset: { labZoomView: '' } });
    const fullscreenBtn = document.fullscreenEnabled ? h('button', {
      type: 'button',
      class: 'btn btn--small btn--secondary',
      dataset: { labFullscreen: '' },
      onClick: () => {
        if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
        else this.zoomModal?.element.requestFullscreen?.().catch(() => {});
      },
    }, '全画面') : null;
    this.zoomRender = () => {
      if (!body.isConnected) return;
      const st = distributionStats(s, s.observation.distributionId);
      const target = s.target();
      const configText = this.exp.configFields.map((f) => f.options.find((o) => o.value === s.config[f.id])?.label).join('・');
      const last = s.lastOutcome && !this.ui.rolling ? this.exp.outcomeLabel(s.lastOutcome.values) : this.ui.rolling ? '…' : '―';
      const chart = this.ui.zoomChart === 'bar' ? this.barChart().svg : this.lineChart(760);
      body.replaceChildren(
        h('div', { class: 'lab-zoom__info' },
          h('span', { class: 'lab-zoom__name' }, `${this.exp.icon} ${this.exp.name}（${configText}）`),
          h('span', { class: 'lab-zoom__trials', dataset: { labZoomTrials: String(s.totalTrials) } }, `実験回数 ${num(s.totalTrials)}回`),
          h('span', { class: 'lab-zoom__last' }, `最後の結果：${last}`)),
        h('div', { class: 'lab-zoom__controls' },
          h('div', { class: 'lab-seg lab-seg--small', role: 'group', 'aria-label': 'グラフの種類' }, [['bar', '棒グラフ'], ['line', '折れ線グラフ']].map(([v, label]) => h('button', {
            type: 'button',
            class: `lab-seg__btn${this.ui.zoomChart === v ? ' is-selected' : ''}`,
            'aria-pressed': String(this.ui.zoomChart === v),
            dataset: { labZoomChart: v, sfx: 'select' },
            onClick: () => { this.ui.zoomChart = v; this.zoomRender(); },
          }, label))),
          h('button', {
            type: 'button',
            class: `btn btn--small lab-theory-toggle ${s.showTheory ? 'btn--primary' : 'btn--secondary'}`,
            'aria-pressed': String(s.showTheory),
            dataset: { labZoomTheory: '' },
            onClick: () => { s.showTheory = !s.showTheory; this.refresh(); },
          }, s.showTheory ? '理論値を表示中' : '理論値を表示'),
          fullscreenBtn),
        h('h3', { class: 'lab-chart__title' }, this.ui.zoomChart === 'bar' ? `${st.distribution.label}の分布` : `「${target.label}」の相対度数の変化`),
        renderLegend({ theory: s.showTheory, prediction: this.ui.zoomChart === 'line' && s.ratioPrediction() !== null, line: this.ui.zoomChart === 'line' }),
        h('div', { class: 'lab-zoom__chart' }, chart),
        this.renderRunButtons('lab-run--zoom'),
      );
    };
    this.zoomModal = this.screens.openModal({
      title: 'グラフの拡大',
      className: 'modal--lab-zoom',
      body,
      actionsInHeader: true,
      actions: [{ label: 'とじる', id: 'close-zoom', sfx: 'cancel', onClick: (close) => close() }],
      onClose: () => {
        this.zoomRender = null;
        this.zoomModal = null;
        if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      },
    });
    this.zoomRender();
  }

  /** 画面を離れるとき：タイマー・演出・効果音の予約を止め、セッションを破棄する */
  dispose() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.zoomRender = null;
    this.session.dispose();
    soundManager.cancelScheduled();
    if (typeof document !== 'undefined' && document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  }
}
