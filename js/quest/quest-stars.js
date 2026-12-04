/**
 * スターの判定（DOM に依存しない）。
 *   ★★★：通常の誤答0回・ヒントなしでクリア
 *   ★★☆：通常の誤答1回・ヒントなしでクリア
 *   ★☆☆：それ以外のクリア（誤答2回以上、またはヒントを1回以上使った）
 *   ☆☆☆：失敗・途中終了
 * 残りのハートではなく、誤答の回数・ヒントの有無・クリアしたかで決める（初期HPが違うステージにも使える）。
 * 約分不足は誤答に数えない（呼び出し側で wrongCount に入れない）。
 */
import { STAR_RULES } from './quest-config.js';

export function computeStars({ cleared, wrongCount = 0, hintCount = 0 }) {
  if (!cleared) return 0;
  if (hintCount > 0) return 1;
  if (wrongCount <= STAR_RULES.threeStarsMaxWrong) return 3;
  if (wrongCount <= STAR_RULES.twoStarsMaxWrong) return 2;
  return 1;
}

/** 最高スター数の更新（下がらない） */
export function mergeBestStars(saved, earned) {
  return Math.max(Number(saved) || 0, Number(earned) || 0);
}

/** 今回のプレイで獲得できる最大のスター（プレイ中の表示用：ヒントを使うと★1まで） */
export function maxStarsNow({ wrongCount = 0, hintCount = 0 }) {
  return computeStars({ cleared: true, wrongCount, hintCount });
}

/** ★の表示（例：3 → ★★★、1 → ★☆☆） */
export function starText(n, max = STAR_RULES.max) {
  const k = Math.max(0, Math.min(max, n));
  return '★'.repeat(k) + '☆'.repeat(max - k);
}
