/**
 * 入試チャレンジ：演習画面（大問1つずつ）。
 *
 *   上部バー：もどる・題名・大問番号・難易度・解答方式・クイックミュート（タイマーは表示しない）
 *   左（幅900px以上）：問題文・ルール・図（拡大できる）・操作体験（学習モードだけ）
 *   右：小問のタブ → 小問の問題文 → 答えの入力 → 答え合わせ → ヒント・解説・次へ
 *
 * 学習モード：小問を順番に解く（前の小問に正解するか解説を確認すると次へ進める）。ヒント・操作体験・
 *   式で計算（自動計算）・「約分する」が使える。正解すると図に解説の色分けを重ねる。
 * 実戦モード：小問を自由に行き来して入力し、「まとめて答え合わせ」で大問ごとに判定する。答え合わせの前は
 *   自動計算・操作体験・図の強調表示を使わない。答え合わせの後は、間違えた小問を解き直せる。
 * 状態（入力・判定・ヒント）はセッション（exam-session.js）とこの画面が持ち、画面の向きを変えても再描画するだけで消えない。
 */
import { setChildren } from './dom.js';
import { h } from '../../utils/helpers.js';
import { sfx } from '../../audio/sound-manager.js';
import { renderMathText } from '../fraction-view.js';
import { keyFromKeyboard } from '../number-pad.js';
import { FormulaWorkspace } from './formula-workspace.js';
import { advTopbar } from './pc-screens.js';
import { renderExamVisual, isSelectableVisual } from './exam-visuals.js';
import {
  applyExamFractionKey, applyLinearKey, emptyInput, numericKind, renderAnswerInput,
} from './exam-answer-workspace.js';
import { applyNumberKey } from '../number-pad.js';
import { buildQuestion } from '../../advanced/advanced-question.js';
import {
  EXAM_INFO, difficultyLabel, examModeLabel, findExamCategory, knowledgeLabel, scopeLabel,
} from '../../advanced/exam/exam-config.js';
import {
  answerText, formulaQuestion, isEmptyInput, judgePart, partMaxDigits,
} from '../../advanced/exam/exam-answer-validator.js';
import {
  advance, currentQuestion, isLastQuestion, judgeAll, partDone, partMark, partUnlocked, questionDone,
  recordAutoCalc, recordExplanation, recordHint, recordResult, setPartIndex,
} from '../../advanced/exam/exam-session.js';

const PART_LABELS = ['(1)', '(2)', '(3)', '(4)'];
const partLabel = (i) => PART_LABELS[i] ?? `(${i + 1})`;
const text = (t) => renderMathText(t);

export class ExamPlayScreen {
  /**
   * @param {HTMLElement} el
   * @param {object} o { session, screens, onQuit, onFinish, onHelp, lessonInfo(id) → { id, code, title } | null, onOpenLesson(id),
   *   developer, startPart（開発者確認：最初に開く小問の番号） }
   */
  constructor(el, o) {
    this.el = el;
    this.o = o;
    this.session = o.session;
    this.ui = {}; // 小問ごとの画面の状態（入力先の欄・メッセージ・ヒントの段階）
    this.explore = {}; // 大問ごとの操作体験の状態
    this.ws = null;
    this.onKey = (e) => this.handleKey(e);
    document.addEventListener('keydown', this.onKey);
    if (Number.isInteger(o.startPart) && o.startPart > 0) {
      // 開発者確認：前の小問を「解説を確認した」扱いにして、指定の小問から始める（学習モード）
      const qe = currentQuestion(this.session);
      if (this.session.mode === 'learning') qe.parts.slice(0, o.startPart).forEach((pe) => { pe.explanationViewed = true; });
      qe.partIndex = Math.min(o.startPart, qe.parts.length - 1);
    }
    this.render(true);
  }

  destroy() {
    document.removeEventListener('keydown', this.onKey);
    this.ws?.destroy();
    this.ws = null;
  }

  get qe() { return currentQuestion(this.session); }

  get pe() { return this.qe.parts[this.qe.partIndex]; }

  get learning() { return this.session.mode === 'learning'; }

  uiFor(qi = this.session.index, pi = this.qe.partIndex) {
    const k = `${qi}-${pi}`;
    if (!this.ui[k]) this.ui[k] = { field: 'numerator', message: null, hintLevel: 0 };
    return this.ui[k];
  }

