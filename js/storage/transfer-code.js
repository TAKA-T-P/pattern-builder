/**
 * 引継ぎコード：学習記録を別の端末・ブラウザへ移すための文字列（外部サーバーは使わない）。
 *
 * 形式：PB2.<圧縮の印>.<データ>.<チェックサム>
 *   PB2        … PATTERN BUILDER の引継ぎコードの形式バージョン2（PB1 も読み込める）
 *   圧縮の印    … z：gzip で圧縮（CompressionStream）／ n：圧縮なし（圧縮が使えないブラウザ）
 *   データ      … 引継ぎ用に要約した保存データ（compactSaveData）の JSON（空白なし・UTF-8）を、圧縮してから Base64URL にしたもの
 *   チェックサム … JSON の CRC32（16進8桁）。コードの一部が欠けたり変わったりしたことを見つけるためのもの
 * 圧縮・Base64URL は暗号化ではない（中身は読める）。チェックサムも改ざん防止や本人確認にはならない。
 *
 * PB2 では、コードを短くするため、次のものを入れない（読み込むときに初期値で補う。expandCompactData）。
 *   - 日時（各記録の最初・最後に〜した日時、作成日時）、profileId、revision。最終更新（updatedAt）は確認画面に出すので入れる
 *     （見たエンディング・認定された段位は ID だけ入れ、日時はコードの最終更新で補う）
 *   - 学習履歴（recentSessions）、集計済みID（processedIds）、進行中のチャレンジ・段位認定・クエスト
 *   - 最近の問題（recentQuestions）は「最近の成長」に使う分だけ（学年ごとに正解率の対象の直近20問・学年／学習モード／初回正解）
 *   - 日別の記録（daily）は直近30日だけ（学習時間 elapsedMs は除く）。学習した日（studyDays）は日数だけ
 *   - 画面に出ない内訳（段位認定の誤答の回数・クエストの未完了・誤答・ヒントの累計・最少誤答数、敵の遭遇回数、レッスンの最後の結果）
 *
 * 読み込みでは、文字数・展開後の大きさに上限を設け、展開しすぎない。形式・バージョン・内容（数値の範囲・矛盾）を
 * すべて確かめてから、確認画面に進む（ここでは保存データを変更しない）。
 */
import { MASTERY, SAVE_LIMITS } from '../config.js';
import { ANALYSIS_MODES, studyDayCount } from '../records/statistics.js';
import { createDefaultSaveData, migrateSaveData, validateSaveData } from './save-schema.js';

export const CODE_PREFIX = 'PB';
export const CODE_VERSION = 2;

export class TransferCodeError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const MESSAGES = {
  empty: '引継ぎコードを入力してください。',
  'too-long': '引継ぎコードが長すぎます。正しいコードか確かめてください。',
  'not-pb': 'パターン・ビルダーの引継ぎコードではありません。',
  'unsupported-version': 'このコードは新しいバージョンのアプリで作られたため、読み込めません。アプリを最新にしてから試してください。',
  broken: '引継ぎコードが途中で切れているか、まちがっています。コードをすべてコピーできているか確かめてください。',
  'no-decompress': 'このブラウザでは、圧縮された引継ぎコードを読み込めません。別のブラウザで試してください。',
  'too-large': '引継ぎコードの中身が大きすぎるため、読み込めません。',
  invalid: '引継ぎコードの中身が正しくないため、読み込めません。',
};

const fail = (code) => new TransferCodeError(code, MESSAGES[code]);

// ---------------------------------------------------------------- 部品
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return ((c ^ 0xFFFFFFFF) >>> 0).toString(16).padStart(8, '0');
}

export function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text) {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) throw fail('broken');
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  let bin;
  try {
    bin = atob(b64);
  } catch {
    throw fail('broken');
  }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export function canCompress() {
  return typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
}

async function gzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** 展開する（maxBytes を超えたら途中でやめる） */
async function gunzip(bytes, maxBytes) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxBytes) {
        await reader.cancel();
        throw fail('too-large');
      }
      chunks.push(value);
    }
  } catch (e) {
    if (e instanceof TransferCodeError) throw e;
    throw fail('broken');
  }
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

/** PB1 の引継ぎに入れる内容（進行中のチャレンジ・段位認定・クエスト、集計済みIDは入れない） */
export function exportableData(data) {
  const out = structuredClone(data);
  out.activeChallenge = null;
  out.activeRank = null;
  out.activeQuest = null;
  out.processedIds = [];
  return out;
}

/** PB2 で日付を運ぶ日別の記録の日数 */
export const COMPACT_DAILY_DAYS = 30;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const omit = (obj, keys) => {
  const out = { ...obj };
  for (const k of keys) delete out[k];
  return out;
};
const mapValues = (obj, fn) => (isObj(obj) ? Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, isObj(v) ? fn(v) : v])) : obj);
const CHALLENGE_DROP = ['lastPlayedAt', 'lastPerfectAt'];
const LESSON_DROP = ['lastResult', 'firstCompletedAt', 'firstClearedAt', 'lastCompletedAt'];
const RANK_DROP = ['firstPlayedAt', 'lastPlayedAt', 'bestRecordAt',
  'totalWrongChoices', 'totalWrongAnswers', 'totalPasses', 'totalSoftErrors', 'totalTimeouts', 'totalQuestions'];
