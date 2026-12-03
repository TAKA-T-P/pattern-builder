/**
 * 開発者確認画面：コピー・ファイル保存・短い通知。
 * 保存はブラウザのダウンロードだけで行い、元のデータファイルや学習記録（localStorage）には書き込まない。
 */

/** 文字列をクリップボードにコピーする（使えない環境では textarea を使う）。成功したら true */
export async function copyText(text) {
  try {
    if (globalThis.navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* 下の方法を試す */ }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/** 文字列をファイルとして保存する（ダウンロード） */
export function downloadText(filename, text, type = 'application/json') {
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** ファイル名に使えない文字を置き換える */
export function safeFileName(name) {
  return String(name).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 120);
}

let toastTimer = null;
/** 画面下に短い通知を出す（読み上げにも伝える） */
export function toast(message) {
  let el = document.querySelector('.dev-toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'dev-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.append(el);
  }
  el.textContent = message;
  el.classList.add('is-show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-show'), 1800);
}

/** コピーして結果を通知する */
export async function copyWithToast(text, label = 'コピーしました') {
  const ok = await copyText(text);
  toast(ok ? label : 'コピーできませんでした（ブラウザの設定を確認してください）');
  return ok;
}
