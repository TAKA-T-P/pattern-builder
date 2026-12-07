/**
 * 発展学習チュートリアルの図解（visual）と操作体験（widget）。pc-lesson-registry.js の id で呼び分ける。
 * 図は SVG と HTML で描く（外部ライブラリなし）。動きを減らす設定のときは CSS で動きを止める。
 */
import { setChildren } from './dom.js';
import { h, s } from '../../utils/helpers.js';
import { sfx } from '../../audio/sound-manager.js';
import { applyNumberKey } from '../number-pad.js';
import { buildQuestion } from '../../advanced/advanced-question.js';
import { cancelFactors } from '../../advanced/math/cancellation.js';
import { formatInteger } from '../../advanced/math/exact-fraction.js';
import { FormulaWorkspace } from './formula-workspace.js';
import { renderCancellation, renderFormulaSymbol, renderVFrac, renderFactors } from './expression-view.js';

// ---------------------------------------------------------------- 樹形図
/** levels（各段の選択肢）から、すべての組み合わせの木を作る */
function productTree(levels) {
  const build = (depth) => (depth >= levels.length ? [] : levels[depth].map((label) => ({ label, children: build(depth + 1) })));
  return build(0);
}

/** 横向きの樹形図（左から右へ）。animate なら枝を段ごとに順に強調する */
export function renderTreeSvg(roots, o = {}) {
  const rowH = o.rowH ?? 24;
  const colW = o.colW ?? 104;
  const leaves = [];
  const place = (node, depth) => {
    node.depth = depth;
    if (!node.children?.length) { node.y = leaves.length * rowH + rowH / 2; leaves.push(node); return; }
    node.children.forEach((c) => place(c, depth + 1));
    node.y = (node.children[0].y + node.children.at(-1).y) / 2;
  };
  roots.forEach((r) => place(r, 1));
  const depthMax = Math.max(...leaves.map((l) => l.depth));
  const height = leaves.length * rowH + 8;
  const width = 30 + depthMax * colW;
  const svg = s('svg', {
    class: `pcl-tree${o.animate ? ' is-anim' : ''}`, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `樹形図（${leaves.length}通り）`,
  });
  const rootY = (roots[0].y + roots.at(-1).y) / 2;
  svg.append(s('circle', { class: 'pcl-tree__root', cx: 10, cy: rootY, r: 6 }));
  const xOf = (d) => 20 + (d - 1) * colW + 10;
  const draw = (node, px, py) => {
    const x = xOf(node.depth);
    svg.append(s('line', {
      class: `pcl-tree__edge is-d${node.depth}`, x1: px, y1: py, x2: x, y2: node.y,
    }));
    const g = s('g', { class: `pcl-tree__node is-d${node.depth}`, transform: `translate(${x} ${node.y})` });
    g.append(s('text', { x: 4, y: 1, 'dominant-baseline': 'central' }, node.label));
    svg.append(g);
    node.children?.forEach((c) => draw(c, x + Math.min(colW - 18, 6 + node.label.length * 13), node.y));
  };
  roots.forEach((r) => draw(r, 16, rootY));
  return svg;
}

const formulaBanner = (text) => (text ? h('p', { class: 'pcl-formula' }, text) : null);

