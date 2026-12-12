/**
 * 第8-A段階（発展学習「計算で求めよう！ ～順列・組合せ～」Ver. 0.9.0）のブラウザでの動作確認。smoke.mjs から読み込んで使う（PB_ONLY=advanced）。
 * - タイトル画面：確率実験室の横に「発展学習」のカード（両方のコース）。主要な5つのモードはそのまま
 * - 発展学習メニュー → 計算で求めよう！ → チュートリアル（小6は7つ、中2は8つ）・問題演習
 * - 問題演習（じっくりモード）：公式の入力（n・r のダイアログ）→ 式をひろげる → 展開式の入力 → 自動計算 → 答え合わせ
 *   P・C の取り違え（展開は正しい）・展開式の誤り・構文エラー（誤答にしない）・結果画面（◎○△・解き直し）
 * - 立式モード：展開式なしで答え合わせ。自動計算では自動で展開
 * - トークンの編集（タップして変更・削除）、元に戻す・やり直す
 * - チュートリアル：PC-03 を最後まで進めて LESSON COMPLETE!
 * - 発展学習では localStorage に何も保存しない（学習記録も変わらない）
 * - 開発者確認画面の「発展学習」タブ（チュートリアル・生成・数式エンジン・判定ケース・一括検証）
 * - 12の画面サイズで横にはみ出さず、答え合わせ・自動計算のボタンに届く。画面の向きを変えても入力が残る
 * 実機・Safari・Firefox・音が実際に聞こえるかは、ここでは確認しない（ヘッドレスの Chrome）。
 */
import path from 'node:path';
import { openTitleMode, revealTitleMode } from './title-menu.mjs';

const SIZES = [
  { width: 320, height: 568 }, { width: 360, height: 740 }, { width: 390, height: 844 },
  { width: 568, height: 320 }, { width: 667, height: 375 }, { width: 844, height: 390 }, { width: 932, height: 430 },
  { width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1024, height: 1366 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 },
];

