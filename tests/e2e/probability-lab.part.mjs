/**
 * 第7-A段階（確率実験室 Ver. 0.8.0）のブラウザでの動作確認。smoke.mjs から読み込んで使う（PB_ONLY=lab）。
 * - タイトル画面の「確率実験室」は中学2年生以上だけ（主要な5つのモードはそのまま）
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
    await check('確率実験室：タイトル画面のカードは中学2年生以上だけ（主要な5つのモードはそのまま）', async () => {
      for (const g of ['elementary6']) {
        await setGrade(page, g);
        assert(await page.locator('[data-action="lab"]').count() === 0, `${g} には出さない`);
      }
      await setGrade(page, 'junior2');
      assert(await page.locator('.title__extra-menu [data-action="lab"]').count() === 1, '中学2年生以上には出す');
      assert(await page.locator('.title__main-menu .menu-card').count() === 5, '主要な5つのモード');
      const order = await page.locator('.title__main-menu, .title__extra-menu, .title__sub-menu').evaluateAll((els) => els.map((e) => e.className.split(' ')[0]));
      assert(order.join(',') === 'title__main-menu,title__extra-menu,title__sub-menu', `並び：${order}`);
      const text = await page.locator('[data-action="lab"]').textContent();
      assert(!/LEARNING|CHALLENGE|ADVENTURE/.test(text), 'カテゴリの英語の見出しは出さない');
      await page.screenshot({ path: path.join(shotDir, 'lab-title-1024x768.png') });
    });
    await check('確率実験室：実験選択（コイン・サイコロは開ける、ほかの4つは COMING SOON で開けない）', async () => {
      await page.locator('[data-action="lab"]').click();
      await page.waitForSelector('.lab-select');
      assert(await page.locator('[data-lab-id]').count() === 2, '開ける実験は2つ');
      assert(await page.locator('[data-lab-soon]').count() === 4, '準備中は4つ');
      const soon = page.locator('[data-lab-soon="lab-ball"]');
      assert((await soon.textContent()).includes('COMING SOON'), 'COMING SOON の表示');
      await soon.click({ force: true }).catch(() => {});
      await page.waitForTimeout(200);
      assert(await page.locator('.lab-select').count() === 1, '準備中の実験は開かない');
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

  return {
    scenarioTitle, scenarioRun, scenarioCoin, scenarioDeveloper, scenarioResponsive,
  };
}