// ---------------------------------------------------------------- 図解
const VISUALS = {
  tree: (v) => h('div', { class: 'pcl-figure' }, h('div', { class: 'pcl-tree-wrap' }, renderTreeSvg(productTree(v.levels), { animate: v.animate })), formulaBanner(v.formula)),
  'sum-tree': (v) => h('div', { class: 'pcl-figure' },
    h('div', { class: 'pcl-tree-wrap' }, renderTreeSvg(v.groups.map((g) => ({ label: g.label, children: g.items.map((label) => ({ label, children: [] })) })))),
    formulaBanner(v.formula)),
  cards: (v) => h('div', { class: 'pcl-figure' },
    h('div', { class: 'pcl-cards' }, v.cards.map((c) => h('span', { class: 'pcl-card' }, c))),
    h('div', { class: 'pcl-places' }, v.places.map((p) => h('span', { class: 'pcl-place' }, h('small', {}, p), '？')))),
  places: (v) => h('div', { class: 'pcl-figure' },
    h('div', { class: 'pcl-places' }, v.places.map((p, i) => h('span', { class: `pcl-place pcl-place--count${v.used ? ' is-used' : ''}`, style: { '--i': String(i) } }, h('small', {}, p), h('strong', {}, `${v.counts[i]}通り`)))),
    formulaBanner(v.formula)),
  arrangements: (v) => {
    const perms = [];
    const walk = (cur, rest) => { if (!rest.length) { perms.push(cur); return; } rest.forEach((x, i) => walk([...cur, x], rest.filter((_, j) => j !== i))); };
    walk([], v.items);
    return h('div', { class: `pcl-figure pcl-arr${v.same ? ' is-same' : ''}` },
      h('div', { class: 'pcl-arr__list' }, perms.map((p) => h('span', { class: 'pcl-arr__item' }, p.map((x) => h('span', { class: 'pcl-card pcl-card--sm' }, x))))),
      v.same ? formulaBanner(`並べ方 ${perms.length}通り → 組合せでは 1通り（${perms.length} ÷ ${perms.length}）`) : formulaBanner(`全部で ${perms.length}通り`));
  },
  'formula-list': (v) => h('ul', { class: 'pcl-list' }, v.items.map((t) => h('li', {}, t))),
  symbol: (v) => h('div', { class: 'pcl-figure pcl-symbol' },
    h('div', { class: 'pcl-symbol__big' }, renderFormulaSymbol({ type: v.type, n: v.n, r: v.r }, { size: 'xl' })),
    h('ul', { class: 'pcl-symbol__legend' },
      h('li', {}, h('b', {}, `n ＝ ${v.n}`), '：もともとの個数（左下）'),
      h('li', {}, h('b', {}, `r ＝ ${v.r}`), `：${v.type === 'permutation' ? '選んで並べる' : '選ぶ'}個数（右下）`),
      h('li', {}, h('b', {}, v.type === 'permutation' ? 'P' : 'C'), v.type === 'permutation' ? '：順列（Permutation）' : '：組合せ（Combination）'))),
  'cancel-demo': (v) => {
    const c = cancelFactors(v.numerator, v.denominator);
    return h('div', { class: 'pcl-figure' }, renderCancellation({ numerator: v.numerator.map(String), denominator: v.denominator.map(String) }, c),
      formulaBanner(`＝ ${c.numerator.filter((x) => x !== 1n).join(' × ')} ＝ ${formatInteger(c.value.numerator)}`));
  },
  'pair-list': (v) => {
    const pairs = [];
    v.items.forEach((a) => v.items.forEach((b) => { if (a !== b) pairs.push([a, b]); }));
    return h('div', { class: 'pcl-figure' }, h('div', { class: 'pcl-pairs' }, pairs.map(([a, b]) => h('span', { class: `pcl-pair pcl-pair--${[a, b].sort().join('')}` }, a + b))), formulaBanner('12通りのうち、AB と BA は同じ選び方'));
  },
  'pair-table': (v) => h('div', { class: 'pcl-figure' },
    h('table', { class: 'pcl-table' },
      h('thead', {}, h('tr', {}, h('th', {}, '1人目＼2人目'), v.items.map((x) => h('th', {}, x)))),
      h('tbody', {}, v.items.map((a) => h('tr', {}, h('th', {}, a), v.items.map((b) => (a === b
        ? h('td', { class: 'is-none' }, '×')
        : h('td', { class: `pcl-pair--${[a, b].sort().join('')}` }, a + b))))))),
    formulaBanner('12 ÷ 2 ＝ 6（通り）')),
  'choose-split': (v) => h('div', { class: 'pcl-figure' },
    h('div', { class: 'pcl-people' }, Array.from({ length: v.total }, (_, i) => h('span', { class: `pcl-person${i < v.chosen ? ' is-chosen' : ''}` }, String.fromCharCode(65 + i)))),
    formulaBanner(`選ぶ ${v.chosen}人 を決める ＝ 選ばない ${v.total - v.chosen}人 を決める → ${v.total}C${v.chosen} ＝ ${v.total}C${v.total - v.chosen}`)),
  compare: (v) => h('div', { class: 'pcl-figure pcl-compare' },
    h('div', { class: 'pcl-compare__side is-p' }, h('small', {}, v.left.label), h('strong', {}, v.left.formula)),
    h('div', { class: 'pcl-compare__side is-c' }, h('small', {}, v.right.label), h('strong', {}, v.right.formula))),
  chips: (v) => h('ul', { class: `pcl-chips is-${v.tone}` }, v.items.map((t) => h('li', {}, t))),
  bundle: (v) => h('div', { class: 'pcl-figure pcl-bundle' },
    h('div', { class: 'pcl-bundle__row' },
      h('span', { class: 'pcl-bundle__group' }, v.together.map((p) => h('span', { class: 'pcl-person is-chosen' }, p))),
      v.people.filter((p) => !v.together.includes(p)).map((p) => h('span', { class: 'pcl-person' }, p))),
    formulaBanner(`まとまり1つ ＋ ${v.people.length - v.together.length}人 ＝ ${v.people.length - v.together.length + 1}個を並べる → ${v.people.length - v.together.length + 1}!、中の並び方 → ${v.together.length === 2 ? '2' : `${v.together.length}!`}`)),
  'prob-frame': () => h('div', { class: 'pcl-figure' }, h('div', { class: 'pcl-probframe' },
    renderVFrac(h('span', {}, '条件に合う場合の数'), h('span', {}, 'すべての場合の数'), 'pcl-probframe__frac'))),
};

