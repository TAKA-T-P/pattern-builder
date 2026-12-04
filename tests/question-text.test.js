/**
 * 問題文の「問いの文」（太字で表示する文）の見つけ方。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { splitQuestionText } from '../js/utils/question-text.js';

const asks = (text) => splitQuestionText(text).filter((s) => s.ask).map((s) => s.text);

test('「〜か。」「〜なさい。」の文を問いの文にする', () => {
  assert.deepEqual(asks('2種類のパンと3種類の飲み物から1つずつ選びます。選び方は全部で何通りありますか。'), ['選び方は全部で何通りありますか。']);
  assert.deepEqual(asks('4チームが総当たり戦をします。全部で何試合ありますか。'), ['全部で何試合ありますか。']);
  assert.deepEqual(
    asks('1個のサイコロを1回投げます。3の目が出る確率を求めなさい。ただし、どの目が出ることも同様に確からしいものとします。'),
    ['3の目が出る確率を求めなさい。'],
  );
});

test('「〜ましょう。」は問いの文にしない。問いの文がなければ「〜よう。」を使う', () => {
  assert.deepEqual(asks('選び方は全部で何通りありますか。表を完成させて考えましょう。'), ['選び方は全部で何通りありますか。']);
  assert.deepEqual(asks('A・B・Cの3枚のカードから2枚を取り出して、横一列に並べます。表を使って、並べ方を調べよう。'), ['表を使って、並べ方を調べよう。']);
});

test('分けても文字が欠けない（閉じかっこは前の文に含める）', () => {
  const text = '大きい方の数が4となる場合は何通りありますか。ただし、同じ数のときも考えます（4と4の場合もふくみます）。';
  const parts = splitQuestionText(text);
  assert.equal(parts.map((s) => s.text).join(''), text);
  assert.equal(parts.length, 2);
  assert.equal(splitQuestionText('').length, 0);
});

test('データの問題文は、問いの文がちょうど1つ（問いのない説明用の文を除く）', () => {
  const texts = [];
  const walk = (o) => {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === 'object') {
      if (typeof o.question === 'string' && /[かい]。/.test(o.question)) texts.push(o.question);
      Object.values(o).forEach(walk);
    }
  };
  for (const f of readdirSync(new URL('../data/', import.meta.url))) {
    if (f.endsWith('.json')) walk(JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8')));
  }
  assert.ok(texts.length > 50);
  for (const t of texts) {
    assert.equal(splitQuestionText(t).map((s) => s.text).join(''), t);
    assert.equal(asks(t).length, 1, t);
  }
});
