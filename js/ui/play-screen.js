/**
 * トレーニング画面（1問分）。
 * QuestionRun（解答状態・ステップ状態）を正本とし、操作のたびに状態を更新してから描画し直す。
 * この画面が持つのは描画状態（選択中の対象・表示倍率・ヒント表示など）だけ。
 */
import {
  ANIMATION, DIFFICULTIES, LEARNING_PHASES, MODES, STEP_STATUS, STEP_TYPES,
} from '../config.js';
import {
  ADD_BLOCK_REASONS, ROOT_ID, addNode, canAddChild, canEditNode, getBlankNodeIds, getChoiceStates,
  getDescendantIds, removeNode, toggleOutcomeSelection, traverse, updateNode,
} from '../builders/tree-builder.js';
import { GHOST_ID, TreeView, findNodesByPaths } from '../builders/tree-renderer.js';
import { TableView } from '../builders/table-renderer.js';
import {
  findCellKeyByValues, getFillChoices, getFillInputType, getSelectedCellKeys, getUnfilledCellKeys,
  setCellInput, toggleCellSelection, CELL_KINDS,
} from '../builders/table-builder.js';
import { renderSelectionPanel } from './selection-panel.js';
import { applyNumberKey, keyFromKeyboard, renderNumberPad } from './number-pad.js';
import { renderHintCard } from './hint-manager.js';
import { buildIncorrectFeedback, getCorrectMessage, showCompleteBurst } from './feedback.js';
import { openExplanation } from './explanation-view.js';
import { openHelp } from './help-screen.js';
import { defaultZoom, renderZoomControl } from './zoom-control.js';
import { h, clearElement } from '../utils/helpers.js';

const SELECT_STEPS = [STEP_TYPES.SELECT_OUTCOMES, STEP_TYPES.SELECT_CELLS, STEP_TYPES.MARK_VALID_CELLS];

/** 表示倍率は形式（樹形図・表）ごとに覚えておき、次のステップ・次の問題でも使う（メモリ上のみ） */
const zoomPrefs = { tree: defaultZoom(), table: defaultZoom() };

function freshUi() {
  return {
    activeNodeId: null,
    activeParentId: null,
    activeCellKey: null,
    hintOpen: false,
    instructionHidden: false, // 操作の説明を閉じたか（ステップが変わると再表示）
    countPadOpen: true, // 「かぞえる」ステップのテンキー（画面下のパネル）を開いているか
    feedback: null,
    notice: null,
    busy: false,
    padValue: '',
    lastChoice: null,
    scrollToId: null,
  };
}

export class PlayScreen {
  /**
   * @param {HTMLElement} root
   * @param {object} opts { run, session, screens, onQuit, onQuestionComplete, onNext, isLastQuestion }
   */
  constructor(root, opts) {
    this.root = root;
    this.opts = opts;
    this.run = opts.run;
    this.question = this.run.question;
    this.items = this.run.itemContext.itemsById;
    this.ui = freshUi();
    this.timers = [];
    this.build();
    this.render();
    this.onKeyDown = (e) => this.handleKey(e);
    document.addEventListener('keydown', this.onKeyDown);
    // 「全体」表示中に画面の向き・大きさが変わったら、収まる倍率で描き直す
    if (typeof ResizeObserver !== 'undefined') {
      let last = null;
      this.resizeObserver = new ResizeObserver(([entry]) => {
        const { width, height } = entry.contentRect;
        const key = `${Math.round(width)}x${Math.round(height)}`;
        if (last !== null && key !== last && zoomPrefs[this.question.type].fit) this.renderWorkspace();
        last = key;
      });
      this.resizeObserver.observe(this.viewportEl);
    }
  }

  destroy() {
    this.resizeObserver?.disconnect();
    document.removeEventListener('keydown', this.onKeyDown);
    this.timers.forEach((t) => clearTimeout(t));
  }

