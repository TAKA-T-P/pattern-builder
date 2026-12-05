/**
 * エンディング演出（Ver. 0.7.6）の定義・条件・記録（DOM には依存しない）。
 *
 * 3種類のエンディング
 *   - quest-chapter1：パターン・クエストの WORLD 04 を攻略（20秒。21世紀の幕開け。モンスター No.001〜020）
 *   - quest-all：パターン・クエストの WORLD 10 を攻略（100秒。料理の達人。モンスター No.001〜050）
 *   - challenge：パーフェクトチャレンジのいずれかのコースで最高の称号に到達（20秒。21世紀の幕開け。10種類の称号）
 * 最後に「製作　T.TAKEMOTO / KEC Glows」を表示するのは共通。
 *
 * 条件を満たして初めてのときは自動で流し、見たエンディングは保存データの endings に日時を記録する
 * （{ [エンディングID]: 初めて見た日時 }）。一度でも見ると、タイトル画面の👑から見返せる。
 * 「学習記録を削除」で消え、「設定を初期化」では残る。引継ぎコードに含める。
 */

export const ENDING_CREDIT = '製作　T.TAKEMOTO / KEC Glows';

export const ENDING_AUDIO = Object.freeze({
  short: 'assets/audio/ending-short.mp3', // 21世紀の幕開け（20秒バージョン）
  long: 'assets/audio/ending-long.mp3', // 料理の達人（100秒バージョン）
});

export const ENDINGS = Object.freeze([
  Object.freeze({
    id: 'quest-chapter1',
    kind: 'quest',
    seconds: 20,
    audio: ENDING_AUDIO.short,
    icon: '🗺️',
    label: 'パターン・クエスト 場合の数編',
    condition: 'WORLD 04 を攻略する',
    heading: 'CHAPTER 1 CLEAR!',
    subheading: '場合の数編　攻略おめでとう！',
    worldNumber: 4,
    monsterRange: [1, 20],
  }),
  Object.freeze({
    id: 'quest-all',
    kind: 'quest',
    seconds: 100,
    audio: ENDING_AUDIO.long,
    icon: '🏛️',
    label: 'パターン・クエスト 全ワールド',
    condition: 'WORLD 10 を攻略する',
    heading: 'ALL WORLD CLEAR!',
    subheading: '全ワールド　攻略おめでとう！',
    worldNumber: 10,
    monsterRange: [1, 50],
  }),
  Object.freeze({
    id: 'challenge',
    kind: 'challenge',
    seconds: 20,
    audio: ENDING_AUDIO.short,
    icon: '🌟',
    label: 'パーフェクトチャレンジ 最高称号',
    condition: 'いずれかのコースで最高の称号を獲得する',
    heading: 'PERFECT CHALLENGE',
    subheading: '最高の称号　獲得おめでとう！',
  }),
]);

export const ENDING_IDS = Object.freeze(ENDINGS.map((e) => e.id));

export function findEnding(id) {
  return ENDINGS.find((e) => e.id === id) ?? null;
}

/** 攻略したワールドの番号から、流すエンディング（WORLD 04 → quest-chapter1、WORLD 10 → quest-all） */
export function endingForWorld(worldNumber) {
  return ENDINGS.find((e) => e.kind === 'quest' && e.worldNumber === worldNumber) ?? null;
}

/** 見たエンディング（ENDINGS の順） */
export function seenEndings(data) {
  const seen = data?.endings ?? {};
  return ENDINGS.filter((e) => typeof seen[e.id] === 'string');
}

export function isEndingSeen(data, id) {
  return typeof data?.endings?.[id] === 'string';
}

/** 見たことを記録する（初めて見た日時だけを残す）。記録を変えたら true */
export function markEndingSeen(draft, id, now = new Date()) {
  if (!ENDING_IDS.includes(id)) return false;
  if (draft.endings === null || typeof draft.endings !== 'object' || Array.isArray(draft.endings)) draft.endings = {};
  if (typeof draft.endings[id] === 'string') return false;
  draft.endings[id] = new Date(now).toISOString();
  return true;
}

/** いずれかのコースの記録が最高の称号の条件を満たしているか（titles は条件の低い順） */
export function hasTopChallengeTitle(challengeRecords, titles) {
  const top = titles?.at?.(-1);
  if (!top) return false;
  return Object.values(challengeRecords ?? {}).some((r) => (r?.perfectCount ?? 0) >= top.perfects && (r?.starCount ?? 0) >= top.stars);
}

/** 古い保存データ（Ver. 0.7.5 以前）には endings が無いので補う。壊れた値は取り除く */
export function migrateEndings(data) {
  const src = data.endings;
  const out = {};
  if (src && typeof src === 'object' && !Array.isArray(src)) {
    for (const [k, v] of Object.entries(src)) {
      // 未知のID（新しいバージョンのエンディング）は消さずに残す
      if (typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v))) out[k] = v;
    }
  }
  data.endings = out;
  return data;
}

export function validateEndings(endings, errors) {
  if (endings === undefined || endings === null) return;
  if (typeof endings !== 'object' || Array.isArray(endings) || Object.keys(endings).length > 50) {
    errors.push('endings が不正です');
    return;
  }
  for (const [k, v] of Object.entries(endings)) {
    if (k.length > 60 || typeof v !== 'string' || v.length > 40 || Number.isNaN(Date.parse(v))) {
      errors.push(`エンディングの記録 ${k.slice(0, 60)} が不正です`);
      return;
    }
  }
}

/**
 * スクロールに並べる項目。
 * quest：モンスター（図鑑番号の範囲）と、登場するステージ・ワールド（背景の切り替えに使う）
 * challenge：称号（条件の低い順）
 */
export function endingItems(ending, { catalog = null, titles = [] } = {}) {
  if (ending.kind === 'quest') {
    if (!catalog) return [];
    const [from, to] = ending.monsterRange;
    return catalog.enemies
      .filter((e) => e.number >= from && e.number <= to)
      .slice()
      .sort((a, b) => a.number - b.number)
      .map((enemy) => {
        const stage = catalog.stages.find((s) => s.enemyId === enemy.id) ?? null;
        const world = catalog.world?.(stage?.worldId ?? enemy.worldId) ?? null;
        return {
          kind: 'monster',
          key: enemy.id,
          number: enemy.number,
          icon: enemy.icon,
          image: enemy.image ?? null,
          name: enemy.name,
          isBoss: Boolean(stage?.isBoss ?? enemy.isBoss),
          worldId: world?.id ?? enemy.worldId,
          worldNumber: world?.number ?? 0,
          worldName: world?.name ?? '',
          worldIcon: world?.icon ?? '',
          stageNumber: stage?.isBoss ? 5 : (stage?.number ?? 1),
          stageId: stage?.id ?? null,
          stageName: stage?.name ?? '',
        };
      });
  }
  return titles.map((t, i) => ({
    kind: 'title',
    key: t.id,
    number: i + 1,
    icon: t.icon,
    name: t.name,
    perfects: t.perfects,
    stars: t.stars ?? 0,
  }));
}

/**
 * 演出の時間配分（秒）。スクロールが終わったあとに製作の表示を出し、最後に暗くして終わる。
 * 音楽は最後の fadeOut 秒で小さくする。
 */
export function endingTimeline(seconds) {
  const credit = seconds >= 60 ? 9 : 5;
  const fadeOut = seconds >= 60 ? 4 : 2.5;
  return {
    total: seconds,
    scrollEnd: seconds - credit,
    creditAt: seconds - credit + 0.3,
    fadeOutAt: seconds - fadeOut,
    fadeOut,
  };
}
