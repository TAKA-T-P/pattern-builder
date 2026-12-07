/**
 * 第6-C段階（全ワールド・モンスター図鑑）のブラウザでの動作確認。smoke.mjs から読み込んで使う（PB_ONLY=collection）。
 * - ワールドマップのチャプター（小6は CHAPTER 1 だけ・中2は CHAPTER 1・2 の10ワールド）
 * - 実際のバトルで CHAPTER CLEAR!・COLLECTION COMPLETE!・ALL WORLD CLEAR!・PERFECT QUEST COMPLETE! を1つの結果画面にまとめること
 * - モンスター図鑑（一覧・絞り込み・詳細・もう一度戦う・未解放のステージへ移動できないこと・学習記録からの入口）
 * - Ver. 0.7.0 の保存データ（WORLD 01 攻略済み）を読み込んだときの図鑑・WORLD 02 の解放
 * - 開発者確認画面の図鑑のプレビュー・演出の確認（保存データは変わらない）
 * - 12の画面サイズでの図鑑・詳細・中2のワールドマップの表示
 * 記録は store.update で直接書き込んで用意する（前のステージをクリアした状態）。バトルの解答は ?test フックを使う。
 */
import path from 'node:path';
import { openTitleMode, revealTitleMode } from './title-menu.mjs';

const SIZES = [
  { width: 320, height: 568 }, { width: 360, height: 740 }, { width: 390, height: 844 },
  { width: 568, height: 320 }, { width: 667, height: 375 }, { width: 844, height: 390 }, { width: 932, height: 430 },
  { width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1024, height: 1366 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 },
];
const pad2 = (n) => String(n).padStart(2, '0');
const stagesOf = (n) => [1, 2, 3, 4].map((k) => `${pad2(n)}-${k}`).concat(`${pad2(n)}-boss`);