  // ------------------------------------------------------------------ 骨組み
  build() {
    const q = this.question;
    const mode = MODES[q.type];
    const diff = DIFFICULTIES[q.difficulty];
    const { session } = this.opts;
    const index = session.currentQuestionIndex;
    const total = session.questionIds.length;

    this.stepsEl = h('ol', { class: 'steps', 'aria-label': '学習ステップ' });
    this.instructionEl = h('div', { class: 'instruction', 'aria-live': 'polite' });
    this.toolbarEl = h('div', { class: 'work-toolbar' });
    this.viewportEl = h('div', { class: 'work-viewport', tabindex: '-1' });
    this.layerEl = h('div', { class: 'work-layer', 'aria-live': 'polite' });
    this.workEl = h('section', { class: `play-work play-work--${q.type}`, 'aria-label': q.type === 'tree' ? '樹形図' : '表' },
      this.toolbarEl, h('div', { class: 'work-stage' }, this.viewportEl, this.layerEl));
    this.controlsEl = h('div', { class: 'play-controls' });
    this.actionsEl = h('div', { class: 'play-actions' });

    this.playEl = h('div', { class: 'play' });
    this.root.append(this.playEl);
    this.playEl.append(
      h('header', { class: 'play-header' },
        h('button', {
          type: 'button', class: 'btn btn--ghost btn--icon play-header__back', 'aria-label': 'タイトルへ戻る', dataset: { action: 'quit' }, onClick: () => this.opts.onQuit(),
        }, '‹ もどる'),
        h('div', { class: 'play-header__title' },
          h('span', { class: 'play-header__mode', 'aria-label': mode.label },
            h('span', { 'aria-hidden': 'true' }, `${mode.icon} `),
            h('span', { class: 'play-header__mode-text', 'aria-hidden': 'true' }, mode.label)),
          h('span', { class: 'play-header__diff', 'aria-label': `難易度 ${diff.label}` }, `${diff.stars} ${diff.label}`)),
        this.restoreEl = h('div', { class: 'play-header__restore' }),
        h('div', { class: 'play-header__progress', 'aria-label': `${total}問中${index + 1}問目` },
          h('span', { class: 'play-header__count' }, h('strong', {}, String(index + 1)), ` / ${total}問`),
          h('span', { class: 'progress', 'aria-hidden': 'true' },
            h('span', { class: 'progress__bar', style: { width: `${((index + 1) / total) * 100}%` } }))),
        h('button', {
          type: 'button', class: 'btn btn--ghost btn--icon play-header__help', 'aria-label': 'あそびかた', onClick: () => openHelp(this.opts.screens),
        }, '？')),
      h('main', { class: 'play-body' },
        // 右側の列（問題文・説明・パネル・ヒント・テンキー・正解表示）は、まとめて1つのスクロール領域にする
        this.sideEl = h('div', { class: 'play-side' },
        h('div', { class: 'play-info' },
          this.stepsEl,
          this.qcardEl = h('section', { class: 'qcard', 'aria-labelledby': 'qcard-label' },
            h('div', { class: 'qcard__head' },
              h('h1', { class: 'qcard__label', id: 'qcard-label', 'data-autofocus': '' }, `第${index + 1}問`,
                q.comparisonRole ? h('span', { class: 'qcard__badge' }, q.comparisonRole === 'ordered' ? '比較問題 1/2：並べ方' : '比較問題 2/2：組み合わせ方') : null),
              h('button', {
                type: 'button',
                class: 'btn btn--ghost close-x qcard__close',
                'aria-label': '問題文を閉じる',
                dataset: { action: 'question-close' },
                onClick: () => this.setQuestionHidden(true),
              }, '×')),
            h('p', { class: 'qcard__text' }, q.question)),
          this.instructionEl),
        this.controlsEl),
        this.workEl,
        this.actionsEl));

    if (q.type === 'tree') {
      this.treeView = new TreeView(this.viewportEl, {
        onNodeTap: (id) => this.onNodeTap(id),
        onPlusTap: (id) => this.onPlusTap(id),
        onOutcomeTap: (id) => this.onOutcomeTap(id),
      });
    } else {
      this.tableView = new TableView(this.viewportEl, { onCellTap: (key) => this.onCellTap(key) });
    }
  }

  // ------------------------------------------------------------------ 状態の判定
  get step() { return this.run.step; }

  get stepType() { return this.run.step.type; }

  treeMode() {
    if (!this.run.isEditable) return 'readonly';
    if (this.stepType === STEP_TYPES.BUILD_TREE) {
      return this.question.treeConfig.editMode === 'fill-blank' ? 'fill' : 'free';
    }
    if (this.stepType === STEP_TYPES.SELECT_OUTCOMES) return 'select';
    return 'readonly';
  }

  tableMode() {
    if (!this.run.isEditable) return 'readonly';
    if (this.stepType === STEP_TYPES.FILL_TABLE) return 'fill';
    if (SELECT_STEPS.includes(this.stepType)) return 'select';
    return 'readonly';
  }

  levelLabel(depthIndex) {
    return this.question.treeConfig.levelLabels?.[depthIndex] ?? `${depthIndex + 1}つ目`;
  }

  // ------------------------------------------------------------------ 描画
  render() {
    this.renderSteps();
    this.renderQuestionCard();
    this.renderInstruction();
    this.renderWorkspace();
    this.renderControls();
    this.renderActions();
  }

  renderSteps() {
    const steps = this.run.steps;
    clearElement(this.stepsEl);
    LEARNING_PHASES.forEach((phase, i) => {
      const indices = steps.map((s, idx) => (phase.steps.includes(s.type) ? idx : -1)).filter((x) => x >= 0);
      let state = 'upcoming';
      if (indices.length === 0) state = 'skipped';
      else if (indices.every((idx) => [STEP_STATUS.CORRECT, STEP_STATUS.REVEALED].includes(steps[idx].status))) state = 'done';
      else if (indices.includes(this.run.stepIndex)) state = 'current';
      const label = { skipped: '（この問題ではなし）', done: '（完了）', current: '（いまここ）', upcoming: '' }[state];
      this.stepsEl.append(h('li', { class: `steps__item is-${state}`, 'aria-current': state === 'current' ? 'step' : undefined },
        h('span', { class: 'steps__num', 'aria-hidden': 'true' }, state === 'done' ? '✓' : ['①', '②', '③'][i]),
        h('span', { class: 'steps__label' }, phase.label),
        h('span', { class: 'visually-hidden' }, label),
        state === 'skipped' ? h('span', { class: 'steps__skip', 'aria-hidden': 'true' }, 'なし') : null));
    });
  }

  renderInstruction() {
    const type = this.stepType;
    const lines = [this.step.def.instruction];
    if (this.run.isEditable) {
      const mode = this.question.type === 'tree' ? this.treeMode() : this.tableMode();
      if (type === STEP_TYPES.BUILD_TREE && mode === 'free') {
        lines.push('「＋」をタップしてカードを選ぶと枝が増えるよ。続けてタップすると、同じところに枝が増える。自分で作ったノードをタップすると変更・削除できるよ。');
      } else if (type === STEP_TYPES.BUILD_TREE) {
        lines.push('パネルから選ぶと、次の空欄へ自動で進むよ。入れた内容は、もう一度タップすると変えられるよ。');
      } else if (type === STEP_TYPES.SELECT_OUTCOMES) {
        lines.push('結果（右はしのラベル）をタップすると選択、もう一度タップで解除。');
      } else if (type === STEP_TYPES.FILL_TABLE) {
        lines.push('「?」のマスをタップすると、入れるものを選ぶパネルが出るよ。');
      } else if (SELECT_STEPS.includes(type)) {
        lines.push('マスをタップすると選択、もう一度タップで解除。');
      }
    }
    clearElement(this.instructionEl);
    this.instructionEl.hidden = this.ui.instructionHidden;
    this.renderHeaderRestore();
    if (this.ui.instructionHidden) return;
    this.instructionEl.append(
      h('span', { class: 'instruction__icon', 'aria-hidden': 'true' }, '✎'),
      h('div', { class: 'instruction__body' },
        h('p', { class: 'instruction__main' }, lines[0]),
        lines[1] ? h('p', { class: 'instruction__sub' }, lines[1]) : null),
      h('button', {
        type: 'button',
        class: 'btn btn--ghost close-x instruction__close',
        'aria-label': '説明を閉じる',
        'aria-expanded': 'true',
        dataset: { action: 'instruction-close' },
        onClick: () => { this.ui.instructionHidden = true; this.renderInstruction(); this.focusRestore('instruction-open'); },
      }, '×'),
    );
  }