  inputFor(pe) {
    if (!pe.input) pe.input = emptyInput(pe.part, this.session.mode);
    return pe.input;
  }

  /** 小問の入力を変えられるか */
  get editable() {
    const pe = this.pe;
    if (pe.solved) return false;
    if (!this.learning && this.qe.checked && pe.lastResult?.correct) return false;
    return true;
  }

  // ---------------------------------------------------------------- 描画
  render(focus = false) {
    this.ws?.destroy();
    this.ws = null;
    const s = this.session;
    const q = this.qe.question;
    const cat = findExamCategory(q.category);
    this.left = h('section', { class: 'exp-problem', 'aria-label': '問題' });
    this.right = h('section', { class: 'exp-answer', 'aria-label': '小問と解答' });
    setChildren(this.el, h('div', {
      class: `hatten hatten-play exam exam-play ${this.learning ? 'is-learning' : 'is-practice'}`,
      dataset: { examQuestion: q.id, examMode: s.mode, examPart: this.pe.part.id },
    },
    advTopbar({
      title: `${EXAM_INFO.icon} ${EXAM_INFO.name}`,
      onBack: () => this.o.onQuit(),
      onHelp: this.o.onHelp,
      extra: h('span', { class: 'hatten-play__meta' },
        h('span', { class: 'hatten-chip', dataset: { examProgress: `${s.index + 1}/${s.questions.length}` } }, `大問 ${s.index + 1} / ${s.questions.length}`),
        h('span', { class: 'hatten-chip hatten-chip--diff' }, difficultyLabel(q.difficulty)),
        h('span', { class: 'hatten-chip hatten-chip--mode' }, examModeLabel(s.mode))),
    }),
    h('main', { class: 'exam-play__body' },
      h('div', { class: 'exam-play__cols' }, this.left, this.right))));
    this.renderProblem(cat);
    this.renderAnswer();
    if (focus) this.el.querySelector('.exp-problem__text')?.focus({ preventScroll: true });
  }

  /** 図に重ねる表示：操作体験の結果、または（学習モードで小問が終わったとき）解説の色分け */
  currentOverlay() {
    const ex = this.explore[this.session.index];
    if (ex?.result?.overlay && this.learning) return ex.result.overlay;
    const pe = this.pe;
    if (this.learning && partDone(pe)) return pe.part.explanation?.overlay ?? this.qe.question.explanationOverlay ?? null;
    return null;
  }

  renderVisual() {
    const q = this.qe.question;
    const pe = this.pe;
    const selecting = pe.part.answerType === 'select' && isSelectableVisual(q.visual.type);
    const input = selecting ? this.inputFor(pe) : null;
    return renderExamVisual(q.visual, {
      overlay: this.currentOverlay(),
      select: selecting ? {
        ids: input.ids,
        disabled: !this.editable,
        onToggle: (id) => {
          const ids = input.ids.includes(id) ? input.ids.filter((x) => x !== id) : [...input.ids, id];
          pe.input = { ids };
          this.uiFor().message = null;
          sfx('tap');
          this.refresh();
        },
      } : null,
    });
  }

  renderProblem(cat) {
    const q = this.qe.question;
    const visualBox = h('div', { class: 'exp-visual' }, this.renderVisual());
    this.visualBox = visualBox;
    setChildren(this.left,
      h('p', { class: 'exp-problem__cat' }, `${cat?.icon ?? ''} ${cat?.label ?? ''}`, h('span', { class: 'exp-problem__title' }, `｜${q.title}`)),
      h('p', { class: 'exp-problem__text', 'data-autofocus': '', tabindex: '-1' }, text(q.question)),
      q.rules?.length ? h('div', { class: 'exp-rules' }, h('p', { class: 'exp-rules__head' }, '〈ルール〉'), h('ol', {}, q.rules.map((r) => h('li', {}, text(r))))) : null,
      visualBox,
      h('div', { class: 'exp-visual__tools' },
        h('button', {
          type: 'button', class: 'btn btn--small btn--ghost', dataset: { action: 'exam-zoom', sfx: 'page' }, onClick: () => this.openZoom(),
        }, '🔍 図を拡大')),
      this.learning && q.explore ? this.renderExplore() : null,
      h('p', { class: 'exp-source' }, `※${EXAM_INFO.sourceLabel}`),
      this.o.developer ? h('p', { class: 'pcp-dev' }, `DEV ${q.id}・${scopeLabel(q.minGrade)}・${q.requiredKnowledge.map(knowledgeLabel).join('・')}${q.requiresCombinatorics ? '・順列組合せ' : ''}`) : null);
  }

