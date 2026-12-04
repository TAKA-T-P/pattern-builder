/**
 * 引継ぎコード：学習記録を別の端末・ブラウザへ移すための文字列（外部サーバーは使わない）。
 *
 * 形式：PB1.<圧縮の印>.<データ>.<チェックサム>
 *   PB1        … PATTERN BUILDER の引継ぎコードの形式バージョン1
 *   圧縮の印    … z：gzip で圧縮（CompressionStream）／ n：圧縮なし（圧縮が使えないブラウザ）
 *   データ      … 保存データの JSON（空白なし・UTF-8）を、圧縮してから Base64URL にしたもの
 *   チェックサム … JSON の CRC32（16進8桁）。コードの一部が欠けたり変わったりしたことを見つけるためのもの
 * 圧縮・Base64URL は暗号化ではない（中身は読める）。チェックサムも改ざん防止や本人確認にはならない。
 *
 * 読み込みでは、文字数・展開後の大きさに上限を設け、展開しすぎない。形式・バージョン・内容（数値の範囲・矛盾）を
 * すべて確かめてから、確認画面に進む（ここでは保存データを変更しない）。
 */
import { SAVE_LIMITS } from '../config.js';
import { migrateSaveData, validateSaveData } from './save-schema.js';

export const CODE_PREFIX = 'PB';
export const CODE_VERSION = 1;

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

/** 引継ぎに入れる内容（進行中のチャレンジ・段位認定・クエスト、集計済みIDは入れない） */
export function exportableData(data) {
  const out = structuredClone(data);
  out.activeChallenge = null;
  out.activeRank = null;
  out.activeQuest = null;
  out.processedIds = [];
  return out;
}

/**
 * 引継ぎコードを作る。
 * @param {object} data 保存データ
 * @param {object} [o] { compress: false で圧縮しない }
 * @returns {Promise<{ code, jsonBytes, payloadBytes, compressed }>}
 */
export async function encodeTransferCode(data, o = {}) {
  const json = JSON.stringify(exportableData(data));
  const raw = new TextEncoder().encode(json);
  const compressed = o.compress !== false && canCompress();
  const payload = compressed ? await gzip(raw) : raw;
  const code = `${CODE_PREFIX}${CODE_VERSION}.${compressed ? 'z' : 'n'}.${toBase64Url(payload)}.${crc32(raw)}`;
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
 * @param {object} [o] { validateOptions }
 * @returns {Promise<object>} 保存データ
 */
export async function decodeTransferCode(text, o = {}) {
  const code = normalizeCode(text);
  if (!code) throw fail('empty');
  if (code.length > SAVE_LIMITS.maxCodeChars) throw fail('too-long');
  const parts = code.split('.');
  const head = parts[0] ?? '';
  if (!head.startsWith(CODE_PREFIX) || !/^PB\d+$/.test(head)) throw fail('not-pb');
  if (Number(head.slice(2)) > CODE_VERSION) throw fail('unsupported-version');
  if (Number(head.slice(2)) !== CODE_VERSION || parts.length !== 4 || !['z', 'n'].includes(parts[1]) || !/^[0-9a-f]{8}$/.test(parts[3])) throw fail('broken');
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