  /** 問題文の表示・非表示（閉じた状態は同じ問題の次のステップでも保つ） */
  renderQuestionCard() {
    this.qcardEl.hidden = Boolean(this.questionHidden);
    this.renderHeaderRestore();
  }

  setQuestionHidden(hidden) {
    this.questionHidden = hidden;
    this.renderQuestionCard();
    if (hidden) this.focusRestore('question-open');
    else this.qcardEl.querySelector('.qcard__close')?.focus({ preventScroll: true });
  }

  /** 閉じた問題文・説明を開き直すボタン（ヘッダーに置く） */
  renderHeaderRestore() {
    if (!this.restoreEl) return;
    clearElement(this.restoreEl);
    const btn = (label, action, onClick) => h('button', {
      type: 'button', class: 'btn btn--small btn--secondary play-header__restore-btn', dataset: { action }, onClick,
    }, label);
    if (this.questionHidden) this.restoreEl.append(btn('問題文を表示', 'question-open', () => this.setQuestionHidden(false)));
    if (this.ui.instructionHidden) {
      this.restoreEl.append(btn('説明を表示', 'instruction-open', () => {
        this.ui.instructionHidden = false;
        this.renderInstruction();
        this.instructionEl.querySelector('.instruction__close')?.focus({ preventScroll: true });
      }));
    }
    this.restoreEl.hidden = this.restoreEl.childElementCount === 0;
  }

  /** 閉じた後は、開き直すボタンへフォーカスを移す（キーボード操作で迷わないように） */
  focusRestore(action) {
    this.restoreEl.querySelector(`[data-action="${action}"]`)?.focus({ preventScroll: true });
  }

  hintHighlights() {
    if (!this.ui.hintOpen) return { paths: [], cells: [] };
    const hints = this.run.getVisibleHints();
    return {
      paths: hints.flatMap((x) => x.highlightPaths ?? []),
      cells: hints.flatMap((x) => x.highlightCells ?? []),
    };
  }

  renderWorkspace() {
    const isTree = this.question.type === 'tree';
    const toolbar = [];
    // 選択中の数は操作中だけ表示する（正解後に次のステップの答えとなる数を見せない）
    if (SELECT_STEPS.includes(this.stepType) && this.run.isEditable) {
      const count = isTree
        ? this.run.answer.tree.selectedOutcomeNodeIds.length
        : getSelectedCellKeys(this.run.model, this.run.answer.table).length;
      toolbar.push(h('span', { class: 'work-toolbar__count', 'aria-live': 'polite' }, `選択中：${count}${isTree ? '個' : 'マス'}`));
    } else {
      toolbar.push(h('span', { class: 'work-toolbar__title' }, isTree ? '樹形図' : '表'));
    }
    const zoom = zoomPrefs[this.question.type];
    const view = isTree ? this.treeView : this.tableView;
    // ツールバーを先に置いてから描画する（「全体」の倍率を作業エリアの実際の高さで計算するため）
    const zoomControl = () => renderZoomControl({ zoom, scale: view.scale ?? zoom.level, onChange: (z) => this.setZoom(z) });
    let zoomEl = zoomControl();
    clearElement(this.toolbarEl);
    this.toolbarEl.append(...toolbar, zoomEl);

    const focus = this.ui.feedback?.focus ?? {};
    const hl = this.hintHighlights();
    if (isTree) {
      const tree = this.run.answer.tree;
      const mode = this.treeMode();
      const blocked = new Set();
      if (mode === 'free') {
        for (const id of traverse(tree)) {
          if (!canAddChild(tree, id).ok && tree.nodes[id].depth < tree.maxDepth) blocked.add(id);
        }
      }
      const hintIds = findNodesByPaths(tree, hl.paths);
      this.treeView.render(tree, {
        items: this.items,
        treeConfig: this.question.treeConfig,
        mode,
        activeNodeId: this.ui.activeNodeId,
        activeParentId: this.ui.activeParentId,
        anchorId: this.ui.activeParentId ?? this.ui.activeNodeId,
        focusTopIds: focus.treeTopNodeIds ?? [],
        deletePreviewId: mode === 'free' && this.ui.activeNodeId && getDescendantIds(tree, this.ui.activeNodeId).length > 0
          ? this.ui.activeNodeId : null,
        hintNodeIds: hintIds,
        // 枝の追加中は、追加される場所に空欄の枠を表示する
        ghostParentId: this.isAddingBranch() && canAddChild(tree, this.ui.activeParentId).ok ? this.ui.activeParentId : null,
        zoom,
        blockedPlusIds: blocked,
        ariaLabel: `${this.question.outcomeNoun ?? ''}の樹形図`,
      });
      if (this.ui.scrollToId) {
        this.treeView.ensureVisible(this.ui.scrollToId);
        this.ui.scrollToId = null;
      }
    } else {
      const model = this.run.model;
      const hintKeys = new Set(hl.cells.map(([r, c]) => findCellKeyByValues(model, r, c)).filter(Boolean));
      this.tableView.render(model, this.run.answer.table, {
        mode: this.tableMode(),
        activeCellKey: this.ui.activeCellKey,
        hintCellKeys: hintKeys,
        focusRowIds: new Set(focus.tableRowIds ?? []),
        showSelection: true,
        zoom,
      });
      if (this.ui.scrollToId) {
        this.tableView.focusCell(this.ui.scrollToId);
        this.ui.scrollToId = null;
      }
    }

    // 「全体」のときは実際に表示した倍率で作り直す
    const updated = zoomControl();
    zoomEl.replaceWith(updated);
    zoomEl = updated;
  }