export function renderVisual(v) {
  const fn = VISUALS[v?.id];
  return fn ? fn(v) : null;
}

// ---------------------------------------------------------------- 操作体験
const stepper = (label, value, min, max, onChange, key) => h('div', { class: 'pcl-stepper', dataset: { pclStepper: key } },
  h('span', { class: 'pcl-stepper__label' }, label),
  h('button', {
    type: 'button', class: 'btn btn--small btn--secondary', disabled: value <= min, dataset: { pclStep: `${key}-`, sfx: 'select' }, onClick: () => onChange(value - 1), 'aria-label': `${label}を減らす`,
  }, '−'),
  h('strong', { class: 'pcl-stepper__value', dataset: { pclValue: key } }, String(value)),
  h('button', {
    type: 'button', class: 'btn btn--small btn--secondary', disabled: value >= max, dataset: { pclStep: `${key}+`, sfx: 'select' }, onClick: () => onChange(value + 1), 'aria-label': `${label}を増やす`,
  }, '＋'));

const BREADS = ['クロワッサン', 'メロンパン', 'カレーパン', 'あんパン', 'ベーグル'];
const DRINKS = ['牛乳', 'ジュース', 'お茶', 'ココア', '紅茶'];

/**
 * @param {object} w widget の指定
 * @param {object} ctx { screens, onDone()（体験を終えた：次へ進める） }
 * @returns {{ element, destroy }}
 */
