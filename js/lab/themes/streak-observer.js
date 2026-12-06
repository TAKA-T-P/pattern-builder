/**
 * 確率実験室：テーマ実験 THEME 02 の追加集計（Ver. 0.8.2）。
 * 「直前の length 回がすべて value だった試行」の回数と、その試行で value が出た回数・それ以外が出た回数を数える。
 *
 * - 実際の各試行を処理するときに数える（LabSession.addObserver。基本結果ごとの度数からは出現の順序を復元できないため）
 * - 直前の結果は「いま value が何回続いているか」だけを持つ（すべての結果は保存しない）
 * - 一括実験の途中・実験ボタンの押下をまたいでも続けて数える。履歴の再生では呼ばれないので増えない
 * - 乱数は使わない（実験結果・試行の順序を変えない）。リセットで0に戻す
 * 例：表・表・表・表・裏 → 直前3回が表だった試行は2回（4回目：表、5回目：裏）
 */
export function createStreakObserver({ value, length }) {
  const ob = {
    value,
    length,
    run: 0,
    eligible: 0,
    same: 0,
    other: 0,
    onOutcome(values) {
      const v = values[0];
      if (ob.run >= length) {
        ob.eligible += 1;
        if (v === value) ob.same += 1;
        else ob.other += 1;
      }
      ob.run = v === value ? ob.run + 1 : 0;
    },
    reset() {
      ob.run = 0;
      ob.eligible = 0;
      ob.same = 0;
      ob.other = 0;
    },
    /** 集計（該当する試行が0回なら割合は null。画面では「―」） */
    stats() {
      return {
        eligible: ob.eligible,
        same: ob.same,
        other: ob.other,
        sameRatio: ob.eligible ? ob.same / ob.eligible : null,
        otherRatio: ob.eligible ? ob.other / ob.eligible : null,
        currentRun: ob.run,
      };
    },
  };
  return ob;
}
