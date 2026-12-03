/**
 * ヒントの表示。
 * ヒントの段階（使用回数）は QuestionRun のステップ状態で管理し、ここでは表示だけを行う。
 * 図を伴うヒント（highlightPaths）は、生徒の解答に書き込まず補助表示として小さな樹形図で示す。
 */
import { h } from '../utils/helpers.js';
import { createTreeFromOutcomes } from '../builders/tree-builder.js';
import { renderStaticTree } from '../builders/tree-renderer.js';
import { renderExpression } from './fraction-view.js';

/**
 * @param {object} p { hints, total, onNext, onClose, itemsById, treeConfig }
 */
export function renderHintCard(p) {
  const list = h('ol', { class: 'hint-card__list' }, p.hints.map((hint, i) => {
    const li = h('li', { class: 'hint-card__item' },
      h('span', { class: 'hint-card__badge' }, `ヒント${i + 1}`),
      h('p', { class: 'hint-card__text' }, hint.text),
      // 分数を使うヒントは、分子・分母を上下に並べた表示で示す（約分した答えは示さない）
      hint.expression ? h('div', { class: 'hint-card__expr' }, renderExpression(hint.expression, { size: 'md' })) : null);
    if (hint.highlightPaths?.length && p.treeConfig) {
      const figure = h('div', { class: 'hint-card__figure', 'aria-label': 'ヒントの図' });
      const depth = p.treeConfig.depth;
      const partial = createTreeFromOutcomes(hint.highlightPaths, depth);
      // 補助表示なので、元の解答とは別の読み取り専用の図として描く
      queueMicrotask(() => renderStaticTree(figure, partial, {
        items: p.itemsById, treeConfig: p.treeConfig, ariaLabel: 'ヒントの樹形図（補助表示）',
      }));
      li.append(figure);
    }
    return li;
  }));
  const remaining = p.total - p.hints.length;
  return h('section', { class: 'hint-card', 'aria-label': 'ヒント', 'aria-live': 'polite' },
    h('div', { class: 'hint-card__head' },
      h('span', { class: 'hint-card__icon', 'aria-hidden': 'true' }, '💡'),
      h('span', { class: 'hint-card__title' }, `ヒント（${p.hints.length} / ${p.total}）`)),
    list,
    h('div', { class: 'hint-card__actions' },
      remaining > 0
        ? h('button', { type: 'button', class: 'btn btn--small btn--hint', onClick: p.onNext, dataset: { action: 'next-hint' } },
          `次のヒントを見る（${p.hints.length + 1}/${p.total}）`)
        : h('span', { class: 'hint-card__done' }, 'ヒントはここまで'),
      h('button', {
        type: 'button', class: 'btn btn--small btn--ghost', onClick: p.onClose, dataset: { action: 'hint-close', sfx: 'cancel' },
      }, 'とじる')));
}
