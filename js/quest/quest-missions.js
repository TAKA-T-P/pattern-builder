/**
 * ミッションの共通基盤（ミッションの登録と、既存の問題からクエスト用の実行状態を作る処理）。DOM には依存しない。
 *
 * - 通常の問題（固定問題・自動生成問題）のうち、ミッションで使うステップだけを取り出して QuestionRun で解く。
 *   使わない前のステップ（例：サーチ・アンサーの「つくる」）は、既存の autoSolve で正しい状態にしてから始める
 *   （＝完成した樹形図・表を最初から表示する）。元の問題オブジェクトは変更しない（浅い複製を作る）。
 * - アンサーミッションでは、前のステップで選ばれた結果・マスを消す（条件に合う場合を強調して答えを教えないように）。
 * - 表の「数えるマスを選ぶ」ステップ（mark-valid-cells。「並べ方を表すマスをすべてタップして選ぼう」など、
 *   すべての場合のマスをタップするだけのステップ）は、クエストでは使わない（ステップから取り除く）。
 * - ジャッジ・ジャッジ＆アンサーは、段位認定の3択（rank-question-generator.js）をそのまま使い、
 *   JudgeRun（このファイル）で時間・得点なしの2ステップとして進める。正誤の判定は段位認定と同じ処理。
 */
import { LEARNING_PHASES, PROBABILITY_STEPS, STEP_STATUS, STEP_TYPES } from '../config.js';
import { QuestionRun } from '../core/game-manager.js';
import { judgeProbability } from '../utils/probability.js';
import { splitQuestionText } from '../utils/question-text.js';
import { RANK_RULES } from '../rank/rank-options.js';
import { MISSIONS } from './quest-config.js';

const BUILD_STEPS = LEARNING_PHASES.find((p) => p.id === 'build').steps;
const SELECT_STEPS = [STEP_TYPES.SELECT_OUTCOMES, STEP_TYPES.SELECT_CELLS];
const ANSWER_STEPS = [STEP_TYPES.COUNT_OUTCOMES, ...PROBABILITY_STEPS];
// クエストでは出さないステップ（すべての場合のマスをタップするだけになるもの）
const SKIPPED_STEPS = [STEP_TYPES.MARK_VALID_CELLS];

/** クエストで使うステップ（取り除くステップを除いた、元の問題の steps） */
export function questSteps(question) {
  return (question?.steps ?? []).filter((s) => !SKIPPED_STEPS.includes(s.type));
}

export function missionOf(id) {
  return MISSIONS[id] ?? null;
}

/**
 * ミッションで使うステップの範囲（questSteps の添字。end を含む）。使えない問題なら null。
 * @returns {{ start:number, end:number } | null}
 */
export function missionStepRange(question, missionId) {
  const steps = questSteps(question);
  if (!steps.length) return null;
  const last = steps.length - 1;
  switch (missionId) {
    case 'build': {
      if (!BUILD_STEPS.includes(steps[0].type)) return null;
      let end = 0;
      while (end + 1 <= last && BUILD_STEPS.includes(steps[end + 1].type)) end += 1;
      return { start: 0, end };
    }
    case 'search': {
      if (!question.condition) return null;
      const i = steps.findIndex((s) => SELECT_STEPS.includes(s.type) && s.selectTarget !== 'complement');
      return i >= 0 ? { start: i, end: i } : null;
    }
    case 'answer':
      return ANSWER_STEPS.includes(steps[last].type) ? { start: last, end: last } : null;
    case 'full-build':
    case 'comparison':
      return ANSWER_STEPS.includes(steps[last].type) ? { start: 0, end: last } : null;
    case 'reverse': {
      if (!question.probabilityConfig?.useComplement) return null;
      const i = steps.findIndex((s) => !BUILD_STEPS.includes(s.type));
      return i >= 0 ? { start: i, end: last } : null;
    }
    default:
      return null;
  }
}

/** 問題文の「問いの文」（太字にする文）を置き換える。置き換える文が見つからなければ末尾に足す */
function replaceAsk(text, make) {
  const parts = splitQuestionText(text);
  let index = -1;
  parts.forEach((p, i) => { if (p.ask) index = i; });
  if (index < 0) return `${text}${make('')}`;
  const next = make(parts[index].text);
  return parts.map((p, i) => (i === index ? next : p.text)).join('');
}

const figureName = (q) => (q.type === 'tree' ? '樹形図' : '表');

/** ミッションに合わせた問題文（元の問題文の問いの文だけを、ミッションで答えるものに直す） */
export function missionQuestionText(question, missionId) {
  const text = question.question ?? '';
  const noun = question.outcomeNoun ?? '場合';
  switch (missionId) {
    case 'build':
      return replaceAsk(text, () => `${figureName(question)}を完成させて、すべての${noun}を整理しよう。`);
    case 'search':
      return replaceAsk(text, (s) => {
        if (/は(全部で)?何[^。]*か。$/.test(s)) return s.replace(/は(全部で)?何[^。]*か。$/, 'を、すべて見つけよう。');
        if (/確率を求めなさい。$/.test(s)) return s.replace(/確率を求めなさい。$/, '場合を、すべて見つけよう。');
        return `${s}条件に合う${noun}を、すべて見つけよう。`;
      });
    case 'judge':
      return replaceAsk(text, () => `すべての場合を正しく整理した${figureName(question)}を、A・B・Cから選ぼう。`);
    default:
      return text;
  }
}