  renderControls() {
    const parts = [];
    const fb = this.ui.feedback;
    if (fb && !fb.hidden) parts.push(...[this.renderFeedbackCard(fb)].flat().filter(Boolean));
    if (this.ui.notice) parts.push(h('div', { class: 'notice', role: 'status' }, this.ui.notice));
    // 解答を入力・変更するパネル（カードの選択・テンキー）は、すべて画面下（操作ボタンの場所）に一時的に置く。
    // 表示中は「1つ戻す」「リセット」「ヒント」「答え合わせ」を隠し、「閉じる」で元のボタンに戻る（renderActions）
    const isCount = this.stepType === STEP_TYPES.COUNT_OUTCOMES;
    const panel = this.buildPanel() ?? (isCount ? this.buildCountPanel() : null);
    this.footerPanel = panel;
    if (isCount) parts.push(this.buildCountCard());
    if (this.ui.hintOpen) {
      parts.push(renderHintCard({
        hints: this.run.getVisibleHints(),
        total: this.step.def.hints.length,
        itemsById: this.items,
        treeConfig: this.question.treeConfig,
        onNext: () => this.onHint(true),
        onClose: () => { this.ui.hintOpen = false; this.render(); },
      }));
    }
    clearElement(this.controlsEl);
    this.controlsEl.append(...parts);
    this.controlsEl.classList.toggle('is-empty', parts.length === 0);
    this.playEl.classList.toggle('has-panel', Boolean(panel));
    // テンキーを開いているか（スマートフォンでは、重複する説明を隠して画面内に収める）
    this.playEl.classList.toggle('has-numpad', Boolean(panel?.querySelector('.numpad')));

    // パネルが新しく開いたときだけ表示アニメーション（再描画のたびには動かさない。renderActions で付ける）
    const target = panel ? `panel:${this.ui.activeNodeId ?? this.ui.activeParentId ?? this.ui.activeCellKey ?? `count${this.run.stepIndex}`}` : null;
    this.revealPanel = Boolean(target && target !== this.lastRevealed);
    this.lastRevealed = target;
    if (fb && fb !== this.lastFeedback) this.controlsEl.querySelector('.feedback')?.classList.add('is-new');
    this.lastFeedback = fb;
  }