export function createWidget(w, ctx) {
  const el = h('div', { class: `pcl-widget pcl-widget--${w.id}`, dataset: { pclWidget: w.id } });
  let ws = null;
  const destroy = () => ws?.destroy();
  if (w.id === 'product-tree') {
    let a = 3;
    let b = 2;
    const draw = () => {
      setChildren(el,
        h('div', { class: 'pcl-steppers' },
          stepper('パンの種類', a, w.min, w.max, (v) => { a = v; draw(); }, 'bread'),
          stepper('飲み物の種類', b, w.min, w.max, (v) => { b = v; draw(); }, 'drink')),
        h('div', { class: 'pcl-tree-wrap' }, renderTreeSvg(productTree([BREADS.slice(0, a), DRINKS.slice(0, b)]), { rowH: 20 })),
        h('p', { class: 'pcl-formula', dataset: { pclResult: String(a * b) } }, `${a} × ${b} ＝ ${a * b}（通り）`));
    };
    draw();
    ctx.onDone?.();
  } else if (w.id === 'card-picker') {
    createCardPicker(el, w, ctx);
  } else if (w.id === 'formula-explorer') {
    let n = w.initial;
    let r = w.initialR ?? 2;
    const area = h('div', { class: 'pcl-explorer__ws' });
    const draw = () => {
      ws?.destroy();
      r = Math.min(r, n);
      const spec = w.type === 'factorial' ? `${n}!` : `${n}${w.type === 'permutation' ? 'P' : 'C'}${r}`;
      const head = h('div', { class: 'pcl-steppers' },
        stepper(w.type === 'factorial' ? 'カードの枚数 n' : 'n（もとの個数）', n, w.min, w.max, (v) => { n = v; draw(); }, 'n'),
        w.type === 'factorial' ? null : stepper('r（選ぶ個数）', r, 1, n, (v) => { r = v; draw(); }, 'r'));
      const info = w.type === 'factorial'
        ? h('div', { class: 'pcl-places pcl-places--small' }, Array.from({ length: n }, (_, i) => h('span', { class: 'pcl-place pcl-place--count is-used' }, h('small', {}, `${i + 1}番目`), h('strong', {}, `${n - i}通り`))))
        : null;
      setChildren(el, head, info, area);
      ws = new FormulaWorkspace(area, {
        question: buildQuestion({
          category: 'lesson', question: `${spec} を展開しよう`, givenFormula: spec, expected: spec, symmetricCombination: false, answerConfig: { expansion: 'always' }, hints: ['', '', ''],
        }),
        mode: 'jikkuri',
        screens: ctx.screens,
        judge: true,
        lockOnCorrect: false,
      });
    };
    draw();
    ctx.onDone?.();
  } else if (w.id === 'cancel-lab') {
    createCancelLab(el, w, ctx);
  } else if (w.id === 'classify') {
    const answers = {};
    const draw = () => {
      const allDone = w.items.every((it, i) => answers[i] === it.answer);
      setChildren(el, h('ol', { class: 'pcl-classify' }, w.items.map((it, i) => {
        const a = answers[i];
        const ok = a === it.answer;
        return h('li', { class: `pcl-classify__item${a ? (ok ? ' is-ok' : ' is-ng') : ''}`, dataset: { pclClassify: String(i) } },
          h('span', { class: 'pcl-classify__text' }, it.text),
          h('span', { class: 'pcl-classify__btns' }, ['P', 'C'].map((x) => h('button', {
            type: 'button',
            class: `btn btn--small ${a === x ? 'btn--primary' : 'btn--secondary'}`,
            dataset: { pclAnswer: x, sfx: 'none' },
            disabled: ok,
            onClick: () => { answers[i] = x; sfx(x === it.answer ? 'stepCorrect' : 'incorrect'); draw(); },
          }, x))),
          a ? h('span', { class: 'pcl-classify__result' }, ok ? `○ ${it.formula}` : '× もう一度') : null);
      })), allDone ? h('p', { class: 'pcl-formula' }, 'すべて正解！ 順番・役割を区別するかどうかで判断できたね。') : null);
      if (allDone) ctx.onDone?.();
    };
    draw();
  }
  return { element: el, destroy };
}

