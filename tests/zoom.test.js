import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canStepZoom, clampFitScale, defaultZoom, formatScale, stepZoom,
} from '../js/ui/zoom-control.js';
import { ZOOM } from '../js/config.js';

test('倍率：3～4段階を「－」「＋」で順に切り替える', () => {
  assert.ok(ZOOM.levels.length >= 3 && ZOOM.levels.length <= 4);
  assert.ok(ZOOM.levels.includes(1));
  assert.deepEqual(defaultZoom(), { level: 1, fit: false });
  assert.deepEqual(stepZoom({ level: 1, fit: false }, -1), { level: 0.75, fit: false });
  assert.deepEqual(stepZoom({ level: 0.75, fit: false }, -1), { level: 0.5, fit: false });
  assert.equal(stepZoom({ level: 0.5, fit: false }, -1), null);
  assert.deepEqual(stepZoom({ level: 1, fit: false }, +1), { level: 1.25, fit: false });
  assert.equal(stepZoom({ level: 1.25, fit: false }, +1), null);
  assert.equal(canStepZoom({ level: 1.25, fit: false }, +1), false);
});

test('倍率：「全体」表示中は、実際の倍率から見た次の段階へ移る', () => {
  const fit = { level: 1, fit: true };
  assert.deepEqual(stepZoom(fit, -1, 0.62), { level: 0.5, fit: false });
  assert.deepEqual(stepZoom(fit, +1, 0.62), { level: 0.75, fit: false });
  assert.deepEqual(stepZoom(fit, +1, 1), { level: 1.25, fit: false });
  assert.deepEqual(stepZoom(fit, -1, 0.75), { level: 0.5, fit: false });
  assert.equal(stepZoom(fit, -1, 0.3), null);
});

test('倍率：全体表示の倍率は拡大せず、下限で止める', () => {
  assert.equal(clampFitScale(2), 1);
  assert.equal(clampFitScale(0.6), 0.6);
  assert.equal(clampFitScale(0.01), ZOOM.minFitScale);
  assert.equal(clampFitScale(Number.NaN), 1);
  assert.equal(formatScale(0.625), '63%');
});
