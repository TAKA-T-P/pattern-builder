/**
 * 開発者確認画面のブラウザでの確認（PB_ONLY=developer）。
 * 隠し操作・固定問題・問題詳細・試し解き・自動生成（シードの再現・重複・比較問題）・レッスンプレビュー・データ検証・
 * 学習記録との分離（保存データが変わらないこと）・レスポンシブ表示を確かめる。
 */
import path from 'node:path';
import { openTitleMode, revealTitleMode } from './title-menu.mjs';

const SAVE_KEY = 'pattern-builder:save:v1';

export function developerScenarios(h) {
  const {
    newPage, check, assert, assertNoHorizontalOverflow, shotDir, completeLessonPage,
  } = h;

  const saved = (page) => page.evaluate((k) => localStorage.getItem(k), SAVE_KEY);
  const tapCredit = async (page, n, { touch = false } = {}) => {
    for (let i = 0; i < n; i += 1) {
      if (touch) await page.locator('[data-credit]').tap();
      else await page.locator('[data-credit]').click();
    }
  };
  const isDevOpen = (page) => page.evaluate(() => document.querySelector('[data-screen="developer"]') !== null);
  const waitHome = (page) => page.waitForSelector('[data-dev-panel]', { timeout: 10000 });
  const openDev = async (page) => {
    await tapCredit(page, 7);
    await waitHome(page);
  };
  /** 学習記録・設定を作ってから始める（変わらないことを確かめるため） */
  const seedSave = (page) => page.evaluate(async () => {
    const pb = window.__patternBuilder;
    await pb.store.update((d) => {
      d.lessonProgress['lesson-01'] = {
        status: 'cleared', completedCount: 1, clearedCount: 1, lastResult: 'cleared', firstCompletedAt: '2026-12-01T00:00:00.000Z', firstClearedAt: '2026-12-01T00:00:00.000Z', lastCompletedAt: '2026-12-01T00:00:00.000Z',
      };
    });
  });

  // ---------------------------------------------------------------- 隠し操作
  async function scenarioTrigger(browser) {
    await check('開発者確認：隠し操作（1回・6回・7回・間隔・別の場所・画面の移動・効果音なし）', async () => {
      const page = await newPage(browser, { width: 1024, height: 768 }, { touch: false });
      const credit = await page.locator('[data-credit]').evaluate((el) => ({ text: el.textContent, cls: el.className, color: getComputedStyle(el).color }));
      assert(/©2026 T\.TAKEMOTO \/ KEC Glows ｜ Ver\./.test(credit.text), `著作権表示 ${credit.text}`);
      assert(credit.cls === 'title__footer', '著作権表示のクラスが変わっている');
      assert(await page.locator('.title [data-action*="dev"], .title .dev-badge').count() === 0, 'タイトルに開発者用のボタンがある');
      const logBefore = await page.evaluate(() => window.__patternBuilder.sound.log.length);
      await tapCredit(page, 1);
      assert(!(await isDevOpen(page)), '1回で開いた');
      await tapCredit(page, 5);
      assert(!(await isDevOpen(page)), '6回で開いた');
      assert(await page.locator('.title').count() === 1, 'タイトル画面ではない');
      assert(await page.evaluate(() => !document.body.textContent.includes('あと')), '「あと○回」の案内がある');
      // 間隔が2秒を超えると数え直す
      await page.waitForTimeout(2150);
      await tapCredit(page, 1);
      assert(!(await isDevOpen(page)), '間隔が空いても続けて数えた');
      // 別の場所をタップすると数え直す
      await tapCredit(page, 5);
      await page.locator('.title__name').click();
      await tapCredit(page, 1);
      assert(!(await isDevOpen(page)), '別の場所のタップで数え直していない');
      // タイトル画面を離れると数え直す
      await tapCredit(page, 5);
      await openTitleMode(page, 'training');
      await page.waitForSelector('[data-screen="setup"]');
      await page.evaluate(() => window.__patternBuilder.showTitle());
      await page.waitForSelector('.title');
      await tapCredit(page, 2);
      assert(!(await isDevOpen(page)), '画面を移動しても数え直していない');
      const tapSounds = await page.evaluate((n) => window.__patternBuilder.sound.log.slice(n).map((e) => e.id), logBefore);
      // 「トレーニング」ボタンと「もどる」以外の音はない（著作権表示の連打では鳴らさない）
      assert(tapSounds.length <= 1, `連打で効果音を要求した ${tapSounds}`);
      const n = await page.evaluate(() => window.__patternBuilder.sound.log.length);
      await page.evaluate(() => window.__patternBuilder.showTitle());
      await page.waitForSelector('.title');
      await tapCredit(page, 7);
      await waitHome(page);
      const after = await page.evaluate((k) => window.__patternBuilder.sound.log.slice(k).map((e) => e.id), n);
      assert(after.length === 0, `7回の連打で効果音 ${after}`);
      assert(await page.locator('.dev-header [data-dev-mode]').innerText() === 'DEV MODE', 'DEV MODE の表示');
      assert(await page.locator('[data-dev-version]').count() === 1, 'バージョンの表示');
      // 再読み込みすると通常のタイトル画面
      await page.reload();
      await page.waitForSelector('.title');
      assert(!(await isDevOpen(page)), '再読み込みで開発者確認画面のまま');
      // タイトルへ戻る
      await openDev(page);
      await page.locator('[data-action="dev-exit"]').click();
      await page.waitForSelector('.title');
      await page.context().close();
    });
    await check('開発者確認：タッチ端末のタップで開く（タッチとクリックを二重に数えない）', async () => {
      const page = await newPage(browser, { width: 390, height: 844 });
      await tapCredit(page, 3, { touch: true });
      assert(!(await isDevOpen(page)), '3回のタップで開いた（二重に数えている）');
      await tapCredit(page, 4, { touch: true });
      await waitHome(page);
      await assertNoHorizontalOverflow(page, '390 dev home');
      await page.context().close();
    });
  }

  // ---------------------------------------------------------------- 固定問題・詳細・試し解き
  async function scenarioFixed(browser) {
    await check('開発者確認：固定問題の一覧・絞り込み・検索・詳細・JSON', async () => {
      const page = await newPage(browser, { width: 1366, height: 900 }, { touch: false });
      await seedSave(page);
      const before = await saved(page);
      await openDev(page);
      const counts = await page.evaluate(async () => {
        const files = ['data/tree-questions.json', 'data/table-questions.json', 'data/probability-questions.json'];
        const lists = await Promise.all(files.map((f) => fetch(f).then((r) => r.json())));
        const lq = await fetch('data/lesson-questions.json').then((r) => r.json());
        const l = await fetch('data/lessons.json').then((r) => r.json());
        const reg = await import('./js/generators/template-registry.js');
        return {
          fixed: lists.flat().length, lessonQ: lq.length, lessons: l.lessons.length, templates: reg.TEMPLATES.length, bank: window.__patternBuilder.bank.questions.length,
        };
      });
      const shown = await page.locator('[data-dev-result-count]').getAttribute('data-dev-result-count');
      assert(Number(shown) === counts.fixed && counts.fixed === counts.bank, `件数 ${shown} / ${counts.fixed}`);
      const summary = await page.locator('.dev-summary').innerText();
      for (const v of [`${counts.fixed}問`, `${counts.templates}種類`, `${counts.lessons}種類`, `${counts.lessonQ}問`, '13種類']) assert(summary.includes(v), `概要に ${v} がない`);
      assert(await page.locator('.dev-qrow:not(.dev-qrow--head)').count() === 20, '1ページ20件');
      // 複数条件
      await page.selectOption('[data-dev-field="content"]', 'probability');
      await page.selectOption('[data-dev-field="type"]', 'table');
      await page.selectOption('[data-dev-field="difficulty"]', '1');
      const n = Number(await page.locator('[data-dev-result-count]').getAttribute('data-dev-result-count'));
      const expected = await page.evaluate(() => window.__patternBuilder.bank.questions.filter((q) => q.learningContent === 'probability' && q.type === 'table' && q.difficulty === 1).length);
      assert(n === expected && n > 0, `複数条件の絞り込み ${n} / ${expected}`);
      await page.locator('[data-action="dev-reset-filters"]').click();
      await page.fill('[data-dev-field="keyword"]', 'janken3-tree-004');
      assert(await page.locator('[data-dev-result-count]').getAttribute('data-dev-result-count') === '1', 'IDで検索');
      await page.fill('[data-dev-field="keyword"]', 'あいこ');
      assert(Number(await page.locator('[data-dev-result-count]').getAttribute('data-dev-result-count')) >= 2, '問題文で検索');
      // 中2以上の問題を、小6以上のコースのまま確認できる
      await page.fill('[data-dev-field="keyword"]', '');
      await page.selectOption('[data-dev-field="grade"]', 'junior2');
      await page.selectOption('[data-dev-field="sort"]', 'difficulty');
      await page.screenshot({ path: path.join(shotDir, 'dev-fixed-1366.png') });
      // 詳細（反対の場合のある確率の問題）
      await page.locator('[data-action="dev-reset-filters"]').click();
      await page.fill('[data-dev-field="keyword"]', 'complement');
      const listIds = await page.locator('.dev-qrow:not(.dev-qrow--head)').evaluateAll((els) => els.map((e) => e.dataset.devQuestion));
      const first = page.locator('.dev-qrow:not(.dev-qrow--head)').first();
      const id = await first.getAttribute('data-dev-question');
      await first.locator('[data-action="dev-open-detail"]').click();
      await page.waitForSelector('[data-dev-figure="complete"]');
      const q = await page.evaluate((x) => window.__patternBuilder.bank.getById(x), id);
      assert(q.complementCondition, `${id} は反対の場合の問題ではない`);
      for (const sec of ['basic', 'statement', 'figure', 'answer', 'steps', 'hints', 'json']) assert(await page.locator(`[data-dev-section="${sec}"]`).count() === 1, `詳細に ${sec} がない`);
      const answer = await page.locator('[data-dev-answer]').getAttribute('data-dev-answer');
      const expAns = await page.evaluate(async (x) => {
        const { expectedProbability } = await import('./js/utils/probability.js');
        const f = expectedProbability(window.__patternBuilder.bank.getById(x), 'target');
        return f.denominator === 1 ? String(f.numerator) : `${f.numerator}/${f.denominator}`;
      }, id);
      assert(answer === expAns, `正解 ${answer} / ${expAns}`);
      assert(await page.locator('[data-dev-step]').count() === q.steps.length, '学習ステップの数');
      for (const mode of ['initial', 'target', 'complement']) {
        await page.locator(`[data-action="dev-figure-${mode}"]`).click();
        await page.waitForSelector(`[data-dev-figure="${mode}"]`);
      }
      assert(await page.locator('[data-dev-figure].is-complement').count() === 1, '反対の場合の色');
      await page.locator('[data-action="dev-figure-complete"]').click();
      await page.locator('[data-action="zoom-fit"]').first().click();
      await page.locator('[data-action="dev-json-toggle"]').click();
      const json = await page.locator('[data-dev-json]').innerText();
      assert(JSON.parse(json).id === id, 'JSONの表示');
      const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-action="dev-save-json"]').click()]);
      assert(download.suggestedFilename() === `${id}.json`, `保存するファイル名 ${download.suggestedFilename()}`);
      // 生徒向けの解説画面
      await page.locator('[data-action="dev-explain"]').click();
      await page.waitForSelector('.modal--explain');
      await page.keyboard.press('Escape');
      await page.screenshot({ path: path.join(shotDir, 'dev-detail-1366.png'), fullPage: true });
      // 前後の問題（一覧の絞り込みの順）
      await page.locator('[data-action="dev-next"]').click();
      await page.waitForSelector('[data-dev-section="basic"]');
      const id2 = await page.locator('[data-dev-question-id]').getAttribute('data-dev-question-id');
      assert(id2 === listIds[1], `次の問題 ${id2}（一覧の2件目は ${listIds[1]}）`);
      // 一覧に戻ると絞り込み・キーワードを保っている
      await page.locator('[data-action="dev-detail-back"]').click();
      await waitHome(page);
      assert(await page.locator('[data-dev-field="keyword"]').inputValue() === 'complement', 'キーワードが保たれていない');
      assert(await saved(page) === before, '保存データが変わった');
      await page.context().close();
    });

    await check('開発者確認：試し解き（通常の画面・開発者用の操作・結果・学習記録に反映しない）', async () => {
      const page = await newPage(browser, { width: 1024, height: 768 });
      await seedSave(page);
      const before = await saved(page);
      const statsBefore = await page.evaluate(() => JSON.stringify(window.__patternBuilder.store.data));
      await openDev(page);
      await page.fill('[data-dev-field="keyword"]', 'prob-table-001');
      await page.locator('[data-action="dev-open-try"]').first().click();
      await page.waitForSelector('.play--dev');
      assert(await page.locator('.play--dev [data-dev-mode]').count() === 1, '試し解きに DEV MODE がない');
      assert(await page.locator('[data-screen="developer-play"]').getAttribute('data-play-mode') === 'developer-preview', 'playMode');
      // 開発者用の操作：ヒントを確認（使用回数に数えない）
      await page.locator('[data-action="dev-menu"]').click();
      await page.locator('[data-action="dev-hints"]').click();
      await page.waitForSelector('.dev-hints-modal');
      await page.keyboard.press('Escape');
      const hl = await page.evaluate(() => window.__patternBuilder.developer.run.step.hintLevel);
      assert(hl === 0, 'ヒントの確認で使用回数が増えた');
      // わざと間違える（不正解でも学習記録・苦手分析に入らない）
      const steps = await page.evaluate(() => window.__patternBuilder.developer.run.steps.length);
      for (let i = 0; i < steps; i += 1) {
        const type = await page.evaluate(() => window.__patternBuilder.developer.run.step.type);
        if (i === steps - 1 && type === 'calculate-probability') {
          // 通常の分数入力で 1/2（不正解）を入れてから、正解状態にする
          await page.evaluate(() => {
            const pb = window.__patternBuilder.developer;
            pb.run.answer.probability = { mode: 'fraction', numerator: '1', denominator: '2', integer: '' };
            pb.play.ui.countPadOpen = false;
            pb.play.render();
          });
          await page.locator('[data-action="check"]').click();
          await page.waitForSelector('.feedback--error');
        }
        await page.locator('[data-action="dev-menu"]').click();
        await page.locator('[data-action="dev-fill"]').click();
        await page.locator('[data-action="check"]').click();
        await page.waitForFunction(() => ['correct'].includes(window.__patternBuilder.developer.run.step.status));
        await page.waitForTimeout(950);
        if (i < steps - 1) await page.locator('[data-action="next-step"]').click();
      }
      await page.locator('[data-action="next-question"]').click();
      await page.waitForSelector('[data-dev-notice]');
      assert((await page.locator('[data-dev-notice]').innerText()).includes('開発者確認用のプレイです。学習記録には反映されません。'), '注意書き');
      assert(await page.locator('[data-action="dev-again"]').count() === 1, 'もう一度');
      await page.screenshot({ path: path.join(shotDir, 'dev-result-1024.png') });
      // ステップを選んで始める（前のステップは正しい状態）
      await page.locator('[data-action="dev-again"]').click();
      await page.waitForSelector('.play--dev');
      await page.locator('[data-action="dev-menu"]').click();
      await page.locator(`[data-action="dev-step-${steps}"]`).click();
      await page.waitForSelector('.play--dev');
      const st = await page.evaluate(() => {
        const r = window.__patternBuilder.developer.run;
        return { index: r.stepIndex, prev: r.steps.slice(0, r.stepIndex).every((s) => s.status === 'correct') };
      });
      assert(st.index === steps - 1 && st.prev, `ステップを選ぶ ${JSON.stringify(st)}`);
      await page.locator('[data-action="dev-menu"]').click();
      await page.locator('[data-action="dev-back"]').click();
      await page.waitForSelector('[data-dev-section="basic"]');
      assert(await saved(page) === before, '試し解きで保存データが変わった');
      assert(await page.evaluate(() => JSON.stringify(window.__patternBuilder.store.data)) === statsBefore, 'メモリ上の学習記録が変わった');
      // 通常の学習画面には開発者用のボタンがない
      await page.evaluate(() => window.__patternBuilder.showTitle());
      await page.evaluate(() => window.__patternBuilder.startQuestions(['prob-table-001']));
      await page.waitForSelector('[data-screen="play"]');
      assert(await page.locator('[data-action="dev-menu"], [data-dev-mode]').count() === 0, '通常の学習画面に開発者用の表示がある');
      await page.context().close();
    });
  }

  // ---------------------------------------------------------------- 自動生成
  async function scenarioGenerator(browser) {
    await check('開発者確認：自動生成（対応条件・シードの再現・複数生成・重複・比較問題）', async () => {
      const page = await newPage(browser, { width: 1366, height: 900 }, { touch: false });
      const before = await saved(page);
      const bankSize = await page.evaluate(() => window.__patternBuilder.bank.questions.length);
      await openDev(page);
      await page.locator('[data-dev-tab="generator"]').click();
      const total = await page.evaluate(async () => (await import('./js/generators/template-registry.js')).TEMPLATES.length);
      assert(await page.locator('[data-dev-template-count]').getAttribute('data-dev-template-count') === String(total), 'テンプレートの件数');
      await page.selectOption('[data-dev-field="gen-template"]', 'permutation-all');
      // 樹形図だけのテンプレートでは「表」を選べない
      const types = await page.locator('[data-dev-field="gen-type"] option').evaluateAll((os) => os.map((o) => o.value));
      assert(types.join() === 'tree', `出題形式 ${types}`);
      await page.selectOption('[data-dev-field="gen-template"]', 'dice-sum');
      await page.selectOption('[data-dev-field="gen-content"]', 'probability');
      await page.selectOption('[data-dev-field="gen-seed-mode"]', 'manual');
      await page.fill('[data-dev-field="seed"]', '20261203');
      await page.locator('[data-action="dev-generate"]').click();
      await page.waitForSelector('[data-dev-generated]');
      const sig1 = await page.locator('[data-dev-gen-item="1"]').getAttribute('data-dev-signature');
      const text1 = await page.locator('[data-dev-gen-item="1"] .dev-gen__text').innerText();
      await page.locator('[data-action="dev-generate-same"]').click();
      await page.waitForSelector('[data-dev-generated]');
      assert(await page.locator('[data-dev-gen-item="1"]').getAttribute('data-dev-signature') === sig1, '同じシードで同じ問題にならない');
      assert(await page.locator('[data-dev-gen-item="1"] .dev-gen__text').innerText() === text1, '問題文が違う');
      // 詳細（テンプレートID・シード）→ 一覧に戻っても生成し直さない
      await page.locator('[data-dev-gen-item="1"] [data-action="dev-open-detail"]').click();
      await page.waitForSelector('[data-dev-seed="20261203"]');
      const qid = await page.locator('[data-dev-question-id]').getAttribute('data-dev-question-id');
      await page.locator('[data-action="dev-try"]').click();
      await page.waitForSelector('.play--dev');
      assert(await page.locator('[data-screen="developer-play"]').getAttribute('data-question-id') === qid, '試し解きで生成し直した');
      await page.locator('[data-action="quit"]').click();
      await page.locator('[data-action="dev-detail-back"]').click();
      await waitHome(page);
      assert(await page.locator('[data-dev-gen-item="1"]').getAttribute('data-dev-signature') === sig1, '一覧に戻ると生成し直した');
      // 20問・重複の表示
      await page.selectOption('[data-dev-field="gen-template"]', 'permutation-all');
      await page.selectOption('[data-dev-field="gen-count"]', '20');
      await page.locator('[data-action="dev-generate-new"]').click();
      await page.waitForSelector('[data-dev-generated="20"]');
      const dup = Number(await page.locator('[data-dev-gen-dup]').getAttribute('data-dev-gen-dup'));
      assert(dup > 0 && await page.locator('[data-dev-duplicate]').count() === dup, `重複 ${dup}`);
      // 比較問題
      await page.locator('[data-action="dev-generate-cmp"]').click();
      await page.waitForSelector('[data-dev-cmp-count="1"]');
      assert(await page.locator('[data-dev-cmp-item="1"] .dev-cmp__q').count() === 2, '比較問題が2問セットでない');
      await page.screenshot({ path: path.join(shotDir, 'dev-generator-1366.png') });
      assert(await page.evaluate(() => window.__patternBuilder.bank.questions.length) === bankSize, '生成した問題が固定問題に追加された');
      assert(await saved(page) === before, '保存データが変わった');
      await page.context().close();
    });
  }

  // ---------------------------------------------------------------- レッスン
  async function scenarioLessons(browser) {
    await check('開発者確認：レッスン一覧・詳細・プレビュー（受講記録を変えない）', async () => {
      const page = await newPage(browser, { width: 1024, height: 768 });
      await seedSave(page);
      const before = await saved(page);
      await openDev(page);
      await page.locator('[data-dev-tab="lessons"]').click();
      const lessons = await page.evaluate(() => window.__patternBuilder.lessons.lessons.length);
      assert(await page.locator('[data-dev-lesson]').count() === lessons, 'レッスンの件数');
      const lq = await page.evaluate(() => window.__patternBuilder.lessons.questionsById.size);
      assert(await page.locator('[data-dev-section="lesson-questions"] .dev-qrow:not(.dev-qrow--head)').count() === lq, 'レッスン専用問題の件数');
      // 詳細：ページ順・選択問題・確認問題
      await page.locator('[data-dev-lesson="lesson-02"] [data-action="dev-lesson-open"]').click();
      await page.waitForSelector('[data-dev-page]');
      const pages = await page.evaluate(() => window.__patternBuilder.lessons.lessons.find((l) => l.id === 'lesson-02').pages.length);
      assert(await page.locator('[data-dev-page]').count() === pages, 'ページの数');
      // 前のページを引き継ぐページから始めると、引き継ぎ元から始める
      const dep = await page.evaluate(() => window.__patternBuilder.lessons.lessons.find((l) => l.id === 'lesson-02').pages.findIndex((p) => p.task?.from));
      if (dep >= 0) {
        await page.locator('[data-action="dev-preview-page"]').nth(dep).click();
        await page.waitForSelector('.modal--confirm');
        await page.locator('.modal [data-action="ok"]').click();
        await page.waitForSelector('[data-screen="developer-lesson"]');
        const idx = await page.evaluate(() => window.__patternBuilder.developer.lessonSession.currentPageIndex);
        assert(idx < dep, `引き継ぎ元から始めていない ${idx}`);
        await page.locator('[data-action="lesson-quit"]').click();
        await page.locator('.modal [data-action="ok"]').click();
        await page.waitForSelector('[data-dev-page]');
      }
      // 確認問題の試し解き
      await page.locator('[data-action="dev-lesson-q-try"]').last().click();
      await page.waitForSelector('.play--dev');
      await page.locator('[data-action="quit"]').click();
      await page.waitForSelector('[data-dev-section="basic"]');
      await page.locator('[data-action="dev-detail-back"]').click();
      await page.waitForSelector('[data-dev-page]');
      // 最初から最後までプレビュー
      await page.locator('[data-action="dev-preview-start"]').click();
      await page.waitForSelector('[data-screen="developer-lesson"] .dev-floating-badge');
      await page.evaluate(() => {
        const pb = window.__patternBuilder;
        pb.app.lessonScreen = pb.developer.lessonScreen;
        pb.app.lessonSession = pb.developer.lessonSession;
      });
      for (let i = 0; i < 20; i += 1) {
        const type = await page.evaluate(() => {
          const s = window.__patternBuilder.developer.lessonSession;
          return window.__patternBuilder.developer.lessonScreen.lesson.pages[s.currentPageIndex].type;
        });
        if (type === 'summary') break;
        await completeLessonPage(page, 'DEV L02');
      }
      await page.locator('[data-action="lesson-next"]').click();
      await page.waitForSelector('[data-dev-notice]');
      assert(await saved(page) === before, 'レッスンプレビューで保存データが変わった');
      const prog = await page.evaluate(() => window.__patternBuilder.store.data.lessonProgress['lesson-02'] ?? null);
      assert(prog === null, 'レッスンの受講記録が変わった');
      await page.context().close();
    });
  }

  // ---------------------------------------------------------------- データ検証
  async function scenarioValidation(browser) {
    await check('開発者確認：データ検証（固定問題・レッスン・テンプレート・進捗・中止・レポート）', async () => {
      const page = await newPage(browser, { width: 1366, height: 900 }, { touch: false });
      const before = await saved(page);
      await openDev(page);
      await page.locator('[data-dev-tab="validation"]').click();
      await page.locator('[data-action="dev-validate-fixed"]').click();
      await page.waitForSelector('[data-dev-report-kind="fixed"]');
      assert(await page.locator('[data-dev-report="errors"] .dev-stat__value').innerText() === '0', '固定問題のエラー');
      assert(await page.locator('[data-dev-no-issues]').count() === 1, '問題なしの表示');
      await page.locator('[data-action="dev-validate-lessons"]').click();
      await page.waitForSelector('[data-dev-report-kind="lessons"]');
      assert(await page.locator('[data-dev-report="errors"] .dev-stat__value').innerText() === '0', 'レッスンのエラー');
      await page.locator('[data-action="dev-validate-all-templates"]').click();
      await page.waitForSelector('[data-dev-report-kind="templates"]', { timeout: 60000 });
      assert(await page.locator('[data-dev-report="failures"] .dev-stat__value').innerText() === '0', '生成失敗');
      const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-action="dev-report-save-json"]').click()]);
      assert(/^validation-templates-.*\.json$/.test(download.suggestedFilename()), 'レポートの保存');
      // 50回：進捗が表示され、中止できる
      await page.selectOption('[data-dev-field="val-runs"]', '50');
      await page.locator('[data-action="dev-validate-all-templates"]').click();
      await page.waitForFunction(() => Number(document.querySelector('[data-dev-progress]')?.dataset.devProgress ?? 0) > 0, null, { timeout: 10000 });
      // 実行中も画面は操作できる（タブの切り替え）
      const t0 = Date.now();
      await page.locator('[data-dev-tab="fixed"]').click();
      await page.locator('[data-dev-tab="validation"]').click();
      assert(Date.now() - t0 < 3000, '検証中に画面が止まっている');
      await page.locator('[data-action="dev-validate-abort"]').click();
      await page.waitForSelector('[data-dev-report-kind="templates"]');
      assert((await page.locator('[data-dev-section="report"] .dev-card__title').innerText()).includes('中止'), '中止の表示');
      await page.screenshot({ path: path.join(shotDir, 'dev-validation-1366.png') });
      assert(await saved(page) === before, '保存データが変わった');
      await page.context().close();
    });
  }

  // ---------------------------------------------------------------- レスポンシブ
  async function scenarioResponsive(browser) {
    const sizes = [
      { width: 390, height: 844 }, { width: 320, height: 568 }, { width: 844, height: 390 }, { width: 768, height: 1024 }, { width: 1024, height: 768 },
    ];
    for (const vp of sizes) {
      const tag = `${vp.width}x${vp.height}`;
      await check(`開発者確認：レスポンシブ表示 ${tag}`, async () => {
        const page = await newPage(browser, vp);
        await openDev(page);
        for (const tab of ['fixed', 'generator', 'lessons', 'rank', 'lab', 'validation']) {
          await page.locator(`[data-dev-tab="${tab}"]`).click();
          await assertNoHorizontalOverflow(page, `${tag} ${tab}`);
        }
        await page.locator('[data-dev-tab="fixed"]').click();
        await page.screenshot({ path: path.join(shotDir, `dev-home-${tag}.png`) });
        await page.locator('[data-action="dev-open-detail"]').first().click();
        await page.waitForSelector('[data-dev-figure="complete"]');
        await assertNoHorizontalOverflow(page, `${tag} detail`);
        await page.screenshot({ path: path.join(shotDir, `dev-detail-${tag}.png`) });
        await page.locator('[data-action="dev-try"]').click();
        await page.waitForSelector('.play--dev');
        await assertNoHorizontalOverflow(page, `${tag} play`);
        const menu = await page.locator('[data-action="dev-menu"]').boundingBox();
        assert(menu && menu.x >= 0 && menu.x + menu.width <= vp.width, `${tag}: 開発者用の操作ボタンが画面外`);
        await page.screenshot({ path: path.join(shotDir, `dev-play-${tag}.png`) });
        await page.context().close();
      });
    }
  }

  return {
    scenarioTrigger, scenarioFixed, scenarioGenerator, scenarioLessons, scenarioValidation, scenarioResponsive,
  };
}
