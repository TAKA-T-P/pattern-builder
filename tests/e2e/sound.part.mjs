/**
 * Ver. 0.5.1：効果音のブラウザでの確認（PB_ONLY=sound）。
 * ?test のときは window.__patternBuilder.sound.log に、効果音の再生の要求（ID・鳴らしたか・理由）が記録される。
 * ここでは「どの操作でどの音を1回鳴らしたか」「OFF・0% では鳴らさないか」「設定の保存」などを確かめる。
 * （音色の心地よさ・実際に聞こえるかは、ここでは確かめない）
 */
import path from 'node:path';
import { openTitleMode, revealTitleMode } from './title-menu.mjs';

const SIZES = [
  { width: 390, height: 844 }, { width: 360, height: 740 }, { width: 320, height: 568 },
  { width: 844, height: 390 }, { width: 568, height: 320 }, { width: 1024, height: 768 }, { width: 1366, height: 768 },
];

export function soundScenarios(h) {
  const {
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir, completeLessonPage,
  } = h;

  const logLength = (page) => page.evaluate(() => window.__patternBuilder.sound.log.length);
  const entriesSince = (page, n) => page.evaluate((k) => window.__patternBuilder.sound.log.slice(k), n);
  /** 操作をして、その間に要求した効果音を返す */
  async function soundsOf(page, action, waitMs = 0) {
    const n = await logLength(page);
    await action();
    if (waitMs) await page.waitForTimeout(waitMs);
    return entriesSince(page, n);
  }
  const ids = (entries) => entries.map((e) => e.id).join(',');
  const played = (entries) => entries.filter((e) => e.played).map((e) => e.id).join(',');
  const soundSettings = (page) => page.evaluate(() => window.__patternBuilder.store.data.settings.sound);
  /** 保存（非同期）が終わるのを待つ */
  const waitSaved = (page, expected) => page.waitForFunction((e) => {
    const s = window.__patternBuilder.store.data.settings.sound;
    return Object.entries(e).every(([k, v]) => s?.[k] === v);
  }, expected, { timeout: 5000 });

  const fillCorrect = (page) => page.evaluate(async () => {
    const { run, play } = window.__patternBuilder;
    const tb = await import('./js/builders/tree-builder.js');
    const av = await import('./js/core/answer-validator.js');
    const tbl = await import('./js/builders/table-builder.js');
    const pr = await import('./js/utils/probability.js');
    const t = run.step.type;
    const a = run.answer;
    if (t === 'build-tree') a.tree = tb.createTreeFromOutcomes(av.getCorrectTreeOutcomes(run.question), run.question.treeConfig.depth);
    else if (t === 'select-outcomes') {
      const keyOf = av.getOutcomeKeyFn(run.question);
      const list = run.selectTargetOf() === 'complement' ? run.outcomeSets.complement : run.outcomeSets.target;
      const keys = new Set(list.map(keyOf));
      a.tree.selectedOutcomeNodeIds = tb.getCompletedOutcomes(a.tree).filter((o) => keys.has(keyOf(o.path))).map((o) => o.nodeId);
    } else if (t === 'fill-table') {
      for (const k of run.model.cellOrder) if (run.model.cells[k].isBlankTarget) a.table.cells[k].inputValue = String(run.model.cells[k].expectedValue);
    } else if (t === 'select-cells' || t === 'mark-valid-cells') {
      let keys = run.model.validOutcomeKeys;
      if (t === 'select-cells') keys = run.selectTargetOf() === 'complement' ? run.model.complementOutcomeKeys : run.model.targetOutcomeKeys;
      const sel = new Set(tbl.getCanonicalSelection(run.model, keys));
      for (const k of run.model.cellOrder) a.table.cells[k].isSelected = sel.has(k);
    } else if (t === 'count-outcomes') a.count = String(run.getExpectedCount());
    else if (t === 'choose-complement-condition') a.complementChoice = run.question.complementChoiceAnswer;
    else a.probability = pr.inputFromFraction(run.getExpectedProbability());
    play.ui.countPadOpen = false;
    play.ui.activeNodeId = null;
    play.ui.activeParentId = null;
    play.ui.activeCellKey = null;
    play.render();
  });
  const notBusy = (page) => page.waitForFunction(() => !window.__patternBuilder.play.ui.busy);

  async function solveQuestion(page) {
    for (let i = 0; i < 10; i += 1) {
      await notBusy(page);
      const s = await page.evaluate(() => ({ complete: window.__patternBuilder.run.isComplete, editable: window.__patternBuilder.run.isEditable }));
      if (s.complete) break;
      if (!s.editable) {
        await page.locator('[data-action="next-step"]').click();
        continue;
      }
      await fillCorrect(page);
      await page.locator('[data-action="check"]').click();
    }
    await notBusy(page);
    await page.locator('[data-action="next-question"]').click();
  }

  // ---------------------------------------------------------------- 設定・クイックミュート
  async function scenarioSoundSettings(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('効果音：ページを開いただけでは鳴らさない。最初の操作で AudioContext を作り、学習コースの切り替えは選択の音', async () => {
      assert(await logLength(page) === 0, 'タイトル画面を表示しただけでは鳴らさない');
      assert(await page.evaluate(() => window.__patternBuilder.sound.contextState) === 'none', 'AudioContext はまだない');
      const toggle = page.locator('.title__sound');
      assert(await toggle.getAttribute('aria-pressed') === 'true', '初期は ON');
      assert((await toggle.getAttribute('aria-label')).includes('オン'), 'aria-label');
      const e = await soundsOf(page, () => page.locator('[data-course="junior2"]').click());
      assert(ids(e) === 'select' && played(e) === 'select', `学習コース ${JSON.stringify(e)}`);
      assert(['running', 'suspended'].includes(await page.evaluate(() => window.__patternBuilder.sound.contextState)), 'AudioContext を作った');
      assert(ids(await soundsOf(page, () => page.locator('[data-action="help"]').click())) === 'tap', 'あそびかた：ボタンの音');
      assert(ids(await soundsOf(page, () => page.locator('.modal [data-help-topic="basics"]').click())) === 'page', 'あそびかたの項目');
      assert(ids(await soundsOf(page, () => page.locator('.modal [data-action="next"]').click())) === 'page', 'あそびかたのページ');
      assert(ids(await soundsOf(page, () => page.locator('.modal [data-action="close-help"]').click())) === 'cancel', '閉じる');
    });
    await check('クイックミュート：OFF では鳴らさず、OFF にする音も鳴らさない。ON に戻すと確認の音を1回。再読み込み後も残る', async () => {
      const toggle = page.locator('.title__sound');
      const off = await soundsOf(page, () => toggle.click());
      assert(played(off) === '', `OFF の操作音は鳴らさない ${JSON.stringify(off)}`);
      assert(await toggle.getAttribute('aria-pressed') === 'false' && (await toggle.textContent()) === '🔇', 'OFF の表示');
      await waitSaved(page, { enabled: false });
      const muted = await soundsOf(page, () => page.locator('[data-course="elementary6"]').click());
      assert(muted.length === 1 && !muted[0].played && muted[0].reason === 'muted', 'OFF のときは鳴らさない');
      await page.reload();
      await page.waitForSelector('.title');
      assert(await page.locator('.title__sound').getAttribute('aria-pressed') === 'false', '再読み込み後も OFF');
      assert(await logLength(page) === 0, '再読み込みしただけでは鳴らさない');
      const on = await soundsOf(page, () => page.locator('.title__sound').click());
      assert(played(on) === 'confirm', `ON に戻すと確認の音を1回 ${JSON.stringify(on)}`);
      await waitSaved(page, { enabled: true });
    });
    await check('サウンド設定：ON/OFF・音量（離したときに1回だけ試聴）・試聴（OFF では押せない）・設定の初期化・学習記録の削除では残る', async () => {
      await page.locator('[data-action="settings"]').click();
      await page.waitForSelector('[data-sound-settings]');
      const order = await page.locator('.settings__body > section .set-card__title').allTextContents();
      assert(order[0].includes('サウンド設定'), `サウンド設定は上部 ${order}`);
      const slider = page.locator('[data-sound-control="volume"]');
      assert(await slider.inputValue() === '40', '初期は40%');
      // スライダーを動かしている間（input）は鳴らさず、離したとき（change）に1回
      const vol = await soundsOf(page, () => slider.evaluate((el) => {
        for (const v of [50, 60, 70]) {
          el.value = String(v);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }));
      assert(ids(vol) === 'select', `音量の試聴は1回 ${ids(vol)}`);
      await waitSaved(page, { volume: 70 });
      assert((await page.locator('[data-sound-volume-value]').textContent()) === '70%', '音量の表示');
      assert(await page.evaluate(() => window.__patternBuilder.sound.getSettings().volume) === 70, '再生にも反映');
      await page.locator('[data-sound-control="preview-select"]').selectOption('perfect');
      const pv = await soundsOf(page, () => page.locator('[data-action="sound-preview"]').click());
      assert(played(pv) === 'perfect', `試聴 ${ids(pv)}`);
      const before = await page.evaluate(() => JSON.stringify(window.__patternBuilder.store.data.challengeRecords));
      assert(before === '{}', '試聴で記録は変わらない');
      // OFF：試聴は押せない・案内
      await page.locator('[data-action="sound-enabled"]').click();
      assert(await page.locator('[data-action="sound-preview"]').isDisabled(), 'OFF では試聴できない');
      assert(await page.locator('[data-sound-off]').count() === 1, 'ON にするよう案内');
      const offVol = await soundsOf(page, () => page.locator('[data-sound-control="volume"]').evaluate((el) => {
        el.value = '30';
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }));
      assert(played(offVol) === '', 'OFF のときは音量を変えても鳴らさない');
      const on = await soundsOf(page, () => page.locator('[data-action="sound-enabled"]').click());
      assert(played(on) === 'confirm', 'ON にすると確認の音');
      // 音量0%：鳴らさない
      await page.locator('[data-sound-control="volume"]').evaluate((el) => {
        el.value = '0';
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
      const zero = await soundsOf(page, () => page.locator('[data-action="issue-code"]').click());
      assert(played(zero) === '', '音量0%では鳴らさない');
      // 学習記録の削除：効果音の設定は残る
      await page.locator('[data-sound-control="volume"]').evaluate((el) => {
        el.value = '20';
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await waitSaved(page, { volume: 20 });
      await page.locator('[data-action="delete-records"]').click();
      await page.locator('.modal--confirm [data-action="ok"]').click();
      await page.locator('.modal--confirm [data-action="ok"]').click();
      await page.waitForFunction(() => document.querySelector('.set-message__text')?.textContent.includes('削除'));
      assert(JSON.stringify(await soundSettings(page)) === JSON.stringify({ enabled: true, volume: 20 }), '学習記録の削除では残る');
      // 設定の初期化：ON・40% に戻る
      await page.locator('[data-action="sound-enabled"]').click();
      await page.locator('[data-action="reset-settings"]').click();
      await page.locator('.modal--confirm [data-action="ok"]').click();
      await page.waitForFunction(() => document.querySelector('[data-sound-control="volume"]')?.value === '40');
      assert(JSON.stringify(await soundSettings(page)) === JSON.stringify({ enabled: true, volume: 40 }), '設定の初期化で ON・40%');
      assert(await page.locator('[data-action="sound-enabled"]').getAttribute('aria-checked') === 'true', '表示も ON');
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(shotDir, 'settings-sound-1024x768.png') });
    });
    await check('引継ぎ：旧形式（効果音の設定なし）のコードを読み込める。読み込みでは音を鳴らさず、称号獲得音も鳴らさない', async () => {
      const code = await page.evaluate(async () => {
        const { createDefaultSaveData } = await import('./js/storage/save-schema.js');
        const { encodeTransferCode } = await import('./js/storage/transfer-code.js');
        const d = createDefaultSaveData();
        delete d.settings.sound;
        d.challengeRecords['elementary6:counting-mixed:1'] = {
          attempts: 1, completedAttempts: 1, abandonedAttempts: 0, perfectCount: 1, currentStreak: 1, bestStreak: 1,
          lastPlayedAt: null, lastPerfectAt: null, unlockedTitles: ['perfect-title-01'],
        };
        return (await encodeTransferCode(d, { legacy: true })).code;
      });
      await page.locator('[data-import-code]').fill(code);
      await page.locator('[data-action="check-code"]').click();
      await page.waitForSelector('[data-compare]');
      const e = await soundsOf(page, async () => {
        await page.locator('[data-action="replace-records"]').click();
        await page.locator('.modal--confirm [data-action="ok"]').click();
        await page.waitForFunction(() => document.querySelector('.set-message__text')?.textContent.includes('完了'));
      });
      assert(!e.some((x) => ['titleUnlock', 'perfect', 'newRecord'].includes(x.id)), `称号の音は鳴らさない ${ids(e)}`);
      assert(JSON.stringify(await soundSettings(page)) === JSON.stringify({ enabled: true, volume: 40 }), '初期値を補う');
      const merged = await page.evaluate(() => window.__patternBuilder.store.data.challengeRecords['elementary6:counting-mixed']);
      assert(merged?.bestStreak === 1 && merged.perfectCount === 1 && merged.starCount === 1, `記録は残る（コースごとにまとめる） ${JSON.stringify(merged)}`);
    });
    await page.context().close();
  }

  // ---------------------------------------------------------------- 樹形図・表・テンキー・分数・正誤
  async function scenarioSoundPlay(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await page.locator('[data-course="junior2"]').click();
    await check('樹形図：＋はボタンの音、枝の追加は1回の操作で枝の追加音だけ。誤った枝（同じカードの重複）でも同じ音。1つ戻す・閉じる・倍率', async () => {
      await page.evaluate(() => window.__patternBuilder.startQuestions(['tree-007']));
      await page.waitForSelector('[data-action="plus"]');
      assert(ids(await soundsOf(page, () => page.locator('[data-action="plus"][data-id="root"]').click())) === 'tap', '＋');
      const a = await soundsOf(page, () => page.locator('.panel [data-choice="A"]').click());
      assert(ids(a) === 'build', `枝の追加 ${ids(a)}`);
      await page.waitForTimeout(300);
      const nodeCount = () => page.evaluate(() => Object.keys(window.__patternBuilder.run.answer.tree.nodes).length);
      const n0 = await nodeCount();
      const dup = await soundsOf(page, () => page.locator('.panel [data-choice="A"]').click());
      assert(ids(dup) === 'build', `誤った枝も同じ音 ${ids(dup)}`);
      assert(await nodeCount() === n0 + 1, '同じカードの枝（誤り）も追加できている');
      assert(ids(await soundsOf(page, () => page.locator('[data-action="undo"]').click().catch(() => null))) !== 'tap', '1つ戻す（パネル表示中は隠れている）');
      assert(ids(await soundsOf(page, () => page.locator('.panel [data-panel-action="close"]').click())) === 'cancel', '閉じる');
      assert(ids(await soundsOf(page, () => page.locator('[data-action="undo"]').click())) === 'undo', '1つ戻す');
      assert(ids(await soundsOf(page, () => page.locator('[data-action="zoom-out"]').click())) === 'tap', '倍率');
      assert(ids(await soundsOf(page, () => page.locator('[data-action="zoom-fit"]').click())) === 'tap', '全体');
      const hint = await soundsOf(page, () => page.locator('[data-action="hint"]').click());
      assert(ids(hint) === 'hint', `新しいヒント ${ids(hint)}`);
      assert(ids(await soundsOf(page, () => page.locator('[data-action="hint-close"]').click())) === 'cancel', 'ヒントを閉じる');
      assert(ids(await soundsOf(page, () => page.locator('[data-action="hint"]').click())) === 'tap', '表示済みのヒントを開き直す');
    });
    await check('表：正しいマスも条件に合わないマスも同じ選択の音・解除の音。不正解は1回だけ（強くしない）。キーボードとテンキーで同じ音を1回', async () => {
      await page.evaluate(() => window.__patternBuilder.startQuestions(['table-001']));
      await page.waitForSelector('[data-cell]');
      const st = await page.evaluate(() => {
        const { run } = window.__patternBuilder;
        const targets = run.model.targetOutcomeKeys.map((k) => run.model.canonicalCellByOutcome[k]);
        return { targets, other: run.model.cellOrder.find((k) => !targets.includes(k)) };
      });
      const s1 = await soundsOf(page, () => page.locator(`[data-cell="${st.targets[0]}"]`).click());
      const s2 = await soundsOf(page, () => page.locator(`[data-cell="${st.other}"]`).click());
      assert(ids(s1) === 'select' && ids(s2) === 'select', `正誤で音を変えない ${ids(s1)} / ${ids(s2)}`);
      // 不正解（2回とも同じ音）
      for (let k = 0; k < 2; k += 1) {
        const wrong = await soundsOf(page, () => page.locator('[data-action="check"]').click());
        assert(ids(wrong) === 'incorrect', `不正解 ${ids(wrong)}`);
        await page.locator('[data-action="feedback-close"]').click();
      }
      const ds = await soundsOf(page, () => page.locator(`[data-cell="${st.other}"]`).click());
      assert(ids(ds) === 'deselect', '解除');
      await fillCorrect(page);
      const ok = await soundsOf(page, () => page.locator('[data-action="check"]').click());
      assert(ids(ok) === 'stepCorrect', `途中のステップの正解 ${ids(ok)}`);
      await notBusy(page);
      await page.locator('[data-action="next-step"]').click();
      // かぞえる：キーボードの数字・Backspace と、画面のテンキー
      const k1 = await soundsOf(page, () => page.keyboard.press('7'));
      assert(ids(k1) === 'input', `キーボードの数字 ${ids(k1)}`);
      const k2 = await soundsOf(page, () => page.locator('.numpad__key[data-key="5"]').click());
      assert(ids(k2) === 'input', `テンキー ${ids(k2)}`);
      const k3 = await soundsOf(page, () => page.keyboard.press('Backspace'));
      assert(ids(k3) === 'erase', `Backspace ${ids(k3)}`);
      const k4 = await soundsOf(page, () => page.locator('.numpad__key[data-key="C"]').click());
      assert(ids(k4) === 'erase', 'C');
      const k5 = await soundsOf(page, () => page.locator('.numpad__key[data-key="C"]').click());
      assert(ids(k5) === '', '何も変わらないときは鳴らさない');
      await page.keyboard.press('6');
      const last = await soundsOf(page, () => page.keyboard.press('Enter'));
      assert(ids(last) === 'questionCorrect', `最後のステップ（全ステップ自力）は1問正解の音だけ ${ids(last)}`);
    });
    await check('正解を見る：正解の音は鳴らさず決定の音を1回。模範解答の枝・マスの音は鳴らさない', async () => {
      await page.evaluate(() => window.__patternBuilder.startQuestions(['tree-008']));
      await page.waitForSelector('[data-action="plus"]');
      for (let k = 0; k < 3; k += 1) {
        await page.locator('[data-action="plus"][data-id="root"]').click();
        await page.waitForTimeout(260);
        await page.locator('.panel [data-choice]').first().click();
        await page.locator('.panel [data-panel-action="close"]').click();
        await page.locator('[data-action="check"]').click();
        if (k < 2) await page.locator('[data-action="feedback-close"]').click();
      }
      const rv = await soundsOf(page, () => page.locator('[data-action="reveal"]').click());
      assert(ids(rv) === 'confirm', `正解を見る ${ids(rv)}`);
    });
    await check('確率：分数の入力・分母へ・約分不足は注意の音（不正解の音ではない）・約分する・1問正解', async () => {
      await page.evaluate(() => window.__patternBuilder.startQuestions(['prob-table-001']));
      await page.waitForSelector('[data-cell]');
      await fillCorrect(page);
      await page.locator('[data-action="check"]').click();
      await notBusy(page);
      await page.locator('[data-action="next-step"]').click();
      await page.waitForSelector('.fpad');
      assert(ids(await soundsOf(page, () => page.locator('.fpad .numpad__key[data-key="6"]').click())) === 'input', '分子');
      assert(ids(await soundsOf(page, () => page.locator('[data-action="fraction-switch"]').click())) === 'tap', '分母へ');
      for (const k of ['3', '6']) await page.keyboard.press(k);
      const close = await soundsOf(page, () => page.keyboard.press('Enter'));
      assert(ids(close) === 'confirm', `Enter で決定 ${ids(close)}`);
      const soft = await soundsOf(page, () => page.keyboard.press('Enter'));
      assert(ids(soft) === 'softError', `約分不足 ${ids(soft)}`);
      await page.locator('[data-action="probability-open"]').click();
      await page.waitForSelector('[data-action="fraction-reduce"]:not([disabled])');
      const red = await soundsOf(page, () => page.locator('[data-action="fraction-reduce"]').click());
      assert(ids(red) === 'reduce', `約分する ${ids(red)}`);
      assert(await page.locator('[data-action="fraction-reduce"]').isDisabled(), 'これ以上約分できない');
      await page.keyboard.press('Enter');
      const fin = await soundsOf(page, () => page.keyboard.press('Enter'));
      assert(ids(fin) === 'questionCorrect', `約分不足は誤答に数えないので1問正解 ${ids(fin)}`);
    });
    await check('トレーニング完了：結果画面で1回。解説を開いて閉じても鳴らさない', async () => {
      await page.evaluate(() => window.__patternBuilder.startQuestions(['tree-001']));
      const done = await soundsOf(page, async () => {
        await solveQuestion(page);
        await page.waitForSelector('.result');
      });
      assert(done.filter((x) => x.id === 'trainingComplete').length === 1, `完了の音 ${ids(done)}`);
      const again = await soundsOf(page, async () => {
        await page.locator('.qresult__explain').first().click();
        await page.waitForSelector('.modal');
        await page.locator('.modal .modal__actions button').last().click();
      });
      assert(!again.some((x) => x.id === 'trainingComplete'), '結果画面に戻っても鳴らさない');
    });
    await page.context().close();
  }

  // ---------------------------------------------------------------- パーフェクトチャレンジ・レッスン
  async function scenarioSoundChallenge(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('チャレンジ：開始の音・PERFECT! のあとに称号獲得音（3つを同時に鳴らさない）。演出中に画面を離れると続きの音を取り消す', async () => {
      await page.locator('[data-course="junior2"]').click();
      await openTitleMode(page, 'challenge');
      await page.waitForSelector('.challenge-setup');
      const start = await soundsOf(page, async () => {
        await page.locator('[data-action="challenge-start"]').click();
        await page.waitForSelector('[data-challenge-progress]');
      });
      assert(ids(start) === 'start', `開始の音だけ ${ids(start)}`);
      for (let i = 0; i < 4; i += 1) await solveQuestion(page);
      const fan = await soundsOf(page, async () => {
        await solveQuestion(page);
        await page.waitForSelector('.ch-result');
      }, 1600);
      const tail = fan.map((x) => x.id).filter((x) => ['perfect', 'newRecord', 'titleUnlock', 'trainingComplete'].includes(x));
      assert(tail.join(',') === 'perfect,titleUnlock', `PERFECT! → 称号獲得（自己ベストの音は追加しない） ${tail}`);
      const at = (id) => fan.find((x) => x.id === id).at;
      assert(at('titleUnlock') - at('perfect') >= 1000, '同時に鳴らさない');
      // 2回目：称号獲得の音の予約中に画面を離れる
      await page.locator('[data-action="challenge-again"]').click();
      await page.waitForSelector('[data-challenge-progress]');
      for (let i = 0; i < 4; i += 1) await solveQuestion(page);
      const leave = await soundsOf(page, async () => {
        await solveQuestion(page);
        await page.waitForSelector('.ch-result');
        await page.locator('.ch-result [data-action="title"]').click();
        await page.waitForSelector('.title');
      }, 1500);
      assert(leave.some((x) => x.id === 'perfect'), 'PERFECT!');
      assert(!leave.some((x) => x.id === 'titleUnlock'), `画面を離れたら続きの音を取り消す ${ids(leave)}`);
    });
    await check('チャレンジのヒントの確認：開く（ボタンの音）・もう少し考える（閉じる音）・ヒントを見る（ヒントの音だけ）。資格を失っても専用の失敗音はない', async () => {
      await openTitleMode(page, 'challenge');
      await page.waitForSelector('.challenge-setup');
      await page.locator('[data-action="challenge-start"]').click();
      await page.waitForSelector('[data-challenge-progress]');
      const open = await soundsOf(page, () => page.locator('[data-action="hint"]').click());
      assert(ids(open) === 'tap', `確認ダイアログを開く ${ids(open)}`);
      assert(ids(await soundsOf(page, () => page.locator('.modal--confirm [data-action="cancel"]').click())) === 'cancel', 'もう少し考える');
      await page.locator('[data-action="hint"]').click();
      const see = await soundsOf(page, async () => {
        await page.locator('.modal--confirm [data-action="ok"]').click();
        await page.waitForSelector('.hint-card');
      });
      assert(ids(see) === 'hint', `ヒントを見る：ヒントの音だけ ${ids(see)}`);
      for (let i = 0; i < 5; i += 1) await solveQuestion(page);
      await page.waitForSelector('.ch-result');
      const log = await page.evaluate(() => window.__patternBuilder.sound.log.map((x) => x.id));
      assert(log.at(-1) === 'trainingComplete', `CHALLENGE COMPLETE! はトレーニング完了の音 ${log.slice(-3)}`);
    });
    await page.context().close();
  }

  async function scenarioSoundLesson(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await page.locator('[data-course="junior2"]').click();
    await check('レッスン：開始・ページの移動・予想の問い（どれを選んでも同じ音）・選択問題の正解・不正解・完了済みのページに戻っても目標達成の音は鳴らさない', async () => {
      const st = await soundsOf(page, () => page.evaluate(() => window.__patternBuilder.startLesson('lesson-09')));
      assert(ids(st) === 'start', '開始');
      assert(ids(await soundsOf(page, () => page.locator('[data-action="lesson-next"]').click())) === 'page', '次へ');
      const pr = await soundsOf(page, () => page.locator('[data-option="half"]').click());
      assert(ids(pr) === 'select', `予想（ちがう答え）でも選択の音 ${ids(pr)}`);
      assert(ids(await soundsOf(page, () => page.locator('[data-action="lesson-prev"]').click())) === 'page', '前へ');
      await page.evaluate(() => window.__patternBuilder.startLesson('lesson-05'));
      await page.evaluate(() => { const ls = window.__patternBuilder.lessonScreen; ls.session.currentPageIndex = 6; ls.render(); });
      await page.waitForSelector('[data-choice-question="q1"]');
      assert(ids(await soundsOf(page, () => page.locator('[data-choice-question="q1"] [data-option="no"]').click())) === 'incorrect', '選択問題の不正解');
      assert(ids(await soundsOf(page, () => page.locator('[data-choice-question="q1"] [data-option="yes"]').click())) === 'stepCorrect', '選択問題の正解');
      // 操作体験：目標を達成したら目標達成の音（枝の追加音より優先）。完了済みのページに戻っても鳴らさない
      await page.evaluate(() => window.__patternBuilder.startLesson('lesson-01'));
      await page.waitForSelector('[data-screen="lesson"]');
      // 操作体験のページ（LESSON 01 の4ページ目：樹形図の空欄）まで進める
      for (let i = 0; i < 3; i += 1) await completeLessonPage(page, 'sound L01');
      const goal = await soundsOf(page, () => completeLessonPage(page, 'sound L01 操作体験'));
      const ok = goal.filter((x) => x.id === 'stepCorrect');
      assert(ok.length === 1, `目標達成の音は1回 ${ids(goal)}`);
      assert(goal.some((x) => x.id === 'build'), '空欄をうめる音');
      // 操作体験のページでは入力パネルが「前へ」を隠すことがあるので、「前へ」と同じ処理を呼ぶ
      const back = await soundsOf(page, () => page.evaluate(() => window.__patternBuilder.lessonScreen.prev()));
      assert(ids(back) === 'page', `完了済みのページに戻ってもページの音だけ ${ids(back)}`);
    });
    await page.context().close();
  }

  // ---------------------------------------------------------------- 画面の大きさ
  async function scenarioSoundResponsive(browser) {
    for (const size of SIZES) {
      const tag = `${size.width}x${size.height}`;
      await check(`[${tag}] 効果音のボタンがタイトル・プレイ・レッスンの画面内にあり、作業エリアの高さを変えない`, async () => {
        const page = await newPage(browser, size);
        await assertInViewport(page, '.title__sound', `${tag} タイトル`);
        await page.evaluate(() => window.__patternBuilder.startQuestions(['tree-007']));
        await page.waitForSelector('.play-header__sound');
        await assertInViewport(page, '.play-header__sound', `${tag} プレイ`);
        await assertInViewport(page, '.play-header__help', `${tag} あそびかた`);
        await assertNoHorizontalOverflow(page, `${tag} プレイ`);
        const box = await page.locator('.play-header__sound').boundingBox();
        assert(box.width >= 36 && box.height >= 36, `${tag} ボタンの大きさ ${JSON.stringify(box)}`);
        if (size.width < 600 && size.height > size.width) {
          const ratio = await page.evaluate(() => document.querySelector('.play-work').getBoundingClientRect().height / window.innerHeight);
          assert(Math.abs(ratio - 0.44) < 0.02, `${tag} 作業エリア44% (${ratio.toFixed(3)})`);
        }
        if ([390, 844, 1024].includes(size.width)) await page.screenshot({ path: path.join(shotDir, `sound-play-${tag}.png`) });
        // クイックミュートで学習の状態は変わらない
        const before = await page.evaluate(() => JSON.stringify(window.__patternBuilder.run.answer));
        await page.locator('.play-header__sound').click();
        assert(await page.evaluate(() => JSON.stringify(window.__patternBuilder.run.answer)) === before, '解答の状態は変わらない');
        assert(await page.locator('.play-header__sound').getAttribute('aria-pressed') === 'false', 'OFF');
        await page.evaluate(() => window.__patternBuilder.startLesson('lesson-01'));
        await page.waitForSelector('.lesson-header .sound-toggle');
        await assertInViewport(page, '.lesson-header .sound-toggle', `${tag} レッスン`);
        assert(await page.locator('.lesson-header .sound-toggle').getAttribute('aria-pressed') === 'false', 'ほかの画面でも OFF');
        await assertNoHorizontalOverflow(page, `${tag} レッスン`);
        await page.context().close();
      });
    }
  }

  return {
    scenarioSoundSettings, scenarioSoundPlay, scenarioSoundChallenge, scenarioSoundLesson, scenarioSoundResponsive,
  };
}
