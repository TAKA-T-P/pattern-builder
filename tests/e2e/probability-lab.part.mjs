/**
 * 第7-A段階（確率実験室 Ver. 0.8.0）のブラウザでの動作確認。smoke.mjs から読み込んで使う（PB_ONLY=lab）。
 * - タイトル画面の「確率実験室」は小学6年生以上・中学2年生以上の両方（Ver. 0.8.3。主要な5つのモードはそのまま）
 * - 実験選択：コイン・サイコロは開ける。ほかの4つは COMING SOON で開けない
 * - 実験の実行（1・10・100・1000回の累計）、実験条件の変更の確認、分類の切り替え（度数はそのまま）
 * - 理論値の表示・非表示、「なぜこの確率になるの？」の強調、グラフの拡大表示、リセット・戻るの確認
 * - 学習記録（localStorage）に何も保存しない
 * - 12の画面サイズで横にはみ出さず、実験ボタンに届く
 * 実機・Safari・Firefox・音が実際に聞こえるかは、ここでは確認しない（ヘッドレスの Chrome）。
 */
import path from 'node:path';

const SIZES = [
  { width: 320, height: 568 }, { width: 360, height: 740 }, { width: 390, height: 844 },
  { width: 568, height: 320 }, { width: 667, height: 375 }, { width: 844, height: 390 }, { width: 932, height: 430 },
  { width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1024, height: 1366 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 },
];