export function advancedScenarios(hp) {
  const {
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir,
  } = hp;

  async function setGrade(page, grade) {
    await page.evaluate(() => window.__patternBuilder.showTitle());
    await page.locator(`[data-course="${grade}"]`).click();
    await page.waitForSelector(`[data-course="${grade}"][aria-pressed="true"]`);
    // 学習コースの保存（非同期）が終わるまで待つ（localStorage を比べる前に書き込みを済ませる）
    await page.waitForFunction((g) => JSON.parse(localStorage.getItem('pattern-builder:save:v1') ?? '{}').settings?.selectedGrade === g, grade);
  }
  const storage = (page) => page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));

  /** テンプレートとシードを指定した問題で演習を始める */
  async function startWith(page, list, settings = {}) {
    await page.evaluate(async ({ items, s }) => {
      const gen = await import(new URL('js/advanced/generators/pc-generator.js', location.href).href);
      const questions = items.map(([t, d, seed]) => gen.generateByTemplate(t, d, seed));
      await window.__patternBuilder.startPcPractice({ questionCount: questions.length, ...s }, { questions });
    }, { items: list, s: settings });
    await page.waitForSelector('[data-pcw]');
  }
  const current = (page) => page.evaluate(() => {
    const s = window.__patternBuilder.pc.session;
    const q = s.questions[s.index].question;
    return { params: q.params, expected: q.expected, answer: q.answer.value, template: q.templateId };
  });

  /** 公式（P・C・!・整数）を入力パネルから入れる */
  async function addFormula(page, type, values) {
    await page.locator(`[data-pcw-add="${type}"]`).first().click();
    await page.waitForSelector('.modal--pcw-formula');
    for (let i = 0; i < values.length; i += 1) {
      if (i > 0) await page.keyboard.press('ArrowRight');
      await page.keyboard.type(String(values[i]));
    }
    await page.keyboard.press('Enter');
    await page.waitForSelector('.modal--pcw-formula', { state: 'detached' });
  }
  const falling = (n, r) => Array.from({ length: r }, (_, i) => n - i);
  /** 展開式の入力枠を順に埋める（画面上の並び：分子 → 分母） */
  async function fillSlots(page, values) {
    for (let i = 0; i < values.length; i += 1) {
      const slot = page.locator('.pcw-exp [data-slot]').nth(i);
      await slot.scrollIntoViewIfNeeded();
      await slot.click();
      await page.keyboard.type(String(values[i]));
    }
  }
  async function expand(page) {
    await page.locator('[data-action="pcw-expand"]').click();
    await page.waitForSelector('.pcw-exp [data-slot]');
  }
  async function judge(page) {
    await page.locator('[data-action="pcw-judge"]').scrollIntoViewIfNeeded();
    await page.locator('[data-action="pcw-judge"]').click();
    await page.waitForSelector('[data-pcw-verdict], [data-pcw-errors]');
    return page.locator('[data-pcw-verdict]').first().getAttribute('data-pcw-verdict').catch(() => null);
  }
  async function autoCalc(page) {
    await page.locator('[data-action="pcw-autocalc"]').scrollIntoViewIfNeeded();
    await page.locator('[data-action="pcw-autocalc"]').click();
    await page.waitForSelector('[data-pcw-calc]');
    if (await page.locator('[data-action="pcw-calc-skip"]').count()) await page.locator('[data-action="pcw-calc-skip"]').click();
    return page.locator('[data-pcw-calc]').first().getAttribute('data-pcw-calc');
  }
  const clearFormula = async (page) => {
    await page.locator('[data-action="pcw-clear"]').click();
    if (await page.locator('.modal--confirm').count()) {
      await page.locator('.modal--confirm [data-action="ok"]').click();
      await page.waitForSelector('.modal--confirm', { state: 'detached' });
    }
  };

  // ---------------------------------------------------------------- タイトル・メニュー
  async function scenarioTitleMenu(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('発展学習：タイトル画面のカード（両方のコース・「学ぶ」の中の確率実験室の次）', async () => {
      for (const grade of ['elementary6', 'junior2']) {
        await setGrade(page, grade);
        const ids = await page.locator('.title__mode-panel--learn .menu-card').evaluateAll((els) => els.map((e) => e.dataset.action));
        assert(ids.join(',') === 'lessons,training,lab,advanced', `${grade}：${ids}`);
        assert(await page.locator('.title__mode-panel .menu-card').count() === 7, '主要な7つのモード');
        const text = await page.locator('[data-action="advanced"]').textContent();
        assert(text.includes('発展学習') && !text.includes('ADVANCED LEARNING') && text.includes('もう一歩先の数学にチャレンジ！'), text);
      }
      await assertNoHorizontalOverflow(page, 'タイトル');
      await page.screenshot({ path: path.join(shotDir, 'adv-title-1024x768.png') });
    });
    await check('発展学習：メニュー → 計算で求めよう！・入試チャレンジ（Ver. 0.9.1。未実装のカードは出さない）', async () => {
      // コースの切り替えは設定として保存されるので、発展学習の画面だけで比べる
      let before = await storage(page);
      await openTitleMode(page, 'advanced');
      await page.waitForSelector('.hatten-menu');
      assert(await page.locator('.hatten-menu .hatten-card').count() === 2, 'カードは「計算で求めよう！」「入試チャレンジ」');
      const menuText = await page.locator('.hatten-menu').textContent();
      assert(!/間違い探し|解き方を選ぼう/.test(menuText), '未実装のカードは出さない');
      await page.screenshot({ path: path.join(shotDir, 'adv-menu-1024x768.png') });
      await page.locator('[data-action="pc"]').click();
      await page.waitForSelector('.hatten-pc-menu');
      assert(await page.locator('[data-action="pc-tutorial"]').count() === 1 && await page.locator('[data-action="pc-practice"]').count() === 1, '2つのカード');
      await page.locator('[data-action="pc-tutorial"]').click();
      await page.waitForSelector('.hatten-lessons');
      assert(await page.locator('[data-pc-lesson]').count() === 8, '中学2年生以上：8つ');
      await page.locator('.hatten-lessons [data-action="back"]').click();
      await page.waitForSelector('.hatten-pc-menu');
      await page.locator('[data-action="pc-practice"]').click();
      await page.waitForSelector('.hatten-setup');
      const sel = async (f) => page.locator(`[data-pc-field="${f}"] .is-selected`).first().getAttribute('data-pc-option');
      assert(await sel('count') === '5' && await sel('mode') === 'jikkuri' && await sel('difficulty') === '1', '初期設定：5問・じっくり・★');
      assert(await page.locator('[data-pc-category="pc-probability"]').isDisabled(), '★では確率のカテゴリは選べない');
      await page.locator('[data-pc-field="difficulty"] [data-pc-option="2"]').click();
      assert(!(await page.locator('[data-pc-category="pc-probability"]').isDisabled()), '★★では選べる');
      await page.screenshot({ path: path.join(shotDir, 'adv-setup-1024x768.png') });
      assert(await storage(page) === before, 'localStorage は変わらない（中2）');
      await setGrade(page, 'elementary6');
      before = await storage(page);
      await openTitleMode(page, 'advanced');
      await page.locator('[data-action="pc"]').click();
      await page.locator('[data-action="pc-tutorial"]').click();
      await page.waitForSelector('.hatten-lessons');
      assert(await page.locator('[data-pc-lesson]').count() === 7, '小学6年生以上：7つ（PC-08 は出さない）');
      assert(await page.locator('[data-pc-lesson="PC-08"]').count() === 0, 'PC-08 なし');
      await page.locator('.hatten-lessons [data-action="back"]').click();
      await page.locator('[data-action="pc-practice"]').click();
      await page.waitForSelector('.hatten-setup');
      assert(await page.locator('[data-pc-category="pc-probability"]').count() === 0, '小学6年生以上には確率のカテゴリがない');
      assert(await storage(page) === before, 'localStorage は変わらない');
    });
    await page.context().close();
  }

  // ---------------------------------------------------------------- 問題演習（じっくりモード）
  async function scenarioPracticeJikkuri(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await setGrade(page, 'junior2');
    const before = await storage(page);
    const recordsBefore = await page.evaluate(() => JSON.stringify(window.__patternBuilder.store.data));
    await check('問題演習（じっくり）：P・Cの取り違え → 展開は正しいと伝える → C で正解', async () => {
      await startWith(page, [['combination-formula', 1, 4], ['combination-formula', 1, 9], ['permutation-formula', 1, 2]], { mode: 'jikkuri' });
      const q = await current(page);
      const { n, r } = q.params;
      assert(await page.locator('[data-pc-progress]').count() === 1, '進み具合');
      // まず P で立式（展開は正しく）
      await addFormula(page, 'permutation', [n, r]);
      assert(await page.locator('[data-action="pcw-judge"]').count() === 1, '答え合わせのボタン');
      await expand(page);
      assert(await page.locator('.pcw-exp [data-slot]').count() === r, `${n}P${r} の入力枠は r 個`);
      await fillSlots(page, falling(n, r));
      const verdict = await judge(page);
      assert(verdict === 'incorrect', `判定 ${verdict}`);
      const msg = await page.locator('[data-pcw-judge]').textContent();
      assert(msg.includes('展開は正しくできている'), `展開をほめる：${msg}`);
      await page.screenshot({ path: path.join(shotDir, 'adv-judge-pc-confusion-1024x768.png') });
      // C に直す（全部消して入れ直す）
      await clearFormula(page);
      await addFormula(page, 'combination', [n, r]);
      await expand(page);
      assert(await page.locator('.pcw-exp [data-slot]').count() === r * 2, `${n}C${r} の入力枠は分子 r・分母 r`);
      // 分子をわざと間違える → 展開式の誤り
      const wrongNum = falling(n, r);
      wrongNum[r - 1] -= 1;
      await fillSlots(page, [...wrongNum, ...falling(r, r)]);
      assert(await autoCalc(page) === 'ok', '自動計算は誤った展開式でもできる');
      const calcText = await page.locator('[data-pcw-calc]').textContent();
      assert(calcText.includes('展開式として入力した式の計算'), `誤りの展開式を公式と＝で結ばない：${calcText}`);
      assert(await page.locator('[data-pcw-verdict]').count() === 0, '自動計算では答え合わせをしない');
      const v2 = await judge(page);
      assert(v2 === 'incorrect', `展開の誤り ${v2}`);
      assert((await page.locator('[data-pcw-judge]').textContent()).includes('の分子'), '分子の誤りを伝える');
      // 分子を直す
      await fillSlots(page, []);
      const lastNum = page.locator('.pcw-exp [data-slot]').nth(r - 1);
      await lastNum.click();
      await page.keyboard.press('Backspace');
      await page.keyboard.press('Backspace');
      await page.keyboard.type(String(n - r + 1));
      assert(await autoCalc(page) === 'ok', '自動計算');
      assert((await page.locator('[data-pcw-calc]').textContent()).replace(/,/g, '').includes(q.answer), `計算結果 ${q.answer}`);
      await page.screenshot({ path: path.join(shotDir, 'adv-autocalc-1024x768.png') });
      assert(await judge(page) === 'correct', '正解');
      assert(!/\bnull\b|\bundefined\b|NaN/.test(await page.locator('.hatten').first().textContent()), '画面に null・undefined・NaN の文字がない');
      await page.screenshot({ path: path.join(shotDir, 'adv-correct-1024x768.png') });
      await page.locator('[data-action="pc-next"]').click();
      await page.waitForFunction(() => window.__patternBuilder.pc.session.index === 1);
    });
    await check('入力パネル：横6×縦4（整数ボタンなし・0〜9）・数字キーでけたが増える・⌫ は1けたずつ', async () => {
      const labels = await page.locator('[data-pcw-panel] .pcw-keys > .pcw-key').evaluateAll((els) => els.map((e) => e.dataset.pcwDigit ?? e.dataset.action ?? e.dataset.pcwOp ?? e.dataset.pcwParen ?? e.dataset.pcwAdd));
      assert(JSON.stringify(labels) === JSON.stringify(['pcw-undo', '1', '2', '3', '4', '5', 'pcw-redo', '6', '7', '8', '9', '0', '(', ')', '+', '-', '*', '/', 'pcw-clear', 'permutation', 'combination', 'factorial', 'fraction', 'pcw-backspace']), `キーの並び ${labels}`);
      assert(await page.locator('[data-pcw-add="integer"]').count() === 0, '整数ボタンがない');
      const cols = await page.locator('[data-pcw-panel] .pcw-keys').evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length);
      assert(cols === 6, `6列 ${cols}`);
      await page.locator('[data-pcw-digit="1"]').click();
      await page.locator('[data-pcw-digit="2"]').click();
      let st = (await page.locator('[data-pcw-expr] [data-token-id]').allTextContents()).join('|');
      assert(st === '12', `12 になる ${st}`);
      const expandCls = () => page.locator('[data-action="pcw-expand"]').getAttribute('class');
      assert(!/btn--primary|is-attention/.test(await expandCls()), `数だけの式では「式をひろげる」に色をつけない ${await expandCls()}`);
      await page.locator('[data-action="pcw-backspace"]').click();
      st = (await page.locator('[data-pcw-expr] [data-token-id]').allTextContents()).join('|');
      assert(st === '1', `⌫ で 1 ${st}`);
      await page.locator('[data-action="pcw-clear"]').click();
      assert(await page.locator('[data-pcw-expr] [data-token-id]').count() === 0, 'クリアで空');
      await page.locator('[data-pcw-digit="4"]').click();
      await page.locator('[data-pcw-op="*"]').click();
      await page.locator('[data-pcw-digit="3"]').click();
      assert(!/btn--primary/.test(await expandCls()), '4×3 では色をつけない');
      await page.locator('[data-pcw-op="*"]').click();
      await addFormula(page, 'factorial', [3]);
      assert(/btn--primary/.test(await expandCls()), `n! を入れると色がつく ${await expandCls()}`);
      await page.locator('[data-action="pcw-clear"]').click();
    });
    await check('問題演習（じっくり）：構文エラーは誤答にしない・トークンの編集・元に戻す／やり直す', async () => {
      const q = await current(page);
      const { n, r } = q.params;
      await addFormula(page, 'combination', [n, r]);
      await page.locator('[data-pcw-op="+"]').click();
      await page.locator('[data-action="pcw-judge"]').click();
      await page.waitForSelector('[data-pcw-errors]');
      assert(await page.locator('[data-pcw-verdict]').count() === 0, '構文エラーでは判定しない');
      assert((await page.locator('[data-pcw-errors]').textContent()).includes('演算記号'), '演算記号で終わっている');
      await page.locator('[data-action="pcw-undo"]').click();
      assert(await page.locator('[data-pcw-errors]').count() === 0 || !(await page.locator('[data-pcw-errors]').isVisible()), '元に戻すとエラーが消える');
      assert(await page.locator('[data-pcw-expr] [data-token-id]').count() === 1, '元に戻す → 公式だけ');
      await page.locator('[data-action="pcw-redo"]').click();
      assert(await page.locator('[data-pcw-expr] [data-token-id]').count() === 2, 'やり直す → ＋ が戻る');
      await page.locator('[data-action="pcw-undo"]').click();
      // トークンをタップして r を変更（いったん r+1 → 戻す）
      await page.locator('[data-pcw-expr] [data-token-select]').first().click();
      await page.waitForSelector('[data-pcw-token-menu]');
      await page.locator('[data-action="pcw-token-edit"]').click();
      await page.waitForSelector('.modal--pcw-formula');
      await page.locator('[data-pcw-field="r"]').click();
      await page.keyboard.press('Backspace');
      await page.keyboard.press('Backspace');
      await page.keyboard.type(String(r));
      await page.keyboard.press('Enter');
      await page.waitForSelector('.modal--pcw-formula', { state: 'detached' });
      await expand(page);
      await fillSlots(page, [...falling(n, r), ...falling(r, r)]);
      assert(await judge(page) === 'correct', '正解');
      await page.locator('[data-action="pc-next"]').click();
      await page.waitForFunction(() => window.__patternBuilder.pc.session.index === 2);
    });
    await check('問題演習（じっくり）：ヒント → 解説を見て答える → 結果画面（◎○△・解き直し）。記録は保存しない', async () => {
      const q = await current(page);
      const { n, r } = q.params;
      await page.locator('[data-action="pc-hint"]').click();
      await page.waitForSelector('.modal--pc-hint');
      assert(await page.locator('[data-pc-hint-level]').count() === 0, 'ヒントは押すまで見せない');
      await page.locator('[data-action="pc-hint-next"]').click();
      await page.waitForSelector('[data-pc-hint-level="1"]');
      await page.keyboard.press('Escape');
      await page.waitForSelector('.modal', { state: 'detached' }).catch(() => {});
      await page.locator('[data-action="pc-explanation"]').click();
      await page.waitForSelector('[data-pc-explanation]');
      await page.keyboard.press('Escape');
      await page.waitForSelector('[data-pc-explanation]', { state: 'detached' }).catch(() => {});
      await addFormula(page, 'permutation', [n, r]);
      await expand(page);
      await fillSlots(page, falling(n, r));
      assert(await judge(page) === 'correct', '正解');
      await page.locator('[data-action="pc-finish"]').click();
      await page.waitForSelector('.hatten-result');
      const marks = await page.locator('[data-pc-mark]').evaluateAll((els) => els.map((e) => e.dataset.pcMark));
      assert(marks.join('') === '○◎△', `結果の記号 ${marks}`);
      assert((await page.locator('[data-pc-stat="first"]').textContent()).includes('1問'), '初回正解1問');
      assert((await page.locator('[data-pc-stat="expansion"]').count()) === 1, '展開式の初回正解を表示');
      assert(await page.locator('[data-action="pc-retry"]').count() === 1, '解き直し');
      await page.screenshot({ path: path.join(shotDir, 'adv-result-1024x768.png') });
      assert(await storage(page) === before, 'localStorage は変わらない');
      assert(await page.evaluate(() => JSON.stringify(window.__patternBuilder.store.data)) === recordsBefore, '学習記録は変わらない');
      await page.locator('[data-action="pc-retry"]').click();
      await page.waitForSelector('[data-pcw]');
      assert(await page.evaluate(() => window.__patternBuilder.pc.session.questions.length) === 2, '解き直しは2問');
    });
    await page.context().close();
  }

  // ---------------------------------------------------------------- 立式モード・確率
  async function scenarioFormulaMode(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    await setGrade(page, 'junior2');
    await check('問題演習（立式モード）：展開式なしで答え合わせ。自動計算では自動で展開する。確率の分数', async () => {
      await startWith(page, [['word-selection', 2, 3], ['probability-simultaneous-draw', 2, 5]], { mode: 'formula' });
      const q = await current(page);
      const { n, r } = q.params;
      await addFormula(page, 'combination', [n, r]);
      assert(await page.locator('[data-action="pcw-expand"]').count() === 0 || !(await page.locator('[data-action="pcw-expand"]').isVisible()), '立式モードでは「式をひろげる」は不要');
      assert(await autoCalc(page) === 'ok', '自動計算');
      const calc = await page.locator('[data-pcw-calc]').textContent();
      assert(calc.includes('公式の値を入れて計算') || calc.includes('×'), `自動で展開：${calc}`);
      assert(await judge(page) === 'correct', '正解');
      await page.locator('[data-action="pc-next"]').click();
      await page.waitForFunction(() => window.__patternBuilder.pc.session.index === 1);
      const p = await current(page);
      const { red, white } = p.params;
      // 分数：分子に redC2、分母に (red+white)C2
      await page.locator('[data-pcw-add="fraction"]').click();
      await addFormula(page, 'combination', [red, 2]);
      await page.locator('[data-pcw-place$=":denominator"]').first().click();
      await addFormula(page, 'combination', [red + white, 2]);
      assert(await autoCalc(page) === 'ok', '確率の自動計算');
      assert(await judge(page) === 'correct', `確率の正解 ${p.expected}`);
      await page.screenshot({ path: path.join(shotDir, 'adv-probability-1366x768.png') });
    });
    await page.context().close();
  }

  // ---------------------------------------------------------------- チュートリアル
  async function scenarioLesson(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await setGrade(page, 'junior2');
    await check('チュートリアル：PC-03 を最後まで（確認問題は「答えを見る」でも進める）→ LESSON COMPLETE!', async () => {
      const before = await storage(page);
      await page.evaluate(() => window.__patternBuilder.startPcLesson('PC-03'));
      await page.waitForSelector('[data-pc-lesson-id="PC-03"]');
      const pages = await page.evaluate(() => window.__patternBuilder.pc.lesson.lesson.pages.length);
      for (let i = 0; i < pages; i += 1) {
        await page.waitForSelector(`[data-pc-lesson-page="${i + 1}"]`);
        await assertNoHorizontalOverflow(page, `PC-03 ${i + 1}ページ`);
        if (i === 0) await page.screenshot({ path: path.join(shotDir, 'adv-lesson-pc03-1024x768.png') });
        const nextSel = i === pages - 1 ? '[data-action="pcl-complete"]' : '[data-action="pcl-next"]';
        for (let guard = 0; guard < 20 && await page.locator(nextSel).isDisabled(); guard += 1) {
          if (await page.locator('[data-action="pcl-next-question"]').count()) {
            await page.locator('[data-action="pcl-next-question"]').click();
            continue;
          }
          await page.locator('[data-action="pcl-reveal"]').click();
          await page.waitForSelector('.modal--pc-explanation');
          await page.keyboard.press('Escape');
          await page.waitForSelector('.modal--pc-explanation', { state: 'detached' });
        }
        if (await page.locator(nextSel).isDisabled()) {
          const info = await page.evaluate(() => ({ html: document.querySelector('.pcl-ex')?.outerHTML.slice(0, 400), modal: Boolean(document.querySelector('.modal')) }));
          throw new Error(`${i + 1}ページで次へ進めない ${JSON.stringify(info)}`);
        }
        await page.locator(nextSel).click();
      }
      await page.waitForSelector('[data-pc-lesson-complete="PC-03"]');
      assert((await page.locator('[data-pc-lesson-complete]').textContent()).includes('LESSON COMPLETE!'), 'LESSON COMPLETE!');
      await page.screenshot({ path: path.join(shotDir, 'adv-lesson-complete-1024x768.png') });
      assert(await storage(page) === before, 'localStorage は変わらない');
    });
    await check('チュートリアル：PC-01 の確認問題（じっくりモードの作業エリア）で正解すると次へ進める', async () => {
      await page.evaluate(() => window.__patternBuilder.startPcLesson('PC-01'));
      await page.waitForSelector('[data-pc-lesson-id="PC-01"]');
      let found = false;
      for (let i = 0; i < 8 && !found; i += 1) {
        if (await page.locator('.pcl-ex [data-pcw]').count()) { found = true; break; }
        if (await page.locator('[data-action="pcl-next"]').isDisabled()) {
          await page.locator('[data-action="pcl-reveal"]').click();
          await page.keyboard.press('Escape');
          await page.waitForSelector('.modal--pc-explanation', { state: 'detached' });
        }
        if (!(await page.locator('[data-action="pcl-next"]').count())) break;
        await page.locator('[data-action="pcl-next"]').click();
      }
      assert(found, '作業エリアのある確認問題がある');
      assert(await page.locator('[data-action="pcl-next"], [data-action="pcl-complete"]').first().isDisabled(), '正解するまで次へは無効');
    });
    await page.context().close();
  }

  // ---------------------------------------------------------------- 開発者確認画面
  async function scenarioDeveloper(browser) {
    const dev = await newPage(browser, { width: 1366, height: 900 }, { touch: false });
    await check('開発者確認：発展学習タブ（チュートリアル・生成・数式エンジン・判定ケース・一括検証）', async () => {
      for (let i = 0; i < 7; i += 1) await dev.locator('[data-credit]').click();
      await dev.waitForSelector('[data-dev-panel]', { timeout: 10000 });
      await dev.locator('[data-dev-tab="advanced"]').click();
      await dev.waitForSelector('[data-dev-section="adv-lessons"]');
      assert(await dev.locator('[data-dev-adv-lesson]').count() === 8, 'チュートリアル8つ');
      assert(await dev.locator('[data-dev-adv-lesson-ok="false"]').count() === 0, 'チュートリアルの検証に問題なし');
      await dev.locator('[data-dev-field="adv-seed-mode"]').selectOption('manual');
      await dev.locator('[data-dev-field="adv-seed"]').fill('2026');
      await dev.locator('[data-action="dev-adv-generate"]').click();
      await dev.waitForSelector('[data-dev-adv-generated]');
      assert(Number(await dev.locator('[data-dev-adv-generated]').getAttribute('data-dev-adv-generated')) === 5, '5問生成');
      const firstGen = await dev.locator('[data-dev-adv-question]').allTextContents();
      await dev.locator('[data-action="dev-adv-generate"]').click();
      assert((await dev.locator('[data-dev-adv-question]').allTextContents()).join() === firstGen.join(), '同じシードで同じ問題');
      await dev.locator('[data-dev-field="adv-expr"]').fill('6!-5!*2');
      await dev.locator('[data-action="dev-adv-expr"]').click();
      await dev.waitForSelector('[data-dev-adv-expr-ok="true"]');
      assert((await dev.locator('[data-dev-section="adv-engine"]').textContent()).includes('値：480'), '6!−5!×2 ＝ 480');
      await dev.locator('[data-dev-field="adv-expr"]').fill('8C3+');
      await dev.locator('[data-action="dev-adv-expr"]').click();
      await dev.waitForSelector('[data-dev-adv-expr-ok="false"]');
      await dev.locator('[data-action="dev-adv-judge"]').click();
      await dev.waitForSelector('[data-dev-adv-judge-ok]');
      assert(await dev.locator('[data-dev-adv-judge-ok]').getAttribute('data-dev-adv-judge-ok') === 'true', '判定ケースがすべて期待どおり');
      await dev.locator('[data-dev-field="adv-bulk-seeds"]').selectOption('20');
      await dev.locator('[data-action="dev-adv-bulk"]').click();
      await dev.waitForSelector('[data-dev-adv-bulk-problems]', { timeout: 120000 });
      assert(await dev.locator('[data-dev-adv-bulk-problems]').getAttribute('data-dev-adv-bulk-problems') === '0', '一括検証の問題点0');
      await dev.screenshot({ path: path.join(shotDir, 'adv-developer-1366x900.png'), fullPage: false });
      await assertNoHorizontalOverflow(dev, '開発者確認');
      // 生成した問題で演習を開く → 開発者画面に戻る
      await dev.locator('[data-action="dev-adv-generate"]').click();
      await dev.locator('[data-action="dev-adv-play"]').click();
      await dev.waitForSelector('[data-pcw]');
      assert(await dev.locator('.pcp-dev').count() >= 1, '開発者の情報を表示');
    });
    await dev.context().close();
  }

  // ---------------------------------------------------------------- あそびかた
  async function scenarioHelp(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('あそびかた：発展学習の項目（8ページ。入試チャレンジの4ページをふくむ）。発展学習の画面の ? からその項目を開く', async () => {
      await page.locator('[data-action="help"]').click();
      await page.waitForSelector('.modal--help');
      await page.locator('[data-help-topic="advanced"]').click();
      assert((await page.locator('.help__page-number').textContent()).trim() === '1 / 8', '1 / 8');
      await page.keyboard.press('Escape');
      await page.waitForSelector('.modal--help', { state: 'detached' });
      await openTitleMode(page, 'advanced');
      await page.waitForSelector('.hatten-menu');
      await page.locator('[data-action="adv-help"]').click();
      await page.waitForSelector('.modal--help');
      assert((await page.locator('.modal--help').textContent()).includes('数式を組み立てよう'), '発展学習のページから開く');
    });
    await page.context().close();
  }

  // ---------------------------------------------------------------- 画面サイズ・向き
  async function scenarioResponsive(browser) {
    for (const vp of SIZES) {
      const label = `${vp.width}x${vp.height}`;
      const page = await newPage(browser, vp);
      await check(`発展学習：${label} で横にはみ出さず、入力パネル・答え合わせ・自動計算に届く`, async () => {
        await setGrade(page, 'junior2');
        await revealTitleMode(page, 'advanced');
        await assertNoHorizontalOverflow(page, `${label} タイトル`);
        await openTitleMode(page, 'advanced');
        await page.waitForSelector('.hatten-menu');
        await assertNoHorizontalOverflow(page, `${label} メニュー`);
        await page.locator('[data-action="pc"]').click();
        await page.locator('[data-action="pc-practice"]').click();
        await page.waitForSelector('.hatten-setup');
        await assertNoHorizontalOverflow(page, `${label} 設定`);
        await page.locator('[data-action="pc-start"]').scrollIntoViewIfNeeded();
        await assertInViewport(page, '[data-action="pc-start"]', `${label} 学習開始`);
        await startWith(page, [['condition-adjacent', 3, 7]], { mode: 'jikkuri' });
        const q = await current(page);
        // 長めの式：(n−1)! × 2
        await addFormula(page, 'factorial', [q.params.n - 1]);
        await page.locator('[data-pcw-op="*"]').click();
        await page.locator('[data-pcw-digit="2"]').click();
        await expand(page);
        await assertNoHorizontalOverflow(page, `${label} 展開式`);
        await page.locator('[data-pcw-add="combination"]').evaluate((e) => e.scrollIntoView({ block: 'center' }));
        await assertInViewport(page, '[data-pcw-add="combination"]', `${label} 入力パネル`);
        const slot = page.locator('.pcw-exp [data-slot]').first();
        await slot.scrollIntoViewIfNeeded();
        await assertInViewport(page, '.pcw-exp [data-slot]', `${label} 入力枠`);
        await page.locator('[data-action="pcw-autocalc"]').scrollIntoViewIfNeeded();
        await assertInViewport(page, '[data-action="pcw-autocalc"]', `${label} 自動計算`);
        await page.locator('[data-action="pcw-judge"]').scrollIntoViewIfNeeded();
        await assertInViewport(page, '[data-action="pcw-judge"]', `${label} 答え合わせ`);
        await autoCalc(page).catch(() => null);
        const bodyText = await page.locator('.hatten').first().textContent();
        assert(!/\bnull\b|\bundefined\b|NaN/.test(bodyText), `${label} 画面に null・undefined・NaN の文字がない`);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: path.join(shotDir, `adv-practice-${label}.png`) });
        // 画面の向きを変えても入力が残る
        const tokens = await page.locator('[data-pcw-expr] [data-token-id]').count();
        const slots = await page.locator('.pcw-exp [data-slot]').count();
        await page.setViewportSize({ width: vp.height, height: vp.width });
        await page.waitForTimeout(150);
        assert(await page.locator('[data-pcw-expr] [data-token-id]').count() === tokens, '向きを変えても式が残る');
        assert(await page.locator('.pcw-exp [data-slot]').count() === slots, '向きを変えても入力枠が残る');
        await assertNoHorizontalOverflow(page, `${label} 回転後`);
      });
      await page.context().close();
    }
  }

  return {
    scenarioTitleMenu, scenarioPracticeJikkuri, scenarioFormulaMode, scenarioLesson, scenarioDeveloper, scenarioHelp, scenarioResponsive,
  };
}