/**
 * 通常の問題をミッション用の問題に直す（元の問題は変更しない）。
 * @returns {{ ok:true, question, startStep, endStep } | { ok:false, reason }}
 */
export function adaptForMission(base, missionId) {
  const mission = missionOf(missionId);
  if (!mission || mission.kind !== 'run') return { ok: false, reason: 'not-run-mission' };
  const range = missionStepRange(base, missionId);
  if (!range) return { ok: false, reason: 'mission-not-applicable' };
  const question = {
    ...base,
    question: missionQuestionText(base, missionId),
    steps: questSteps(base).slice(0, range.end + 1),
    questMission: missionId,
    questStartStep: range.start,
    // 解説・ふりかえりでは元の問題（すべてのステップ・元の問題文）を使う
    sourceQuestion: base,
  };
  return {
    ok: true, question, startStep: range.start, endStep: range.end,
  };
}

/**
 * ミッション用の QuestionRun を作る。開始ステップより前は autoSolve（正しい状態）にしてから始める。
 * アンサーミッションでは、前のステップで選ばれた結果・マスを消す（答えを教えないように）。
 */
export function createMissionRun(question, { now } = {}) {
  const run = new QuestionRun(question, now ? { now } : {});
  const start = Math.max(0, Math.min(question.questStartStep ?? 0, run.steps.length - 1));
  while (run.stepIndex < start) {
    if (!run.autoSolve()) break;
    run.nextStep();
  }
  if (question.questMission === 'answer') clearSelections(run);
  run.history.clear();
  run.stepStartAnswer = structuredClone(run.answer);
  run.missionStartStep = run.stepIndex;
  return run;
}

function clearSelections(run) {
  if (run.answer.tree) run.answer.tree.selectedOutcomeNodeIds = [];
  if (run.answer.table && run.model) {
    for (const key of run.model.cellOrder) run.answer.table.cells[key].isSelected = false;
  }
}

/** ミッションで実際に解いたステップの結果（autoSolve したステップは含めない） */
export function missionStepResults(run) {
  return run.getStepResults().slice(run.missionStartStep ?? 0);
}

/** QuestionRun の、ミッションで実際に解いたステップの誤答回数・ヒントの回数 */
export function runCounters(run) {
  const steps = run.steps.slice(run.missionStartStep ?? 0);
  return {
    wrong: steps.reduce((n, s) => n + s.incorrectCount, 0),
    hints: steps.reduce((n, s) => n + s.hintLevel, 0),
    soft: steps.reduce((n, s) => n + s.softErrors.length, 0),
  };
}

// ------------------------------------------------------------------ ジャッジ・ジャッジ＆アンサー
export const JUDGE_STEPS = Object.freeze({ CHOOSE: 'choose', SOLVE: 'solve' });

/**
 * ジャッジミッション専用の短いヒント（段位認定にはヒントがないため）。正しい選択肢の記号は教えない。
 * 正しい整理方法（順番を区別するか・同じものをもう一度使えるか）を考えるきっかけだけを示す。
 */
export function judgeHints(rq) {
  const rule = RANK_RULES[rq.correctRule] ?? {};
  const base = rq.base ?? {};
  const labels = base.type === 'tree'
    ? (base.treeConfig?.levelLabels ?? [])
    : [base.tableConfig?.rowTitle, base.tableConfig?.columnTitle].filter(Boolean);
  const order = labels.length >= 2 ? `${labels[0]}と${labels[1]}` : '1回目と2回目';
  return [
    { text: 'ABとBAは違う場合として数えるのかな？ 問題文をよく読んで考えよう。' },
    { text: '同じものを2回使ってもよいか、問題文を確認しよう。' },
    { text: rule.orderMatters ? `${order}を区別して考えてみよう。` : '選んだものの順番を入れかえても、同じ場合になるかを考えてみよう。' },
  ];
}

/** STEP 2（もとめる）のヒント */
export function judgeSolveHints(rq) {
  if (rq.answer?.type === 'fraction') {
    return [
      { text: '確率は、条件に合う場合の数を、すべての場合の数で割って求めるよ。' },
      { text: '選んだ図で、すべての場合と条件に合う場合をそれぞれ数えよう（図をタップすると印を付けられるよ）。' },
      { text: '約分できるときは約分しよう。' },
    ];
  }
  return [
    { text: rq.base?.condition ? '条件に合う場合を、図の中から1つずつ数えよう。' : '図のいちばん右の結果（表のマス）を数えよう。' },
    { text: '図をタップすると印（メモ）を付けられるよ。数えもれ・重なりがないように確かめよう。' },
  ];
}

