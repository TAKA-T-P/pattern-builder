/**
 * 確率実験室：実験の図の切り替え（第7-B段階の4実験。コイン・サイコロは ui/lab-figures.js）。
 * どの図も、結果（values）を受け取って表示するだけ。乱数は使わない。
 */
import { renderBallVisual } from './ball-visual.js';
import { renderLotteryVisual } from './lottery-visual.js';
import { renderJankenVisual } from './janken-visual.js';
import { renderRouletteVisual, nextWheelState } from './roulette-visual.js';

const VISUALS = {
  ball: renderBallVisual,
  lottery: renderLotteryVisual,
  janken: renderJankenVisual,
  roulette: renderRouletteVisual,
};

/** @param {object} o { values, phase: 'idle' | 'play' | 'batch' | 'static', wheelState } */
export function renderVisual(session, o) {
  const f = VISUALS[session.experiment.visual];
  return f ? f(session, o) : null;
}

/** 1回の実験・一括実験のあとの演出の状態（ルーレットの回転角）。ほかの実験は状態を持たない */
export function nextVisualState(prev, session, spin) {
  if (session.experiment.visual === 'roulette' && session.lastOutcome) return nextWheelState(prev, session, spin);
  return prev ?? null;
}
