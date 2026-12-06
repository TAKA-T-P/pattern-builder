/**
 * 確率実験室：実験画面（全6種類の実験で共通。第7-A段階 Ver. 0.8.0、第7-B段階 Ver. 0.8.1、テーマ実験の中で使うための設定は Ver. 0.8.2）。
 *
 * 実験設定（条件・観察する結果・予想）→ 実験（1回・10回・100回・1000回を加算）→ 結果（度数表・棒グラフ・折れ線グラフ）
 * → 理論（理論値の表示・「なぜこの確率になるの？」）を、同じ画面で自由に行き来できる（順番に進める必要はない）。
 * 結果は保存しない。スコア・称号・当たりの演出・不正解の音はない。
 *
 * 状態は LabSession（js/lab/lab-session.js）が正本。画面の再描画で乱数を作り直すことはしない。
 * 第7-B段階：条件の入力欄（＋・－・ルーレットの区画）、玉・くじ・じゃんけん・ルーレットの演出、
 * くじの「引く順番ごとの比較」（条件別比較）、比較実験（玉：戻す・戻さない、じゃんけん：2人・3人）への入口、
 * 外部の設定データ（テーマ実験の準備）からの初期化。
 */
import { h, clearElement } from '../utils/helpers.js';
import { sfx, soundManager } from '../audio/sound-manager.js';
import { LAB_LIMITS, LAB_TIMING } from '../lab/lab-config.js';
import { categoryTargetId, targetIdOf } from '../lab/lab-theory.js';
import {
  conditionGroupStats, distributionStats, formatPoints, formatRatio, lineSeries, targetStats, theoryComment, trialComment,
} from '../lab/lab-stats.js';
import {
  SERIES_COLORS, SERIES_DASH, renderBarChart, renderLegend, renderLineChart, renderSeriesLegend,
} from './lab-charts.js';
import { renderApparatus } from './lab-figures.js';
import { nextVisualState, renderVisual } from '../lab/visuals/index.js';
import { comparisonTypesFor } from '../lab/comparison-session.js';
import { applyPresetToSession } from '../lab/lab-preset.js';
import {
  batchPlan, graphDuration, graphPrefs, replayFrameMs, replayFrames, sessionAt,
} from '../lab/lab-replay.js';
import {
  configSummary, notify, planConfigChange, renderConfigFields,
} from './lab-config-fields.js';
import { LabComparisonScreen } from './lab-comparison-screen.js';
import { openTheoryView } from './lab-theory-view.js';
import { renderFraction, mathifyText } from './fraction-view.js';
import { renderSoundToggle } from './sound-toggle.js';

const frac = (p, size = 'sm') => renderFraction({ numerator: p.numerator, denominator: p.denominator }, { size, integerWhenWhole: true });
const num = (n) => n.toLocaleString('ja-JP');

/** グラフの変化の設定を読む・変える（Ver. 0.8.2：テーマ実験は開始時に変え、終了時に元に戻す） */
export function graphMotionPreference() {
  return graphPrefs.animate;
}

export function setGraphMotionPreference(value) {
  graphPrefs.animate = Boolean(value);
}

function reducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** 選んでいる分類に合わせた、最後の結果の計算（例：3＋4＝7） */
export function outcomeDetail(session, values) {
  const exp = session.experiment;
  if (exp.describeOutcome) return exp.describeOutcome(session.config, values, session.observation.distributionId);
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
   * @param {object} o { screens, session, onBack(), onHelp(), preset（外部の設定データ。lab-preset.js）, rngFactory(),
   *   theme（Ver. 0.8.2 テーマ実験から開くとき）: { slot（観察ガイドを入れる要素）, onUpdate()（描き直したとき）, onBackRequest()（もどる）,
   *   backLabel, lockConfig（実験条件を固定）, hidePrediction（テーマの予想を使う）, hideComparisonEntry, keepSession（破棄しない）, initialTab } }
   */
  constructor(container, o) {
    this.container = container;
    this.o = o;
    this.screens = o.screens;
    this.session = o.session;
    this.ui = {
      valueMode: 'relative', scale: 'auto', format: 'percent', tab: 'bar', zoomChart: 'bar', selectedBar: null, rolling: false, phase: 'idle', visualState: null, notice: null,
      // グラフの変化の表示中：{ kind: 'batch' | 'replay', ... }。frame は再生中に表示している時点（null ならいまの結果）
      anim: null, frame: null,
    };
    this.animTimer = null;
    this.timers = new Set();
    this.zoomModal = null;
    this.comparison = null;
    if (o.preset) applyPresetToSession(this.session, o.preset);
    this.theme = o.theme ?? null;
    if (this.theme?.initialTab) this.ui.tab = this.theme.initialTab;
    this.mount();
    this.refresh();
    if (o.preset?.mode === 'comparison') this.openComparison(o.preset.comparisonType, { targetId: o.preset.targetId, baseConfig: o.preset.config });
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
    this.root = h('div', { class: `lab lab-play lab-theme--${exp.id.replace('lab-', '')}`, dataset: { labPlay: exp.id } },
      h('header', { class: 'topbar lab-topbar' },
        h('button', {
          type: 'button', class: 'btn btn--ghost btn--icon topbar__back', onClick: () => this.back(), 'aria-label': this.theme ? 'テーマ実験を終了する' : '実験選択へ戻る', dataset: { action: 'back', sfx: 'cancel' },
        }, this.theme?.backLabel ?? '‹ もどる'),
        h('h1', { class: 'topbar__title lab-topbar__title' }, `${exp.icon} ${exp.name}`),
        h('div', { class: 'lab-topbar__tools' },
          renderSoundToggle('lab-topbar__sound'),
          h('button', {
            type: 'button', class: 'btn btn--ghost btn--icon', 'aria-label': 'あそびかた', title: 'あそびかた', onClick: () => this.o.onHelp?.(), dataset: { action: 'lab-help' },
          }, '？'))),
      this.theme?.slot ?? null,
      this.theme ? null : h('p', { class: 'lab-play__intro' }, exp.intro),
      exp.assumption ? h('p', { class: 'lab-play__assumption', dataset: { labAssumption: '' } }, `※ ${exp.assumption}`) : null,
      h('div', { class: 'lab-play__grid' },
        h('div', { class: 'lab-play__left' }, this.settingsEl, this.stageEl),
        h('div', { class: 'lab-play__right' }, this.resultsEl, this.theoryEl)));
    this.container.append(this.root);
    mathifyText(this.root);
  }

  /** すべての部分を描き直す（状態から作る。乱数は使わない） */
  refresh() {
    if (this.session.status === 'disposed') return;
    this.renderSettings();
    this.renderStage();
    this.renderResults();
    this.renderTheoryPanel();
    this.mathify();
    this.zoomRender?.();
    this.theme?.onUpdate?.();
  }

  /** 説明文・コメント・発見の中の分数を縦型にする（Ver. 0.8.3） */
  mathify() {
    mathifyText(this.settingsEl);
    mathifyText(this.resultsEl);
    mathifyText(this.theoryEl);
  }

  get busy() {
    return this.session.status !== 'idle';
  }

  /** グラフ・度数表・観察する条件の集計に使う結果（1回目からの変化の再生中は、その時点の結果） */
  statSession() {
    return this.ui.frame ? sessionAt(this.session, this.ui.frame) : this.session;
  }

  // ---------------------------------------------------------------- 実験設定（条件・観察する結果・予想）
  renderSettings() {
    const s = this.session;
    const el = this.settingsEl;
    const open = el.querySelector('details.lab-predict')?.open ?? false;
    clearElement(el);
    if (this.theme?.lockConfig) {
      // テーマ実験：テーマの目的に関係する条件は固定（変えられないことを表示する）
      el.append(h('div', { class: 'lab-field lab-locked', dataset: { labLocked: '' } },
        h('span', { class: 'lab-field__label' }, '実験条件（このテーマでは固定）'),
        h('p', { class: 'lab-locked__value' }, `🔒 ${configSummary(this.exp, s.config)}`)));
    } else {
      el.append(...renderConfigFields({
        experiment: this.exp, config: s.config, busy: this.busy, onChange: (patch) => this.changeConfig(patch),
      }));
    }
    if (this.ui.notice) el.append(h('p', { class: 'lab-notice', role: 'status', dataset: { labNotice: '' } }, this.ui.notice));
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
    if (!this.theme?.hidePrediction) el.append(this.renderPrediction(open));
  }

  renderTargetPicker() {
    const s = this.session;
    const defs = this.exp.targets(s.config);
    const current = s.target();
    const [baseId] = s.observation.targetId.split(':');
    const currentDef = defs.find((d) => d.id === baseId && !s.observation.targetId.startsWith('cat:'));
    const shown = defs.filter((d) => !d.hidden);
    const groups = [...new Set(shown.map((d) => d.group))];
    const select = h('select', {
      class: 'lab-select-input',
      'aria-label': '観察する条件',
      dataset: { labTarget: '' },
      onChange: (e) => {
        const def = defs.find((d) => d.id === e.target.value);
        if (def) this.changeTarget(targetIdOf(def));
      },
    },
    currentDef && !currentDef.hidden ? null : h('option', { value: '', selected: true }, `（グラフで選んだ）${current?.label ?? ''}`),
    groups.map((g) => h('optgroup', { label: g }, shown.filter((d) => d.group === g).map((d) => h('option', {
      value: d.id, selected: currentDef?.id === d.id,
    }, d.param ? (d.optionLabel ?? d.label('○')) : d.label)))));
    const paramSelect = currentDef?.param && !currentDef.hidden ? h('select', {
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
    // 条件別比較の予想（くじ：どの順番で引く人が当たりやすいか）
    for (const g of this.groups()) {
      const gp = s.predictions.group?.[g.id] ?? null;
      const label = gp === null ? '予想なし' : g.predictOptions.find((x) => x.value === gp)?.label ?? '予想なし';
      children.push(h('p', { class: 'lab-predict__q' }, g.predictQuestion));
      if (can) {
        children.push(h('div', { class: 'lab-seg lab-seg--wrap', role: 'group', 'aria-label': g.predictQuestion },
          g.predictOptions.map((opt) => h('button', {
            type: 'button',
            class: `lab-seg__btn${gp === opt.value ? ' is-selected' : ''}`,
            'aria-pressed': String(gp === opt.value),
            dataset: { labPredictGroup: opt.value, sfx: 'select' },
            onClick: () => { s.setGroupPrediction(g.id, gp === opt.value ? null : opt.value); this.refresh(); },
          }, opt.label)),
          h('button', {
            type: 'button', class: 'lab-seg__btn', disabled: gp === null, dataset: { labPredictGroup: 'none', sfx: 'deselect' }, onClick: () => { s.setGroupPrediction(g.id, null); this.refresh(); },
          }, '予想しない')));
      } else {
        children.push(h('p', { class: 'lab-predict__value', dataset: { labPredictGroupValue: '' } }, `あなたの予想：${label}`));
      }
    }
    return h('details', { class: 'lab-predict', open }, ...children);
  }

  /** 条件別比較（くじの引く順番ごとの当たりなど） */
  groups() {
    return this.exp.conditionGroups?.(this.session.config) ?? [];
  }

  // ---------------------------------------------------------------- 実験エリア
  renderStage() {
    const s = this.session;
    const el = this.stageEl;
    clearElement(el);
    const last = s.lastOutcome;
    const visual = Boolean(this.exp.visual);
    // 新しい4実験：演出中も結果（先に乱数で決めたもの）を渡し、図の中で順に見せる。一括実験の間は袋などを揺らすだけ
    const hidden = visual ? this.ui.phase === 'batch' : this.ui.rolling;
    const values = hidden || !last ? null : last.values;
    if (visual) {
      el.append(renderVisual(s, {
        values: last && this.ui.phase !== 'batch' ? last.values : null, phase: last ? this.ui.phase : 'idle', wheelState: this.ui.visualState,
      }));
    } else {
      el.append(renderApparatus(s, { values, rolling: this.ui.rolling }));
    }
    const playing = visual ? this.ui.phase === 'play' || this.ui.phase === 'batch' : this.ui.rolling;
    const detail = values && !playing ? outcomeDetail(s, values) : null;
    el.append(h('div', { class: 'lab-last', 'aria-live': 'polite', dataset: { labLast: last ? last.key : '' } },
      playing ? h('span', { class: 'lab-last__main' }, '実験中…')
        : last ? [
          h('span', { class: 'lab-last__label' }, '最後の結果'),
          h('span', { class: 'lab-last__main' }, this.exp.outcomeLabel(last.values, s.config)),
          detail.parts.length > (visual ? 0 : 1) ? h('span', { class: 'lab-last__parts' }, detail.parts.join('　')) : null,
          detail.calc ? h('span', { class: 'lab-last__calc', dataset: { labCalc: '' } }, detail.calc) : null,
        ] : h('span', { class: 'lab-last__label' }, 'まだ実験していません')));
    const parts = this.exp.partNames(s.config).length;
    el.append(h('div', { class: 'lab-count' },
      h('span', { class: 'lab-count__label' }, '実験回数'),
      h('span', { class: 'lab-count__value', dataset: { labTrials: String(s.totalTrials) } }, `${num(s.totalTrials)}回`),
      parts > 1 && !visual ? h('span', { class: 'lab-count__sub' }, `（${this.exp.unitNoun}を${this.exp.id === 'lab-coin' ? '投げた' : '振った'}延べ回数：${num(s.totalTrials * parts)}回）`) : null,
      s.synthetic ? h('span', { class: 'lab-count__synthetic', dataset: { labSynthetic: '' } }, '開発者のテスト用データ') : null));
    // 直近の結果
    if (s.recent.length && !playing) {
      el.append(h('div', { class: 'lab-recent', 'aria-label': '直近の結果' },
        h('span', { class: 'lab-recent__label' }, '直近の結果'),
        h('ol', { class: 'lab-recent__list' }, s.recent.map((i) => h('li', { class: 'lab-recent__chip' }, this.exp.outcomeLabel(s.outcomes[i].values, s.config))))));
    }
    // 連続出現（コイン1枚）。次に出やすくなるような説明はしない
    if (this.exp.showsStreak(s.config) && s.streak.length >= 2 && !this.ui.rolling) {
      const label = this.exp.outcomeLabel(s.outcomes[s.indexByKey.get(s.streak.key)].values);
      el.append(h('p', { class: 'lab-streak', dataset: { labStreak: String(s.streak.length) } }, `${label}が${s.streak.length}回連続で出ています！`));
    }
    el.append(this.renderRunButtons());
    // 比較実験（玉：戻す・戻さない、じゃんけん：2人・3人）
    const types = this.theme?.hideComparisonEntry ? [] : comparisonTypesFor(this.exp.id);
    if (types.length) {
      el.append(h('div', { class: 'lab-compare-entry' }, types.map((type) => h('button', {
        type: 'button',
        class: 'btn btn--secondary lab-compare-entry__btn',
        disabled: this.busy,
        dataset: { labCompareOpen: type.id, sfx: 'confirm' },
        onClick: () => this.openComparison(type.id),
      }, `⚖ ${type.button}`))));
    }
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
      }, '⛶ グラフを拡大'),
      this.graphMotionControls());
  }

  /** グラフの変化：アニメーションの設定と「1回目からの変化を見る」（拡大表示でも使う） */
  graphMotionControls() {
    const s = this.session;
    const on = graphPrefs.animate;
    return h('div', { class: 'lab-motion' },
      h('button', {
        type: 'button',
        class: `btn btn--small lab-motion__toggle ${on ? 'btn--primary' : 'btn--secondary'}`,
        'aria-pressed': String(on),
        title: 'オンにすると、10回・100回・1,000回の実験で、グラフが変化していく様子を見られます',
        dataset: { labGraphAnim: on ? 'on' : 'off', sfx: 'select' },
        onClick: () => { graphPrefs.animate = !graphPrefs.animate; this.refresh(); },
      }, `🎞 グラフの変化を見る：${on ? 'オン' : 'オフ'}`),
      h('button', {
        type: 'button',
        class: 'btn btn--small btn--secondary lab-motion__replay',
        disabled: this.busy || s.totalTrials < 2,
        title: s.totalTrials < 2 ? '2回以上実験すると見られます' : '',
        dataset: { labReplay: '', sfx: 'none' },
        onClick: () => this.replay(),
      }, '▶ 1回目からの変化を見る'));
  }

  /** グラフの変化を表示している間の案内と、止めるボタン */
  motionStatus() {
    const a = this.ui.anim;
    if (!a) return null;
    const replay = a.kind === 'replay';
    const text = replay
      ? `▶ 1回目からの変化：${num(this.ui.frame?.trials ?? 0)}回目までの結果（全${num(a.total)}回）`
      : `🎞 グラフの変化を表示中：${num(a.done)}回／${num(a.total)}回`;
    return h('div', { class: `lab-motion-status${replay ? ' is-replay' : ''}`, dataset: { labMotion: a.kind, labMotionTrials: String(replay ? this.ui.frame?.trials ?? 0 : a.done) } },
      h('span', { class: 'lab-motion-status__text' }, text),
      h('button', {
        type: 'button', class: 'btn btn--small btn--secondary', dataset: { labMotionStop: '', sfx: 'none' }, onClick: () => this.stopMotion(),
      }, replay ? '■ 再生を止める' : '⏭ 結果まで進める'));
  }

  barChart() {
    const s = this.statSession();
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
    const s = this.statSession();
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
    const s = this.statSession();
    const { svg, st } = this.barChart();
    const target = s.target();
    const groups = this.groups();
    const tabs = [['bar', '棒グラフ'], ['line', '折れ線グラフ'], ['table', '度数表'], ...groups.map((g) => [`group-${g.id}`, g.label])];
    if (!tabs.some(([id]) => id === this.ui.tab)) this.ui.tab = 'bar';
    el.dataset.tab = this.ui.tab.startsWith('group-') ? 'group' : this.ui.tab;
    el.append(
      h('h2', { class: 'lab-panel__title' }, '実験結果'),
      this.chartToolbar(),
      // el.append は null を文字列 "null" にするので、表示中のときだけ加える
      ...[this.motionStatus()].filter(Boolean),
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
      ...groups.map((g) => h('div', { class: 'lab-results__panel lab-results__panel--group', dataset: { labPanel: `group-${g.id}` } }, this.groupPanel(g))),
    );
    const scroller = el.querySelector('.lab-chart__scroll');
    if (scroller) scroller.scrollLeft = keepScroll;
  }

  /**
   * 条件別比較（くじの引く順番ごとの当たりの割合）：表と折れ線グラフ（人ごとの線。理論値は全員共通）。
   * 度数分布ではないので「合計100％」は表示しない。
   */
  groupPanel(g, width) {
    const s = this.statSession();
    const gs = conditionGroupStats(s, g);
    const show = s.showTheory;
    const f = this.ui.format;
    const series = g.rows.map((row, i) => ({
      points: lineSeries(s, row.id), color: SERIES_COLORS[i], dash: SERIES_DASH[i], label: row.short, key: `group-${i}`,
    }));
    const theoryValues = [...new Set(gs.rows.map((r) => r.theory.value))];
    const pred = s.predictions.group?.[g.id] ?? null;
    const predLabel = pred === null ? null : g.predictOptions.find((x) => x.value === pred)?.label;
    return [
      h('h3', { class: 'lab-chart__title' }, g.title),
      h('div', { class: 'lab-freq__wrap' }, h('table', { class: 'lab-freq lab-freq--group', dataset: { labGroupTable: g.id } },
        h('thead', {}, h('tr', {},
          h('th', { scope: 'col' }, '順番'), h('th', { scope: 'col' }, '当たった回数'), h('th', { scope: 'col' }, '相対度数'),
          show ? h('th', { scope: 'col' }, '理論値') : null, show ? h('th', { scope: 'col' }, '理論値との差') : null)),
        h('tbody', {}, gs.rows.map((r, i) => h('tr', { dataset: { labGroupRow: String(i) } },
          h('th', { scope: 'row' }, h('span', { class: 'lab-series-dot', style: { background: SERIES_COLORS[i] }, 'aria-hidden': 'true' }), r.label),
          h('td', { dataset: { labGroupHits: '' } }, `${num(r.hits)}回`),
          h('td', {}, formatRatio(r.relative, f)),
          show ? h('td', {}, frac(r.theory), ' ', h('small', {}, formatRatio(r.theory.value, f))) : null,
          show ? h('td', {}, formatPoints(r.diffPoints)) : null))))),
      h('p', { class: 'lab-freq__note', dataset: { labGroupNote: '' } }, `実験回数：${num(gs.trials)}回（どの行も、分母は実験回数）。${g.note}`),
      predLabel ? h('p', { class: 'lab-compare' }, `あなたの予想：${predLabel}`) : null,
      renderSeriesLegend([
        ...g.rows.map((row, i) => ({ label: row.short, color: SERIES_COLORS[i], dash: SERIES_DASH[i], key: `group-${i}` })),
        ...(show ? [{ label: theoryValues.length === 1 ? '理論上の確率（全員共通）' : '理論上の確率', color: '#D97706', theory: true, key: 'theory' }] : []),
      ]),
      h('div', { class: 'lab-chart__line' }, renderLineChart({
        series,
        theories: show ? theoryValues.map((v) => ({ value: v, color: '#D97706', key: 'theory' })) : [],
        formatTick: (v) => (f === 'decimal' ? v.toFixed(2) : `${Math.round(v * 100)}%`),
        ariaLabel: `${g.title}の変化`,
        width,
      })),
    ];
  }

  // ---------------------------------------------------------------- 理論・発見
  renderTheoryPanel() {
    const el = this.theoryEl;
    clearElement(el);
    const s = this.session;
    const v = this.statSession();
    const t = targetStats(v, s.observation.targetId);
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
    const comments = [trialComment(v.totalTrials), ...(this.exp.hints?.(s.config, s.observation.distributionId) ?? [])];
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
    // 既定の観察対象がこの条件では使えないとき（例：赤玉が1個しかなく「赤と赤」がない）は、分類だけ変える
    if (this.session.setObservation({ distributionId: id, ...(dist?.defaultTarget ? { targetId: dist.defaultTarget } : {}) })
      || this.session.setObservation({ distributionId: id })) {
      this.ui.selectedBar = null;
      this.refresh();
    }
  }

  changeTarget(targetId) {
    if (this.session.setObservation({ targetId })) this.refresh();
  }

  /** 実験条件を変える（結果があれば確認してからリセット）。変えられないときは理由を案内し、ほかの設定を黙って変えない */
  async changeConfig(patch) {
    const s = this.session;
    if (this.busy) return;
    if (Object.entries(patch).every(([k, v]) => JSON.stringify(s.config[k]) === JSON.stringify(v))) return;
    const plan = planConfigChange(this.exp, s.config, patch);
    if (plan.guard) {
      await notify(this.screens, 'この設定にはできません', plan.guard);
      return;
    }
    if (!plan.config) return;
    if (s.totalTrials > 0) {
      const ok = await this.screens.confirm({
        title: '実験条件の変更', message: '実験条件を変更すると、これまでの実験結果がリセットされます。', okLabel: '変更する', cancelLabel: 'やめる',
      });
      if (!ok || s.status === 'disposed' || this.busy) return;
    }
    s.applyConfig(plan.config);
    this.ui.selectedBar = null;
    this.ui.notice = plan.notice;
    this.ui.visualState = null;
    this.ui.phase = 'idle';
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
    this.ui.visualState = null;
    this.ui.phase = 'idle';
    this.refresh();
  }

  /** n 回の実験を加える。演出の間は実験・リセットを受け付けない（連打で二重に実行しない） */
  run(n) {
    const s = this.session;
    if (this.busy) return;
    if (graphPrefs.animate && n > 1) {
      this.runWithGraphMotion(n);
      return;
    }
    const generation = s.generation;
    const { added } = s.run(n);
    if (!added) return;
    const single = added === 1;
    const exp = this.exp;
    const reduced = reducedMotion();
    s.setStatus('animating');
    // 効果音：1回の実験は実験ごとの音、一括実験は開始と完了の2回だけ（1000回分は鳴らさない）
    const coin = exp.id === 'lab-coin';
    const sounds = exp.sounds ?? (coin ? { start: 'labCoinToss', end: 'labCoinLand' } : { start: 'labDiceRoll', end: 'labDiceLand' });
    if (exp.visual) {
      this.ui.phase = single && !reduced ? 'play' : 'batch';
      this.ui.visualState = nextVisualState(this.ui.visualState, s, single && !reduced);
    } else {
      this.ui.rolling = true;
    }
    sfx(single ? sounds.start : 'labBatch');
    if (single && !reduced) {
      for (const cue of exp.soundCues?.(s.config) ?? []) {
        const t = setTimeout(() => {
          this.timers.delete(t);
          if (s.status === 'animating' && generation === s.generation) sfx(cue.id);
        }, cue.at);
        this.timers.add(t);
      }
    }
    this.renderStage();
    this.renderSettings();
    this.zoomRender?.();
    const singleMs = exp.singleMs?.(s.config) ?? LAB_TIMING.singleMs;
    const ms = reduced ? LAB_TIMING.reducedMs : single ? singleMs : LAB_TIMING.batchMs;
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (s.status === 'disposed' || generation !== s.generation) return;
      this.ui.rolling = false;
      this.ui.phase = 'static';
      s.setStatus('idle');
      const end = single ? sounds.end : 'labBatchDone';
      if (end) sfx(end);
      this.refresh();
    }, ms);
    this.timers.add(timer);
  }

  // ---------------------------------------------------------------- グラフの変化（Ver. 0.8.1 追加）
  /** グラフの変化の表示中に描き直す部分（実験の図は描き直さず、実験回数だけを更新する。演出が途切れないように） */
  renderMotionFrame() {
    const s = this.session;
    const count = this.stageEl.querySelector('[data-lab-trials]');
    if (count) {
      count.dataset.labTrials = String(s.totalTrials);
      count.textContent = `${num(s.totalTrials)}回`;
    }
    this.renderResults();
    this.renderTheoryPanel();
    mathifyText(this.resultsEl);
    mathifyText(this.theoryEl);
    this.zoomRender?.();
    this.theme?.onUpdate?.();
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

  /**
   * 一括実験を少しずつ実際に行い、そのたびにグラフを描き直す（結果は各回の乱数で決まる。まとめて行う場合と同じ実験）。
   * 「結果まで進める」で、残りをまとめて行って終える。
   */
  runWithGraphMotion(n) {
    const s = this.session;
    const count = Math.min(Math.max(0, Math.floor(n)), s.remaining);
    if (this.busy || count === 0) return;
    const plan = batchPlan(count, LAB_TIMING.graphFrames);
    const frameMs = Math.max(16, Math.round(graphDuration(count) / plan.length));
    const generation = s.generation;
    const exp = this.exp;
    s.setStatus('animating');
    this.ui.anim = { kind: 'batch', total: count, done: 0, plan, index: 0 };
    if (exp.visual) this.ui.phase = 'batch';
    else this.ui.rolling = true;
    sfx('labBatch');
    this.renderStage();
    this.renderSettings();
    const step = () => {
      const a = this.ui.anim;
      if (s.status === 'disposed' || generation !== s.generation || !a || a.kind !== 'batch') return;
      const chunk = a.skip ? a.plan.slice(a.index).reduce((x, y) => x + y, 0) : a.plan[a.index];
      a.index = a.skip ? a.plan.length : a.index + 1;
      s.setStatus('idle');
      const { added } = s.run(chunk);
      s.setStatus('animating');
      a.done += added;
      if (a.index >= a.plan.length || added === 0) {
        this.finishMotion('labBatchDone');
        return;
      }
      this.renderMotionFrame();
      this.scheduleMotion(step, frameMs);
    };
    this.renderMotionFrame();
    this.scheduleMotion(step, frameMs);
  }

  /** 1回目からの変化を見る：記録した履歴の時点を順に表示する（実験結果は変えない） */
  replay() {
    const s = this.session;
    if (this.busy || s.totalTrials < 2) return;
    const frames = replayFrames(s, LAB_TIMING.replayFrames);
    if (frames.length < 2) return;
    const frameMs = replayFrameMs(frames.length, LAB_TIMING.replayMs, LAB_TIMING.replayFrameMs);
    const generation = s.generation;
    s.setStatus('animating');
    this.ui.anim = { kind: 'replay', total: s.totalTrials, index: 0, frames };
    this.ui.frame = frames[0];
    sfx('labBatch');
    this.refresh();
    const step = () => {
      const a = this.ui.anim;
      if (s.status === 'disposed' || generation !== s.generation || !a || a.kind !== 'replay') return;
      a.index += 1;
      if (a.index >= a.frames.length) {
        this.finishMotion('labBatchDone');
        return;
      }
      this.ui.frame = a.frames[a.index];
      this.renderMotionFrame();
      this.scheduleMotion(step, frameMs);
    };
    this.scheduleMotion(step, frameMs);
  }

  /** 「結果まで進める」（一括実験の残りをまとめて行う）・「再生を止める」（いまの結果に戻る） */
  stopMotion() {
    const a = this.ui.anim;
    if (!a) return;
    if (this.animTimer) {
      clearTimeout(this.animTimer);
      this.timers.delete(this.animTimer);
      this.animTimer = null;
    }
    if (a.kind === 'batch') {
      const s = this.session;
      a.skip = true;
      const rest = a.plan.slice(a.index).reduce((x, y) => x + y, 0);
      a.index = a.plan.length;
      if (rest > 0) {
        s.setStatus('idle');
        const { added } = s.run(rest);
        s.setStatus('animating');
        a.done += added;
      }
      this.finishMotion('labBatchDone');
    } else {
      sfx('cancel');
      this.finishMotion(null);
    }
  }

  finishMotion(endSound) {
    const s = this.session;
    if (s.status === 'disposed') return;
    const batch = this.ui.anim?.kind === 'batch';
    this.ui.anim = null;
    this.ui.frame = null;
    if (batch) {
      this.ui.rolling = false;
      this.ui.phase = 'static';
      if (this.exp.visual) this.ui.visualState = nextVisualState(this.ui.visualState, s, false);
    }
    s.setStatus('idle');
    if (endSound) sfx(endSound);
    this.refresh();
  }

  async back() {
    if (this.theme?.onBackRequest) {
      this.theme.onBackRequest();
      return;
    }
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
      const configText = configSummary(this.exp, s.config);
      const playing = this.ui.rolling || this.ui.phase === 'play' || this.ui.phase === 'batch';
      const last = s.lastOutcome && !playing ? this.exp.outcomeLabel(s.lastOutcome.values, s.config) : playing ? '…' : '―';
      const group = this.groups().find((g) => `group-${g.id}` === this.ui.zoomChart);
      if (!group && !['bar', 'line'].includes(this.ui.zoomChart)) this.ui.zoomChart = 'bar';
      const chart = group ? this.groupPanel(group, 760) : this.ui.zoomChart === 'bar' ? this.barChart().svg : this.lineChart(760);
      // replaceChildren は null を文字列 "null" にするので、null を除いてから渡す
      body.replaceChildren(...[
        h('div', { class: 'lab-zoom__info' },
          h('span', { class: 'lab-zoom__name' }, `${this.exp.icon} ${this.exp.name}（${configText}）`),
          h('span', { class: 'lab-zoom__trials', dataset: { labZoomTrials: String(s.totalTrials) } }, `実験回数 ${num(s.totalTrials)}回`),
          h('span', { class: 'lab-zoom__last' }, `最後の結果：${last}`)),
        h('div', { class: 'lab-zoom__controls' },
          h('div', { class: 'lab-seg lab-seg--small', role: 'group', 'aria-label': 'グラフの種類' }, [['bar', '棒グラフ'], ['line', '折れ線グラフ'], ...this.groups().map((g) => [`group-${g.id}`, g.label])].map(([v, label]) => h('button', {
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
          fullscreenBtn,
          this.graphMotionControls()),
        this.motionStatus(),
        group ? null : h('h3', { class: 'lab-chart__title' }, this.ui.zoomChart === 'bar' ? `${st.distribution.label}の分布` : `「${target.label}」の相対度数の変化`),
        group ? null : renderLegend({ theory: s.showTheory, prediction: this.ui.zoomChart === 'line' && s.ratioPrediction() !== null, line: this.ui.zoomChart === 'line' }),
        h('div', { class: `lab-zoom__chart${group ? ' lab-zoom__chart--group' : ''}` }, chart),
        this.renderRunButtons('lab-run--zoom'),
      ].filter(Boolean));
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

  // ---------------------------------------------------------------- 比較実験
  /**
   * 比較実験を開く。自由実験の結果（このセッション）はそのまま残し、比較実験は新しい実験A・Bで行う。
   * 比較実験を終えると、自由実験の画面に戻る（自由実験と比較実験の度数は混ぜない）。
   * @param {string} typeId 'replacement' | 'players'
   * @param {object} [o] { targetId, baseConfig }
   */
  openComparison(typeId, o = {}) {
    if (this.busy || this.comparison) return;
    sfx('confirm');
    this.root.hidden = true;
    this.comparison = new LabComparisonScreen(this.container, {
      screens: this.screens,
      typeId,
      experiment: this.exp,
      baseConfig: o.baseConfig ?? this.session.config,
      targetId: o.targetId,
      rngFactory: this.o.rngFactory,
      theory: { get: () => this.session.showTheory, set: (v) => { this.session.showTheory = v; } },
      onHelp: () => this.o.onHelp?.(),
      onExit: () => this.closeComparison(),
    });
  }

  closeComparison() {
    if (!this.comparison) return;
    this.comparison.dispose();
    this.comparison = null;
    this.root.hidden = false;
    this.refresh();
  }

  /** 画面を離れるとき：タイマー・演出・効果音の予約を止め、セッションを破棄する */
  dispose() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.zoomRender = null;
    this.comparison?.dispose();
    this.comparison = null;
    if (!this.theme?.keepSession) this.session.dispose();
    soundManager.cancelScheduled();
    if (typeof document !== 'undefined' && document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  }
}
