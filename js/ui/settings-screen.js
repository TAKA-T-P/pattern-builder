/**
 * 設定・データ管理画面：保存状況・引継ぎコードの発行と読み込み・学習記録の削除・設定の初期化。
 * 保存の処理は app.js から渡された関数（storage/ のモジュールを使う）で行い、この画面は表示と確認だけを行う。
 *
 * 引継ぎは保存データ全体の置き換え（合算はしない）。読み込んだら、すぐに上書きせず、今の記録と引継ぎデータの概要を比べて表示し、
 * 「置き換える」を押したあとにもう一度確認する。保存に失敗したときは成功と表示せず、元の記録のままにする。
 *
 * サウンド設定（Ver. 0.5.1）：効果音の ON/OFF・音量（0〜100%）・試聴。音量のスライダーは動かしている間は鳴らさず、
 * 離したときに短い試聴の音を1回だけ鳴らす（OFF・0% のときは鳴らさない）。試聴は成績・称号・記録に関係しない。
 */
import { h, clearElement } from '../utils/helpers.js';
import { summarizeSaveData } from '../storage/save-schema.js';
import { PREVIEW_SOUNDS } from '../audio/sound-definitions.js';

const NOTES = [
  'このコードを保存しておくと、別の端末やブラウザに学習記録を引き継げます。',
  '新しく学習した記録を引き継ぐには、もう一度コードを発行してください（発行した時点の記録のバックアップです）。',
  'コードをなくすと、端末の記録を消した場合に復元できないことがあります。',
  '引継ぎコードには学習記録が含まれています。他の人に公開しないようにしましょう（暗号化はされていません）。',
];

