/**
 * 段位認定に使うテンプレートの登録（認定コース × 出題レベル）。
 *
 * 既存の自動生成テンプレートで通常の問題を作り、rank-options.js で 3 択に変換できたものだけを出題する。
 * ここには「3択が成立することを確かめたテンプレート・出題形式・既存の難易度」だけを登録している
 * （メニュー・1回だけ取り出す／投げる・2台の違うルーレットなど、順番や再使用を変えても図が変わらない題材は対象外）。
 *
 * レベルごとの図の大きさの上限（LEVEL_LIMITS）：樹形図は選択肢の結果の数、表は行・列の数。
 * レベルが上がっても図が必要以上に大きくならないよう、上位レベルでは主に条件の難しさで難易度を上げる。
 */

/** レベルごとの図の上限（樹形図の結果の数・表の1辺の数） */
export const LEVEL_LIMITS = Object.freeze({
  1: Object.freeze({ tree: 9, side: 3 }),
  2: Object.freeze({ tree: 16, side: 4 }),
  3: Object.freeze({ tree: 20, side: 6 }),
  4: Object.freeze({ tree: 27, side: 6 }),
  5: Object.freeze({ tree: 27, side: 6 }),
  6: Object.freeze({ tree: 27, side: 6 }),
});

const e = (templateId, types, note = '') => Object.freeze({ templateId, types: Object.freeze(types), note });

/**
 * コース → レベル → 出題候補。types は { 出題形式: [既存の難易度] }。
 * 同じテンプレートでも、既存の難易度によって条件の有無・題材の数が変わる。
 */