  /** 入力や選択だけ変わったとき（図と右側だけ描き直す） */
  refresh() {
    this.ws?.destroy();
    this.ws = null;
    if (this.visualBox) setChildren(this.visualBox, this.renderVisual());
    this.renderAnswer();
  }

  renderExplore() {
    const q = this.qe.question;
    const st = this.explore[this.session.index] ?? (this.explore[this.session.index] = { values: Object.fromEntries(q.explore.inputs.map((i) => [i.id, i.options[0]])), result: null });
    return h('details', { class: 'exp-explore', dataset: { examExplore: '' }, open: st.open ? true : null, onToggle: (e) => { st.open = e.target.open; } },
      h('summary', {}, `🧪 操作体験：${q.explore.title}`),
      h('div', { class: 'exp-explore__inputs' }, q.explore.inputs.map((inp) => h('div', { class: 'exp-explore__field' },
        h('span', { class: 'exp-explore__label' }, inp.label),
        h('div', { class: 'hatten-seg exp-explore__seg' }, inp.options.map((opt) => h('button', {
          type: 'button',
          class: `hatten-seg__item${st.values[inp.id] === opt ? ' is-selected' : ''}`,
          'aria-pressed': String(st.values[inp.id] === opt),
          dataset: { exploreInput: inp.id, exploreValue: String(opt), sfx: 'tap' },
          onClick: () => { st.values[inp.id] = opt; this.renderProblemOnly(); },
        }, String(opt))))))),
      h('div', { class: 'exp-explore__actions' },
        h('button', {
          type: 'button', class: 'btn btn--secondary btn--small', dataset: { action: 'exam-explore-run', sfx: 'select' }, onClick: () => { st.result = q.explore.run({ ...st.values }); st.open = true; this.renderProblemOnly(); },
        }, '▶ やってみる'),
        st.result ? h('button', {
          type: 'button', class: 'btn btn--ghost btn--small', dataset: { action: 'exam-explore-reset', sfx: 'cancel' }, onClick: () => { st.result = null; this.renderProblemOnly(); },
        }, 'もとにもどす') : null),
      st.result ? h('p', { class: 'exp-explore__msg', role: 'status', dataset: { exploreMessage: '' } }, text(st.result.message)) : null);
  }

  renderProblemOnly() {
    this.renderProblem(findExamCategory(this.qe.question.category));
  }

  renderTabs() {
    const qe = this.qe;
    return h('div', { class: 'exp-tabs', role: 'tablist', 'aria-label': '小問' }, qe.parts.map((pe, i) => {
      const unlocked = partUnlocked(this.session, qe, i);
      let state = '';
      if (pe.solved) state = 'is-solved';
      else if (pe.explanationViewed) state = 'is-viewed';
      else if (!this.learning && qe.checked && pe.lastResult && !pe.lastResult.correct) state = 'is-wrong';
      else if (!this.learning && !isEmptyInput(pe.part, pe.input)) state = 'is-filled';
      return h('button', {
        type: 'button',
        role: 'tab',
        class: `exp-tab ${state}${i === qe.partIndex ? ' is-current' : ''}`,
        'aria-selected': String(i === qe.partIndex),
        disabled: !unlocked,
        title: unlocked ? '' : '前の小問を終えると進めるよ',
        dataset: { examTab: String(i + 1), sfx: 'tap' },
        onClick: () => { if (setPartIndex(this.session, i)) this.render(); },
      }, partLabel(i), (this.learning ? partDone(pe) : qe.checked) ? h('span', { class: 'exp-tab__mark' }, partMark(pe)) : (unlocked ? null : h('span', { 'aria-hidden': 'true' }, ' 🔒')));
    }));
  }

