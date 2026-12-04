/**
 * 正誤判定結果から、生徒向けのフィードバックを組み立てる。
 * - 1回目の不正解：誤りの種類や数を伝える
 * - 2回目の不正解：誤りがある範囲を示す（枝・行を強調）
 * - 3回目以降　　：「正解を見る」を表示する
 * 同じ誤りを二重に数えた不自然なメッセージにならないよう、誤りの種類ごとに1つの文にまとめる。
 */
import { REVEAL_AFTER_INCORRECT, STEP_TYPES } from '../config.js';
import { getTopAncestorId, ROOT_ID } from '../builders/tree-builder.js';
import { h, prefersReducedMotion } from '../utils/helpers.js';

const DEFAULT_TIPS = {
  'invalid-reuse': '同じカードを2回使っていないか確認しよう。',
  'invalid-position': '一番上の位に0は使えないよ。「0で始まる数」になっていないか確認しよう。',
  'duplicate-sibling': '同じところから、同じ内容の枝が2本以上出ていないかな？',
  'invalid-structure': '樹形図の形を確認しよう。',
  'invalid-cell': '存在しない場合（×のマスや、同じ人どうしのマス）を選んでいないかな？',
  'invalid-cell-rule': '十の位が0のマスは、2けたの整数にならないよ（「03」は3のことだね）。',
  'duplicate-combination': '同じ組み合わせを2回作っているよ。「AとB」と「BとA」は同じ組み合わせだね。',
  'order-violation': '並び順（A・B・C…の順）に整理しよう。前に出てきたものを後ろに書かないよ。',
  'duplicate-outcome': '同じ結果が2回出てくる枝があるよ。',
  'duplicate-cell': '同じ組み合わせを2回選んでいるよ。ABとBAは同じ組み合わせだね。',
  'outside-area': '指定された部分（対角線より右上）のマスだけを使おう。',
};

const CORRECT_MESSAGES = {
  [STEP_TYPES.BUILD_TREE]: 'もれなく、重なりなく完成！',
  [STEP_TYPES.SELECT_OUTCOMES]: '条件に合う結果をすべて見つけた！',
  [STEP_TYPES.FILL_TABLE]: '表が完成！',
  [STEP_TYPES.MARK_VALID_CELLS]: 'もれなく、重なりなく選べた！',
  [STEP_TYPES.SELECT_CELLS]: '条件に合うマスをすべて見つけた！',
  [STEP_TYPES.COUNT_OUTCOMES]: '正しく数えられた！',
  [STEP_TYPES.CHOOSE_COMPLEMENT]: '反対の場合を正しく選べた！',
  [STEP_TYPES.CALCULATE_PROBABILITY]: '確率を正しく求められた！',
  [STEP_TYPES.CALCULATE_COMPLEMENT]: '1から引いて確率を求められた！',
};

/** 約分が足りないときの声かけ（毎回同じにならないように順番に使う。約分した答えは示さない） */
export const REDUCE_TIPS = Object.freeze([
  '分子と分母を同じ数で割っても、分数の大きさは変わらないよ。',
  '分子と分母の両方を割れる数を探してみよう。',
  '分子と分母に共通する約数がないか確認しよう。',
]);

const ANSWER_STEPS = [STEP_TYPES.COUNT_OUTCOMES, STEP_TYPES.CALCULATE_PROBABILITY, STEP_TYPES.CALCULATE_COMPLEMENT, STEP_TYPES.CHOOSE_COMPLEMENT];

export function getCorrectMessage(stepType) {
  return CORRECT_MESSAGES[stepType] ?? '正解！';
}

function tipFor(type, question) {
  return question.feedback?.[type] ?? DEFAULT_TIPS[type];
}

function quote(labels) {
  return labels.map((l) => `「${l}」`).join('');
}

/**
 * @param {object} p
 * @param {string} p.stepType
 * @param {object} p.result validate* の返り値
 * @param {number} p.incorrectCount このステップの不正解回数（今回を含む）
 * @param {object} p.question
 * @param {object} [p.tree] treeState（樹形図）
 * @param {object} [p.model] 表のモデル（表）
 * @param {function} [p.labelOf] 項目ID → 表示ラベル
 * @returns {{ title, lines: string[], focus: object, canReveal: boolean }}
 */
