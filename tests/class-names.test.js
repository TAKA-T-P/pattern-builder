/**
 * 広告ブロック（iPhone の Safari のコンテンツブロッカーなど）に広告と誤認されるクラス名を使わない。
 * Ver. 0.9.1 の発展学習は「.adv」「.adv-…」で画面を組んでいたため、iPhone の Safari で
 * 広告ブロックが有効だと画面ごと非表示になった（背景だけが表示され、何も操作できない）。
 * 「発展学習」の画面は「.hatten」「.hatten-…」を使う。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 広告ブロックの汎用ルールで隠されやすい名前（ad-・ads・adv・advert・banner・sponsor・promo で始まる） */
const AD_LIKE = /^(ad|ads|adv|advert|advertisement|banner|sponsor|sponsored|promo)([-_]|$)/i;

function listFiles(dir, ext) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) return listFiles(rel, ext);
    return e.name.endsWith(ext) ? [rel] : [];
  });
}

test('CSS のクラス名に、広告と誤認される名前がない', () => {
  const bad = [];
  for (const file of listFiles('css', '.css')) {
    const src = fs.readFileSync(path.join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of src.matchAll(/\.([a-zA-Z][\w-]*)/g)) if (AD_LIKE.test(m[1])) bad.push(`${file}: .${m[1]}`);
  }
  assert.deepEqual(bad, []);
});

test('JS で付けるクラス名に、広告と誤認される名前がない', () => {
  const bad = [];
  for (const file of listFiles('js', '.js')) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    // class: '…'・class: `…`・className = '…'・classList.add('…') の中の単語
    const pieces = [
      ...[...src.matchAll(/\bclass(?:Name)?\s*[:=]\s*(['"`])((?:(?!\1)[\s\S])*)\1/g)].map((m) => m[2]),
      ...[...src.matchAll(/classList\.(?:add|toggle|contains|replace)\(([^)]*)\)/g)].map((m) => m[1]),
    ];
    for (const p of pieces) {
      for (const word of p.replace(/\$\{[^}]*\}/g, ' ').split(/[\s'"`,]+/)) if (word && AD_LIKE.test(word)) bad.push(`${file}: ${word}`);
    }
  }
  assert.deepEqual(bad, []);
});