/** PC-02：カードを選ぶ操作体験（同じカードを使える／使えない）と、選べる数の入力 */
function createCardPicker(el, w, ctx) {
  let reuse = false;
  let picks = [];
  let slots = Array.from({ length: w.places }, () => '');
  let active = 0;
  let checked = null;
  const reset = () => { picks = []; slots = slots.map(() => ''); active = 0; checked = null; };
  const draw = () => {
    const usedSet = new Set(picks);
    const available = (step) => (reuse ? w.cards.length : w.cards.length - step);
    setChildren(el,
      h('div', { class: 'pcl-toggle', role: 'group', 'aria-label': '同じカードを使えるか' },
        [false, true].map((v) => h('button', {
          type: 'button', class: `btn btn--small ${reuse === v ? 'btn--primary' : 'btn--secondary'}`, dataset: { pclReuse: String(v), sfx: 'select' }, onClick: () => { reuse = v; reset(); draw(); },
        }, v ? '同じカードを使える' : '同じカードを使えない'))),
      h('div', { class: 'pcl-cards' }, w.cards.map((c) => h('button', {
        type: 'button',
        class: `pcl-card pcl-card--btn${!reuse && usedSet.has(c) ? ' is-used' : ''}`,
        disabled: picks.length >= w.places || (!reuse && usedSet.has(c)),
        dataset: { pclCard: c, sfx: 'select' },
        onClick: () => { picks.push(c); draw(); },
      }, c))),
      h('div', { class: 'pcl-places' }, Array.from({ length: w.places }, (_, i) => h('span', { class: 'pcl-place' }, h('small', {}, `${['百', '十', '一'][i] ?? i + 1}の位`), picks[i] ?? '？',
        h('em', { class: 'pcl-place__avail' }, `選べるカード ${available(i)}枚`)))),
      h('p', { class: 'pcl-ask' }, 'それぞれの位で選べるカードの枚数を入力しよう：'),
      h('div', { class: 'pcl-mini' }, slots.map((v, i) => [i ? h('span', { class: 'ax-op' }, '×') : null, h('button', {
        type: 'button', class: `pcw-slot${active === i ? ' is-active' : ''}${v ? ' is-filled' : ''}`, dataset: { pclSlot: String(i), sfx: 'tap' }, onClick: () => { active = i; draw(); },
      }, v)])),
      h('div', { class: 'pcw-numpad__keys pcl-mini-keys' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'BS'].map((k) => h('button', {
        type: 'button', class: 'pcw-nkey', dataset: { pclKey: k, sfx: 'input' }, onClick: () => { slots[active] = applyNumberKey(slots[active], k, 2); if (k !== 'BS' && active < slots.length - 1) active += 1; checked = null; draw(); },
      }, k === 'BS' ? '⌫' : k))),
      h('button', {
        type: 'button',
        class: 'btn btn--secondary',
        dataset: { action: 'pcl-calc', sfx: 'confirm' },
        disabled: slots.some((v) => v === ''),
        onClick: () => {
          const expect = Array.from({ length: w.places }, (_, i) => available(i));
          checked = { ok: slots.every((v, i) => Number(v) === expect[i]), product: slots.reduce((a, v) => a * Number(v), 1), expect };
          if (checked.ok) ctx.onDone?.();
          draw();
        },
      }, '🧮 自動計算する'),
      checked ? h('p', { class: `pcl-formula${checked.ok ? '' : ' is-ng'}`, dataset: { pclResult: String(checked.product) } },
        `${slots.join(' × ')} ＝ ${checked.product}`,
        checked.ok ? `（${reuse ? '選択肢が減らない' : '選ぶたびに1枚ずつ減る'}ね！）` : '（それぞれの位で選べる枚数を、上の表示で確かめよう）') : null,
      h('button', {
        type: 'button', class: 'btn btn--small btn--ghost', dataset: { action: 'pcl-reset', sfx: 'reset' }, onClick: () => { reset(); draw(); },
      }, 'やり直す'),
    );
  };
  draw();
}

