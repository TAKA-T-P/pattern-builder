/**
 * 第4段階（レッスンモード）のブラウザでの動作確認。smoke.mjs から読み込んで使う（PB_ONLY=lessons で単独実行）。
 *
 * 操作体験のページは、画面の操作ガイド（.guide-target）が示す場所をタップして進める。
 * これにより、ガイドの対象が実際に画面にあり、その操作で目標を達成できることも確かめる。
 * 答え合わせで達成するページ・確認問題は、?test フックで正しい答えを入れてから「答え合わせ」を押す。
 */
import path from 'node:path';

const LESSON_SIZES = [
  { width: 320, height: 568 }, { width: 360, height: 740 }, { width: 390, height: 844 },
  { width: 568, height: 320 }, { width: 667, height: 375 }, { width: 844, height: 390 }, { width: 932, height: 430 },
  { width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1024, height: 1366 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 },
];

export function lessonScenarios(h) {
  const {
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir,
  } = h;

  const lessonState = (page) => page.evaluate(() => {
    const pb = window.__patternBuilder;
    const ls = pb.lessonScreen;
    const s = pb.lessonSession;
    if (!ls || !s) return null;
    const lesson = ls.lesson;
    const p = lesson.pages[s.currentPageIndex];
    const st = s.pageStates[p.id] ?? {};
    return {
      lessonId: lesson.id,
      pageIndex: s.currentPageIndex,
      pageCount: lesson.pages.length,
      pageId: p.id,
      type: p.type,
      complete: s.completedPageIds.includes(p.id),
      done: Boolean(st.done),
      runComplete: Boolean(ls.play?.run?.isComplete),
      stepType: ls.play?.run?.step?.type ?? null,
      editable: Boolean(ls.play?.run?.isEditable),
      padOpen: Boolean(ls.play?.ui?.countPadOpen),
    };
  });

  /** いまの目標（lesson-goals.js で判定） */
  const currentGoal = (page) => page.evaluate(async () => {
    const g = await import('./js/lessons/lesson-goals.js');
    const pb = window.__patternBuilder;
    const ls = pb.lessonScreen;
    const p = ls.page;
    if (!ls.play || !p.task) return null;
    const ctx = ls.goalContext(ls.play, p);
    const i = g.currentGoalIndex(p.task.goals, ctx);
    return i < 0 ? null : p.task.goals[i];
  });

  /** ?test フック：いまのステップに正しい答えを入れる（パネルは閉じる） */
  const fillCorrect = (page) => page.evaluate(async () => {
    const ls = window.__patternBuilder.lessonScreen;
    const { run, ui } = ls.play;
    const t = run.step.type;
    const a = run.answer;
    if (t === 'build-tree') {
      const tb = await import('./js/builders/tree-builder.js');
      const av = await import('./js/core/answer-validator.js');
      a.tree = tb.createTreeFromOutcomes(av.getCorrectTreeOutcomes(run.question), run.question.treeConfig.depth);
    } else if (t === 'select-outcomes') {
      const tb = await import('./js/builders/tree-builder.js');
      const av = await import('./js/core/answer-validator.js');
      const keyOf = av.getOutcomeKeyFn(run.question);
      const list = run.selectTargetOf() === 'complement' ? run.outcomeSets.complement : run.outcomeSets.target;
      const keys = new Set(list.map(keyOf));
      a.tree.selectedOutcomeNodeIds = tb.getCompletedOutcomes(a.tree).filter((o) => keys.has(keyOf(o.path))).map((o) => o.nodeId);
    } else if (t === 'fill-table') {
      for (const k of run.model.cellOrder) if (run.model.cells[k].isBlankTarget) a.table.cells[k].inputValue = String(run.model.cells[k].expectedValue);
    } else if (t === 'select-cells' || t === 'mark-valid-cells') {
      const tb = await import('./js/builders/table-builder.js');
      let keys = run.model.validOutcomeKeys;
      if (t === 'select-cells') keys = run.selectTargetOf() === 'complement' ? run.model.complementOutcomeKeys : run.model.targetOutcomeKeys;
      const sel = new Set(tb.getCanonicalSelection(run.model, keys));
      for (const k of run.model.cellOrder) a.table.cells[k].isSelected = sel.has(k);
    } else if (t === 'count-outcomes') {
      a.count = String(run.getExpectedCount());
    } else if (t === 'choose-complement-condition') {
      a.complementChoice = run.question.complementChoiceAnswer;
    } else {
      const pr = await import('./js/utils/probability.js');
      a.probability = pr.inputFromFraction(run.getExpectedProbability());
    }
    ui.countPadOpen = false;
    ui.activeNodeId = null;
    ui.activeParentId = null;
    ui.activeCellKey = null;
    ls.play.render();
  });

  /** 分数の入力パネルで値を入れる（画面のテンキーを使う） */
  async function typeFraction(page, value) {
    const pad = page.locator('.panel .fpad');
    if (value.integer !== undefined) {
      await pad.locator('[data-fraction-mode="integer"]').click();
      await pad.locator('.numpad__key[data-key="C"]').click();
      for (const d of String(value.integer)) await pad.locator(`.numpad__key[data-key="${d}"]`).click();
      return;
    }
    await pad.locator('[data-fraction-field="numerator"]').click();
    await pad.locator('.numpad__key[data-key="C"]').click();
    for (const d of String(value.numerator)) await pad.locator(`.numpad__key[data-key="${d}"]`).click();
    await pad.locator('[data-fraction-field="denominator"]').click();
    await pad.locator('.numpad__key[data-key="C"]').click();
    for (const d of String(value.denominator)) await pad.locator(`.numpad__key[data-key="${d}"]`).click();
  }

  /** 操作ガイドが示す要素（行・列の補助表示ではないもの）をタップする */
  async function clickGuide(page, label) {
    const target = page.locator('.guide-target').first();
    const count = await page.locator('.guide-target').count();
    assert(count > 0, `${label}: 操作ガイドの対象が表示されていない`);
    await target.scrollIntoViewIfNeeded().catch(() => {});
    // SVG の g 要素は、中の図形をタップする
    const tag = await target.evaluate((el) => el.tagName.toLowerCase());
    if (tag === 'g') await target.locator('rect, circle').first().click({ force: true });
    else await target.click();
  }

  /** 操作体験のページを、ガイドに従って完了させる */
  async function completeBuilderPage(page, label) {
    for (let i = 0; i < 60; i += 1) {
      const s = await lessonState(page);
      if (s.done) return;
      await page.waitForFunction(() => !window.__patternBuilder.lessonScreen.play.ui.busy);
      const goal = await currentGoal(page);
      if (!goal) {
        await page.waitForTimeout(50);
        continue;
      }
      if (goal.type === 'step-resolved' || goal.type === 'soft-check') {
        if (goal.type === 'step-resolved' && s.editable) await fillCorrect(page);
        await page.locator('[data-action="check"]').click();
        await page.waitForTimeout(60);
        continue;
      }
      if (goal.type === 'probability' && s.padOpen) {
        // from があるとき（LESSON 08）は、from の分数を入れてから「約分する」（ガイドが示すボタン）
        const target = goal.from ?? goal.value;
        const typed = await page.evaluate((t) => {
          const p = window.__patternBuilder.lessonScreen.play.run.answer.probability;
          return t.integer !== undefined ? false : p.mode === 'fraction' && p.numerator === String(t.numerator) && p.denominator === String(t.denominator);
        }, target);
        if (!typed) {
          await typeFraction(page, target);
          continue;
        }
      }
      if (goal.type === 'cells-selected') {
        // 補助表示を減らしたページでは、ガイドの枠が出ないので、目標のマスを自分で探してタップする
        const key = await page.evaluate((cells) => {
          const { run } = window.__patternBuilder.lessonScreen.play;
          for (const [r, c] of cells) {
            const row = run.model.rows.find((x) => x.value === r);
            const col = run.model.columns.find((x) => x.value === c);
            const k = `${row.id}:${col.id}`;
            if (!run.answer.table.cells[k].isSelected) return k;
          }
          return null;
        }, goal.cells);
        if (key) {
          await page.locator(`[data-cell="${key}"]`).click();
          continue;
        }
      }
      if (goal.type === 'tree-complete') {
        // 空欄をタップ → パネルの選べるものを選ぶ
        const panelOpen = await page.locator('.panel .choice').count();
        if (panelOpen) {
          await page.locator('.panel .choice:not([disabled])').first().click();
          continue;
        }
      }
      await clickGuide(page, `${label} ${goal.type}`);
    }
    throw new Error(`${label}: 操作体験のページを完了できない`);
  }

  async function completePracticePage(page, label) {
    for (let i = 0; i < 40; i += 1) {
      const s = await lessonState(page);
      if (s.complete) return;
      await page.waitForFunction(() => !window.__patternBuilder.lessonScreen.play.ui.busy);
      if (s.runComplete) {
        // 2問ある確認問題：次の問題へ
        await page.locator('[data-action="lesson-next-practice"]').click();
        continue;
      }
      if (!s.editable) {
        await page.locator('[data-action="next-step"]').click();
        continue;
      }
      await fillCorrect(page);
      await page.locator('[data-action="check"]').click();
      await page.waitForTimeout(60);
    }
    throw new Error(`${label}: 確認問題を完了できない`);
  }

  /** いまのページを完了して「次へ」を押す */
  async function completePage(page, label) {
    const s = await lessonState(page);
    const tag = `${label} p${s.pageIndex + 1}(${s.pageId})`;
    // Ver. 0.5.1：説明文の中の分数は縦型（「1/3」のような書き方を残さない）。学習時間の目安は表示しない
    const inline = await page.evaluate(() => [...document.querySelectorAll(
      '.lesson-text, .lesson-caption, .lesson-choice, .instruction--guide, .qcard__lesson-text, .lesson-points, .lesson-goals, .lv-line text, .lv-line__legend',
    )].map((el) => el.textContent).filter((t) => /\d+\/\d+/.test(t)));
    assert(inline.length === 0, `${tag}: 「a/b」の書き方の分数が残っている ${inline}`);
    assert(await page.locator('.lesson-meta').count() === 0, `${tag}: 学習時間の目安`);
    if (s.pageId === 'line' && await page.locator('.lv-line').count()) {
      // LESSON 11 の数直線：分数の目盛りは縦型（分子・横線・分母）
      assert(await page.locator('.lv-line__frac-bar').count() === 3, `${tag}: 数直線の分数（1/6・1/2・5/6）`);
      await page.waitForTimeout(1200); // 目盛りが順に表示されるアニメーションのあと
      await page.screenshot({ path: path.join(shotDir, 'lesson11-numberline.png') });
    }
    if (['guided-action', 'interactive-task'].includes(s.type)) {
      const nextDisabled = await page.locator('[data-action="lesson-next"]').isDisabled().catch(() => true);
      assert(nextDisabled || s.done, `${tag}: 操作の前から「次へ」が押せる`);
      await completeBuilderPage(page, tag);
    } else if (s.type === 'practice') {
      await completePracticePage(page, tag);
    } else {
      if (s.type === 'choice') {
        const answers = await page.evaluate(() => window.__patternBuilder.lessonScreen.page.questions.map((q) => q.answer));
        for (const [i, a] of answers.entries()) {
          await page.locator('.lesson-choice__q').nth(i).locator(`[data-option="${a}"]`).click();
        }
      }
      if (await page.locator('[data-action="frame-last"]').count()) await page.locator('[data-action="frame-last"]').click();
    }
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-action="lesson-next"]');
      return el && !el.disabled;
    }, null, { timeout: 5000 }).catch(() => { throw new Error(`${tag}: 「次へ」が押せるようにならない`); });
    await page.locator('[data-action="lesson-next"]').click();
    // まとめの「レッスン完了」は、記録を保存してから完了画面を表示する
    if (s.type === 'summary') await page.waitForSelector('.lesson-result');
  }

  async function runWholeLesson(page, lessonId, label) {
    await page.evaluate((id) => window.__patternBuilder.startLesson(id), lessonId);
    await page.waitForSelector('[data-screen="lesson"]');
    for (let i = 0; i < 20; i += 1) {
      if (await page.locator('.lesson-result').count()) return;
      await completePage(page, label);
    }
    throw new Error(`${label}: 完了画面にならない`);
  }

  // ---------------------------------------------------------------- シナリオ
  async function scenarioLessonMenu(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('タイトル：レッスン・トレーニング・あそびかたの順。レッスン一覧は小6以上6、中2以上12。すべて選べる', async () => {
      const order = await page.locator('.title__menu > *').evaluateAll((els) => els.map((e) => e.className));
      const main = await page.locator('.title__main-menu .menu-card__title').allTextContents();
      assert(main.slice(0, 3).join(',') === 'レッスン,トレーニング,パーフェクトチャレンジ' && main.length === 5 && main[3].startsWith('段位認定') && main[4] === 'パターン・クエスト', `主要ボタンの順 ${main}`);
      assert(order.at(-1).includes('title__sub-menu'), '補助ボタン（学習記録・あそびかた・設定）は主要ボタンの後');
      const sub = await page.locator('.title__sub-menu [data-action]').evaluateAll((els) => els.map((e) => e.dataset.action));
      assert(sub.join(',') === 'records,help,settings', `補助ボタンの順 ${sub}`);
      assert((await page.locator('[data-action="lessons"] .menu-card__desc').textContent()).includes('基本から学んでみよう'), 'レッスンの説明文');
      assert((await page.locator('[data-action="training"] .menu-card__desc').textContent()).includes('いろいろな問題にチャレンジ'), 'トレーニングの説明文');
      assert((await page.locator('.title__help').textContent()).includes('アプリの操作方法を確認しよう'), 'あそびかたの説明文');
      await page.locator('[data-action="lessons"]').click();
      await page.waitForSelector('.lessons');
      assert(await page.locator('.lesson-card').count() === 6, '小6以上は6レッスン');
      assert((await page.locator('[data-clear-status]').textContent()).replace(/\s/g, '') === 'クリア状況0/6', 'クリア状況 0/6');
      assert(await page.locator('.lessons__chapter').count() === 2, '小6以上は2チャプター');
      assert(!/約\d+分/.test(await page.locator('.lessons').textContent()), '学習時間の目安は表示しない');
      assert(await page.locator('.lesson-card:disabled').count() === 0, 'すべて選べる');
      await page.locator('[data-action="back"]').click();
      await page.locator('[data-course="junior2"]').click();
      await page.locator('[data-action="lessons"]').click();
      assert(await page.locator('.lesson-card').count() === 12, '中2以上は12レッスン');
      assert(await page.locator('.lessons__chapter').count() === 4, '中2以上は4チャプター');
      await page.screenshot({ path: path.join(shotDir, 'lessons-list-1024x768.png') });
      // LESSON 07 から始められる（前のレッスンをクリアしていなくてもよい）
      await page.locator('[data-lesson="lesson-07"]').click();
      await page.waitForSelector('[data-screen="lesson"]');
      assert((await page.locator('.lesson-header__code').textContent()) === 'LESSON 07', 'LESSON 07 を開始');
      assert((await page.locator('.play-header__count').textContent()).replace(/\s/g, '') === '1/8', 'ページ番号 1/8');
    });
    await page.context().close();
  }

  async function scenarioLessonFlow(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('LESSON 02：説明→操作体験（ガイド・誤操作の案内・次へ）→前へで完了状態→もう一度で後続も初期化', async () => {
      await page.evaluate(() => window.__patternBuilder.startLesson('lesson-02'));
      await page.waitForSelector('.lesson--intro');
      assert((await page.locator('.lesson-goals__list li').count()) === 3, '学習目標');
      await page.locator('[data-action="lesson-next"]').click();
      await page.waitForSelector('.lesson--explain');
      await page.locator('[data-action="lesson-next"]').click();
      // 1枚目の枝（ガイド付き）
      await page.waitForSelector('.play--lesson');
      assert(await page.locator('[data-action="lesson-next"]').isDisabled(), '操作前は次へが押せない');
      assert(await page.locator('.guide-target').count() > 0, 'ガイドの対象（スタートの＋）');
      assert((await page.locator('.instruction--guide').textContent()).includes('スタートの右の「＋」'), '操作の指示');
      await completeBuilderPage(page, 'L02 p3');
      assert(await page.locator('.instruction--guide.is-done').count() === 1, 'できたねの表示');
      await page.locator('[data-action="lesson-next"]').click();
      // Aの次：A の下に A を追加しようとすると案内
      await page.waitForSelector('.play--lesson');
      await page.locator('[data-action="plus"]').nth(1).locator('circle').first().click({ force: true });
      const plusParent = await page.evaluate(() => window.__patternBuilder.lessonScreen.play.ui.activeParentId);
      const parentLabel = await page.evaluate((id) => {
        const t = window.__patternBuilder.lessonScreen.play.run.answer.tree;
        return t.nodes[id]?.itemId ?? 'root';
      }, plusParent);
      if (parentLabel !== 'A') {
        assert((await page.locator('.notice--guide').textContent()).includes('Aの右側'), `A以外の＋は案内 (${parentLabel})`);
        await clickGuide(page, 'Aの＋');
      }
      await page.locator('.panel [data-choice="A"]').click();
      assert((await page.locator('.notice--guide').textContent()).includes('同じカードを2回使うことはできない'), '同じカードの再使用の案内');
      await completeBuilderPage(page, 'L02 p4');
      // 縮小してもガイドが付いている（次へ）
      await page.locator('[data-action="lesson-next"]').click();
      await page.waitForSelector('.play--lesson');
      await page.locator('.zoom [aria-label*="縮小"], .zoom__btn').first().click();
      assert(await page.locator('.guide-target').count() > 0, '縮小後もガイド');
      await assertInViewport(page, '.guide-target', '縮小後のガイド');
      await completeBuilderPage(page, 'L02 p5');
      // 前へ → p5 は完了した状態。もう一度 → p5 と後の p6 を初期化
      await page.locator('[data-action="lesson-next"]').click();
      await page.waitForSelector('.play--lesson');
      await completeBuilderPage(page, 'L02 p6');
      await page.locator('[data-action="lesson-prev"]').click();
      let s = await lessonState(page);
      assert(s.pageId === 'rest' && s.done, '前のページは完了した状態で表示');
      assert(await page.locator('[data-action="lesson-next"]').isEnabled(), '戻ったページでも次へが押せる');
      await page.locator('[data-action="lesson-redo"]').click();
      s = await lessonState(page);
      assert(!s.done && !s.complete, 'もう一度：最初の状態');
      const cleared = await page.evaluate(() => {
        const ses = window.__patternBuilder.lessonSession;
        return { p6: Boolean(ses.pageStates.count), p6done: ses.completedPageIds.includes('count'), p4: ses.completedPageIds.includes('after-a') };
      });
      assert(!cleared.p6 && !cleared.p6done, '状態を引き継ぐ後のページも初期化');
      assert(cleared.p4, '前のページの完了はそのまま');
      await page.screenshot({ path: path.join(shotDir, 'lesson02-redo-1024x768.png') });
    });
    await check('中断：確認ダイアログ（途中経過は保存されない）→一覧へ。クリア状況は増えない', async () => {
      await page.locator('[data-action="lesson-quit"]').click();
      await page.waitForSelector('.modal--confirm');
      assert((await page.locator('.modal--confirm').textContent()).includes('今回のレッスンの途中経過は保存されません'), '確認の文');
      await page.locator('.modal--confirm [data-action="ok"]').click();
      await page.waitForSelector('.lessons');
      assert((await page.locator('[data-clear-status]').textContent()).replace(/\s/g, '') === 'クリア状況0/6', '中断はクリアに数えない');
      assert(await page.locator('[data-lesson="lesson-02"][data-status="not-started"]').count() === 1, '未受講のまま');
    });
    await page.context().close();
  }

  async function scenarioAllLessons(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await page.locator('[data-course="junior2"]').click();
    for (let n = 1; n <= 12; n += 1) {
      const id = `lesson-${String(n).padStart(2, '0')}`;
      await check(`${id}：最初から最後まで受講できる（操作ガイドどおりに操作・確認問題）→ LESSON CLEAR!`, async () => {
        await runWholeLesson(page, id, id);
        assert((await page.locator('.lesson-result__title').textContent()) === 'LESSON CLEAR!', 'LESSON CLEAR!');
        // 効果音：LESSON CLEAR! の音を1回（「レッスン完了」ボタンの音は重ねない）
        const log = await page.evaluate(() => window.__patternBuilder.sound.log.map((x) => x.id));
        assert(log.at(-1) === 'lessonClear' && log.at(-2) !== 'tap', `完了の音 ${log.slice(-3)}`);
        assert(log.includes('start') && log.includes('page'), '開始・ページの音');
        if (n === 12) await page.screenshot({ path: path.join(shotDir, 'lesson-result-1024x768.png') });
        if (n === 12) assert(await page.locator('[data-action="next-lesson"]').count() === 0, '最後のレッスンでは「次のレッスンへ」を出さない');
        else assert(await page.locator('[data-action="next-lesson"]').count() === 1, '次のレッスンへ');
      });
    }
    await check('クリア状況：中2以上 12/12、小6以上 6/6（共通のレッスンは共有）', async () => {
      await page.locator('[data-action="lesson-list"]').click();
      assert((await page.locator('[data-clear-status]').textContent()).replace(/\s/g, '') === 'クリア状況12/12', '中2 12/12');
      await page.locator('[data-action="back"]').click();
      await page.locator('[data-course="elementary6"]').click();
      await page.locator('[data-action="lessons"]').click();
      assert((await page.locator('[data-clear-status]').textContent()).replace(/\s/g, '') === 'クリア状況6/6', '小6 6/6');
      assert(await page.locator('.lesson-card.is-cleared').count() === 6, 'チェックマーク');
    });
    await page.context().close();
  }

  async function scenarioPracticeReveal(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 });
    await check('確認問題で「正解を見る」→ LESSON COMPLETE!（学習済み）→ 再受講で自力正解 → クリア → 再受講で正解を見てもクリアのまま', async () => {
      const finishWithReveal = async () => {
        await page.evaluate(() => window.__patternBuilder.startLesson('lesson-01'));
        for (let i = 0; i < 20; i += 1) {
          const s = await lessonState(page);
          if (s.type === 'practice') break;
          await completePage(page, 'L01');
        }
        // 3回まちがえてから正解を見る（樹形図の空欄に誤った答えは入れられないので、かぞえるで誤答する）
        await fillCorrect(page);
        await page.locator('[data-action="check"]').click();
        await page.waitForSelector('[data-action="next-step"]:not([disabled])');
        await page.locator('[data-action="next-step"]').click();
        for (let k = 0; k < 3; k += 1) {
          await page.evaluate(() => { const { play } = window.__patternBuilder.lessonScreen; play.run.answer.count = '99'; play.ui.countPadOpen = false; play.render(); });
          await page.locator('[data-action="check"]').click();
        }
        await page.locator('[data-action="reveal"]').click();
        assert(await page.locator('.instruction--guide [data-action="explain"]').count() === 1, '解説を見るボタン');
        await page.locator('[data-action="lesson-next"]').click();
        await page.locator('[data-action="lesson-next"]').click();
        await page.waitForSelector('.lesson-result');
      };
      await finishWithReveal();
      assert((await page.locator('.lesson-result__title').textContent()) === 'LESSON COMPLETE!', 'LESSON COMPLETE!');
      // 効果音：正解を見て終えたときは LESSON COMPLETE! の音（失敗の音ではない）
      assert(await page.evaluate(() => window.__patternBuilder.sound.log.at(-1).id) === 'lessonComplete', 'LESSON COMPLETE! の音');
      assert(await page.locator('[data-practice-result="completed"]').count() === 1, '確認問題の結果（正解を見た）');
      await page.locator('[data-action="lesson-list"]').click();
      assert(await page.locator('[data-lesson="lesson-01"][data-status="completed"]').count() === 1, '学習済み');
      assert((await page.locator('[data-clear-status]').textContent()).replace(/\s/g, '').startsWith('クリア状況0/6'), 'クリアに数えない');
      await runWholeLesson(page, 'lesson-01', 'L01 2回目');
      assert((await page.locator('.lesson-result__title').textContent()) === 'LESSON CLEAR!', 'CLEAR');
      await finishWithReveal();
      await page.locator('[data-action="lesson-list"]').click();
      assert(await page.locator('[data-lesson="lesson-01"][data-status="cleared"]').count() === 1, 'クリアのまま');
      const progress = await page.evaluate(() => window.__patternBuilder.lessonProgress['lesson-01']);
      assert(progress.completedCount === 3 && progress.status === 'cleared', JSON.stringify(progress));
      // レッスンの確認問題は、トレーニングの成績（セッション）に入らない
      assert(await page.evaluate(() => window.__patternBuilder.app.session === null), 'トレーニングのセッションはない');
    });
    await check('トレーニングにチャレンジ：おすすめ設定（比較問題 ON・3問）を表示し、通常の直前の設定は上書きしない', async () => {
      await page.evaluate(() => window.__patternBuilder.startLesson('lesson-05'));
      await page.waitForSelector('[data-screen="lesson"]');
      const before = await page.evaluate(() => JSON.stringify(window.__patternBuilder.app.settings));
      for (let i = 0; i < 20; i += 1) {
        if (await page.locator('.lesson-result').count()) break;
        await completePage(page, 'L05');
      }
      await page.locator('[data-action="lesson-training"]').click();
      await page.waitForSelector('.setup');
      assert((await page.locator('[data-lesson-notice]').textContent()).includes('LESSON 05'), 'おすすめ設定の案内');
      const pressed = await page.locator('.option[aria-pressed="true"]').evaluateAll((els) => els.map((e) => `${e.dataset.group}=${e.dataset.value}`));
      assert(pressed.includes('mode=table') && pressed.includes('difficulty=1'), `表・★ ${pressed}`);
      assert(pressed.includes('category=people') && pressed.includes('category=combination') && !pressed.includes('category=menu'), `カテゴリ ${pressed}`);
      assert((await page.locator('[data-count-value]').textContent()) === '3問', '3問');
      assert(await page.locator('[data-action="include-comparison"]').isChecked(), '比較問題 ON');
      await page.locator('[data-action="start"]').click();
      await page.waitForSelector('.play:not(.play--lesson)');
      const after = await page.evaluate(() => JSON.stringify(window.__patternBuilder.app.settings));
      assert(before === after, '通常のトレーニングの設定はそのまま');
    });
    await page.context().close();
  }

  async function scenarioLessonResponsive(browser) {
    for (const size of LESSON_SIZES) {
      const tag = `${size.width}x${size.height}`;
      await check(`[${tag}] レッスン：一覧・説明・図解・操作体験・選択問題が画面内に収まり、ガイドが見える`, async () => {
        const page = await newPage(browser, size);
        await page.locator('[data-course="junior2"]').click();
        await page.locator('[data-action="lessons"]').click();
        await page.waitForSelector('.lessons');
        await assertNoHorizontalOverflow(page, `${tag} 一覧`);
        // LESSON 10（袋・樹形図・比較・クイズ）
        await page.evaluate(() => window.__patternBuilder.startLesson('lesson-10'));
        await page.waitForSelector('.lesson--intro');
        await assertInViewport(page, '[data-action="lesson-next"]', `${tag} intro 次へ`);
        await page.locator('[data-action="lesson-next"]').click();
        // 袋の図解：赤①をタップして取り出す
        await page.waitForSelector('.lv-bag');
        await page.locator('[data-bag-ball="red-1"]').first().click();
        assert(await page.locator('.lv-bag__out [data-bag-ball="red-1"]').count() === 1, `${tag} 赤①を取り出した`);
        await page.locator('[data-action="frame-last"]').click();
        await assertNoHorizontalOverflow(page, `${tag} 袋`);
        await assertInViewport(page, '[data-action="lesson-next"]', `${tag} 袋 次へ`);
        if (size.width === 390 || size.width === 844 || size.width === 1024) await page.screenshot({ path: path.join(shotDir, `lesson10-bag-${tag}.png`) });
        await page.locator('[data-action="lesson-next"]').click();
        // 操作体験：ガイドが作業エリア内に見える
        await page.waitForSelector('.play--lesson .guide-target');
        await assertInViewport(page, '.guide-target', `${tag} ガイド`);
        await assertInViewport(page, '[data-action="lesson-next"]', `${tag} 操作 次へ`);
        await assertNoHorizontalOverflow(page, `${tag} 操作体験`);
        if (size.width === 390 || size.width === 844 || size.width === 1024) await page.screenshot({ path: path.join(shotDir, `lesson10-guided-${tag}.png`) });
        await completeBuilderPage(page, `${tag} L10 p3`);
        await page.locator('[data-action="lesson-next"]').click();
        await completePage(page, `${tag} L10 p4`);
        await completeBuilderPage(page, `${tag} L10 p5`);
        await page.locator('[data-action="lesson-next"]').click();
        // 2つの樹形図の比較（狭い画面ではタブ）
        await page.waitForSelector('.lv-compare');
        const tabsShown = await page.locator('.lv-compare__tabs').isVisible();
        const visiblePanels = await page.locator('.lv-compare__panel').evaluateAll((els) => els.filter((e) => e.offsetParent !== null).length);
        assert(tabsShown ? visiblePanels === 1 : visiblePanels === 2, `${tag} 比較の表示（タブ ${tabsShown}・${visiblePanels}）`);
        await assertNoHorizontalOverflow(page, `${tag} 比較`);
        if (size.width === 390 || size.width === 844 || size.width === 1024) await page.screenshot({ path: path.join(shotDir, `lesson10-compare-${tag}.png`) });
        await page.locator('[data-action="lesson-next"]').click();
        // 選択問題
        await page.waitForSelector('.lesson-choice');
        await page.locator('.lesson-choice__q').first().locator('[data-option="4"]').click();
        assert((await page.locator('.lesson-choice__feedback.is-wrong').count()) === 1, `${tag} まちがいの案内`);
        assert(await page.locator('[data-action="lesson-next"]').isDisabled(), `${tag} 正解するまで次へは押せない`);
        await assertNoHorizontalOverflow(page, `${tag} 選択問題`);
        await assertInViewport(page, '[data-action="lesson-next"]', `${tag} 選択 次へ`);
        await page.context().close();
      });
    }
    await check('LESSON 08：6/36 を入れて「約分する」→ 1/6 を最初の答え合わせで正解（約分の説明・約分が足りない答え合わせはない）。分数は縦型', async () => {
      const page = await newPage(browser, { width: 1024, height: 768 });
      await page.locator('[data-course="junior2"]').click();
      await page.evaluate(() => window.__patternBuilder.startLesson('lesson-08'));
      assert(await page.evaluate(() => window.__patternBuilder.lessonScreen.lesson.pages.map((p) => p.id).join(',')) === 'intro,table36,select7,input-636,practice,summary', 'ページ構成');
      for (let i = 0; i < 3; i += 1) await completePage(page, 'L08');
      await page.waitForSelector('.play--lesson .fpad');
      assert((await page.locator('.instruction__main').textContent()) === '分子に条件に合う場合の数「6」、分母にすべての場合の数「36」を入れて、約分ボタンを押そう。', '指示');
      await typeFraction(page, { numerator: 6, denominator: 36 });
      assert(await page.locator('[data-action="fraction-reduce"].guide-target').count() === 1, '次は「約分する」のガイド');
      await page.locator('[data-action="fraction-reduce"]').click();
      const p = await page.evaluate(() => window.__patternBuilder.lessonScreen.play.run.answer.probability);
      assert(p.numerator === '1' && p.denominator === '6', '1/6 になった');
      await page.locator('.panel [data-panel-action="close"]').click();
      await page.locator('[data-action="check"]').click();
      await page.waitForFunction(() => window.__patternBuilder.lessonScreen.pageState().done === true);
      const run = await page.evaluate(() => ({ soft: window.__patternBuilder.lessonScreen.play.run.steps[1].softErrors.length, wrong: window.__patternBuilder.lessonScreen.play.run.steps[1].incorrectCount }));
      assert(run.soft === 0 && run.wrong === 0, '最初の答え合わせで正解');
      assert(await page.locator('.instruction--guide .frac').count() >= 2, '「できたね」の分数は縦型');
      await page.screenshot({ path: path.join(shotDir, 'lesson08-reduce-done-1024x768.png') });
      // 「もう一度やってみる」→ 約分ボタンを使わずに、直接 1/6 と入れても進める
      await page.locator('[data-action="lesson-redo"]').click();
      await page.waitForFunction(() => window.__patternBuilder.lessonScreen.pageState().done !== true);
      if (!(await page.locator('.play--lesson .fpad').count())) await page.locator('[data-action="probability-open"]').click();
      await typeFraction(page, { numerator: 1, denominator: 6 });
      assert(await page.locator('.panel [data-panel-action="close"].guide-target').count() === 1, '直接 1/6 → 次は「決定」のガイド');
      await page.locator('.panel [data-panel-action="close"]').click();
      await page.locator('[data-action="check"]').click();
      await page.waitForFunction(() => window.__patternBuilder.lessonScreen.pageState().done === true);
      // 正解の演出（約1秒）が終わると「次へ」が押せる
      await page.waitForFunction(() => {
        const el = document.querySelector('[data-action="lesson-next"]');
        return el && !el.disabled;
      }, null, { timeout: 5000 }).catch(() => { throw new Error('直接 1/6 でも次へ進める'); });
      await page.context().close();
    });
    await check('[390x844→844x390] 画面の向きを変えても操作体験の状態とガイドが残る', async () => {
      const page = await newPage(browser, { width: 390, height: 844 });
      await page.locator('[data-course="junior2"]').click();
      await page.evaluate(() => window.__patternBuilder.startLesson('lesson-08'));
      for (let i = 0; i < 3; i += 1) await completePage(page, 'L08');
      // p4：分子・分母の入力（パネルを開いた状態でガイド）
      await page.waitForSelector('.play--lesson .fpad');
      await page.locator('[data-fraction-field="numerator"]').click();
      await page.locator('.numpad__key[data-key="6"]').click();
      await page.setViewportSize({ width: 844, height: 390 });
      await page.waitForTimeout(150);
      const input = await page.evaluate(() => window.__patternBuilder.lessonScreen.play.run.answer.probability);
      assert(input.numerator === '6', '入力が残る');
      assert(await page.locator('.guide-target').count() > 0, '向きを変えてもガイド');
      await assertInViewport(page, '.guide-target', '横向きのガイド');
      await page.screenshot({ path: path.join(shotDir, 'lesson08-fraction-844x390.png') });
      await page.context().close();
    });
  }

  return {
    scenarioLessonMenu, scenarioLessonFlow, scenarioAllLessons, scenarioPracticeReveal, scenarioLessonResponsive,
    // 効果音の確認（sound.part.mjs）でも、操作ガイドどおりにページを進める処理を使う
    completePage,
  };
}