const STAGE_DROP = ['firstClearedAt', 'lastClearedAt', 'bestStarsAt', 'lastPlayedAt',
  'bestWrongCount', 'totalIncomplete', 'totalWrongCount', 'totalHintCount'];
const ENEMY_DROP = ['firstEncounteredAt', 'firstDefeatedAt', 'lastDefeatedAt', 'encounters'];

/** 「最近の成長」に使う最近の問題（学年ごとに、正解率の対象の直近 growthWindow × 2 問。学年・学習モード・初回正解だけ） */
function compactRecentQuestions(list) {
  const keep = MASTERY.growthWindow * 2;
  const counts = new Map();
  const out = [];
  for (let i = (Array.isArray(list) ? list.length : 0) - 1; i >= 0; i -= 1) {
    const r = list[i];
    if (!isObj(r) || !ANALYSIS_MODES.includes(r.playMode)) continue;
    const n = counts.get(r.grade) ?? 0;
    if (n >= keep) continue;
    counts.set(r.grade, n + 1);
    out.push({ grade: r.grade, playMode: r.playMode, first: Boolean(r.first) });
  }
  return out.reverse();
}

/** PB2 に入れる内容（引継ぎ用に要約した保存データ） */
export function compactSaveData(data) {
  const d = structuredClone(data);
  const dailyKeys = Object.keys(isObj(d.daily) ? d.daily : {}).sort().slice(-COMPACT_DAILY_DAYS);
  const out = {
    appId: d.appId,
    schemaVersion: d.schemaVersion,
    appVersion: d.appVersion,
    updatedAt: d.updatedAt ?? null,
    settings: d.settings,
    stats: d.stats,
    challengeRecords: mapValues(d.challengeRecords, (r) => omit(r, CHALLENGE_DROP)),
    lessonProgress: mapValues(d.lessonProgress, (p) => omit(p, LESSON_DROP)),
    studyDayCount: studyDayCount(d),
    daily: Object.fromEntries(dailyKeys.map((k) => [k, isObj(d.daily[k]) ? omit(d.daily[k], ['elapsedMs']) : d.daily[k]])),
    recentQuestions: compactRecentQuestions(d.recentQuestions),
    rankRecords: mapValues(d.rankRecords, (r) => {
      const x = omit(r, RANK_DROP);
      if (isObj(r.rankAchievedAt)) x.rankAchievedAt = Object.keys(r.rankAchievedAt);
      return x;
    }),
    questRecords: isObj(d.questRecords)
      ? { ...d.questRecords, stages: mapValues(d.questRecords.stages, (r) => omit(r, STAGE_DROP)), enemies: mapValues(d.questRecords.enemies, (e) => omit(e, ENEMY_DROP)) }
      : d.questRecords,
    endings: isObj(d.endings) ? Object.keys(d.endings) : [],
  };
  return out;
}

/**
 * PB2 の中身を保存データの形に戻す（入れなかった項目を初期値で補う）。形式が合わない値はそのまま残し、検証で見つける。
 * @param {object} c compactSaveData の結果
 * @param {Date} [now]
 */
