/**
 * 発展学習：数式の作業エリア（問題演習・チュートリアルの確認問題で共通）。
 *
 *   STEP 1 式をつくる！  … 数式入力パネル（横6×縦4：元に戻す・やり直す・0〜9・（）・＋−×÷・クリア・nPr・nCr・n!・分数・⌫）で、
 *                          部品をタップして数式を組み立てる。部品をタップすると、その部品だけを編集・削除できる
 *   STEP 2 式をひろげる！ … じっくりモード（または展開が必須の問題）で、入力した公式ごとに展開式の入力枠を出す。
 *                          公式1つだけの式は n・r の決定ですぐに出す。複数の公式の式は「式をひろげる」で確定する
 *   自動計算する          … 入力した式（じっくりモードは入力した展開式）をそのまま計算・約分し、途中式を表示する。正誤は出さない
 *   答え合わせ            … 立式・展開式を別々に判定する（judge: false のときは出さない）
 *
 * 状態（数式・展開式の入力・入力中の枠・計算結果・判定）はこのオブジェクトが持つ。画面の向きを変えても
 * 再描画するだけなので、入力は消えない。数式・展開式を変えると、計算結果と判定は無効になる。
 */
import { setChildren } from './dom.js';
import { h, prefersReducedMotion } from '../../utils/helpers.js';
import { sfx } from '../../audio/sound-manager.js';
import { applyNumberKey } from '../number-pad.js';
import {
  FORMULA_LABELS, OP_LABELS, cloneTokens, findToken, formulaToken, fractionToken, integerToken, isExpandableType, opToken, parenToken, specFromTokens, tokensFromSpec,
} from '../../advanced/expression/expression-schema.js';
import { checkFormulaToken, collectFormulaNodes, parseMessage, parseTokens } from '../../advanced/expression/expression-parser.js';
import {
  isExpansionComplete, isFilled, reconcileExpansions, slotOrder,
} from '../../advanced/expression/expansion.js';
import { buildCalculation } from '../../advanced/expression/calculation-steps.js';
import { expansionRequired } from '../../advanced/advanced-question.js';
import { judgeAnswer } from '../../advanced/validation/formula-answer-validator.js';
import { expansionHints } from '../../advanced/validation/advanced-feedback.js';
import { FORMULA_LIMITS } from '../../advanced/math/combinatorics.js';
import { renderCalculation, renderFormulaSymbol, renderVFrac } from './expression-view.js';

const SLOT_DIGITS = 3;
const REVEAL_MS = 420;

export class FormulaWorkspace {
  /**
   * @param {HTMLElement} container
   * @param {object} o { question, mode: 'jikkuri' | 'formula', screens, judge = true, onJudged(result), onAutoCalc(calc),
   *   onChange(), unit, initialTokens, stepLabels }
   */
  constructor(container, o) {
    this.container = container;
    this.o = o;
    this.question = o.question;
    this.mode = o.mode ?? 'jikkuri';
    this.given = Boolean(this.question.givenFormula);
    this.tokens = this.given ? tokensFromSpec(this.question.givenFormula, { idPrefix: 'given' }) : cloneTokens(o.initialTokens ?? []);
    this.cursor = { part: null, index: this.tokens.length };
    this.selectedId = null;
    this.undoStack = [];
    this.redoStack = [];
    this.confirmedSpec = null;
    this.expansions = {};
    this.activeSlot = null;
    this.calc = null;
    this.judgement = null;
    this.errors = [];
    this.locked = false;
    this.revealTimer = null;
    this.onKey = (e) => this.handleKey(e);
    document.addEventListener('keydown', this.onKey);
    if (this.given || this.tokens.length) this.autoConfirm(true);
    this.render();
  }

  destroy() {
    document.removeEventListener('keydown', this.onKey);
    clearTimeout(this.revealTimer);
  }

  // ---------------------------------------------------------------- 状態
  get needsExpansion() {
    return expansionRequired(this.question, this.mode);
  }

  parse() { return parseTokens(this.tokens); }

  currentSpec() { return specFromTokens(this.tokens); }

  /** 展開式の入力枠を出す必要があり、いまの式で確定しているか */
  get expansionReady() {
    if (!this.needsExpansion) return true;
    const p = this.parse();
    if (!p.ok) return false;
    if (!collectFormulaNodes(p.ast).length) return true;
    return this.confirmedSpec === this.currentSpec();
  }

  get stale() {
    return this.needsExpansion && this.confirmedSpec !== null && this.confirmedSpec !== this.currentSpec();
  }

  /** 現在の式の公式に対応する入力枠（数式の左から右） */
  currentEntries() {
    const p = this.parse();
    if (!p.ok) return {};
    return Object.fromEntries(collectFormulaNodes(p.ast).filter((n) => this.expansions[n.id]).map((n) => [n.id, this.expansions[n.id]]));
  }

  /** テスト・開発者確認用の状態 */
  snapshotState() {
    return {
      spec: this.currentSpec(),
      confirmedSpec: this.confirmedSpec,
      expansions: structuredClone(this.currentEntries()),
      activeSlot: this.activeSlot ? { ...this.activeSlot } : null,
      calcOk: this.calc?.ok ?? null,
      calcValue: this.calc?.ok ? `${this.calc.value.numerator}/${this.calc.value.denominator}` : null,
      verdict: this.judgement?.status === 'judged' ? this.judgement.verdict : null,
      locked: this.locked,
    };
  }

  /** 答え合わせに渡す入力 */
  input() {
    return { tokens: cloneTokens(this.tokens), expansions: structuredClone(this.currentEntries()), mode: this.mode };
  }

