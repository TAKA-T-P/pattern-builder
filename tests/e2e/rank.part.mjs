/**
 * 第6-A段階（段位認定）のブラウザでの動作確認。smoke.mjs から読み込んで使う（PB_ONLY=rank）。
 * 各ページは新しいブラウザのコンテキストで開くので、localStorage は空から始まる。
 * 操作はクリック／タップで行う。?test フックは、正しい選択肢・答えの読み取り、短い制限時間での開始（ロスタイムの確認）、
 * 記録の読み取りにだけ使う。
 */
import path from 'node:path';
import { openTitleMode, revealTitleMode } from './title-menu.mjs';

const SIZES = [
  { width: 320, height: 568 }, { width: 360, height: 740 }, { width: 390, height: 844 },
  { width: 568, height: 320 }, { width: 667, height: 375 }, { width: 844, height: 390 }, { width: 932, height: 430 },
  { width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1024, height: 1366 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 },
];

export function rankScenarios(h) {
  const {
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir,
  } = h;

  const rankState = (page) => page.evaluate(() => {
    const p = window.__patternBuilder.rankPlay;
    if (!p) return null;
    const s = p.session;
    const q = s.current?.question ?? null;
    return {
      status: s.status,
      step: s.current?.step ?? null,
      score: s.score,
      level: s.level,
      passes: s.passes,
      wrongChoices: s.wrongChoices,
      wrongAnswers: s.wrongAnswers,
      softErrors: s.softErrors,
      penaltyMs: s.clock.penaltyMs,
      questionId: q?.id ?? null,
      correct: q?.correctOptionId ?? null,
      wrong: q ? q.options.filter((o) => !o.isCorrect).map((o) => o.id) : [],
      optionOrder: q ? q.options.map((o) => o.id) : [],
      answer: q?.answer ?? null,
      format: q?.format ?? null,
    };
  });

  const rankRecord = (page, course) => page.evaluate((c) => window.__patternBuilder.store.data.rankRecords?.[c] ?? null, course);

  async function setGrade(page, grade) {
    await page.locator(`[data-course="${grade}"]`).click();
    await page.waitForSelector(`[data-course="${grade}"][aria-pressed="true"]`);
  }

  /** タイトル → 段位認定 → コース → 開始 → カウントダウンが終わるまで */
  async function startFromTitle(page, course = 'counting') {
    await openTitleMode(page, 'rank');
    await page.waitForSelector('.rank-setup');
    await page.locator(`[data-rank-course="${course}"]`).click();
    await page.locator('[data-action="rank-start"]').click();
    await page.waitForSelector('[data-countdown]');
    await waitPlaying(page);
  }

  async function waitPlaying(page) {
    await page.waitForFunction(() => {
      const p = window.__patternBuilder.rankPlay;
      return p && ['playing', 'overtime'].includes(p.session.status) && !p.busy;
    }, null, { timeout: 8000 });
    await page.waitForSelector('.rank-stage:not(.is-hidden)');
  }

  async function waitStep(page, step) {
    await page.waitForFunction((st) => {
      const p = window.__patternBuilder.rankPlay;
      return p && !p.busy && p.session.current?.step === st && document.querySelector(`.rank-stage[data-rank-step="${st}"]`);
    }, step, { timeout: 5000 });
  }

  async function typeDigits(page, value) {
    for (const ch of String(value)) await page.locator(`.rank-solve__input .numpad__key[data-key="${ch}"]`).click();
  }

  /** STEP 2 に答えを入れる（fraction：reduced=false なら約分していない形） */
  async function enterAnswer(page, answer, { reduced = true, factor = 1 } = {}) {
    if (answer.type === 'integer') {
      await typeDigits(page, answer.value);
      return;
    }
    if (answer.denominator === 1) {
      await page.locator('[data-fraction-mode="integer"]').click();
      await typeDigits(page, answer.numerator);
      return;
    }
    const f = reduced ? 1 : factor;
    await page.locator('[data-fraction-field="numerator"]').click();
    await typeDigits(page, answer.numerator * f);
    await page.locator('[data-fraction-field="denominator"]').click();
    await typeDigits(page, answer.denominator * f);
  }

  async function clearInput(page) {
    const st = await rankState(page);
    if (st.answer.type === 'fraction') {
      await page.locator('[data-fraction-field="numerator"]').click();
      await page.locator('.rank-solve__input .numpad__key[data-key="C"]').click();
      await page.locator('[data-fraction-field="denominator"]').click();
    }
    await page.locator('.rank-solve__input .numpad__key[data-key="C"]').click();
  }

  /** いまの問題を正しく解く（STEP 1 → STEP 2） */
  async function solveCurrent(page) {
    const st = await rankState(page);
    if (st.step === 'choose-diagram') {
      await page.locator(`[data-action="rank-choose"][data-option="${st.correct}"]`).click();
      await waitStep(page, 'solve');
    }
    const s2 = await rankState(page);
    await enterAnswer(page, s2.answer);
    await page.locator('[data-action="rank-check"]').click();
  }

  async function scenarioFlow(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('段位認定：タイトルの段位認定のボタン（未認定）', async () => {
      const card = await revealTitleMode(page, 'rank');
      assert(await card.isVisible(), '段位認定のボタンがない');
      const text = await card.textContent();
      assert(text.includes('段位認定') && text.includes('2分間で何点取れるか挑戦'), `ボタンの文言: ${text}`);
      // Ver. 0.6.6：英語の表記と段位の表示はボタンに出さない
      assert(!text.includes('RANK CHALLENGE') && !text.includes('未認定') && !text.includes('：'), `段位の表示が残っている: ${text}`);
      // 主要な7つのモードは「学ぶ」「チャレンジ」の中。段位認定は「チャレンジ」
      assert(await page.locator('.title__mode-panel--challenge [data-action="rank"]').count() === 1, '段位認定は「チャレンジ」の中');
    });
    await check('段位認定：コース選択画面（小6は場合の数検定のみ・段位一覧20段階・遊び方・最高認定段位と平均得点の記録は出さない）', async () => {
      await openTitleMode(page, 'rank');
      await page.waitForSelector('.rank-setup');
      assert(await page.locator('[data-rank-course]').count() === 1, 'コースの数');
      assert(await page.locator('[data-rank-item]').count() === 20, '段位一覧が20段階でない');
      const body = await page.locator('.rank-setup').textContent();
      for (const t of ['最高得点', '挑戦回数', '次の段位まで', 'STEP 1', 'STEP 2', '詳しいルール', '9級まで あと5点', '100点以上', '段位一覧（全20段階）', 'ノーミス']) assert(body.includes(t), `「${t}」がない`);
      const status = `${await page.locator('.rank-status').textContent()} ${await page.locator('.rank-courses').textContent()}`;
      for (const t of ['最高認定段位', '平均得点']) assert(!status.includes(t), `「${t}」の記録が表示されている`);
      assert(await page.locator('.rank-status .rank-badge').count() === 1, '最高認定段位のバッジがない');
      await page.screenshot({ path: path.join(shotDir, 'rank-setup-1024x768.png') });
      await page.locator('[data-action="back"]').click();
      await page.waitForSelector('.title');
    });
    await check('段位認定：カウントダウン → STEP 1（3択・拡大表示は判定しない）', async () => {
      await openTitleMode(page, 'rank');
      await page.locator('[data-action="rank-start"]').click();
      await page.waitForSelector('[data-countdown="3"]');
      const before = await rankState(page);
      assert(before.status === 'countdown', `カウントダウン中の状態: ${before.status}`);
      await waitPlaying(page);
      await waitStep(page, 'choose-diagram');
      assert(await page.locator('.rank-option').count() === 3, '選択肢が3つでない');
      for (const id of ['A', 'B', 'C']) await assertInViewport(page, `[data-action="rank-choose"][data-option="${id}"]`, `選ぶボタン ${id}`);
      const timer = await page.locator('[data-rank-timer]').textContent();
      assert(/^0[12]:\d\d$/.test(timer), `残り時間の表示: ${timer}`);
      await page.locator('[data-action="rank-enlarge"][data-option="B"]').click();
      await page.waitForSelector('.modal--rank-enlarge');
      await page.locator('.modal--rank-enlarge [data-action="close"]').click();
      const st = await rankState(page);
      assert(st.step === 'choose-diagram' && st.wrongChoices === 0, '拡大表示で判定された');
      // 「＋」「－」：その図だけを拡大・縮小する（判定しない・ほかの図は変わらない）
      const figSize = (id) => page.locator(`[data-rank-option="${id}"] .rank-option__viewport`).evaluate((vp) => {
        // 図そのもの（樹形図の SVG・表のグリッド）。外側のラッパーは表示領域の幅より小さくならないので使わない
        const el = vp.querySelector('svg') ?? vp.querySelector('.ptable-wrap > *');
        return el ? el.getBoundingClientRect().width : 0;
      });
      const a0 = await figSize('A');
      const b0 = await figSize('B');
      await page.locator('[data-action="rank-figure-zoom-in"][data-option="A"]').click();
      const a1 = await figSize('A');
      assert(a1 > a0 * 1.2, `A が大きくならない ${a0} → ${a1}`);
      assert(Math.abs((await figSize('B')) - b0) < 1, 'B の大きさが変わった');
      await page.locator('[data-action="rank-figure-zoom-out"][data-option="A"]').click();
      await page.locator('[data-action="rank-figure-zoom-out"][data-option="A"]').click();
      await page.locator('[data-action="rank-figure-zoom-out"][data-option="A"]').click();
      assert(await page.locator('[data-action="rank-figure-zoom-out"][data-option="A"]').isDisabled(), 'いちばん小さいと「－」は押せない');
      assert((await figSize('A')) < a0, 'A が小さくならない');
      const st2 = await rankState(page);
      assert(st2.step === 'choose-diagram' && st2.wrongChoices === 0, '＋・－で判定された');
      const chooseBg = await page.locator('[data-action="rank-choose"][data-option="A"]').evaluate((el) => getComputedStyle(el).backgroundColor);
      assert(chooseBg === 'rgb(220, 38, 38)', `選ぶボタンの色 ${chooseBg}`);
      await page.screenshot({ path: path.join(shotDir, 'rank-step1-1024x768.png') });
    });
    await check('段位認定：STEP 1 の不正解（1回目の誤答は −3秒・同じ並びで選び直し）', async () => {
      const st = await rankState(page);
      await page.locator(`[data-action="rank-choose"][data-option="${st.wrong[0]}"]`).click();
      await page.waitForSelector('[data-toast="penalty"]');
      const after = await rankState(page);
      assert(after.wrongChoices === 1 && after.penaltyMs === 3000, `ペナルティ: ${JSON.stringify(after)}`);
      assert((await page.locator('[data-toast="penalty"]').last().textContent()).includes('−3秒'), '−3秒の表示');
      assert(JSON.stringify(after.optionOrder) === JSON.stringify(st.optionOrder) && after.questionId === st.questionId, '選択肢の並びが変わった');
      // 入力の停止中は選べない（約0.5秒）
      await page.waitForFunction(() => !document.querySelector('[data-action="rank-choose"]').disabled, null, { timeout: 3000 });
    });
    await check('段位認定：STEP 2（みきわめるで +5点・メモ・空欄は答え合わせできない・2回目の誤答は −6秒で入力を残す・正解で +5点して次の問題）', async () => {
      const st = await rankState(page);
      await page.locator(`[data-action="rank-choose"][data-option="${st.correct}"]`).click();
      await waitStep(page, 'solve');
      assert((await rankState(page)).score === 5, 'みきわめるの正解で5点');
      assert((await page.locator('[data-rank-score]').textContent()) === '5', '得点の表示');
      assert((await page.locator('[data-rank-current]').getAttribute('data-rank-current')) === 'kyu-9', '5点で9級');
      // 入力欄の上の問い：何の値を入れるかが分かる文（通常の問題と同じ）
      const ask = await page.locator('[data-rank-ask]').textContent();
      assert(/何.*？$/.test(ask) && ask !== '答えは何通り？', `問い: ${ask}`);
      // 問題文は、問いの文だけを太字にする
      const strong = await page.locator('[data-rank-question-text] strong').allTextContents();
      assert(strong.length >= 1 && strong.every((x) => /か。$|なさい。$/.test(x)), `太字: ${JSON.stringify(strong)}`);
      assert(await page.locator('[data-action="rank-check"]').isDisabled(), '未入力で答え合わせできる');
      // メモ（樹形図の経路・表のマス）。正誤には使わない
      const memo = page.locator('.rank-solve__viewport .tree-node.is-leaf, .rank-solve__viewport button.tcell').first();
      if (await memo.count()) await memo.click();
      await page.locator('[data-action="rank-clear-memo"]').click();
      const s2 = await rankState(page);
      const wrongValue = s2.answer.type === 'integer' ? s2.answer.value + 1 : null;
      await typeDigits(page, wrongValue);
      await page.locator('[data-action="rank-check"]').click();
      const s3 = await rankState(page);
      assert(s3.wrongAnswers === 1 && s3.penaltyMs === 3000 + 6000, `答えの不正解（このプレイで2回目の誤答は −6秒）: ${JSON.stringify(s3)}`);
      assert((await page.locator('[data-toast="penalty"]').last().textContent()).includes('−6秒'), '−6秒の表示');
      // 不正解なら入力した数を消す（答え合わせは押せなくなる）
      assert((await page.locator('.numpad__value').textContent()) !== String(wrongValue), '不正解でも入力が残っている');
      assert(await page.locator('[data-action="rank-check"]').isDisabled(), '入力を消したのに答え合わせできる');
      await enterAnswer(page, s2.answer);
      await page.locator('[data-action="rank-check"]').click();
      await waitStep(page, 'choose-diagram');
      const s4 = await rankState(page);
      assert(s4.score === 10 && s4.questionId !== st.questionId, `得点: ${JSON.stringify(s4)}`);
      assert((await page.locator('[data-rank-score]').textContent()) === '10', '得点の表示');
      assert((await page.locator('[data-rank-current]').getAttribute('data-rank-current')) === 'kyu-8', '10点で8級');
      assert(s4.penaltyMs === 9000, `誤答した問題では時間はふえない: ${JSON.stringify(s4)}`);
    });
    await check('段位認定：パス −5秒（STEP 1・STEP 2）', async () => {
      const st = await rankState(page);
      await page.locator('[data-action="rank-pass"]').click();
      await waitStep(page, 'choose-diagram');
      const a = await rankState(page);
      assert(a.passes === 1 && a.penaltyMs === st.penaltyMs + 5000 && a.questionId !== st.questionId, `パス: ${JSON.stringify(a)}`);
      await page.locator(`[data-action="rank-choose"][data-option="${a.correct}"]`).click();
      await waitStep(page, 'solve');
      await page.locator('[data-action="rank-pass"]').click();
      await waitStep(page, 'choose-diagram');
      const b = await rankState(page);
      assert(b.passes === 2 && b.score === 15, `STEP 2 のパス（みきわめるの5点は残る）: ${JSON.stringify(b)}`);
    });
    await check('段位認定：途中終了（確認 → 中断に数える・認定しない）', async () => {
      await page.locator('[data-action="rank-back"]').click();
      await page.waitForSelector('.modal--confirm');
      const msg = await page.locator('.modal--confirm').textContent();
      assert(msg.includes('段位認定を途中で終了しますか？') && msg.includes('今回の得点は認定記録に反映されません。'), `確認の文言: ${msg}`);
      await page.locator('.modal--confirm [data-action="cancel"]').click();
      assert((await rankState(page)).status === 'playing', '「続ける」で終わった');
      await page.locator('[data-action="rank-back"]').click();
      await page.locator('.modal--confirm [data-action="ok"]').click();
      await page.waitForSelector('.rank-setup');
      const r = await rankRecord(page, 'counting');
      assert(r.attempts === 1 && r.abandonedAttempts === 1 && r.completedAttempts === 0 && r.bestScore === 0, `記録: ${JSON.stringify(r)}`);
      const active = await page.evaluate(() => window.__patternBuilder.store.data.activeRank);
      assert(active === null, '進行中のまま');
    });
    await page.context().close();
  }

  async function scenarioOvertime(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    await check('段位認定：ロスタイム（LAST CHANCE!・正解で終了・結果と記録）', async () => {
      await page.evaluate(async () => {
        const { RANK_TIMING } = await import('./js/rank/rank-config.js');
        window.__patternBuilder.startRank('counting', { seed: 12345, timing: { ...RANK_TIMING, normalMs: 3500 } });
      });
      await waitPlaying(page);
      await page.waitForSelector('.rank-banner:not([hidden])', { timeout: 8000 });
      const banner = await page.locator('.rank-banner').textContent();
      assert(banner.includes('LAST CHANCE!') && banner.includes('最後の1問にチャレンジ！'), `バナー: ${banner}`);
      assert((await page.locator('.rank-timer__label').textContent()) === 'LOST TIME', 'LOST TIME の表示');
      assert((await rankState(page)).status === 'overtime', 'ロスタイムでない');
      await page.screenshot({ path: path.join(shotDir, 'rank-overtime-1366x768.png') });
      await solveCurrent(page);
      await page.waitForSelector('[data-finish]');
      await page.waitForSelector('.rank-result', { timeout: 5000 });
      const text = await page.locator('.rank-result').textContent();
      // 結果画面には「これまでの最高」「パス」「約分の注意」「ロスタイム」「次の段位まで」を表示しない
      const statLabels = await page.locator('.rank-result__stats dt').allTextContents();
      for (const t of ['これまでの最高', 'パス', '約分の注意', 'ロスタイム', '次の段位まで']) assert(!statLabels.includes(t), `結果画面に「${t}」がある`);
      assert(!text.includes('ロスタイムで正解！'), 'ロスタイムの結果を表示している');
      assert(text.includes('NEW RECORD!') && text.includes('8級認定おめでとう！') && text.includes('+10点'), `結果: ${text.slice(0, 300)}`);
      assert((await page.locator('[data-result-rank]').getAttribute('data-result-rank')) === 'kyu-8', '今回の段位');
      assert((await page.locator('[data-result-score]').textContent()) === '10', '得点');
      const r = await rankRecord(page, 'counting');
      assert(r.attempts === 1 && r.completedAttempts === 1 && r.bestScore === 10 && r.bestRank === 'kyu-8' && r.totalCorrect === 1, `記録: ${JSON.stringify(r)}`);
      await page.screenshot({ path: path.join(shotDir, 'rank-result-1366x768.png') });
    });
    await check('段位認定：記録画面の段位認定・タイトルの最高段位', async () => {
      await page.locator('[data-action="rank-title"]').click();
      await page.waitForSelector('.title');
      const t = await page.locator('[data-action="rank"]').textContent();
      assert(!t.includes('8級'), `タイトルに段位が表示されている: ${t}`);
      await page.evaluate(() => window.__patternBuilder.showRecords('rank'));
      await page.waitForSelector('[data-rec-rank]');
      const body = await page.locator('.records').textContent();
      assert(body.includes('段位認定') && body.includes('8級') && body.includes('10点'), '記録画面に段位認定がない');
      assert(!body.includes('平均得点') && !body.includes('途中終了0'), `平均得点・途中終了の回数は表示しない ${body.slice(0, 300)}`);
      const hist = await page.evaluate(() => window.__patternBuilder.store.data.recentSessions[0]);
      assert(hist.playMode === 'rank' && hist.score === 10, `学習履歴: ${JSON.stringify(hist)}`);
    });
    await page.context().close();
  }

  async function scenarioTimeUp(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('段位認定：0問で時間切れ（未認定・5級を目指そう・△時間切れ）→ 間違えた問題の確認・時間制限なしで解く', async () => {
      await page.evaluate(async () => {
        const { RANK_TIMING } = await import('./js/rank/rank-config.js');
        window.__patternBuilder.startRank('counting', { seed: 777, timing: { ...RANK_TIMING, normalMs: 2500, overtimeMs: 2000 } });
      });
      await waitPlaying(page);
      await page.waitForSelector('.rank-result', { timeout: 12000 });
      const text = await page.locator('.rank-result').textContent();
      assert(text.includes('未認定') && text.includes('まずは図を1つ見きわめて9級（5点）を目指そう！') && !text.includes('ロスタイム'), `結果: ${text.slice(0, 300)}`);
      assert(await page.locator('[data-result-status="timeout"]').count() === 1, '△時間切れの問題がない');
      await page.locator('[data-action="rank-review"]').click();
      await page.waitForSelector('.modal--rank-review');
      assert(await page.locator('[data-review-option]').count() === 3, '確認の3つの図');
      assert(await page.locator('[data-review-option][data-correct="1"] .rank-option__tag--answer').count() === 1, '正しい図の印');
      const reasons = await page.locator('.rank-option__reason').allTextContents();
      assert(reasons.every((r) => r.length > 5), '誤った図の説明がない');
      await page.screenshot({ path: path.join(shotDir, 'rank-review-1024x768.png') });
      await page.locator('[data-action="rank-replay"]').click();
      await page.waitForSelector('.rank-play--untimed');
      await waitStep(page, 'choose-diagram');
      await solveCurrent(page);
      await page.waitForSelector('.modal [data-action="ok"]');
      await page.locator('.modal [data-action="ok"]').click();
      await page.waitForSelector('.rank-result');
      const r = await rankRecord(page, 'counting');
      assert(r.completedAttempts === 1 && r.bestScore === 0 && r.totalCorrect === 0, `時間制限なしで記録が変わった: ${JSON.stringify(r)}`);
    });
    await page.context().close();
  }

  async function scenarioProbability(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('段位認定：確率検定（中2のみ・約分不足はペナルティなし・分数で正解）', async () => {
      await setGrade(page, 'junior2');
      const t = await page.locator('[data-action="rank"]').textContent();
      assert(!t.includes('未認定'), `タイトルに段位が表示されている: ${t}`);
      await startFromTitle(page, 'probability');
      // 約分の必要な問題（分母が1でない）が出るまで、正解して進める
      for (let i = 0; i < 8; i += 1) {
        const st = await rankState(page);
        if (st.answer.type === 'fraction' && st.answer.denominator > 1) break;
        await solveCurrent(page);
        await waitStep(page, 'choose-diagram');
      }
      const st = await rankState(page);
      assert(st.answer.type === 'fraction' && st.answer.denominator > 1, '分数の問題が出ない');
      await page.locator(`[data-action="rank-choose"][data-option="${st.correct}"]`).click();
      await waitStep(page, 'solve');
      const before = await rankState(page);
      const ask = await page.locator('[data-rank-ask]').textContent();
      assert(/確率を求めよう。$/.test(ask) && ask !== '確率を求めよう。', `問い: ${ask}`);
      await enterAnswer(page, before.answer, { reduced: false, factor: 2 });
      await page.locator('[data-action="rank-check"]').click();
      await page.waitForSelector('[data-toast="soft"]');
      const soft = await rankState(page);
      assert(soft.softErrors === 1 && soft.penaltyMs === before.penaltyMs && soft.score === before.score, `約分不足: ${JSON.stringify(soft)}`);
      await page.locator('[data-action="fraction-reduce"]').click();
      // 増える時間は「使った時間」までなので、開始から3秒以上たってから答え合わせする
      await page.waitForTimeout(4200);
      await page.locator('[data-action="rank-check"]').click();
      await waitStep(page, 'choose-diagram');
      const after = await rankState(page);
      assert(after.score === before.score + 5, '約分して正解にならない');
      // ノーミス（約分不足は誤答に数えない）の正解：確率検定は残り時間が最大3秒ふえる（Ver. 0.7.5 で +4秒 → +3秒）
      assert(after.penaltyMs === before.penaltyMs - 3000, `時間: ${before.penaltyMs} → ${after.penaltyMs}`);
      await page.waitForSelector('[data-toast="bonus"]');
      const bonus = page.locator('.rank-timer__row [data-toast="bonus"]').last();
      assert((await bonus.textContent()).includes('ノーミス！ +3秒'), 'ノーミスの表示');
      // Ver. 0.7.5：残り時間の右に表示する
      const [vBox, bBox] = [await page.locator('[data-rank-timer]').boundingBox(), await bonus.boundingBox()];
      assert(bBox.x >= vBox.x + vBox.width - 1 && Math.abs((bBox.y + bBox.height / 2) - (vBox.y + vBox.height / 2)) < vBox.height, `位置 ${JSON.stringify({ vBox, bBox })}`);
      await page.screenshot({ path: path.join(shotDir, 'rank-probability-1024x768.png') });
    });
    await page.context().close();
  }

  async function scenarioReload(browser) {
    const page = await newPage(browser, { width: 390, height: 844 });
    await check('段位認定：プレイ中の再読み込みは中断として1回だけ数える', async () => {
      await startFromTitle(page, 'counting');
      await page.reload();
      await page.waitForSelector('.title');
      await page.reload();
      await page.waitForSelector('.title');
      const r = await rankRecord(page, 'counting');
      assert(r.attempts === 1 && r.abandonedAttempts === 1 && r.completedAttempts === 0, `記録: ${JSON.stringify(r)}`);
    });
    await page.context().close();
  }

  async function scenarioResponsive(browser) {
    for (const vp of SIZES) {
      const tag = `${vp.width}x${vp.height}`;
      const page = await newPage(browser, vp);
      await check(`段位認定：レスポンシブ ${tag}`, async () => {
        await assertNoHorizontalOverflow(page, `${tag} title`);
        await revealTitleMode(page, 'rank');
        await startFromTitle(page, 'counting');
        await waitStep(page, 'choose-diagram');
        await assertNoHorizontalOverflow(page, `${tag} STEP 1`);
        await assertInViewport(page, '[data-rank-timer]', `${tag} タイマー`);
        await assertInViewport(page, '[data-action="rank-pass"]', `${tag} パス`);
        const wide = vp.width >= 760 || vp.height <= 500;
        if (wide) {
          for (const id of ['A', 'B', 'C']) await assertInViewport(page, `[data-action="rank-choose"][data-option="${id}"]`, `${tag} 選ぶ ${id}`);
          assert(!(await page.locator('.rank-options-nav').isVisible()), `${tag} 縦向き以外で A・B・C の切り替えが出ている`);
        } else {
          // スマホ縦向き：問題文と3つの図を横に並べて左右にスクロール。問題・A・B・C の切り替えでその図まで移る（選んだことにはならない）
          const first = await page.locator('.rank-options').evaluate((el) => ({
            firstIsQuestion: el.children[0]?.matches('[data-rank-question-slide]'),
            textInSlide: Boolean(el.children[0]?.querySelector('[data-rank-question-text]')),
            textOutside: document.querySelectorAll('[data-rank-question-text]').length,
            navs: [...document.querySelectorAll('[data-rank-option-nav]')].map((b) => b.dataset.rankOptionNav).join(','),
          }));
          assert(first.firstIsQuestion && first.textInSlide && first.textOutside === 1 && first.navs === 'question,A,B,C',
            `${tag} 問題文が横スクロールの1枚目にない ${JSON.stringify(first)}`);
          await assertInViewport(page, '[data-rank-question-slide]', `${tag} 問題文`);
          assert(await page.locator('[data-rank-option-nav="question"]').evaluate((b) => b.classList.contains('is-current')), `${tag} 最初は問題文`);
          await page.screenshot({ path: path.join(shotDir, `rank-step1-question-${tag}.png`) });
          const lay = await page.locator('.rank-options').evaluate((el) => {
            const cards = [...el.children].map((c) => c.getBoundingClientRect());
            return {
              scrollable: el.scrollWidth > el.clientWidth + 10,
              sameRow: cards.every((r) => Math.abs(r.top - cards[0].top) < 2),
              ordered: cards.every((r, i) => i === 0 || r.left > cards[i - 1].left),
            };
          });
          assert(lay.scrollable && lay.sameRow && lay.ordered, `${tag} 横並びでない ${JSON.stringify(lay)}`);
          assert(await page.locator('.rank-options-nav').isVisible(), `${tag} A・B・C の切り替えがない`);
          await page.locator('[data-rank-option-nav="A"]').click();
          await page.waitForFunction(() => document.querySelector('[data-rank-option-nav="A"]').classList.contains('is-current'), null, { timeout: 3000 });
          await page.waitForTimeout(400);
          await assertInViewport(page, '[data-action="rank-choose"][data-option="A"]', `${tag} 選ぶ A`);
          await page.locator('[data-rank-option-nav="C"]').click();
          await page.waitForFunction(() => {
            const el = document.querySelector('.rank-options');
            const c = el.querySelector('[data-rank-option="C"]').getBoundingClientRect();
            const box = el.getBoundingClientRect();
            return c.left >= box.left - 2 && c.right <= box.right + 2;
          }, null, { timeout: 3000 });
          await assertInViewport(page, '[data-action="rank-choose"][data-option="C"]', `${tag} 切り替え後の選ぶ C`);
          await page.waitForFunction(() => document.querySelector('[data-rank-option-nav="C"]').classList.contains('is-current'), null, { timeout: 3000 });
          assert((await rankState(page)).wrongChoices === 0 && (await rankState(page)).step === 'choose-diagram', `${tag} 切り替えで判定された`);
          await page.locator('[data-rank-option-nav="A"]').click();
          await page.waitForFunction(() => {
            const el = document.querySelector('.rank-options');
            const a = el.querySelector('[data-rank-option="A"]').getBoundingClientRect();
            const box = el.getBoundingClientRect();
            return document.querySelector('[data-rank-option-nav="A"]').classList.contains('is-current')
              && a.left >= box.left - 2 && a.right <= box.right + 2;
          }, null, { timeout: 3000 });
          await page.waitForTimeout(400);
        }
        // 図が小さくなりすぎていない
        const vpBox = await page.locator('.rank-option__viewport').first().boundingBox();
        // とても低い横向きの画面（高さ360px以下）では、図の高さが小さくなる（拡大表示で確認できる）
        const minH = vp.height <= 360 ? 90 : 130;
        assert(vpBox.height >= minH && vpBox.width >= 140, `${tag} 図の大きさ ${JSON.stringify(vpBox)}`);
        await page.screenshot({ path: path.join(shotDir, `rank-step1-${tag}.png`) });
        const st = await rankState(page);
        await page.locator(`[data-action="rank-choose"][data-option="${st.correct}"]`).click();
        await waitStep(page, 'solve');
        await assertNoHorizontalOverflow(page, `${tag} STEP 2`);
        await assertInViewport(page, '[data-rank-timer]', `${tag} STEP 2 タイマー`);
        await page.locator('[data-action="rank-check"]').scrollIntoViewIfNeeded();
        await assertInViewport(page, '[data-action="rank-check"]', `${tag} 答え合わせ`);
        await assertInViewport(page, '[data-rank-timer]', `${tag} スクロール後のタイマー`);
        await page.screenshot({ path: path.join(shotDir, `rank-step2-${tag}.png`) });
      });
      await page.context().close();
    }
  }

  async function scenarioDeveloper(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    await check('開発者確認：段位認定タブ（一覧・生成・詳細・時間制限なし・タイムアタック・一括検証。記録しない）', async () => {
      await page.evaluate(() => window.__patternBuilder.openDeveloper());
      await page.waitForSelector('[data-dev-tab="rank"]');
      await page.locator('[data-dev-tab="rank"]').click();
      await page.waitForSelector('[data-dev-rank-templates]');
      const n = Number(await page.locator('[data-dev-rank-templates]').getAttribute('data-dev-rank-templates'));
      assert(n > 30, `対応テンプレート ${n}件`);
      await page.locator('[data-dev-field="rank-course"]').selectOption('probability');
      await page.locator('[data-dev-field="rank-level"]').selectOption('3');
      await page.locator('[data-dev-field="rank-count"]').selectOption('5');
      await page.locator('[data-action="dev-rank-generate"]').click();
      await page.waitForSelector('[data-dev-rank-results="5"]');
      await page.locator('[data-dev-rank-row="1"] [data-action="dev-rank-detail"]').click();
      await page.waitForSelector('[data-dev-rank-detail]');
      assert(await page.locator('[data-dev-rank-option]').count() === 3, '詳細の3つの図');
      assert(await page.locator('[data-dev-rank-option] svg, [data-dev-rank-option] .tcell').count() > 0, '図が描かれていない');
      await page.screenshot({ path: path.join(shotDir, 'rank-dev-detail-1366x768.png') });
      await page.locator('[data-action="dev-rank-trial"]').click();
      await page.waitForSelector('.rank-play--untimed .rank-stage[data-rank-step="choose-diagram"]');
      const devPlay = () => page.evaluate(() => {
        const p = window.__patternBuilder.developer.rankPlay;
        const q = p.session.current?.question;
        return { step: p.session.current?.step, correct: q?.correctOptionId, answer: q?.answer };
      });
      let st = await devPlay();
      await page.locator(`[data-action="rank-choose"][data-option="${st.correct}"]`).click();
      await page.waitForSelector('.rank-stage[data-rank-step="solve"]');
      st = await devPlay();
      await enterAnswer(page, st.answer);
      await page.locator('[data-action="rank-check"]').click();
      await page.locator('.modal [data-action="ok"]').click();
      await page.waitForSelector('[data-dev-tab="rank"]');
      // タイムアタック確認（残り5秒・開始得点40）
      await page.locator('[data-dev-tab="rank"]').click();
      await page.locator('[data-dev-field="rank-attack-score"]').selectOption('40');
      await page.locator('[data-dev-field="rank-attack-time"]').selectOption('5');
      await page.locator('[data-action="dev-rank-attack"]').click();
      await page.waitForSelector('[data-countdown]');
      await page.waitForFunction(() => window.__patternBuilder.developer.rankPlay?.session.status === 'playing', null, { timeout: 8000 });
      assert((await page.locator('[data-rank-score]').textContent()) === '40', '開始得点');
      await page.waitForSelector('.rank-result', { timeout: 30000 });
      assert((await page.locator('.rank-result').textContent()).includes('開発者確認'), '開発者確認の表示');
      const data = await page.evaluate(() => window.__patternBuilder.store.data);
      assert(Object.keys(data.rankRecords).length === 0 && data.recentSessions.length === 0, '開発者確認の結果が記録された');
      // 一括検証（1回ずつ）
      await page.locator('[data-action="rank-courses"]').click();
      await page.locator('[data-dev-tab="rank"]').click();
      await page.locator('[data-dev-field="rank-val-runs"]').selectOption('1');
      await page.locator('[data-action="dev-rank-validate"]').click();
      await page.waitForSelector('[data-dev-rank-report]', { timeout: 60000 });
      assert((await page.locator('[data-dev-rank-report]').getAttribute('data-dev-rank-report')) === '0', `一括検証の問題: ${await page.locator('[data-dev-rank-report]').textContent()}`);
    });
    await page.context().close();
  }

  return {
    scenarioFlow, scenarioOvertime, scenarioTimeUp, scenarioProbability, scenarioReload, scenarioResponsive, scenarioDeveloper,
  };
}