/** PC-05：自動約分の観察（順番に約分を見る）と、手動約分の任意体験 */
function createCancelLab(el, w, ctx) {
  const auto = cancelFactors(w.numerator, w.denominator);
  let shown = 0;
  let manual = null; // { num: [], den: [], pickNum, pickDen, history }
  const draw = () => {
    if (manual) { drawManual(); return; }
    const partial = { steps: auto.steps.slice(0, shown) };
    setChildren(el,
      h('div', { class: 'pcl-cancel-view', dataset: { pclCancelShown: String(shown) } }, renderCancellation({ numerator: w.numerator.map(String), denominator: w.denominator.map(String) }, partial)),
      shown >= auto.steps.length
        ? h('p', { class: 'pcl-formula', dataset: { pclResult: auto.value.numerator.toString() } }, `＝ ${auto.numerator.join(' × ')} ＝ ${formatInteger(auto.value.numerator)}`)
        : null,
      h('div', { class: 'pcl-row' },
        h('button', {
          type: 'button', class: 'btn btn--secondary', dataset: { action: 'pcl-cancel-next', sfx: 'reduce' }, disabled: shown >= auto.steps.length, onClick: () => { shown += 1; if (shown >= auto.steps.length) ctx.onDone?.(); draw(); },
        }, '次の約分を見る ›'),
        h('button', {
          type: 'button', class: 'btn btn--secondary', dataset: { action: 'pcl-cancel-all', sfx: 'reduce' }, onClick: () => { shown = auto.steps.length; ctx.onDone?.(); draw(); },
        }, '最後まで約分する'),
        h('button', {
          type: 'button', class: 'btn btn--ghost', dataset: { action: 'pcl-cancel-replay', sfx: 'tap' }, onClick: () => { shown = 0; draw(); },
        }, '↻ 最初から')),
      h('button', {
        type: 'button',
        class: 'btn btn--small btn--ghost pcl-manual-open',
        dataset: { action: 'pcl-manual', sfx: 'select' },
        onClick: () => { manual = { num: w.numerator.map(BigInt), den: w.denominator.map(BigInt), pickNum: null, pickDen: null, history: [] }; draw(); },
      }, '✋ 自分で約分してみる（任意）'),
    );
  };
  const gcd = (a, b) => { let x = a; let y = b; while (y) [x, y] = [y, x % y]; return x; };
  const drawManual = () => {
    const m = manual;
    const pickBtn = (side, i, v) => h('button', {
      type: 'button',
      class: `pcl-factor${(side === 'num' ? m.pickNum : m.pickDen) === i ? ' is-picked' : ''}`,
      dataset: { pclFactor: `${side}-${i}`, sfx: 'select' },
      onClick: () => { if (side === 'num') m.pickNum = i; else m.pickDen = i; drawManual(); },
    }, formatInteger(v));
    const row = (side, list) => h('span', { class: 'pcl-factor-row' }, list.map((v, i) => [i ? h('span', { class: 'ax-op' }, '×') : null, pickBtn(side, i, v)]));
    const g = m.pickNum !== null && m.pickDen !== null ? gcd(m.num[m.pickNum], m.den[m.pickDen]) : 1n;
    const done = m.den.every((d) => d === 1n);
    setChildren(el,
      h('p', { class: 'pcl-ask' }, '分子の数を1つ、分母の数を1つ選んで「約分する」を押そう。'),
      renderVFrac(row('num', m.num), row('den', m.den), 'pcl-manual'),
      h('div', { class: 'pcl-row' },
        h('button', {
          type: 'button',
          class: 'btn btn--secondary',
          dataset: { action: 'pcl-manual-cancel', sfx: 'reduce' },
          disabled: g <= 1n,
          onClick: () => {
            m.history.push({ num: m.num.slice(), den: m.den.slice() });
            m.num[m.pickNum] /= g;
            m.den[m.pickDen] /= g;
            m.pickNum = null; m.pickDen = null;
            drawManual();
          },
        }, g > 1n ? `${formatInteger(g)} で約分する` : '約分する'),
        h('button', {
          type: 'button', class: 'btn btn--ghost', dataset: { action: 'pcl-manual-undo', sfx: 'undo' }, disabled: !m.history.length, onClick: () => { const p = m.history.pop(); m.num = p.num; m.den = p.den; drawManual(); },
        }, '↶ 元に戻す'),
        h('button', {
          type: 'button', class: 'btn btn--ghost', dataset: { action: 'pcl-manual-auto', sfx: 'reduce' }, onClick: () => { const c = cancelFactors(m.num, m.den); m.history.push({ num: m.num.slice(), den: m.den.slice() }); m.num = c.numerator; m.den = c.denominator; drawManual(); },
        }, '自動で最後まで約分'),
        h('button', {
          type: 'button', class: 'btn btn--ghost', dataset: { action: 'pcl-manual-close', sfx: 'cancel' }, onClick: () => { manual = null; draw(); },
        }, '観察にもどる')),
      done ? h('p', { class: 'pcl-formula' }, `分母がすべて1になったね！ ${m.num.join(' × ')} ＝ ${formatInteger(m.num.reduce((a, b) => a * b, 1n))}`) : null,
      m.pickNum !== null && m.pickDen !== null && g <= 1n ? h('p', { class: 'hatten-note' }, 'この2つの数は約分できないよ（1以外の公約数がない）。') : null,
    );
  };
  draw();
}

export { renderFactors };
