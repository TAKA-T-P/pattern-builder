/**
 * 問題文のうち「答えるべきもの」を書いた文（問いの文）を見つけて、太字で表示する。
 *   例：「選び方は全部で何通りありますか。」「何試合ありますか。」「確率を求めなさい。」
 * 文の区切りは「。」（直後の閉じかっこもその文に含める）。
 * 問いの文は「〜か。」「〜なさい。」で終わる文。どちらもないときは「〜よう。」（例：並べ方を調べよう。）を使う。
 * ただし「〜ましょう。」は考え方の案内なので問いの文にはしない。
 * splitQuestionText は DOM に依存しない（テストから読み込める）。
 */
import { h } from './helpers.js';

const ASK = /(か|なさい)。[」）)]*$/;
const FALLBACK_ASK = /(?<!しょ)う。[」）)]*$/;

/** 問題文を文に分け、問いの文に ask: true を付ける */
export function splitQuestionText(text) {
  const sentences = String(text ?? '').match(/[^。]*(?:。[」）)]*|$)/g).filter(Boolean);
  let marks = sentences.map((s) => ASK.test(s));
  if (!marks.some(Boolean)) marks = sentences.map((s) => FALLBACK_ASK.test(s));
  return sentences.map((s, i) => ({ text: s, ask: marks[i] }));
}

/** 問題文を表示用のノード列にする（問いの文は <strong class="q-ask">） */
export function renderQuestionText(text) {
  return splitQuestionText(text).map((s) => (s.ask ? h('strong', { class: 'q-ask' }, s.text) : s.text));
}
