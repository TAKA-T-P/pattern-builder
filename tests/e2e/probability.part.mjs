/**
 * 第3段階（確率）のブラウザでの動作確認。smoke.mjs から読み込んで使う。
 * 分数の入力・約分不足・分母と分子の逆・確率0（何も選ばない）・反対の場合・設定画面の学習内容・スマートフォンの配置。
 */
import path from 'node:path';

/** ?test フックで、いまのステップの正しい答えを入れて答え合わせし、次のステップへ進む（操作の確認が目的でないステップ用） */
export async function autoSolveStep(page, { next = true } = {}) {
  await page.evaluate(async () => {
    const { run, play } = window.__patternBuilder;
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
    play.ui.countPadOpen = false;
    play.onCheck();
  });
  await page.waitForSelector('.action--next:not([disabled])');
  if (next && await page.locator('[data-action="next-step"]').count()) await page.locator('[data-action="next-step"]').click();
}

async function phase(page) {
  return page.locator('.phase-badge').evaluate((el) => el.dataset.phase);
}

/** 分数の入力：分子・分母の箱をタップしてから数字を押す */
async function enterFraction(page, numerator, denominator) {
  if (await page.locator('.fpad').count() === 0) await page.locator('[data-action="probability-open"]').click();
  await page.locator('[data-fraction-mode="fraction"]').click();
  await page.locator('[data-fraction-field="numerator"]').click();
  await page.locator('.fpad .numpad__key[data-key="C"]').click();
  for (const ch of String(numerator)) await page.locator(`.fpad .numpad__key[data-key="${ch}"]`).click();
  await page.locator('[data-fraction-field="denominator"]').click();
  await page.locator('.fpad .numpad__key[data-key="C"]').click();
  for (const ch of String(denominator)) await page.locator(`.fpad .numpad__key[data-key="${ch}"]`).click();
  await page.locator('.panel [data-panel-action="close"]').click();
}