  renderAnswer() {
    const qe = this.qe;
    const pe = this.pe;
    const part = pe.part;
    const ui = this.uiFor();
    const input = this.inputFor(pe);
    const editable = this.editable;
    const area = h('div', { class: 'exp-input' });
    const useWorkspace = part.answerType === 'formula' && this.learning && input.tokens;
    if (useWorkspace) {
      if (pe.solved) area.append(this.renderSolvedFormula(pe));
      else this.mountFormulaWorkspace(area, pe);
    } else {
      area.append(renderAnswerInput({
        part,
        input,
        ui,
        practice: !this.learning,
        disabled: !editable,
        onInput: (next) => { pe.input = next; ui.message = null; this.refresh(); },
        onField: (f) => { ui.field = f; this.refresh(); },
      }));
    }
    const r = pe.lastResult;
    const showVerdict = r && (this.learning || qe.checked);
    setChildren(this.right,
      this.renderTabs(),
      h('div', { class: 'exp-part', dataset: { examPartId: part.id } },
        h('p', { class: 'exp-part__q' }, h('strong', {}, partLabel(qe.partIndex)), ' ', text(part.question)),
        area,
        ui.message ? h('p', { class: 'exp-msg', role: 'alert', dataset: { examMessage: '' } }, ui.message) : null,
        showVerdict && !useWorkspace ? this.renderVerdict(pe) : null,
        this.renderPartActions(pe)),
      this.renderFooter());
  }

  renderVerdict(pe) {
    const r = pe.lastResult;
    let title = r.correct ? '⭕ 正解！' : '✖ もう一度考えてみよう';
    if (r.empty) title = '✖ 未入力';
    else if (r.soft === 'not-reduced') title = '🤏 おしい！';
    else if (r.verdict === 'unverified') title = '🤔 もう一歩！';
    const showAnswer = pe.explanationViewed || (!this.learning && this.qe.checked && pe.solved);
    return h('div', { class: `pcw-verdict exp-verdict is-${r.verdict}`, role: 'status', dataset: { examVerdict: r.verdict, examSoft: r.soft ?? '' } },
      h('p', { class: 'pcw-verdict__title' }, title),
      r.message && !r.empty && !r.correct ? h('p', { class: 'exp-verdict__msg' }, r.message) : null,
      showAnswer ? h('p', { class: 'exp-verdict__answer' }, '正解：', text(answerText(pe.part))) : null);
  }

  /** 学習モードの立式の小問（既存の数式の作業エリア。自動計算・立式の判定） */
  mountFormulaWorkspace(area, pe) {
    const q = formulaQuestion(this.qe.question, pe.part);
    const box = h('div', { class: 'exp-formula' });
    area.append(h('p', { class: 'exa-note' }, '式を作って答え合わせをしよう（考え方に合った式なら正解）。自動計算で値も確かめられるよ。'), box);
    this.ws = new FormulaWorkspace(box, {
      question: q,
      mode: 'formula',
      screens: this.o.screens,
      unit: pe.part.unit,
      initialTokens: pe.input.tokens,
      onChange: () => { pe.input = { tokens: this.ws.input().tokens }; },
      onAutoCalc: () => recordAutoCalc(this.session),
      onJudged: (result) => {
        pe.input = { tokens: this.ws.input().tokens };
        const res = {
          status: 'judged', verdict: result.verdict, correct: result.correct, message: result.messages?.[0] ?? '', formula: result,
        };
        recordResult(pe, res);
        if (res.correct) setTimeout(() => this.render(), 0);
        else this.renderFooterOnly();
      },
    });
  }

  renderSolvedFormula(pe) {
    return h('div', { class: 'pcw-verdict is-correct', role: 'status', dataset: { examVerdict: 'correct' } },
      h('p', { class: 'pcw-verdict__title' }, '⭕ 正解！'),
      h('p', { class: 'exp-verdict__answer' }, '答え：', text(answerText(pe.part))));
  }