export function buildIncorrectFeedback(p) {
  // 値は正しく、約分だけが足りない（誤答には数えない）
  if (p.result.isSoft) {
    const n = Math.max(0, (p.softCount ?? 1) - 1);
    return {
      title: 'あと少し！',
      lines: ['確率の値は合っているよ！ これ以上約分できない分数にしよう。', REDUCE_TIPS[n % REDUCE_TIPS.length]],
      focus: {},
      canReveal: !p.noReveal && p.incorrectCount >= REVEAL_AFTER_INCORRECT,
      soft: true,
    };
  }
  const level = Math.min(p.incorrectCount, 3);
  let content;
  switch (p.stepType) {
    case STEP_TYPES.BUILD_TREE: content = treeBuildFeedback(p, level); break;
    case STEP_TYPES.SELECT_OUTCOMES: content = treeSelectFeedback(p, level); break;
    case STEP_TYPES.FILL_TABLE: content = tableValueFeedback(p, level); break;
    case STEP_TYPES.MARK_VALID_CELLS:
    case STEP_TYPES.SELECT_CELLS: content = tableSelectFeedback(p, level); break;
    case STEP_TYPES.COUNT_OUTCOMES: content = countFeedback(p, level); break;
    case STEP_TYPES.CALCULATE_PROBABILITY:
    case STEP_TYPES.CALCULATE_COMPLEMENT: content = probabilityFeedback(p, level); break;
    case STEP_TYPES.CHOOSE_COMPLEMENT: content = complementChoiceFeedback(p, level); break;
    default: content = { lines: ['もう一度確認しよう。'], focus: {} };
  }
  // noReveal：「正解を見る」を使えないモード（パターン・クエスト）では、案内も出さない
  const canReveal = !p.noReveal && p.incorrectCount >= REVEAL_AFTER_INCORRECT;
  const lines = [...content.lines];
  if (canReveal) {
    const target = ANSWER_STEPS.includes(p.stepType) ? '正しい答え'
      : (p.question.type === 'tree' ? '正しい樹形図' : '正しい表');
    lines.push(`もう一度挑戦するか、${target}を確認しよう。`);
  }
  return {
    title: level === 1 ? 'おしい！' : 'もう少し！',
    lines,
    focus: level >= 2 ? content.focus : {},
    canReveal,
  };
}

function treeBuildFeedback({ result, question, tree, labelOf }, level) {
  const s = result.summary;
  const noun = question.outcomeNoun ?? '結果';
  const lines = [];
  const counts = [];
  if (s.missingCount > 0) counts.push(`足りない${noun}が${s.missingCount}通り`);
  if (s.extraCount > 0) counts.push(`余分な${noun}が${s.extraCount}通り`);
  if (s.duplicateCount > 0) counts.push(`重なっている${noun}が${s.duplicateCount}通り`);
  if (counts.length) lines.push(`${counts.join('、')}あります。`);
  if (s.blankCount > 0) lines.push(`まだ空欄（？）が${s.blankCount}個あるよ。`);
  if (s.incompleteCount > 0) {
    const last = question.treeConfig.levelLabels?.[question.treeConfig.depth - 1];
    lines.push(`最後${last ? `（${last}）` : ''}までのびていない枝が${s.incompleteCount}本あるよ。`);
  }
  // 誤りの理由を1つだけ添える（優先度順）
  const types = new Set(result.errors.map((e) => e.type));
  const tipType = ['invalid-reuse', 'invalid-position', 'duplicate-sibling', 'invalid-structure',
    'duplicate-combination', 'order-violation', 'duplicate-outcome'].find((t) => types.has(t));
  if (tipType) lines.push(tipFor(tipType, question));
  else if (s.missingCount > 0 && s.extraCount === 0) lines.push('もれがないように、1つずつ順番に調べよう。');
  if (lines.length === 0) lines.push('樹形図をもう一度確認しよう。');

  const focus = {};
  if (level >= 2 && tree) {
    const top = new Set();
    const missingTop = [];
    for (const e of result.errors) {
      const ids = [e.nodeId, ...(e.nodeIds ?? [])].filter(Boolean);
      if (e.type === 'duplicate-sibling' && e.parentId && e.parentId !== ROOT_ID) ids.push(e.parentId);
      for (const id of ids) {
        if (tree.nodes[id]) top.add(getTopAncestorId(tree, id));
      }
      if (e.type === 'missing-outcome') {
        const first = tree.nodes[ROOT_ID].children.find((cid) => tree.nodes[cid].itemId === e.path[0]);
        if (first) top.add(first);
        else if (!missingTop.includes(e.path[0])) missingTop.push(e.path[0]);
      }
    }
    const topIds = [...top].filter(Boolean);
    focus.treeTopNodeIds = topIds;
    if (topIds.length) {
      const labels = topIds.map((id) => labelOf(tree.nodes[id].itemId) ?? '？');
      lines.push(`${quote(labels)}から伸びる枝を確認しよう。`);
    }
    if (missingTop.length) {
      const levelLabel = question.treeConfig.levelLabels?.[0] ?? '1つ目';
      lines.push(`${levelLabel}が${quote(missingTop.map(labelOf))}の枝が足りないよ。`);
    }
  }
  return { lines, focus };
}

