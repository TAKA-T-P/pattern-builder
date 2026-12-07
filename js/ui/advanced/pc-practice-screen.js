/**
 * 発展学習：問題演習の画面（1問ずつ）。
 * ヘッダー：戻る・題名・問題番号・難易度・解答方式・クイックミュート（タイマーは表示しない）
 * 問題文 → 数式の作業エリア（formula-workspace.js）または P・C・どちらでもない の3択 → ヒント・解説・次の問題へ
 * 自動計算は回数を数えるだけで、正誤・ヒント数・初回正解の判定には影響しない。
 */
import { setChildren } from './dom.js';
import { h } from '../../utils/helpers.js';
import { sfx } from '../../audio/sound-manager.js';
import { FormulaWorkspace } from './formula-workspace.js';
import { advTopbar } from './pc-screens.js';
import {
  PC_DIFFICULTIES, answerModeLabel, findCategory,
} from '../../advanced/advanced-config.js';
import {
  advance, currentEntry, isLast, recordAutoCalc, recordExplanation, recordHint, recordJudgement,
} from '../../advanced/advanced-session.js';
import { expectedAst } from '../../advanced/advanced-question.js';
import { judgeChoice } from '../../advanced/validation/formula-answer-validator.js';
import { buildCalculation } from '../../advanced/expression/calculation-steps.js';
import { astToText } from '../../advanced/expression/expression-text.js';
import { tokensFromSpec } from '../../advanced/expression/expression-schema.js';
import { parseTokens } from '../../advanced/expression/expression-parser.js';
import { renderCalculation, renderExpressionLine } from './expression-view.js';

const CHOICES = [
  { id: 'P', label: '順列（P）', desc: '順番・役割を区別する' },
  { id: 'C', label: '組合せ（C）', desc: '順番・役割を区別しない' },
  { id: 'neither', label: 'どちらでもない', desc: '同じものを繰り返し使える など' },
];

export class PcPracticeScreen {
  /**
   * @param {HTMLElement} el
   * @param {object} o { session, screens, onQuit, onFinish, onHelp, developer }
   */
  constructor(el, o) {
    this.el = el;
    this.o = o;
    this.session = o.session;
    this.hintLevel = 0;
    this.expansionHintLevel = 0;
    this.choice = null;
    this.choiceResult = null;
    this.showQuestion();
  }

  destroy() { this.ws?.destroy(); }

  get entry() { return currentEntry(this.session); }

  showQuestion() {
    this.ws?.destroy();
    this.ws = null;
    this.hintLevel = 0;
    this.expansionHintLevel = 0;
    this.choice = null;
    this.choiceResult = null;
    const q = this.entry.question;
    const s = this.session;
    const diff = PC_DIFFICULTIES.find((d) => d.id === q.difficulty);
    this.work = h('div', { class: 'pcp-work' });
    this.footer = h('div', { class: 'pcp-footer' });
    setChildren(this.el, h('div', { class: 'hatten hatten-play', dataset: { pcQuestion: q.id, pcTemplate: q.templateId ?? '' } },
      advTopbar({
        title: '🧮 計算で求めよう！',
        onBack: () => this.o.onQuit(),
        onHelp: this.o.onHelp,
        extra: h('span', { class: 'hatten-play__meta' },
          h('span', { class: 'hatten-chip', dataset: { pcProgress: `${s.index + 1}/${s.questions.length}` } }, `第${s.index + 1}問 / ${s.questions.length}`),
          h('span', { class: 'hatten-chip hatten-chip--diff' }, diff?.label ?? ''),
          h('span', { class: 'hatten-chip hatten-chip--mode' }, answerModeLabel(s.settings.mode))),
      }),
      h('main', { class: 'hatten-play__body' },
        h('section', { class: 'pcp-question', 'aria-label': '問題' },
          h('p', { class: 'pcp-question__cat' }, `${findCategory(q.category)?.icon ?? ''} ${findCategory(q.category)?.label ?? ''}`),
          h('p', { class: 'pcp-question__text', 'data-autofocus': '', tabindex: '-1' }, q.question),
          q.instruction ? h('p', { class: 'pcp-question__inst' }, q.instruction) : null,
          this.o.developer ? h('p', { class: 'pcp-dev' }, `DEV ${q.templateId}・模範 ${q.expected}`) : null),
        this.work,
        this.footer)));
    if (q.answerType === 'pc-choice') this.renderChoice();
    else {
      this.ws = new FormulaWorkspace(this.work, {
        question: q,
        mode: s.settings.mode,
        screens: this.o.screens,
        unit: q.unit,
        onAutoCalc: () => recordAutoCalc(s),
        onJudged: (result, input) => {
          recordJudgement(s, result, input);
          this.renderFooter();
        },
      });
    }
    this.renderFooter();
    this.el.querySelector('.pcp-question__text')?.focus({ preventScroll: true });
  }