  renderPartActions(pe) {
    const ui = this.uiFor();
    const learning = this.learning;
    const part = pe.part;
    const formulaWs = part.answerType === 'formula' && learning && pe.input?.tokens;
    const buttons = [];
    // 答え合わせ（学習モード：小問ごと。実戦モード：答え合わせの後の解き直し）
    if (!formulaWs && this.editable && (learning || this.qe.checked)) {
      buttons.push(h('button', {
        type: 'button', class: 'btn btn--primary btn--check', dataset: { action: 'exam-judge', sfx: 'none' }, onClick: () => this.judgeCurrent(),
      }, learning ? '答え合わせ' : 'もう一度答え合わせ'));
    }
    if (learning && !pe.solved) {
      buttons.push(h('button', {
        type: 'button', class: 'btn btn--secondary', dataset: { action: 'exam-hint', sfx: 'none' }, onClick: () => this.openHint(),
      }, `💡 ヒント${pe.hintsUsed ? `（${ui.hintLevel}/3）` : ''}`));
    }
    if (learning && part.formulaAid && !pe.solved) {
      buttons.push(h('button', {
        type: 'button', class: 'btn btn--secondary', dataset: { action: 'exam-formula-aid', sfx: 'page' }, onClick: () => this.openFormulaAid(),
      }, '🧮 式で計算してみる'));
    }
    // 解説：学習モードはいつでも、実戦モードは答え合わせの後
    if (learning || this.qe.checked) {
      buttons.push(h('button', {
        type: 'button', class: 'btn btn--secondary', dataset: { action: 'exam-explanation', sfx: 'none' }, onClick: () => this.openExplanation(),
      }, '📖 解説を見る'));
    }
    return h('div', { class: 'exp-part__actions' }, buttons);
  }

  renderFooter() {
    const s = this.session;
    const qe = this.qe;
    const learning = this.learning;
    const last = isLastQuestion(s);
    const nodes = [];
    if (!learning && !qe.checked) {
      const filled = qe.parts.filter((pe) => !isEmptyInput(pe.part, pe.input)).length;
      nodes.push(h('p', { class: 'exp-footer__info' }, `入力した小問：${filled} / ${qe.parts.length}`));
      if (qe.partIndex < qe.parts.length - 1) {
        nodes.push(h('button', {
          type: 'button', class: 'btn btn--secondary', dataset: { action: 'exam-next-part', sfx: 'page' }, onClick: () => { setPartIndex(s, qe.partIndex + 1); this.render(); },
        }, `次の小問 ${partLabel(qe.partIndex + 1)} へ ›`));
      }
      nodes.push(h('button', {
        type: 'button', class: 'btn btn--primary', dataset: { action: 'exam-check-all', sfx: 'none' }, onClick: () => this.checkAll(),
      }, '✅ まとめて答え合わせ'));
    } else if (learning && partDone(this.pe) && qe.partIndex < qe.parts.length - 1) {
      nodes.push(h('button', {
        type: 'button', class: 'btn btn--primary', dataset: { action: 'exam-next-part', sfx: 'page' }, onClick: () => { setPartIndex(s, qe.partIndex + 1); this.render(true); },
      }, `次の小問 ${partLabel(qe.partIndex + 1)} へ ›`));
    }
    if (questionDone(s)) {
      nodes.push(h('button', {
        type: 'button',
        class: `btn ${learning || qe.partIndex >= qe.parts.length - 1 ? 'btn--primary' : 'btn--secondary'} exp-next`,
        dataset: { action: last ? 'exam-finish' : 'exam-next', sfx: 'page' },
        onClick: () => {
          if (last) { this.o.onFinish(); return; }
          advance(s);
          this.render(true);
          window.scrollTo(0, 0);
        },
      }, last ? '結果を見る ›' : '次の大問へ ›'));
    }
    this.footer = h('div', { class: 'pcp-footer exp-footer' }, nodes);
    return this.footer;
  }

  renderFooterOnly() {
    const old = this.footer;
    const next = this.renderFooter();
    old?.replaceWith(next);
    // タブの記号も更新する
    this.right.querySelector('.exp-tabs')?.replaceWith(this.renderTabs());
  }

  // ---------------------------------------------------------------- 操作
  judgeCurrent() {
    const pe = this.pe;
    const ui = this.uiFor();
    const result = judgePart(this.qe.question, pe.part, this.inputFor(pe), this.session.mode);
    if (result.status !== 'judged') {
      ui.message = result.message;
      sfx('softError');
      this.refresh();
      return result;
    }
    ui.message = null;
    recordResult(pe, result);
    if (result.correct) sfx('questionCorrect');
    else sfx(result.soft || result.verdict === 'unverified' ? 'softError' : 'incorrect');
    this.render();
    return result;
  }

