/**
 * 開発者確認画面を開く隠し操作（タイトル画面の著作権表示を7回続けてタップ）。
 *
 * - 前回のタップから intervalMs 以内に requiredTaps 回続けてタップすると開く（PCはクリック、タブレット・スマートフォンはタップ）
 * - 間隔が空いた・別の場所をタップした・タイトル画面を離れた・開いた後は、数え直す
 * - 連打中は効果音を鳴らさず、「あと○回」などの案内も表示しない。著作権表示の見た目は変えない
 * - タッチとクリックを二重に数えないように、数えるのは click イベントだけにする
 *   （タッチ端末でもタップごとに click が1回起きる。touch-action: manipulation でダブルタップによる拡大を防ぐ）
 *
 * この機能はセキュリティ上のアクセス制限ではなく、一般の利用者に開発者向けの機能を見せないための隠し操作。
 */
import { DEVELOPER } from '../config.js';

/**
 * タップの回数を数える（DOM に依存しない。テストで使う）。
 * @param {object} [o] { requiredTaps, intervalMs, now }
 */
export function createTapCounter({
  requiredTaps = DEVELOPER.requiredTaps, intervalMs = DEVELOPER.intervalMs, now = () => Date.now(),
} = {}) {
  let count = 0;
  let last = null;
  return {
    get count() { return count; },
    /** 1回タップした。規定の回数に達したら true を返し、数え直す */
    tap() {
      const t = now();
      if (last === null || t - last > intervalMs) count = 0;
      count += 1;
      last = t;
      if (count >= requiredTaps) {
        count = 0;
        last = null;
        return true;
      }
      return false;
    },
    reset() {
      count = 0;
      last = null;
    },
  };
}

/**
 * 著作権表示に隠し操作を付ける。
 * @param {HTMLElement} target 著作権表示の要素
 * @param {function} onActivate 規定の回数に達したとき
 * @param {object} [o] { requiredTaps, intervalMs, now, doc }
 * @returns {function} 取り外す（タイトル画面を離れるとき。カウントも破棄する）
 */
export function attachDeveloperTrigger(target, onActivate, o = {}) {
  const doc = o.doc ?? target.ownerDocument;
  const counter = createTapCounter(o);
  // 見た目は変えずに、連打でダブルタップの拡大・文字の選択が起きないようにする
  target.style.touchAction = 'manipulation';
  target.style.webkitUserSelect = 'none';
  target.style.userSelect = 'none';
  const onTargetClick = (e) => {
    // 効果音（installClickSounds）は button などにだけ鳴るので、著作権表示のタップでは鳴らない
    e.stopPropagation();
    if (counter.tap()) onActivate();
  };
  // 別の場所をタップしたら数え直す（著作権表示のタップは上で止めているので、ここには届かない）
  const onOtherClick = (e) => {
    if (!target.contains(e.target)) counter.reset();
  };
  target.addEventListener('click', onTargetClick);
  doc.addEventListener('click', onOtherClick);
  return () => {
    counter.reset();
    target.removeEventListener('click', onTargetClick);
    doc.removeEventListener('click', onOtherClick);
  };
}
