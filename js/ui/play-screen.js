/**
 * トレーニング画面（1問分）。
 * QuestionRun（解答状態・ステップ状態）を正本とし、操作のたびに状態を更新してから描画し直す。
 * この画面が持つのは描画状態（選択中の対象・表示倍率・ヒント表示など）だけ。
 *
 * 効果音：操作が実際に受け付けられたとき（状態が変わったとき）に、この画面の操作の処理の中で鳴らす（描画では鳴らさない）。
 * 画面のボタンとキーボードは同じ処理を通るので、1回の操作で1つの音になる。枝の追加・マスの選択の音は、
 * 正しいかどうかで変えない（答え合わせの前に正誤が分からないように）。
 */
import {
  ANIMATION, DIFFICULTIES, LEARNING_PHASES, MODES, PROBABILITY_STEPS, STEP_TYPES,
} from '../config.js';
import {
  ADD_BLOCK_REASONS, ROOT_ID, addNode, canAddChild, canEditNode, getBlankNodeIds, getChoiceStates,
  getDescendantIds, getNodePath, removeNode, toggleOutcomeSelection, traverse, updateNode,
} from '../builders/tree-builder.js';
import { GHOST_ID, TreeView, findNodesByPaths } from '../builders/tree-renderer.js';
import { TableView } from '../builders/table-renderer.js';
import {
  canCrossDiagonal, findCellKeyByValues, getFillChoices, getFillInputType, getUnfilledCellKeys,
  isCellCrossed, setCellInput, setCrossStage, getCrossStage, nextCrossStage, toggleCellSelection, CELL_KINDS, CROSS_BUTTON_LABELS,
} from '../builders/table-builder.js';
import { renderSelectionPanel } from './selection-panel.js';
import { applyNumberKey, keyFromKeyboard, renderNumberPad } from './number-pad.js';
import { renderHintCard } from './hint-manager.js';
import { buildIncorrectFeedback, getCorrectMessage, showCompleteBurst } from './feedback.js';
import { openExplanation } from './explanation-view.js';
import { openHelp } from './help-screen.js';
import { defaultZoom, renderZoomControl } from './zoom-control.js';
import { applyFractionKey, reduceInput, renderFractionPad, switchFractionMode } from './fraction-pad.js';
import { renderFraction, renderMathText, renderProbabilityInput } from './fraction-view.js';
import { renderExperiment } from './experiment-view.js';
import { h, clearElement } from '../utils/helpers.js';
import { renderQuestionText } from '../utils/question-text.js';
import { sfx } from '../audio/sound-manager.js';
import { renderSoundToggle } from './sound-toggle.js';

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
    countPadOpen: true, // 「かぞえる」「もとめる」ステップのテンキー（画面下のパネル）を開いているか
    fractionField: 'numerator', // 確率の入力先（分子・分母）
    showRecord: false, // ★★★：「かぞえる」で求めた数を表示するか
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
   * @param {object} opts { run, session, screens, onQuit, onQuestionComplete, onNext, isLastQuestion, devMode, headerExtra }
   *   パターン・クエスト（第6-B段階）で使う差し込み口：
   *   buildHeader({ restoreEl, play }) … 見出しを置き換える（バトルの見出し）
   *   noReveal … 「正解を見る」を使わない（案内も出さない）／ hideExplain … 解いている間は「解説を見る」を出さない
   *   memo … 「かぞえる」「もとめる」で図をタップしてメモできる（答え合わせには使わない）
   *   checkSound(result, play) … 答え合わせの音を差し替える（true を返したら通常の音は鳴らさない）
   *   extraClass … .play に付けるクラス
   *   padClosedAtStart … 最初のステップが「かぞえる」「もとめる」でも、入力パネルを開かずに始める（スマホで問題文を先に読めるように）
   */
  constructor(root, opts) {
    this.root = root;
    this.opts = opts;
    // レッスンモードで使うときの差し込み口（見出し・説明・操作ガイド・ボタン）。通常のトレーニングでは null
    this.lesson = opts.lesson ?? null;
    this.run = opts.run;
    this.question = this.run.question;
    this.items = this.run.itemContext.itemsById;
    this.ui = freshUi();
    if (opts.padClosedAtStart) this.ui.countPadOpen = false;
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
    const index = session?.currentQuestionIndex ?? 0;
    const total = session?.questionIds.length ?? 1;
    const lessonCard = this.lesson?.card ?? null;

    this.instructionEl = h('div', { class: 'instruction', 'aria-live': 'polite' });
    this.toolbarEl = h('div', { class: 'work-toolbar' });
    this.viewportEl = h('div', { class: 'work-viewport', tabindex: '-1' });
    this.layerEl = h('div', { class: 'work-layer', 'aria-live': 'polite' });
    this.workEl = h('section', { class: `play-work play-work--${q.type}`, 'aria-label': q.type === 'tree' ? '樹形図' : '表', dataset: { sfxDefault: 'none' } },
      this.toolbarEl, h('div', { class: 'work-stage' }, this.viewportEl, this.layerEl));
    this.controlsEl = h('div', { class: 'play-controls' });
    this.actionsEl = h('div', { class: 'play-actions' });

    this.playEl = h('div', { class: `play${this.lesson ? ' play--lesson' : ''}${this.opts.devMode ? ' play--dev' : ''}${this.opts.extraClass ? ` ${this.opts.extraClass}` : ''}` });
    this.root.append(this.playEl);
    this.restoreEl = h('div', { class: 'play-header__restore' });
    // レッスンでは、見出し（レッスン名・ページ番号・進捗）をレッスン側で作る
    const header = this.opts.buildHeader?.({ restoreEl: this.restoreEl, play: this })
      ?? this.lesson?.buildHeader?.({ restoreEl: this.restoreEl }) ?? h('header', { class: 'play-header' },
        h('button', {
          type: 'button', class: 'btn btn--ghost btn--icon play-header__back', 'aria-label': 'タイトルへ戻る', dataset: { action: 'quit' }, onClick: () => this.opts.onQuit(),
        }, '‹ もどる'),
        h('div', { class: 'play-header__title' },
          h('span', { class: 'play-header__mode', 'aria-label': mode.label },
            h('span', { 'aria-hidden': 'true' }, `${mode.icon} `),
            h('span', { class: 'play-header__mode-text', 'aria-hidden': 'true' }, mode.label)),
          h('span', { class: 'play-header__diff', 'aria-label': `難易度 ${diff.label}` }, `${diff.stars} ${diff.label}`),
          // パーフェクトチャレンジ：5問の進捗とパーフェクト資格（チャレンジのときだけ）
          this.opts.challenge?.headerExtra?.(this) ?? null,
          // 開発者確認画面の試し解き：DEV MODE の表示と開発者用の操作（通常の学習画面では null）
          this.opts.headerExtra?.(this) ?? null),
        this.restoreEl,
        h('div', { class: 'play-header__progress', 'aria-label': `${total}問中${index + 1}問目` },
          h('span', { class: 'play-header__count' }, h('strong', {}, String(index + 1)), ` / ${total}問`),
          h('span', { class: 'progress', 'aria-hidden': 'true' },
            h('span', { class: 'progress__bar', style: { width: `${((index + 1) / total) * 100}%` } }))),
        renderSoundToggle('play-header__sound'),
        h('button', {
          type: 'button', class: 'btn btn--ghost btn--icon play-header__help', 'aria-label': 'あそびかた', onClick: () => openHelp(this.opts.screens),
        }, '？'));
    this.playEl.append(
      header,
      h('main', { class: 'play-body' },
        // 右側の列（問題文・説明・パネル・ヒント・テンキー・正解表示）は、まとめて1つのスクロール領域にする
        this.sideEl = h('div', { class: 'play-side' },
        h('div', { class: 'play-info' },
          this.qcardEl = h('section', { class: 'qcard', 'aria-labelledby': 'qcard-label' },
            h('div', { class: 'qcard__head' },
              h('h1', { class: 'qcard__label', id: 'qcard-label', 'data-autofocus': '' }, lessonCard ? lessonCard.label : `第${index + 1}問`,
                !lessonCard && q.comparisonRole ? h('span', { class: 'qcard__badge' }, q.comparisonRole === 'ordered' ? '比較問題 1/2：並べ方' : '比較問題 2/2：組み合わせ方') : null),
              h('button', {
                type: 'button',
                class: 'btn btn--ghost close-x qcard__close',
                'aria-label': '問題文を閉じる',
                dataset: { action: 'question-close', sfx: 'cancel' },
                onClick: () => this.setQuestionHidden(true),
              }, '×')),
            // レッスン：ページの説明文（短い文を1〜3個）。問題文は必要なページだけ表示する
            lessonCard ? (lessonCard.lines ?? []).map((line) => h('p', { class: 'qcard__lesson-text' }, renderMathText(line))) : null,
            !lessonCard || lessonCard.showQuestion ? h('p', { class: `qcard__text${lessonCard ? ' qcard__text--sub' : ''}` }, renderQuestionText(q.question)) : null,
            lessonCard?.extra ?? null,
            // 玉・くじ・ルーレットなどの題材の図（静的な図）
            q.experimentConfig ? renderExperiment(q, { size: 'sm' }) : null),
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

  /** メモ（クエストのアンサーミッション）：数・確率を入力するステップで、図の結果・マスに印を付けられる */
  isMemoStep() {
    return Boolean(this.opts.memo) && this.run.isEditable
      && (this.stepType === STEP_TYPES.COUNT_OUTCOMES || PROBABILITY_STEPS.includes(this.stepType));
  }

  treeMode() {
    if (!this.run.isEditable) return 'readonly';
    if (this.isMemoStep()) return 'select';
    if (this.stepType === STEP_TYPES.BUILD_TREE) {
      return this.question.treeConfig.editMode === 'fill-blank' ? 'fill' : 'free';
    }
    if (this.stepType === STEP_TYPES.SELECT_OUTCOMES) return 'select';
    return 'readonly';
  }

  tableMode() {
    if (!this.run.isEditable) return 'readonly';
    if (this.isMemoStep()) return 'select';
    if (this.stepType === STEP_TYPES.FILL_TABLE) return 'fill';
    if (SELECT_STEPS.includes(this.stepType)) return 'select';
    return 'readonly';
  }

  levelLabel(depthIndex) {
    return this.question.treeConfig.levelLabels?.[depthIndex] ?? `${depthIndex + 1}つ目`;
  }

  // ------------------------------------------------------------------ 描画
  render() {
    this.renderQuestionCard();
    this.renderInstruction();
    this.renderWorkspace();
    this.renderControls();
    this.renderActions();
    // レッスン：操作の目標の確認と、操作ガイド（次に操作する場所の強調）を描き直す
    this.lesson?.afterRender?.(this, 'all');
  }

  renderInstruction() {
    const type = this.stepType;
    const lines = [this.step.def.instruction];
    // レッスン：いまの操作の指示（吹き出し）を、ステップの指示の代わりに表示する
    const guide = this.lesson?.instruction?.(this) ?? null;
    if (guide) {
      clearElement(this.instructionEl);
      this.instructionEl.hidden = false;
      this.instructionEl.className = `instruction instruction--guide${guide.tone ? ` is-${guide.tone}` : ''}`;
      this.renderHeaderRestore();
      this.instructionEl.append(
        h('span', { class: 'instruction__icon', 'aria-hidden': 'true' }, guide.tone === 'done' ? '✓' : '👉'),
        h('div', { class: 'instruction__body' },
          // レッスンの指示・声かけの中の分数は縦型で表示する
          h('p', { class: 'instruction__main', dataset: { guideText: '' } }, renderMathText(guide.main)),
          guide.sub ? h('p', { class: 'instruction__sub instruction__sub--guide' }, renderMathText(guide.sub)) : null,
          guide.actions?.length ? h('div', { class: 'instruction__actions' }, guide.actions.map((a) => h('button', {
            type: 'button', class: 'btn btn--small btn--secondary', dataset: { action: a.action }, onClick: a.onClick,
          }, a.label))) : null));
      return;
    }
    if (this.lesson) this.instructionEl.className = 'instruction';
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
      if (this.isMemoStep()) lines.push('図をタップすると、メモの印を付けられるよ（答え合わせには使わないよ）。');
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
        dataset: { action: 'instruction-close', sfx: 'cancel' },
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
    // 作業エリアの左上に、いまのステップ（つくる・さがす・かぞえる）をバッジで示す
    const phase = LEARNING_PHASES.find((p) => p.steps.includes(this.stepType)) ?? LEARNING_PHASES[0];
    const complementStep = this.isComplementStep();
    const toolbar = [h('span', {
      class: `phase-badge phase-badge--${phase.id}`,
      'aria-label': `いまのステップ：${phase.label}${complementStep ? '（反対の場合）' : ''}`,
      dataset: { phase: phase.id },
    }, phase.label, complementStep ? h('span', { class: 'phase-badge__tag', 'aria-hidden': 'true' }, '反対の場合') : null)];
    // 反対の場合を選んだ結果・マスは、通常の選択（青）と区別してオレンジ色で表示する
    this.workEl.classList.toggle('is-complement', this.showsComplementSelection());
    // 表：×をまとめて付ける・消す（最初から対角線に×がある問題では出さない）。
    // 「対角線に×」→「下半分に×」（対角線より左下にも×）→「×を消す」の順に切り替わる（Ver. 0.7.7）
    if (!isTree && this.run.isEditable && this.stepType !== STEP_TYPES.COUNT_OUTCOMES && canCrossDiagonal(this.run.model)) {
      const stage = getCrossStage(this.run.answer.table);
      const on = stage !== 'none';
      toolbar.push(h('button', {
        type: 'button',
        class: `btn btn--small ${on ? 'btn--primary' : 'btn--secondary'} diag-toggle`,
        'aria-pressed': String(on),
        dataset: { action: 'diagonal-cross', crossStage: stage },
        onClick: () => this.onDiagonalCross(nextCrossStage(stage)),
      }, CROSS_BUTTON_LABELS[stage]));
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
    // 倍率の変更・画面の大きさの変更で描き直したときも、操作ガイドを付け直す
    this.lesson?.afterRender?.(this, 'workspace');
  }

  /** いまのステップが「反対の場合」に関するステップか（選ぶ・数える・確率） */
  isComplementStep() {
    const def = this.step.def;
    return def.selectTarget === 'complement' || def.countTarget === 'complement' || def.probabilityTarget === 'complement'
      || this.stepType === STEP_TYPES.CHOOSE_COMPLEMENT;
  }

  /** 図で選ばれている結果・マスが「反対の場合」か（反対の場合を選ぶステップ以降） */
  showsComplementSelection() {
    const steps = this.question.steps.slice(0, this.run.stepIndex + 1);
    const lastSelect = [...steps].reverse().find((s) => [STEP_TYPES.SELECT_OUTCOMES, STEP_TYPES.SELECT_CELLS].includes(s.type));
    return lastSelect?.selectTarget === 'complement';
  }

  isProbabilityStep() {
    return PROBABILITY_STEPS.includes(this.stepType);
  }

  renderControls() {
    const parts = [];
    const fb = this.ui.feedback;
    if (fb && !fb.hidden) parts.push(...[this.renderFeedbackCard(fb)].flat().filter(Boolean));
    if (this.ui.notice) {
      // レッスンの案内（誤操作のときの案内・できたことの声かけ）は色を変えて表示する
      const tone = this.ui.noticeTone?.text === this.ui.notice ? this.ui.noticeTone.tone : null;
      parts.push(h('div', { class: `notice${tone ? ` notice--${tone}` : ''}`, role: 'status' }, this.ui.notice));
    }
    // 解答を入力・変更するパネル（カードの選択・テンキー）は、すべて画面下（操作ボタンの場所）に一時的に置く。
    // 表示中は「1つ戻す」「リセット」「ヒント」「答え合わせ」を隠し、「閉じる」で元のボタンに戻る（renderActions）
    const isCount = this.stepType === STEP_TYPES.COUNT_OUTCOMES;
    const isProbability = this.isProbabilityStep();
    const panel = this.buildPanel()
      ?? (isCount ? this.buildCountPanel() : null)
      ?? (isProbability ? this.buildProbabilityPanel() : null);
    this.footerPanel = panel;
    if (isCount) parts.push(this.buildCountCard());
    if (isProbability) parts.push(this.buildProbabilityCard());
    if (this.stepType === STEP_TYPES.CHOOSE_COMPLEMENT) parts.push(this.buildComplementChoiceCard());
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
    this.playEl.classList.toggle('has-fraction-pad', Boolean(panel?.querySelector('.fpad')));

    // パネルが新しく開いたときだけ表示アニメーション（再描画のたびには動かさない。renderActions で付ける）
    const target = panel ? `panel:${this.ui.activeNodeId ?? this.ui.activeParentId ?? this.ui.activeCellKey ?? `count${this.run.stepIndex}`}` : null;
    this.revealPanel = Boolean(target && target !== this.lastRevealed);
    this.lastRevealed = target;
    if (fb && fb !== this.lastFeedback) this.controlsEl.querySelector('.feedback')?.classList.add('is-new');
    this.lastFeedback = fb;
  }

  renderFeedbackCard(fb) {
    if (fb.type === 'incorrect') {
      return h('section', { class: `feedback ${fb.soft ? 'feedback--soft' : 'feedback--error'}`, role: 'alert' },
        h('div', { class: 'feedback__title' }, h('span', { class: 'feedback__icon', 'aria-hidden': 'true' }, '!'), fb.title,
          // 閉じても誤りの範囲の強調（樹形図・表）はそのまま。次の答え合わせで新しい内容を表示する
          h('button', {
            type: 'button',
            class: 'btn btn--ghost close-x feedback__close',
            'aria-label': 'メッセージを閉じる',
            dataset: { action: 'feedback-close', sfx: 'cancel' },
            onClick: () => { fb.hidden = true; this.renderControls(); },
          }, '×')),
        h('ul', { class: 'feedback__lines' }, fb.lines.map((l) => h('li', {}, l))),
        fb.canReveal && this.run.isEditable ? h('div', { class: 'feedback__actions' },
          h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'retry-step' }, onClick: () => { this.ui.feedback = null; this.render(); } }, 'もう一度考える'),
          h('button', { type: 'button', class: 'btn btn--hint', dataset: { action: 'reveal' }, onClick: () => this.onReveal() }, '正解を見る')) : null);
    }
    const complete = this.run.isComplete;
    const explainButton = () => (this.opts.hideExplain ? null : h('div', { class: 'feedback__actions feedback__actions--solo' },
      h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'explain' }, onClick: () => openExplanation(this.opts.screens, this.question) }, '📖 解説を見る')));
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
      if (this.stepType === STEP_TYPES.COUNT_OUTCOMES) {
        lines.push(`答えは ${this.run.getExpectedCount()}${this.question.countUnit ?? '通り'} です。`);
      } else if (this.isProbabilityStep()) {
        lines.push(h('span', { class: 'feedback__frac' }, '答えは ', renderFraction(this.run.getExpectedProbability(), { size: 'sm', integerWhenWhole: true }), ' です。'));
      } else if (this.stepType === STEP_TYPES.CHOOSE_COMPLEMENT) {
        const answer = this.question.complementChoices.find((c) => c.id === this.question.complementChoiceAnswer);
        lines.push(`反対の場合は「${answer?.label}」です。`);
      } else {
        lines.push(`正しい${this.question.type === 'tree' ? '樹形図' : '表'}を表示しています。よく見て確認しよう。`);
      }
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
    // 「かぞえる」「もとめる」では「1つ戻す」「リセット」を使わない（テンキーの C・⌫ を使う）
    const isCount = this.stepType === STEP_TYPES.COUNT_OUTCOMES || this.isProbabilityStep();
    // スマートフォン横向きではアイコンだけを表示するので、ボタンの名前は aria-label・title で持たせる
    const btn = (label, icon, attrs) => h('button', {
      type: 'button', 'aria-label': label, title: label, ...attrs,
    },
    h('span', { class: 'btn__icon', 'aria-hidden': 'true' }, icon), h('span', { class: 'btn__text', 'aria-hidden': 'true' }, label));

    let primary;
    // レッスン：「答え合わせ」の代わりに「次へ」（ページを進める）を置くことがある
    const lessonPrimary = this.lesson?.primaryAction?.(this) ?? null;
    if (lessonPrimary) {
      primary = btn(lessonPrimary.label, lessonPrimary.icon ?? '▶', {
        class: `btn btn--primary ${lessonPrimary.className ?? 'action--next'}`,
        disabled: Boolean(lessonPrimary.disabled) || this.ui.busy,
        dataset: { action: lessonPrimary.action ?? 'lesson-next' },
        onClick: () => lessonPrimary.onClick?.(),
      });
    } else if (this.opts.challenge?.isEnded?.()) {
      // パーフェクトチャレンジ：まちがえてチャレンジが終わった（この問題で終了）
      primary = btn('結果を見る', '▶', {
        class: 'btn btn--primary action--next', disabled: this.ui.busy, dataset: { action: 'challenge-end' }, onClick: () => this.opts.challenge.onEnd(this),
      });
    } else if (editable) {
      primary = btn('答え合わせ', '✓', {
        class: 'btn btn--primary btn--check action--check', disabled: !avail.ok || this.ui.busy, dataset: { action: 'check' }, onClick: () => this.onCheck(),
      });
    } else if (run.isComplete) {
      primary = btn(this.opts.isLastQuestion ? '結果を見る' : '次の問題へ', '▶', {
        class: 'btn btn--primary action--next', disabled: this.ui.busy, dataset: { action: 'next-question' }, onClick: () => this.opts.onNext(),
      });
    } else {
      primary = btn(this.lesson ? '次のステップへ' : '次へ', '▶', {
        class: 'btn btn--primary action--next', disabled: this.ui.busy, dataset: { action: 'next-step' }, onClick: () => this.onNextStep(),
      });
    }
    const leading = this.lesson?.leadingActions?.(this, btn) ?? [];
    clearElement(this.actionsEl);
    this.actionsEl.classList.toggle('has-panel', Boolean(this.footerPanel));
    if (this.footerPanel) {
      // 入力中は、ヒント・答え合わせなどのボタンの代わりに選択パネルを表示する（「閉じる」で元に戻る）
      if (this.revealPanel) this.footerPanel.classList.add('is-new');
      this.actionsEl.append(this.footerPanel);
      return;
    }
    if (editable && !avail.ok && !lessonPrimary) this.actionsEl.append(h('p', { class: 'play-actions__reason' }, avail.reason));
    this.actionsEl.append(
      h('div', { class: `play-actions__row${leading.length ? ' has-leading' : ''}` },
        ...leading,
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
      title = `${Math.max(row.num, col.num)} － ${Math.min(row.num, col.num)} ＝ ？`;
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
      // テンキーを開いている間は、問いはテンキーの上（パネルの見出し）に出す
      padOpen ? null : h('div', { class: 'count-card__question' }, this.step.def.instruction),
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
      // テンキーの上に、何の数を入れるかの問いを表示する
      title: this.step.def.instruction,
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

  // ------------------------------------------------------------------ もとめる（確率）
  /** 確率の意味のラベル（分子・分母） */
  probabilityLabels() {
    const def = this.step.def;
    if (this.stepType === STEP_TYPES.CALCULATE_COMPLEMENT) return null;
    return def.probabilityTarget === 'complement'
      ? { numerator: '反対の場合の数', denominator: 'すべての場合の数' }
      : { numerator: '条件に合う場合の数', denominator: 'すべての場合の数' };
  }

  /** 「かぞえる」で確定した数（記録） */
  countRecords() {
    const unit = this.question.countUnit ?? '通り';
    const counts = this.run.answer.counts;
    const list = [];
    if (counts.all !== undefined) list.push({ key: 'all', label: 'すべての場合', value: `${counts.all}${unit}` });
    if (counts.target !== undefined) list.push({ key: 'target', label: '条件に合う場合', value: `${counts.target}${unit}` });
    if (counts.complement !== undefined) list.push({ key: 'complement', label: '反対の場合', value: `${counts.complement}${unit}` });
    return list;
  }

  /**
   * 「もとめる」ステップ：問い・参考の数（難易度で変える）・入力した確率。
   * ★：分子・分母の意味のラベルを表示 ／ ★★：数だけ表示（対応は示さない） ／ ★★★：数は「これまでの答え」を開くと見られる
   * 条件に合う場合の数を分子に、すべての場合の数を分母に自動で入れることはしない。
   */
  buildProbabilityCard() {
    const input = this.run.answer.probability;
    const padOpen = this.run.isEditable && this.ui.countPadOpen;
    const canOpen = this.run.isEditable && !padOpen;
    const difficulty = this.question.difficulty;
    const isSubtract = this.stepType === STEP_TYPES.CALCULATE_COMPLEMENT;
    const records = this.countRecords();
    const recordList = () => h('ul', { class: 'prob-card__records' }, records.map((r) => h('li', { class: 'prob-card__record', dataset: { record: r.key } },
      h('span', { class: 'prob-card__record-label' }, r.label), h('span', { class: 'prob-card__record-value' }, r.value))));

    let reference = null;
    if (isSubtract) {
      // 1から引くステップ：反対の場合の確率（前のステップで求めた答え）を示す
      const prev = this.run.answer.probabilities.complement;
      reference = h('div', { class: 'prob-card__ref' },
        h('div', { class: 'prob-card__ref-line' }, '反対の場合の確率：', prev ? renderProbabilityInput(prev, { size: 'sm' }) : '?'),
        difficulty <= 2 ? h('div', { class: 'prob-card__formula' }, '求めたい確率 ＝ 1 − 反対の場合の確率') : null);
    } else if (records.length) {
      if (difficulty === 3 && !this.ui.showRecord) {
        reference = h('button', {
          type: 'button', class: 'btn btn--small btn--ghost prob-card__toggle', dataset: { action: 'show-record' },
          onClick: () => { this.ui.showRecord = true; this.render(); },
        }, '「かぞえる」の答えを見る');
      } else {
        reference = recordList();
      }
    }
    const labels = difficulty === 1 ? this.probabilityLabels() : null;
    return h('section', { class: 'prob-card', 'aria-label': '確率' },
      padOpen ? null : h('div', { class: 'prob-card__question' }, this.step.def.instruction),
      reference,
      labels ? h('p', { class: 'prob-card__labels' }, `分子：${labels.numerator}／分母：${labels.denominator}`) : null,
      padOpen ? null : h('div', { class: 'prob-card__answer' },
        h('span', { class: 'prob-card__value' }, renderProbabilityInput(input, { size: 'lg' })),
        canOpen ? h('button', {
          type: 'button',
          class: 'btn btn--small btn--secondary prob-card__open',
          dataset: { action: 'probability-open' },
          onClick: () => { this.ui.countPadOpen = true; this.render(); },
        }, '✎ 確率を入力') : null));
  }

  /** 確率の入力パネル（画面下）。分子・分母を切り替えて入力する */
  buildProbabilityPanel() {
    if (!this.run.isEditable || !this.ui.countPadOpen) return null;
    const input = this.run.answer.probability;
    const empty = input.mode === 'integer' ? input.integer === '' : (input.numerator === '' && input.denominator === '');
    return renderSelectionPanel({
      // 分数の入力パネルの上に、何の確率を求めるかの問いを表示する
      title: this.step.def.instruction,
      ariaLabel: '確率の入力',
      choices: [],
      onChoose: () => {},
      extra: h('div', { class: 'panel__numpad' }, renderFractionPad({
        input,
        field: this.ui.fractionField,
        labels: this.question.difficulty === 1 ? this.probabilityLabels() : null,
        onKey: (k) => this.onFractionKey(k),
        onField: (f) => this.setFractionField(f),
        onMode: (m) => {
          if (!this.lessonAllows({ type: 'mode', mode: m })) return;
          const before = this.run.answer.probability;
          this.run.answer.probability = switchFractionMode(before, m);
          if (before.mode !== m) sfx('select');
          this.render();
        },
        onReduce: () => {
          if (!this.run.isEditable) return;
          if (!this.lessonAllows({ type: 'reduce' })) return;
          const before = this.run.answer.probability;
          this.run.answer.probability = reduceInput(before);
          // 約分が実際に成立したとき（分数が変わったとき）だけ。正解かどうかには関係しない
          if (JSON.stringify(before) !== JSON.stringify(this.run.answer.probability)) sfx('reduce');
          this.lessonNotify({ type: 'reduce' });
          this.render();
        },
      })),
      closeLabel: empty ? '閉じる' : '決定',
      closeVariant: empty ? undefined : 'primary',
      // 「決定」は問いと同じ行（パネルの上）に置き、分数の入力欄とテンキーの高さを確保する
      closePlacement: 'head',
      onClose: () => this.closePanel(),
    });
  }

  onFractionKey(key) {
    if (!this.run.isEditable) return;
    const before = this.run.answer.probability;
    this.run.answer.probability = applyFractionKey(before, this.ui.fractionField, key);
    // 入力が実際に受け付けられたときだけ鳴らす（桁数の上限などで変わらないときは鳴らさない）
    if (JSON.stringify(before) !== JSON.stringify(this.run.answer.probability)) sfx(key === 'C' || key === 'BS' ? 'erase' : 'input');
    this.render();
  }

  /** 分子・分母の入力先の切り替え（画面のボタン・Tab キー） */
  setFractionField(field) {
    if (this.ui.fractionField !== field) sfx('tap');
    this.ui.fractionField = field;
    this.render();
  }

  /** 反対の場合の条件を選ぶ（★★★） */
  buildComplementChoiceCard() {
    const q = this.question;
    const selected = this.run.answer.complementChoice;
    const editable = this.run.isEditable;
    return h('section', { class: 'choice-card', 'aria-label': '反対の場合の条件' },
      h('div', { class: 'choice-card__question' }, this.step.def.instruction),
      h('div', { class: 'choice-card__list', role: 'radiogroup', 'aria-label': '反対の場合' }, q.complementChoices.map((c) => h('button', {
        type: 'button',
        role: 'radio',
        class: ['choice-card__option', selected === c.id ? 'is-selected' : ''].join(' '),
        'aria-checked': String(selected === c.id),
        disabled: !editable,
        dataset: { choice: c.id },
        onClick: () => {
          const changed = this.run.mutate((a) => {
            if (a.complementChoice === c.id) return false;
            a.complementChoice = c.id;
            return true;
          });
          sfx(changed ? 'select' : 'tap');
          this.render();
        },
      }, h('span', { class: 'choice-card__mark', 'aria-hidden': 'true' }, selected === c.id ? '●' : '○'), c.label))));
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
        sfx('tap');
      }
    } else if (mode === 'free') {
      if (canEditNode(tree, id)) {
        const closing = this.ui.activeNodeId === id;
        this.ui.activeNodeId = closing ? null : id;
        this.ui.activeParentId = null;
        sfx(closing ? 'cancel' : 'tap');
      } else {
        // 固定ノード・スタートは「＋」と同じ（枝の追加先にする）
        this.onPlusTap(id);
        return;
      }
    }
    this.render();
  }

  /**
   * レッスン：操作の前に、いまのページで受け付ける操作か確かめる。受け付けないときは案内を表示して false。
   * 通常のトレーニングでは常に true。
   */
  lessonAllows(event) {
    if (!this.lesson?.beforeAction) return true;
    const r = this.lesson.beforeAction(event, this);
    if (!r || r.ok !== false) return true;
    // ガイド付きの操作で、いまは受け付けない操作：注意の音（減点はしない）
    if (r.message) sfx('softError');
    this.ui.notice = r.message ?? null;
    this.ui.noticeTone = { tone: 'guide', text: this.ui.notice };
    this.render();
    return false;
  }

  /** レッスン：操作のあとに知らせる（目標の確認・できたことの声かけ） */
  lessonNotify(event) {
    const message = this.lesson?.afterAction?.(event, this);
    if (message) {
      this.ui.notice = message;
      this.ui.noticeTone = { tone: 'good', text: message };
    }
  }

  pathOf(nodeId) {
    return getNodePath(this.run.answer.tree, nodeId);
  }

  onPlusTap(id) {
    if (!this.run.isEditable || this.treeMode() !== 'free') return;
    if (!this.lessonAllows({ type: 'plus', path: this.pathOf(id) })) return;
    const tree = this.run.answer.tree;
    const check = canAddChild(tree, id);
    this.ui.notice = check.ok ? null : ADD_BLOCK_REASONS[check.reason];
    if (check.ok || check.reason === 'max-children' || check.reason === 'max-nodes') {
      this.ui.activeParentId = id;
      this.ui.activeNodeId = null;
      this.ui.scrollToId = GHOST_ID;
    }
    sfx(check.ok ? 'tap' : 'softError');
    this.render();
  }

  onOutcomeTap(id) {
    if (!this.run.isEditable || this.treeMode() !== 'select') return;
    const selected = this.run.answer.tree.selectedOutcomeNodeIds.includes(id);
    if (!this.lessonAllows({ type: 'outcome', path: this.pathOf(id), selecting: !selected })) return;
    this.ui.notice = null;
    // 選択・解除の音は、条件に合う結果かどうかで変えない
    if (this.run.mutate((a) => toggleOutcomeSelection(a.tree, id))) sfx(selected ? 'deselect' : 'select');
    this.lessonNotify({ type: 'outcome', path: this.pathOf(id), selecting: !selected });
    this.render();
  }

  setActiveParent(id, { scroll = false } = {}) {
    sfx('tap');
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
    if (!this.lessonAllows({ type: 'add', parentPath: this.pathOf(parentId), itemId })) return;
    let reason = null;
    this.run.mutate((a) => {
      const r = addNode(a.tree, parentId, itemId);
      if (!r.ok) reason = r.reason;
      return r.ok;
    });
    this.ui.notice = reason ? ADD_BLOCK_REASONS[reason] : null;
    // 枝の追加音（誤った枝でも、追加できれば同じ音。階層が深いほど少し高く）。目標の達成音が続くときはそちらを優先する
    if (reason) sfx('softError');
    else sfx('build', { depth: this.run.answer.tree.nodes[parentId].depth + 1 });
    if (!reason) this.lessonNotify({ type: 'add', parentPath: this.pathOf(parentId), itemId });
    this.ui.scrollToId = GHOST_ID; // 次に追加される場所（空欄の枠）が見えるように
    this.render();
  }

  fillNode(nodeId, itemId) {
    const parentPath = this.pathOf(this.run.answer.tree.nodes[nodeId].parentId);
    if (!this.lessonAllows({ type: 'fill', parentPath, itemId })) return;
    if (this.run.mutate((a) => updateNode(a.tree, nodeId, itemId))) sfx('build', { depth: this.run.answer.tree.nodes[nodeId].depth });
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
    this.lessonNotify({ type: 'fill', path: this.pathOf(nodeId), itemId });
    this.render();
  }

  changeNode(nodeId, itemId) {
    if (!this.lessonAllows({ type: 'change', path: this.pathOf(nodeId), itemId })) return;
    const changed = this.run.mutate((a) => {
      if (a.tree.nodes[nodeId].itemId === itemId) return false;
      return updateNode(a.tree, nodeId, itemId);
    });
    sfx(changed ? 'build' : 'tap', { depth: this.run.answer.tree.nodes[nodeId]?.depth });
    this.ui.activeNodeId = null;
    this.render();
  }

  deleteNode(nodeId) {
    const path = this.pathOf(nodeId);
    if (!this.lessonAllows({ type: 'delete', path, nodeId })) return;
    let ok = false;
    this.run.mutate((a) => {
      ok = removeNode(a.tree, nodeId).ok;
      return ok;
    });
    this.ui.activeNodeId = null;
    this.ui.notice = ok ? '削除しました。「1つ戻す」で元に戻せます。' : 'このノードは削除できません。';
    sfx(ok ? 'erase' : 'softError');
    if (ok) this.lessonNotify({ type: 'delete', path });
    this.render();
  }

  closePanel() {
    // 「決定」（入力した数・確率があるとき）は決定の音、「閉じる」は閉じる音
    const isPad = this.ui.countPadOpen && (this.stepType === STEP_TYPES.COUNT_OUTCOMES || this.isProbabilityStep());
    const p = this.run.answer.probability;
    const filled = this.isProbabilityStep()
      ? (p && (p.mode === 'integer' ? p.integer !== '' : (p.numerator !== '' || p.denominator !== '')))
      : this.run.answer.count !== '' && this.run.answer.count !== undefined && this.run.answer.count !== null;
    const opened = this.ui.activeNodeId || this.ui.activeParentId || this.ui.activeCellKey || isPad;
    if (opened) sfx(isPad && filled ? 'confirm' : 'cancel');
    this.ui.activeNodeId = null;
    this.ui.activeParentId = null;
    this.ui.activeCellKey = null;
    this.ui.countPadOpen = false;
    this.ui.notice = null;
    this.render();
  }

  /** 表示倍率の変更。選択中のノード・マスやパネルはそのまま（縮小したままでも操作を続けられる） */
  setZoom(zoom) {
    sfx('tap');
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
      sfx('tap');
      this.ui.activeCellKey = key;
      this.ui.padValue = this.run.answer.table.cells[key].inputValue ?? '';
    } else if (mode === 'select') {
      const cell = model.cells[key];
      const selecting = !this.run.answer.table.cells[key].isSelected;
      const event = { type: 'cell', key, row: cell.rowValue, column: cell.columnValue, selecting };
      if (!this.lessonAllows(event)) return;
      const ok = this.run.mutate((a) => toggleCellSelection(model, a.table, key));
      // 正しいマス・条件に合わないマス・重複するマスでも同じ音（答え合わせの前に正誤を知らせない）
      if (ok) sfx(selecting ? 'select' : 'deselect');
      if (!ok && model.cells[key].kind === CELL_KINDS.INVALID) this.ui.notice = '×のマスは選べません。';
      if (ok) this.lessonNotify(event);
    }
    this.render();
  }

  /** ×の段階を変える（none・diagonal・lower。「1つ戻す」で取り消せる） */
  onDiagonalCross(stage) {
    const on = stage !== 'none';
    if (!this.lessonAllows({ type: 'diagonal', on, stage })) return;
    const model = this.run.model;
    // まとめて×を付けても、音は1回だけ
    if (this.run.mutate((a) => setCrossStage(model, a.table, stage))) sfx(on ? 'confirm' : 'erase');
    this.ui.notice = null;
    if (on && this.ui.activeCellKey && isCellCrossed(model, this.run.answer.table, this.ui.activeCellKey)) this.ui.activeCellKey = null;
    this.render();
    this.toolbarEl.querySelector('[data-action="diagonal-cross"]')?.focus({ preventScroll: true });
  }

  fillCell(key, value) {
    const model = this.run.model;
    const changed = this.run.mutate((a) => {
      if (a.table.cells[key].inputValue === String(value)) return false;
      return setCellInput(model, a.table, key, value);
    });
    sfx(changed ? 'build' : 'confirm');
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
    const before = this.ui.padValue;
    this.ui.padValue = applyNumberKey(before, key);
    if (before !== this.ui.padValue) sfx(key === 'C' || key === 'BS' ? 'erase' : 'input');
    this.render();
  }

  commitPad() {
    if (this.ui.padValue === '' || !this.ui.activeCellKey) return;
    this.fillCell(this.ui.activeCellKey, this.ui.padValue);
  }

  // ------------------------------------------------------------------ 場合の数
  onCountKey(key) {
    if (!this.run.isEditable) return;
    const before = this.run.answer.count;
    this.run.answer.count = applyNumberKey(before, key);
    if (before !== this.run.answer.count) sfx(key === 'C' || key === 'BS' ? 'erase' : 'input');
    this.render();
  }

  // ------------------------------------------------------------------ 共通の操作
  onUndo() {
    if (!this.run.undo()) return;
    sfx('undo');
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
      okSfx: 'reset',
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

  async onHint(fromCard = false) {
    if (!this.run.isEditable) return;
    // パーフェクトチャレンジ：新しいヒントを表示する前に確かめる（資格を失う場合）
    const hints = this.step.def.hints ?? [];
    const willReveal = (!this.ui.hintOpen && this.step.hintLevel === 0) || (this.ui.hintOpen && this.step.hintLevel < hints.length);
    if (willReveal && this.opts.challenge?.beforeHint && !(await this.opts.challenge.beforeHint(this))) {
      this.actionsEl.querySelector('[data-action="hint"]')?.focus({ preventScroll: true });
      return;
    }
    const levelBefore = this.step.hintLevel;
    if (!this.ui.hintOpen) {
      // 閉じているときは開く（まだ1つも見ていなければヒント1を表示）
      if (this.step.hintLevel === 0) this.run.revealNextHint();
      this.ui.hintOpen = true;
      // 新しいヒント：ヒントの音／表示済みのヒントを開き直す：ボタンの音
      sfx(this.step.hintLevel > levelBefore ? 'hint' : 'tap');
    } else if (!this.run.revealNextHint() && !fromCard) {
      // すべて表示済みならパネルを閉じる（再確認は回数に数えない）
      this.ui.hintOpen = false;
      sfx('cancel');
    } else if (this.step.hintLevel > levelBefore) {
      sfx('hint');
    }
    this.render();
    this.controlsEl.querySelector('.hint-card')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }

  onCheck() {
    const run = this.run;
    if (this.ui.busy || !run.isEditable || this.opts.challenge?.isEnded?.()) return;
    if (!this.lessonAllows({ type: 'check' })) return;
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
    if (!this.opts.checkSound?.(result, this)) this.playCheckSound(result);
    this.lesson?.onCheck?.(result, this);
    this.opts.challenge?.onCheck?.(result, this);
    if (result.isCorrect) {
      this.ui.busy = true;
      this.ui.hintOpen = false;
      const message = getCorrectMessage(stepType);
      this.ui.feedback = { type: 'correct', message };
      const isCount = stepType === STEP_TYPES.COUNT_OUTCOMES || PROBABILITY_STEPS.includes(stepType)
        || stepType === STEP_TYPES.CHOOSE_COMPLEMENT;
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
        stepDef: run.step.def,
        result,
        noReveal: Boolean(this.opts.noReveal),
        softCount: run.step.softErrors.length,
        incorrectCount: run.step.incorrectCount,
        question: this.question,
        tree: run.answer.tree,
        model: run.model,
        labelOf: (id) => run.labelOf(id) ?? id,
      });
      this.ui.feedback = { type: 'incorrect', ...fb };
      // 答え合わせのあとはパネルを閉じて、メッセージを見られるようにする
      if (PROBABILITY_STEPS.includes(stepType)) this.ui.countPadOpen = false;
      // 数・確率の入力が不正解なら、入力した値を消して入れ直してもらう（約分不足のときは「約分する」を使えるように残す）
      if (!result.isSoft && run.clearNumericInput()) this.ui.fractionField = 'numerator';
      this.render();
      if (!fb.soft) {
        this.workEl.classList.remove('is-shake');
        void this.workEl.offsetWidth; // アニメーションを再生し直す
        this.workEl.classList.add('is-shake');
      }
      this.controlsEl.querySelector('.feedback')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    }
  }

  async onReveal() {
    if (!this.run.canRevealSolution()) return;
    if (this.opts.challenge?.beforeReveal && !(await this.opts.challenge.beforeReveal(this))) return;
    if (!this.run.revealSolution()) return;
    // 正解を見る：正解の音は鳴らさず、決定の音を1回だけ（模範解答の枝・マスの音は鳴らさない）
    sfx('confirm');
    this.ui.feedback = { type: 'revealed' };
    this.ui.hintOpen = false;
    if (this.run.isLastStep) this.completeQuestion();
    this.render();
    this.actionsEl.querySelector('.action--next')?.focus({ preventScroll: true });
  }

  /**
   * 答え合わせの音。途中のステップの正解：stepCorrect、最後のステップで全ステップを自力で正解：questionCorrect（どちらか1つ）、
   * 不正解：incorrect（回数によって強くしない）、約分不足：softError（不正解の音は使わない）
   */
  playCheckSound(result) {
    if (result.isCorrect) {
      const allSelf = this.run.isLastStep && this.run.steps.every((st) => st.status === 'correct');
      sfx(allSelf ? 'questionCorrect' : 'stepCorrect');
    } else {
      sfx(result.isSoft ? 'softError' : 'incorrect');
    }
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
    if (this.isProbabilityStep() && this.run.isEditable) {
      const padOpen = this.ui.countPadOpen;
      if (e.key === 'Enter') {
        if (e.target.closest?.('button') && !e.target.closest('.numpad')) return;
        e.preventDefault();
        // パネルを開いているときは「決定」（閉じる）、閉じているときは答え合わせ
        if (padOpen) this.closePanel();
        else this.onCheck();
        return;
      }
      if ((e.key === 'Tab' || e.key === '/') && padOpen && this.run.answer.probability.mode === 'fraction') {
        e.preventDefault();
        this.setFractionField(this.ui.fractionField === 'numerator' ? 'denominator' : 'numerator');
        return;
      }
      if (e.key === 'Escape') {
        if (padOpen) this.closePanel();
        return;
      }
      const key = keyFromKeyboard(e);
      if (key) {
        e.preventDefault();
        this.onFractionKey(key);
      }
      return;
    }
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