  async checkAll() {
    const qe = this.qe;
    const empty = qe.parts.filter((pe) => isEmptyInput(pe.part, pe.input)).length;
    if (empty) {
      const ok = await this.o.screens.confirm({
        title: '未入力の小問があります', message: `${empty}つの小問が未入力です。このまま答え合わせをしますか？（未入力の小問は不正解になります）`, okLabel: '答え合わせをする', cancelLabel: 'もどって入力する',
      });
      if (!ok) return null;
    }
    const results = judgeAll(this.session, (part, input) => judgePart(qe.question, part, input, 'practice'), isEmptyInput);
    const correct = results.filter((r) => r.correct).length;
    sfx(correct === results.length ? 'questionCorrect' : 'incorrect');
    // 最初の間違えた小問を開く
    const wrong = results.findIndex((r) => !r.correct);
    qe.partIndex = wrong >= 0 ? wrong : 0;
    this.render();
    return results;
  }

  handleKey(e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector('.modal, dialog[open]')) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    const pe = this.pe;
    if (!this.editable) return;
    const input = this.inputFor(pe);
    const key = keyFromKeyboard(e);
    if (e.key === 'Enter' && (this.learning || this.qe.checked) && !(pe.part.answerType === 'formula' && input.tokens)) {
      if (t?.tagName === 'BUTTON') return;
      e.preventDefault();
      this.judgeCurrent();
      return;
    }
    if (!key) return;
    const kind = numericKind(pe.part, input);
    const ui = this.uiFor();
    if (kind === 'integer') pe.input = { ...input, value: applyNumberKey(input.value ?? '', key, partMaxDigits(pe.part)) };
    else if (kind === 'fraction') pe.input = applyExamFractionKey(pe.part, input, ui.field ?? 'numerator', key);
    else if (pe.part.answerType === 'linear') pe.input = applyLinearKey(pe.part, input, ui.field === 'b' ? 'b' : 'a', key);
    else return;
    e.preventDefault();
    ui.message = null;
    this.refresh();
  }

  openHint() {
    const pe = this.pe;
    const ui = this.uiFor();
    const body = h('div', { class: 'pcp-hint' });
    const draw = () => {
      setChildren(body,
        h('h3', { class: 'pcp-hint__head' }, `${partLabel(this.qe.partIndex)} のヒント`),
        h('ol', { class: 'pcp-hint__list' }, pe.part.hints.slice(0, ui.hintLevel).map((t, i) => h('li', { dataset: { examHintLevel: String(i + 1) } }, text(t)))),
        ui.hintLevel < pe.part.hints.length ? h('button', {
          type: 'button',
          class: 'btn btn--secondary btn--small',
          dataset: { action: 'exam-hint-next', sfx: 'hint' },
          onClick: () => { ui.hintLevel += 1; recordHint(this.session); draw(); },
        }, `ヒント${ui.hintLevel + 1}を見る`) : h('p', { class: 'hatten-note' }, 'ヒントはここまで。わからないときは解説を見よう。'));
    };
    draw();
    this.o.screens.openModal({
      title: '💡 ヒント',
      className: 'modal--pc-hint modal--exam',
      body,
      onClose: () => this.refresh(),
      actions: [{ label: 'とじる', variant: 'primary', id: 'ok', sfx: 'cancel', onClick: (close) => close('ok') }],
    });
  }

  /** 学習モード：「式で計算してみる」（既存の数式入力・自動計算。答えの判定はしない） */
  openFormulaAid() {
    const pe = this.pe;
    const aid = pe.part.formulaAid;
    const q = buildQuestion({
      id: `${this.qe.question.id}-${pe.part.id}-aid`,
      category: this.qe.question.category,
      kind: this.qe.question.learningContent === 'probability' ? 'probability' : 'counting',
      question: pe.part.question,
      expected: aid.expected,
      accepted: aid.accepted,
      answer: { type: pe.part.answer.value?.includes('/') ? 'fraction' : 'integer', value: pe.part.answer.value },
      hints: pe.part.hints,
      unit: pe.part.unit ?? '',
      answerConfig: { expansion: 'never', autoCalc: true },
    });
    const box = h('div', { class: 'exp-aid', dataset: { examFormulaAid: '' } });
    const ws = new FormulaWorkspace(box, {
      question: q, mode: 'formula', screens: this.o.screens, judge: false, unit: pe.part.unit, onAutoCalc: () => recordAutoCalc(this.session),
    });
    this.o.screens.openModal({
      title: '🧮 式で計算してみる',
      className: 'modal--wide modal--exam-aid',
      body: h('div', {}, h('p', { class: 'hatten-note' }, '考えた式を入力して「自動計算する」を押すと、計算の過程と結果が出るよ（正誤は出ません）。答えは小問の入力欄に入れよう。'), box),
      onClose: () => ws.destroy(),
      actions: [{ label: 'とじる', variant: 'primary', id: 'ok', sfx: 'cancel', onClick: (close) => close('ok') }],
    });
  }

  openZoom() {
    const q = this.qe.question;
    this.o.screens.openModal({
      title: '🔍 図',
      className: 'modal--wide modal--exam-zoom',
      body: h('div', { class: 'exp-zoom' }, renderExamVisual(q.visual, { overlay: this.currentOverlay(), large: true })),
      actions: [{ label: 'とじる', variant: 'primary', id: 'ok', sfx: 'cancel', onClick: (close) => close('ok') }],
    });
  }

  openExplanation() {
    const pi = this.qe.partIndex;
    recordExplanation(this.session, pi);
    sfx('page');
    this.o.screens.openModal({
      title: `📖 解説 ${partLabel(pi)}`,
      className: 'modal--wide modal--exam-explanation',
      body: renderExamExplanation(this.qe.question, this.pe.part, { lessonInfo: this.o.lessonInfo, onOpenLesson: this.o.onOpenLesson }),
      actions: [{ label: 'とじる', variant: 'primary', id: 'ok', sfx: 'cancel', onClick: (close) => close('ok') }],
    });
    this.render();
  }
}