export const RANK_TEMPLATE_TABLE = Object.freeze({
  counting: Object.freeze({
    1: [
      e('permutation-partial', { tree: [1], table: [1] }, '3枚から2枚を並べる'),
      e('number-two-digit', { tree: [1], table: [1] }, '3枚の数字カードで2けたの整数'),
      e('people-roles', { tree: [1], table: [1] }, '3人から役割の違う2人'),
      e('combination-choose-two', { tree: [1], table: [1] }, '3人（3種類）から2つを選ぶ'),
      e('match-round-robin', { table: [1] }, '3チームの総当たり'),
    ],
    2: [
      e('permutation-partial', { tree: [2], table: [2] }, '4枚から2枚を並べる'),
      e('people-roles', { table: [2] }, '4人から役割の違う2人'),
      e('people-lineup', { table: [2] }),
      e('people-condition', { tree: [2], table: [2] }),
      e('permutation-condition', { tree: [2], table: [2] }),
      e('combination-choose-two', { tree: [1], table: [1, 2] }, '4人から2人を選ぶ'),
      e('match-round-robin', { table: [1, 2] }),
    ],
    3: [
      e('number-two-digit', { tree: [2, 3], table: [2, 3] }, '0を含む・4〜5枚の数字カード'),
      e('number-even', { tree: [2], table: [2] }),
      e('number-odd', { tree: [2], table: [2] }),
      e('number-magnitude', { tree: [2], table: [2] }),
      e('combination-choose-two', { tree: [2], table: [2] }, '5人から2人を選ぶ'),
      e('combination-include', { tree: [2], table: [2] }),
      e('combination-exclude', { tree: [2], table: [2] }),
      e('match-round-robin', { table: [2, 3] }),
    ],
    4: [
      e('number-three-digit', { tree: [1, 2] }, '3けたの整数'),
      e('permutation-all', { tree: [1, 2, 3] }, '3枚すべてを並べる'),
      e('people-relay', { tree: [1] }, '3人の走る順番'),
      e('combination-choose-three', { tree: [2] }, '3つを選ぶ組み合わせ'),
      e('people-lineup', { tree: [2] }),
      e('number-multiple', { tree: [2], table: [2] }),
      e('number-digit-position', { tree: [2], table: [2] }),
      e('combination-choose-two', { table: [3] }, '6種類から2つ'),
    ],
    5: [
      e('number-multiple', { tree: [3], table: [3] }, '倍数'),
      e('number-digit-position', { tree: [3], table: [3] }, '位置の条件'),
      e('number-even', { tree: [3], table: [3] }),
      e('number-odd', { tree: [3], table: [3] }),
      e('permutation-condition', { tree: [3], table: [3] }),
      e('people-condition', { tree: [3], table: [3] }),
      e('match-include', { table: [3] }),
      e('match-exclude', { table: [3] }),
      e('combination-include', { table: [3] }),
      e('combination-exclude', { table: [3] }),
    ],
    6: [
      e('number-three-digit', { tree: [3] }, '0を含む3けたの整数'),
      e('number-compound', { tree: [3], table: [3] }, '複数の条件'),
      e('number-magnitude', { tree: [3], table: [3] }),
      e('people-relay', { tree: [2, 3] }),
      e('people-lineup', { tree: [3], table: [3] }),
      e('people-roles', { tree: [2, 3], table: [3] }),
      e('permutation-partial', { tree: [3], table: [3] }),
      e('permutation-condition', { tree: [3], table: [3] }),
    ],
  }),
  probability: Object.freeze({
    1: [
      e('coin-exact-count', { tree: [1], table: [1] }, 'コイン2回'),
      e('coin-position', { tree: [1], table: [1] }, 'コイン2回'),
      e('ball-without-replacement', { tree: [1], table: [1] }, '3個の玉から戻さず2個'),
      e('ball-with-replacement', { tree: [1], table: [1] }, '3個の玉から戻して2回'),
    ],
    2: [
      e('janken-win-lose', { tree: [1, 2], table: [1, 2] }, '2人のじゃんけん'),
      e('janken-draw', { tree: [1, 2], table: [1, 2] }),
      e('janken-condition', { tree: [1, 2], table: [1, 2] }),
      e('lottery-multiple', { tree: [1], table: [1] }, 'くじを2本'),
      e('ball-without-replacement', { tree: [2], table: [2] }),
      e('ball-with-replacement', { tree: [2], table: [2] }),
      e('permutation-probability', { tree: [1], table: [1] }),
      e('people-probability', { tree: [1], table: [1] }),
    ],
    3: [
      e('dice-sum', { table: [1, 2] }, 'サイコロ2個の和'),
      e('dice-difference', { table: [1, 2] }, 'サイコロ2個の差'),
      e('dice-same', { table: [1, 2] }),
      e('ball-without-replacement', { tree: [3], table: [3] }, '戻さない'),
      e('ball-with-replacement', { tree: [3], table: [3] }, '戻す'),
      e('lottery-exact-count', { tree: [1, 2], table: [1, 2] }),
      e('roulette-color-pair', { tree: [2], table: [2] }),
      e('ball-simultaneous', { tree: [1, 2], table: [2] }),
    ],
    4: [
      e('coin-exact-count', { tree: [2], table: [2] }, 'コイン2回（3回は3択が成立しないため除外）'),
      e('coin-all-same', { tree: [2], table: [2] }),
      e('dice-product', { table: [1, 2] }),
      e('dice-max-min', { table: [2] }),
      e('number-probability', { tree: [1, 2], table: [1, 2] }, '約分が必要な確率'),
      e('combination-probability', { tree: [1, 2], table: [1, 2] }),
      e('ball-color-count', { tree: [2], table: [2] }),
      e('people-probability', { tree: [2], table: [2] }),
    ],
    5: [
      e('janken-three-draw', { tree: [2, 3] }, '3人のじゃんけん'),
      e('janken-three-win-lose', { tree: [2, 3] }),
      e('dice-prime-square', { table: [2, 3] }),
      e('dice-compound', { table: [2] }),
      e('lottery-at-least', { tree: [2], table: [2] }),
      e('ball-same-different', { tree: [2, 3], table: [2, 3] }),
      e('ball-color-count', { tree: [3], table: [3] }),
      e('coin-at-least', { table: [2] }),
    ],
    6: [
      e('complement-coin', { tree: [2, 3], table: [2, 3] }, '反対の場合'),
      e('complement-dice', { table: [2, 3] }),
      e('complement-ball', { tree: [2, 3], table: [2, 3] }),
      e('complement-lottery', { tree: [2, 3], table: [2, 3] }),
      e('complement-roulette', { tree: [2, 3], table: [2, 3] }),
      e('dice-compound', { table: [3] }),
      e('janken-three-specific', { tree: [3] }),
      e('janken-three-compound', { tree: [3] }),
      e('janken-three-winner-count', { tree: [3] }),
      e('coin-compound', { table: [3] }),
    ],
  }),
});

/** コース・レベルの出題候補（レベルは 1〜6） */
export function rankEntries(course, level) {
  return RANK_TEMPLATE_TABLE[course]?.[level] ?? [];
}

/** テンプレートごとの対応（開発者確認画面の一覧用）：コース・レベル・形式・既存の難易度 */
export function rankTemplateSummary() {
  const map = new Map();
  for (const [course, levels] of Object.entries(RANK_TEMPLATE_TABLE)) {
    for (const [level, entries] of Object.entries(levels)) {
      for (const entry of entries) {
        const key = `${course}|${entry.templateId}`;
        const row = map.get(key) ?? {
          course, templateId: entry.templateId, levels: [], types: {}, notes: [],
        };
        row.levels.push(Number(level));
        for (const [type, diffs] of Object.entries(entry.types)) {
          row.types[type] = [...new Set([...(row.types[type] ?? []), ...diffs])].sort();
        }
        if (entry.note) row.notes.push(entry.note);
        map.set(key, row);
      }
    }
  }
  return [...map.values()];
}
