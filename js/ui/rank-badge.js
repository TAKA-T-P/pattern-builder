/**
 * 段位認定の認定バッジ（SVG）。グループごとにデザインを変える：
 *   級位（5級〜1級）：緑・シンプル ／ 前半段位（初段〜五段）：青・銀の装飾 ／ 後半段位（六段〜十段）：紫・豪華な装飾
 *   皆伝：金・王冠・特別な装飾 ／ 未認定：グレー
 * 個々の段位は、中の文字（5・初・二…）と星の数で見分けられる。色だけに頼らず、文字（aria-label）でも示す。
 */
import { h, s } from '../utils/helpers.js';
import { rankById } from '../rank/rank-config.js';

const STAR = 'M0,-5 L1.5,-1.6 L5,-1.5 L2.3,0.8 L3.1,4.3 L0,2.4 L-3.1,4.3 L-2.3,0.8 L-5,-1.5 L-1.5,-1.6 Z';

/**
 * @param {string|object} rankOrId 段位（rank-config の RANKS の要素）または段位ID
 * @param {object} [o] { size: 'sm' | 'md' | 'lg', label: 下に名前を表示 }
 */
export function renderRankBadge(rankOrId, o = {}) {
  const rank = typeof rankOrId === 'string' ? rankById(rankOrId) : rankOrId;
  const size = o.size ?? 'md';
  const svg = s('svg', {
    class: 'rank-badge__svg', viewBox: '0 0 100 100', 'aria-hidden': 'true',
  });
  const g = rank.group;
  // 外側の装飾
  if (g === 'dan-high' || g === 'master') {
    const rays = s('g', { class: 'rank-badge__rays' });
    for (let i = 0; i < 16; i += 1) {
      rays.append(s('path', { d: 'M50,4 L54,16 L46,16 Z', transform: `rotate(${i * 22.5} 50 50)` }));
    }
    svg.append(rays);
  }
  svg.append(s('circle', { class: 'rank-badge__ring', cx: 50, cy: 52, r: 38 }));
  svg.append(s('circle', { class: 'rank-badge__face', cx: 50, cy: 52, r: 31 }));
  if (g === 'dan-low' || g === 'dan-high' || g === 'master') {
    svg.append(s('circle', { class: 'rank-badge__inner', cx: 50, cy: 52, r: 27 }));
  }
  if (g === 'master') {
    // 王冠
    svg.append(s('path', { class: 'rank-badge__crown', d: 'M30,24 L36,8 L44,18 L50,4 L56,18 L64,8 L70,24 Z' }));
  }
  const mark = rank.mark;
  svg.append(s('text', {
    class: `rank-badge__mark ${[...mark].length >= 2 ? 'is-long' : ''}`,
    x: 50, y: rank.group === 'kyu' ? 50 : 54, 'text-anchor': 'middle', 'dominant-baseline': 'central',
  }, mark));
  if (rank.group === 'kyu') {
    svg.append(s('text', { class: 'rank-badge__unit', x: 50, y: 70, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, '級'));
  }
  // 星（同じグループの中での段階）
  const stars = Math.min(5, rank.stars ?? 0);
  for (let i = 0; i < stars; i += 1) {
    const x = 50 + (i - (stars - 1) / 2) * 11;
    svg.append(s('path', { class: 'rank-badge__star', d: STAR, transform: `translate(${x} 92)` }));
  }
  return h('span', {
    class: ['rank-badge', `rank-badge--${size}`, `rank-badge--${g}`].join(' '),
    role: 'img',
    'aria-label': `認定バッジ：${rank.label}`,
    dataset: { rank: rank.id },
  }, svg, o.label ? h('span', { class: 'rank-badge__label' }, rank.label) : null);
}