  renderChoice() {
    const q = this.entry.question;
    const r = this.choiceResult;
    const locked = Boolean(r?.correct);
    setChildren(this.work, h('section', { class: 'pcp-choice', dataset: { pcChoiceArea: '' } },
      h('h3', { class: 'pcw-step__title' }, h('span', { class: 'pcw-step__no' }, 'STEP 1'), '考え方を選ぼう！'),
      h('div', { class: 'pcp-choice__options', role: 'radiogroup', 'aria-label': '考え方' }, CHOICES.map((c) => h('button', {
        type: 'button',
        role: 'radio',
        class: `pcp-choice__opt${this.choice === c.id ? ' is-selected' : ''}`,
        'aria-checked': String(this.choice === c.id),
        disabled: locked,
        dataset: { pcChoice: c.id, sfx: 'select' },
        onClick: () => { this.choice = c.id; this.choiceResult = null; this.renderChoice(); },
      }, h('strong', {}, c.label), h('small', {}, c.desc)))),
      r ? h('div', { class: `pcw-verdict is-${r.verdict}`, role: 'status', dataset: { pcwVerdict: r.verdict } },
        h('p', { class: 'pcw-verdict__title' }, r.correct ? '⭕ 正解！' : '✖ もう一度考えてみよう'),
        h('ul', { class: 'pcw-verdict__msgs' }, r.messages.map((m) => h('li', {}, m)))) : null,
      locked ? null : h('button', {
        type: 'button',
        class: 'btn btn--primary btn--check',
        dataset: { action: 'pcw-judge', sfx: 'none' },
        onClick: () => {
          const res = judgeChoice(q, this.choice);
          if (res.status === 'incomplete') { sfx('softError'); return; }
          this.choiceResult = res;
          recordJudgement(this.session, res, { choice: this.choice });
          sfx(res.correct ? 'questionCorrect' : 'incorrect');
          this.renderChoice();
          this.renderFooter();
        },
      }, '答え合わせ')));
  }

  renderFooter() {
    const e = this.entry;
    const canNext = e.solved || e.explanationViewed;
    const last = isLast(this.session);
    setChildren(this.footer,
      h('div', { class: 'pcp-footer__aux' },
        h('button', {
          type: 'button', class: 'btn btn--secondary', dataset: { action: 'pc-hint', sfx: 'none' }, onClick: () => this.openHint(), disabled: e.solved,
        }, `💡 ヒント${e.hintsUsed ? `（${e.hintsUsed}）` : ''}`),
        h('button', {
          type: 'button', class: 'btn btn--secondary', dataset: { action: 'pc-explanation', sfx: 'page' }, onClick: () => this.openExplanation(),
        }, '📖 解説を見る')),
      canNext ? h('button', {
        type: 'button',
        class: 'btn btn--primary pcp-next',
        dataset: { action: last ? 'pc-finish' : 'pc-next', sfx: 'page' },
        onClick: () => {
          if (last) { this.o.onFinish(); return; }
          advance(this.session);
          this.showQuestion();
          window.scrollTo(0, 0);
        },
      }, last ? '結果を見る ›' : '次の問題へ ›') : null,
    );
  }

