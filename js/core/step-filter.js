/**
 * 出題するときに取り除くステップ（Ver. 0.7.5）
 *
 * 表の「数えるマスを選ぶ」ステップ（mark-valid-cells。「並べ方を表すマスをすべてタップして選ぼう」など、
 * すべての場合のマスをタップするだけのステップ）は、トレーニング・パーフェクトチャレンジ・復習・パターン・クエストでは出さない。
 * 問題データ・生成処理はそのまま（レッスンの操作体験・開発者確認画面では元のステップを使う）。
 *
 * 次の「かぞえる」ステップのヒントにある「選んだマスの数を数えよう。」は、マスを選ばなくなるので、
 * 取り除いたステップのヒント（×のマスは使わない・AB と BA は同じ など）を「数える」言い方にして入れ替える。
 */
import { STEP_TYPES } from '../config.js';

const MAX_HINTS = 3;
const SELECTED_HINT = /選んだ(マス|結果)/;

/** 「選ぶ」の言い方を「数える」に直す（マスを選ばずに数えるので） */
function toCountWording(text) {
  return text
    .replace(/選ぼう/g, '数えよう')
    .replace(/選べないよ/g, '数えないよ')
    .replace(/選ばないよ/g, '数えないよ');
}

/**
 * mark-valid-cells を取り除いた問題（浅い複製）。取り除くステップがなければ元の問題をそのまま返す。
 * 取り除いたときは markCellsSkipped: true を付ける（解説で、数える場合のマスを示すため）。
 */
export function withoutMarkCellsStep(question) {
  const steps = question?.steps ?? [];
  if (!steps.some((s) => s.type === STEP_TYPES.MARK_VALID_CELLS)) return question;
  const out = [];
  let pendingHints = null;
  for (const step of steps) {
    if (step.type === STEP_TYPES.MARK_VALID_CELLS) {
      pendingHints = (step.hints ?? []).map((hint) => ({ ...hint, text: toCountWording(hint.text ?? '') }));
      continue;
    }
    if (pendingHints && step.type === STEP_TYPES.COUNT_OUTCOMES) {
      const own = (step.hints ?? []).filter((hint) => !SELECTED_HINT.test(hint.text ?? ''));
      // 取り除いたステップのヒントを先に（どのマスを数えるか）、続けて数え方のヒント
      const hints = [...pendingHints.slice(0, MAX_HINTS - Math.min(own.length, 1)), ...own].slice(0, MAX_HINTS);
      out.push({ ...step, hints });
    } else {
      out.push(step);
    }
    pendingHints = null;
  }
  return { ...question, steps: out, markCellsSkipped: true };
}