  // ---------------------------------------------------------------- 数式の編集
  seq(part = this.cursor.part) {
    if (!part) return this.tokens;
    const f = findToken(this.tokens, part.fractionId);
    return f ? f[part.side] : this.tokens;
  }

  edit(mutator) {
    if (this.locked || this.given) return;
    this.undoStack.push({ tokens: cloneTokens(this.tokens), cursor: { ...this.cursor } });
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
    mutator();
    this.afterChange();
  }

  afterChange() {
    this.invalidate();
    this.errors = [];
    this.autoConfirm(false);
    this.render();
    this.o.onChange?.();
  }

  /** 計算結果と判定を無効にする */
  invalidate() {
    this.calc = null;
    if (this.judgement && !this.locked) this.judgement = null;
    clearTimeout(this.revealTimer);
  }

  /** 公式1つだけの式は、n・r が決まった時点で展開式の入力枠を出す */
  autoConfirm(force) {
    if (!this.needsExpansion) return;
    const p = this.parse();
    if (!p.ok) return;
    const nodes = collectFormulaNodes(p.ast);
    const single = nodes.length === 1 && this.tokens.length === 1;
    if (single || force) this.confirmExpansion(false);
  }

  insert(token) {
    this.edit(() => {
      const seq = this.seq();
      seq.splice(this.cursor.index, 0, token);
      if (token.kind === 'fraction') {
        this.cursor = { part: { fractionId: token.id, side: 'numerator' }, index: 0 };
      } else {
        this.cursor = { ...this.cursor, index: this.cursor.index + 1 };
      }
      this.selectedId = null;
    });
  }

  /** 数字キー：カーソルの直前が整数なら、その整数の後ろに1けた足す。そうでなければ新しい整数を置く */
  typeDigit(d) {
    if (this.locked || this.given) return;
    const prev = this.seq()[this.cursor.index - 1];
    if (prev?.kind === 'formula' && prev.type === 'integer' && Number.isInteger(prev.value)) {
      const next = prev.value === 0 ? Number(d) : prev.value * 10 + Number(d);
      if (next > FORMULA_LIMITS.maxInteger) {
        this.errors = [{ message: `整数は ${FORMULA_LIMITS.maxInteger.toLocaleString('ja-JP')} 以下にしよう。`, tokenId: prev.id }];
        sfx('softError');
        this.render();
        return;
      }
      this.edit(() => { prev.value = next; this.selectedId = null; });
    } else {
      this.insert(integerToken(Number(d)));
    }
    sfx('input');
  }

  backspace() {
    const seq = this.seq();
    const prev = seq[this.cursor.index - 1];
    if (prev?.kind === 'formula' && prev.type === 'integer' && Number.isInteger(prev.value) && prev.value >= 10) {
      // 2けた以上の整数は、最後の1けただけを消す
      this.edit(() => { prev.value = Math.floor(prev.value / 10); this.selectedId = null; });
      sfx('erase');
      return;
    }
    if (this.cursor.index > 0) {
      this.edit(() => {
        seq.splice(this.cursor.index - 1, 1);
        this.cursor = { ...this.cursor, index: this.cursor.index - 1 };
        this.selectedId = null;
      });
      sfx('erase');
    } else if (this.cursor.part) {
      // 分数の中の先頭：分母なら分子の最後へ、分子なら分数の外（分数の前）へ
      const { fractionId, side } = this.cursor.part;
      if (side === 'denominator') {
        const f = findToken(this.tokens, fractionId);
        this.cursor = { part: { fractionId, side: 'numerator' }, index: f.numerator.length };
      } else {
        this.cursor = { part: null, index: this.tokens.findIndex((t) => t.id === fractionId) };
      }
      this.render();
    }
  }

  removeToken(id) {
    this.edit(() => {
      const remove = (list) => {
        const i = list.findIndex((t) => t.id === id);
        if (i >= 0) {
          list.splice(i, 1);
          return i;
        }
        for (const t of list) {
          if (t.kind === 'fraction') {
            for (const side of ['numerator', 'denominator']) {
              const j = remove(t[side]);
              if (j >= 0) {
                if (this.cursor.part?.fractionId === t.id && this.cursor.part.side === side && this.cursor.index > j) this.cursor.index -= 1;
                return j;
              }
            }
          }
        }
        return -1;
      };
      const idx = remove(this.tokens);
      if (this.cursor.part && !findToken(this.tokens, this.cursor.part.fractionId)) this.cursor = { part: null, index: Math.min(idx, this.tokens.length) };
      else if (!this.cursor.part && idx >= 0 && this.cursor.index > idx) this.cursor.index -= 1;
      this.cursor.index = Math.min(this.cursor.index, this.seq().length);
      this.selectedId = null;
    });
    sfx('erase');
  }

  replaceToken(id, patch) {
    this.edit(() => {
      const t = findToken(this.tokens, id);
      if (!t) return;
      if (patch.type && patch.type !== t.type) {
        delete t.n; delete t.r; delete t.value;
      }
      Object.assign(t, patch);
      if (t.type === 'factorial') delete t.r;
    });
  }

  /** トークンの後ろにカーソルを置く */
  placeCursorAfter(id) {
    const locate = (list, part) => {
      const i = list.findIndex((t) => t.id === id);
      if (i >= 0) return { part, index: i + 1 };
      for (const t of list) {
        if (t.kind === 'fraction') {
          const r = locate(t.numerator, { fractionId: t.id, side: 'numerator' }) ?? locate(t.denominator, { fractionId: t.id, side: 'denominator' });
          if (r) return r;
        }
      }
      return null;
    };
    const c = locate(this.tokens, null);
    if (c) this.cursor = c;
    this.selectedId = null;
    this.render();
  }

  setCursor(part, index) {
    this.cursor = { part, index };
    this.selectedId = null;
    this.render();
  }

