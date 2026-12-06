/**
 * 発展学習の画面で使う DOM の小さな道具。
 * replaceChildren はそのままだと null を「null」という文字、配列を「,」でつないだ文字にしてしまうので、
 * 配列を平らにし、null・undefined・false を除いてから入れかえる。
 */
export function setChildren(el, ...children) {
  const list = children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false);
  el.replaceChildren(...list);
  return el;
}
