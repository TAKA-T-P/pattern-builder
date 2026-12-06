/**
 * 入試チャレンジ：演習のセッション（いまの演習の中だけで管理する。保存しない）。
 *
 * 大問ごとに小問の入力・判定・ヒント・解説の確認を記録する。
 *   学習モード：小問を順番に解く。前の小問に正解する（または解説を確認する）と次の小問に進める。
 *   実戦モード：小問を自由に行き来して入力し、大問ごとにまとめて答え合わせをする（その後は解き直せる）。
 *   後の小問の判定は、いつも正しい値（問題データの答え）で行う（前の小問の誤りを引き継がない）。
 *
 * 小問の結果の記号
 *   ◎ 初回の答え合わせで正解（ヒントの有無は別に数える）
 *   ○ 再挑戦で自力正解
 *   △ 解説を確認した（正解する前に解説を開いた、または最後まで正解しなかった）
 * 大問の記号：すべての小問が◎なら◎、△が1つでもあれば△、それ以外は○。
 * 「初回」＝未入力・入力不足ではない、最初の答え合わせ。
 */
let serial = 0;

export function createExamSession({ questions, settings, grade, seed = null, retryOf = null, developer = false, now = Date.now() }) {
  serial += 1;
  return {
    id: `exam-${now.toString(36)}-${serial}`,
    settings: { ...settings },
    mode: settings.mode,
    grade,
    seed,
    retryOf,
    developer,
    startedAt: now,
    finishedAt: null,
    index: 0,
    questions: questions.map((question) => ({
      question,
      partIndex: 0,
      checked: false, // 実戦モード：まとめて答え合わせをしたか
      parts: question.parts.map((part) => ({
        part,
        input: null,
        attempts: 0,
        firstVerdict: null,
        lastResult: null,
        solved: false,
        solvedAfterExplanation: false,
        explanationViewed: false,
        hintsUsed: 0,
        softErrors: 0,
        autoCalcCount: 0,
      })),
    })),
  };
}

export const currentQuestion = (s) => s.questions[s.index];
export const currentPart = (s) => {
  const q = currentQuestion(s);
  return q.parts[q.partIndex];
};
export const isLastQuestion = (s) => s.index >= s.questions.length - 1;

/** 小問が終わった（正解した、または解説を確認した） */
export const partDone = (p) => p.solved || p.explanationViewed;

/** 学習モードで、その小問に進めるか（前の小問がすべて終わっている） */
export function partUnlocked(s, qe, i) {
  if (s.mode === 'practice') return true;
  return qe.parts.slice(0, i).every(partDone);
}

export function setPartIndex(s, i) {
  const qe = currentQuestion(s);
  if (i < 0 || i >= qe.parts.length || !partUnlocked(s, qe, i)) return false;
  qe.partIndex = i;
  return true;
}

export function setInput(s, input, partIndex = currentQuestion(s).partIndex) {
  currentQuestion(s).parts[partIndex].input = input;
}

/** 判定の結果を記録する（status 'incomplete' は記録しない） */
export function recordResult(pe, result) {
  if (!result || result.status !== 'judged') return pe;
  pe.attempts += 1;
  pe.lastResult = result;
  if (result.soft) pe.softErrors += 1;
  if (pe.firstVerdict === null) pe.firstVerdict = pe.explanationViewed ? 'after-explanation' : result.verdict;
  if (result.correct && !pe.solved) {
    pe.solved = true;
    pe.solvedAfterExplanation = pe.explanationViewed;
  }
  return pe;
}

/** 学習モード：いまの小問の答え合わせを記録する */
export function recordJudgement(s, result) {
  return recordResult(currentPart(s), result);
}

/**
 * 実戦モード：大問のすべての小問をまとめて判定する
 * @param {function} judge (part, input) → 判定結果
 * @returns {object[]} 小問ごとの判定（未入力は { status: 'judged', verdict: 'incorrect', empty: true }）
 */
export function judgeAll(s, judge, isEmpty) {
  const qe = currentQuestion(s);
  const results = qe.parts.map((pe) => {
    if (isEmpty(pe.part, pe.input)) {
      return {
        status: 'judged', verdict: 'incorrect', correct: false, empty: true, message: '未入力',
      };
    }
    const r = judge(pe.part, pe.input);
    // 入力不足（分母がない など）は不正解として扱う（まとめて答え合わせのため）
    if (r.status !== 'judged') {
      return {
        status: 'judged', verdict: 'incorrect', correct: false, incompleteInput: true, message: r.message,
      };
    }
    return r;
  });
  qe.parts.forEach((pe, i) => recordResult(pe, results[i]));
  qe.checked = true;
  return results;
}

export function recordHint(s, partIndex = currentQuestion(s).partIndex) {
  currentQuestion(s).parts[partIndex].hintsUsed += 1;
}
export function recordAutoCalc(s) { currentPart(s).autoCalcCount += 1; }
export function recordExplanation(s, partIndex = currentQuestion(s).partIndex) {
  const pe = currentQuestion(s).parts[partIndex];
  if (!pe.solved) pe.explanationViewed = true;
}

/** 大問が終わった（学習モード：すべての小問が終わった。実戦モード：答え合わせをした） */
export function questionDone(s, qe = currentQuestion(s)) {
  return s.mode === 'practice' ? qe.checked : qe.parts.every(partDone);
}

export function advance(s) {
  if (!isLastQuestion(s)) s.index += 1;
  return currentQuestion(s);
}

export function partMark(pe) {
  if (pe.solved && !pe.solvedAfterExplanation && pe.firstVerdict === 'correct') return '◎';
  if (pe.solved && !pe.solvedAfterExplanation) return '○';
  return '△';
}

export function questionMark(qe) {
  const marks = qe.parts.map(partMark);
  if (marks.every((m) => m === '◎')) return '◎';
  if (marks.includes('△')) return '△';
  return '○';
}

export function finishSession(s, now = Date.now()) {
  if (!s.finishedAt) s.finishedAt = now;
  return s;
}

/** 結果画面の集計 */
export function summarize(s) {
  const parts = s.questions.flatMap((qe) => qe.parts);
  const firstCorrect = parts.filter((p) => p.firstVerdict === 'correct').length;
  return {
    questionCount: s.questions.length,
    partCount: parts.length,
    firstCorrect,
    firstCorrectRate: parts.length ? Math.round((firstCorrect / parts.length) * 100) : 0,
    selfSolved: parts.filter((p) => p.solved && !p.solvedAfterExplanation).length,
    explanationViewed: parts.filter((p) => p.explanationViewed).length,
    hintQuestions: s.questions.filter((qe) => qe.parts.some((p) => p.hintsUsed > 0)).length,
    hintParts: parts.filter((p) => p.hintsUsed > 0).length,
    elapsedMs: (s.finishedAt ?? Date.now()) - s.startedAt,
    marks: s.questions.map((qe) => ({ id: qe.question.id, mark: questionMark(qe), parts: qe.parts.map(partMark) })),
  };
}

/** 間違えた問題（◎でない大問）。解き直しは大問ごと */
export function retryTargets(s) {
  return s.questions.filter((qe) => questionMark(qe) !== '◎').map((qe) => qe.question);
}

export const sessionQuestionIds = (s) => s.questions.map((qe) => qe.question.id);
