/**
 * Ver. 0.7.6（エンディング演出）のブラウザでの動作確認。smoke.mjs から読み込んで使う（PB_ONLY=ending）。
 * - クエストの WORLD 04 のボスを倒すと、結果画面の前に20秒のエンディング（No.001〜020・背景の切り替え）。2回目は流さない
 * - パーフェクトチャレンジで最高の称号に届くと20秒のエンディング（10の称号・星空）。最後まで流すと製作の表示のあと結果画面へ
 * - 見たエンディングがあるとタイトル画面に👑。1つなら直接、複数なら選んで見返す。Esc・スキップで戻る
 * - 開発者確認画面からのプレビューは記録しない（👑は出ない）
 * - 画面サイズごとの表示（スキップが画面内・横にはみ出さない）
 * 音楽が実際に聞こえるかは確認しない（ヘッドレスの Chrome）。
 */
import path from 'node:path';
import { openTitleMode, revealTitleMode } from './title-menu.mjs';

export function endingScenarios(hp) {
  const {
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir, solveQuestion, waitBattle, solveChallengeQuestion, collection,
  } = hp;

  const endings = (page) => page.evaluate(() => window.__patternBuilder.store.data.endings);
  const activeTheme = (page) => page.locator('.ending__bg.is-active').getAttribute('data-world-theme');

  async function scenarioQuestEnding(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('エンディング：WORLD 04 のボスを倒すと、結果画面の前に20秒のエンディング（No.001〜020・ステージの背景）→ スキップで結果画面・2回目は流さない', async () => {
      await collection.setGrade(page, 'elementary6');
      const { stagesOf, bestMap } = collection;
      await collection.setBest(page, { ...bestMap([...stagesOf(1), ...stagesOf(2), ...stagesOf(3)], 2), '04-1': 2, '04-2': 2, '04-3': 2, '04-4': 2 });
      assert(await page.locator('[data-action="ending"]').count() === 0, 'まだ👑はない');
      await page.evaluate(() => window.__patternBuilder.startQuestStage('04-boss', { seed: 21 }));
      await waitBattle(page);
      const n = await page.evaluate(() => window.__patternBuilder.quest.state.session.items.length);
      for (let i = 0; i < n; i += 1) {
        await page.waitForSelector('[data-quest-hud]');
        await solveQuestion(page);
        await page.locator('.action--next').click();
      }
      await page.waitForSelector('.ending[data-ending="quest-chapter1"]');
      assert(await page.locator('[data-quest-result]').count() === 0, '結果画面より先');
      assert(await page.locator('.ending-card--monster').count() === 20, 'モンスター20体');
      const head = await page.locator('.ending__head').textContent();
      assert(head.includes('CHAPTER 1 CLEAR!'), head);
      assert((await page.locator('.ending-card').first().textContent()).includes('No.001'), 'No.001 から');
      assert((await page.locator('.ending-card').last().textContent()).includes('No.020'), 'No.020 まで');
      assert(await page.locator('.ending__credit').textContent() === '製作　T.TAKEMOTO / KEC Glows', '製作の表示');
      assert(await activeTheme(page) === 'world-01', `最初は WORLD 01 の背景：${await activeTheme(page)}`);
      await assertInViewport(page, '[data-action="ending-skip"]', 'スキップ');
      assert(Boolean((await endings(page))['quest-chapter1']), '流し始めたときに見たことを記録');
      await page.waitForTimeout(8000);
      const theme = await activeTheme(page);
      assert(theme && theme !== 'world-01', `スクロールに合わせて背景が変わる：${theme}`);
      await page.screenshot({ path: path.join(shotDir, 'ending-quest-1024x768.png') });
      await page.locator('[data-action="ending-skip"]').click();
      await page.waitForSelector('[data-quest-result="clear"]');
      assert(await page.locator('.ending').count() === 0, 'エンディングを閉じた');
      assert((await page.locator('.quest-result').textContent()).includes('CHAPTER CLEAR!'), '結果画面');
      const log = await page.evaluate(() => (window.__patternBuilder.sound.log ?? []).map((x) => x.id));
      assert(log.includes('chapterClear'), `結果画面の音：${log}`);
      // 同じボスをもう一度倒しても、エンディングは流さない
      const again = await collection.clearStage(page, '04-boss', 22);
      assert(page.lastEnding === null, `2回目は流さない：${page.lastEnding}`);
      assert(again.includes('BOSS CLEAR!'), '結果画面');
    });
    await check('エンディング：タイトル画面の👑（1つだけなら直接流す）・Esc でタイトルへ。再読み込みしても👑は残る', async () => {
      await page.evaluate(() => window.__patternBuilder.showTitle());
      await page.waitForSelector('[data-action="ending"]');
      await assertInViewport(page, '[data-action="ending"]', '👑');
      await page.locator('[data-action="ending"]').click();
      await page.waitForSelector('.ending[data-ending="quest-chapter1"]');
      await page.keyboard.press('Escape');
      await page.waitForSelector('.title');
      assert(await page.locator('.ending').count() === 0, 'Esc で閉じる');
      await page.reload();
      await page.waitForSelector('.title');
      assert(await page.locator('[data-action="ending"]').count() === 1, '再読み込み後も👑');
    });
    await page.context().close();
  }

  async function scenarioChallengeEnding(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('エンディング：パーフェクトチャレンジで最高の称号に届くと20秒のエンディング（10の称号・星空）。最後まで流すと製作の表示のあと結果画面', async () => {
      await page.evaluate(() => window.__patternBuilder.store.update((d) => {
        d.challengeRecords['elementary6:counting-mixed'] = {
          attempts: 9, completedAttempts: 9, abandonedAttempts: 0, perfectCount: 9, starCount: 21, currentStreak: 9, bestStreak: 9,
          lastPlayedAt: null, lastPerfectAt: null,
          unlockedTitles: ['01', '02', '03', '04', '05', '06', '07', '08', '09'].map((n) => `perfect-title-${n}`),
        };
      }));
      await openTitleMode(page, 'challenge');
      await page.waitForSelector('.challenge-setup');
      await page.locator('[data-course="counting-mixed"]').click();
      await page.locator('[data-group="difficulty"][data-value="3"]').click();
      await page.locator('[data-action="challenge-start"]').click();
      await page.waitForSelector('[data-challenge-progress]');
      for (let i = 0; i < 5; i += 1) await solveChallengeQuestion(page);
      await page.waitForSelector('.ending[data-ending="challenge"]');
      assert(await page.locator('.ending__sky').count() === 1, '星空の背景');
      assert(await page.locator('.ending-card--title').count() === 10, '10の称号');
      assert((await page.locator('.ending-card').last().textContent()).includes('パターン・ゴッド'), '最後は最高の称号');
      await page.waitForTimeout(2500);
      await page.screenshot({ path: path.join(shotDir, 'ending-challenge-1024x768.png') });
      await page.waitForSelector('.ending__credit.is-shown', { timeout: 25000 });
      await page.screenshot({ path: path.join(shotDir, 'ending-credit-1024x768.png') });
      await page.waitForSelector('.ch-result', { timeout: 15000 });
      assert(await page.locator('.ending').count() === 0, '最後まで流すと自動で閉じる');
      assert((await page.locator('.ch-result__title').textContent()) === 'PERFECT!', 'PERFECT!');
      assert(await page.locator('[data-new-title="perfect-title-10"]').count() === 1, '最高の称号');
      assert(Boolean((await endings(page)).challenge), '記録');
    });
    await page.context().close();
  }

  async function scenarioPicker(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    await check('エンディング：複数見たときは👑から選ぶ（3種類）。100秒のエンディングは No.001〜050', async () => {
      await page.evaluate(() => window.__patternBuilder.store.update((d) => {
        d.endings = { 'quest-chapter1': '2026-12-01T00:00:00.000Z', 'quest-all': '2026-12-02T00:00:00.000Z', challenge: '2026-12-03T00:00:00.000Z' };
      }));
      await page.evaluate(() => window.__patternBuilder.showTitle());
      await page.locator('[data-action="ending"]').click();
      await page.waitForSelector('.ending-picker');
      assert(await page.locator('[data-ending-id]').count() === 3, '3種類');
      assert((await page.locator('[data-ending-id="quest-all"]').textContent()).includes('100秒'), '100秒');
      await page.screenshot({ path: path.join(shotDir, 'ending-picker-1366x768.png') });
      await page.locator('[data-ending-id="quest-all"]').click();
      await page.waitForSelector('.ending[data-ending="quest-all"]');
      assert(await page.locator('.modal').count() === 0, '選んだら閉じる');
      assert(await page.locator('.ending-card--monster').count() === 50, '50体');
      assert((await page.locator('.ending__head').textContent()).includes('ALL WORLD CLEAR!'), '見出し');
      await page.locator('[data-action="ending-skip"]').click();
      await page.waitForSelector('.title');
    });
    await check('エンディング：開発者確認画面のプレビューは記録しない（👑は出ない）', async () => {
      await page.evaluate(() => window.__patternBuilder.store.update((d) => { d.endings = {}; }));
      await page.evaluate(() => window.__patternBuilder.startEnding('challenge', { record: false }));
      await page.waitForSelector('.ending[data-ending="challenge"]');
      await page.locator('[data-action="ending-skip"]').click();
      await page.waitForSelector('.title');
      assert(Object.keys(await endings(page)).length === 0, '記録しない');
      assert(await page.locator('[data-action="ending"]').count() === 0, '👑は出ない');
    });
    await page.context().close();
  }

  async function scenarioResponsive(browser) {
    const sizes = [
      { width: 320, height: 568 }, { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 568, height: 320 },
      { width: 768, height: 1024 }, { width: 1920, height: 1080 },
    ];
    for (const vp of sizes) {
      const tag = `${vp.width}x${vp.height}`;
      const page = await newPage(browser, vp);
      await check(`エンディング：${tag} で👑・スキップ・カードが画面内（横にはみ出さない）`, async () => {
        await page.evaluate(() => window.__patternBuilder.store.update((d) => { d.endings = { 'quest-all': '2026-12-02T00:00:00.000Z' }; }));
        await page.evaluate(() => window.__patternBuilder.showTitle());
        await assertInViewport(page, '[data-action="ending"]', `${tag} 👑`);
        const crown = await page.locator('[data-action="ending"]').boundingBox();
        const sound = await page.locator('.title__sound').boundingBox();
        assert(crown.x + crown.width <= sound.x + 1 || crown.y + crown.height <= sound.y + 1, `${tag}: 👑と効果音のボタンが重なる`);
        await page.locator('[data-action="ending"]').click();
        await page.waitForSelector('.ending[data-ending="quest-all"]');
        await page.waitForTimeout(4500);
        await assertInViewport(page, '[data-action="ending-skip"]', `${tag} スキップ`);
        await assertNoHorizontalOverflow(page, `${tag} エンディング`);
        const over = await page.evaluate(() => [...document.querySelectorAll('.ending-card')]
          .filter((c) => { const r = c.getBoundingClientRect(); return r.left < -1 || r.right > window.innerWidth + 1; }).length);
        assert(over === 0, `${tag}: 横にはみ出すカード ${over}`);
        await page.screenshot({ path: path.join(shotDir, `ending-${tag}.png`) });
        await page.locator('[data-action="ending-skip"]').click();
        await page.waitForSelector('.title');
      });
      await page.context().close();
    }
  }

  return {
    scenarioQuestEnding, scenarioChallengeEnding, scenarioPicker, scenarioResponsive,
  };
}