export function probabilityScenarios(ctx) {
  const {
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, startQuestions, getRunState, shotDir,
  } = ctx;

  /** スマートフォン縦向き：サイコロの和が7（★）。約分不足は誤答に数えず、初回正解を保つ */
  async function scenarioProbabilityPhone(browser) {
    const page = await newPage(browser, { width: 390, height: 844 });
    await startQuestions(page, ['prob-table-001']);
    await page.waitForSelector('.play');
    await check('[390x844] prob-table-001：さがす → かぞえる（すべて）→ かぞえる（条件）→ もとめる。6/36 は約分を促し、1/6 で正解', async () => {
      assert(await phase(page) === 'search', 'さがすのバッジ');
      const st = await getRunState(page);
      const keys = await page.evaluate(async () => {
        const tb = await import('./js/builders/table-builder.js');
        const { run } = window.__patternBuilder;
        return tb.getCanonicalSelection(run.model, run.model.targetOutcomeKeys);
      });
      for (const k of keys) await page.locator(`[data-cell="${k}"]`).click();
      assert(st.stepType === 'select-cells', st.stepType);
      await page.locator('[data-action="check"]').click();
      await page.waitForSelector('.action--next:not([disabled])');
      await page.locator('[data-action="next-step"]').click();
      // かぞえる（すべての場合）
      assert(await phase(page) === 'count', 'かぞえるのバッジ');
      assert((await page.locator('.count-card__question').textContent()).includes('すべての場合'), 'すべての場合を数える');
      for (const ch of '36') await page.locator(`.numpad__key[data-key="${ch}"]`).click();
      await page.locator('.panel [data-panel-action="close"]').click();
      await page.locator('[data-action="check"]').click();
      await page.waitForSelector('.action--next:not([disabled])');
      await page.locator('[data-action="next-step"]').click();
      // かぞえる（条件に合う場合）：先に入れた36は残る
      for (const ch of '6') await page.locator(`.numpad__key[data-key="${ch}"]`).click();
      await page.locator('.panel [data-panel-action="close"]').click();
      await page.locator('[data-action="check"]').click();
      await page.waitForSelector('.action--next:not([disabled])');
      let s2 = await page.evaluate(() => window.__patternBuilder.run.answer.counts);
      assert(s2.all === '36', `すべての場合が上書きされない ${JSON.stringify(s2)}`);
      await page.locator('[data-action="next-step"]').click();
      s2 = await page.evaluate(() => window.__patternBuilder.run.answer.counts);
      assert(s2.all === '36' && s2.target === '6', `2つの数を別々に保持 ${JSON.stringify(s2)}`);
      // もとめる
      assert(await phase(page) === 'solve', 'もとめるのバッジ');
      await page.waitForSelector('.fpad');
      // ★：分子・分母の意味のラベル、かぞえた数を表示（自動では入れない）
      assert((await page.locator('.fpad__label').count()) === 2, '★は分子・分母のラベル');
      const recs = await page.locator('.prob-card__record').allTextContents();
      assert(recs.join('|').includes('36') && recs.join('|').includes('6'), `かぞえた数の表示 ${recs}`);
      const pre = await page.evaluate(() => window.__patternBuilder.run.answer.probability);
      assert(pre.numerator === '' && pre.denominator === '', '分子・分母は自動で入らない');
      // レイアウト：作業エリアの高さ44%は変わらず、分数の入力・テンキーが画面内
      const work = await page.locator('.play-work').boundingBox();
      assert(Math.abs(work.height - 844 * 0.44) < 4, `作業エリア ${work.height}`);
      for (const sel of ['[data-fraction-field="numerator"]', '[data-fraction-field="denominator"]', '.fpad .numpad__key[data-key="BS"]', '.panel [data-panel-action="close"]']) {
        await assertInViewport(page, sel, `390x844 ${sel}`);
      }
      await assertNoHorizontalOverflow(page, '390x844 fraction pad');
      // 分子を入れても、自動では分母に切り替わらない
      await page.locator('.fpad .numpad__key[data-key="6"]').click();
      const f1 = await page.evaluate(() => ({ field: window.__patternBuilder.play.ui.fractionField, p: window.__patternBuilder.run.answer.probability }));
      assert(f1.field === 'numerator' && f1.p.numerator === '6', `分子のまま ${JSON.stringify(f1)}`);
      await page.locator('[data-action="fraction-switch"]').click();
      for (const ch of '36') await page.locator(`.fpad .numpad__key[data-key="${ch}"]`).click();
      await page.screenshot({ path: path.join(shotDir, 'prob-pad-390x844.png') });
      await page.locator('.panel [data-panel-action="close"]').click();
      await page.locator('[data-action="check"]').click();
      await page.waitForSelector('.feedback--soft');
      const soft = await page.locator('.feedback--soft').textContent();
      assert(soft.includes('約分'), `約分を促す ${soft}`);
      let st3 = await page.evaluate(() => ({ inc: window.__patternBuilder.run.step.incorrectCount, soft: window.__patternBuilder.run.step.softErrors }));
      assert(st3.inc === 0 && st3.soft.length === 1 && st3.soft[0].type === 'not-reduced', `誤答に数えない ${JSON.stringify(st3)}`);
      await page.screenshot({ path: path.join(shotDir, 'prob-not-reduced-390x844.png') });
      await enterFraction(page, 1, 6);
      await page.locator('[data-action="check"]').click();
      await page.waitForSelector('[data-action="explain"]');
      const result = await page.evaluate(() => window.__patternBuilder.run.buildResult());
      assert(result.isFirstTryCorrect === true, '約分だけ直したので初回正解');
      assert(result.stepResults.at(-1).softErrors[0].type === 'not-reduced', '約分不足を記録');
      await page.locator('[data-action="explain"]').click();
      await page.waitForSelector('.explain__prob');
      const ans = await page.locator('.explain__answer-value').getAttribute('data-answer');
      assert(ans === '1/6', `解説の答え ${ans}`);
      assert(await page.locator('.explain__answer-value .frac').count() === 1, '答えは上下の分数');
      await page.screenshot({ path: path.join(shotDir, 'prob-explain-390x844.png') });
    });
    await page.context().close();
  }

  /** 分母と分子が逆・整数入力・確率0（何も選ばない）・キーボード */
  async function scenarioProbabilityInputs(browser) {
    const page = await newPage(browser, { width: 1024, height: 768 }, { touch: false });
    await startQuestions(page, ['prob-tree-002']);
    await page.waitForSelector('.play');
    await check('[1024x768] prob-tree-002：分母と分子を逆にすると具体的に指摘／Tab・Enterで入力と答え合わせ', async () => {
      while ((await getRunState(page)).stepType !== 'calculate-probability') await autoSolveStep(page);
      // キーボード：数字 → Tab で分母へ → 数字 → Enter でパネルを閉じる → Enter で答え合わせ
      await page.keyboard.press('4');
      await page.keyboard.press('Tab');
      await page.keyboard.press('1');
      let p = await page.evaluate(() => window.__patternBuilder.run.answer.probability);
      assert(p.numerator === '4' && p.denominator === '1', `キーボード入力 ${JSON.stringify(p)}`);
      await page.keyboard.press('Enter');
      assert(await page.locator('.fpad').count() === 0, 'Enterでパネルを閉じる');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.feedback--error');
      const text = await page.locator('.feedback--error').textContent();
      assert(text.includes('分母と分子が逆'), `逆の指摘 ${text}`);
      assert((await page.evaluate(() => window.__patternBuilder.run.step.errorTypes)).includes('probability-reversed'), '誤りの種類を記録');
      // 分母0は答え合わせできない（誤答に数えない）
      await enterFraction(page, 1, 0);
      assert(await page.locator('[data-action="check"]').isDisabled(), '分母0では答え合わせ不可');
      assert((await page.locator('.play-actions__reason').textContent()).includes('分母に0'), '理由を表示');
      await enterFraction(page, 1, 4);
      await page.locator('[data-action="check"]').click();
      await page.waitForSelector('[data-action="explain"]');
    });
    await startQuestions(page, ['prob-tree-012']);
    await page.waitForFunction(() => window.__patternBuilder.run?.question.id === 'prob-tree-012');
    await check('[1024x768] prob-tree-012：条件に合う場合が0通り → 何も選ばずに正解、確率0を整数で答える', async () => {
      await autoSolveStep(page); // つくる
      assert((await getRunState(page)).stepType === 'select-outcomes', 'さがす');
      await page.locator('[data-action="check"]').click();
      await page.waitForSelector('.action--next:not([disabled])');
      await page.locator('[data-action="next-step"]').click();
      await autoSolveStep(page); // すべての場合 6
      // 条件に合う場合：0 を入力（未入力とは区別）
      assert(await page.locator('[data-action="check"]').count() === 0 || await page.locator('.panel').count() === 1, 'テンキーが開いている');
      await page.keyboard.press('0');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.action--next:not([disabled])');
      await page.locator('[data-action="next-step"]').click();
      // 整数モードで0
      await page.locator('[data-fraction-mode="integer"]').click();
      await page.locator('.fpad .numpad__key[data-key="0"]').click();
      await page.locator('.panel [data-panel-action="close"]').click();
      await page.locator('[data-action="check"]').click();
      await page.waitForSelector('[data-action="explain"]');
      await page.locator('[data-action="explain"]').click();
      await page.waitForSelector('.explain__answer-value');
      assert((await page.locator('.explain__answer-value').textContent()).trim() === '0', '解説では整数の0');
    });
    await page.context().close();
  }

  /** 反対の場合（余事象）：反対の条件を選ぶ → オレンジ色で選ぶ → 反対の場合の確率 → 1から引く */
  async function scenarioComplement(browser, viewport, tag) {
    const page = await newPage(browser, viewport);
    await startQuestions(page, ['prob-tree-011']);
    await page.waitForSelector('.play');
    await check(`[${tag}] prob-tree-011：反対の場合を使って 1 − 1/8 ＝ 7/8 を求める`, async () => {
      await autoSolveStep(page); // つくる
      assert((await getRunState(page)).stepType === 'choose-complement-condition', '反対の条件を選ぶ');
      assert(await phase(page) === 'search', 'さがす');
      assert((await page.locator('.phase-badge__tag').textContent()) === '反対の場合', '反対の場合のラベル');
      // まちがった選択肢 → 指摘
      const answer = await page.evaluate(() => window.__patternBuilder.run.question.complementChoiceAnswer);
      const wrong = await page.locator('.choice-card__option').evaluateAll((els, a) => els.map((e) => e.dataset.choice).find((id) => id !== a), answer);
      await page.locator(`[data-choice="${wrong}"]`).click();
      await page.locator('[data-action="check"]').click();
      await page.waitForSelector('.feedback--error');
      await page.locator(`[data-choice="${answer}"]`).click();
      await page.locator('[data-action="check"]').click();
      await page.waitForSelector('.action--next:not([disabled])');
      await page.locator('[data-action="next-step"]').click();
      // 反対の場合を選ぶ（オレンジ色）
      assert(await page.locator('.play-work.is-complement').count() === 1, '反対の場合はオレンジ色');
      const color = await page.locator('.play-work').evaluate((el) => getComputedStyle(el).getPropertyValue('--color-selected').trim());
      assert(color.toUpperCase() === '#EA580C', `選択の色 ${color}`);
      await autoSolveStep(page); // 反対の場合を選ぶ
      await autoSolveStep(page); // すべての場合
      await autoSolveStep(page); // 反対の場合の数
      assert((await getRunState(page)).stepType === 'calculate-probability', '反対の場合の確率');
      await enterFraction(page, 1, 8);
      await page.locator('[data-action="check"]').click();
      await page.waitForSelector('.action--next:not([disabled])');
      await page.locator('[data-action="next-step"]').click();
      // 1から引く：反対の場合の確率をそのまま答えると指摘
      assert((await page.locator('.prob-card__ref-line').textContent()).includes('反対の場合の確率'), '反対の場合の確率を表示');
      await enterFraction(page, 1, 8);
      await page.locator('[data-action="check"]').click();
      await page.waitForSelector('.feedback--error');
      assert((await page.locator('.feedback--error').textContent()).includes('1 − 反対の場合の確率'), '1から引くように指摘');
      assert((await page.evaluate(() => window.__patternBuilder.run.step.errorTypes)).includes('complement-not-subtracted'), '誤りの種類');
      await enterFraction(page, 7, 8);
      await page.locator('[data-action="check"]').click();
      await page.waitForSelector('[data-action="explain"]');
      await page.screenshot({ path: path.join(shotDir, `prob-complement-${tag}.png`) });
      await page.locator('[data-action="explain"]').click();
      await page.waitForSelector('.explain__prob');
      const block = await page.locator('.explain__prob').textContent();
      assert(block.includes('求めたい確率 ＝ 1 − 反対の場合の確率'), '余事象の式');
      assert(await page.locator('.outcome-chip.is-complement').count() === 1, '反対の場合を区別して表示');
      await page.screenshot({ path: path.join(shotDir, `prob-complement-explain-${tag}.png`) });
    });
    await page.context().close();
  }

  /** 設定画面：学習内容（中2・すべて）と、確率のセッション */
  async function scenarioLearningContentSetup(browser) {
    const page = await newPage(browser, { width: 390, height: 844 });
    await check('[390x844] 設定画面：学習内容の選択（小6は非表示・中2は確率が初期値）と確率のトレーニング', async () => {
      await page.locator('[data-action="training"]').click();
      await page.waitForSelector('.setup');
      assert(await page.locator('[data-group="learningContent"]').count() === 0, '小6は学習内容を表示しない');
      await page.locator('[data-group="grade"][data-value="junior2"]').click();
      const labels = await page.locator('.setup__label').allTextContents();
      assert(labels.join(',') === '問題数,学習コース,学習内容,出題形式,難易度,出題カテゴリ', `並び順 ${labels}`);
      assert(await page.locator('[data-group="learningContent"][data-value="probability"]').getAttribute('aria-pressed') === 'true', '中2は確率が初期値');
      assert((await page.locator('[aria-labelledby="setup-grade"] .setup__note').first().textContent()).includes('確率'), '中2の説明');
      const cats = await page.locator('[data-group="category"]').evaluateAll((els) => els.map((e) => e.dataset.value));
      assert(['coin', 'dice', 'ball', 'lottery', 'janken', 'roulette'].every((c) => cats.includes(c)) && !cats.includes('match'), `確率のカテゴリ ${cats}`);
      assert(await page.locator('[data-action="include-comparison"]').count() === 0, '確率では比較問題のチェックを表示しない');
      await page.screenshot({ path: path.join(shotDir, 'setup-probability-390x844.png'), fullPage: true });
      await page.locator('[data-group="grade"][data-value="all"]').click();
      assert(await page.locator('[data-group="learningContent"][data-value="mix"]').getAttribute('aria-pressed') === 'true', 'すべてはミックスが初期値');
      await page.locator('[data-group="grade"][data-value="junior2"]').click();
      await page.locator('[data-action="start"]').click();
      await page.waitForSelector('.play');
      const contents = await page.evaluate(() => window.__patternBuilder.app.session.questions.map((q) => q.learningContent));
      assert(contents.every((c) => c === 'probability'), `確率の問題だけ ${contents}`);
    });
    await page.context().close();
  }

  /** 玉の問題：番号付きのラベルと袋の図 */
  async function scenarioBallFigure(browser) {
    const page = await newPage(browser, { width: 844, height: 390 });
    await startQuestions(page, ['prob-tree-006']);
    await page.waitForSelector('.play');
    await check('[844x390] prob-tree-006：袋の図と赤①・赤②のラベル、戻さない取り出し方', async () => {
      const balls = await page.locator('.qcard .exp__ball').allTextContents();
      assert(balls.join(',') === '赤①,赤②,白①,白②', `袋の図 ${balls}`);
      await autoSolveStep(page, { next: false });
      const labels = await page.locator('.tree-node__label').allTextContents();
      assert(labels.includes('赤①') && labels.includes('赤②'), 'ラベル');
      await page.screenshot({ path: path.join(shotDir, 'prob-ball-844x390.png') });
    });
    await startQuestions(page, ['prob-table-008']);
    await page.waitForFunction(() => window.__patternBuilder.run?.question.id === 'prob-table-008');
    await check('[844x390] prob-table-008：等しい大きさの区画のルーレットの図と、赤①・赤②・青①の行・列', async () => {
      assert(await page.locator('.qcard .exp__wheel path[fill]').count() === 3, '3区画');
      const labels = await page.locator('.qcard .exp__wheel-label').allTextContents();
      assert(labels.join(',') === '赤①,赤②,青①', `区画のラベル ${labels}`);
      const heads = await page.locator('.ptable__head--row').allTextContents();
      assert(heads.join(',') === '赤①,赤②,青①', `行の見出し ${heads}`);
      await page.screenshot({ path: path.join(shotDir, 'prob-roulette-844x390.png') });
    });
    await page.context().close();
  }

  /** 分数の入力パネル：小さい画面（縦・横）で画面内に収まり、向きを変えても入力が残る */
  async function scenarioFractionResponsive(browser) {
    for (const [width, height] of [[320, 568], [360, 740], [568, 320], [667, 375], [932, 430], [768, 1024], [1366, 768]]) {
      const tag = `${width}x${height}`;
      const page = await newPage(browser, { width, height });
      await startQuestions(page, ['prob-table-009']);
      await page.waitForSelector('.play');
      await check(`[${tag}] 分数の入力パネル：分子・分母・テンキー・決定が画面内、横にはみ出さない`, async () => {
        while ((await getRunState(page)).stepType !== 'calculate-probability') await autoSolveStep(page);
        await page.waitForSelector('.fpad');
        for (const sel of ['[data-fraction-field="numerator"]', '[data-fraction-field="denominator"]', '[data-fraction-mode="integer"]',
          '.fpad .numpad__key[data-key="1"]', '.fpad .numpad__key[data-key="BS"]', '.panel [data-panel-action="close"]']) {
          await assertInViewport(page, sel, `${tag} ${sel}`);
        }
        await assertNoHorizontalOverflow(page, `${tag} fraction`);
        if (height > width && width < 600) {
          const work = await page.locator('.play-work').boundingBox();
          assert(Math.abs(work.height - height * 0.44) < 4, `${tag}: 作業エリアの高さ ${work.height}`);
        }
        // 15/36 を入力してから画面の向きを変えても、入力内容は残る
        await page.locator('.fpad .numpad__key[data-key="1"]').click();
        await page.locator('.fpad .numpad__key[data-key="5"]').click();
        await page.locator('[data-fraction-field="denominator"]').click();
        await page.locator('.fpad .numpad__key[data-key="3"]').click();
        await page.locator('.fpad .numpad__key[data-key="6"]').click();
        await page.screenshot({ path: path.join(shotDir, `prob-pad-${tag}.png`) });
        await page.setViewportSize({ width: height, height: width });
        await page.waitForTimeout(150);
        const p = await page.evaluate(() => window.__patternBuilder.run.answer.probability);
        assert(p.numerator === '15' && p.denominator === '36', `向きを変えても残る ${JSON.stringify(p)}`);
        assert((await page.locator('[data-fraction-field="numerator"] .fpad__value').textContent()) === '15', '表示も残る');
        await assertInViewport(page, '.panel [data-panel-action="close"]', `${tag} 回転後の決定`);
      });
      await page.context().close();
    }
  }

  return {
    scenarioFractionResponsive,
    scenarioProbabilityPhone, scenarioProbabilityInputs, scenarioComplement, scenarioLearningContentSetup, scenarioBallFigure,
  };
}