function treeSelectFeedback({ result, tree, labelOf }, level) {
  const s = result.summary;
  const lines = [];
  if (s.missingCount > 0) lines.push(`条件に合うのに選び忘れている結果が${s.missingCount}個あるよ。`);
  if (s.extraCount > 0) lines.push(`条件に合わない結果を${s.extraCount}個選んでいるよ。`);
  lines.push('条件をもう一度読んで、1つずつ確かめよう。');
  const focus = {};
  if (level >= 2 && tree) {
    const top = new Set();
    for (const e of result.errors) if (e.nodeId && tree.nodes[e.nodeId]) top.add(getTopAncestorId(tree, e.nodeId));
    focus.treeTopNodeIds = [...top];
    if (top.size) lines.push(`${quote([...top].map((id) => labelOf(tree.nodes[id].itemId)))}から伸びる枝の結果を確認しよう。`);
  }
  return { lines, focus };
}

function rowFocus(model, cellKeys) {
  const rowIds = [];
  for (const key of cellKeys) {
    const cell = model.cells[key];
    if (cell && !rowIds.includes(cell.rowId)) rowIds.push(cell.rowId);
  }
  rowIds.sort((a, b) => model.rows.findIndex((r) => r.id === a) - model.rows.findIndex((r) => r.id === b));
  const title = model.config.rowTitle;
  const labels = rowIds.map((id) => model.rows.find((r) => r.id === id).label);
  const text = labels.length
    ? `${title ? `${title}が` : ''}${labels.map((l) => `「${l}」`).join('、')}の行を確認しよう。`
    : null;
  return { rowIds, text };
}

const OPERATION_TIPS = {
  sum: 'たし算をもう一度確かめよう。',
  difference: '差は「大きい方 − 小さい方」だよ。ひき算を確かめよう。',
  product: 'かけ算をもう一度確かめよう。',
  pair: '行と列の組み合わせになっているか確かめよう。',
};

function tableValueFeedback({ result, model }, level) {
  const s = result.summary;
  const lines = [];
  if (s.wrongCount > 0) lines.push(`まちがっている数（ことば）が入っているマスが${s.wrongCount}個あるよ。`);
  if (s.blankCount > 0) lines.push(`まだ空欄のマスが${s.blankCount}個あるよ。`);
  const tip = OPERATION_TIPS[model.config.cellOperation];
  if (tip) lines.push(tip);
  const focus = {};
  if (level >= 2) {
    const { rowIds, text } = rowFocus(model, result.errors.map((e) => e.cellKey));
    focus.tableRowIds = rowIds;
    if (text) lines.push(text);
  }
  return { lines, focus };
}