  undo() {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push({ tokens: cloneTokens(this.tokens), cursor: { ...this.cursor } });
    this.tokens = prev.tokens;
    this.cursor = prev.cursor;
    this.selectedId = null;
    this.afterChange();
  }

  redo() {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push({ tokens: cloneTokens(this.tokens), cursor: { ...this.cursor } });
    this.tokens = next.tokens;
    this.cursor = next.cursor;
    this.selectedId = null;
    this.afterChange();
  }

  clear() {
    if (!this.tokens.length) return;
    this.edit(() => {
      this.tokens = [];
      this.cursor = { part: null, index: 0 };
      this.selectedId = null;
    });
  }

  /** 公式（n!・nPr・nCr・整数）を追加・編集する入力ダイアログ */
  async askFormula(type, existing = null) {
    const values = await openFormulaDialog(this.o.screens, type, existing);
    if (!values) return;
    if (existing) {
      this.replaceToken(existing.id, { type, ...values });
    } else {
      this.insert(formulaToken(type, values));
    }
    sfx('confirm');
  }

  // ---------------------------------------------------------------- 展開式
  /** 「式をひろげる」：いまの式を確定して、公式ごとの入力枠を作る（変わっていない公式の入力は残す） */
  confirmExpansion(withFeedback = true) {
    const p = this.parse();
    if (!p.ok) {
      if (withFeedback) {
        this.errors = p.errors;
        sfx('softError');
        this.render();
      }
      return false;
    }
    this.expansions = { ...this.expansions, ...reconcileExpansions(p.ast, this.expansions) };
    this.confirmedSpec = this.currentSpec();
    const order = slotOrder(this.currentEntries());
    this.activeSlot = order.find((s) => !isFilled(this.expansions[s.nodeId][s.side][s.index])) ?? null;
    if (withFeedback) {
      this.invalidate();
      sfx('confirm');
      this.render();
    }
    return true;
  }

  slotValue(s) { return this.expansions[s.nodeId]?.[s.side]?.[s.index] ?? ''; }

  setSlotValue(s, v) {
    const entry = this.expansions[s.nodeId];
    if (!entry || this.locked) return;
    const copy = { ...entry, [s.side]: entry[s.side].slice() };
    copy[s.side][s.index] = v;
    this.expansions = { ...this.expansions, [s.nodeId]: copy };
    this.invalidate();
  }

  moveSlot(delta) {
    const order = slotOrder(this.currentEntries());
    if (!order.length) return;
    const i = this.activeSlot ? order.findIndex((s) => s.nodeId === this.activeSlot.nodeId && s.side === this.activeSlot.side && s.index === this.activeSlot.index) : -1;
    const next = order[(i + delta + order.length) % order.length];
    this.activeSlot = { ...next };
    this.render();
  }

  slotKey(key) {
    if (!this.activeSlot || this.locked) return;
    if (key === 'next') { this.moveSlot(1); return; }
    if (key === 'done') {
      // 空欄が残っていれば、次の空欄へ。すべて埋まったら入力を終える
      const order = slotOrder(this.currentEntries());
      const empty = order.find((s) => !isFilled(this.slotValue(s)));
      this.activeSlot = empty ? { ...empty } : null;
      sfx('tap');
      this.render();
      return;
    }
    const before = this.slotValue(this.activeSlot);
    const after = applyNumberKey(before, key, SLOT_DIGITS);
    if (after === before) return;
    this.setSlotValue(this.activeSlot, after);
    sfx(key === 'BS' || key === 'C' ? 'erase' : 'input');
    this.render();
    this.o.onChange?.();
  }

