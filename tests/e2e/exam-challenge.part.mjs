/**
 * 第8-B段階（発展学習「入試チャレンジ」Ver. 0.9.1）のブラウザでの動作確認。smoke.mjs から読み込んで使う（PB_ONLY=exam）。
 * - 発展学習メニューに「入試チャレンジ」のカード（両方のコース）
 * - 設定画面：初期値（3問・学習モード・中2まで・ミックス・順列組合せOFF・★・ランダム）、小6コースは小6まで・場合の数だけ、
 *   出題できる問題数の表示、足りないときは出せる数だけで始める（ほかの問題で補わない）
 * - 学習モード：小問を順番に（前の小問を終えるまで次は🔒）、図表の選択、分数の約分の案内と「約分する」、一次式、ヒント3段階、
 *   操作体験、解説（図・関連レッスン）、立式（既存の数式エンジン）、結果画面（◎○△・初回正解率）と解き直し
 * - 実戦モード：自由に行き来・まとめて答え合わせ（未入力の確認）・約分ボタン・ヒント・操作体験なし・答え合わせの後の解き直し・
 *   同じ問題でもう一度・同じ設定で別の問題
 * - localStorage・学習記録は変わらない
 * - 開発者確認画面：入試チャレンジの確認（全48問の検証・絞り込み・任意の小問から試す）
 * - あそびかた：発展学習の項目に入試チャレンジのページ
 * - 12の画面サイズで横にはみ出さず、答え合わせに届く。画面の向きを変えても入力が残る
 * 実機・Safari・Firefox・音が実際に聞こえるかは、ここでは確認しない（ヘッドレスの Chrome）。
 */
import path from 'node:path';
import { openTitleMode, revealTitleMode } from './title-menu.mjs';

const SIZES = [
  { width: 320, height: 568 }, { width: 360, height: 740 }, { width: 390, height: 844 },
  { width: 568, height: 320 }, { width: 667, height: 375 }, { width: 844, height: 390 }, { width: 932, height: 430 },
  { width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1024, height: 1366 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 },
];