/**
 * ジャッジ・ジャッジ＆アンサーの1問の進行（時間・得点なし。段位認定の問題をそのまま使う）。
 * 判定は段位認定と同じ（選択肢の isCorrect、場合の数は整数の比較、確率は judgeProbability）。
 */
export class JudgeRun {
  constructor(rq, { withAnswer = false, now = Date.now } = {}) {
    this.question = rq;
    this.withAnswer = withAnswer;
    this.now = now;
    this.startedAt = now();
    this.completedAt = null;
    this.step = JUDGE_STEPS.CHOOSE;
    this.chosen = null;
    this.locked = false;
    this.steps = {
      choose: this.newStep(judgeHints(rq)),
      solve: withAnswer ? this.newStep(judgeSolveHints(rq)) : null,
    };
    this.wrongOptionIds = [];
    this.wrongInputs = [];
  }

  newStep(hints) {
    return {
      hints, hintLevel: 0, incorrectCount: 0, softErrors: [], firstTryCorrect: null, finalCorrect: false, status: STEP_STATUS.ANSWERING,
    };
  }

  get current() { return this.steps[this.step]; }

  get isComplete() { return this.completedAt !== null; }

  get isEditable() { return !this.locked && !this.isComplete; }

  revealNextHint() {
    const s = this.current;
    if (!this.isEditable || s.hintLevel >= s.hints.length) return false;
    s.hintLevel += 1;
    return true;
  }

  getVisibleHints() { return this.current.hints.slice(0, this.current.hintLevel); }

  /** STEP 1：図を選ぶ */
  choose(optionId) {
    if (!this.isEditable || this.step !== JUDGE_STEPS.CHOOSE) return null;
    const option = this.question.options.find((o) => o.id === optionId);
    if (!option) return null;
    const s = this.steps.choose;
    if (option.isCorrect) {
      s.status = STEP_STATUS.CORRECT;
      s.finalCorrect = true;
      if (s.firstTryCorrect === null) s.firstTryCorrect = true;
      this.chosen = option.id;
      if (this.withAnswer) this.step = JUDGE_STEPS.SOLVE;
      else this.completedAt = this.now();
      return { isCorrect: true, option, complete: this.isComplete };
    }
    s.status = STEP_STATUS.INCORRECT;
    s.incorrectCount += 1;
    s.firstTryCorrect = false;
    this.wrongOptionIds.push(option.id);
    return { isCorrect: false, option };
  }

  /** STEP 2 の入力が答え合わせできるか（未入力・分母0は答え合わせしない） */
  canSubmit(input) {
    if (this.question.answer.type === 'integer') return typeof input === 'string' && input !== '';
    return judgeProbability(input, this.question.answer).isInvalid !== true;
  }

  /** STEP 2：数・確率の答え合わせ。約分不足は isSoft（誤答に数えない） */
  submit(input) {
    if (!this.isEditable || this.step !== JUDGE_STEPS.SOLVE || !this.canSubmit(input)) return null;
    const s = this.steps.solve;
    const a = this.question.answer;
    let isCorrect;
    let errorType = null;
    if (a.type === 'integer') {
      isCorrect = Number(input) === a.value;
      if (!isCorrect) errorType = 'count-wrong';
    } else {
      const judged = judgeProbability(input, a);
      if (judged.isSoft) {
        s.softErrors.push({ type: 'not-reduced' });
        return { isCorrect: false, isSoft: true };
      }
      isCorrect = judged.isCorrect;
      if (!isCorrect) errorType = judged.errors[0]?.type ?? 'probability-wrong-value';
    }
    if (isCorrect) {
      s.status = STEP_STATUS.CORRECT;
      s.finalCorrect = true;
      if (s.firstTryCorrect === null) s.firstTryCorrect = true;
      this.completedAt = this.now();
      return { isCorrect: true, complete: true };
    }
    s.status = STEP_STATUS.INCORRECT;
    s.incorrectCount += 1;
    s.firstTryCorrect = false;
    this.wrongInputs.push({ input: typeof input === 'object' ? { ...input } : input, type: errorType });
    return { isCorrect: false, errorType };
  }

  counters() {
    const list = [this.steps.choose, this.steps.solve].filter(Boolean);
    return {
      wrong: list.reduce((n, s) => n + s.incorrectCount, 0),
      hints: list.reduce((n, s) => n + s.hintLevel, 0),
      soft: list.reduce((n, s) => n + s.softErrors.length, 0),
    };
  }

  buildResult() {
    const c = this.counters();
    const list = [this.steps.choose, this.steps.solve].filter(Boolean);
    const end = this.completedAt ?? this.now();
    return {
      questionId: this.question.id,
      isFirstTryCorrect: list.every((s) => s.firstTryCorrect === true),
      isFinalCorrect: list.every((s) => s.finalCorrect),
      usedSolution: false,
      hintCount: c.hints,
      incorrectCount: c.wrong,
      elapsedMs: end - this.startedAt,
      wrongOptionIds: this.wrongOptionIds.slice(),
      wrongInputs: this.wrongInputs.slice(),
    };
  }
}