function tableSelectFeedback({ result, model, question }, level) {
  const s = result.summary;
  const lines = [];
  const counts = [];
  if (s.missingCount > 0) counts.push(`選び忘れているマスが${s.missingCount}個`);
  if (s.extraCount > 0) counts.push(`条件に合わないマスが${s.extraCount}個`);
  if (counts.length) lines.push(`${counts.join('、')}あります。`);
  for (const type of ['invalid-cell', 'duplicate-cell', 'outside-area']) {
    if (!result.errors.some((e) => e.type === type)) continue;
    // 無効マスの理由：同じものどうし（対角線）と、十の位が0（位置の規則）を区別して説明する
    if (type === 'invalid-cell') {
      const reasons = new Set(result.errors.filter((e) => e.type === type).map((e) => model.cells[e.cellKey]?.invalidReason));
      if (reasons.has('rule')) lines.push(tipFor('invalid-cell-rule', question));
      if (reasons.has('diagonal') || reasons.size === 0) lines.push(tipFor(type, question));
    } else {
      lines.push(tipFor(type, question));
    }
  }
  if (lines.length === 0) lines.push('もう一度確認しよう。');
  const focus = {};
  if (level >= 2) {
    const keys = result.errors.flatMap((e) => (e.cellKeys ? e.cellKeys : [e.cellKey])).filter(Boolean);
    const { rowIds, text } = rowFocus(model, keys);
    focus.tableRowIds = rowIds;
    if (text) lines.push(text);
  }
  return { lines, focus };
}

function countFeedback({ result, question }, level) {
  const lines = [];
  const e = result.errors[0];
  if (e?.type === 'wrong-count') {
    lines.push(`数え直してみよう。答えはその数より${e.direction === 'more' ? '大きい' : '小さい'}よ。`);
  }
  if (level >= 2) {
    if (question.type === 'tree') {
      const label = question.treeConfig.levelLabels?.[0] ?? '1つ目';
      lines.push(`${label}ごとにまとまりに分けて数え、たし合わせよう。`);
    } else {
      lines.push('1行ずつ数えて、最後にたし合わせよう。');
    }
  }
  return { lines, focus: {} };
}

/**
 * 確率の誤り。理由を判別できるもの（分母と分子が逆・0以上1以下でない・反対の場合の確率のまま）は具体的に、
 * 判別できないものは確認の声かけにとどめる。
 */
function probabilityFeedback({ result, stepType, stepDef }, level) {
  const type = result.errors[0]?.type;
  const isComplementTarget = stepDef?.probabilityTarget === 'complement';
  const part = isComplementTarget ? '反対の場合の数' : '条件に合う場合の数';
  const lines = [];
  if (type === 'probability-reversed') {
    lines.push('分母と分子が逆になっていないかな？');
    lines.push(`確率は「${part} ÷ すべての場合の数」だよ。分母には「すべての場合の数」が入るね。`);
  } else if (type === 'probability-out-of-range') {
    lines.push('確率は0以上1以下の数になるよ。分子が分母より大きくなっていないか確認しよう。');
  } else if (type === 'complement-not-subtracted') {
    lines.push('それは「反対の場合」の確率だね。');
    lines.push('求めたい確率は「1 − 反対の場合の確率」で求めよう。');
  } else if (stepType === STEP_TYPES.CALCULATE_COMPLEMENT) {
    lines.push('1から反対の場合の確率を引く計算を確かめよう。');
    if (level >= 2) lines.push('1を、反対の場合の確率と分母が同じ分数（例：8/8）にしてから引こう。');
  } else {
    lines.push('確率の値がちがうよ。分子と分母が、それぞれ何の数か確かめよう。');
    if (level >= 2) lines.push(`分子は「${part}」、分母は「すべての場合の数」だよ。「かぞえる」で求めた数を使おう。`);
  }
  return { lines, focus: {} };
}

function complementChoiceFeedback(p, level) {
  const lines = ['その条件は、求めたい場合の「反対」になっていないよ。'];
  lines.push('求めたい場合に入らない結果が、ちょうど全部入る条件を選ぼう。');
  if (level >= 2) lines.push('「少なくとも1回」の反対は「1回も〜ない」だよ。');
  return { lines, focus: {} };
}

/** 正解時の短いアニメーション（操作を長く妨げない） */
export function showCompleteBurst(container, { title = 'COMPLETE!', message = '' } = {}) {
  if (!container) return;
  const burst = h('div', { class: 'complete-burst', role: 'status', 'aria-live': 'polite' },
    h('div', { class: 'complete-burst__check', 'aria-hidden': 'true' }, '✓'),
    h('div', { class: 'complete-burst__title' }, title),
    message ? h('div', { class: 'complete-burst__message' }, message) : null);
  container.append(burst);
  const duration = prefersReducedMotion() ? 700 : 1000;
  setTimeout(() => burst.remove(), duration);
}