  renderFeedbackCard(fb) {
    if (fb.type === 'incorrect') {
      return h('section', { class: 'feedback feedback--error', role: 'alert' },
        h('div', { class: 'feedback__title' }, h('span', { class: 'feedback__icon', 'aria-hidden': 'true' }, '!'), fb.title,
          // 閉じても誤りの範囲の強調（樹形図・表）はそのまま。次の答え合わせで新しい内容を表示する
          h('button', {
            type: 'button',
            class: 'btn btn--ghost close-x feedback__close',
            'aria-label': 'メッセージを閉じる',
            dataset: { action: 'feedback-close' },
            onClick: () => { fb.hidden = true; this.renderControls(); },
          }, '×')),
        h('ul', { class: 'feedback__lines' }, fb.lines.map((l) => h('li', {}, l))),
        fb.canReveal && this.run.isEditable ? h('div', { class: 'feedback__actions' },
          h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'retry-step' }, onClick: () => { this.ui.feedback = null; this.render(); } }, 'もう一度考える'),
          h('button', { type: 'button', class: 'btn btn--hint', dataset: { action: 'reveal' }, onClick: () => this.onReveal() }, '正解を見る')) : null);
    }
    const complete = this.run.isComplete;
    const explainButton = () => h('div', { class: 'feedback__actions feedback__actions--solo' },
      h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'explain' }, onClick: () => openExplanation(this.opts.screens, this.question) }, '📖 解説を見る'));
    if (fb.type === 'correct') {
      // 正解はポップアップ（COMPLETE!）で知らせるので、右側にはメッセージを出さない。
      // 読み上げ用の文だけを残し、最後のステップのときは「解説を見る」ボタンだけを表示する
      return [
        h('section', { class: 'feedback feedback--success visually-hidden', role: 'status' }, `正解！ ${fb.message}${complete ? ' 問題クリア！' : ''}`),
        complete ? explainButton() : null,
      ];
    }
    const title = fb.type === 'revealed' ? '正解を表示しました' : '正解！';
    const lines = [];
    if (fb.type === 'revealed') {
      lines.push(this.stepType === STEP_TYPES.COUNT_OUTCOMES
        ? `答えは ${this.run.getExpectedCount()}${this.question.countUnit ?? '通り'} です。`
        : `正しい${this.question.type === 'tree' ? '樹形図' : '表'}を表示しています。よく見て確認しよう。`);
    } else {
      lines.push(fb.message);
    }
    if (complete) lines.push('問題クリア！ 解説で全体を確認しよう。');
    else lines.push('次のステップに進もう！');
    return h('section', { class: `feedback ${fb.type === 'revealed' ? 'feedback--revealed' : 'feedback--success'}`, role: 'status' },
      h('div', { class: 'feedback__title' }, h('span', { class: 'feedback__icon', 'aria-hidden': 'true' }, fb.type === 'revealed' ? 'i' : '✓'), title),
      h('ul', { class: 'feedback__lines' }, lines.map((l) => h('li', {}, l))),
      complete ? explainButton() : null);
  }

  renderActions() {
    const run = this.run;
    const editable = run.isEditable;
    const avail = editable ? run.getCheckAvailability() : { ok: true };
    const isCount = this.stepType === STEP_TYPES.COUNT_OUTCOMES;
    // スマートフォン横向きではアイコンだけを表示するので、ボタンの名前は aria-label・title で持たせる
    const btn = (label, icon, attrs) => h('button', {
      type: 'button', 'aria-label': label, title: label, ...attrs,
    },
    h('span', { class: 'btn__icon', 'aria-hidden': 'true' }, icon), h('span', { class: 'btn__text', 'aria-hidden': 'true' }, label));

    let primary;
    if (editable) {
      primary = btn('答え合わせ', '✓', {
        class: 'btn btn--primary action--check', disabled: !avail.ok || this.ui.busy, dataset: { action: 'check' }, onClick: () => this.onCheck(),
      });
    } else if (run.isComplete) {
      primary = btn(this.opts.isLastQuestion ? '結果を見る' : '次の問題へ', '▶', {
        class: 'btn btn--primary action--next', disabled: this.ui.busy, dataset: { action: 'next-question' }, onClick: () => this.opts.onNext(),
      });
    } else {
      primary = btn('次へ', '▶', {
        class: 'btn btn--primary action--next', disabled: this.ui.busy, dataset: { action: 'next-step' }, onClick: () => this.onNextStep(),
      });
    }
    clearElement(this.actionsEl);
    this.actionsEl.classList.toggle('has-panel', Boolean(this.footerPanel));
    if (this.footerPanel) {
      // 入力中は、ヒント・答え合わせなどのボタンの代わりに選択パネルを表示する（「閉じる」で元に戻る）
      if (this.revealPanel) this.footerPanel.classList.add('is-new');
      this.actionsEl.append(this.footerPanel);
      return;
    }
    if (editable && !avail.ok) this.actionsEl.append(h('p', { class: 'play-actions__reason' }, avail.reason));
    this.actionsEl.append(
      h('div', { class: 'play-actions__row' },
        btn('1つ戻す', '↶', {
          class: 'btn btn--tool', disabled: !editable || isCount || !run.canUndo(), dataset: { action: 'undo' }, onClick: () => this.onUndo(),
        }),
        btn('リセット', '⟲', {
          class: 'btn btn--tool', disabled: !editable || isCount || run.isAtStepStart(), dataset: { action: 'reset' }, onClick: () => this.confirmReset(),
        }),
        btn('ヒント', '💡', {
          class: `btn btn--tool btn--tool-hint ${this.ui.hintOpen ? 'is-on' : ''}`,
          disabled: !editable,
          'aria-expanded': String(this.ui.hintOpen),
          dataset: { action: 'hint' },
          onClick: () => this.onHint(),
        }),
        primary),
    );
  }

  // ------------------------------------------------------------------ 選択パネル
  buildPanel() {
    if (!this.run.isEditable) return null;
    if (this.question.type === 'tree') return this.buildTreePanel();
    if (this.stepType === STEP_TYPES.FILL_TABLE && this.ui.activeCellKey) return this.buildTablePanel();
    return null;
  }

  /** 自由作成で、枝の追加先（「＋」）を選んでいる状態か */
  isAddingBranch() {
    return this.question.type === 'tree' && this.run.isEditable && this.stepType === STEP_TYPES.BUILD_TREE
      && this.treeMode() === 'free' && !this.ui.activeNodeId
      && Boolean(this.ui.activeParentId && this.run.answer.tree.nodes[this.ui.activeParentId]);
  }

  choiceView(states, selectedId) {
    return states.map((c) => ({
      id: c.itemId,
      label: this.items[c.itemId]?.label ?? c.itemId,
      color: this.items[c.itemId]?.color,
      disabled: c.disabled,
      reason: c.reason,
      selected: c.itemId === selectedId,
    }));
  }

  buildTreePanel() {
    if (this.stepType !== STEP_TYPES.BUILD_TREE) return null;
    const tree = this.run.answer.tree;
    const cfg = this.question.treeConfig;
    const mode = this.treeMode();
    const onClose = () => this.closePanel();

    if (this.ui.activeNodeId && tree.nodes[this.ui.activeNodeId]) {
      const node = tree.nodes[this.ui.activeNodeId];
      const states = getChoiceStates(tree, cfg, { nodeId: node.id });
      if (mode === 'fill') {
        return renderSelectionPanel({
          title: `${this.levelLabel(node.depth - 1)}に入るものを選ぼう`,
          choices: this.choiceView(states, node.itemId),
          onChoose: (itemId) => this.fillNode(node.id, itemId),
          onClose,
        });
      }
      const descendants = getDescendantIds(tree, node.id).length;
      const canGrow = node.depth < tree.maxDepth;
      return renderSelectionPanel({
        title: `「${this.items[node.itemId]?.label ?? '？'}」を変更・削除`,
        choices: this.choiceView(states, node.itemId),
        onChoose: (itemId) => this.changeNode(node.id, itemId),
        actions: [
          canGrow ? { label: '＋ この後に枝を追加', id: 'grow', onClick: () => this.setActiveParent(node.id) } : null,
          {
            label: descendants > 0 ? `🗑 削除（この先の${descendants}個もまとめて）` : '🗑 削除',
            id: 'delete',
            variant: 'danger-ghost',
            onClick: () => this.deleteNode(node.id),
          },
        ].filter(Boolean),
        onClose,
      });
    }

    if (mode === 'free' && this.ui.activeParentId && tree.nodes[this.ui.activeParentId]) {
      const parent = tree.nodes[this.ui.activeParentId];
      const states = getChoiceStates(tree, cfg, { parentId: parent.id });
      const check = canAddChild(tree, parent.id);
      const parentLabel = parent.id === ROOT_ID ? null : this.items[parent.itemId]?.label;
      const nextTarget = this.findNextEmptyParent(parent.id);
      // 見出しの文は出さず、樹形図の中の空欄の枠（追加される場所）で示す。名前は読み上げ用に残す
      return renderSelectionPanel({
        ariaLabel: parentLabel
          ? `「${parentLabel}」の次（${this.levelLabel(parent.depth)}）を選ぶ`
          : `${this.levelLabel(0)}を選ぶ`,
        message: check.ok ? null : ADD_BLOCK_REASONS[check.reason],
        choices: this.choiceView(states, null).map((c) => ({ ...c, disabled: c.disabled || !check.ok })),
        onChoose: (itemId) => this.addChild(parent.id, itemId),
        actions: [
          nextTarget ? { label: '次の「＋」へ ▶', id: 'next-plus', onClick: () => this.setActiveParent(nextTarget, { scroll: true }) } : null,
        ].filter(Boolean),
        onClose,
      });
    }
    return null;
  }

  buildTablePanel() {
    const model = this.run.model;
    const key = this.ui.activeCellKey;
    const cell = model.cells[key];
    const row = model.rows.find((r) => r.id === cell.rowId);
    const col = model.columns.find((c) => c.id === cell.columnId);
    const op = model.config.cellOperation;
    let title;
    if (op === 'difference') {
      title = `${Math.max(row.value, col.value)} － ${Math.min(row.value, col.value)} ＝ ？`;
    } else if (model.operationSymbol) {
      title = `${row.label} ${model.operationSymbol} ${col.label} ＝ ？`;
    } else if (op === 'pair') {
      title = `「${row.label}」と「${col.label}」の組み合わせは？`;
    } else {
      title = `${row.label}行・${col.label}列に入るものは？`;
    }
    const current = this.run.answer.table.cells[key].inputValue;
    const onClose = () => this.closePanel();
    if (getFillInputType(model) === 'numpad') {
      return renderSelectionPanel({
        title,
        choices: [],
        onChoose: () => {},
        extra: h('div', { class: 'panel__numpad' },
          renderNumberPad({
            value: this.ui.padValue,
            onKey: (k) => this.onPadKey(k),
            label: 'マスに入れる数',
            compact: true,
            confirm: { label: '入力', disabled: this.ui.padValue === '', onClick: () => this.commitPad() },
          })),
        onClose,
      });
    }
    return renderSelectionPanel({
      title,
      choices: getFillChoices(model).map((v) => ({ id: v, label: v, selected: v === current })),
      onChoose: (value) => this.fillCell(key, value),
      onClose,
    });
  }

  /** 「かぞえる」ステップ：問いと入力した数（右の列・下の領域に表示）。テンキーを閉じているときは開くボタン */
  buildCountCard() {
    const unit = this.question.countUnit ?? '通り';
    const value = this.run.answer.count;
    const padOpen = this.run.isEditable && this.ui.countPadOpen;
    const canOpen = this.run.isEditable && !padOpen;
    return h('section', { class: 'count-card', 'aria-label': '場合の数' },
      h('div', { class: 'count-card__question' }, this.step.def.instruction),
      // テンキーを開いている間は、入力中の数はテンキーの表示欄に出す（二重に表示しない）
      padOpen ? null : h('div', { class: ['count-card__answer', value === '' ? 'is-empty' : ''].join(' ') },
        h('span', { class: 'count-card__value' }, value === '' ? '?' : value),
        h('span', { class: 'count-card__unit' }, unit),
        canOpen ? h('button', {
          type: 'button',
          class: 'btn btn--small btn--secondary count-card__open',
          dataset: { action: 'count-open' },
          onClick: () => { this.ui.countPadOpen = true; this.render(); },
        }, '✎ 数を入力') : null));
  }

  /** 「かぞえる」ステップのテンキー（画面下のパネル） */
  buildCountPanel() {
    if (!this.run.isEditable || !this.ui.countPadOpen) return null;
    return renderSelectionPanel({
      ariaLabel: '場合の数の入力',
      choices: [],
      onChoose: () => {},
      extra: h('div', { class: 'panel__numpad' }, renderNumberPad({
        value: this.run.answer.count,
        unit: this.question.countUnit ?? '通り',
        label: '場合の数',
        compact: true,
        onKey: (k) => this.onCountKey(k),
      })),
      // 数を入れたら「決定」（テンキーを閉じて、答え合わせなどのボタンに戻る）。未入力のときは「閉じる」
      closeLabel: this.run.answer.count === '' ? '閉じる' : '決定',
      closeVariant: this.run.answer.count === '' ? undefined : 'primary',
      onClose: () => this.closePanel(),
    });
  }

  // ------------------------------------------------------------------ 樹形図の操作
  onNodeTap(id) {
    if (!this.run.isEditable) return;
    const tree = this.run.answer.tree;
    const node = tree.nodes[id];
    if (!node) return;
    const mode = this.treeMode();
    this.ui.notice = null;
    if (mode === 'fill') {
      if (!canEditNode(tree, id)) {
        this.ui.notice = 'このノードは最初から決まっているので、変更できません。';
      } else {
        this.ui.activeNodeId = id;
        this.ui.activeParentId = null;
      }
    } else if (mode === 'free') {
      if (canEditNode(tree, id)) {
        this.ui.activeNodeId = this.ui.activeNodeId === id ? null : id;
        this.ui.activeParentId = null;
      } else {
        // 固定ノード・スタートは「＋」と同じ（枝の追加先にする）
        this.onPlusTap(id);
        return;
      }
    }
    this.render();
  }

  onPlusTap(id) {
    if (!this.run.isEditable || this.treeMode() !== 'free') return;
    const tree = this.run.answer.tree;
    const check = canAddChild(tree, id);
    this.ui.notice = check.ok ? null : ADD_BLOCK_REASONS[check.reason];
    if (check.ok || check.reason === 'max-children' || check.reason === 'max-nodes') {
      this.ui.activeParentId = id;
      this.ui.activeNodeId = null;
      this.ui.scrollToId = GHOST_ID;
    }
    this.render();
  }

  onOutcomeTap(id) {
    if (!this.run.isEditable || this.treeMode() !== 'select') return;
    this.run.mutate((a) => toggleOutcomeSelection(a.tree, id));
    this.render();
  }

  setActiveParent(id, { scroll = false } = {}) {
    this.ui.activeParentId = id;
    this.ui.activeNodeId = null;
    this.ui.notice = null;
    if (scroll) this.ui.scrollToId = GHOST_ID;
    this.render();
  }

  findNextEmptyParent(currentId) {
    const tree = this.run.answer.tree;
    const order = traverse(tree);
    const candidates = order.filter((id) => {
      const n = tree.nodes[id];
      return id !== currentId && n.depth < tree.maxDepth && n.children.length === 0
        && (id === ROOT_ID || n.itemId !== null) && canAddChild(tree, id).ok;
    });
    if (!candidates.length) return null;
    const idx = order.indexOf(currentId);
    return candidates.find((id) => order.indexOf(id) > idx) ?? candidates[0];
  }

  addChild(parentId, itemId) {
    // 誤って二重にタップした場合の重複追加を防ぐ
    const now = performance.now();
    if (this.ui.lastChoice && this.ui.lastChoice.key === `${parentId}:${itemId}` && now - this.ui.lastChoice.time < 250) return;
    this.ui.lastChoice = { key: `${parentId}:${itemId}`, time: now };
    let reason = null;
    this.run.mutate((a) => {
      const r = addNode(a.tree, parentId, itemId);
      if (!r.ok) reason = r.reason;
      return r.ok;
    });
    this.ui.notice = reason ? ADD_BLOCK_REASONS[reason] : null;
    this.ui.scrollToId = GHOST_ID; // 次に追加される場所（空欄の枠）が見えるように
    this.render();
  }

  fillNode(nodeId, itemId) {
    this.run.mutate((a) => updateNode(a.tree, nodeId, itemId));
    // 次の空欄を自動選択
    const tree = this.run.answer.tree;
    const blanks = getBlankNodeIds(tree);
    if (blanks.length === 0) {
      this.ui.activeNodeId = null;
    } else {
      const order = traverse(tree);
      const idx = order.indexOf(nodeId);
      const next = blanks.find((id) => order.indexOf(id) > idx) ?? blanks[0];
      this.ui.activeNodeId = next;
      this.ui.scrollToId = next;
    }
    this.ui.notice = null;
    this.render();
  }

  changeNode(nodeId, itemId) {
    this.run.mutate((a) => {
      if (a.tree.nodes[nodeId].itemId === itemId) return false;
      return updateNode(a.tree, nodeId, itemId);
    });
    this.ui.activeNodeId = null;
    this.render();
  }

  deleteNode(nodeId) {
    let ok = false;
    this.run.mutate((a) => {
      ok = removeNode(a.tree, nodeId).ok;
      return ok;
    });
    this.ui.activeNodeId = null;
    this.ui.notice = ok ? '削除しました。「1つ戻す」で元に戻せます。' : 'このノードは削除できません。';
    this.render();
  }

  closePanel() {
    this.ui.activeNodeId = null;
    this.ui.activeParentId = null;
    this.ui.activeCellKey = null;
    this.ui.countPadOpen = false;
    this.ui.notice = null;
    this.render();
  }

  /** 表示倍率の変更。選択中のノード・マスやパネルはそのまま（縮小したままでも操作を続けられる） */
  setZoom(zoom) {
    zoomPrefs[this.question.type] = zoom;
    this.renderWorkspace();
    const target = this.ui.activeNodeId ?? this.ui.activeParentId;
    if (this.question.type === 'tree' && target) this.treeView.ensureVisible(target);
    else if (this.ui.activeCellKey) this.tableView.focusCell(this.ui.activeCellKey);
  }

  // ------------------------------------------------------------------ 表の操作
  onCellTap(key) {
    if (!this.run.isEditable) return;
    const model = this.run.model;
    const mode = this.tableMode();
    this.ui.notice = null;
    if (mode === 'fill') {
      if (!model.cells[key].isBlankTarget) return;
      this.ui.activeCellKey = key;
      this.ui.padValue = this.run.answer.table.cells[key].inputValue ?? '';
    } else if (mode === 'select') {
      const ok = this.run.mutate((a) => toggleCellSelection(model, a.table, key));
      if (!ok && model.cells[key].kind === CELL_KINDS.INVALID) this.ui.notice = '×のマスは選べません。';
    }
    this.render();
  }

  fillCell(key, value) {
    const model = this.run.model;
    this.run.mutate((a) => {
      if (a.table.cells[key].inputValue === String(value)) return false;
      return setCellInput(model, a.table, key, value);
    });
    const unfilled = getUnfilledCellKeys(model, this.run.answer.table);
    if (unfilled.length === 0) {
      this.ui.activeCellKey = null;
    } else {
      const idx = model.cellOrder.indexOf(key);
      const next = unfilled.find((k) => model.cellOrder.indexOf(k) > idx) ?? unfilled[0];
      this.ui.activeCellKey = next;
      this.ui.padValue = this.run.answer.table.cells[next].inputValue ?? '';
      this.ui.scrollToId = next;
    }
    this.render();
  }

  onPadKey(key) {
    this.ui.padValue = applyNumberKey(this.ui.padValue, key);
    this.render();
  }

  commitPad() {
    if (this.ui.padValue === '' || !this.ui.activeCellKey) return;
    this.fillCell(this.ui.activeCellKey, this.ui.padValue);
  }

  // ------------------------------------------------------------------ 場合の数
  onCountKey(key) {
    if (!this.run.isEditable) return;
    this.run.answer.count = applyNumberKey(this.run.answer.count, key);
    this.render();
  }

  // ------------------------------------------------------------------ 共通の操作
  onUndo() {
    if (!this.run.undo()) return;
    this.dropMissingTargets();
    this.ui.notice = null;
    this.render();
  }

  /** リセットの前に確認する（はい／いいえ） */
  async confirmReset() {
    if (!this.run.isEditable || this.run.isAtStepStart()) return;
    const ok = await this.opts.screens.confirm({
      title: 'リセット',
      message: 'このステップの入力状態をリセットしますか？（「1つ戻す」で元に戻せます）',
      okLabel: 'はい',
      cancelLabel: 'いいえ',
      danger: true,
    });
    if (ok) this.onReset();
    else this.actionsEl.querySelector('[data-action="reset"]')?.focus({ preventScroll: true });
  }

  onReset() {
    if (!this.run.reset()) return;
    this.ui.activeNodeId = null;
    this.ui.activeParentId = null;
    this.ui.activeCellKey = null;
    this.ui.notice = 'このステップの最初の状態にもどしました。（「1つ戻す」で取り消せます）';
    this.render();
  }

  dropMissingTargets() {
    const tree = this.run.answer.tree;
    if (tree) {
      if (this.ui.activeNodeId && !tree.nodes[this.ui.activeNodeId]) this.ui.activeNodeId = null;
      if (this.ui.activeParentId && !tree.nodes[this.ui.activeParentId]) this.ui.activeParentId = null;
    }
  }

  onHint(fromCard = false) {
    if (!this.run.isEditable) return;
    if (!this.ui.hintOpen) {
      // 閉じているときは開く（まだ1つも見ていなければヒント1を表示）
      if (this.step.hintLevel === 0) this.run.revealNextHint();
      this.ui.hintOpen = true;
    } else if (!this.run.revealNextHint() && !fromCard) {
      // すべて表示済みならパネルを閉じる（再確認は回数に数えない）
      this.ui.hintOpen = false;
    }
    this.render();
    this.controlsEl.querySelector('.hint-card')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }

  onCheck() {
    const run = this.run;
    if (this.ui.busy || !run.isEditable) return;
    const avail = run.getCheckAvailability();
    if (!avail.ok) {
      this.ui.notice = avail.reason;
      this.render();
      return;
    }
    this.ui.activeNodeId = null;
    this.ui.activeParentId = null;
    this.ui.activeCellKey = null;
    this.ui.notice = null;
    const stepType = this.stepType;
    const result = run.check();
    if (!result) return;
    if (result.isCorrect) {
      this.ui.busy = true;
      this.ui.hintOpen = false;
      const message = getCorrectMessage(stepType);
      this.ui.feedback = { type: 'correct', message };
      const isCount = stepType === STEP_TYPES.COUNT_OUTCOMES;
      showCompleteBurst(this.layerEl, { title: isCount ? '正解！' : 'COMPLETE!', message });
      if (run.isLastStep) this.completeQuestion();
      this.render();
      this.timers.push(setTimeout(() => {
        this.ui.busy = false;
        this.render();
        this.actionsEl.querySelector('.action--next')?.focus({ preventScroll: true });
      }, ANIMATION.completeMs));
    } else {
      const fb = buildIncorrectFeedback({
        stepType,
        result,
        incorrectCount: run.step.incorrectCount,
        question: this.question,
        tree: run.answer.tree,
        model: run.model,
        labelOf: (id) => run.labelOf(id) ?? id,
      });
      this.ui.feedback = { type: 'incorrect', ...fb };
      this.render();
      this.workEl.classList.remove('is-shake');
      void this.workEl.offsetWidth; // アニメーションを再生し直す
      this.workEl.classList.add('is-shake');
      this.controlsEl.querySelector('.feedback')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    }
  }

  onReveal() {
    if (!this.run.revealSolution()) return;
    this.ui.feedback = { type: 'revealed' };
    this.ui.hintOpen = false;
    if (this.run.isLastStep) this.completeQuestion();
    this.render();
    this.actionsEl.querySelector('.action--next')?.focus({ preventScroll: true });
  }

  completeQuestion() {
    if (this.run.nextStep() === 'complete') {
      this.opts.onQuestionComplete(this.run.buildResult());
    }
  }

  onNextStep() {
    if (this.ui.busy) return;
    if (this.run.nextStep() !== 'next') return;
    this.ui = freshUi();
    this.render();
    this.instructionEl.scrollIntoView?.({ block: 'nearest' });
  }

  handleKey(e) {
    if (this.opts.screens.modals.length > 0) return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape' && (this.ui.activeNodeId || this.ui.activeParentId || this.ui.activeCellKey)) {
      this.closePanel();
      return;
    }
    const stepType = this.stepType;
    if (stepType === STEP_TYPES.COUNT_OUTCOMES && this.run.isEditable) {
      if (e.key === 'Enter') {
        if (e.target.closest?.('button') && !e.target.closest('.numpad')) return;
        e.preventDefault();
        this.onCheck();
        return;
      }
      const key = keyFromKeyboard(e);
      if (key) {
        e.preventDefault();
        this.onCountKey(key);
      }
      return;
    }
    if (stepType === STEP_TYPES.FILL_TABLE && this.ui.activeCellKey && getFillInputType(this.run.model) === 'numpad') {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.commitPad();
        return;
      }
      const key = keyFromKeyboard(e);
      if (key) {
        e.preventDefault();
        this.onPadKey(key);
      }
    }
  }
}
