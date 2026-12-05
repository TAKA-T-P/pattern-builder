/**
 * 確率実験室：実験条件の入力欄（自由実験・比較実験で共通。Ver. 0.8.1）。
 *
 * 入力欄の種類（実験の configFields(config) が返す）
 * - 選択（options）：コインの枚数・取り出す個数・じゃんけんの人数 など
 * - stepper：＋・－で数を変える（玉の個数・くじの本数）。変えると条件が正しくなくなるボタンは押せない
 * - note：合計などの表示
 * - roulette：ルーレットの区画（区画数・区画をタップして色・数字を変える・プリセット）
 * 条件を変えると、これまでの実験結果はリセットされる（確認は呼び出し側で行う）。
 */
import { h } from '../utils/helpers.js';
import { CIRCLED } from '../generators/probability-generator.js';
import {
  COLOR_ORDER, NUMBER_VALUES, ROULETTE_COLORS, ROULETTE_LIMITS, ROULETTE_PRESETS, WHEEL_NAMES, nextSectorValue, resizeSectors,
} from '../lab/experiments/roulette-experiment.js';

/** 実験の入力欄（関数なら条件から作る） */
export function configFieldsOf(experiment, config) {
  return typeof experiment.configFields === 'function' ? experiment.configFields(config) : experiment.configFields;
}

/** 条件の短い説明（グラフの拡大・比較画面の見出し） */
export function configSummary(experiment, config) {
  if (experiment.configSummary) return experiment.configSummary(config);
  return configFieldsOf(experiment, config)
    .filter((f) => f.options)
    .map((f) => f.options.find((o) => o.value === config[f.id])?.label)
    .filter(Boolean)
    .join('・');
}

/** 変更後の条件が正しいか（stepper のボタンを押せるか） */
function validPatch(experiment, config, patch) {
  const adjusted = experiment.adjustConfig ? experiment.adjustConfig(config, patch).patch : patch;
  const next = experiment.normalizeConfig({ ...config, ...adjusted });
  return experiment.validateConfig(next).length === 0;
}

function segField(field, config, o) {
  return h('div', { class: 'lab-field' },
    h('span', { class: 'lab-field__label' }, field.label),
    h('div', { class: 'lab-seg lab-seg--wrap', role: 'group', 'aria-label': field.label }, field.options.map((opt) => h('button', {
      type: 'button',
      class: `lab-seg__btn${config[field.id] === opt.value ? ' is-selected' : ''}`,
      'aria-pressed': String(config[field.id] === opt.value),
      disabled: o.busy || opt.disabled,
      dataset: { labConfig: `${field.id}:${opt.value}`, sfx: 'select' },
      onClick: () => o.onChange({ [field.id]: opt.value }),
    }, opt.label))));
}

function stepper(field, config, o) {
  const v = config[field.id];
  const can = (d) => !o.busy && v + d >= field.min && v + d <= field.max && validPatch(o.experiment, config, { [field.id]: v + d });
  return h('div', { class: 'lab-stepper', dataset: { labStepper: field.id } },
    field.swatch ? h('span', { class: 'lab-stepper__swatch', style: { background: field.swatch }, 'aria-hidden': 'true' }) : null,
    h('span', { class: 'lab-stepper__label' }, field.label),
    h('button', {
      type: 'button', class: 'lab-stepper__btn', 'aria-label': `${field.label}を1${field.unit}減らす`, disabled: !can(-1), dataset: { labStep: `${field.id}:-1`, sfx: 'select' }, onClick: () => o.onChange({ [field.id]: v - 1 }),
    }, '－'),
    h('output', { class: 'lab-stepper__value', dataset: { labStepValue: field.id } }, `${v}${field.unit}`),
    h('button', {
      type: 'button', class: 'lab-stepper__btn', 'aria-label': `${field.label}を1${field.unit}増やす`, disabled: !can(1), dataset: { labStep: `${field.id}:1`, sfx: 'select' }, onClick: () => o.onChange({ [field.id]: v + 1 }),
    }, '＋'));
}

function sectorSummary(kind, list) {
  const counts = new Map();
  for (const v of list) counts.set(v, (counts.get(v) ?? 0) + 1);
  const keys = kind === 'color' ? COLOR_ORDER.filter((c) => counts.has(c)) : NUMBER_VALUES.filter((n) => counts.has(n));
  return keys.map((k) => `${kind === 'color' ? ROULETTE_COLORS[k].name : k}：${counts.get(k)}区画`).join('　');
}