  handleKey(e) {
    if (!this.container.isConnected || document.querySelector('.modal-backdrop')) return;
    if (!this.activeSlot || e.altKey || e.ctrlKey || e.metaKey) return;
    let key = null;
    if (/^[0-9]$/.test(e.key)) key = e.key;
    else if (e.key === 'Backspace') key = 'BS';
    else if (e.key === 'Delete') key = 'C';
    else if (e.key === 'Enter') key = 'done';
    if (key) {
      e.preventDefault();
      this.slotKey(key);
      return;
    }
    if (e.key === 'Tab' || e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      this.moveSlot(e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey) ? -1 : 1);
    }
  }

  // ---------------------------------------------------------------- 自動計算・答え合わせ
  /** 自動計算ができない理由（できるなら null） */
  autoCalcBlocker() {
    const p = this.parse();
    if (!p.ok) return p.errors[0]?.message ?? '式を完成させよう。';
    if (this.needsExpansion && collectFormulaNodes(p.ast).length) {
      if (!this.expansionReady) return '「式をひろげる」を押して、展開式の入力枠を出そう。';
      if (!isExpansionComplete(this.currentEntries())) return '展開式の空欄に数を入れよう。';
    }
    return null;
  }

  computeCalculation() {
    const p = this.parse();
    if (!p.ok) return null;
    const jikkuri = this.needsExpansion && collectFormulaNodes(p.ast).length > 0;
    return buildCalculation(p.ast, { mode: jikkuri ? 'jikkuri' : 'formula', expansions: this.currentEntries() });
  }

  autoCalc({ animate = true } = {}) {
    const blocker = this.autoCalcBlocker();
    if (blocker) {
      this.errors = [{ message: blocker }];
      this.render();
      return null;
    }
    this.errors = [];
    this.calc = this.computeCalculation();
    this.revealAll = !animate || prefersReducedMotion();
    sfx('confirm');
    this.render();
    if (!this.revealAll) this.startReveal();
    this.o.onAutoCalc?.(this.calc);
    return this.calc;
  }

  startReveal() {
    clearTimeout(this.revealTimer);
    const lines = [...this.container.querySelectorAll('.pcw-calc__body .pcw-line')];
    lines.forEach((l) => l.classList.add('is-pending'));
    let i = 0;
    const step = () => {
      if (i >= lines.length) { this.revealAll = true; this.renderCalcControls(); return; }
      lines[i].classList.remove('is-pending');
      lines[i].classList.add('is-shown');
      if (lines[i].classList.contains('pcw-line--cancel')) sfx('reduce');
      i += 1;
      this.revealTimer = setTimeout(step, REVEAL_MS);
    };
    step();
  }

  skipReveal() {
    clearTimeout(this.revealTimer);
    this.revealAll = true;
    this.container.querySelectorAll('.pcw-calc__body .pcw-line').forEach((l) => l.classList.remove('is-pending'));
    this.renderCalcControls();
  }

  judge() {
    if (this.locked) return this.judgement;
    const input = this.input();
    const result = judgeAnswer(this.question, input);
    if (result.status === 'incomplete') {
      this.errors = result.errors;
      this.judgement = null;
      sfx('softError');
      this.render();
      return result;
    }
    // 自動計算がまだなら、答え合わせの前に計算しておく（演出なし）
    if (!this.calc) {
      const blocker = this.autoCalcBlocker();
      if (!blocker) {
        this.calc = this.computeCalculation();
        this.revealAll = true;
      }
    }
    this.errors = [];
    this.judgement = result;
    if (result.correct && this.o.lockOnCorrect !== false) {
      this.locked = true;
      this.activeSlot = null;
    }
    sfx(result.correct ? 'questionCorrect' : result.verdict === 'unverified' ? 'softError' : 'incorrect');
    this.render();
    this.o.onJudged?.(result, input);
    return result;
  }

  /** 展開のヒント（入力した公式のうち、まだ空欄や誤りがある最初の公式） */
  expansionHintFor() {
    const entries = Object.values(this.currentEntries());
    const target = entries.find((e) => [...e.numerator, ...e.denominator].some((v) => !isFilled(v))) ?? entries[0];
    return target ? { entry: target, hints: expansionHints(target) } : null;
  }

  // ---------------------------------------------------------------- 描画
  render() {
    const main = h('div', { class: 'pcw__main' }, this.renderFormulaStep(), this.renderExpansionStep());
    const side = h('div', { class: 'pcw__side' }, this.renderPanel(), this.renderNumpad(), this.renderCalc(), this.o.judge === false ? null : this.renderJudge());
    const root = h('div', {
      class: `pcw pcw--${this.mode}${this.locked ? ' is-locked' : ''}${this.given ? ' is-given' : ''}`,
      dataset: { pcw: '', pcwMode: this.mode },
    }, main, side);
    setChildren(this.container, root);
    if (this.activeSlot) {
      const el = root.querySelector(`[data-slot="${slotId(this.activeSlot)}"]`);
      el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }

  renderFormulaStep() {
    const errorIds = new Set(this.errors.map((e) => e.tokenId).filter(Boolean));
    const renderSeq = (seq, part) => {
      const out = [];
      const isCursorHere = (i) => !this.locked && !this.given && this.cursor.index === i
        && ((part === null && this.cursor.part === null) || (part && this.cursor.part && part.fractionId === this.cursor.part.fractionId && part.side === this.cursor.part.side));
      const caret = () => h('span', { class: 'pcw-caret', 'aria-hidden': 'true' });
      if (!seq.length) {
        out.push(h('button', {
          type: 'button',
          class: `pcw-slot-empty${isCursorHere(0) ? ' is-cursor' : ''}`,
          dataset: { pcwPlace: part ? `${part.fractionId}:${part.side}` : 'root', sfx: 'select' },
          disabled: this.locked || this.given,
          onClick: () => this.setCursor(part, 0),
          'aria-label': part ? (part.side === 'numerator' ? '分子に入力する' : '分母に入力する') : '式を入力する',
        }, isCursorHere(0) ? caret() : '＋'));
        return out;
      }
      seq.forEach((t, i) => {
        if (isCursorHere(i)) out.push(caret());
        out.push(this.renderToken(t, errorIds));
      });
      if (isCursorHere(seq.length)) out.push(caret());
      return out;
    };
    this.renderSeqFn = renderSeq;
    const expr = h('div', {
      class: 'pcw-expr',
      dataset: { pcwExpr: '' },
      role: 'group',
      'aria-label': '作成中の数式',
      onClick: (e) => { if (e.target === e.currentTarget && !this.locked && !this.given) this.setCursor(null, this.tokens.length); },
    }, renderSeq(this.tokens, null));
    const selected = this.selectedId ? findToken(this.tokens, this.selectedId) : null;
    return h('section', { class: 'pcw-step pcw-step--formula', dataset: { pcwStep: 'formula' } },
      h('h3', { class: 'pcw-step__title' }, h('span', { class: 'pcw-step__no' }, 'STEP 1'), this.given ? '与えられた式' : '式をつくる！'),
      h('div', { class: 'pcw-expr-wrap' }, expr),
      selected ? this.renderTokenMenu(selected) : null,
      this.errors.length ? h('ul', { class: 'pcw-errors', role: 'alert', dataset: { pcwErrors: '' } }, [...new Set(this.errors.map((e) => e.message))].map((m) => h('li', {}, m))) : null);
  }

  renderToken(t, errorIds) {
    const selected = this.selectedId === t.id;
    const cls = ['pcw-tok', `pcw-tok--${t.kind === 'formula' ? t.type : t.kind}`, selected ? 'is-selected' : '', errorIds.has(t.id) ? 'is-error' : ''].join(' ');
    const select = () => {
      if (this.locked || this.given) return;
      this.selectedId = selected ? null : t.id;
      this.render();
    };
    if (t.kind === 'fraction') {
      const num = this.renderSeqFn(t.numerator, { fractionId: t.id, side: 'numerator' });
      const den = this.renderSeqFn(t.denominator, { fractionId: t.id, side: 'denominator' });
      return h('span', { class: cls, dataset: { tokenId: t.id } },
        h('button', {
          type: 'button', class: 'pcw-frac-handle', onClick: select, disabled: this.locked || this.given, dataset: { tokenSelect: t.id, sfx: 'select' }, 'aria-label': '分数を選ぶ',
        }, '分数'),
        renderVFrac(h('span', { class: 'pcw-frac-part' }, num), h('span', { class: 'pcw-frac-part' }, den), 'pcw-frac'));
    }
    let label;
    if (t.kind === 'op') label = OP_LABELS[t.op];
    else if (t.kind === 'paren') label = t.paren === '(' ? '（' : '）';
    else label = renderFormulaSymbol(t);
    return h('button', {
      type: 'button', class: cls, onClick: select, disabled: this.locked || this.given, dataset: { tokenId: t.id, tokenSelect: t.id, sfx: 'select' }, 'aria-pressed': String(selected),
    }, label);
  }

  renderTokenMenu(t) {
    const b = (label, action, onClick, extra = {}) => h('button', {
      type: 'button', class: 'btn btn--small btn--secondary', dataset: { action, ...(extra.dataset ?? {}) }, onClick, disabled: extra.disabled,
    }, label);
    const items = [];
    if (t.kind === 'formula') {
      items.push(b(t.type === 'integer' ? '数を変える' : 'n・r を変える', 'pcw-token-edit', () => this.askFormula(t.type, t)));
      if (t.type !== 'integer') {
        for (const type of ['permutation', 'combination', 'factorial']) {
          if (type === t.type) continue;
          items.push(b(`${type === 'factorial' ? 'n!' : type === 'permutation' ? 'nPr' : 'nCr'} に変える`, 'pcw-token-type', () => {
            const patch = { type, n: t.n };
            if (type !== 'factorial') patch.r = t.r ?? (t.n !== undefined ? Math.min(2, t.n) : undefined);
            this.replaceToken(t.id, patch);
          }, { dataset: { pcwType: type } }));
        }
      }
    } else if (t.kind === 'op') {
      for (const op of ['+', '-', '*', '/']) {
        if (op !== t.op) items.push(b(`${OP_LABELS[op]} に変える`, 'pcw-token-op', () => this.replaceToken(t.id, { op }), { dataset: { pcwOpTo: op } }));
      }
    } else if (t.kind === 'fraction') {
      items.push(b('分子に入力', 'pcw-frac-num', () => this.setCursor({ fractionId: t.id, side: 'numerator' }, t.numerator.length)));
      items.push(b('分母に入力', 'pcw-frac-den', () => this.setCursor({ fractionId: t.id, side: 'denominator' }, t.denominator.length)));
    }
    items.push(b('この後ろに入力', 'pcw-token-after', () => this.placeCursorAfter(t.id)));
    items.push(b('削除', 'pcw-token-delete', () => this.removeToken(t.id)));
    const title = t.kind === 'formula' ? `${FORMULA_LABELS[t.type]}を選んでいます` : t.kind === 'op' ? '演算記号を選んでいます' : t.kind === 'fraction' ? '分数を選んでいます' : '括弧を選んでいます';
    return h('div', { class: 'pcw-token-menu', dataset: { pcwTokenMenu: t.id } },
      h('span', { class: 'pcw-token-menu__title' }, title),
      h('div', { class: 'pcw-token-menu__actions' }, items,
        h('button', {
          type: 'button', class: 'btn btn--small btn--ghost', dataset: { action: 'pcw-token-close', sfx: 'cancel' }, onClick: () => { this.selectedId = null; this.render(); },
        }, 'とじる')));
  }

  renderPanel() {
    if (this.given) return null;
    const inFraction = Boolean(this.cursor.part);
    const key = (label, onClick, data, extra = {}) => h('button', {
      type: 'button', class: `pcw-key ${extra.cls ?? ''}`, onClick, disabled: this.locked || extra.disabled, dataset: { sfx: extra.sfx ?? 'select', ...data }, 'aria-label': extra.aria,
    }, label);
    const digit = (d) => key(d, () => this.typeDigit(d), { pcwDigit: d }, { cls: 'pcw-key--digit', sfx: 'none' });
    const op = (o) => key(OP_LABELS[o], () => { this.insert(opToken(o)); sfx('select'); }, { pcwOp: o }, { cls: 'pcw-key--op', sfx: 'none' });
    const paren = (p) => key(p === '(' ? '（' : '）', () => { this.insert(parenToken(p)); sfx('select'); }, { pcwParen: p }, { cls: 'pcw-key--op', sfx: 'none' });
    const tool = (icon, action, onClick, disabled, aria) => key(h('span', { class: 'pcw-key__icon', 'aria-hidden': 'true' }, icon), onClick, { action }, {
      cls: `pcw-key--tool pcw-key--${action.replace('pcw-', '')}`, disabled, aria, sfx: 'none',
    });
    // 横6 × 縦4
    const keys = [
      tool('↶', 'pcw-undo', () => { this.undo(); sfx('undo'); }, !this.undoStack.length, '元に戻す'),
      ...['1', '2', '3', '4', '5'].map(digit),
      tool('↷', 'pcw-redo', () => { this.redo(); sfx('undo'); }, !this.redoStack.length, 'やり直す'),
      ...['6', '7', '8', '9', '0'].map(digit),
      paren('('), paren(')'), op('+'), op('-'), op('*'), op('/'),
      tool('AC', 'pcw-clear', () => { this.clear(); sfx('reset'); }, !this.tokens.length, 'クリア'),
      key(h('span', { class: 'pcw-key__sym' }, renderFormulaSymbol({ type: 'permutation', n: 'n', r: 'r' })), () => this.askFormula('permutation'), { pcwAdd: 'permutation' }, { cls: 'pcw-key--formula', aria: '順列 nPr を追加' }),
      key(h('span', { class: 'pcw-key__sym' }, renderFormulaSymbol({ type: 'combination', n: 'n', r: 'r' })), () => this.askFormula('combination'), { pcwAdd: 'combination' }, { cls: 'pcw-key--formula', aria: '組合せ nCr を追加' }),
      key('n!', () => this.askFormula('factorial'), { pcwAdd: 'factorial' }, { cls: 'pcw-key--formula', aria: '階乗 n! を追加' }),
      key(h('span', { class: 'pcw-key__frac' }, renderVFrac('□', '□')), () => { this.insert(fractionToken()); sfx('select'); }, { pcwAdd: 'fraction' }, {
        cls: 'pcw-key--op', disabled: inFraction, aria: '分数を追加', sfx: 'none',
      }),
      key('⌫', () => this.backspace(), { action: 'pcw-backspace' }, { cls: 'pcw-key--erase', aria: '1つ消す', sfx: 'none' }),
    ];
    keys.forEach((k) => { if (k.getAttribute('aria-label')) k.title = k.getAttribute('aria-label'); });
    // 色をつける（目立たせる）のは、式に nPr・nCr・n! があるときだけ（4×3 のような式では色をつけない）
    const hasExpandable = (list) => list.some((t) => (t.kind === 'fraction'
      ? hasExpandable(t.numerator) || hasExpandable(t.denominator)
      : t.kind === 'formula' && isExpandableType(t.type)));
    const expandable = hasExpandable(this.tokens);
    const expandButton = this.needsExpansion
      ? h('button', {
        type: 'button',
        class: `btn ${expandable ? 'btn--primary' : 'btn--secondary'} pcw-expand-btn${expandable && (this.stale || this.confirmedSpec === null) ? ' is-attention' : ''}`,
        dataset: { action: 'pcw-expand', sfx: 'none' },
        disabled: this.locked || !this.tokens.length,
        onClick: () => this.confirmExpansion(true),
      }, '式をひろげる ▼')
      : null;
    return h('section', { class: 'pcw-panel', dataset: { pcwPanel: '' }, 'aria-label': '数式入力パネル' },
      inFraction ? h('p', { class: 'pcw-panel__where' }, this.cursor.part.side === 'numerator' ? '分子（上）に入力しています' : '分母（下）に入力しています',
        h('button', {
          type: 'button', class: 'btn btn--small btn--ghost', dataset: { action: 'pcw-leave-fraction', sfx: 'tap' }, onClick: () => this.placeCursorAfter(this.cursor.part.fractionId),
        }, '分数の外へ ›')) : null,
      h('div', { class: 'pcw-keys' }, keys),
      expandButton ? h('div', { class: 'pcw-tools' }, expandButton) : null);
  }

  renderExpansionStep() {
    if (!this.needsExpansion) return null;
    const p = this.parse();
    const hasFormula = p.ok && collectFormulaNodes(p.ast).length > 0;
    if (p.ok && !hasFormula) return null;
    const entries = Object.values(this.currentEntries());
    let body;
    if (this.confirmedSpec === null || !entries.length) {
      body = h('p', { class: 'pcw-note' }, this.given ? '' : 'P・C・! を使った式を作ったら「式をひろげる」を押そう。公式ごとに展開式の入力枠が出るよ。');
    } else {
      const wrongNodes = this.judgement?.expansion?.nodes ?? {};
      body = h('div', { class: 'pcw-exps' }, entries.map((e) => this.renderExpansionEntry(e, wrongNodes[e.nodeId])));
    }
    return h('section', { class: 'pcw-step pcw-step--expand', dataset: { pcwStep: 'expand' } },
      h('h3', { class: 'pcw-step__title' }, h('span', { class: 'pcw-step__no' }, 'STEP 2'), '式をひろげる！'),
      h('p', { class: 'pcw-step__lead' }, 'まずは約分する前の式を入力しよう！'),
      this.stale ? h('p', { class: 'pcw-note pcw-note--stale', role: 'status', dataset: { pcwStale: '' } }, '式が変わったよ。「式をひろげる」を押して、入力枠を作り直そう。') : null,
      body,
      !this.given && this.confirmedSpec !== null ? h('button', {
        type: 'button',
        class: 'btn btn--small btn--ghost pcw-edit-formula',
        dataset: { action: 'pcw-edit-formula', sfx: 'tap' },
        disabled: this.locked,
        onClick: () => {
          this.activeSlot = null;
          this.render();
          this.container.querySelector('[data-pcw-step="formula"]')?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
        },
      }, '↑ 式を修正する') : null);
  }

  renderExpansionEntry(e, validation) {
    const slot = (side, index) => {
      const s = { nodeId: e.nodeId, side, index };
      const active = this.activeSlot && slotId(this.activeSlot) === slotId(s);
      const v = e[side][index];
      const wrong = validation && !validation.correct && validation.wrong[side].includes(index);
      return h('button', {
        type: 'button',
        class: ['pcw-slot', active ? 'is-active' : '', isFilled(v) ? 'is-filled' : 'is-empty', wrong ? 'is-wrong' : ''].join(' '),
        dataset: { slot: slotId(s), sfx: 'tap' },
        disabled: this.locked,
        'aria-label': `${side === 'numerator' ? (e.type === 'combination' ? '分子' : '') : '分母'}${index + 1}番目の数${isFilled(v) ? `：${v}` : '（空欄）'}`,
        onClick: () => { this.activeSlot = s; this.render(); },
      }, isFilled(v) ? v : '');
    };
    const row = (side) => {
      const out = [];
      e[side].forEach((_, i) => {
        if (i > 0) out.push(h('span', { class: 'ax-op' }, '×'));
        out.push(slot(side, i));
      });
      return h('span', { class: 'pcw-slot-row' }, out);
    };
    let figure;
    if (e.special) figure = h('span', { class: 'pcw-special' }, h('span', { class: 'ax-num' }, '1'), h('small', {}, '（r が 0 や 0! のときは、何もかけない積と考えて 1 だよ）'));
    else if (e.denominator.length) figure = renderVFrac(row('numerator'), row('denominator'), 'pcw-frac-slots');
    else figure = row('numerator');
    const mark = validation ? h('span', { class: `pcw-mark ${validation.correct ? 'is-ok' : 'is-ng'}` }, validation.correct ? '○' : '×') : null;
    return h('div', { class: 'pcw-exp', dataset: { expNode: e.nodeId } },
      h('span', { class: 'pcw-exp__formula' }, renderFormulaSymbol(e), h('span', { class: 'ax-op' }, '＝')),
      h('span', { class: 'pcw-exp__body' }, figure),
      mark);
  }

  renderNumpad() {
    if (!this.needsExpansion || !this.activeSlot || this.locked) return null;
    const k = (label, key, cls = '') => h('button', {
      type: 'button', class: `pcw-nkey ${cls}`, dataset: { pcwKey: key, sfx: 'none' }, onClick: () => this.slotKey(key),
    }, label);
    return h('section', { class: 'pcw-numpad', dataset: { pcwNumpad: '' }, 'aria-label': '数字入力パネル' },
      h('div', { class: 'pcw-numpad__keys' },
        ['7', '8', '9', '4', '5', '6', '1', '2', '3'].map((d) => k(d, d)),
        k('クリア', 'C', 'pcw-nkey--sub'), k('0', '0'), k('⌫', 'BS', 'pcw-nkey--sub')),
      h('div', { class: 'pcw-numpad__nav' }, k('次の枠へ ›', 'next', 'pcw-nkey--nav'), k('決定', 'done', 'pcw-nkey--done')));
  }

  renderCalc() {
    const blocker = this.autoCalcBlocker();
    const button = h('button', {
      type: 'button', class: 'btn btn--secondary pcw-autocalc', dataset: { action: 'pcw-autocalc', sfx: 'none' }, disabled: Boolean(blocker), onClick: () => this.autoCalc(),
    }, '🧮 自動計算する');
    const body = this.calc
      ? (this.calc.ok
        ? h('div', { class: 'pcw-calc__body', dataset: { pcwCalc: 'ok' } }, renderCalculation(this.calc, { unit: this.question.unit }))
        : h('p', { class: 'pcw-calc__error', role: 'alert', dataset: { pcwCalc: 'error' } }, this.calc.message))
      : null;
    this.calcControls = h('div', { class: 'pcw-calc__controls' });
    const sec = h('section', { class: 'pcw-calc', dataset: { pcwCalcArea: '' }, 'aria-live': 'polite' },
      button,
      blocker && !this.calc ? h('p', { class: 'pcw-calc__hint' }, blocker) : null,
      body,
      this.calcControls);
    this.fillCalcControls();
    return sec;
  }

  renderCalcControls() { this.fillCalcControls(); }

  fillCalcControls() {
    if (!this.calcControls) return;
    if (!this.calc?.ok) { setChildren(this.calcControls); return; }
    setChildren(this.calcControls, this.revealAll
      ? h('button', {
        type: 'button', class: 'btn btn--small btn--ghost', dataset: { action: 'pcw-calc-replay', sfx: 'tap' }, onClick: () => { this.revealAll = false; this.startReveal(); this.fillCalcControls(); },
      }, '↻ もう一度計算過程を見る')
      : h('button', {
        type: 'button', class: 'btn btn--small btn--ghost', dataset: { action: 'pcw-calc-skip', sfx: 'tap' }, onClick: () => this.skipReveal(),
      }, '結果まで進める ⏭'));
  }

  renderJudge() {
    const j = this.judgement;
    const button = this.locked ? null : h('button', {
      type: 'button', class: 'btn btn--primary btn--check pcw-judge-btn', dataset: { action: 'pcw-judge', sfx: 'none' }, onClick: () => this.judge(),
    }, '答え合わせ');
    let panel = null;
    if (j && j.status === 'judged') {
      const title = j.correct ? '⭕ 正解！' : j.verdict === 'unverified' ? '🤔 もう一歩！' : '✖ もう一度考えてみよう';
      const row = (label, ok) => h('li', { class: `pcw-verdict__row ${ok ? 'is-ok' : 'is-ng'}`, dataset: { verdictPart: label } }, h('span', {}, label), h('strong', {}, ok ? '○' : (j.verdict === 'unverified' && label === '立式' ? '△' : '×')));
      panel = h('div', { class: `pcw-verdict is-${j.verdict}`, role: 'status', dataset: { pcwVerdict: j.verdict } },
        h('p', { class: 'pcw-verdict__title' }, title),
        this.question.answerType === 'formula' ? h('ul', { class: 'pcw-verdict__rows' },
          row('立式', j.formula.correct),
          j.expansion ? row('展開式', j.expansion.correct) : null) : null,
        j.messages.length ? h('ul', { class: 'pcw-verdict__msgs' }, j.messages.map((m) => h('li', {}, m))) : null);
    }
    return h('section', { class: 'pcw-judge', dataset: { pcwJudge: '' } }, panel, button);
  }
}

