/**
 * 第6-B段階（パターン・クエスト）のブラウザでの動作確認。smoke.mjs から読み込んで使う（PB_ONLY=quest）。
 * 各ページは新しいブラウザのコンテキストで開くので、localStorage は空から始まる。
 * 画面の移動（タイトル → ワールド → ステージ → バトル開始 → 結果）はクリックで行う。
 * 樹形図・表の正しい状態の入力だけは ?test フック（run.fillSolution）を使い、答え合わせは画面の処理（play.onCheck）で行う。
 */
import path from 'node:path';
import { openTitleMode, revealTitleMode } from './title-menu.mjs';

const SIZES = [
  { width: 320, height: 568 }, { width: 360, height: 740 }, { width: 390, height: 844 },
  { width: 568, height: 320 }, { width: 667, height: 375 }, { width: 844, height: 390 }, { width: 932, height: 430 },
  { width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1024, height: 1366 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 },
];

export function questScenarios(hp) {
  const {
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir,
  } = hp;

  const questRecords = (page) => page.evaluate(() => structuredClone(window.__patternBuilder.store.data.questRecords));
  const saved = (page) => page.evaluate(() => {
    const d = window.__patternBuilder.store.data;
    return {
      activeQuest: d.activeQuest, recent: d.recentSessions.slice(0, 3), totals: d.stats.totals, processed: d.processedIds.length,
    };
  });
  const sounds = (page) => page.evaluate(() => (window.__patternBuilder.sound.log ?? []).map((x) => x.id));
  const clearSounds = (page) => page.evaluate(() => { window.__patternBuilder.sound.log.length = 0; });
  const battle = (page) => page.evaluate(() => {
    const s = window.__patternBuilder.quest.state.session;
    return s ? {
      status: s.status, hp: s.playerHp, enemyHp: s.enemyHp, index: s.currentQuestionIndex, wrong: s.wrongCount, hints: s.hintCount, count: s.items.length,
    } : null;
  });
  /** ベストのスターを書き込む（前のステージをクリアした状態にする） */
  const setBest = (page, map) => page.evaluate((m) => window.__patternBuilder.store.update((d) => {
    for (const [id, stars] of Object.entries(m)) {
      d.questRecords.stages[id] = { ...(d.questRecords.stages[id] ?? {}), bestStars: stars, clears: 1, attempts: Math.max(1, d.questRecords.stages[id]?.attempts ?? 0) };
    }
  }), map);

  async function waitBattle(page) {
    // 敵の出現の演出（タップで飛ばせる）
    await page.waitForSelector('[data-quest-intro], [data-quest-hud]');
    if (await page.locator('[data-quest-intro]').count()) await page.locator('[data-quest-intro]').click();
    await page.waitForSelector('[data-quest-hud]');
  }

  async function startFromStageList(page, stageId) {
    await page.locator(`[data-quest-stage="${stageId}"]`).click();
    await page.waitForSelector(`[data-quest-info="${stageId}"]`);
    await page.locator('.modal--quest-info [data-action="start"], .modal--quest-info .btn--primary').last().click();
    await waitBattle(page);
  }

  /** いまのステップを正しく答える */
  const solveStep = (page) => page.evaluate(() => {
    const { run, play } = window.__patternBuilder;
    if (typeof run.choose === 'function') {
      // ジャッジ
      if (run.step === 'choose') play.onChoose(run.question.options.find((o) => o.isCorrect).id);
      else {
        const a = run.question.answer;
        play.input = a.type === 'integer' ? String(a.value) : { mode: 'fraction', numerator: String(a.numerator), denominator: String(a.denominator) };
        play.onSubmit();
      }
      return;
    }
    run.fillSolution();
    play.onCheck();
  });

  /** いまの問題を最後のステップまで解く（「次の問題へ」「結果を見る」が押せるまで） */
  async function solveQuestion(page) {
    for (let i = 0; i < 8; i += 1) {
      await solveStep(page);
      // ジャッジ＆アンサー：STEP 1 の正解のあと、STEP 2 の画面に切り替わるのを待つ
      const judgeStep = await page.evaluate(() => {
        const { run } = window.__patternBuilder;
        return typeof run.choose === 'function' && !run.isComplete ? run.step : null;
      });
      if (judgeStep) {
        await page.waitForSelector('[data-quest-step="solve"] .rank-solve__input');
        continue;
      }
      await page.waitForSelector('.action--next:not([disabled])');
      const action = await page.locator('.action--next').first().getAttribute('data-action');
      if (action === 'next-step') {
        await page.locator('.action--next').first().click();
        continue;
      }
      return;
    }
    throw new Error('問題を解き終わりませんでした');
  }

  /** 数を入力するステップで、まちがった数を答える */
  const wrongCount = (page) => page.evaluate(() => {
    const { run, play } = window.__patternBuilder;
    run.answer.count = '99';
    play.onCheck();
  });

  async function scenarioFlow(browser) {
    const vp = { width: 1024, height: 768 };
    const page = await newPage(browser, vp);
    await check('クエスト：タイトルのクエストのボタン（見出し・PATTERN QUEST・進み具合は出さない）', async () => {
      const titleText = await page.locator('.title__modes').textContent();
      for (const t of ['LEARNING', 'CHALLENGE', 'ADVENTURE']) assert(!titleText.includes(t), `「${t}」が表示されている`);
      const card = page.locator('[data-action="quest"]');
      const text = await card.textContent();
      assert(text.includes('パターン・クエスト') && text.includes('モンスターを倒して'), text);
      for (const t of ['PATTERN QUEST', 'WORLD 01', '⭐']) assert(!text.includes(t), `「${t}」が表示されている ${text}`);
      for (const a of ['lessons', 'training', 'challenge', 'rank', 'records', 'help', 'settings']) assert(await page.locator(`[data-action="${a}"]`).count() === 1, a);
    });
    await check('クエスト：ワールド選択（小6は CHAPTER 1 の WORLD 01〜04、02〜04 は未解放と解放条件・図鑑 0 / 20）', async () => {
      await openTitleMode(page, 'quest');
      await page.waitForSelector('.quest-worlds');
      assert(await page.locator('[data-quest-world]').count() === 4, 'ワールドは4つ');
      assert(await page.locator('[data-quest-world="world-01"]').getAttribute('data-status') === 'open', 'WORLD 01 は解放');
      for (const id of ['world-02', 'world-03', 'world-04']) {
        assert(await page.locator(`[data-quest-world="${id}"]`).getAttribute('data-status') === 'locked', `${id} は未解放`);
        assert((await page.locator(`[data-quest-world="${id}"]`).textContent()).includes('攻略すると解放'), `${id} の解放条件`);
      }
      assert((await page.locator('[data-quest-total-stars]').getAttribute('data-quest-total-stars')) === '0/60', '合計スター');
      assert(await page.locator('[data-quest-chapter]').count() === 1, '小6は CHAPTER 1 だけ');
      assert((await page.locator('[data-quest-chapter="1"]').textContent()).includes('場合の数編'), 'CHAPTER 1 場合の数編');
      assert(await page.locator('[data-quest-collection-count]').getAttribute('data-quest-collection-count') === '0/20', '図鑑 0 / 20');
      await page.screenshot({ path: path.join(shotDir, 'quest-worlds-1024x768.png') });
    });
    await check('クエスト：ステージ選択（STAGE 1 だけ解放、ほかは鍵）とステージ情報', async () => {
      await page.locator('[data-quest-world="world-01"]').click();
      await page.waitForSelector('.quest-stages');
      assert(await page.locator('[data-quest-stage="01-1"]').getAttribute('data-status') === 'open', '01-1 解放');
      for (const id of ['01-2', '01-3', '01-4', '01-boss']) assert(await page.locator(`[data-quest-stage="${id}"]`).getAttribute('data-status') === 'locked', `${id} 鍵`);
      await page.screenshot({ path: path.join(shotDir, 'quest-stages-1024x768.png') });
      await page.locator('[data-quest-stage="01-1"]').click();
      const info = await page.locator('[data-quest-info="01-1"]').textContent();
      for (const t of ['メニュースライム', 'ビルドミッション', '2問', 'あなたのハート', '敵のHP', 'クリア条件']) assert(info.includes(t), `ステージ情報：${t}`);
    });
    await check('クエスト：バトル開始 → 敵の出現 → 見出し（ハート3・敵のHP 2/2・第1問）', async () => {
      await clearSounds(page);
      await page.locator('.modal--quest-info .btn--primary').click();
      await waitBattle(page);
      assert(await page.locator('[data-quest-hearts]').getAttribute('data-quest-hearts') === '3', 'ハート3');
      assert(await page.locator('[data-quest-enemy-hp]').getAttribute('data-quest-enemy-hp') === '2', '敵のHP 2');
      assert(await page.locator('[data-action="reveal"]').count() === 0, '正解を見るはない');
      const s = await saved(page);
      assert(s.activeQuest?.stageId === '01-1', '進行中の挑戦を保存');
      const log = await sounds(page);
      assert(log.includes('questStart'), `バトル開始の音 ${log}`);
      await page.screenshot({ path: path.join(shotDir, 'quest-battle-1024x768.png') });
    });
    await check('クエスト：1問クリアで敵のHP −1、2問クリアで QUEST CLEAR!・★3・FIRST CLEAR!・次のステージ解放', async () => {
      await solveQuestion(page);
      assert((await battle(page)).enemyHp === 1, '敵のHP 1');
      assert(await page.locator('[data-quest-enemy-hp]').getAttribute('data-quest-enemy-hp') === '1', '表示も1');
      await page.locator('.action--next').click();
      await page.waitForSelector('[data-quest-hud]');
      await solveQuestion(page);
      const log = await sounds(page);
      assert(log.includes('questHit') && log.includes('enemyDefeat'), `攻撃・撃破の音 ${log}`);
      await page.locator('.action--next').click();
      await page.waitForSelector('[data-quest-result="clear"]');
      const text = await page.locator('.quest-result').textContent();
      assert(text.includes('QUEST CLEAR!') && text.includes('FIRST CLEAR!') && text.includes('次のステージが解放された'), text);
      assert(await page.locator('.quest-result__main [data-stars]').getAttribute('data-stars') === '3', '★3');
      // Ver. 0.7.4：初めての撃破で図鑑に登録（Ver. 0.7.0 では図鑑の表示はしなかった）。★3なので PERFECT DEFEAT! も
      assert(text.includes('NEW MONSTER!') && text.includes('メニュースライムが図鑑に登録された'), `NEW MONSTER! ${text}`);
      assert(text.includes('PERFECT DEFEAT!'), 'PERFECT DEFEAT!');
      assert(await page.locator('[data-action="quest-collection"]').count() === 1, '図鑑へのボタン');
      assert((await sounds(page)).includes('monsterNew'), '図鑑登録の音');
      const r = await questRecords(page);
      assert(r.stages['01-1'].bestStars === 3 && r.stages['01-1'].clears === 1 && r.stages['01-1'].attempts === 1, JSON.stringify(r.stages['01-1']));
      assert(r.enemies['enemy-001'].defeated === true, '撃破');
      const s = await saved(page);
      assert(s.activeQuest === null, '進行中の挑戦は消える');
      assert(s.recent[0].playMode === 'quest' && s.recent[0].questStars === 3, '学習履歴');
      await page.screenshot({ path: path.join(shotDir, 'quest-result-1024x768.png') });
    });
    await check('クエスト：問題の確認（◎・解説・もう一度解く）と、次のステージへ', async () => {
      await page.locator('[data-action="quest-review"]').click();
      await page.waitForSelector('[data-quest-review]');
      assert(await page.locator('[data-quest-review-item]').count() === 2, '2問');
      assert((await page.locator('[data-quest-review-item="0"] .quest-review__mark').textContent()).includes('◎'), '◎');
      await page.locator('[data-quest-review-item="0"] [data-action="quest-explain"]').click();
      await page.waitForSelector('.modal--explain');
      await page.locator('.modal--explain .modal__actions .btn').click();
      await page.locator('[data-quest-review-item="1"] [data-action="quest-replay"]').click();
      await page.waitForSelector('.play--quest-practice');
      await solveQuestion(page);
      await page.locator('.action--next').click();
      await page.waitForSelector('[data-quest-result="clear"]');
      const r = await questRecords(page);
      assert(r.stages['01-1'].attempts === 1 && r.stages['01-1'].clears === 1, '練習は記録しない');
      await page.locator('[data-action="quest-next"]').click();
      await page.waitForSelector('[data-quest-info="01-2"]');
    });
    await page.context().close();
  }

  async function scenarioDamage(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await setBest(page, { '01-1': 1 });
    await check('クエスト：まちがえるとハート −1、あと1つの声かけは1回、ハート0で QUEST FAILED（入力を止める）', async () => {
      await page.evaluate(() => window.__patternBuilder.startQuestStage('01-2', { seed: 11 }));
      await waitBattle(page);
      assert(await page.locator('[data-quest-mission="answer"]').count() === 1, 'アンサーミッション');
      // 入力パネルは閉じて始める（スマホで問題文を先に読めるように）。開くボタンがある
      assert(await page.locator('.play-actions .numpad').count() === 0, '最初から入力パネルが開いている');
      assert(await page.locator('[data-action="count-open"]').count() === 1, '「数を入力」のボタン');
      // 正誤判定をするボタン（答え合わせ）は赤
      const checkBg = await page.locator('[data-action="check"]').evaluate((el) => getComputedStyle(el).backgroundColor);
      assert(checkBg === 'rgb(220, 38, 38)', `答え合わせのボタンの色 ${checkBg}`);
      await wrongCount(page);
      assert((await battle(page)).hp === 2, 'ハート2');
      assert(await page.locator('[data-quest-hearts]').getAttribute('data-quest-hearts') === '2', '表示2');
      await clearSounds(page);
      await wrongCount(page);
      assert((await battle(page)).hp === 1, 'ハート1');
      await page.waitForSelector('[data-quest-toast="warn"]');
      assert((await page.locator('[data-quest-toast="warn"]').textContent()).includes('あと1つ！'), '声かけ');
      assert((await sounds(page)).includes('questDamage'), 'ダメージの音');
      await wrongCount(page);
      const b = await battle(page);
      assert(b.hp === 0 && b.status === 'failed' && b.wrong === 3, JSON.stringify(b));
      assert(await page.evaluate(() => window.__patternBuilder.run.isEditable) === false, '入力を止める');
      assert(await page.locator('[data-action="reveal"]').count() === 0, '正解を見るはない');
      await page.locator('[data-action="challenge-end"]').click();
      await page.waitForSelector('[data-quest-result="fail"]');
      const text = await page.locator('.quest-result').textContent();
      assert(text.includes('QUEST FAILED') && text.includes('おしい！') && text.includes('もう一度挑戦しよう'), text);
      assert(await page.locator('[data-quest-mark="incomplete"]').count() === 1, '△');
      const r = await questRecords(page);
      assert(r.stages['01-2'].failures === 1 && r.stages['01-2'].bestStars === 0 && r.stages['01-2'].clears === 0, JSON.stringify(r.stages['01-2']));
      assert(!r.enemies['enemy-002']?.defeated, '撃破しない');
      await page.screenshot({ path: path.join(shotDir, 'quest-failed-1024x768.png') });
    });
    await check('クエスト：誤答1回・ヒントなしで★2、ヒントを使うと確認のあと★1（最高記録は下がらない）', async () => {
      await page.locator('[data-action="quest-retry"]').click();
      await waitBattle(page);
      await wrongCount(page);
      await solveQuestion(page);
      await page.locator('.action--next').click();
      await page.waitForSelector('[data-quest-hud]');
      await solveQuestion(page);
      await page.locator('.action--next').click();
      await page.waitForSelector('[data-quest-result="clear"]');
      assert(await page.locator('.quest-result__main [data-stars]').getAttribute('data-stars') === '2', '★2');
      await page.locator('[data-action="quest-retry"]').click();
      await waitBattle(page);
      // 数の入力のパネル（テンキー）を閉じると、ヒントのボタンが出る
      if (await page.locator('.panel [data-panel-action="close"]').count()) await page.locator('.panel [data-panel-action="close"]').click();
      await page.locator('[data-action="hint"]').click();
      await page.waitForSelector('.modal');
      assert((await page.locator('.modal').textContent()).includes('最高★1'), 'ヒントの確認');
      await page.locator('.modal .btn--primary').click();
      assert((await battle(page)).hints === 1, 'ヒント1回');
      await page.locator('[data-action="hint"]').click();
      await page.locator('[data-action="hint"]').click();
      assert(await page.locator('.modal').count() === 0, '2回目からは確認しない');
      await solveQuestion(page);
      await page.locator('.action--next').click();
      await page.waitForSelector('[data-quest-hud]');
      await solveQuestion(page);
      await page.locator('.action--next').click();
      await page.waitForSelector('[data-quest-result="clear"]');
      assert(await page.locator('.quest-result__main [data-stars]').getAttribute('data-stars') === '1', '★1');
      const r = await questRecords(page);
      assert(r.stages['01-2'].bestStars === 2, `最高は★2のまま ${r.stages['01-2'].bestStars}`);
    });
    await page.context().close();
  }

  async function scenarioAbandon(browser) {
    const page = await newPage(browser, { width: 844, height: 390 });
    await check('クエスト：途中終了の確認 → 中断として記録（クリア・スターは変えない）', async () => {
      await page.evaluate(() => window.__patternBuilder.startQuestStage('01-1', { seed: 3 }));
      await waitBattle(page);
      await page.locator('[data-quest-hud] [data-action="quit"]').click();
      await page.waitForSelector('.modal');
      assert((await page.locator('.modal').textContent()).includes('今回の攻略結果は保存されません'), '確認の文');
      await page.locator('.modal .btn--danger, .modal .btn--primary').last().click();
      await page.waitForSelector('.quest-stages');
      const r = await questRecords(page);
      assert(r.stages['01-1'].attempts === 1 && r.stages['01-1'].abandonedAttempts === 1 && r.stages['01-1'].clears === 0, JSON.stringify(r.stages['01-1']));
      assert((await saved(page)).activeQuest === null, '進行中の挑戦なし');
    });
    await check('クエスト：バトル中に再読み込み → 途中終了として1回だけ数える', async () => {
      await page.evaluate(() => window.__patternBuilder.startQuestStage('01-1', { seed: 4 }));
      await waitBattle(page);
      await page.reload();
      await page.waitForSelector('.title');
      let r = await questRecords(page);
      assert(r.stages['01-1'].attempts === 2 && r.stages['01-1'].abandonedAttempts === 2, JSON.stringify(r.stages['01-1']));
      await page.reload();
      await page.waitForSelector('.title');
      r = await questRecords(page);
      assert(r.stages['01-1'].abandonedAttempts === 2, '二重に数えない');
    });
    await page.context().close();
  }

  async function scenarioBoss(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    await setBest(page, {
      '01-1': 3, '01-2': 3, '01-3': 3, '01-4': 3,
    });
    await check('クエスト：ボス（3問・ビルド／サーチ／アンサー）を倒すと BOSS CLEAR!・WORLD CLEAR!・WORLD COMPLETE!', async () => {
      await page.evaluate(() => window.__patternBuilder.showTitle());
      await openTitleMode(page, 'quest');
      await page.locator('[data-quest-world="world-01"]').click();
      assert(await page.locator('[data-quest-stage="01-boss"]').getAttribute('data-status') === 'open', 'ボス解放');
      await startFromStageList(page, '01-boss');
      assert(await page.locator('.quest-hud.is-boss').count() === 1, 'ボスの見出し');
      for (let i = 0; i < 3; i += 1) {
        await page.waitForSelector('[data-quest-hud]');
        await solveQuestion(page);
        await page.locator('.action--next').click();
      }
      await page.waitForSelector('[data-quest-result="clear"]');
      const text = await page.locator('.quest-result').textContent();
      for (const t of ['BOSS CLEAR!', 'WORLD CLEAR!', 'WORLD COMPLETE!', 'カードの森', '進めるようになった', 'WORLD COLLECTION COMPLETE!', 'NEW MONSTER!']) assert(text.includes(t), `${t}：${text}`);
      assert(await page.locator('[data-action="quest-next"]').count() === 0, '次のステージはない');
      assert(await page.locator('[data-action="quest-worlds"].btn--primary').count() === 1
        && await page.locator('[data-action="quest-retry"].btn--primary').count() === 0, 'ボス撃破後は「ワールドマップへ戻る」を強調する');
      const log = await sounds(page);
      assert(log.includes('bossDefeat') && log.includes('worldClear'), `ボス撃破・ワールドクリアの音 ${log}`);
      await page.screenshot({ path: path.join(shotDir, 'quest-boss-clear-1366x768.png') });
      await page.locator('[data-action="quest-worlds"]').click();
      await page.waitForSelector('.quest-worlds');
      assert(!(await page.locator('.quest-summary').textContent()).includes('クリア'), 'ワールドマップに「ステージ ○ / ○ クリア」を出さない');
      assert(await page.locator('[data-quest-world="world-01"]').getAttribute('data-status') === 'complete', 'COMPLETE!');
      assert(await page.locator('[data-quest-world="world-02"]').getAttribute('data-status') === 'open', 'WORLD 02 が解放');
      // Ver. 0.7.5：タイトルのカードにはスター数を出さないので、ワールドマップの合計で確かめる
      const stars = await page.locator('[data-quest-total-stars]').getAttribute('data-quest-total-stars');
      assert(stars === '15/60', `合計スター ${stars}`);
    });
    await page.context().close();
  }

  async function scenarioRecordsTransfer(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('クエスト：引継ぎコード・学習記録の削除・設定の初期化', async () => {
      await page.evaluate(() => window.__patternBuilder.startQuestStage('01-1', { seed: 5 }));
      await waitBattle(page);
      for (let i = 0; i < 2; i += 1) {
        await solveQuestion(page);
        await page.locator('.action--next').click();
      }
      await page.waitForSelector('[data-quest-result="clear"]');
      const res = await page.evaluate(async () => {
        const { store } = window.__patternBuilder;
        const { encodeTransferCode, decodeTransferCode } = await import('./js/storage/transfer-code.js');
        const { code } = await encodeTransferCode(store.data);
        const back = await decodeTransferCode(code);
        return back.questRecords;
      });
      assert(res.stages?.['01-1']?.bestStars === 3, `引継ぎコードにクエストの記録 ${JSON.stringify(res).slice(0, 200)}`);
      await page.evaluate(() => window.__patternBuilder.showRecords('quest'));
      await page.waitForSelector('[data-rec-quest]');
      const rec = await page.locator('.records').textContent();
      const top = await page.locator('[data-rec-quest]').textContent();
      assert(rec.includes('⭐ 3 / 60') && !top.includes('クリアしたステージ') && await page.locator('[data-stat="quest-enemies"], [data-stat="quest-stages"]').count() === 0 && rec.includes('モンスター図鑑を見る（1 / 20）'), `学習記録のクエスト ${rec.slice(0, 300)}`);
      assert((await page.locator('[data-history="quest"]').first().textContent()).includes('WORLD 01 STAGE 1 ★★★ クリア 正解2問／誤答0回'), '履歴');
      await page.locator('[data-record-tab="summary"]').click();
      assert(await page.locator('[data-stat="sessions"]').textContent().then((t) => t.includes('1回')), 'プレイ回数に含める');
      assert(await page.locator('[data-stat="first-rate"]').count() === 0, '初回正解率は表示しない');
      // 学習記録の削除：クエストの記録も消える
      await page.evaluate(() => window.__patternBuilder.showSettings());
      await page.locator('[data-action="reset-settings"]').click();
      await page.locator('.modal .btn--primary').click();
      await page.waitForFunction(() => document.querySelectorAll('.modal').length === 0);
      assert((await questRecords(page)).stages['01-1']?.bestStars === 3, '設定の初期化ではクエストの記録は消えない');
      await page.locator('[data-action="delete-records"]').click();
      await page.locator('.modal .btn--danger').click();
      await page.waitForFunction(() => document.querySelectorAll('.modal').length === 1 && document.querySelector('.modal').textContent.includes('本当に'));
      await page.locator('.modal .btn--danger').click();
      await page.waitForFunction(() => Object.keys(window.__patternBuilder.store.data.questRecords.stages).length === 0, null, { timeout: 5000 }).catch(() => {});
      const after = await questRecords(page);
      assert(Object.keys(after.stages).length === 0 && Object.keys(after.enemies).length === 0, `学習記録の削除でクエストも消える ${JSON.stringify(after)}`);
    });
    await page.context().close();
  }

  async function scenarioDeveloper(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    const before = await page.evaluate(() => JSON.stringify(window.__patternBuilder.store.data));
    const openTab = async () => {
      await page.waitForSelector('[data-dev-tab="quest"]');
      await page.locator('[data-dev-tab="quest"]').click();
      await page.waitForSelector('[data-dev-section="quest-data"]');
    };
    await check('クエスト（開発者）：一覧・データ検証エラーなし', async () => {
      await page.evaluate(() => window.__patternBuilder.openDeveloper());
      await openTab();
      assert(await page.locator('[data-dev-quest-stages]').getAttribute('data-dev-quest-stages') === '50', 'ステージ50');
      assert(await page.locator('[data-dev-quest-data-errors]').getAttribute('data-dev-quest-data-errors') === '0', 'データエラーなし');
    });
    for (const [missionId, content, label] of [['judge', 'counting', 'ジャッジ'], ['judge-answer', 'probability', 'ジャッジ＆アンサー'], ['comparison', 'counting', 'コンビネーション'], ['reverse', 'probability', 'リバース'], ['search', 'probability', 'サーチ（確率）']]) {
      await check(`クエスト（開発者）：${label}ミッションの試しプレイをクリアできる（記録しない）`, async () => {
        await page.locator('[data-dev-field="quest-mission"]').selectOption(missionId);
        await page.locator('[data-dev-field="quest-mission-content"]').selectOption(content);
        if (missionId === 'reverse' || missionId === 'search') await page.locator('[data-dev-field="quest-mission-difficulty"]').selectOption('2');
        await page.locator('[data-action="dev-quest-mission-start"]').click();
        await waitBattle(page);
        assert(await page.locator('.quest-hud__dev').count() === 1, 'DEV の表示');
        const n = (await battle(page)).count;
        for (let i = 0; i < n; i += 1) {
          await page.waitForSelector('[data-quest-hud]');
          await solveQuestion(page);
          await page.locator('.action--next').click();
        }
        await page.waitForSelector('[data-quest-result="clear"]');
        assert((await page.locator('.quest-result').textContent()).includes('開発者確認'), '開発者確認の表示');
        await page.locator('[data-action="quest-stages"]').click();
        await openTab();
      });
    }
    await check('クエスト（開発者）：最後のハートから始めて、1回まちがえると失敗', async () => {
      await page.locator('[data-dev-field="quest-stage"]').selectOption('01-2');
      await page.locator('[data-dev-field="quest-start-hp"]').selectOption('1');
      await page.locator('[data-action="dev-quest-stage-start"]').click();
      await waitBattle(page);
      assert((await battle(page)).hp === 1, 'ハート1');
      await wrongCount(page);
      assert((await battle(page)).status === 'failed', '失敗');
      await page.locator('[data-action="challenge-end"]').click();
      await page.waitForSelector('[data-quest-result="fail"]');
      await page.locator('[data-action="quest-stages"]').click();
      await openTab();
    });
    await check('クエスト（開発者）：演出の確認（WORLD COMPLETE!・失敗）', async () => {
      await page.locator('[data-action="dev-quest-effect-world-complete"]').click();
      await page.waitForSelector('[data-quest-result="clear"]');
      assert((await page.locator('.quest-result').textContent()).includes('WORLD COMPLETE!'), 'WORLD COMPLETE!');
      await page.locator('[data-action="quest-stages"]').click();
      await openTab();
      await page.locator('[data-action="dev-quest-effect-fail"]').click();
      await page.waitForSelector('[data-quest-result="fail"]');
      await page.locator('[data-action="quest-stages"]').click();
      await openTab();
    });
    await check('クエスト（開発者）：全ステージの検証（シード5）で問題0件・記録は変わらない', async () => {
      await page.locator('[data-dev-field="quest-val-runs"]').selectOption('5');
      await page.locator('[data-action="dev-quest-validate"]').click();
      await page.waitForSelector('[data-dev-quest-report]', { timeout: 60000 });
      assert(await page.locator('[data-dev-quest-report]').getAttribute('data-dev-quest-report') === '0', await page.locator('[data-dev-quest-report]').textContent());
      const after = await page.evaluate(() => JSON.stringify(window.__patternBuilder.store.data));
      const strip = (x) => { const d = JSON.parse(x); delete d.updatedAt; delete d.settings; return JSON.stringify(d); };
      assert(strip(after) === strip(before), '保存データは変わらない');
      await page.screenshot({ path: path.join(shotDir, 'quest-developer-1366x768.png'), fullPage: false });
    });
    await page.context().close();
  }

  async function scenarioResponsive(browser) {
    for (const vp of SIZES) {
      const label = `${vp.width}x${vp.height}`;
      const page = await newPage(browser, vp);
      await check(`クエスト：${label} タイトル・ワールド・ステージ・バトル・結果が画面に収まる`, async () => {
        await assertNoHorizontalOverflow(page, `${label} タイトル`);
        const shot = [390, 568, 844, 1024, 1920].includes(vp.width);
        if (shot) await page.screenshot({ path: path.join(shotDir, `quest-title-${label}.png`) });
        await revealTitleMode(page, 'quest');
        await openTitleMode(page, 'quest');
        await page.waitForSelector('.quest-worlds');
        await assertNoHorizontalOverflow(page, `${label} ワールド`);
        if (shot) await page.screenshot({ path: path.join(shotDir, `quest-worlds-${label}.png`) });
        await page.locator('[data-quest-world="world-01"]').click();
        await page.waitForSelector('.quest-stages');
        await assertNoHorizontalOverflow(page, `${label} ステージ`);
        if (shot) await page.screenshot({ path: path.join(shotDir, `quest-stages-${label}.png`) });
        await page.locator('[data-quest-stage="01-1"]').click();
        await assertInViewport(page, '.modal--quest-info .btn--primary', `${label} バトル開始`);
        await page.locator('.modal--quest-info .btn--primary').click();
        await waitBattle(page);
        await assertNoHorizontalOverflow(page, `${label} バトル`);
        await assertInViewport(page, '[data-quest-hearts]', `${label} ハート`);
        await assertInViewport(page, '[data-quest-enemy-hp]', `${label} 敵のHP`);
        await assertInViewport(page, '[data-quest-hud] [data-action="quit"]', `${label} もどる`);
        await assertInViewport(page, '[data-action="check"]', `${label} 答え合わせ`);
        if ([390, 844, 1024].includes(vp.width)) await page.screenshot({ path: path.join(shotDir, `quest-battle-${label}.png`) });
        for (let i = 0; i < 2; i += 1) {
          await solveQuestion(page);
          await page.locator('.action--next').click();
        }
        await page.waitForSelector('[data-quest-result="clear"]');
        await assertNoHorizontalOverflow(page, `${label} 結果`);
        if ([390, 844, 1024].includes(vp.width)) await page.screenshot({ path: path.join(shotDir, `quest-result-${label}.png`), fullPage: true });
      });
      await page.context().close();
    }
  }

  return {
    scenarioFlow, scenarioDamage, scenarioAbandon, scenarioBoss, scenarioRecordsTransfer, scenarioDeveloper, scenarioResponsive, solveQuestion, waitBattle,
  };
}