/** ルーレットの区画の設定（区画数・区画の内容・プリセット） */
function rouletteField(config, o) {
  const wheels = Array.from({ length: config.wheels }, (_, w) => {
    const key = w === 0 ? 'a' : 'b';
    const list = config[key];
    const canResize = (d) => !o.busy && list.length + d >= ROULETTE_LIMITS.minSectors && list.length + d <= ROULETTE_LIMITS.maxSectors;
    return h('div', { class: 'lab-roulette-edit', dataset: { labWheelEdit: key } },
      h('div', { class: 'lab-roulette-edit__head' },
        h('strong', {}, config.wheels > 1 ? WHEEL_NAMES[w] : 'ルーレットの区画'),
        h('div', { class: 'lab-stepper lab-stepper--inline' },
          h('span', { class: 'lab-stepper__label' }, '区画数'),
          h('button', {
            type: 'button', class: 'lab-stepper__btn', 'aria-label': '区画を1つ減らす', disabled: !canResize(-1), dataset: { labSectors: `${key}:-1`, sfx: 'select' }, onClick: () => o.onChange({ [key]: resizeSectors(list, list.length - 1) }),
          }, '－'),
          h('output', { class: 'lab-stepper__value', dataset: { labSectorCount: key } }, `${list.length}区画`),
          h('button', {
            type: 'button', class: 'lab-stepper__btn', 'aria-label': '区画を1つ増やす', disabled: !canResize(1), dataset: { labSectors: `${key}:1`, sfx: 'select' }, onClick: () => o.onChange({ [key]: resizeSectors(list, list.length + 1) }),
          }, '＋'))),
      h('p', { class: 'lab-roulette-edit__hint' }, '区画をタップすると、色（数字）が変わります。'),
      h('div', { class: 'lab-roulette-edit__sectors' }, list.map((v, i) => {
        const color = config.kind === 'color' ? ROULETTE_COLORS[v] : null;
        return h('button', {
          type: 'button',
          class: 'lab-sector-chip',
          style: color ? { background: color.color, color: color.text } : undefined,
          disabled: o.busy,
          'aria-label': `区画${CIRCLED[i]}：${color ? color.name : v}（タップで変更）`,
          dataset: { labSector: `${key}:${i}`, sfx: 'select' },
          onClick: () => o.onChange({ [key]: list.map((x, j) => (j === i ? nextSectorValue(config.kind, x) : x)) }),
        }, h('span', { class: 'lab-sector-chip__index' }, CIRCLED[i]), color ? color.name : String(v));
      })),
      h('p', { class: 'lab-roulette-edit__summary', dataset: { labSectorSummary: key } }, sectorSummary(config.kind, list)),
      h('details', { class: 'lab-roulette-edit__presets' },
        h('summary', {}, 'プリセット（すぐに試せる区画）'),
        h('div', { class: 'lab-seg lab-seg--wrap lab-seg--small' }, ROULETTE_PRESETS.map((p) => h('button', {
          type: 'button',
          class: 'lab-seg__btn',
          disabled: o.busy,
          dataset: { labPreset: `${key}:${p.id}`, sfx: 'select' },
          onClick: () => o.onChange(p.kind === config.kind ? { [key]: p.sectors.slice() } : { kind: p.kind, [key]: p.sectors.slice() }),
        }, p.label)))));
  });
  return h('div', { class: `lab-field lab-roulette-fields lab-roulette-fields--${config.wheels}` }, wheels);
}

/**
 * 入力欄を並べる。
 * @param {object} o { experiment, config, busy, onChange(patch), only: 表示する項目ID（比較実験の共通条件） }
 */
export function renderConfigFields(o) {
  const { experiment, config } = o;
  let fields = configFieldsOf(experiment, config);
  if (o.only) fields = fields.filter((f) => o.only.includes(f.id) || (f.kind === 'note' && f.group && fields.some((g) => g.group === f.group && o.only.includes(g.id))));
  const out = [];
  let box = null;
  for (const field of fields) {
    let el;
    if (field.kind === 'stepper') el = stepper(field, config, o);
    else if (field.kind === 'note') el = h('p', { class: 'lab-field__note', dataset: { labNote: field.id } }, field.text);
    else if (field.kind === 'roulette') el = rouletteField(config, o);
    else el = segField(field, config, o);
    // 同じ group の項目（玉の個数・くじの本数）は1つの枠にまとめる
    if (field.group) {
      if (!box || box.dataset.group !== field.group) {
        box = h('div', { class: 'lab-field lab-field--group', dataset: { group: field.group } });
        out.push(box);
      }
      box.append(el);
    } else {
      box = null;
      out.push(el);
    }
  }
  return out;
}

/** 案内のダイアログ（OK だけ）。設定を変えられない理由を知らせる */
export function notify(screens, title, message) {
  return new Promise((resolve) => {
    screens.openModal({
      title,
      className: 'modal--confirm',
      body: h('p', { class: 'modal__message' }, message),
      actions: [{ label: 'OK', variant: 'primary', id: 'ok', sfx: 'confirm', onClick: (close) => close('ok') }],
      onClose: () => resolve(),
    });
  });
}

/**
 * 条件の変更をまとめて処理する（案内 → 合わせて変える項目 → 正しいか）。
 * @returns {{ config: object|null, notice: string|null, guard: string|null, errors: string[] }}
 */
export function planConfigChange(experiment, config, patch) {
  const guard = experiment.configGuard?.(config, patch) ?? null;
  if (guard) return { config: null, notice: null, guard, errors: [] };
  const { patch: adjusted, notice } = experiment.adjustConfig ? experiment.adjustConfig(config, patch) : { patch, notice: null };
  const next = experiment.normalizeConfig({ ...config, ...adjusted });
  const errors = experiment.validateConfig(next);
  return {
    config: errors.length ? null : next, notice, guard: null, errors,
  };
}