export const slotId = (s) => `${s.nodeId}|${s.side}|${s.index}`;

// ---------------------------------------------------------------- 公式の入力ダイアログ
const DIALOG_TITLES = {
  permutation: '順列を追加する', combination: '組合せを追加する', factorial: '階乗を追加する', integer: '整数を追加する',
};

/**
 * n・r（または整数）を入力するダイアログ。決定で { n, r } / { n } / { value }、キャンセルで null。
 * 範囲外（r > n・n が上限より大きい）はその場で案内して決定させない。
 */
export function openFormulaDialog(screens, type, existing = null) {
  return new Promise((resolve) => {
    const fields = type === 'integer' ? ['value'] : type === 'factorial' ? ['n'] : ['n', 'r'];
    const values = {};
    for (const f of fields) values[f] = existing && existing[f] !== undefined && existing[f] !== null ? String(existing[f]) : '';
    let active = fields.find((f) => values[f] === '') ?? fields[0];
    let message = '';
    let result = null;
    const maxDigits = type === 'integer' ? String(FORMULA_LIMITS.maxInteger).length : 2;
    const body = h('div', { class: 'pcw-dialog' });
    const fieldBtn = (f) => h('button', {
      type: 'button',
      class: `pcw-dialog__field${active === f ? ' is-active' : ''}${values[f] === '' ? ' is-empty' : ''}`,
      dataset: { pcwField: f, sfx: 'tap' },
      'aria-label': f === 'value' ? '整数' : f,
      onClick: () => { active = f; draw(); },
    }, values[f] === '' ? '　' : values[f]);
    const preview = () => {
      if (type === 'integer') return h('div', { class: 'pcw-dialog__preview' }, fieldBtn('value'));
      if (type === 'factorial') return h('div', { class: 'pcw-dialog__preview' }, h('span', { class: 'pcw-dialog__lbl' }, 'n'), fieldBtn('n'), h('span', { class: 'pcw-dialog__big' }, '!'));
      return h('div', { class: 'pcw-dialog__preview' },
        h('label', { class: 'pcw-dialog__col' }, h('span', { class: 'pcw-dialog__lbl' }, 'n'), fieldBtn('n')),
        h('span', { class: 'pcw-dialog__big' }, type === 'permutation' ? 'P' : 'C'),
        h('label', { class: 'pcw-dialog__col' }, h('span', { class: 'pcw-dialog__lbl' }, 'r'), fieldBtn('r')));
    };
    const press = (key) => {
      if (key === 'Tab') {
        active = fields[(fields.indexOf(active) + 1) % fields.length];
      } else {
        values[active] = applyNumberKey(values[active], key, maxDigits);
        sfx(key === 'BS' || key === 'C' ? 'erase' : 'input');
        // n を2けた入れたら（または r の欄があれば）自動では移らない：1けたの n もあるため、移動は「次へ」で
      }
      message = '';
      draw();
    };
    const validate = () => {
      for (const f of fields) if (values[f] === '') return f === 'r' ? 'r を入力しよう。' : f === 'n' ? 'n を入力しよう。' : '整数を入力しよう。';
      const token = { kind: 'formula', type };
      for (const f of fields) token[f] = Number(values[f]);
      const code = checkFormulaToken(token);
      return code ? parseMessage(code) : null;
    };
    let modal;
    const ok = () => {
      const err = validate();
      if (err) {
        message = err;
        sfx('softError');
        draw();
        return;
      }
      result = Object.fromEntries(fields.map((f) => [f, Number(values[f])]));
      modal.close('ok');
    };
    const draw = () => {
      const k = (label, key, cls = '') => h('button', {
        type: 'button', class: `pcw-nkey ${cls}`, dataset: { pcwDialogKey: key, sfx: 'none' }, onClick: () => press(key),
      }, label);
      setChildren(body,
        h('p', { class: 'pcw-dialog__lead' }, type === 'integer' ? '0以上の整数を入力しよう。' : type === 'factorial' ? 'n を入力しよう。' : 'n（もとの個数）と r（選ぶ個数）を入力しよう。'),
        preview(),
        message ? h('p', { class: 'pcw-dialog__msg', role: 'alert' }, message) : null,
        h('div', { class: 'pcw-numpad__keys pcw-dialog__keys' },
          ['7', '8', '9', '4', '5', '6', '1', '2', '3'].map((d) => k(d, d)),
          k('クリア', 'C', 'pcw-nkey--sub'), k('0', '0'), k('⌫', 'BS', 'pcw-nkey--sub')),
        fields.length > 1 ? h('div', { class: 'pcw-numpad__nav' }, k(active === 'n' ? 'r の入力へ ›' : 'n の入力へ ›', 'Tab', 'pcw-nkey--nav')) : null,
      );
    };
    draw();
    const onKey = (e) => {
      if (/^[0-9]$/.test(e.key)) { e.preventDefault(); press(e.key); } else if (e.key === 'Backspace') { e.preventDefault(); press('BS'); } else if (e.key === 'Enter') { e.preventDefault(); ok(); } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); press('Tab'); }
    };
    document.addEventListener('keydown', onKey, true);
    modal = screens.openModal({
      title: `${existing ? DIALOG_TITLES[type].replace('追加', '変更') : DIALOG_TITLES[type]}`,
      className: 'modal--pcw-formula',
      body,
      actions: [
        { label: 'キャンセル', variant: 'secondary', id: 'formula-cancel', sfx: 'cancel', onClick: (close) => close('cancel') },
        { label: '決定', variant: 'primary', id: 'formula-ok', sfx: 'none', onClick: () => ok() },
      ],
      onClose: () => {
        document.removeEventListener('keydown', onKey, true);
        resolve(result);
      },
    });
  });
}