function formatDate(iso) {
  if (!iso) return '―';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '―';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * @param {object} o { getData(), describeSave(), screens, challengeBusy: boolean,
 *   issueCode() → Promise<{ code }>, decodeCode(text) → Promise<data>, replaceWith(data) → Promise<boolean>,
 *   deleteAll() → Promise<boolean>, resetSettings() → Promise<boolean>, startFresh() → Promise<boolean>, onBack }
 */
export function renderSettingsScreen(container, o) {
  const issueBox = h('div', { class: 'set-issue' });
  const loadBox = h('div', { class: 'set-load' });
  const statusBox = h('div', { class: 'set-status' });
  const messageBox = h('div', { class: 'set-message', 'aria-live': 'polite' });
  let pending = null; // 読み込んだ（確認待ちの）引継ぎデータ
  const soundBox = h('div', { class: 'set-sound' });
  let previewId = PREVIEW_SOUNDS[0].id;

  /** サウンド設定（効果音の ON/OFF・音量・試聴） */
  const renderSound = () => {
    if (!o.sound) return;
    const hadFocus = soundBox.contains(document.activeElement) ? document.activeElement.dataset.soundControl : null;
    clearElement(soundBox);
    const st = o.sound.get();
    const audible = st.enabled && st.volume > 0;
    const volumeLabel = h('output', { class: 'set-sound__value', dataset: { soundVolumeValue: '' } }, `${st.volume}%`);
    const slider = h('input', {
      type: 'range', class: 'set-sound__slider', min: '0', max: '100', step: '5', value: String(st.volume),
      'aria-label': '効果音の音量', 'aria-valuetext': `${st.volume}%`, dataset: { soundControl: 'volume' },
      onInput: (e) => {
        volumeLabel.textContent = `${e.target.value}%`;
        e.target.setAttribute('aria-valuetext', `${e.target.value}%`);
        e.target.style.setProperty('--fill', `${e.target.value}%`);
      },
      // 離したときに保存し、短い試聴の音を1回だけ鳴らす（OFF・0% のときは鳴らさない）
      onChange: (e) => {
        const next = o.sound.change({ volume: Number(e.target.value) });
        if (next.enabled && next.volume > 0) o.sound.preview('select');
      },
    });
    slider.style.setProperty('--fill', `${st.volume}%`);
    const select = h('select', {
      class: 'set-sound__select', 'aria-label': '試聴する効果音', disabled: !audible, dataset: { soundControl: 'preview-select' },
      onChange: (e) => { previewId = e.target.value; },
    }, PREVIEW_SOUNDS.map((p) => h('option', { value: p.id, selected: p.id === previewId }, p.label)));
    soundBox.append(...[
      h('div', { class: 'set-sound__row' },
        h('span', { class: 'set-sound__label', id: 'set-sound-enabled' }, '効果音'),
        h('button', {
          type: 'button', class: `btn ${st.enabled ? 'btn--primary' : 'btn--secondary'} set-sound__toggle`,
          role: 'switch', 'aria-checked': String(st.enabled), 'aria-labelledby': 'set-sound-enabled',
          dataset: { soundControl: 'enabled', action: 'sound-enabled', sfx: 'none' },
          // ON にしたときは確認の音を1回だけ（OFF にするときは鳴らさない）
          onClick: () => o.sound.change({ enabled: !st.enabled }, { confirmSound: !st.enabled }),
        }, st.enabled ? '🔊 ON' : '🔇 OFF')),
      h('div', { class: 'set-sound__row' },
        h('label', { class: 'set-sound__label', for: 'set-sound-volume' }, '音量'),
        h('div', { class: 'set-sound__volume' }, Object.assign(slider, { id: 'set-sound-volume' }), volumeLabel)),
      h('div', { class: 'set-sound__row' },
        h('span', { class: 'set-sound__label' }, '試聴'),
        h('div', { class: 'set-sound__preview' },
          select,
          h('button', {
            type: 'button', class: 'btn btn--secondary', disabled: !audible, dataset: { soundControl: 'preview', action: 'sound-preview', sfx: 'none' },
            onClick: () => o.sound.preview(previewId),
          }, '▶ 試聴する'))),
      !st.enabled ? h('p', { class: 'set-note', dataset: { soundOff: '' } }, '効果音はオフです。試聴するには、効果音をオンにしてください。')
        : st.volume === 0 ? h('p', { class: 'set-note' }, '音量が0%のため、効果音は鳴りません。') : null,
      h('p', { class: 'set-note' }, 'プレイ中は、画面右上の🔊ボタンでもオン・オフを切り替えられます。'),
    ].filter(Boolean));
    if (hadFocus) soundBox.querySelector(`[data-sound-control="${hadFocus}"]`)?.focus({ preventScroll: true });
  };

  const say = (text, tone = 'info') => {
    clearElement(messageBox);
    if (text) messageBox.append(h('p', { class: `set-message__text is-${tone}`, role: tone === 'error' ? 'alert' : 'status' }, text));
  };

  const renderStatus = () => {
    clearElement(statusBox);
    const s = o.describeSave();
    const okText = s.status === 'ok' ? 'この端末のブラウザに学習記録を保存しています。' : null;
    statusBox.append(...[
      h('p', { class: `set-status__state is-${s.status}`, dataset: { saveStatus: s.status } }, okText ?? s.message),
      h('p', { class: 'set-status__time' }, `最終保存：${s.status === 'ok' ? formatDate(s.lastSavedAt) : '―'}`),
      h('p', { class: 'set-note' }, '学習記録は、この端末のこのブラウザだけに保存されます（サーバーには送りません）。プレイ途中の解答は保存されません。'),
      s.status === 'corrupt' ? h('button', {
        type: 'button', class: 'btn btn--secondary', dataset: { action: 'start-fresh' },
        onClick: async () => {
          const ok = await o.screens.confirm({
            title: '新しい記録で始める', message: '読み込めなかった記録は別に保管したまま、新しい学習記録で始めます。よろしいですか？', okLabel: '新しい記録で始める', cancelLabel: 'やめる', danger: true,
          });
          if (!ok) return;
          say((await o.startFresh()) ? '新しい学習記録で始めました。' : '保存できませんでした。', 'info');
          renderStatus();
        },
      }, '新しい記録で始める') : null,
    ].filter(Boolean));
  };

  const renderIssue = (result = null) => {
    clearElement(issueBox);
    issueBox.append(h('button', {
      type: 'button', class: 'btn btn--primary', dataset: { action: 'issue-code' }, disabled: o.challengeBusy,
      onClick: async () => {
        try {
          renderIssue(await o.issueCode());
        } catch {
          say('引継ぎコードを発行できませんでした。', 'error');
        }
      },
    }, '引継ぎコードを発行'));
    if (o.challengeBusy) issueBox.append(h('p', { class: 'set-note' }, 'チャレンジが進行中のため、いまは発行できません。チャレンジを終えてから発行してください。'));
    if (!result) return;
    const area = h('textarea', {
      class: 'set-code', readonly: true, rows: 5, 'aria-label': '引継ぎコード', dataset: { transferCode: '' }, spellcheck: 'false',
    });
    area.value = result.code;
    const select = () => { area.focus(); area.select(); };
    issueBox.append(
      area,
      h('p', { class: 'set-code__len' }, `${result.code.length.toLocaleString()}文字${result.compressed ? '（圧縮あり）' : '（圧縮なし）'}・${formatDate(new Date().toISOString())} の記録`),
      h('div', { class: 'set-actions' },
        h('button', {
          type: 'button', class: 'btn btn--secondary', dataset: { action: 'copy-code' },
          onClick: async () => {
            try {
              await navigator.clipboard.writeText(result.code);
              say('引継ぎコードをコピーしました。メモ帳などに保存しておこう。', 'good');
            } catch {
              select();
              say('自動でコピーできませんでした。コードを選択したので、長押し（右クリック）からコピーしてください。', 'error');
            }
          },
        }, 'コピーする'),
        h('button', { type: 'button', class: 'btn btn--ghost', dataset: { action: 'select-code' }, onClick: select }, '選択する')),
    );
  };

  const compareTable = (current, incoming) => {
    const a = summarizeSaveData(current);
    const b = summarizeSaveData(incoming);
    const row = (label, x, y) => h('tr', {}, h('th', { scope: 'row' }, label), h('td', {}, x), h('td', {}, y));
    return h('table', { class: 'set-compare', dataset: { compare: '' } },
      h('thead', {}, h('tr', {}, h('th', {}), h('th', { scope: 'col' }, 'いまの記録'), h('th', { scope: 'col' }, '引継ぎデータ'))),
      h('tbody', {},
        row('最終更新', formatDate(a.updatedAt), formatDate(b.updatedAt)),
        row('解答した問題', `${a.questions}問`, `${b.questions}問`),
        row('トレーニング完了', `${a.trainingSessions}回`, `${b.trainingSessions}回`),
        row('パーフェクト達成', `${a.perfectCount}回`, `${b.perfectCount}回`),
        row('パーフェクトの★', `★${a.starCount}`, `★${b.starCount}`),
        row('最高連続パーフェクト', `${a.bestStreak}回`, `${b.bestStreak}回`),
        row('レッスンクリア', `${a.lessonsCleared}`, `${b.lessonsCleared}`)));
  };

  const renderLoad = () => {
    clearElement(loadBox);
    if (pending) {
      const current = o.getData();
      const hasCurrent = summarizeSaveData(current).hasRecords;
      loadBox.append(...[
        h('p', { class: 'set-load__lead' }, '引継ぎコードを確認しました。いまの記録と比べてください。'),
        compareTable(current, pending),
        h('p', { class: 'set-note' }, '読み込むと、いまの学習記録はすべて引継ぎデータに置き換わります（2つの記録を合わせることはしません）。'),
        hasCurrent ? h('button', {
          type: 'button', class: 'btn btn--ghost', dataset: { action: 'issue-before-replace' },
          onClick: async () => { renderIssue(await o.issueCode()); issueBox.scrollIntoView?.({ block: 'nearest' }); },
        }, '先に、いまの記録の引継ぎコードを発行する') : null,
        h('div', { class: 'set-actions' },
          h('button', {
            type: 'button', class: 'btn btn--danger', dataset: { action: 'replace-records' },
            onClick: async () => {
              const ok = await o.screens.confirm({
                title: '学習記録の置き換え', message: '現在の学習記録は、引継ぎコードの記録に置き換わります。よろしいですか？', okLabel: '置き換える', cancelLabel: 'やめる', danger: true,
              });
              if (!ok) return;
              const saved = await o.replaceWith(pending);
              if (saved) {
                pending = null;
                renderLoad();
                renderStatus();
                say('学習記録の引継ぎが完了しました！', 'good');
              } else {
                say('保存できなかったため、引継ぎを中止しました。いまの記録はそのままです。', 'error');
              }
            },
          }, '現在の記録を引継ぎデータで置き換える'),
          h('button', {
            type: 'button', class: 'btn btn--secondary', dataset: { action: 'cancel-replace' }, onClick: () => { pending = null; renderLoad(); say('読み込みをやめました。いまの記録はそのままです。'); },
          }, 'キャンセル')),
      ].filter(Boolean));
      return;
    }
    const input = h('textarea', {
      class: 'set-code', rows: 5, placeholder: 'PB1. からはじまる引継ぎコードを貼り付けてください', 'aria-label': '引継ぎコードの入力', dataset: { importCode: '' }, spellcheck: 'false',
    });
    loadBox.append(
      input,
      h('div', { class: 'set-actions' },
        navigator.clipboard?.readText ? h('button', {
          type: 'button', class: 'btn btn--ghost', dataset: { action: 'paste-code' },
          onClick: async () => {
            try {
              input.value = await navigator.clipboard.readText();
            } catch {
              say('貼り付けできませんでした。入力欄を長押し（右クリック）して貼り付けてください。', 'error');
            }
          },
        }, '貼り付け') : null,
        h('button', {
          type: 'button', class: 'btn btn--primary', dataset: { action: 'check-code' },
          onClick: async () => {
            try {
              pending = await o.decodeCode(input.value);
              say('');
              renderLoad();
            } catch (e) {
              say(e?.message ?? '引継ぎコードを読み込めませんでした。', 'error');
            }
          },
        }, '読み込み内容を確認'),
        h('button', { type: 'button', class: 'btn btn--secondary', dataset: { action: 'clear-code' }, onClick: () => { input.value = ''; say(''); } }, 'キャンセル')),
    );
  };

  container.append(h('div', { class: 'settings' },
    h('header', { class: 'topbar' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--icon topbar__back', onClick: o.onBack, 'aria-label': 'タイトルへ戻る', dataset: { action: 'back', sfx: 'cancel' } }, '‹ もどる'),
      h('h1', { class: 'topbar__title' }, '⚙ 設定・データ管理'),
      h('span', { class: 'topbar__spacer' })),
    h('div', { class: 'settings__body' },
      messageBox,
      o.sound ? h('section', { class: 'set-card', dataset: { soundSettings: '' } }, h('h2', { class: 'set-card__title' }, '🔊 サウンド設定'), soundBox) : null,
      h('section', { class: 'set-card' }, h('h2', { class: 'set-card__title' }, '保存状況'), statusBox),
      h('section', { class: 'set-card' }, h('h2', { class: 'set-card__title' }, '引継ぎコードを発行'),
        h('ul', { class: 'set-notes' }, NOTES.map((n) => h('li', {}, n))), issueBox),
      h('section', { class: 'set-card' }, h('h2', { class: 'set-card__title' }, '引継ぎコードを読み込む'), loadBox),
      h('section', { class: 'set-card' }, h('h2', { class: 'set-card__title' }, '設定を初期化'),
        h('p', { class: 'set-note' }, '学習コース・トレーニングとチャレンジの設定を最初の状態に戻します。学習記録・称号は消えません。'),
        h('button', {
          type: 'button', class: 'btn btn--secondary', dataset: { action: 'reset-settings' },
          onClick: async () => {
            const ok = await o.screens.confirm({ title: '設定を初期化', message: '設定を最初の状態に戻しますか？（学習記録は消えません）', okLabel: '初期化する', cancelLabel: 'やめる' });
            if (!ok) return;
            say((await o.resetSettings()) ? '設定を初期化しました。' : '設定を初期化しました（保存はできませんでした）。', 'info');
          },
        }, '設定を初期化')),
      h('section', { class: 'set-card set-card--danger' }, h('h2', { class: 'set-card__title' }, '学習記録を削除'),
        h('p', { class: 'set-note' }, 'トレーニング・復習・パーフェクトチャレンジ・段位認定・パターン・クエストの記録、称号、レッスンのクリア状況、学習履歴を削除します。削除する前に、引継ぎコードを発行しておくと元に戻せます。'),
        h('div', { class: 'set-actions' },
          h('button', {
            type: 'button', class: 'btn btn--ghost', dataset: { action: 'issue-before-delete' },
            onClick: async () => { renderIssue(await o.issueCode()); issueBox.scrollIntoView?.({ block: 'nearest' }); },
          }, '先に引継ぎコードを発行する'),
          h('button', {
            type: 'button', class: 'btn btn--danger', dataset: { action: 'delete-records' },
            onClick: async () => {
              const first = await o.screens.confirm({ title: '学習記録の削除', message: 'すべての学習記録を削除しますか？', okLabel: '削除へ進む', cancelLabel: 'やめる', danger: true });
              if (!first) return;
              const second = await o.screens.confirm({
                title: '本当に削除しますか？', message: '連続パーフェクト記録・称号・レッスンのクリア状況・クエストのスターも削除されます。この操作は取り消せません。', okLabel: '削除する', cancelLabel: 'やめる', danger: true,
              });
              if (!second) return;
              say((await o.deleteAll()) ? '学習記録を削除しました。' : '学習記録を保存できなかったため、削除は画面の上だけになりました。', 'info');
              renderStatus();
            },
          }, '学習記録を削除'))))));
  renderStatus();
  renderIssue();
  renderLoad();
  renderSound();
  // 効果音の設定が変わったら（クイックミュート・設定の初期化・別のタブ）表示を合わせる。画面を離れたら登録を外す
  const off = o.sound?.subscribe?.(() => renderSound());
  return () => off?.();
}