export function expandCompactData(c, now = new Date()) {
  if (!isObj(c)) return c;
  const base = createDefaultSaveData(now);
  const stampOk = typeof c.updatedAt === 'string' && c.updatedAt.length <= 40 && !Number.isNaN(Date.parse(c.updatedAt));
  const stamp = stampOk ? c.updatedAt : now.toISOString();
  const d = { ...base, ...omit(c, ['studyDayCount']) };
  // profileId は端末ごとの値なので運ばない（置き換えるときに、読み込んだ端末の profileId を使う。app.js）。
  // 空にしておくと、同じコードからはいつも同じ内容になる
  d.profileId = '';
  d.createdAt = stamp;
  d.updatedAt = stamp;
  d.challengeRecords = mapValues(c.challengeRecords, (r) => ({ ...r, lastPlayedAt: null, lastPerfectAt: null }));
  d.lessonProgress = mapValues(c.lessonProgress, (p) => ({
    ...p,
    lastResult: p.status === 'cleared' || p.status === 'completed' ? p.status : null,
    firstCompletedAt: null,
    firstClearedAt: null,
    lastCompletedAt: null,
  }));
  if (isObj(c.daily)) {
    d.daily = mapValues(c.daily, (v) => ({
      sessions: 0, questions: 0, scored: 0, first: 0, ...v, elapsedMs: 0,
    }));
    d.studyDays = Object.keys(c.daily).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort();
    const total = Number.isInteger(c.studyDayCount) && c.studyDayCount >= 0 ? c.studyDayCount : d.studyDays.length;
    d.pastStudyDays = Math.max(0, total - d.studyDays.length);
  }
  d.rankRecords = mapValues(c.rankRecords, (r) => ({
    ...r,
    totalWrongChoices: 0,
    totalWrongAnswers: 0,
    totalPasses: 0,
    totalSoftErrors: 0,
    totalTimeouts: 0,
    totalQuestions: 0,
    firstPlayedAt: null,
    lastPlayedAt: null,
    bestRecordAt: null,
    rankAchievedAt: Array.isArray(r.rankAchievedAt) ? Object.fromEntries(r.rankAchievedAt.map((id) => [id, stamp])) : r.rankAchievedAt,
  }));
  if (isObj(c.questRecords)) {
    d.questRecords = {
      ...c.questRecords,
      stages: mapValues(c.questRecords.stages, (r) => ({
        ...r,
        bestWrongCount: null,
        totalIncomplete: 0,
        totalWrongCount: 0,
        totalHintCount: 0,
        firstClearedAt: null,
        lastClearedAt: null,
        bestStarsAt: null,
        lastPlayedAt: null,
      })),
      enemies: mapValues(c.questRecords.enemies, (e) => {
        const defeats = Number.isInteger(e.defeats) && e.defeats >= 0 ? e.defeats : 0;
        return {
          ...e, encounters: Math.max(defeats, e.encountered ? 1 : 0), firstEncounteredAt: null, firstDefeatedAt: null, lastDefeatedAt: null,
        };
      }),
    };
  }
  d.endings = Array.isArray(c.endings) ? Object.fromEntries(c.endings.filter((id) => typeof id === 'string').map((id) => [id, stamp])) : c.endings;
  return d;
}

/**
 * 引継ぎコードを作る。
 * @param {object} data 保存データ
 * @param {object} [o] { compress: false で圧縮しない, legacy: true で PB1 形式（旧形式。読み込みの互換の確認用） }
 * @returns {Promise<{ code, jsonBytes, payloadBytes, compressed }>}
 */
export async function encodeTransferCode(data, o = {}) {
  const json = JSON.stringify(o.legacy ? exportableData(data) : compactSaveData(data));
  const raw = new TextEncoder().encode(json);
  const compressed = o.compress !== false && canCompress();
  const payload = compressed ? await gzip(raw) : raw;
  const code = `${CODE_PREFIX}${o.legacy ? 1 : CODE_VERSION}.${compressed ? 'z' : 'n'}.${toBase64Url(payload)}.${crc32(raw)}`;
  return {
    code, jsonBytes: raw.length, payloadBytes: payload.length, compressed,
  };
}

/** 貼り付けた文字列の前後の空白・途中の改行や空白を取り除く */
export function normalizeCode(text) {
  return String(text ?? '').replace(/\s+/g, '');
}

/**
 * 引継ぎコードを読む（検証まで。保存データは変更しない）。
 * @param {string} text
 * @param {object} [o] { validateOptions, now（PB2 で補う日時の予備） }
 * @returns {Promise<object>} 保存データ
 */
export async function decodeTransferCode(text, o = {}) {
  const code = normalizeCode(text);
  if (!code) throw fail('empty');
  if (code.length > SAVE_LIMITS.maxCodeChars) throw fail('too-long');
  const parts = code.split('.');
  const head = parts[0] ?? '';
  if (!head.startsWith(CODE_PREFIX) || !/^PB\d+$/.test(head)) throw fail('not-pb');
  const version = Number(head.slice(2));
  if (version > CODE_VERSION) throw fail('unsupported-version');
  if (version < 1 || parts.length !== 4 || !['z', 'n'].includes(parts[1]) || !/^[0-9a-f]{8}$/.test(parts[3])) throw fail('broken');
  const payload = fromBase64Url(parts[2]);
  let raw;
  if (parts[1] === 'z') {
    if (typeof DecompressionStream !== 'function') throw fail('no-decompress');
    raw = await gunzip(payload, SAVE_LIMITS.maxJsonBytes);
  } else {
    if (payload.length > SAVE_LIMITS.maxJsonBytes) throw fail('too-large');
    raw = payload;
  }
  if (crc32(raw) !== parts[3]) throw fail('broken');
  let data;
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
  } catch {
    throw fail('broken');
  }
  if (data?.appId !== 'pattern-builder') throw fail('not-pb');
  if (Number.isInteger(data.schemaVersion) && data.schemaVersion > 1) throw fail('unsupported-version');
  if (version >= 2) data = expandCompactData(data, o.now ?? new Date());
  data = migrateSaveData(data);
  const errors = validateSaveData(data, o.validateOptions ?? {});
  if (errors.length) {
    const e = fail('invalid');
    e.details = errors;
    throw e;
  }
  data.processedIds = Array.isArray(data.processedIds) ? data.processedIds : [];
  return data;
}
