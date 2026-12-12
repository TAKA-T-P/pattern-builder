/**
 * 第5段階（パーフェクトチャレンジ・学習記録・保存・引継ぎ）のブラウザでの動作確認。smoke.mjs から読み込んで使う（PB_ONLY=records）。
 * 各ページは新しいブラウザのコンテキストで開くので、localStorage は空から始まる。
 */
import path from 'node:path';
import { openTitleMode, revealTitleMode } from './title-menu.mjs';

const SIZES = [
  { width: 320, height: 568 }, { width: 360, height: 740 }, { width: 390, height: 844 },
  { width: 568, height: 320 }, { width: 667, height: 375 }, { width: 844, height: 390 }, { width: 932, height: 430 },
  { width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1024, height: 1366 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 },
];

export function recordsScenarios(h) {
  const {
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir,
  } = h;

  /** ?test フック：いまのステップに正しい答えを入れる */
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

  const state = (page) => page.evaluate(() => {
    const { run, play } = window.__patternBuilder;
    return {
      complete: run.isComplete, editable: run.isEditable, busy: play.ui.busy, step: run.step.type,
    };
  });

  /** いまの問題を最後まで正しく解き、次の問題（結果）へ進む */
  async function solveQuestion(page, { wrongFirst = false } = {}) {
    let wrongDone = false;
    for (let i = 0; i < 10; i += 1) {
      await page.waitForFunction(() => !window.__patternBuilder.play.ui.busy);
      const s = await state(page);
      if (s.complete) break;
      if (!s.editable) {
        await page.locator('[data-action="next-step"]').click();
        continue;
      }
      if (wrongFirst && !wrongDone && s.step === 'count-outcomes') {
        wrongDone = true;
        await page.evaluate(() => { const { play } = window.__patternBuilder; play.run.answer.count = '99'; play.ui.countPadOpen = false; play.render(); });
        await page.locator('[data-action="check"]').click();
      }
      await fillCorrect(page);
      await page.locator('[data-action="check"]').click();
    }
    await page.waitForFunction(() => !window.__patternBuilder.play.ui.busy);
    await page.locator('[data-action="next-question"]').click();
  }

  const record = (page, key) => page.evaluate((k) => window.__patternBuilder.store.data.challengeRecords[k] ?? null, key);
  const toChallenge = async (page) => {
    await openTitleMode(page, 'challenge');
    await page.waitForSelector('.challenge-setup');
  };

  // ---------------------------------------------------------------- シナリオ
  async function scenarioChallengePerfect(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('チャレンジ：中2は2コース（場合の数・確率の総合）・★入門が初期。5問すべて初回正解で PERFECT!・NEW TITLE!・連続1回。再読み込み後も残る', async () => {
      await page.locator('[data-course="junior2"]').click();
      await toChallenge(page);
      assert(await page.locator('.ch-course').count() === 2, 'コース数');
      assert(await page.locator('[data-group="difficulty"][data-value="1"][aria-pressed="true"]').count() === 1, '★入門が初期');
      await page.locator('[data-course="counting-mixed"]').click();
      await page.locator('[data-action="challenge-start"]').click();
      await page.waitForSelector('[data-challenge-progress]');
      assert((await page.locator('[data-challenge-progress] .ch-dot').count()) === 5, '5問の進捗');
      assert((await page.locator('.ch-progress__status').textContent()) === 'パーフェクト継続中！', '資格の表示');
      const active = await page.evaluate(() => window.__patternBuilder.store.data.activeChallenge);
      assert(active?.challengeKey === 'junior2:counting-mixed', '開始を保存');
      await page.screenshot({ path: path.join(shotDir, 'challenge-play-1024x768.png') });
      for (let i = 0; i < 5; i += 1) await solveQuestion(page);
      await page.waitForSelector('.ch-result');
      assert((await page.locator('.ch-result__title').textContent()) === 'PERFECT!', 'PERFECT!');
      assert(await page.locator('[data-new-title="perfect-title-01"]').count() === 1, '称号の獲得');
      // Ver. 0.7.5：連続パーフェクトの記録（NEW RECORD!・連続○回・最高○回）は画面に出さない（記録は保存データに残す）
      assert(await page.locator('[data-new-record], [data-current-streak]').count() === 0, '連続記録を表示しない');
      assert(!(await page.locator('.ch-result').textContent()).includes('連続'), '結果画面に「連続」がない');
      await page.screenshot({ path: path.join(shotDir, 'challenge-result-1024x768.png'), fullPage: true });
      const r = await record(page, 'junior2:counting-mixed');
      assert(r.currentStreak === 1 && r.bestStreak === 1 && r.perfectCount === 1 && r.starCount === 1 && r.attempts === 1, JSON.stringify(r));
      // 学習記録画面 → タイトル → 再読み込み
      await page.locator('[data-action="records"]').click();
      await page.waitForSelector('.records');
      assert(await page.locator('[data-record-tab="challenge"][aria-selected="true"]').count() === 1, 'チャレンジのタブ');
      assert(await page.locator('[data-title="perfect-title-01"][data-owned="true"]').count() === 1, '獲得した称号');
      assert(!(await page.locator('.rec-ch-list').textContent()).includes('連続'), '学習記録に連続記録を表示しない');
      await page.reload();
      await page.waitForSelector('.title');
      // Ver. 0.7.5：タイトルのパーフェクトチャレンジのボタンには、累計・★・称号を出さない
      const card = await page.locator('[data-action="challenge"]').textContent();
      assert(!card.includes('パーフェクト累計') && !card.includes('★'), `タイトルに累計が表示されている ${card}`);
      const r2 = await record(page, 'junior2:counting-mixed');
      assert(r2.currentStreak === 1, '再読み込み後も連続記録が残る');
    });
    await check('チャレンジ：途中で「もどる」→ 確認 → 終了しても連続記録は0に戻らない', async () => {
      await toChallenge(page);
      await page.locator('[data-course="counting-mixed"]').click();
      await page.locator('[data-action="challenge-start"]').click();
      await page.waitForSelector('[data-challenge-progress]');
      await page.locator('[data-action="quit"]').click();
      await page.waitForSelector('.modal--confirm');
      assert((await page.locator('.modal--confirm').textContent()).includes('途中で終了すると、今回のチャレンジはパーフェクトになりません。'), '確認の文');
      await page.locator('.modal--confirm [data-action="ok"]').click();
      await page.waitForSelector('.title');
      const r = await record(page, 'junior2:counting-mixed');
      assert(r.currentStreak === 1 && r.bestStreak === 1 && r.abandonedAttempts === 1, JSON.stringify(r));
      assert(await page.evaluate(() => window.__patternBuilder.store.data.activeChallenge) === null, '進行中の記録を消した');
    });
    await check('チャレンジ：2問目でまちがえると、その問題で終了（結果を見る）→ NICE TRY!・連続記録0・まだ出題していない問題は表示しない', async () => {
      await page.evaluate(() => window.__patternBuilder.startChallengeWith({ courseId: 'counting-mixed', difficulty: 1 }, ['tree-001', 'tree-002', 'tree-003', 'tree-004', 'tree-005']));
      await page.waitForSelector('[data-challenge-progress]');
      await solveQuestion(page);
      // 2問目：かぞえるステップまで正しく進み、そこでまちがえる
      for (let i = 0; i < 10; i += 1) {
        await page.waitForFunction(() => !window.__patternBuilder.play.ui.busy);
        const s = await state(page);
        if (!s.editable) {
          await page.locator('[data-action="next-step"]').click();
          continue;
        }
        if (s.step === 'count-outcomes') break;
        await fillCorrect(page);
        await page.locator('[data-action="check"]').click();
      }
      await page.evaluate(() => { const { play } = window.__patternBuilder; play.run.answer.count = '99'; play.ui.countPadOpen = false; play.render(); });
      await page.locator('[data-action="check"]').click();
      await page.waitForSelector('[data-action="challenge-end"]');
      assert(await page.locator('[data-action="check"]').count() === 0, '答え合わせはできない');
      assert(await page.locator('[data-action="hint"]').isDisabled(), 'ヒントは使えない');
      assert((await page.locator('.notice').textContent()).includes('チャレンジはここで終了'), '終了の案内');
      assert(await page.evaluate(() => window.__patternBuilder.run.isEditable) === false, '解答を固定');
      await page.screenshot({ path: path.join(shotDir, 'challenge-ended-1024x768.png') });
      await page.locator('[data-action="challenge-end"]').click();
      await page.waitForSelector('.ch-result');
      assert((await page.locator('.ch-result__title').textContent()) === 'NICE TRY!', 'NICE TRY!');
      assert((await page.locator('.ch-result__message').textContent()).includes('第2問でまちがえた'), 'メッセージ');
      assert(await page.locator('.qresult').count() === 2, '出題した2問だけを表示');
      assert(await page.locator('[data-action="challenge-review"]').textContent() === '間違えた問題を復習（1問）', '復習は1問');
      const r = await record(page, 'junior2:counting-mixed');
      assert(r.currentStreak === 0 && r.bestStreak === 1 && r.perfectCount === 1 && r.completedAttempts === 2, JSON.stringify(r));
      await page.screenshot({ path: path.join(shotDir, 'challenge-nicetry-1024x768.png'), fullPage: true });
    });
    await page.context().close();
  }

  async function scenarioChallengeHint(browser) {
    const page = await newPage(browser, { width: 390, height: 844 });
    await check('[390x844] チャレンジ：ヒントの確認（もう少し考える／ヒントを見る）→ 資格を失っても最後まで → CHALLENGE COMPLETE!・理由・復習は記録に加えない', async () => {
      await toChallenge(page);
      await page.locator('[data-course="counting-mixed"]').click();
      await page.locator('[data-action="challenge-start"]').click();
      await page.waitForSelector('[data-challenge-progress]');
      // 作業エリアの高さ（44%）を保つ
      const work = await page.locator('.play-work').boundingBox();
      assert(work.height >= 844 * 0.42, `作業エリアの高さ ${work.height}`);
      await page.locator('[data-action="hint"]').click();
      await page.waitForSelector('.modal--confirm');
      assert((await page.locator('.modal--confirm').textContent()).includes('ヒントを使うと、今回のパーフェクト達成の対象外になります'), 'ヒントの確認');
      await page.locator('.modal--confirm [data-action="cancel"]').click();
      let elig = await page.evaluate(() => window.__patternBuilder.app.session.challenge.eligibility.perfectEligible);
      assert(elig === true && await page.locator('.hint-card').count() === 0, 'もう少し考える：資格を保つ');
      await page.locator('[data-action="hint"]').click();
      await page.locator('.modal--confirm [data-action="ok"]').click();
      elig = await page.evaluate(() => window.__patternBuilder.app.session.challenge.eligibility);
      assert(elig.perfectEligible === false && elig.firstFailure.reason === 'hint-used', JSON.stringify(elig));
      assert(await page.locator('.hint-card').count() === 1, 'ヒントを表示');
      assert((await page.locator('.notice').textContent()).includes('最後まで解いて力をつけよう'), '最初に資格を失ったときの案内');
      // 2回目以降のヒントは確認しない
      await page.locator('[data-action="hint"]').click();
      assert(await page.locator('.modal--confirm').count() === 0, '確認は1回だけ');
      await page.screenshot({ path: path.join(shotDir, 'challenge-hint-390x844.png') });
      for (let i = 0; i < 5; i += 1) await solveQuestion(page);
      await page.waitForSelector('.ch-result');
      assert((await page.locator('.ch-result__title').textContent()) === 'CHALLENGE COMPLETE!', 'CHALLENGE COMPLETE!');
      assert((await page.locator('.ch-result__reason').textContent()).includes('ヒント'), '理由');
      assert((await page.locator('.ch-result__message').textContent()).includes('ヒントを使って最後まで解けたね'), '前向きなメッセージ');
      await assertNoHorizontalOverflow(page, '結果画面');
      await page.screenshot({ path: path.join(shotDir, 'challenge-result-390x844.png'), fullPage: true });
      const before = await record(page, 'elementary6:counting-mixed');
      assert(before.currentStreak === 0 && before.completedAttempts === 1, JSON.stringify(before));
      await page.locator('[data-action="challenge-review"]').click();
      await page.waitForSelector('.play');
      assert(await page.evaluate(() => window.__patternBuilder.app.session.playMode) === 'review', '復習として出題');
      assert(await page.locator('[data-challenge-progress]').count() === 0, '復習ではチャレンジの表示をしない');
      await solveQuestion(page);
      await page.waitForSelector('.result');
      const after = await record(page, 'elementary6:counting-mixed');
      assert(JSON.stringify(after) === JSON.stringify(before), '復習はチャレンジの記録に加えない');
      const totals = await page.evaluate(() => window.__patternBuilder.store.data.stats.totals);
      assert(totals['elementary6|review']?.sessions === 1 && totals['elementary6|perfect-challenge']?.sessions === 1, JSON.stringify(totals));
    });
    await page.context().close();
  }

  async function scenarioReloadAbandon(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('再読み込みで消えたチャレンジは、次の起動時に中断として一度だけ処理する（連続記録は0に戻さない）', async () => {
      // 先にパーフェクトを1回
      await page.evaluate(() => window.__patternBuilder.startChallengeWith({ courseId: 'counting-mixed', difficulty: 1 }, ['tree-001', 'tree-002', 'tree-003', 'tree-004', 'tree-005']));
      await page.waitForSelector('[data-challenge-progress]');
      for (let i = 0; i < 5; i += 1) await solveQuestion(page);
      await page.waitForSelector('.ch-result');
      assert((await record(page, 'elementary6:counting-mixed')).currentStreak === 1, 'パーフェクト');
      await page.locator('[data-action="challenge-again"]').click();
      await page.waitForSelector('[data-challenge-progress]');
      await page.reload();
      await page.waitForSelector('.title');
      let r = await record(page, 'elementary6:counting-mixed');
      assert(r.currentStreak === 1 && r.abandonedAttempts === 1 && r.attempts === 2, JSON.stringify(r));
      await page.reload();
      await page.waitForSelector('.title');
      r = await record(page, 'elementary6:counting-mixed');
      assert(r.abandonedAttempts === 1, '同じ中断を二度数えない');
    });
    await page.context().close();
  }

  async function scenarioRecordsAndTransfer(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    let code = '';
    await check('学習記録：記録がないときは「―」と案内。トレーニングを完了すると集計され、再読み込み後も残る', async () => {
      await page.locator('[data-action="records"]').click();
      await page.waitForSelector('.records');
      assert((await page.locator('[data-stat="questions"] .rec-stat__value').textContent()) === '―', '記録なしは ―');
      const summary = await page.locator('.records__body').textContent();
      for (const t of ['初回正解率', '最終正解率', '最近の学習', '直近7日']) assert(!summary.includes(t), `まとめに「${t}」が表示されている`);
      assert((await page.locator('.rec-empty').textContent()).includes('まずは3問トレーニングしてみよう'), '案内');
      await page.locator('[data-record-tab="analysis"]').click();
      await page.locator('[data-action="back"]').click();
      await page.evaluate(() => window.__patternBuilder.startQuestions(['tree-001', 'tree-009', 'table-004']));
      await solveQuestion(page);
      await solveQuestion(page, { wrongFirst: true });
      await solveQuestion(page);
      await page.waitForSelector('.result');
      await page.reload();
      await page.waitForSelector('.title');
      await page.locator('[data-action="records"]').click();
      assert((await page.locator('[data-stat="questions"] .rec-stat__value').textContent()) === '3問', '解答数');
      assert(await page.locator('[data-stat="first-rate"]').count() === 0, '初回正解率は表示しない');
      await page.locator('[data-record-tab="history"]').click();
      assert(await page.locator('[data-history="training"]').count() === 1, '学習履歴');
      await page.locator('[data-record-tab="analysis"]').click();
      assert(await page.locator('[data-category="permutation"]').count() === 1, 'カテゴリ別');
      await page.locator('[data-record-filter="type:table"]').click();
      assert((await page.locator('[data-category="menu"] td').first().textContent()) === '1問', '形式で絞り込み');
      await page.screenshot({ path: path.join(shotDir, 'records-analysis-1024x768.png'), fullPage: true });
    });
    await check('引継ぎコード：発行（注意事項・選択）→ 別のブラウザで読み込み（比較・キャンセルで変わらない・置き換えで復元）', async () => {
      await page.locator('[data-action="back"]').click();
      await page.locator('[data-action="settings"]').click();
      await page.waitForSelector('.settings');
      assert((await page.locator('.set-notes').textContent()).includes('他の人に公開しないようにしましょう'), '注意事項');
      await page.locator('[data-action="issue-code"]').click();
      await page.waitForSelector('[data-transfer-code]');
      code = await page.locator('[data-transfer-code]').inputValue();
      assert(code.startsWith('PB2.'), code.slice(0, 10));
      await page.locator('[data-action="select-code"]').click();
      await assertNoHorizontalOverflow(page, '長いコード');
      const other = await newPage(browser, { width: 390, height: 844 });
      await other.locator('[data-action="settings"]').click();
      await other.locator('[data-import-code]').fill('PB1.z.broken.00000000');
      await other.locator('[data-action="check-code"]').click();
      assert((await other.locator('.set-message__text.is-error').textContent()).length > 0, '不正なコードを拒否');
      await other.locator('[data-import-code]').fill(`\n ${code.slice(0, 30)}\n${code.slice(30)} \n`);
      await other.locator('[data-action="check-code"]').click();
      await other.waitForSelector('[data-compare]');
      assert((await other.locator('[data-compare]').textContent()).includes('3問'), '引継ぎデータの概要');
      await assertNoHorizontalOverflow(other, '[390x844] 比較');
      assert(!/\bnull\b|undefined/.test(await other.locator('.settings').innerText()), '設定画面に null / undefined が表示されない');
      await other.screenshot({ path: path.join(shotDir, 'settings-compare-390x844.png'), fullPage: true });
      await other.locator('[data-action="cancel-replace"]').click();
      assert(await other.evaluate(() => window.__patternBuilder.store.data.stats.totals['elementary6|training']) === undefined, 'キャンセルで変わらない');
      await other.locator('[data-import-code]').fill(code);
      await other.locator('[data-action="check-code"]').click();
      await other.locator('[data-action="replace-records"]').click();
      await other.waitForSelector('.modal--confirm');
      assert((await other.locator('.modal--confirm').textContent()).includes('引継ぎコードの記録に置き換わります'), '最終確認');
      await other.locator('.modal--confirm [data-action="ok"]').click();
      await other.waitForSelector('.set-message__text.is-good');
      assert((await other.locator('.set-message__text').textContent()).includes('学習記録の引継ぎが完了しました'), '完了');
      const totals = await other.evaluate(() => window.__patternBuilder.store.data.stats.totals['elementary6|training']);
      assert(totals.questions === 3 && totals.first === 2, JSON.stringify(totals));
      // PB2：学習履歴・日時は運ばない。profileId は読み込んだ端末の値。学習した日の数は変わらない
      const imported = await other.evaluate(() => {
        const d = window.__patternBuilder.store.data;
        return { history: d.recentSessions.length, profileId: d.profileId, days: d.studyDays.length + d.pastStudyDays };
      });
      assert(imported.history === 0 && imported.profileId && imported.days === 1, JSON.stringify(imported));
      // 同じコードをもう一度読み込んでも合算しない
      await other.locator('[data-import-code]').fill(code);
      await other.locator('[data-action="check-code"]').click();
      await other.locator('[data-action="replace-records"]').click();
      await other.locator('.modal--confirm [data-action="ok"]').click();
      await other.waitForSelector('.set-message__text.is-good');
      const again = await other.evaluate(() => window.__patternBuilder.store.data.stats.totals['elementary6|training']);
      assert(again.questions === 3, '同じコードで合算しない');
      await other.context().close();
    });
    await check('学習記録の削除は2段階の確認。設定の初期化は記録を消さない', async () => {
      await page.locator('[data-action="reset-settings"]').click();
      await page.locator('.modal--confirm [data-action="ok"]').click();
      assert(await page.evaluate(() => window.__patternBuilder.store.data.stats.totals['elementary6|training'].questions) === 3, '設定の初期化では記録を消さない');
      await page.locator('[data-action="delete-records"]').click();
      assert((await page.locator('.modal--confirm').textContent()).includes('すべての学習記録を削除しますか'), '1回目');
      await page.locator('.modal--confirm [data-action="ok"]').click();
      await page.waitForSelector('.modal--confirm');
      assert((await page.locator('.modal--confirm').textContent()).includes('この操作は取り消せません'), '2回目');
      await page.locator('.modal--confirm [data-action="ok"]').click();
      await page.waitForFunction(() => document.querySelector('.set-message__text')?.textContent.includes('学習記録を削除しました'));
      const data = await page.evaluate(() => window.__patternBuilder.store.data);
      assert(Object.keys(data.stats.totals).length === 0 && data.recentSessions.length === 0, '削除した');
      const keys = await page.evaluate(() => Object.keys(localStorage));
      assert(keys.every((k) => k.startsWith('pattern-builder:')), 'アプリのキーだけ');
    });
    await page.context().close();
  }

  async function scenarioCorruptSave(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('壊れた保存データ：画面は止まらず案内を表示し、元のデータを退避。設定画面から新しい記録で始められる', async () => {
      await page.evaluate(() => localStorage.setItem('pattern-builder:save:v1', '{broken'));
      await page.reload();
      await page.waitForSelector('.title');
      assert(await page.locator('[data-save-warning]').count() === 1, 'タイトルの案内');
      const keys = await page.evaluate(() => Object.keys(localStorage));
      assert(keys.some((k) => k.startsWith('pattern-builder:save:v1:corrupt:')), '退避');
      assert(await page.evaluate(() => localStorage.getItem('pattern-builder:save:v1')) === '{broken', '元のデータを上書きしない');
      await page.locator('[data-action="settings"]').click();
      await page.locator('[data-action="start-fresh"]').click();
      await page.locator('.modal--confirm [data-action="ok"]').click();
      await page.waitForSelector('[data-save-status="ok"]');
    });
    await page.context().close();
  }

  /** 初回起動の「あなたは何年生？」：初めてだけ出る・選んだコースになる・2回目以降は出ない */
  async function scenarioFirstLaunchGrade(browser) {
    const probe = await newPage(browser, { width: 390, height: 844 });
    const url = probe.url();
    await probe.context().close();
    await check('初回起動：「あなたは何年生？」で中学2年生以上を選ぶ → 再読み込みでは出ない', async () => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
      const page = await context.newPage();
      await page.goto(url);
      await page.waitForSelector('[data-grade-choice]');
      const text = await page.locator('.modal').textContent();
      assert(text.includes('あなたは何年生？') && text.includes('小学6年生以上（場合の数）') && text.includes('中学2年生以上（場合の数と確率）'), `ポップアップ ${text}`);
      await page.keyboard.press('Escape');
      assert(await page.locator('[data-grade-choice]').count() === 2, 'Esc では閉じない');
      await assertInViewport(page, '[data-grade-choice="junior2"]', '390x844 選択肢');
      await page.locator('[data-grade-choice="junior2"]').click();
      await page.waitForSelector('[data-grade-choice]', { state: 'detached' });
      assert(await page.locator('[data-course="junior2"]').getAttribute('aria-pressed') === 'true', '中2以上になる');
      assert(await page.evaluate(() => window.__patternBuilder.store.data.settings.gradeConfirmed) === true, '保存');
      await page.reload();
      await page.waitForSelector('.title');
      await page.waitForTimeout(200);
      assert(await page.locator('[data-grade-choice]').count() === 0, '2回目は出ない');
      assert(await page.locator('[data-course="junior2"]').getAttribute('aria-pressed') === 'true', 'コースが残る');
      await context.close();
    });
  }

  async function scenarioResponsive(browser) {
    for (const size of SIZES) {
      const tag = `${size.width}x${size.height}`;
      await check(`[${tag}] タイトル・チャレンジ設定・チャレンジのプレイ・学習記録・設定が画面に収まる`, async () => {
        const page = await newPage(browser, size);
        await page.locator('[data-course="junior2"]').click();
        await assertNoHorizontalOverflow(page, `${tag} タイトル`);
        for (const action of ['lessons', 'training', 'challenge', 'records', 'help', 'settings']) {
          const box = await page.locator(`[data-action="${action}"]`).boundingBox();
          assert(box.height >= 40 && box.width >= 56, `${tag} ${action} の大きさ ${JSON.stringify(box)}`);
        }
        if ([390, 844, 1366].includes(size.width)) await page.screenshot({ path: path.join(shotDir, `title5-${tag}.png`) });
        await toChallenge(page);
        await assertNoHorizontalOverflow(page, `${tag} チャレンジ設定`);
        await assertInViewport(page, '[data-action="challenge-start"]', `${tag} 開始ボタン`);
        await page.locator('[data-course="probability-mixed"]').click();
        await page.locator('[data-action="challenge-start"]').click();
        await page.waitForSelector('[data-challenge-progress]');
        await assertNoHorizontalOverflow(page, `${tag} プレイ`);
        await assertInViewport(page, '[data-challenge-progress]', `${tag} 進捗`);
        await assertInViewport(page, '[data-action="check"]', `${tag} 答え合わせ`);
        if (size.height > size.width && size.width < 600) {
          const work = await page.locator('.play-work').boundingBox();
          assert(work.height >= size.height * 0.42, `${tag} 作業エリア ${work.height}`);
        }
        if ([390, 568, 844].includes(size.width)) await page.screenshot({ path: path.join(shotDir, `challenge-play-${tag}.png`) });
        await page.locator('[data-action="quit"]').click();
        await page.locator('.modal--confirm [data-action="ok"]').click();
        await page.waitForSelector('.title');
        await page.locator('[data-action="records"]').click();
        for (const tab of ['summary', 'analysis', 'challenge', 'rank', 'quest', 'lessons', 'history']) {
          await page.locator(`[data-record-tab="${tab}"]`).click();
          await assertNoHorizontalOverflow(page, `${tag} 学習記録 ${tab}`);
        }
        await page.locator('[data-action="back"]').click();
        await page.locator('[data-action="settings"]').click();
        await page.locator('[data-action="issue-code"]').click();
        await page.waitForSelector('[data-transfer-code]');
        await assertNoHorizontalOverflow(page, `${tag} 設定`);
        await page.context().close();
      });
    }
  }

  return {
    scenarioChallengePerfect, scenarioChallengeHint, scenarioReloadAbandon, scenarioRecordsAndTransfer, scenarioCorruptSave, scenarioResponsive, scenarioFirstLaunchGrade,
    solveQuestion,
  };
}