export function examScenarios(hp) {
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
  const records = (page) => page.evaluate(() => JSON.stringify(window.__patternBuilder.store.data));
  const sel = (page, f) => page.locator(`[data-exam-field="${f}"] .is-selected`).first().getAttribute('data-exam-option');
  const available = async (page) => Number(await page.locator('[data-exam-available]').getAttribute('data-exam-available'));

  async function start(page, ids, settings = {}) {
    await page.evaluate(({ x, s }) => window.__patternBuilder.startExamChallenge(s, { questions: x }), { x: ids, s: settings });
    await page.waitForSelector('[data-exam-question]');
  }
  const state = (page) => page.evaluate(() => {
    const s = window.__patternBuilder.exam.session;
    const qe = s.questions[s.index];
    return {
      id: qe.question.id, index: s.index, partIndex: qe.partIndex, parts: qe.parts.map((p) => ({ solved: p.solved, first: p.firstVerdict, viewed: p.explanationViewed, hints: p.hintsUsed })),
    };
  });
  async function judge(page) {
    await page.locator('[data-action="exam-judge"]').scrollIntoViewIfNeeded();
    await page.locator('[data-action="exam-judge"]').click();
    await page.waitForSelector('[data-exam-verdict], [data-exam-message]');
    return page.locator('[data-exam-verdict]').first().getAttribute('data-exam-verdict').catch(() => null);
  }
  async function closeModal(page) {
    await page.locator('.modal [data-action="ok"]').last().click();
    await page.waitForFunction(() => !document.querySelector('.modal'));
  }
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

  // ---------------------------------------------------------------- メニュー・設定画面
  async function scenarioSetup(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('入試チャレンジ：メニューのカード → 設定画面の初期値・出題できる問題数（中2）', async () => {
      await setGrade(page, 'junior2');
      const before = await storage(page);
      await openTitleMode(page, 'advanced');
      await page.waitForSelector('.hatten-menu');
      assert(await page.locator('[data-action="exam"]').count() === 1, '入試チャレンジのカード');
      assert((await page.locator('[data-action="exam"]').textContent()).includes('EXAM CHALLENGE'), '英語の題名');
      await page.locator('[data-action="exam"]').click();
      await page.waitForSelector('.exam-setup');
      assert(await sel(page, 'count') === '3' && await sel(page, 'mode') === 'learning' && await sel(page, 'scope') === 'junior2', '3問・学習モード・中2まで');
      assert(await sel(page, 'content') === 'mix' && await sel(page, 'difficulty') === '1' && await sel(page, 'method') === 'random', 'ミックス・★・ランダム');
      assert(await page.locator('[data-exam-option="combinatorics"]').getAttribute('aria-checked') === 'false', '順列・組合せの発展問題は OFF');
      assert(await page.locator('[data-exam-field="scope"] [data-exam-option]').count() === 2, '中2まで・中3まで');
      const expect = (o) => page.evaluate(async (s) => {
        const m = await import(new URL('js/advanced/exam/exam-question-manager.js', location.href).href);
        const c = await import(new URL('js/advanced/exam/exam-config.js', location.href).href);
        return m.availableCount({ ...c.defaultExamSettings('junior2'), ...s }, 'junior2');
      }, o);
      assert(await available(page) === await expect({}), `出題できる数 ${await available(page)}`);
      await page.locator('[data-exam-field="difficulty"] [data-exam-option="3"]').click();
      assert(await available(page) === await expect({ difficulty: 3 }), '★★★');
      await page.locator('[data-exam-field="scope"] [data-exam-option="junior3"]').click();
      assert(await available(page) === await expect({ difficulty: 3, scope: 'junior3' }), '中3まで');
      await page.locator('[data-exam-option="combinatorics"]').click();
      assert(await available(page) === await expect({ difficulty: 3, scope: 'junior3', includeCombinatorics: true }), '順列・組合せを含める');
      await page.locator('[data-exam-field="method"] [data-exam-option="category"]').click();
      assert(await page.locator('[data-exam-category]').count() === 9, 'すべて＋8カテゴリ');
      await page.screenshot({ path: path.join(shotDir, 'exam-setup-1024x768.png') });
      assert(await storage(page) === before, 'localStorage は変わらない');
    });
    await check('入試チャレンジ：足りないときは出せる数だけで始める（ほかの問題で補わない）', async () => {
      await page.evaluate(() => window.__patternBuilder.showExamSetup({ questionCount: 5, mode: 'learning', scope: 'junior2', content: 'mix', includeCombinatorics: false, difficulty: 3, method: 'category', categories: ['exam-route'] }));
      await page.waitForSelector('.exam-setup');
      const n = await available(page);
      assert(n >= 1 && n < 5, `ルートの★★★（順列組合せなし）${n}問`);
      assert((await page.locator('.exam-avail').textContent()).includes(`出題できる問題は${n}問`), '出題できる数を伝える');
      await page.locator('[data-action="exam-start"]').click();
      await page.waitForSelector('.modal--confirm');
      assert((await page.locator('.modal--confirm').textContent()).includes(`${n}問で始める`), '確認');
      await page.locator('.modal--confirm [data-action="ok"]').click();
      await page.waitForSelector('[data-exam-question]');
      const s = await page.evaluate(() => window.__patternBuilder.exam.session.questions.map((q) => q.question));
      assert(s.length === n && s.every((q) => q.category === 'exam-route' && q.difficulty === 3 && !q.requiresCombinatorics), '条件に合う問題だけ');
    });
    await check('入試チャレンジ：小学6年生コース（小6まで・場合の数だけ）', async () => {
      await setGrade(page, 'elementary6');
      await openTitleMode(page, 'advanced');
      await page.locator('[data-action="exam"]').click();
      await page.waitForSelector('.exam-setup');
      assert(await page.locator('[data-exam-field="scope"] [data-exam-option]').count() === 1 && await sel(page, 'scope') === 'elementary6', '小6まで');
      assert(await page.locator('[data-exam-field="content"]').count() === 0, '学習内容は選ばない');
      // 設定はアプリを開いている間だけ覚えている（前の確認の設定が残っている）ので、ここで選び直す
      await page.locator('[data-exam-field="count"] [data-exam-option="3"]').click();
      await page.locator('[data-exam-field="method"] [data-exam-option="random"]').click();
      await page.locator('[data-exam-field="difficulty"] [data-exam-option="mix"]').click();
      await page.locator('[data-action="exam-start"]').click();
      await page.waitForSelector('[data-exam-question]');
      const qs = await page.evaluate(() => window.__patternBuilder.exam.session.questions.map((q) => q.question));
      assert(qs.length === 3 && qs.every((q) => q.learningContent === 'counting' && q.minGrade === 'elementary6' && !q.requiresCombinatorics), '小6までの場合の数');
      assert(new Set(qs.map((q) => q.id)).size === 3, '重複なし');
    });
    await page.context().close();
  }

  // ---------------------------------------------------------------- 学習モード
  async function scenarioLearning(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await setGrade(page, 'junior2');
    const before = await storage(page);
    const recBefore = await records(page);
    await check('学習モード：図表の選択（足りない → 正解）、小問の🔒、分数の約分の案内と「約分する」', async () => {
      await start(page, ['EX-IN-01', 'EX-GM-04', 'EX-PC-05'], { mode: 'learning' });
      assert(await page.locator('[data-exam-tab="2"]').isDisabled(), '(1) を終えるまで (2) は選べない');
      assert(await page.locator('[data-action="exam-check-all"]').count() === 0, '学習モードにまとめて答え合わせはない');
      await page.locator('[data-exam-select="2-6"]').click();
      await page.locator('[data-exam-select="3-4"]').click();
      assert(await page.locator('[data-exam-select-count="2"]').count() === 1, '選んだ数');
      assert(await judge(page) === 'incorrect', '足りない');
      assert((await page.locator('.exp-verdict').textContent()).includes('足りない'), '足りないと伝える');
      await page.locator('[data-exam-select="4-2"]').click();
      assert(await judge(page) === 'correct', '正解');
      assert(await page.locator('.exv-dice__cell.is-hl').count() === 3, '正解後は図に色分け（学習モード）');
      await page.screenshot({ path: path.join(shotDir, 'exam-learning-select-1024x768.png') });
      await page.locator('[data-action="exam-next-part"]').click();
      await page.waitForSelector('[data-exam-input="fraction"]');
      await page.keyboard.type('2');
      await page.locator('.fpad__box--denominator').click();
      await page.keyboard.type('8');
      assert(await judge(page) === 'incorrect', '約分していない');
      assert(await page.locator('[data-exam-soft="not-reduced"]').count() === 1, '約分の案内（ソフトエラー）');
      await page.locator('[data-action="fraction-reduce"]').click();
      assert((await page.locator('.fpad__box--numerator').textContent()).includes('1'), '約分する');
      assert(await judge(page) === 'correct', '約分して正解');
      const st = await state(page);
      assert(st.parts[0].first === 'incorrect' && st.parts[1].first === 'incorrect' && st.parts.every((p) => p.solved), `記録 ${JSON.stringify(st.parts)}`);
      await page.locator('[data-action="exam-next"]').click();
      await page.waitForSelector('[data-exam-question="EX-GM-04"]');
    });
    await check('学習モード：一次式（±）・ヒント3段階・操作体験・解説（図・関連レッスン）で次へ', async () => {
      await page.locator('[data-linear-key="±"]').click();
      await page.keyboard.type('1');
      await page.locator('[data-linear-field="b"]').click();
      await page.keyboard.type('6');
      assert(await judge(page) === 'correct', 'y＝−x＋6');
      await page.locator('[data-action="exam-next-part"]').click();
      await page.locator('[data-action="exam-hint"]').click();
      await page.waitForSelector('.modal--pc-hint');
      for (let i = 0; i < 3; i += 1) await page.locator('[data-action="exam-hint-next"]').click();
      assert(await page.locator('[data-exam-hint-level]').count() === 3, 'ヒント3段階');
      await closeModal(page);
      assert((await state(page)).parts[1].hints === 3, 'ヒントの使用を数える');
      await page.locator('.exp-explore summary').click();
      await page.locator('[data-action="exam-explore-run"]').click();
      assert(await page.locator('[data-explore-message]').count() === 1, '操作体験の結果');
      assert(await page.locator('.exv-card.is-removed').count() > 0, '図に反映');
      await page.locator('[data-action="exam-explanation"]').click();
      await page.waitForSelector('[data-exam-explanation]');
      const expl = await page.locator('.modal--exam-explanation').textContent();
      assert(expl.includes('答え') && expl.includes('考え方'), '考え方・答え');
      assert(await page.locator('.modal--exam-explanation .exv').count() === 1, '解説の図');
      assert(await page.locator('.modal--exam-explanation [data-exam-lesson]').count() >= 1, '関連するレッスン');
      await page.screenshot({ path: path.join(shotDir, 'exam-explanation-1024x768.png') });
      await closeModal(page);
      assert((await state(page)).parts[1].viewed, '解説を確認した');
      await page.locator('[data-action="exam-next"]').click();
      await page.waitForSelector('[data-exam-question="EX-PC-05"]');
    });
    await check('学習モード：立式の小問（既存の数式エンジン：4!×5P3 で正解）→ 結果画面（◎○△・初回正解率）', async () => {
      await page.waitForSelector('[data-pcw]');
      await addFormula(page, 'factorial', [4]);
      await page.locator('[data-pcw-op="*"]').click();
      await addFormula(page, 'permutation', [5, 3]);
      await page.locator('[data-action="pcw-judge"]').click();
      await page.waitForSelector('[data-exam-verdict="correct"]');
      await page.locator('[data-action="exam-next-part"]').click();
      await page.keyboard.type('144');
      assert(await judge(page) === 'correct', '(2) 144');
      await page.locator('[data-action="exam-finish"]').click();
      await page.waitForSelector('.exam-result');
      assert((await page.locator('.exam-result').textContent()).includes('EXAM CHALLENGE COMPLETE!'), '題名');
      const stat = async (k) => (await page.locator(`[data-exam-stat="${k}"] .hatten-stat__value`).textContent()).trim();
      assert(await stat('questions') === '3問' && await stat('parts') === '6問', `大問3・小問6`);
      assert(await stat('first') === '3問（50%）', `初回正解 ${await stat('first')}`);
      assert(await stat('explanation') === '1問' && await stat('hints') === '1問', '解説・ヒント');
      const marks = await page.locator('[data-exam-mark]').evaluateAll((els) => els.map((e) => e.dataset.examMark));
      assert(marks.join('') === '○△◎', `大問の記号 ${marks}`);
      await page.screenshot({ path: path.join(shotDir, 'exam-result-1024x768.png') });
      await page.locator('[data-action="exam-retry"]').click();
      await page.waitForSelector('[data-exam-question]');
      const ids = await page.evaluate(() => window.__patternBuilder.exam.session.questions.map((q) => q.question.id));
      assert(ids.join() === 'EX-IN-01,EX-GM-04', `間違えた大問の解き直し ${ids}`);
      assert(await storage(page) === before && await records(page) === recBefore, 'localStorage・学習記録は変わらない');
    });
    await page.context().close();
  }

  // ---------------------------------------------------------------- 実戦モード
  async function scenarioPractice(browser) {
    const page = await newPage(browser, { width: 1366, height: 768 });
    await setGrade(page, 'junior2');
    const before = await storage(page);
    await check('実戦モード：自由に行き来・ヒント／操作体験／約分ボタンなし → まとめて答え合わせ → 解き直し', async () => {
      await start(page, ['EX-LC-05', 'EX-GM-01'], { mode: 'practice' });
      assert(await page.locator('[data-action="exam-hint"]').count() === 0 && await page.locator('[data-action="exam-explanation"]').count() === 0, '答え合わせの前はヒント・解説なし');
      assert(await page.locator('[data-exam-explore]').count() === 0, '操作体験なし');
      await page.keyboard.type('495');
      await page.locator('[data-exam-tab="2"]').click();
      await page.waitForSelector('[data-exam-input="fraction"]');
      assert(!(await page.locator('.fpad__reduce').isVisible()), '約分ボタンなし');
      await page.keyboard.type('255');
      await page.locator('.fpad__box--denominator').click();
      await page.keyboard.type('495');
      await page.locator('[data-exam-tab="1"]').click();
      assert((await page.locator('.numpad__value').first().textContent()).includes('495'), '(1) の入力が残る');
      await page.locator('[data-action="exam-check-all"]').click();
      await page.waitForSelector('[data-exam-verdict]');
      const st = await state(page);
      assert(st.parts[0].solved && !st.parts[1].solved && st.partIndex === 1, `判定 ${JSON.stringify(st)}`);
      assert(await page.locator('[data-exam-soft="not-reduced"]').count() === 1, '約分していない');
      await page.locator('.fpad__box--numerator').click();
      await page.keyboard.press('Delete');
      await page.keyboard.type('17');
      await page.locator('.fpad__box--denominator').click();
      await page.keyboard.press('Delete');
      await page.keyboard.type('33');
      assert(await judge(page) === 'correct', '解き直して正解');
      assert(await page.locator('[data-action="exam-explanation"]').count() === 1, '答え合わせの後は解説');
      await page.screenshot({ path: path.join(shotDir, 'exam-practice-1366x768.png') });
      await page.locator('[data-action="exam-next"]').click();
      await page.waitForSelector('[data-exam-question="EX-GM-01"]');
      await page.keyboard.type('3');
      await page.locator('[data-action="exam-check-all"]').click();
      await page.waitForSelector('.modal--confirm');
      assert((await page.locator('.modal--confirm').textContent()).includes('未入力'), '未入力の確認');
      await page.locator('.modal--confirm [data-action="ok"]').click();
      await page.waitForSelector('[data-action="exam-finish"]');
      await page.locator('[data-action="exam-finish"]').click();
      await page.waitForSelector('.exam-result');
      const first = (await page.locator('[data-exam-stat="first"] .hatten-stat__value').textContent()).trim();
      assert(first === '2問（50%）', `初回正解 ${first}`);
      const parts = await page.locator('[data-exam-part-mark]').evaluateAll((els) => els.map((e) => e.dataset.examPartMark));
      assert(parts.join('') === '◎○◎△', `小問の記号 ${parts}`);
    });
    await check('結果画面：同じ問題でもう一度・同じ設定で別の問題（前回の問題を避ける）', async () => {
      await page.locator('[data-action="exam-same"]').click();
      await page.waitForSelector('[data-exam-question]');
      let ids = await page.evaluate(() => window.__patternBuilder.exam.session.questions.map((q) => q.question.id));
      assert(ids.join() === 'EX-LC-05,EX-GM-01', `同じ問題 ${ids}`);
      assert(await page.evaluate(() => window.__patternBuilder.exam.session.mode) === 'practice', '同じ解答方式');
      // 結果画面へ（画面の「結果を見る」と同じ処理）
      await page.evaluate(() => window.__patternBuilder.pc.screen.o.onFinish());
      await page.waitForSelector('.exam-result');
      await page.locator('[data-action="exam-other"]').click();
      await page.waitForSelector('[data-exam-question]');
      ids = await page.evaluate(() => window.__patternBuilder.exam.session.questions.map((q) => q.question.id));
      assert(!ids.includes('EX-LC-05') && !ids.includes('EX-GM-01'), `別の問題 ${ids}`);
      assert(await storage(page) === before, 'localStorage は変わらない');
    });
    await page.context().close();
  }

  // ---------------------------------------------------------------- 開発者確認画面・あそびかた
  async function scenarioDeveloper(browser) {
    const dev = await newPage(browser, { width: 1366, height: 900 }, { touch: false });
    await check('開発者確認：入試チャレンジ（全48問の検証・絞り込み・任意の小問から学習モードで試す）', async () => {
      for (let i = 0; i < 7; i += 1) await dev.locator('[data-credit]').click();
      await dev.waitForSelector('[data-dev-panel]', { timeout: 10000 });
      await dev.locator('[data-dev-tab="advanced"]').click();
      await dev.waitForSelector('[data-dev-section="adv-exam"]');
      assert(await dev.locator('[data-dev-exam-row]').count() === 48, '48問');
      assert(await dev.locator('[data-dev-exam-ok="false"]').count() === 0, '問題ごとの検証に問題なし');
      await dev.locator('[data-action="dev-exam-validate"]').click();
      await dev.waitForSelector('[data-dev-exam-validation]');
      assert(await dev.locator('[data-dev-exam-validation]').getAttribute('data-dev-exam-validation') === 'ok', '全48問の検証');
      await dev.locator('[data-dev-field="exam-category"]').selectOption('exam-route');
      assert(await dev.locator('[data-dev-exam-row]').count() === 6, 'カテゴリで絞り込み');
      await dev.locator('[data-dev-exam-row="EX-RT-01"] [data-action="dev-exam-detail"]').click();
      await dev.waitForSelector('[data-dev-exam-detail="EX-RT-01"]');
      assert(await dev.locator('[data-dev-exam-detail="EX-RT-01"] [data-exam-explanation]').count() === 2, '小問ごとの解説のプレビュー');
      assert(await dev.locator('[data-dev-exam-detail="EX-RT-01"] [data-exam-count]').count() > 0, '正解時の図（経路の数）');
      await dev.locator('[data-action="dev-exam-learning"][data-exam="EX-RT-01"][data-part="1"]').click();
      await dev.waitForSelector('[data-exam-question="EX-RT-01"]');
      assert(await dev.locator('[data-exam-tab="2"][aria-selected="true"]').count() === 1, '(2) から始める');
      assert(await dev.locator('.pcp-dev').count() === 1, '開発者の情報');
    });
    await dev.context().close();
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('あそびかた：発展学習の項目に入試チャレンジのページ', async () => {
      await page.locator('[data-action="help"]').click();
      await page.waitForSelector('.modal--help');
      await page.locator('[data-help-topic="advanced"]').click();
      for (let i = 0; i < 4; i += 1) await page.locator('[data-action="next"]').click();
      assert((await page.locator('.help__page-number').textContent()).trim() === '5 / 8', '5 / 8');
      assert((await page.locator('.modal--help').textContent()).includes('入試チャレンジ'), '入試チャレンジのページ');
    });
    await page.context().close();
  }

  // ---------------------------------------------------------------- 画面サイズ
  async function scenarioResponsive(browser) {
    // PB_SIZE=568x320 のように指定すると、その画面サイズだけを確認する（調査用）
    for (const vp of SIZES.filter((v) => !process.env.PB_SIZE || process.env.PB_SIZE === `${v.width}x${v.height}`)) {
      const label = `${vp.width}x${vp.height}`;
      const page = await newPage(browser, vp);
      await check(`入試チャレンジ：${label} で横にはみ出さず、答え合わせに届く。向きを変えても入力が残る`, async () => {
        await setGrade(page, 'junior2');
        await page.evaluate(() => window.__patternBuilder.showExamSetup());
        await page.waitForSelector('.exam-setup');
        await assertNoHorizontalOverflow(page, `${label} 設定`);
        await page.locator('[data-action="exam-start"]').scrollIntoViewIfNeeded();
        await assertInViewport(page, '[data-action="exam-start"]', `${label} 開始`);
        for (const [ids, mode] of [[['EX-IN-01'], 'learning'], [['EX-GM-05'], 'learning'], [['EX-RT-05'], 'practice']]) {
          await start(page, ids, { mode });
          await assertNoHorizontalOverflow(page, `${label} ${ids}`);
          const btn = mode === 'learning' ? '[data-action="exam-judge"]' : '[data-action="exam-check-all"]';
          await page.locator(btn).scrollIntoViewIfNeeded();
          await assertInViewport(page, btn, `${label} ${ids} 答え合わせ`);
          const text = await page.locator('.exam-play').textContent();
          assert(!/\bnull\b|\bundefined\b|NaN/.test(text), `${label} null・undefined・NaN がない`);
        }
        await start(page, ['EX-IN-01'], { mode: 'learning' });
        await page.locator('[data-exam-select="2-6"]').scrollIntoViewIfNeeded();
        await page.locator('[data-exam-select="2-6"]').click();
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: path.join(shotDir, `exam-play-${label}.png`) });
        await page.setViewportSize({ width: vp.height, height: vp.width });
        await page.waitForTimeout(150);
        assert(await page.locator('[data-exam-select="2-6"][aria-pressed="true"]').count() === 1, '向きを変えても選択が残る');
        await assertNoHorizontalOverflow(page, `${label} 回転後`);
      });
      await page.context().close();
    }
  }

  return {
    scenarioSetup, scenarioLearning, scenarioPractice, scenarioDeveloper, scenarioResponsive,
  };
}