/** 解説（手順・図の色分け・正解・別解・関連するレッスン） */
export function renderExamExplanation(question, part, o = {}) {
  const lessons = (question.relatedLessons ?? []).map((id) => o.lessonInfo?.(id)).filter(Boolean);
  return h('div', { class: 'pcp-expl exam-expl', dataset: { examExplanation: `${question.id}-${part.id}` } },
    h('section', {}, h('h3', {}, '考え方'), h('ol', { class: 'exam-expl__steps' }, part.explanation.steps.map((t) => h('li', {}, text(t))))),
    h('section', { class: 'exam-expl__visual' }, renderExamVisual(question.visual, { overlay: part.explanation.overlay ?? question.explanationOverlay ?? null })),
    h('section', {}, h('h3', {}, '答え'), h('p', { class: 'pcp-expl__answer', dataset: { examAnswer: '' } }, text(answerText(part)))),
    part.answerType === 'formula' && part.formula ? h('section', {}, h('h3', {}, '式の例'), h('ul', { class: 'pcp-expl__alts' }, [part.formula.expected, ...part.formula.accepted.filter((x) => x !== part.formula.expected)].map((f) => h('li', {}, specText(f))))) : null,
    part.alternatives?.length ? h('section', {}, h('h3', {}, '別の考え方'), h('ul', { class: 'pcp-expl__notes' }, part.alternatives.map((t) => h('li', {}, text(t))))) : null,
    lessons.length ? h('section', { class: 'exam-expl__lessons' }, h('h3', {}, '関連するレッスン'),
      h('ul', {}, lessons.map((l) => h('li', {},
        o.onOpenLesson ? h('button', {
          type: 'button', class: 'btn btn--small btn--ghost', dataset: { examLesson: l.id, sfx: 'select' }, onClick: () => o.onOpenLesson(l.id),
        }, `${l.code} ${l.title}`) : `${l.code} ${l.title}`)))) : null);
}

/** 仕様文字列の式を、画面の記号で表示する（'4!*5P3' → '4!×5P3'、'[a|b]' → 'a/b'） */
export function specText(spec) {
  return spec.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−').replace(/\+/g, '＋')
    .replace(/\[([^|\]]+)\|([^\]]+)\]/g, '($1)÷($2)');
}