export function collectionScenarios(hp) {
  const {
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir, solveQuestion, waitBattle,
  } = hp;

  const sounds = (page) => page.evaluate(() => (window.__patternBuilder.sound.log ?? []).map((x) => x.id));
  const clearSounds = (page) => page.evaluate(() => { window.__patternBuilder.sound.log.length = 0; });
  /** ステージID → 最高スター（敵の記録は書かない：ステージのクリアから撃破済みとして扱われることも確かめる） */
  const setBest = (page, map) => page.evaluate((m) => window.__patternBuilder.store.update((d) => {
    for (const [id, stars] of Object.entries(m)) {
      d.questRecords.stages[id] = { ...(d.questRecords.stages[id] ?? {}), bestStars: stars, clears: 1, attempts: Math.max(1, d.questRecords.stages[id]?.attempts ?? 0) };
    }
  }), map);
  const bestMap = (ids, stars) => Object.fromEntries(ids.map((id) => [id, stars]));
  async function setGrade(page, grade) {
    await page.evaluate(() => window.__patternBuilder.showTitle());
    await page.locator(`[data-course="${grade}"]`).click();
    await page.waitForSelector(`[data-course="${grade}"][aria-pressed="true"]`);
  }
  async function openWorlds(page) {
    await page.evaluate(() => window.__patternBuilder.showTitle());
    await revealTitleMode(page, 'quest');
    await openTitleMode(page, 'quest');
    await page.waitForSelector('.quest-worlds');
  }
  /**
   * ステージを最後まで正しく解いて結果画面を出す。
   * Ver. 0.7.6：WORLD 04・10 の攻略で初めてのときはエンディングが先に流れるので、流れたID（page.lastEnding）を残してスキップする
   */
  async function clearStage(page, stageId, seed = 7) {
    page.lastEnding = null;
    await page.evaluate(({ id, s }) => window.__patternBuilder.startQuestStage(id, { seed: s }), { id: stageId, s: seed });
    await waitBattle(page);
    const n = await page.evaluate(() => window.__patternBuilder.quest.state.session.items.length);
    for (let i = 0; i < n; i += 1) {
      await page.waitForSelector('[data-quest-hud]');
      await solveQuestion(page);
      await page.locator('.action--next').click();
    }
    await page.waitForSelector('[data-quest-result="clear"], .ending');
    if (await page.locator('.ending').count()) {
      page.lastEnding = await page.locator('.ending').getAttribute('data-ending');
      await page.locator('[data-action="ending-skip"]').click();
      await page.waitForSelector('[data-quest-result="clear"]');
    }
    return page.locator('.quest-result').textContent();
  }

  async function scenarioChapters(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    await check('全ワールド：中2はCHAPTER 1・2の10ワールド、WORLD 01 と 05 が解放、図鑑 0 / 50', async () => {
      await setGrade(page, 'junior2');
      await openWorlds(page);
      assert(await page.locator('[data-quest-chapter]').count() === 2, 'チャプター2つ');
      assert((await page.locator('[data-quest-chapter="2"]').textContent()).includes('確率編'), 'CHAPTER 2 確率編');
      assert(await page.locator('[data-quest-world]').count() === 10, '10ワールド');
      const status = async (id) => page.locator(`[data-quest-world="${id}"]`).getAttribute('data-status');
      assert(await status('world-01') === 'open' && await status('world-05') === 'open', '01 と 05 が解放');
      for (const id of ['world-02', 'world-06', 'world-10']) assert(await status(id) === 'locked', `${id} 未解放`);
      assert((await page.locator('[data-quest-world="world-10"]').textContent()).includes('WORLD 09「運命の塔」を攻略すると解放'), 'WORLD 10 は 09 だけ');
      assert(await page.locator('[data-quest-total-stars]').getAttribute('data-quest-total-stars') === '0/150', '0 / 150');
      assert(await page.locator('[data-quest-collection-count]').getAttribute('data-quest-collection-count') === '0/50', '図鑑 0 / 50');
      assert(!(await page.locator('.quest-summary').textContent()).includes('モンスター'), 'まとめにモンスターの数を出さない（図鑑のボタンだけ）');
      assert(await page.locator('[data-quest-world="world-05"][data-world-theme="world-05"]').count() === 1, 'ワールドのテーマ');
      await page.screenshot({ path: path.join(shotDir, 'collection-worlds-junior2-1366x768.png'), fullPage: true });
    });
    await check('全ワールド：WORLD 05 のステージ（確率編）を始められる・テーマ色の見出し', async () => {
      await page.locator('[data-quest-world="world-05"]').click();
      await page.waitForSelector('.quest-stages[data-world-theme="world-05"]');
      assert(await page.locator('[data-quest-stage="05-1"]').getAttribute('data-status') === 'open', '05-1');
      const text = await clearStage(page, '05-1', 11);
      assert(text.includes('NEW MONSTER!') && text.includes('コインクラブ'), text);
      assert(await page.locator('.quest-result[data-world-theme="world-05"]').count() === 1, '結果のテーマ');
    });
    await page.context().close();
  }

  async function scenarioChapterClear(browser) {
    for (const grade of ['elementary6', 'junior2']) {
      const page = await newPage(browser, { width: 1024, height: 768 });
      await check(`全ワールド：${grade} で WORLD 04 のボスを倒すと CHAPTER CLEAR!（4/4・20/20・スター・20/20）と図鑑完成を1つの結果画面に`, async () => {
        await setGrade(page, grade);
        await setBest(page, {
          ...bestMap([...stagesOf(1), ...stagesOf(2), ...stagesOf(3)], 2), '04-1': 2, '04-2': 2, '04-3': 2, '04-4': 2,
        });
        await clearSounds(page);
        const text = await clearStage(page, '04-boss', 21);
        assert(page.lastEnding === 'quest-chapter1', `20秒のエンディングが先に流れる：${page.lastEnding}`);
        for (const t of ['BOSS CLEAR!', 'CHAPTER CLEAR!', '場合の数編を攻略した', 'COLLECTION COMPLETE!', '場合の数編のモンスター図鑑完成', 'NEW MONSTER!']) assert(text.includes(t), `${t}：${text}`);
        assert(await page.locator('[data-quest-achieve="chapter-1"].is-top').count() === 1, 'CHAPTER CLEAR! がいちばん大きい');
        const stats = await page.locator('[data-quest-achieve="chapter-1"] .quest-achieve__stats').textContent();
        for (const t of ['4 / 4', '20 / 20', '41 / 60']) assert(stats.includes(t), `${t}：${stats}`);
        assert(await page.locator('.modal').count() === 0, 'ポップアップを続けて出さない');
        const log = await sounds(page);
        assert(log.includes('chapterClear'), `チャプタークリアの音 ${log}`);
        assert(!log.includes('worldClear') && !log.includes('collectionComplete') && !log.includes('monsterNew'), `結果の音は1つにまとめる ${log}`);
        if (grade === 'junior2') {
          assert(await page.locator('[data-action="quest-chapter2"]').count() === 1, '確率編へ進むボタン');
          await page.locator('[data-action="quest-chapter2"]').click();
          await page.waitForSelector('.quest-worlds');
          assert(await page.locator('[data-quest-world="world-05"]').count() === 1, '確率編のワールドマップ');
        } else {
          assert(await page.locator('[data-action="quest-chapter2"]').count() === 0, '小6には確率編のボタンはない');
          assert(text.includes('全20ステージの★3と、モンスター図鑑の完成を目指そう'), '小6は★3と図鑑へ誘導');
          await page.screenshot({ path: path.join(shotDir, 'collection-chapter-clear-1024x768.png'), fullPage: true });
          await page.locator('[data-action="quest-collection"]').click();
          await page.waitForSelector('[data-monster-collection]');
          assert(await page.locator('[data-monster-collected]').getAttribute('data-monster-collected') === '20/20', '図鑑 20/20');
        }
      });
      await page.context().close();
    }
  }

  async function scenarioAllClear(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    await check('全ワールド：最後のステージを★3で倒すと PERFECT QUEST COMPLETE!（150/150）・ALL WORLD CLEAR!・CHAPTER CLEAR! を1画面にまとめる', async () => {
      await setGrade(page, 'junior2');
      const all = Array.from({ length: 10 }, (_, i) => stagesOf(i + 1)).flat().filter((id) => id !== '10-boss');
      await setBest(page, bestMap(all, 3));
      await clearSounds(page);
      const text = await clearStage(page, '10-boss', 33);
      assert(page.lastEnding === 'quest-all', `100秒のエンディングが先に流れる：${page.lastEnding}`);
      for (const t of ['PERFECT QUEST COMPLETE!', 'ALL WORLD CLEAR!', 'CHAPTER CLEAR!', '確率編を攻略した', 'ALL MONSTERS COMPLETE!', 'WORLD COMPLETE!']) assert(text.includes(t), `${t}：${text}`);
      assert(await page.locator('[data-quest-achieve="perfect-quest"].is-top').count() === 1, '完全攻略がいちばん大きい');
      const stats = await page.locator('[data-quest-achieve="perfect-quest"] .quest-achieve__stats').textContent();
      for (const t of ['10 / 10', '50 / 50', '150 / 150']) assert(stats.includes(t), `${t}：${stats}`);
      assert(await page.locator('.quest-result.has-perfect-quest').count() === 1, 'ゴールドの演出');
      const log = await sounds(page);
      assert(log.includes('perfectQuest'), `完全攻略の音 ${log}`);
      assert(!log.includes('allWorldClear') && !log.includes('chapterClear') && !log.includes('worldClear'), `音は1つ ${log}`);
      await page.screenshot({ path: path.join(shotDir, 'collection-perfect-quest-1366x768.png'), fullPage: true });
    });
    await page.context().close();
  }

  async function scenarioCollection(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    await check('図鑑：ワールドマップから開く・20体（小6）・未遭遇／遭遇済み／撃破済み／★3の金の枠・集計', async () => {
      await setBest(page, { '01-1': 3, '01-2': 1, '01-3': 2 });
      await page.evaluate(() => window.__patternBuilder.store.update((d) => {
        d.questRecords.enemies['enemy-004'] = {
          encountered: true, defeated: false, encounters: 2, defeats: 0, firstEncounteredAt: '2026-12-04T09:00:00.000Z', firstDefeatedAt: null, lastDefeatedAt: null,
        };
      }));
      await openWorlds(page);
      assert(await page.locator('[data-quest-collection-count]').getAttribute('data-quest-collection-count') === '3/20', '3 / 20');
      await page.locator('[data-action="quest-collection"]').click();
      await page.waitForSelector('[data-monster-collection]');
      assert(await page.locator('[data-monster]').count() === 20, '20体');
      assert(await page.locator('[data-monster-collected]').getAttribute('data-monster-collected') === '3/20', '収集 3/20');
      assert(await page.locator('[data-monster-rate]').getAttribute('data-monster-rate') === '15', '収集率 15%');
      assert(await page.locator('[data-monster-perfect]').getAttribute('data-monster-perfect') === '1/20', 'パーフェクト 1/20');
      const st = (id) => page.locator(`[data-monster="${id}"]`).getAttribute('data-state');
      assert(await st('enemy-001') === 'perfect' && await st('enemy-002') === 'defeated' && await st('enemy-004') === 'seen' && await st('enemy-005') === 'unseen', '状態');
      assert((await page.locator('[data-monster="enemy-005"]').textContent()).includes('？？？'), '未遭遇は ？？？');
      assert((await page.locator('[data-monster="enemy-005"]').textContent()).includes('No.005'), '未遭遇でも番号');
      assert((await page.locator('[data-monster="enemy-004"]').textContent()).includes('トリプルゴーレム'), '遭遇済みは名前');
      assert(await page.locator('[data-monster="enemy-004"] .is-silhouette').count() === 1, '遭遇済みはシルエット');
      assert(await page.locator('button[data-monster="enemy-005"]').count() === 0, '未遭遇は開けない');
      await page.screenshot({ path: path.join(shotDir, 'collection-list-1366x768.png'), fullPage: true });
    });
    await check('図鑑：ワールド・収集状態の絞り込み', async () => {
      await page.locator('[data-monster-filter="world"]').selectOption('world-02');
      assert(await page.locator('[data-monster]').count() === 5, 'WORLD 02 は5体');
      await page.locator('[data-monster-filter="world"]').selectOption('all');
      await page.locator('[data-monster-filter="state"][data-value="defeated"]').click();
      assert(await page.locator('[data-monster]').count() === 3, '撃破済み3');
      await page.locator('[data-monster-filter="state"][data-value="undefeated"]').click();
      assert(await page.locator('[data-monster]').count() === 17, '未撃破17');
      await page.locator('[data-monster-filter="state"][data-value="not-perfect"]').click();
      assert(await page.locator('[data-monster]').count() === 19, '★3未達成19');
      await page.locator('[data-monster-filter="state"][data-value="all"]').click();
      assert(await page.locator('[data-monster]').count() === 20, 'すべて');
    });
    await check('図鑑：詳細（説明・ワールド・ステージ・回数・日時）と「もう一度戦う」でステージ情報へ', async () => {
      await page.locator('[data-monster="enemy-002"]').click();
      await page.waitForSelector('[data-monster-detail="enemy-002"]');
      const text = await page.locator('.modal--monster-detail').textContent();
      for (const t of ['No.002', 'ファッションラビット', 'WORLD 01「はじまりの村」', 'STAGE 2「おしゃれの小道」', '通常のモンスター', 'おしゃれが大好き', '学習テーマ', '撃破回数']) assert(text.includes(t), `${t}：${text}`);
      for (const t of ['遭遇回数', '初めて倒した日時', '最後に倒した日時']) assert(!text.includes(t), `「${t}」が表示されている`);
      await page.screenshot({ path: path.join(shotDir, 'collection-detail-1366x768.png') });
      await page.locator('.modal--monster-detail [data-action="fight"]').click();
      await page.waitForSelector('[data-quest-info="01-2"]');
      assert(await page.locator('.quest-battle, [data-quest-hud]').count() === 0, 'バトルは自動で始めない');
      await page.locator('.modal--quest-info [data-action="back"]').click();
    });
    await check('図鑑：遭遇済みでも説明は撃破まで隠す・解放されていないステージへは移動できない', async () => {
      await page.evaluate(() => window.__patternBuilder.store.update((d) => {
        d.questRecords.enemies['enemy-012'] = {
          encountered: true, defeated: true, encounters: 1, defeats: 1, firstEncounteredAt: '2026-12-04T09:00:00.000Z', firstDefeatedAt: '2026-12-04T09:00:00.000Z', lastDefeatedAt: '2026-12-04T09:00:00.000Z',
        };
      }));
      await openWorlds(page);
      await page.locator('[data-action="quest-collection"]').click();
      await page.locator('[data-monster="enemy-004"]').click();
      await page.waitForSelector('[data-monster-detail="enemy-004"]');
      const t4 = await page.locator('.modal--monster-detail').textContent();
      assert(t4.includes('まだ倒していないモンスター') && !t4.includes('三つの選択を守る'), '説明は撃破後');
      await page.locator('.modal--monster-detail [data-action="close"]').click();
      // WORLD 03 は未解放（WORLD 02 のボスを倒していない）。記録上は撃破済みでも移動できない
      await page.locator('[data-monster="enemy-012"]').click();
      await page.waitForSelector('[data-monster-detail="enemy-012"]');
      assert(await page.locator('.modal--monster-detail [data-action="fight"]').isDisabled(), 'もう一度戦うは押せない');
      assert(await page.locator('[data-monster-locked]').count() === 1, '挑戦できない理由');
      await page.locator('.modal--monster-detail [data-action="close"]').click();
      await page.locator('[data-action="collection-back"]').click();
      await page.waitForSelector('.quest-worlds');
    });
    await check('図鑑：学習記録のクエストのタブ（チャプター・★3撃破数）から図鑑を開いて戻る', async () => {
      await page.evaluate(() => window.__patternBuilder.showRecords('quest'));
      await page.waitForSelector('[data-rec-quest]');
      assert(await page.locator('[data-rec-quest-chapter]').count() === 1, '小6はチャプター1つ');
      assert((await page.locator('[data-stat="quest-perfect-enemies"]').textContent()).includes('1 / 20'), '★3で倒したモンスター');
      assert(await page.locator('[data-rec-quest-enemy]').count() === 0, 'モンスターの一覧は図鑑で見る（重複して表示しない）');
      await page.locator('[data-rec-quest] [data-action="quest-collection"]').click();
      await page.waitForSelector('[data-monster-collection]');
      await page.locator('[data-action="collection-back"]').click();
      await page.waitForSelector('[data-rec-quest]');
    });
    await page.context().close();
  }

  async function scenarioOldSave(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('互換性：Ver. 0.7.0 の保存データ（WORLD 01 攻略済み）を読み込むと図鑑に5体・WORLD 02 が解放・NEW MONSTER! は出ない', async () => {
      await page.evaluate(() => {
        const d = structuredClone(window.__patternBuilder.store.data);
        const at = '2026-12-04T10:00:00.000Z';
        ['01-1', '01-2', '01-3', '01-4', '01-boss'].forEach((id, i) => {
          d.questRecords.stages[id] = {
            attempts: 1, clears: 1, failures: 0, abandonedAttempts: 0, bestStars: 2, bestWrongCount: 1, totalCorrect: 2, totalIncomplete: 0, totalPlayTime: 60, totalWrongCount: 1, totalHintCount: 0, firstClearedAt: at, lastClearedAt: at, bestStarsAt: at, lastPlayedAt: at,
          };
          d.questRecords.enemies[`enemy-00${i + 1}`] = {
            encountered: true, defeated: true, encounters: 1, defeats: 1, firstEncounteredAt: at, firstDefeatedAt: at, lastDefeatedAt: at,
          };
        });
        d.appVersion = '0.7.0';
        localStorage.setItem('pattern-builder:save:v1', JSON.stringify(d));
      });
      await page.reload();
      await page.waitForSelector('.title');
      await clearSounds(page);
      await openWorlds(page);
      assert(await page.locator('[data-quest-world="world-02"]').getAttribute('data-status') === 'open', 'WORLD 02 に挑戦できる');
      assert(await page.locator('[data-quest-total-stars]').getAttribute('data-quest-total-stars') === '10/60', 'スターを維持');
      await page.locator('[data-action="quest-collection"]').click();
      await page.waitForSelector('[data-monster-collection]');
      assert(await page.locator('[data-monster-collected]').getAttribute('data-monster-collected') === '5/20', '撃破済み5体が登録済み');
      assert(!(await page.locator('body').textContent()).includes('NEW MONSTER!'), 'NEW MONSTER! を連続表示しない');
      assert(!(await sounds(page)).includes('monsterNew'), '図鑑登録の音も鳴らさない');
    });
    await page.context().close();
  }

  async function scenarioDeveloper(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    const before = await page.evaluate(() => JSON.stringify(window.__patternBuilder.store.data));
    const openTab = async () => {
      await page.waitForSelector('[data-dev-tab="quest"]');
      await page.locator('[data-dev-tab="quest"]').click();
      await page.waitForSelector('[data-dev-section="quest-collection"]');
    };
    await check('開発者確認：図鑑のプレビュー（未遭遇・ワールド・20体）と追加の演出（記録は変わらない）', async () => {
      await page.evaluate(() => window.__patternBuilder.openDeveloper());
      await openTab();
      for (const [kind, expected] of [['none', '0/20'], ['world', '5/20'], ['chapter1', '20/20'], ['partial', null]]) {
        await page.locator(`[data-action="dev-quest-collection-${kind}"]`).click();
        await page.waitForSelector('[data-monster-collection].is-preview');
        if (expected) assert(await page.locator('[data-monster-collected]').getAttribute('data-monster-collected') === expected, `${kind}：${expected}`);
        await page.locator('[data-action="collection-back"]').click();
        await openTab();
      }
      for (const [kind, label] of [['new-monster', 'NEW MONSTER!'], ['perfect-defeat', 'PERFECT DEFEAT!'], ['chapter1-clear', 'CHAPTER CLEAR!'], ['all-world-clear', 'ALL WORLD CLEAR!'], ['collection-complete', 'COLLECTION COMPLETE!'], ['perfect-quest', 'PERFECT QUEST COMPLETE!'], ['world-unlock', '進めるようになった']]) {
        await page.locator(`[data-action="dev-quest-effect-${kind}"]`).click();
        await page.waitForSelector('[data-quest-result="clear"]');
        assert((await page.locator('.quest-result').textContent()).includes(label), `${kind}：${label}`);
        await page.locator('[data-action="quest-stages"]').click();
        await openTab();
      }
      const after = await page.evaluate(() => JSON.stringify(window.__patternBuilder.store.data));
      const strip = (x) => { const d = JSON.parse(x); delete d.updatedAt; delete d.settings; return JSON.stringify(d); };
      assert(strip(after) === strip(before), '保存データは変わらない');
    });
    await page.context().close();
  }

  async function scenarioResponsive(browser) {
    for (const vp of SIZES) {
      const label = `${vp.width}x${vp.height}`;
      const page = await newPage(browser, vp);
      await check(`図鑑：${label} 中2のワールドマップ（10ワールド）・図鑑（列の数）・詳細が画面に収まる`, async () => {
        await setGrade(page, 'junior2');
        await setBest(page, { ...bestMap(stagesOf(1), 3), '05-1': 2, '08-1': 1 });
        await openWorlds(page);
        await assertNoHorizontalOverflow(page, `${label} ワールド`);
        assert(await page.locator('[data-quest-world]').count() === 10, '10ワールド');
        const shot = [390, 844, 1024, 1920].includes(vp.width);
        if (shot) await page.screenshot({ path: path.join(shotDir, `collection-worlds-${label}.png`), fullPage: true });
        await page.locator('[data-action="quest-collection"]').click();
        await page.waitForSelector('[data-monster-collection]');
        await assertNoHorizontalOverflow(page, `${label} 図鑑`);
        await assertInViewport(page, '[data-action="collection-back"]', `${label} もどる`);
        // 列の数：スマートフォン縦向き3・タブレット4〜5・PC5〜6
        const cols = await page.locator('[data-monster-grid]').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
        const want = vp.width < 600 ? [3] : vp.width < 900 ? [4] : vp.width < 1200 ? [5] : [6];
        assert(want.includes(cols), `${label} 列 ${cols}`);
        if (vp.width <= 430 && vp.height > vp.width) assert(cols === 3, 'スマートフォン縦向きは3列');
        // カードがはみ出さない・名前が読める大きさ
        const cards = await page.locator('[data-monster]').evaluateAll((els) => els.map((e) => {
          const r = e.getBoundingClientRect();
          return { w: r.width, right: r.right };
        }));
        assert(cards.every((c) => c.right <= vp.width + 1), `${label} カードが画面外`);
        assert(cards.every((c) => c.w >= 88), `${label} カードの幅 ${Math.min(...cards.map((c) => c.w))}`);
        if (shot) await page.screenshot({ path: path.join(shotDir, `collection-list-${label}.png`), fullPage: true });
        await page.locator('[data-monster="enemy-001"]').click();
        await page.waitForSelector('[data-monster-detail="enemy-001"]');
        await assertInViewport(page, '.modal--monster-detail [data-action="close"]', `${label} 詳細の閉じる`);
        const desc = await page.locator('.monster-detail__desc').evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
        assert(desc.sw <= desc.cw + 1, `${label} 説明が見切れない`);
        if (shot) await page.screenshot({ path: path.join(shotDir, `collection-detail-${label}.png`) });
        await page.locator('.modal--monster-detail [data-action="close"]').click();
      });
      await page.context().close();
    }
  }

  return {
    scenarioChapters, scenarioChapterClear, scenarioAllClear, scenarioCollection, scenarioOldSave, scenarioDeveloper, scenarioResponsive,
    clearStage, setGrade, setBest, bestMap, stagesOf,
  };
}