export function labScenarios(hp) {
  const {
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir,
  } = hp;

  async function setGrade(page, grade) {
    await page.evaluate(() => window.__patternBuilder.showTitle());
    await page.locator(`[data-course="${grade}"]`).click();
    await page.waitForSelector(`[data-course="${grade}"][aria-pressed="true"]`);
  }
  const trials = async (page) => Number(await page.locator('[data-lab-trials]').first().getAttribute('data-lab-trials'));
  const idle = (page) => page.waitForFunction(() => {
    const lab = window.__patternBuilder.lab;
    return lab && !lab.busy;
  });
  async function runLab(page, n, expected) {
    await idle(page);
    const btn = page.locator(`[data-lab-run="${n}"]`).first();
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    await page.waitForSelector(`[data-lab-trials="${expected}"]`);
    await idle(page);
  }
  const confirmOk = async (page) => { await page.locator('.modal--confirm [data-action="ok"]').click(); await page.waitForSelector('.modal--confirm', { state: 'detached' }); };
  const confirmCancel = async (page) => { await page.locator('.modal--confirm [data-action="cancel"]').click(); await page.waitForSelector('.modal--confirm', { state: 'detached' }); };
  const storage = (page) => page.evaluate(() => JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter((k) => !/sound|settings/i.test(k)).map((k) => [k, localStorage.getItem(k)]))));
  const recordsOf = (page) => page.evaluate(() => {
    const d = window.__patternBuilder.store.data;
    return JSON.stringify({ stats: d.stats, recent: d.recentSessions, processed: d.processedIds, quest: d.questRecords, endings: d.endings });
  });

  async function scenarioTitle(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('確率実験室：タイトル画面のカードは小学6年生以上・中学2年生以上の両方に出す（主要な5つのモードはそのまま）', async () => {
      await setGrade(page, 'elementary6');
      assert(await page.locator('.title__extra-menu [data-action="lab"]').count() === 1, '小学6年生以上にも出す');
      assert(await page.locator('.title__main-menu .menu-card').count() === 5, '小学6年生以上：主要な5つのモード');
      await page.screenshot({ path: path.join(shotDir, 'lab-title-e6-1024x768.png') });
      await setGrade(page, 'junior2');
      assert(await page.locator('.title__extra-menu [data-action="lab"]').count() === 1, '中学2年生以上には出す');
      assert(await page.locator('.title__main-menu .menu-card').count() === 5, '主要な5つのモード');
      const order = await page.locator('.title__main-menu, .title__extra-menu, .title__sub-menu').evaluateAll((els) => els.map((e) => e.className.split(' ')[0]));
      assert(order.join(',') === 'title__main-menu,title__extra-menu,title__sub-menu', `並び：${order}`);
      const text = await page.locator('[data-action="lab"]').textContent();
      assert(!/LEARNING|CHALLENGE|ADVENTURE/.test(text), 'カテゴリの英語の見出しは出さない');
      await page.screenshot({ path: path.join(shotDir, 'lab-title-1024x768.png') });
    });
    await check('確率実験室：実験選択（6つの実験をすべて開ける。COMING SOON はない）', async () => {
      await page.locator('[data-action="lab"]').click();
      await page.waitForSelector('.lab-select');
      const ids = await page.locator('[data-lab-id]').evaluateAll((els) => els.map((e) => e.dataset.labId));
      assert(ids.join(',') === 'lab-coin,lab-dice,lab-ball,lab-lottery,lab-janken,lab-roulette', `実験の並び：${ids}`);
      assert(await page.locator('[data-lab-soon]').count() === 0, '準備中の表示はない');
      assert(!(await page.locator('.lab-select').textContent()).includes('COMING SOON'), 'COMING SOON の文字はない');
      await page.screenshot({ path: path.join(shotDir, 'lab-select-1024x768.png') });
      for (const id of ['lab-ball', 'lab-lottery', 'lab-janken', 'lab-roulette']) {
        await page.locator(`[data-lab-id="${id}"]`).click();
        await page.waitForSelector(`[data-lab-play="${id}"]`);
        assert(await trials(page) === 0, `${id}：実験回数0から`);
        await page.locator('.lab-play [data-action="back"]').click();
        await page.waitForSelector('.lab-select');
      }
      await page.locator('[data-lab-id="lab-coin"]').click();
      await page.waitForSelector('[data-lab-play="lab-coin"]');
      assert(await trials(page) === 0, '実験回数0から');
      await page.screenshot({ path: path.join(shotDir, 'lab-select-coin-1024x768.png') });
    });
  }

  async function scenarioRun(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    await check('確率実験室：1・10・100・1000回で累計が 1・11・111・1111回、度数の合計も同じ。記録は保存しない', async () => {
      await setGrade(page, 'junior2');
      const before = await recordsOf(page);
      const lsBefore = await storage(page);
      await page.evaluate(() => window.__patternBuilder.startLab('lab-dice', { seed: 7, config: { diceCount: 2 } }));
      await page.waitForSelector('[data-lab-play="lab-dice"]');
      // 実験回数0では相対度数は「―」
      assert((await page.locator('[data-lab-freq]').textContent()).includes('―'), '0回は「―」');
      await runLab(page, 1, 1);
      await runLab(page, 10, 11);
      await runLab(page, 100, 111);
      await runLab(page, 1000, 1111);
      const counts = await page.locator('[data-lab-count]').allTextContents();
      const sum = counts.reduce((s, t) => s + Number(t.replace(/[^0-9]/g, '')), 0);
      assert(sum === 1111, `度数の合計：${sum}`);
      const total = await page.evaluate(() => window.__patternBuilder.lab.session.counts.reduce((a, b) => a + b, 0));
      assert(total === 1111, '基本結果の度数の合計');
      assert(await recordsOf(page) === before, '学習記録は変わらない');
      assert(await storage(page) === lsBefore, '保存データは変わらない');
    });
    await check('確率実験室：理論値は最初は隠れていて、表示・非表示を切り替えられる', async () => {
      const hasTheory = async () => (await page.locator('[data-lab-stat="theory"]').count()) > 0;
      assert(!(await hasTheory()), '最初は理論値を隠す');
      assert(!(await page.locator('[data-lab-freq]').textContent()).includes('理論値'), '度数表に理論値の列はない');
      assert(await page.locator('[data-lab-discovery]').count() === 0, '発見の文も隠す');
      await page.locator('[data-lab-theory-toggle]').click();
      assert(await hasTheory(), '理論値を表示');
      assert((await page.locator('[data-lab-freq]').textContent()).includes('理論値'), '度数表に理論値の列');
      assert(await page.locator('[data-lab-discovery]').count() === 1, '発見の文');
      await page.locator('[data-lab-theory-toggle]').click();
      assert(!(await hasTheory()), 'もう一度押すと隠す');
      assert(await page.locator('[data-lab-discovery]').count() === 0, '発見の文も隠す');
    });
    await check('確率実験室：分類を切り替えても度数はそのまま（同じ実験結果から求め直す）', async () => {
      const before = await page.evaluate(() => window.__patternBuilder.lab.session.counts.join(','));
      await page.locator('[data-lab-dist="product"]').click();
      await page.waitForSelector('[data-lab-dist="product"][aria-pressed="true"]');
      assert(await trials(page) === 1111, '実験回数はそのまま');
      const after = await page.evaluate(() => window.__patternBuilder.lab.session.counts.join(','));
      assert(before === after, '度数はそのまま');
      const rows = await page.locator('[data-lab-freq-row]').count();
      assert(rows === 18, `積は18種類：${rows}`);
      await page.locator('[data-lab-dist="sum"]').click();
      await page.waitForSelector('[data-lab-dist="sum"][aria-pressed="true"]');
    });
    await check('確率実験室：「なぜこの確率になるの？」で6×6の表の6マス（和が7）を強調し、理論値も表示になる', async () => {
      await page.locator('[data-lab-why]').click();
      await page.waitForSelector('.modal--lab-theory [data-lab-theory-figure="table"]');
      const selected = await page.locator('.modal--lab-theory .is-selected').count();
      assert(selected === 6, `強調するマス：${selected}`);
      assert((await page.locator('[data-lab-theory-count]').textContent()).includes('6通り'), '6通り');
      assert((await page.locator('.modal--lab-theory').textContent()).includes('36'), '全体36通り');
      await page.screenshot({ path: path.join(shotDir, 'lab-why-1366x768.png') });
      await page.locator('.modal--lab-theory [data-action="close-theory"]').click();
      await page.waitForSelector('.modal--lab-theory', { state: 'detached' });
      assert(await page.locator('[data-lab-stat="theory"]').count() === 1, '開いたあとは理論値を表示');
    });
    await check('確率実験室：反対の場合（少なくとも1個が6）は反対側の25マスを強調する', async () => {
      await page.locator('[data-lab-target]').selectOption('some-six');
      await page.locator('[data-lab-why]').click();
      await page.waitForSelector('.modal--lab-theory');
      assert(await page.locator('.modal--lab-theory .is-selected').count() === 11, '11マス');
      await page.locator('[data-lab-theory-mode="complement"]').click();
      await page.waitForSelector('.modal--lab-theory .is-complement');
      assert(await page.locator('.modal--lab-theory .is-selected').count() === 25, '反対の場合は25マス');
      await page.locator('.modal--lab-theory [data-action="close-theory"]').click();
      await page.waitForSelector('.modal--lab-theory', { state: 'detached' });
    });
    await check('確率実験室：グラフの拡大表示で実験すると、元の画面と同じ結果に加算される', async () => {
      await page.locator('[data-lab-zoom]').first().click();
      await page.waitForSelector('[data-lab-zoom-view]');
      await page.locator('[data-lab-zoom-view] [data-lab-run="100"]').click();
      await page.waitForSelector('[data-lab-zoom-trials="1211"]');
      await idle(page);
      await page.locator('[data-lab-zoom-chart="line"]').click();
      await page.waitForSelector('[data-lab-zoom-view] [data-line="observed"]');
      await page.screenshot({ path: path.join(shotDir, 'lab-zoom-1366x768.png') });
      await page.keyboard.press('Escape');
      await page.waitForSelector('[data-lab-zoom-view]', { state: 'detached' });
      assert(await trials(page) === 1211, '元の画面も1211回');
    });
    await check('確率実験室：実験条件の変更・リセット・戻るは確認してから（やめると何も変わらない）', async () => {
      await page.locator('[data-lab-config="diceCount:1"]').click();
      await page.waitForSelector('.modal--confirm');
      await confirmCancel(page);
      assert(await trials(page) === 1211, 'やめると結果はそのまま');
      await page.locator('[data-lab-config="diceCount:1"]').click();
      await confirmOk(page);
      await page.waitForSelector('[data-lab-config="diceCount:1"][aria-pressed="true"]');
      assert(await trials(page) === 0, '条件を変えるとリセット');
      assert(await page.locator('[data-lab-freq-row]').count() === 6, '1個は6種類');
      await runLab(page, 10, 10);
      await page.locator('[data-lab-reset]').click();
      await confirmCancel(page);
      assert(await trials(page) === 10, 'やめるとそのまま');
      await page.locator('[data-lab-reset]').click();
      await confirmOk(page);
      await page.waitForSelector('[data-lab-trials="0"]');
      await runLab(page, 1, 1);
      await page.locator('.lab-play [data-action="back"]').click();
      await page.waitForSelector('.modal--confirm');
      assert((await page.locator('.modal--confirm').textContent()).includes('保存されません'), '保存しないことを伝える');
      await confirmCancel(page);
      assert(await page.locator('[data-lab-play]').count() === 1, 'つづける');
      await page.locator('.lab-play [data-action="back"]').click();
      await confirmOk(page);
      await page.waitForSelector('.lab-select');
    });
  }

  async function scenarioCoin(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('確率実験室：コイン1枚の予想は最初の実験の前だけ。連続の表示、3枚にすると8通り', async () => {
      await setGrade(page, 'junior2');
      await page.evaluate(() => window.__patternBuilder.startLab('lab-coin', { seed: 3 }));
      await page.waitForSelector('[data-lab-play="lab-coin"]');
      await page.evaluate(() => window.__patternBuilder.lab.session.setRatioPrediction('heads', 60));
      await runLab(page, 10, 10);
      assert(!(await page.evaluate(() => window.__patternBuilder.lab.session.setRatioPrediction('heads', 20))), '実験のあとは変えられない');
      assert((await page.locator('[data-lab-compare]').textContent()).includes('60％'), '予想と実験結果の比較');
      const streak = await page.evaluate(() => window.__patternBuilder.lab.session.streak.length);
      assert(await page.locator('[data-lab-streak]').count() === (streak >= 2 ? 1 : 0), `連続の表示（${streak}回）`);
      await page.locator('[data-lab-config="coinCount:3"]').click();
      await confirmOk(page);
      await page.waitForSelector('[data-lab-config="coinCount:3"][aria-pressed="true"]');
      await page.locator('[data-lab-dist="combo"]').click();
      assert(await page.locator('[data-lab-freq-row]').count() === 8, '3枚は8通り');
      await page.locator('[data-lab-why]').click();
      await page.waitForSelector('.modal--lab-theory [data-lab-theory-figure="tree"] .tree-node');
      const nodes = await page.locator('.modal--lab-theory .tree-node').count();
      assert(nodes === 14, `樹形図の枝（2＋4＋8）：${nodes}`);
      await page.locator('.modal--lab-theory [data-action="close-theory"]').click();
    });
  }

  async function scenarioDeveloper(browser) {
    const dev = await newPage(browser, { width: 1024, height: 768 }, { touch: false });
    await check('確率実験室：開発者確認のタブ（シード指定の10,000回・データ整合性・再現・特殊な状態）。記録は変わらない', async () => {
      const before = await recordsOf(dev);
      for (let i = 0; i < 7; i += 1) await dev.locator('[data-credit]').click();
      await dev.waitForSelector('[data-dev-panel]', { timeout: 10000 });
      await dev.locator('[data-dev-tab="lab"]').click();
      await dev.waitForSelector('[data-dev-section="lab-basic"]');
      assert((await dev.locator('[data-dev-section="lab-basic"]').textContent()).includes('36通り'), 'サイコロ2個は36通り');
      assert((await dev.locator('[data-dev-lab-target="some-six"]').textContent()).includes('11/36'), '少なくとも1個が6は11/36');
      await dev.locator('[data-dev-field="lab-seed-mode"]').selectOption('manual');
      await dev.locator('[data-dev-field="lab-seed"]').fill('2026');
      await dev.locator('[data-dev-field="lab-trials"]').selectOption('10000');
      await dev.locator('[data-action="dev-lab-run"]').click();
      await dev.waitForSelector('[data-dev-lab-report]');
      const report = await dev.locator('[data-dev-lab-report]').textContent();
      assert(report.includes('10,000回') && report.includes('シード 2026'), report.slice(0, 80));
      assert(await dev.locator('[data-dev-lab-integrity="ok"]').count() === 1, 'データ整合性');
      await dev.locator('[data-action="dev-lab-reproduce"]').click();
      await dev.waitForSelector('[data-dev-lab-reproduce="ok"]');
      await assertNoHorizontalOverflow(dev, '開発者確認 確率実験室');
      await dev.screenshot({ path: path.join(shotDir, 'lab-developer-1024x768.png'), fullPage: true });
      await dev.locator('[data-action="dev-lab-fixture-never"]').click();
      await dev.waitForSelector('[data-lab-play="lab-dice"] [data-lab-synthetic]');
      assert(await trials(dev) === 200, '200回');
      assert((await dev.locator('[data-lab-stat="hits"]').textContent()).startsWith('0'), '和が12は0回');
      assert(await recordsOf(dev) === before, '学習記録は変わらない');
    });
    await dev.context().close();
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('確率実験室：開発者のテスト用データは区別して表示する', async () => {
      await setGrade(page, 'junior2');
      await page.evaluate(() => window.__patternBuilder.startLab('lab-coin', { seed: 1, prepare: (s) => s.injectOutcomes(Array.from({ length: 50 }, () => ['H'])) }));
      await page.waitForSelector('[data-lab-synthetic]');
      assert(await trials(page) === 50, '50回');
      assert((await page.locator('[data-lab-streak]').getAttribute('data-lab-streak')) === '50', '50回連続');
    });
  }

  async function scenarioResponsive(browser) {
    for (const vp of SIZES) {
      const label = `${vp.width}x${vp.height}`;
      const page = await newPage(browser, vp);
      await check(`確率実験室：${label} で横にはみ出さず、実験ボタン・戻るに届く`, async () => {
        await setGrade(page, 'junior2');
        await page.locator('[data-action="lab"]').scrollIntoViewIfNeeded();
        await assertNoHorizontalOverflow(page, `${label} タイトル`);
        await page.locator('[data-action="lab"]').click();
        await page.waitForSelector('.lab-select');
        await assertNoHorizontalOverflow(page, `${label} 実験選択`);
        await page.locator('[data-lab-id="lab-dice"]').click();
        await page.waitForSelector('[data-lab-play="lab-dice"]');
        await page.locator('[data-lab-config="diceCount:2"]').click();
        if (await page.locator('.modal--confirm').count()) await confirmOk(page);
        await assertNoHorizontalOverflow(page, `${label} 実験画面`);
        await assertInViewport(page, '.lab-play [data-action="back"]', `${label} 戻る`);
        const btn = page.locator('[data-lab-run="10"]').first();
        await btn.scrollIntoViewIfNeeded();
        await assertInViewport(page, '[data-lab-run="10"]', `${label} 10回`);
        await runLab(page, 10, 10);
        await runLab(page, 1000, 1010);
        await assertNoHorizontalOverflow(page, `${label} 実験後`);
        await page.locator('[data-lab-theory-toggle]').scrollIntoViewIfNeeded();
        await page.locator('[data-lab-theory-toggle]').click();
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: path.join(shotDir, `lab-play-${label}.png`) });
        await page.locator('[data-lab-why]').scrollIntoViewIfNeeded();
        await page.locator('[data-lab-why]').click();
        await page.waitForSelector('.modal--lab-theory');
        await assertInViewport(page, '.modal--lab-theory [data-action="close-theory"]', `${label} 理論のとじる`);
        await page.locator('.modal--lab-theory [data-action="close-theory"]').click();
        await page.waitForSelector('.modal--lab-theory', { state: 'detached' });
        await page.locator('[data-lab-zoom]').first().scrollIntoViewIfNeeded();
        await page.locator('[data-lab-zoom]').first().click();
        await page.waitForSelector('[data-lab-zoom-view]');
        await assertInViewport(page, '[data-lab-zoom-view] [data-lab-run="10"]', `${label} 拡大表示の10回`);
        await assertNoHorizontalOverflow(page, `${label} 拡大表示`);
        await page.keyboard.press('Escape');
      });
      await page.context().close();
    }
  }

  // ---------------------------------------------------------------- 第7-B段階（Ver. 0.8.1）
  const lastValues = (page) => page.evaluate(() => window.__patternBuilder.lab.session.lastOutcome?.values ?? null);
  async function openWhy(page) {
    await page.locator('[data-lab-why]').scrollIntoViewIfNeeded();
    await page.locator('[data-lab-why]').click();
    await page.waitForSelector('.modal--lab-theory');
    return page.locator('.modal--lab-theory').textContent();
  }
  async function closeWhy(page) {
    await page.locator('.modal--lab-theory [data-action="close-theory"]').click();
    await page.waitForSelector('.modal--lab-theory', { state: 'detached' });
  }

  async function scenarioBall(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    await check('確率実験室（玉）：戻さない2個は同じ玉を2回取り出さず、袋と取り出した玉を表示。20通りの表（対角線は×）', async () => {
      await setGrade(page, 'junior2');
      const before = await recordsOf(page);
      await page.evaluate(() => window.__patternBuilder.startLab('lab-ball', { seed: 21, config: { draws: 2, method: 'without' } }));
      await page.waitForSelector('[data-lab-play="lab-ball"]');
      assert(await page.locator('[data-lab-bag="5"] [data-ball]').count() === 5, '袋の中の玉は5個');
      for (let i = 1; i <= 5; i += 1) {
        await runLab(page, 1, i);
        const v = await lastValues(page);
        assert(v.length === 2 && v[0] !== v[1], `戻さないので別の玉：${v}`);
      }
      await runLab(page, 1000, 1005);
      const total = await page.evaluate(() => window.__patternBuilder.lab.session.counts.reduce((a, b) => a + b, 0));
      assert(total === 1005, '基本結果の度数の合計');
      await page.locator('[data-lab-target]').selectOption('same');
      const text = await openWhy(page);
      assert(text.includes('20通り') && text.includes('8通り'), '同じ色：8/20');
      assert(await page.locator('.modal--lab-theory .is-invalid, .modal--lab-theory [data-invalid]').count() >= 5 || text.includes('×'), '対角線の×');
      await page.screenshot({ path: path.join(shotDir, 'lab-ball-why-1366x768.png') });
      await closeWhy(page);
      await page.locator('[data-lab-config="method:with"]').click();
      await confirmOk(page);
      await page.waitForSelector('[data-lab-config="method:with"][aria-pressed="true"]');
      assert(await trials(page) === 0, '取り出し方を変えるとリセット');
      const text2 = await openWhy(page);
      assert(text2.includes('25通り') && text2.includes('13通り'), '戻す：13/25');
      await closeWhy(page);
      assert(await recordsOf(page) === before, '学習記録は変わらない');
    });
  }

  async function scenarioLottery(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    await check('確率実験室（くじ）：引いた後の残りの本数、順番ごとの当たりの割合（どちらも理論値2/5）', async () => {
      await setGrade(page, 'junior2');
      await page.evaluate(() => window.__patternBuilder.startLab('lab-lottery', { seed: 33 }));
      await page.waitForSelector('[data-lab-play="lab-lottery"]');
      await runLab(page, 1, 1);
      assert(await page.locator('[data-lab-lots-left="3"]').count() === 1, '5本から2人が引くと残り3本');
      const v = await lastValues(page);
      assert(v.length === 2 && v[0] !== v[1], `同じくじは引かない：${v}`);
      await runLab(page, 1000, 1001);
      await runLab(page, 1000, 2001);
      // 広い画面ではタブを出さず、すべての表示を並べる（狭い画面ではタブで切り替える）
      if (await page.locator('[data-lab-tab="group-order"]').isVisible()) await page.locator('[data-lab-tab="group-order"]').click();
      await page.waitForSelector('[data-lab-group-table="order"]', { state: 'visible' });
      const rows = await page.locator('[data-lab-group-table="order"] [data-lab-group-row]').count();
      assert(rows === 2, `順番の行：${rows}`);
      const rel = await page.evaluate(() => {
        const s = window.__patternBuilder.lab.session;
        const exp = s.experiment;
        const hits = [0, 0];
        s.outcomes.forEach((o, i) => o.values.forEach((id, p) => { if (exp.conditionContext(s.config).itemsById[id]?.group === 'win') hits[p] += s.counts[i]; }));
        return hits.map((x) => x / s.totalTrials);
      });
      assert(rel.every((r) => Math.abs(r - 0.4) < 0.05), `どの順番も約40%：${rel.map((r) => r.toFixed(3))}`);
      assert((await page.locator('[data-lab-group-note]').textContent()).includes('分母は実験回数'), '分母の説明');
      await page.screenshot({ path: path.join(shotDir, 'lab-lottery-order-1366x768.png') });
      await page.locator('[data-lab-target]').selectOption('person-win');
      const text = await openWhy(page);
      assert(text.includes('20通り') && text.includes('8通り'), 'Bさんが当たる：8/20');
      await closeWhy(page);
    });
  }

  async function scenarioJanken(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    await check('確率実験室（じゃんけん）：3人の手と勝ち負けの表示、あいこは27通り中9通り', async () => {
      await setGrade(page, 'junior2');
      await page.evaluate(() => window.__patternBuilder.startLab('lab-janken', { seed: 44, config: { players: 3 } }));
      await page.waitForSelector('[data-lab-play="lab-janken"]');
      for (let i = 1; i <= 5; i += 1) {
        await runLab(page, 1, i);
        const results = await page.locator('[data-player]').evaluateAll((els) => els.map((e) => e.dataset.result));
        assert(results.length === 3, '3人');
        const kinds = new Set(await lastValues(page)).size;
        const draw = kinds !== 2;
        assert(draw ? results.every((r) => r === 'draw') : results.includes('win') && results.includes('lose') && !results.includes('draw'), `勝ち負けの表示：${results}（手の種類 ${kinds}）`);
      }
      await runLab(page, 1000, 1005);
      await page.locator('[data-lab-target]').selectOption('draw');
      const text = await openWhy(page);
      assert(text.includes('27通り') && text.includes('9通り'), 'あいこ：9/27');
      await closeWhy(page);
      await page.locator('[data-lab-config="players:2"]').click();
      await confirmOk(page);
      await page.waitForSelector('[data-lab-config="players:2"][aria-pressed="true"]');
      await page.locator('[data-lab-target]').selectOption('draw');
      const text2 = await openWhy(page);
      assert(text2.includes('9通り') && text2.includes('3通り'), '2人のあいこ：3/9');
      await closeWhy(page);
    });
  }

  async function scenarioRoulette(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    await check('確率実験室（ルーレット）：針が止まった区画と抽選結果が一致する（1台・2台）', async () => {
      await setGrade(page, 'junior2');
      await page.evaluate(() => window.__patternBuilder.startLab('lab-roulette', { seed: 55 }));
      await page.waitForSelector('[data-lab-play="lab-roulette"]');
      const needle = () => page.evaluate(async () => {
        const { sectorAtNeedle } = await import('./js/lab/visuals/roulette-visual.js');
        const values = window.__patternBuilder.lab.session.lastOutcome.values;
        return [...document.querySelectorAll('.lab-play:not([hidden]) [data-wheel]')].map((w, i) => {
          const sectors = [...w.querySelectorAll('[data-sector]')].map((e) => e.dataset.sector);
          const to = parseFloat(w.querySelector('.lab-wheel__disc').style.getPropertyValue('--to'));
          return { stop: w.dataset.stop, value: values[i], needle: sectors[sectorAtNeedle(to, sectors.length)] };
        });
      });
      for (let i = 1; i <= 6; i += 1) {
        await runLab(page, 1, i);
        for (const r of await needle()) assert(r.stop === r.value && r.needle === r.value, `停止位置と結果：${JSON.stringify(r)}`);
      }
      await page.locator('[data-lab-sector="a:5"]').click();
      await confirmOk(page);
      await page.waitForSelector('[data-lab-trials="0"]');
      assert((await page.locator('[data-lab-sector-summary="a"]').textContent()).includes('緑'), `区画をタップすると色が変わる`);
      await page.locator('[data-lab-config="wheels:2"]').click();
      await page.waitForSelector('[data-lab-config="wheels:2"][aria-pressed="true"]');
      for (let i = 1; i <= 3; i += 1) {
        await runLab(page, 1, i);
        const rs = await needle();
        assert(rs.length === 2, '2台');
        for (const r of rs) assert(r.stop === r.value && r.needle === r.value, `2台の停止位置：${JSON.stringify(r)}`);
      }
      await runLab(page, 1000, 1003);
      await page.screenshot({ path: path.join(shotDir, 'lab-roulette2-1366x768.png') });
    });
  }

  async function scenarioComparison(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    await check('確率実験室（比較）：両方1000回で左右とも1000回。戻ると自由実験の結果がそのまま', async () => {
      await setGrade(page, 'junior2');
      const before = await recordsOf(page);
      await page.evaluate(() => window.__patternBuilder.startLab('lab-ball', { seed: 66, config: { draws: 2 } }));
      await page.waitForSelector('[data-lab-play="lab-ball"]');
      await runLab(page, 10, 10);
      const freeCounts = await page.evaluate(() => window.__patternBuilder.lab.session.counts.join(','));
      await page.locator('[data-lab-compare-open="replacement"]').scrollIntoViewIfNeeded();
      await page.locator('[data-lab-compare-open="replacement"]').click();
      await page.waitForSelector('[data-lab-comparison="replacement"]');
      assert(await page.locator('[data-lab-play="lab-ball"]').isHidden(), '自由実験の画面は隠す');
      const cmpIdle = () => page.waitForFunction(() => !window.__patternBuilder.lab.comparison?.busy);
      await page.locator('[data-lab-compare-run="1000"]').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-lab-side-trials="1000"]').length === 2);
      await cmpIdle();
      await page.locator('[data-lab-compare-run="10"]').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-lab-side-trials="1010"]').length === 2);
      await cmpIdle();
      const sums = await page.evaluate(() => window.__patternBuilder.lab.comparison.cmp.sides.map((s) => s.counts.reduce((a, b) => a + b, 0)));
      assert(sums.join(',') === '1010,1010', `左右の度数の合計：${sums}`);
      const labels = await page.locator('[data-lab-side]').allTextContents();
      assert(labels[0].includes('戻す') && labels[1].includes('戻さない'), '左が戻す、右が戻さない');
      await page.locator('[data-lab-comparison] [data-lab-theory-toggle]').click();
      await page.waitForSelector('[data-lab-theory-diff]');
      assert((await page.locator('[data-lab-theory-diff]').textContent()).includes('ポイント'), '理論値の差');
      await assertNoHorizontalOverflow(page, '比較画面');
      await page.screenshot({ path: path.join(shotDir, 'lab-comparison-1366x768.png') });
      await page.locator('[data-lab-compare-back]').click();
      await page.waitForSelector('.modal--confirm');
      await confirmCancel(page);
      assert(await page.locator('[data-lab-comparison]').count() === 1, 'つづける');
      await page.locator('[data-lab-compare-back]').click();
      await confirmOk(page);
      await page.waitForSelector('[data-lab-comparison]', { state: 'detached' });
      await page.waitForSelector('[data-lab-play="lab-ball"]', { state: 'visible' });
      assert(await trials(page) === 10, '自由実験は10回のまま');
      assert(await page.evaluate(() => window.__patternBuilder.lab.session.counts.join(',')) === freeCounts, '自由実験の度数はそのまま');
      assert(await recordsOf(page) === before, '学習記録は変わらない');
    });
    await check('確率実験室（比較）：じゃんけんの2人・3人を比べる（あいこの理論値 1/3 と 1/3）', async () => {
      await page.evaluate(() => window.__patternBuilder.startLab('lab-janken', { seed: 77, preset: { mode: 'comparison', comparisonType: 'players' } }));
      await page.waitForSelector('[data-lab-comparison="players"]');
      await page.locator('[data-lab-compare-run="1000"]').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-lab-side-trials="1000"]').length === 2);
      await page.waitForFunction(() => !window.__patternBuilder.lab.comparison?.busy);
      assert(await page.locator('[data-lab-side-theory]').count() === 0, '理論値は最初は隠す');
      await page.locator('[data-lab-comparison] [data-lab-theory-toggle]').click();
      await page.waitForSelector('[data-lab-side-theory]');
      const t = await page.locator('[data-lab-side-theory]').allTextContents();
      assert(t.length === 2 && t.every((x) => x.includes('1') && x.includes('3')), `あいこの理論値はどちらも1/3：${t}`);
    });
  }

  async function scenarioDeveloper7B(browser) {
    const dev = await newPage(browser, { width: 1024, height: 768 }, { touch: false });
    await check('確率実験室：開発者確認の比較実験の検証と特殊ケースの確認がすべて問題なし', async () => {
      for (let i = 0; i < 7; i += 1) await dev.locator('[data-credit]').click();
      await dev.waitForSelector('[data-dev-panel]', { timeout: 10000 });
      await dev.locator('[data-dev-tab="lab"]').click();
      await dev.waitForSelector('[data-dev-section="lab-checks"]');
      await dev.locator('[data-action="dev-lab-checks"]').click();
      await dev.waitForSelector('[data-dev-lab-checks]');
      const ng = await dev.locator('[data-dev-lab-checks="ng"]').count();
      assert(ng === 0, `特殊ケース：${await dev.locator('[data-dev-lab-checks]').textContent()}`);
      await dev.locator('[data-action="dev-lab-cmp-run"]').click();
      await dev.waitForSelector('[data-dev-lab-cmp-integrity]');
      assert(await dev.locator('[data-dev-lab-cmp-integrity="ok"]').count() === 1, '比較実験のデータ整合性');
      await assertNoHorizontalOverflow(dev, '開発者確認 確率実験室（比較）');
    });
    await dev.context().close();
  }

  async function scenarioResponsive7B(browser) {
    for (const vp of SIZES) {
      const label = `${vp.width}x${vp.height}`;
      const page = await newPage(browser, vp);
      await check(`確率実験室（玉・くじ・じゃんけん・ルーレット・比較）：${label} で横にはみ出さず、実験ボタンに届く`, async () => {
        await setGrade(page, 'junior2');
        const labs = [
          ['lab-ball', { draws: 2 }], ['lab-lottery', { total: 4, wins: 1, people: 3 }], ['lab-janken', { players: 3 }], ['lab-roulette', { wheels: 2, kind: 'number' }],
          // Ver. 0.8.1 追加：コイン4枚・サイコロ3個
          ['lab-coin', { coinCount: 4 }], ['lab-dice', { diceCount: 3 }],
        ];
        for (const [id, config] of labs) {
          await page.evaluate(([i, c]) => window.__patternBuilder.startLab(i, { seed: 5, config: c }), [id, config]);
          await page.waitForSelector(`[data-lab-play="${id}"]`);
          await assertNoHorizontalOverflow(page, `${label} ${id}`);
          await page.locator('[data-lab-run="10"]').first().scrollIntoViewIfNeeded();
          await assertInViewport(page, '[data-lab-run="10"]', `${label} ${id} 10回`);
          await runLab(page, 1, 1);
          await runLab(page, 1000, 1001);
          await assertNoHorizontalOverflow(page, `${label} ${id} 実験後`);
          const text = await openWhy(page);
          assert(text.includes('通り'), `${id} 理論の説明`);
          await assertInViewport(page, '.modal--lab-theory [data-action="close-theory"]', `${label} ${id} 理論のとじる`);
          await closeWhy(page);
        }
        await page.evaluate(() => window.__patternBuilder.startLab('lab-ball', { seed: 5, preset: { mode: 'comparison', comparisonType: 'replacement' } }));
        await page.waitForSelector('[data-lab-comparison="replacement"]');
        await assertNoHorizontalOverflow(page, `${label} 比較`);
        await assertInViewport(page, '[data-lab-compare-back]', `${label} 比較の戻る`);
        await page.locator('[data-lab-compare-run="100"]').scrollIntoViewIfNeeded();
        await page.locator('[data-lab-compare-run="100"]').click();
        await page.waitForFunction(() => document.querySelectorAll('[data-lab-side-trials="100"]').length === 2);
        await assertNoHorizontalOverflow(page, `${label} 比較の実験後`);
        if (vp.width === 390 || vp.width === 844) await page.screenshot({ path: path.join(shotDir, `lab-comparison-${label}.png`), fullPage: true });
      });
      await page.context().close();
    }
  }

  /** Ver. 0.8.1 追加：コイン4枚（16通り・4段の樹形図）とサイコロ3個（216通り・Cの目ごとの表6つ） */
  async function scenarioMoreParts(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    await check('確率実験室：コイン4枚は16通り・表の枚数0〜4枚・4段の樹形図、サイコロ3個は216通り・和3〜18・Cの目ごとの表', async () => {
      await setGrade(page, 'junior2');
      await page.evaluate(() => window.__patternBuilder.startLab('lab-coin', { seed: 3 }));
      await page.waitForSelector('[data-lab-play="lab-coin"]');
      await page.locator('[data-lab-config="coinCount:4"]').click();
      await page.waitForSelector('[data-lab-config="coinCount:4"][aria-pressed="true"]');
      assert(await page.locator('[data-lab-apparatus] .lab-part').count() === 4, 'コインA〜D');
      await runLab(page, 100, 100);
      assert(await page.locator('[data-lab-freq-row]').count() === 5, '表の枚数 0〜4枚');
      await page.locator('[data-lab-dist="combo"]').click();
      assert(await page.locator('[data-lab-freq-row]').count() === 16, '4枚は16通り');
      const sum = await page.evaluate(() => window.__patternBuilder.lab.session.counts.reduce((a, b) => a + b, 0));
      assert(sum === 100, `度数の合計 ${sum}`);
      await page.locator('[data-lab-dist="heads"]').click();
      const text = await openWhy(page);
      assert(text.includes('16通り') && text.includes('6通り'), '表がちょうど2枚：6/16');
      await page.waitForSelector('.modal--lab-theory [data-lab-theory-figure="tree"] .tree-node');
      const nodes = await page.locator('.modal--lab-theory .tree-node').count();
      assert(nodes === 30, `樹形図の枝（2＋4＋8＋16）：${nodes}`);
      await closeWhy(page);

      await page.evaluate(() => window.__patternBuilder.startLab('lab-dice', { seed: 5 }));
      await page.waitForSelector('[data-lab-play="lab-dice"]');
      await page.locator('[data-lab-config="diceCount:3"]').click();
      await page.waitForSelector('[data-lab-config="diceCount:3"][aria-pressed="true"]');
      assert(await page.locator('[data-lab-apparatus] .lab-part').count() === 3, 'サイコロA〜C');
      await runLab(page, 1000, 1000);
      const s3 = await page.evaluate(() => {
        const s = window.__patternBuilder.lab.session;
        return { n: s.counts.length, sum: s.counts.reduce((a, b) => a + b, 0), obs: s.observation };
      });
      assert(s3.n === 216 && s3.sum === 1000, `216通り・合計 ${s3.sum}`);
      assert(s3.obs.targetId === 'sum-eq:10', `既定は和が10：${s3.obs.targetId}`);
      assert(await page.locator('[data-lab-freq-row]').count() === 16, '和は3〜18の16種類');
      const why = await openWhy(page);
      assert(why.includes('216通り') && why.includes('27通り'), '和が10：27/216');
      await page.waitForSelector('[data-lab-table-set]');
      assert(await page.locator('[data-lab-table-set-part]').count() === 6, 'Cの目ごとの表が6つ');
      assert(await page.locator('[data-lab-tset-match]').count() === 27, '和が10のマスが27個');
      await page.screenshot({ path: path.join(shotDir, 'lab-dice3-theory.png') });
      await page.locator('.modal--lab-theory [data-lab-theory-mode]').count().then(async (k) => {
        if (k) throw new Error('和が10には反対の場合の切り替えはない');
      });
      await closeWhy(page);
      // 反対の場合：少なくとも1個が6（3個とも6以外 125通り）
      await page.evaluate(() => window.__patternBuilder.lab.session.setObservation({ distributionId: 'sixes', targetId: 'some-six' }));
      await page.evaluate(() => window.__patternBuilder.lab.refresh());
      await openWhy(page);
      await page.locator('[data-lab-theory-mode="complement"]').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-lab-tset-match]').length === 125);
      await closeWhy(page);
    });
    await page.context().close();
  }

  /** Ver. 0.8.1 追加：グラフの変化（一括実験のアニメーション・1回目からの変化・止める・結果まで進める） */
  async function scenarioGraphMotion(browser) {
    for (const vp of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
      const label = `${vp.width}x${vp.height}`;
      const page = await newPage(browser, vp);
      await check(`確率実験室：グラフの変化（${label}）。初期はオンで、100回・1,000回の途中のグラフが見え、1回目からの変化を再生・停止できる`, async () => {
        await setGrade(page, 'junior2');
        await page.evaluate(() => window.__patternBuilder.startLab('lab-dice', { seed: 1, config: { diceCount: 2 } }));
        await page.waitForSelector('[data-lab-play="lab-dice"]');
        assert(await page.locator('[data-lab-graph-anim="on"]').count() === 1, '初期はオン');
        assert(await page.locator('[data-lab-replay]').isDisabled(), '実験前は再生できない');
        assert(!(await page.locator('.lab-results').textContent()).includes('null'), '"null" を表示しない');
        // オフにすると、一括実験は結果がすぐ出る（変化の表示なし）
        await page.locator('[data-lab-graph-anim]').scrollIntoViewIfNeeded();
        await page.locator('[data-lab-graph-anim]').click();
        await page.waitForSelector('[data-lab-graph-anim="off"]');
        await page.locator('[data-lab-run="10"]').first().click();
        assert(await page.locator('[data-lab-motion]').count() === 0, 'オフでは変化を表示しない');
        await page.waitForSelector('[data-lab-trials="10"]');
        await idle(page);
        await page.locator('[data-lab-graph-anim]').scrollIntoViewIfNeeded();
        await page.locator('[data-lab-graph-anim]').click();
        await page.waitForSelector('[data-lab-graph-anim="on"]');
        // オン：1,000回の途中の実験回数が見える
        const btn = page.locator('[data-lab-run="1000"]').first();
        await btn.scrollIntoViewIfNeeded();
        await btn.click();
        await page.waitForSelector('[data-lab-motion="batch"]');
        const seen = new Set();
        for (let i = 0; i < 6; i += 1) {
          await page.waitForTimeout(250);
          seen.add(await page.locator('[data-lab-trials]').first().getAttribute('data-lab-trials'));
        }
        const mid = [...seen].map(Number).filter((n) => n > 10 && n < 1010);
        assert(mid.length >= 2, `途中の実験回数：${[...seen].join(',')}`);
        await idle(page);
        assert(await trials(page) === 1010, '最後は1,010回');
        assert(await page.locator('[data-lab-motion]').count() === 0, '終わると表示が消える');
        const sum = await page.evaluate(() => window.__patternBuilder.lab.session.counts.reduce((a, b) => a + b, 0));
        assert(sum === 1010, `度数の合計 ${sum}`);
        // 1回目からの変化
        const before = await page.evaluate(() => JSON.stringify(window.__patternBuilder.lab.session.counts));
        await page.locator('[data-lab-replay]').scrollIntoViewIfNeeded();
        await page.locator('[data-lab-replay]').click();
        await page.waitForSelector('[data-lab-motion="replay"]');
        const frames = [];
        for (let i = 0; i < 4; i += 1) {
          await page.waitForTimeout(300);
          frames.push(Number(await page.locator('[data-lab-motion-trials]').getAttribute('data-lab-motion-trials')));
        }
        assert(frames.every((f, i) => i === 0 || f >= frames[i - 1]) && frames[frames.length - 1] > frames[0], `再生のコマ：${frames.join(',')}`);
        assert(frames[0] < 1010, '途中の時点を見せる');
        assert(await page.locator('[data-lab-run="10"]').first().isDisabled(), '再生中は実験できない');
        await page.locator('[data-lab-motion-stop]').click();
        await page.waitForSelector('[data-lab-motion]', { state: 'detached' });
        await idle(page);
        const after = await page.evaluate(() => JSON.stringify(window.__patternBuilder.lab.session.counts));
        assert(after === before, '再生しても実験結果は変わらない');
        assert(await trials(page) === 1010, '止めると今の結果に戻る');
        // 一括実験の途中で「結果まで進める」
        await btn.scrollIntoViewIfNeeded();
        await btn.click();
        await page.waitForSelector('[data-lab-motion="batch"]');
        await page.locator('[data-lab-motion-stop]').click();
        await idle(page);
        assert(await trials(page) === 2010, '結果まで進めると1,000回分そろう');
        if (vp.width === 390) await page.screenshot({ path: path.join(shotDir, `lab-graph-motion-${label}.png`), fullPage: true });
        // 1回の実験はアニメーションしない（従来どおり）
        await runLab(page, 1, 2011);
      });
      await page.context().close();
    }
  }

  // ---------------------------------------------------------------- 第7-C段階（Ver. 0.8.2）：テーマ実験
  const themePhase = (page) => page.locator('[data-theme-id]').first().getAttribute('data-theme-phase');
  const themeIdle = (page) => page.waitForFunction(() => {
    const t = window.__patternBuilder.labTheme;
    return t && !t.ts.busy;
  });
  /** 表示中の実験の実験ボタン（テーマの各条件は別々の画面。表示中のものだけ） */
  async function runTheme(page, n) {
    await themeIdle(page);
    const before = await page.evaluate(() => window.__patternBuilder.labTheme.ts.totalTrials);
    const btn = page.locator(`[data-theme-step]:not([hidden]) [data-lab-run="${n}"], [data-theme-step]:not([hidden]) [data-lab-compare-run="${n}"]`).first();
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    await page.waitForFunction((x) => window.__patternBuilder.labTheme.ts.totalTrials > x, before);
    await themeIdle(page);
    // グラフの変化のアニメーションが終わるまで待つ
    await page.waitForFunction(() => !window.__patternBuilder.lab?.busy);
  }
  async function openThemeTab(page) {
    await setGrade(page, 'junior2');
    await page.locator('[data-action="lab"]').click();
    await page.waitForSelector('.lab-select[data-lab-mode="free"]');
    await page.locator('[data-lab-mode-tab="theme"]').click();
    await page.waitForSelector('.lab-select[data-lab-mode="theme"]');
  }

  async function scenarioThemeList(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('テーマ実験：自由実験／テーマ実験のタブ（初期は自由実験）。18テーマ・4チャプター、すべて最初から選べる。クリア表示はない', async () => {
      await setGrade(page, 'junior2');
      await page.locator('[data-action="lab"]').click();
      await page.waitForSelector('.lab-select[data-lab-mode="free"]');
      assert(await page.locator('[data-lab-mode-tab="free"][aria-selected="true"]').count() === 1, '初期は自由実験');
      assert(await page.locator('[data-lab-id]').count() === 6, '自由実験の6つの実験');
      await page.locator('[data-lab-mode-tab="theme"]').click();
      await page.waitForSelector('[data-theme-list]');
      assert(await page.locator('[data-theme-chapter]').count() === 4, '4チャプター');
      const ids = await page.locator('[data-theme-open]').evaluateAll((els) => els.map((e) => e.dataset.themeOpen));
      assert(ids.length === 18 && ids[0] === 'theme-01' && ids[17] === 'theme-18', `テーマ：${ids.length}`);
      assert(await page.locator('[data-theme-open]:disabled').count() === 0, 'すべて選べる');
      const text = await page.locator('[data-theme-list]').textContent();
      assert(!/クリア|★|達成率|COMPLETE/.test(text), 'クリア・スター・達成率は出さない');
      await page.screenshot({ path: path.join(shotDir, 'lab-theme-list-1024x768.png'), fullPage: true });
      // 実験を開いて戻ると、テーマ実験のタブのまま
      await page.locator('[data-theme-open="theme-01"]').click();
      await page.waitForSelector('[data-theme-phase="intro"]');
      await page.locator('[data-theme-view="intro"] [data-action="back"]').click();
      await page.waitForSelector('.lab-select[data-lab-mode="theme"]');
      await page.locator('[data-lab-mode-tab="free"]').click();
      await page.waitForSelector('[data-lab-id="lab-coin"]');
    });
    await page.context().close();
  }

  async function scenarioThemeFlow(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    await check('テーマ実験 THEME 01：予想 → 実験（条件は固定・ガイド）→ 発見（実験結果と理論値・コメント）→ クイズ（答え直し）→ まとめ。何も保存しない', async () => {
      await openThemeTab(page);
      const before = await recordsOf(page);
      const lsBefore = await storage(page);
      await page.locator('[data-theme-open="theme-01"]').click();
      await page.waitForSelector('[data-theme-phase="intro"]');
      assert((await page.locator('[data-theme-question]').textContent()).length > 5, '疑問');
      assert(await page.locator('[data-theme-start="predicted"]').isDisabled(), '予想を選ぶまで「予想して実験する」は押せない');
      const opt = await page.locator('[data-theme-predict]').first().getAttribute('data-theme-predict');
      await page.locator(`[data-theme-predict="${opt}"]`).click();
      await page.locator('[data-theme-start="predicted"]').click();
      await page.waitForSelector('[data-theme-phase="experiment"]');
      assert(await page.locator('[data-theme-step]:not([hidden]) [data-lab-locked]').count() === 1, '実験条件は固定');
      assert(await page.locator('[data-theme-step]:not([hidden]) [data-lab-config]').count() === 0 || await page.locator('[data-theme-step]:not([hidden]) .lab-config select:not([disabled])').count() === 0, '条件は変えられない');
      assert(await page.locator('[data-theme-step]:not([hidden]) .lab-predict').count() === 0, '自由実験の予想欄は出さない（同じ問いを二度聞かない）');
      assert(await page.locator('[data-theme-discover]').isDisabled(), '0回では発見へ進めない');
      const guide0 = await page.locator('[data-theme-guide]').first().textContent();
      assert(await page.evaluate(() => window.__patternBuilder.labTheme.ts.predicted), '予想あり');
      await runTheme(page, 1);
      assert(!(await page.locator('[data-theme-discover]').first().isDisabled()), '1回で発見へ進める');
      await runTheme(page, 10);
      await runTheme(page, 100);
      const guide1 = await page.locator('[data-theme-guide]').first().textContent();
      assert(guide0 !== guide1, '実験回数に合わせてガイドが変わる');
      await page.screenshot({ path: path.join(shotDir, 'lab-theme-experiment-1366x768.png') });
      await page.locator('[data-theme-discover]').first().click();
      await page.waitForSelector('[data-theme-phase="discovery"]');
      assert(await page.evaluate(() => window.__patternBuilder.labTheme.ts.totalTrials) === 111, '111回');
      const rel = await page.locator('[data-theme-row] [data-theme-relative]').first().textContent();
      assert(/[%％]/.test(rel), `相対度数：${rel}`);
      assert((await page.locator('[data-theme-comments]').textContent()).includes('理論上の確率'), '実際の結果に合わせたコメント');
      // なぜこの確率になるの？
      await page.locator('[data-theme-why]').first().click();
      await page.waitForSelector('.modal--lab-theory');
      await page.locator('.modal--lab-theory [data-action="close-theory"]').click();
      await page.waitForSelector('.modal--lab-theory', { state: 'detached' });
      // クイズ：間違えても答え直せる（不正解の音は鳴らさない）。解説を見る
      const answer = await page.evaluate(() => window.__patternBuilder.labTheme.theme.quiz[0].answer);
      const wrong = await page.locator('[data-theme-quiz="0"] [data-theme-quiz-option]').evaluateAll((els, a) => els.map((e) => e.dataset.themeQuizOption).find((x) => x !== a), answer);
      const logStart = await page.evaluate(() => window.__patternBuilder.sound.log.length);
      await page.locator(`[data-theme-quiz="0"] [data-theme-quiz-option="${wrong}"]`).click();
      await page.waitForSelector('[data-theme-quiz="0"] [data-theme-quiz-feedback="retry"]');
      const sounds = await page.evaluate((n) => window.__patternBuilder.sound.log.slice(n).map((e) => e.id), logStart);
      assert(!sounds.some((id) => /wrong|incorrect|miss/i.test(id)), `不正解の音は鳴らさない：${sounds}`);
      await page.locator(`[data-theme-quiz="0"] [data-theme-quiz-option="${answer}"]`).click();
      await page.waitForSelector('[data-theme-quiz="0"] [data-theme-quiz-feedback="correct"]');
      await page.screenshot({ path: path.join(shotDir, 'lab-theme-discovery-1366x768.png'), fullPage: true });
      await page.locator('[data-theme-complete]').click();
      await page.waitForSelector('[data-theme-done]');
      assert((await page.locator('[data-theme-done]').textContent()).includes('THEME COMPLETE!'), 'THEME COMPLETE!');
      for (const sel of ['[data-theme-next]', '[data-theme-restart]', '[data-theme-free]', '[data-theme-lesson]', '[data-theme-to-list]']) {
        assert(await page.locator(sel).count() >= 1, `ボタン ${sel}`);
      }
      await page.screenshot({ path: path.join(shotDir, 'lab-theme-complete-1366x768.png'), fullPage: true });
      assert(await recordsOf(page) === before, '学習記録は変わらない');
      assert(await storage(page) === lsBefore, '保存データは変わらない');
      // 次のテーマへ
      await page.locator('[data-theme-next]').click();
      await page.waitForSelector('[data-theme-id="theme-02"][data-theme-phase="intro"]');
    });
    await check('テーマ実験：予想せずに実験できる。途中で終了するときは確認する（つづける・終了する）', async () => {
      await page.locator('[data-theme-start="skip"]').click();
      await page.waitForSelector('[data-theme-phase="experiment"]');
      assert(await page.evaluate(() => window.__patternBuilder.labTheme.ts.predicted === false), '予想なし');
      await runTheme(page, 10);
      await page.locator('[data-theme-step]:not([hidden]) [data-action="back"]').first().click();
      await page.waitForSelector('.modal--confirm');
      assert((await page.locator('.modal--confirm').textContent()).includes('保存されません'), '確認の文');
      await confirmCancel(page);
      assert(await themePhase(page) === 'experiment', 'つづける');
      await page.locator('[data-theme-step]:not([hidden]) [data-action="back"]').first().click();
      await confirmOk(page);
      await page.waitForSelector('.lab-select[data-lab-mode="theme"]');
    });
    await check('テーマ実験：「この条件で自由実験する」は新しい自由実験（0回から・同じ条件）。「もう一度実験する」は0回から。関連するレッスンを開ける', async () => {
      await page.evaluate(() => window.__patternBuilder.startTheme('theme-08', { developer: { phase: 'complete' }, seed: 1 }));
      await page.waitForSelector('[data-theme-done]');
      assert(await page.locator('[data-theme-dev]').count() >= 1, '開発者のテスト用データと表示');
      assert(await page.locator('[data-theme-next]').count() === 1, 'THEME 08 には次のテーマがある');
      await page.locator('[data-theme-free="0"]').click();
      await page.waitForSelector('[data-lab-play="lab-dice"]');
      assert(await trials(page) === 0, '0回から');
      assert(await page.evaluate(() => window.__patternBuilder.lab.session.config.diceCount) === 3, 'サイコロ3個');
      assert(await page.locator('[data-lab-locked]').count() === 0, '自由実験では条件を変えられる');
      await page.evaluate(() => window.__patternBuilder.startTheme('theme-18', { developer: { phase: 'complete' }, seed: 1 }));
      await page.waitForSelector('[data-theme-done]');
      assert(await page.locator('[data-theme-next]').count() === 0, 'THEME 18 には「次のテーマへ」がない');
      const lesson = await page.locator('[data-theme-lesson]').first().getAttribute('data-theme-lesson');
      assert(lesson === 'lesson-09', `関連レッスン：${lesson}`);
      // もう一度実験する：同じテーマを0回から
      await page.locator('[data-theme-restart]').click();
      await page.waitForSelector('[data-theme-id="theme-18"][data-theme-phase="intro"]');
      assert(await page.evaluate(() => window.__patternBuilder.labTheme.ts.totalTrials) === 0, 'もう一度実験すると0回から');
      await page.evaluate(() => window.__patternBuilder.startTheme('theme-18', { developer: { phase: 'complete' }, seed: 1 }));
      await page.waitForSelector('[data-theme-done]');
      await page.locator('[data-theme-lesson]').first().click();
      await page.waitForSelector('[data-screen="lesson"], [data-screen="lessons"]');
    });
    await page.context().close();
  }

  async function scenarioThemeSpecial(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('テーマ実験 THEME 02：表が3回続いた直後の結果を数える（10・100回をまたいで累計。リセットで0）', async () => {
      await setGrade(page, 'junior2');
      await page.evaluate(() => window.__patternBuilder.startTheme('theme-02', { seed: 5 }));
      await page.locator('[data-theme-start="skip"]').click();
      await page.waitForSelector('[data-theme-streak]');
      assert(await page.locator('[data-theme-streak]').first().getAttribute('data-theme-streak') === '0', '最初は0');
      await runTheme(page, 100);
      await runTheme(page, 1000);
      const st = await page.evaluate(() => window.__patternBuilder.labTheme.ts.streakStats());
      const shown = await page.locator('[data-theme-streak]').first().evaluate((e) => [e.dataset.themeStreak, e.dataset.themeStreakSame, e.dataset.themeStreakOther].map(Number));
      assert(shown[0] === st.eligible && shown[1] === st.same && shown[2] === st.other, `表示：${shown} 集計：${JSON.stringify(st)}`);
      assert(st.eligible > 60 && st.same + st.other === st.eligible, `該当 ${st.eligible}`);
      // 1回目からの変化の再生では数えない
      await page.locator('[data-theme-step]:not([hidden]) [data-lab-replay]').first().click();
      await page.waitForSelector('[data-lab-motion="replay"]');
      await page.locator('[data-lab-motion-stop]').click();
      await page.waitForSelector('[data-lab-motion]', { state: 'detached' });
      await themeIdle(page);
      assert((await page.evaluate(() => window.__patternBuilder.labTheme.ts.streakStats().eligible)) === st.eligible, '再生では増えない');
      await page.locator('[data-theme-step]:not([hidden]) [data-lab-reset]').first().click();
      await confirmOk(page);
      await page.waitForFunction(() => window.__patternBuilder.labTheme.ts.streakStats().eligible === 0);
    });
    await check('テーマ実験 THEME 11：2つの条件（戻さない・同時）を切り替えて実験。両方1回以上で発見へ', async () => {
      await page.evaluate(() => window.__patternBuilder.startTheme('theme-11', { seed: 2 }));
      await page.locator('[data-theme-start="skip"]').click();
      await page.waitForSelector('[data-theme-step-select]');
      assert(await page.locator('[data-theme-step-select]').first().count() === 1, '条件の切り替え');
      await runTheme(page, 10);
      assert(await page.locator('[data-theme-discover]:visible').isDisabled(), 'もう1つの条件がまだ');
      assert(await page.locator('[data-theme-missing]:visible').count() === 1, 'まだの条件を表示');
      await page.locator('[data-theme-step-select="1"]:visible').click();
      await page.waitForSelector('[data-theme-step="1"]:not([hidden])');
      await runTheme(page, 10);
      const t = await page.evaluate(() => [0, 1].map((i) => window.__patternBuilder.labTheme.ts.trialsOf(i)));
      assert(t.join(',') === '10,10', `条件ごとの回数：${t}`);
      await page.locator('[data-theme-discover]:visible').click();
      await page.waitForSelector('[data-theme-phase="discovery"]');
      assert(await page.locator('[data-theme-row]').count() >= 2, '両方の条件の結果');
    });
    await check('テーマ実験 THEME 10・13：比較実験（両方○回）で実験し、発見で実験A・Bを比べる', async () => {
      for (const id of ['theme-10', 'theme-13']) {
        await page.evaluate((x) => window.__patternBuilder.startTheme(x, { seed: 3 }), id);
        await page.locator('[data-theme-start="skip"]').click();
        await page.waitForSelector('[data-theme-step]:not([hidden]) [data-lab-comparison]');
        await runTheme(page, 100);
        const t = await page.evaluate(() => window.__patternBuilder.labTheme.ts.trialsOf(0));
        assert(t === 100, `${id}：${t}`);
        await page.locator('[data-theme-discover]:visible').click();
        await page.waitForSelector('[data-theme-phase="discovery"]');
        assert(await page.locator('[data-theme-row]').count() >= 2, `${id}：実験A・B`);
      }
    });
    await check('テーマ実験：グラフの変化は推奨テーマではオン。テーマを終えると元の設定に戻る', async () => {
      await page.evaluate(() => window.__patternBuilder.startLab('lab-coin'));
      await page.waitForSelector('[data-lab-play="lab-coin"]');
      const motion = page.locator('[data-lab-graph-anim]').first();
      {
        await motion.click();
        const off = await page.evaluate(async () => (await import('./js/ui/lab-play-screen.js')).graphMotionPreference());
        assert(off === false, 'オフにした');
        await page.evaluate(() => window.__patternBuilder.startTheme('theme-01'));
        await page.waitForSelector('[data-theme-phase="intro"]');
        assert(await page.evaluate(async () => (await import('./js/ui/lab-play-screen.js')).graphMotionPreference()) === true, 'テーマ中はオン');
        await page.evaluate(() => window.__patternBuilder.showLabSelect('theme'));
        await page.waitForSelector('.lab-select');
        assert(await page.evaluate(async () => (await import('./js/ui/lab-play-screen.js')).graphMotionPreference()) === false, '元の設定に戻る');
        await page.evaluate(async () => (await import('./js/ui/lab-play-screen.js')).setGraphMotionPreference(true));
      }
    });
    await check('テーマ実験：開発者確認（全テーマの検証・途中の画面からのプレビュー）', async () => {
      await page.evaluate(() => window.__patternBuilder.showTitle());
      for (let i = 0; i < 7; i += 1) await page.locator('[data-credit]').click();
      await page.waitForSelector('[data-dev-panel]', { timeout: 10000 });
      await page.locator('[data-dev-tab="lab"]').click();
      await page.waitForSelector('[data-dev-section="lab-themes"]');
      await page.locator('[data-action="dev-lab-theme-validate"]').click();
      await page.waitForSelector('[data-dev-theme-validate="ok"]');
      assert(await page.locator('[data-dev-theme]').count() === 18, 'テーマの一覧');
      await page.locator('[data-dev-field="lab-theme"]').selectOption('theme-13');
      await page.locator('[data-action="dev-lab-theme-quiz"]').click();
      await page.waitForSelector('[data-theme-id="theme-13"][data-theme-phase="discovery"] [data-theme-quiz]');
      assert(await page.locator('[data-theme-dev]:visible').count() >= 1, 'テスト用データと表示');
      await page.locator('[data-theme-view="discovery"] [data-action="back"]').first().click();
      await page.waitForSelector('[data-theme-phase="experiment"]');
    });
    await page.context().close();
  }

  async function scenarioThemeResponsive(browser) {
    for (const vp of SIZES) {
      const label = `${vp.width}x${vp.height}`;
      const page = await newPage(browser, vp);
      await check(`テーマ実験：${label} で横にはみ出さず、実験ボタン・発見へ進むボタンに届く`, async () => {
        await openThemeTab(page);
        await assertNoHorizontalOverflow(page, `${label} テーマ一覧`);
        await page.evaluate(() => window.__patternBuilder.startTheme('theme-11', { seed: 1 }));
        await page.waitForSelector('[data-theme-phase="intro"]');
        await assertNoHorizontalOverflow(page, `${label} 疑問・予想`);
        await page.locator('[data-theme-start="skip"]').scrollIntoViewIfNeeded();
        await page.locator('[data-theme-start="skip"]').click();
        await page.waitForSelector('[data-theme-phase="experiment"]');
        await assertNoHorizontalOverflow(page, `${label} 実験・観察`);
        const run = page.locator('[data-theme-step]:not([hidden]) [data-lab-run="1"]').first();
        await run.scrollIntoViewIfNeeded();
        await assertInViewport(page, '[data-theme-step]:not([hidden]) [data-lab-run="1"]', `${label} 実験ボタン`);
        await page.locator('[data-theme-discover]:visible').scrollIntoViewIfNeeded();
        await assertInViewport(page, '[data-theme-step]:not([hidden]) [data-theme-discover]', `${label} 発見へ進む`);
        if ([390, 844, 1366].includes(vp.width)) await page.screenshot({ path: path.join(shotDir, `lab-theme-experiment-${label}.png`) });
        await page.evaluate(() => window.__patternBuilder.startTheme('theme-02', { developer: { phase: 'discovery' }, seed: 1 }));
        await page.waitForSelector('[data-theme-quiz]');
        await assertNoHorizontalOverflow(page, `${label} 発見`);
        await page.evaluate(() => window.__patternBuilder.startTheme('theme-13', { developer: { phase: 'complete' }, seed: 1 }));
        await page.waitForSelector('[data-theme-done]');
        await assertNoHorizontalOverflow(page, `${label} まとめ`);
        await page.locator('[data-theme-to-list]').scrollIntoViewIfNeeded();
        await assertInViewport(page, '[data-theme-to-list]', `${label} テーマ一覧へ`);
        if ([390, 844].includes(vp.width)) await page.screenshot({ path: path.join(shotDir, `lab-theme-complete-${label}.png`), fullPage: true });
      });
      await page.context().close();
    }
  }

  /** Ver. 0.8.3：小学6年生以上でも選べる・説明文の分数を縦型に・比較実験のグラフの変化 */
  async function scenarioV083(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    const SLASH = /\d\/\d/;
    await check('確率実験室（Ver. 0.8.3）：小学6年生以上でも開ける。あそびかたに確率実験室のページ。関連レッスンはそのコースで受けられるものだけ', async () => {
      await setGrade(page, 'elementary6');
      const before = await recordsOf(page);
      await page.locator('.title__extra-menu [data-action="lab"]').click();
      await page.waitForSelector('.lab-select');
      await page.locator('[data-lab-id="lab-coin"]').click();
      await page.waitForSelector('[data-lab-play="lab-coin"]');
      await runLab(page, 1, 1);
      await page.locator('[data-action="lab-help"]').first().click();
      await page.waitForSelector('.modal--help');
      assert((await page.locator('.modal--help').textContent()).includes('実験して確率を調べよう'), 'あそびかたは確率実験室のページから');
      assert((await page.locator('.help__page-number').textContent()).trim() === '1 / 7', '確率実験室の項目（7ページ）から開く');
      await page.locator('[data-action="help-menu"]').click();
      assert(await page.locator('[data-help-topic="lab"]').count() === 1 && await page.locator('[data-help-topic="theme"]').count() === 1, '小学6年生以上の項目一覧にも確率実験室・テーマ実験');
      await page.locator('[data-action="close-help"]').click();
      await page.evaluate(() => window.__patternBuilder.startTheme('theme-01', { developer: { phase: 'complete' }, seed: 1 }));
      await page.waitForSelector('[data-theme-view="complete"]:not([hidden])');
      assert(await page.locator('[data-theme-lesson]').count() === 0, '小学6年生以上：LESSON 07（中2）は案内しない');
      await page.evaluate(() => window.__patternBuilder.startTheme('theme-11', { developer: { phase: 'complete' }, seed: 1 }));
      await page.waitForSelector('[data-theme-view="complete"]:not([hidden])');
      assert(await page.locator('[data-theme-lesson="lesson-05"]').count() === 1, '小学6年生以上：LESSON 05 は案内する');
      await setGrade(page, 'junior2');
      await page.evaluate(() => window.__patternBuilder.startTheme('theme-01', { developer: { phase: 'complete' }, seed: 1 }));
      await page.waitForSelector('[data-theme-view="complete"]:not([hidden])');
      assert(await page.locator('[data-theme-lesson="lesson-07"]').count() === 1, '中学2年生以上：LESSON 07 を案内する');
      assert(await recordsOf(page) === before, '学習記録は変わらない');
    });
    await check('確率実験室（Ver. 0.8.3）：説明文・コメント・発見・テーマ実験の文章の分数は縦型（「1/2」の文字を出さない）', async () => {
      await page.evaluate(() => window.__patternBuilder.startLab('lab-coin', { seed: 3, config: { coinCount: 1 } }));
      await page.waitForSelector('[data-lab-play="lab-coin"]');
      await runLab(page, 10, 10);
      await page.locator('[data-lab-play="lab-coin"] [data-lab-theory-toggle]').click();
      await page.waitForSelector('[data-lab-discovery]');
      const theory = page.locator('[data-lab-play="lab-coin"] .lab-theory-panel');
      assert(await theory.locator('.lab-comments .frac, .lab-discovery .frac').count() >= 1, '発見・コメントに縦型の分数');
      assert(!SLASH.test(await theory.textContent()), `理論・発見に「1/2」の文字がない：${await theory.textContent()}`);
      assert(!SLASH.test(await page.locator('[data-lab-play="lab-coin"] .lab-settings').textContent()), '設定の欄にもない');
      await page.locator('[data-lab-play="lab-coin"] [data-lab-why]').click();
      await page.waitForSelector('.lab-theory__explain');
      assert(!SLASH.test(await page.locator('.lab-theory__explain').textContent()), '「なぜこの確率になるの？」の説明');
      await page.locator('.modal [data-action="close-theory"]').click();
      await page.waitForSelector('.lab-theory__explain', { state: 'detached' });
      for (const [id, phase] of [['theme-01', 'intro'], ['theme-02', 'discovery'], ['theme-13', 'discovery'], ['theme-16', 'complete']]) {
        await page.evaluate(([i, p]) => window.__patternBuilder.startTheme(i, { developer: { phase: p }, seed: 1 }), [id, phase]);
        const view = page.locator(`[data-theme-view="${phase}"]:not([hidden])`);
        await view.waitFor();
        const text = await view.textContent();
        assert(!SLASH.test(text), `${id} ${phase}：${text.match(/.{0,20}\d\/\d.{0,10}/)?.[0]}`);
      }
      assert(await page.locator('[data-theme-view="complete"] .frac').count() >= 1, 'まとめに縦型の分数');
    });
    await check('確率実験室（Ver. 0.8.3）：比較実験でもグラフの変化（途中の回数・結果まで進める・1回目からの変化の再生と停止）', async () => {
      await page.evaluate(() => window.__patternBuilder.startLab('lab-janken', { seed: 9, preset: { mode: 'comparison', comparisonType: 'players' } }));
      await page.waitForSelector('[data-lab-comparison="players"]');
      const cmpIdle = () => page.waitForFunction(() => !window.__patternBuilder.lab.comparison?.busy);
      const sideTrials = () => page.locator('[data-lab-side-trials]').evaluateAll((els) => els.map((e) => Number(e.dataset.labSideTrials)));
      assert(await page.locator('[data-lab-comparison] [data-lab-graph-anim="on"]').count() === 1, '自由実験と同じ設定（初期はオン）');
      assert(await page.locator('[data-lab-comparison] [data-lab-replay]').isDisabled(), '実験前は再生できない');
      await page.locator('[data-lab-compare-run="1000"]').click();
      await page.waitForSelector('[data-lab-comparison] [data-lab-motion="batch"]');
      const seen = new Set();
      for (let i = 0; i < 6; i += 1) {
        await page.waitForTimeout(250);
        const t = await sideTrials();
        assert(t[0] === t[1], `左右は同じ回数：${t}`);
        seen.add(t[0]);
      }
      const mid = [...seen].filter((n) => n > 0 && n < 1000);
      assert(mid.length >= 2, `途中の実験回数：${[...seen].join(',')}`);
      assert(await page.locator('[data-lab-compare-run="10"]').isDisabled(), '変化の表示中は実験できない');
      await cmpIdle();
      assert((await sideTrials()).join(',') === '1000,1000', '最後は両方1,000回');
      assert(await page.locator('[data-lab-comparison] [data-lab-motion]').count() === 0, '終わると表示が消える');
      const counts = () => page.evaluate(() => JSON.stringify(window.__patternBuilder.lab.comparison.cmp.sides.map((s) => s.counts)));
      const sums = await page.evaluate(() => window.__patternBuilder.lab.comparison.cmp.sides.map((s) => s.counts.reduce((a, b) => a + b, 0)).join(','));
      assert(sums === '1000,1000', `度数の合計：${sums}`);
      // 同じシードでまとめて行った結果と同じ（変化を見せても結果は調整しない）
      const animated = await counts();
      await page.evaluate(() => window.__patternBuilder.startLab('lab-janken', { seed: 9, preset: { mode: 'comparison', comparisonType: 'players' } }));
      await page.waitForSelector('[data-lab-comparison="players"]');
      await page.locator('[data-lab-comparison] [data-lab-graph-anim]').click();
      await page.waitForSelector('[data-lab-comparison] [data-lab-graph-anim="off"]');
      await page.locator('[data-lab-compare-run="1000"]').click();
      assert(await page.locator('[data-lab-comparison] [data-lab-motion]').count() === 0, 'オフでは変化を表示しない');
      await cmpIdle();
      assert(await counts() === animated, '少しずつ行っても、まとめて行った場合と同じ結果');
      await page.locator('[data-lab-comparison] [data-lab-graph-anim]').click();
      await page.waitForSelector('[data-lab-comparison] [data-lab-graph-anim="on"]');
      // 1回目からの変化
      await page.locator('[data-lab-comparison] [data-lab-replay]').click();
      await page.waitForSelector('[data-lab-comparison] [data-lab-motion="replay"]');
      const frames = [];
      for (let i = 0; i < 4; i += 1) {
        await page.waitForTimeout(300);
        frames.push(Number(await page.locator('[data-lab-comparison] [data-lab-motion-trials]').getAttribute('data-lab-motion-trials')));
        const t = await sideTrials();
        assert(t[0] === t[1] && t[0] === frames[frames.length - 1], `カードもその時点の回数：${t} / ${frames}`);
      }
      assert(frames.every((f, i) => i === 0 || f >= frames[i - 1]) && frames[frames.length - 1] > frames[0] && frames[0] < 1000, `再生のコマ：${frames}`);
      await page.locator('[data-lab-comparison] [data-lab-motion-stop]').click();
      await page.waitForSelector('[data-lab-comparison] [data-lab-motion]', { state: 'detached' });
      await cmpIdle();
      assert(await counts() === animated, '再生しても実験結果は変わらない');
      assert((await sideTrials()).join(',') === '1000,1000', '止めると今の結果に戻る');
      // 途中で「結果まで進める」
      await page.locator('[data-lab-compare-run="1000"]').click();
      await page.waitForSelector('[data-lab-comparison] [data-lab-motion="batch"]');
      await page.locator('[data-lab-comparison] [data-lab-motion-stop]').click();
      await cmpIdle();
      assert((await sideTrials()).join(',') === '2000,2000', '結果まで進めると両方2,000回');
      await assertNoHorizontalOverflow(page, '比較画面（グラフの変化）');
      await page.screenshot({ path: path.join(shotDir, 'lab-comparison-motion-1366x768.png') });
    });
    await page.context().close();
  }

  return {
    scenarioTitle, scenarioRun, scenarioCoin, scenarioDeveloper, scenarioResponsive,
    scenarioBall, scenarioLottery, scenarioJanken, scenarioRoulette, scenarioComparison, scenarioDeveloper7B, scenarioResponsive7B,
    scenarioMoreParts, scenarioGraphMotion,
    scenarioThemeList, scenarioThemeFlow, scenarioThemeSpecial, scenarioThemeResponsive,
    scenarioV083,
  };
}
