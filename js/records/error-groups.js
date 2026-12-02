/**
 * 誤りの種類の分類（学習記録の「気をつけたいポイント」用）。
 * 正誤判定が返す内部のエラーID（answer-validator.js・probability.js・game-manager.js）を、
 * 生徒向けの大分類にまとめる。内部のエラーIDは画面に出さない。
 *
 * 同じエラーIDでも、ステップによって意味が変わるもの（「足りない」：樹形図を作るときは数え忘れ、
 * 条件に合う場合を選ぶときは条件の判定）は、ステップの種類も見て分類する。
 * 未分類のエラーIDは 'other' にする（画面は止めない）。
 */
import { STEP_TYPES } from '../config.js';

/** 大分類（表示順）。lessons は関連するレッスン（おすすめ復習で使う） */
export const ERROR_GROUPS = Object.freeze({
  missing: { label: '数え忘れ', advice: 'すべての場合をもれなく調べよう。', lessons: ['lesson-04'] },
  duplicate: { label: '同じ場合を2回数えている', advice: '同じ場合が2回出てきていないか見直そう。', lessons: ['lesson-04'] },
  'invalid-outcome': { label: '存在しない場合を数えている', advice: '同じものを2回使っていないか、使えない数字がないか確かめよう。', lessons: ['lesson-04', 'lesson-06'] },
  incomplete: { label: '枝が途中で終わっている', advice: '樹形図の枝を最後まで作ろう。', lessons: ['lesson-02'] },
  arrangement: { label: '組み合わせの順番に注意', advice: '順番を区別するかどうか、整理のしかたを確かめよう。', lessons: ['lesson-05'] },
  'table-value': { label: '表のマスの内容', advice: '行と列の見出しから、マスに入るものを確かめよう。', lessons: ['lesson-03'] },
  condition: { label: '条件に合うものの選び方', advice: '問題の条件をもう一度読んで、合うものだけを選ぼう。', lessons: ['lesson-06'] },
  count: { label: '数えた結果の数', advice: '選んだ結果やマスを、もう一度数え直そう。', lessons: ['lesson-01'] },
  'fraction-reversed': { label: '分母と分子が逆になっている', advice: '分母はすべての場合の数、分子は条件に合う場合の数だよ。', lessons: ['lesson-07'] },
  'probability-value': { label: '確率の値をもう一度確認', advice: 'すべての場合の数と、条件に合う場合の数を確かめよう。', lessons: ['lesson-08'] },
  'probability-range': { label: '確率は0以上1以下', advice: '確率が1より大きくなることはないよ。', lessons: ['lesson-11'] },
  'not-reduced': { label: '最後の約分を忘れている', advice: '確率の計算はできています。最後の約分にも注意しよう！', lessons: ['lesson-08'], soft: true },
  'complement-condition': { label: '反対の場合の考え方', advice: '「少なくとも」の反対は「1回も〜ない」だよ。', lessons: ['lesson-12'] },
  'complement-calculation': { label: '1から反対の場合の確率を引く', advice: '求めたい確率 ＝ 1 − 反対の場合の確率 だよ。', lessons: ['lesson-12'] },
  other: { label: 'その他の誤り', advice: '解説で考え方を確かめよう。', lessons: [] },
});

const SELECT_STEPS = [STEP_TYPES.SELECT_OUTCOMES, STEP_TYPES.SELECT_CELLS];

/** エラーIDごとの分類（ステップによらないもの） */
const FIXED = {
  'duplicate-outcome': 'duplicate',
  'duplicate-sibling': 'duplicate',
  'duplicate-combination': 'duplicate',
  'duplicate-cell': 'duplicate',
  'invalid-reuse': 'invalid-outcome',
  'invalid-position': 'invalid-outcome',
  'invalid-cell': 'invalid-outcome',
  'incomplete-path': 'incomplete',
  'blank-node': 'incomplete',
  'invalid-structure': 'incomplete',
  'order-violation': 'arrangement',
  'outside-area': 'arrangement',
  'wrong-value': 'table-value',
  'blank-cell': 'table-value',
  'wrong-count': 'count',
  'blank-count': 'count',
  'probability-reversed': 'fraction-reversed',
  'probability-wrong-value': 'probability-value',
  'probability-out-of-range': 'probability-range',
  'not-reduced': 'not-reduced',
  'complement-wrong-choice': 'complement-condition',
  'complement-not-subtracted': 'complement-calculation',
};

/** 分母が0など、答え合わせの前に止める入力（誤答に数えない）は分類しない */
export const IGNORED_ERRORS = Object.freeze(['invalid-fraction']);

/**
 * @param {string} errorType 内部のエラーID
 * @param {string} stepType ステップの種類
 * @returns {string|null} 大分類（集計しないものは null）
 */
export function classifyError(errorType, stepType) {
  if (IGNORED_ERRORS.includes(errorType)) return null;
  if (FIXED[errorType]) return FIXED[errorType];
  if (['missing-outcome', 'missing-cell', 'extra-outcome', 'extra-cell'].includes(errorType)) {
    if (SELECT_STEPS.includes(stepType)) return 'condition';
    return errorType.startsWith('missing') ? 'missing' : 'invalid-outcome';
  }
  return 'other';
}