  openHint() {
    const e = this.entry;
    const q = e.question;
    const body = h('div', { class: 'pcp-hint' });
    const draw = () => {
      const exp = this.ws && this.ws.needsExpansion ? this.ws.expansionHintFor() : null;
      setChildren(body,
        h('h3', { class: 'pcp-hint__head' }, q.answerType === 'pc-choice' ? '考え方のヒント' : q.givenFormula ? '問題のヒント' : '式のヒント'),
        h('ol', { class: 'pcp-hint__list' }, q.hints.slice(0, this.hintLevel).map((t, i) => h('li', { dataset: { pcHintLevel: String(i + 1) } }, t))),
        this.hintLevel < q.hints.length ? h('button', {
          type: 'button',
          class: 'btn btn--secondary btn--small',
          dataset: { action: 'pc-hint-next', sfx: 'hint' },
          onClick: () => { this.hintLevel += 1; recordHint(this.session); draw(); this.renderFooter(); },
        }, this.hintLevel === 0 ? 'ヒント1を見る' : `ヒント${this.hintLevel + 1}を見る`) : h('p', { class: 'hatten-note' }, '式のヒントはここまでだよ。'),
        exp ? h('div', { class: 'pcp-hint__exp' },
          h('h3', { class: 'pcp-hint__head' }, `展開のヒント（${astToText(exp.entry)}）`),
          h('ol', { class: 'pcp-hint__list' }, exp.hints.slice(0, this.expansionHintLevel).map((t) => h('li', {}, t))),
          this.expansionHintLevel < exp.hints.length ? h('button', {
            type: 'button',
            class: 'btn btn--secondary btn--small',
            dataset: { action: 'pc-exp-hint-next', sfx: 'hint' },
            onClick: () => { this.expansionHintLevel += 1; recordHint(this.session); draw(); this.renderFooter(); },
          }, `展開のヒント${this.expansionHintLevel + 1}を見る`) : null) : null,
      );
    };
    draw();
    this.o.screens.openModal({
      title: '💡 ヒント',
      className: 'modal--pc-hint',
      body,
      actions: [{ label: 'とじる', variant: 'primary', id: 'ok', sfx: 'cancel', onClick: (close) => close('ok') }],
    });
  }

  openExplanation() {
    const e = this.entry;
    recordExplanation(this.session);
    this.o.screens.openModal({
      title: '📖 解説',
      className: 'modal--wide modal--pc-explanation',
      body: renderExplanation(e.question),
      actions: [{ label: 'とじる', variant: 'primary', id: 'ok', sfx: 'cancel', onClick: (close) => close('ok') }],
    });
    this.renderFooter();
  }
}

/** 解説（条件の整理・正しい数式・展開式・約分・途中計算・結果・別解） */
export function renderExplanation(q) {
  const ast = expectedAst(q);
  const calc = buildCalculation(ast, { mode: 'formula' });
  const others = q.accepted.filter((s) => s !== q.expected).map((s) => {
    try {
      const p = parseTokens(tokensFromSpec(s));
      return p.ok ? p.ast : null;
    } catch { return null; }
  }).filter(Boolean);
  const choiceLabel = { P: '順列（P）', C: '組合せ（C）', neither: 'どちらでもない（かけ算で求める）' };
  return h('div', { class: 'pcp-expl', dataset: { pcExplanation: q.id ?? '' } },
    h('section', {}, h('h3', {}, '条件の整理'), h('ul', {}, q.conditions.map((c) => h('li', {}, c)))),
    q.answerType === 'pc-choice' ? h('section', {}, h('h3', {}, '答え'), h('p', { class: 'pcp-expl__answer' }, choiceLabel[q.choice.answer])) : null,
    h('section', {}, h('h3', {}, q.answerType === 'pc-choice' ? '式にすると' : '正しい数式'), h('p', { class: 'pcp-expl__formula' }, renderExpressionLine(ast))),
    calc.ok ? h('section', {}, h('h3', {}, '展開・約分・計算'), h('div', { class: 'pcw-calc__body' }, renderCalculation(calc, { unit: q.unit }))) : null,
    others.length ? h('section', {}, h('h3', {}, '別解（この式でも正解）'), h('ul', { class: 'pcp-expl__alts' }, others.map((a) => h('li', {}, renderExpressionLine(a))))) : null,
    q.alternatives.length ? h('ul', { class: 'pcp-expl__notes' }, q.alternatives.map((t) => h('li', {}, t))) : null);
}
