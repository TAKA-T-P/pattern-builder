/**
 * ブラウザでの動作確認（画面遷移・基本操作・レスポンシブ表示）。
 *   npm run test:e2e
 * playwright-core（devDependencies）でインストール済みの Chrome / Edge を操作する。
 * 起動に失敗する環境では、Chrome をリモートデバッグポート付きで起動して接続する。
 * 環境変数 PB_CDP=http://127.0.0.1:9222 で既存のブラウザに接続することもできる。
 *
 * 画面の操作はすべてクリック／タップで行う。?test フックは、特定の問題の開始と
 * 正解を計算するための状態の読み取りにだけ使う（レスポンシブ確認の表示用データ作成を除く）。
 */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { probabilityScenarios } from './probability.part.mjs';
import { lessonScenarios } from './lessons.part.mjs';
import { recordsScenarios } from './records.part.mjs';
import { soundScenarios } from './sound.part.mjs';
import { developerScenarios } from './developer.part.mjs';
import { rankScenarios } from './rank.part.mjs';
import { questScenarios } from './quest.part.mjs';
import { collectionScenarios } from './monster-collection.part.mjs';
import { endingScenarios } from './ending.part.mjs';
import { labScenarios } from './probability-lab.part.mjs';
import { advancedScenarios } from './advanced-pc.part.mjs';
import { examScenarios } from './exam-challenge.part.mjs';
import { openTitleMode, revealTitleMode } from './title-menu.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const shotDir = path.join(root, 'tests', 'e2e', 'screenshots');
fs.mkdirSync(shotDir, { recursive: true });
const PORT = Number(process.env.PB_PORT ?? 8766);
const BASE = `http://localhost:${PORT}/pattern-builder/`;

const results = [];
const consoleErrors = [];
const children = [];

async function waitForHttp(url, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`timeout: ${url}`);
}

async function startServer() {
  const proc = spawn(process.execPath, ['tools/dev-server.js', String(PORT)], { cwd: root, stdio: 'ignore' });
  children.push(proc);
  await waitForHttp(BASE);
}

function findChrome() {
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  return candidates.find((p) => fs.existsSync(p));
}

async function getBrowser() {
  if (process.env.PB_CDP) return chromium.connectOverCDP(process.env.PB_CDP);
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel });
    } catch { /* 次を試す */ }
  }
  const exe = findChrome();
  if (!exe) throw new Error('Chrome / Edge が見つかりません');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-e2e-'));
  const port = 9339;
  const proc = spawn(exe, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  children.push(proc);
  await waitForHttp(`http://127.0.0.1:${port}/json/version`);
  return chromium.connectOverCDP(`http://127.0.0.1:${port}`);
}

async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✔ ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.log(`  ✖ ${name}\n      ${String(error.message).split('\n')[0]}`);
  }
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

async function newPage(browser, viewport, { touch = true } = {}) {
  const context = await browser.newContext({ viewport, hasTouch: touch, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`${viewport.width}x${viewport.height}: ${m.text()}`); });
  page.on('pageerror', (e) => consoleErrors.push(`${viewport.width}x${viewport.height}: PAGEERROR ${e.message}`));
  await page.goto(`${BASE}?test`);
  await page.waitForSelector('.title');
  await chooseFirstGrade(page);
  return page;
}

/**
 * 初回起動の「あなたは何年生？」が出ていたら、選択済みとして保存して開き直す（初期値の小学6年生以上のまま）。
 * ボタンを押すと効果音・AudioContext が動くので、押さずに保存データだけ変える
 */
async function chooseFirstGrade(page) {
  if (!await page.locator('[data-grade-choice]').count()) return;
  await page.evaluate(() => window.__patternBuilder.store.update((d) => { d.settings.gradeConfirmed = true; }));
  await page.reload();
  await page.waitForSelector('.title');
}

const startQuestions = (page, ids) => page.evaluate((x) => window.__patternBuilder.startQuestions(x), ids);
const getRunState = (page) => page.evaluate(() => {
  const { run, play } = window.__patternBuilder;
  return {
    questionId: run.question.id,
    question: run.question,
    stepType: run.step.type,
    status: run.step.status,
    incorrectCount: run.step.incorrectCount,
    tree: run.answer.tree,
    table: run.answer.table,
    model: run.model ?? null,
    ui: { activeParentId: play.ui.activeParentId, activeNodeId: play.ui.activeNodeId, activeCellKey: play.ui.activeCellKey },
    isComplete: run.isComplete,
  };
});

async function waitReady(page) {
  // 正解演出が終わり「次へ」が押せるまで待つ
  await page.waitForSelector('.action--next:not([disabled])');
}

function pathOf(tree, id) {
  const path = [];
  let cur = tree.nodes[id];
  while (cur && cur.id !== 'root') {
    path.unshift(cur.itemId);
    cur = tree.nodes[cur.parentId];
  }
  return path;
}

function neededChildren(question, prefix) {
  const set = [];
  for (const o of question.correctOutcomes) {
    if (prefix.every((v, i) => o[i] === v) && o.length > prefix.length && !set.includes(o[prefix.length])) set.push(o[prefix.length]);
  }
  return set;
}

function dfs(tree) {
  const order = [];
  const walk = (id) => { order.push(id); for (const c of tree.nodes[id].children) walk(c); };
  walk('root');
  return order;
}

/** 自由作成型：「＋」と選択パネルだけで正しい樹形図を作る */
async function buildTreeByTaps(page, { useNextButton = false } = {}) {
  for (let guard = 0; guard < 80; guard += 1) {
    const st = await getRunState(page);
    const { tree, question } = st;
    const parentId = dfs(tree).find((id) => {
      const n = tree.nodes[id];
      if (n.depth >= tree.maxDepth || n.children.length > 0) return false;
      return id === 'root' || n.itemId !== null;
    });
    if (!parentId) {
      // 作り終えたらパネルを閉じる（開いている間は答え合わせボタンが隠れる）
      const close = page.locator('.panel [data-panel-action="close"]');
      if (await close.count()) await close.click();
      return;
    }
    if (!(useNextButton && st.ui.activeParentId === parentId)) {
      await page.locator(`[data-action="plus"][data-id="${parentId}"]`).click();
    }
    for (const itemId of neededChildren(question, pathOf(tree, parentId))) {
      await page.locator(`.panel [data-choice="${itemId}"]`).click();
    }
    if (useNextButton) {
      const next = page.locator('[data-panel-action="next-plus"]');
      if (await next.count()) {
        // 「閉じる」は「次の「＋」へ」の左隣
        const order = await page.locator('.panel__actions button').evaluateAll((els) => els.map((e) => e.dataset.panelAction));
        assert(order.indexOf('close') === order.indexOf('next-plus') - 1, `ボタンの順 ${order}`);
        await next.click();
      }
    }
  }
  throw new Error('樹形図の作成が終わりません');
}

/** 設定画面の問題数のスライダーを動かす（指で動かしたときと同じ input イベントを出す） */
async function setQuestionCount(page, n) {
  await page.locator('[data-action="question-count"]').evaluate((el, v) => {
    el.value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, n);
}

/** 「かぞえる」でまちがえてから正しい数を入れる（まちがえると入力は消える） */
async function wrongThenCount(page, wrong, right) {
  await countStep(page, wrong);
  await page.waitForSelector('.feedback--error');
  if (await page.locator('.play-actions .panel .numpad').count() === 0) await page.locator('[data-action="count-open"]').click();
  await countStep(page, right);
  await page.waitForSelector('.feedback--success');
}

async function countStep(page, value) {
  for (const ch of String(value)) await page.locator(`.numpad__key[data-key="${ch}"]`).click();
  // テンキーは画面下のパネル。閉じると「答え合わせ」が出る
  await page.locator('.panel [data-panel-action="close"]').click();
  await page.locator('[data-action="check"]').click();
}

async function assertNoHorizontalOverflow(page, label) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert(overflow <= 1, `${label}: ページが横にはみ出しています（${overflow}px）`);
}

async function assertInViewport(page, selector, label) {
  const box = await page.locator(selector).first().boundingBox();
  const vp = page.viewportSize();
  assert(box, `${label}: ${selector} が見つかりません`);
  assert(box.y >= 0 && box.y + box.height <= vp.height + 1 && box.x >= 0 && box.x + box.width <= vp.width + 1,
    `${label}: ${selector} が画面外です (${JSON.stringify(box)})`);
}

async function assertTreeNodesDoNotOverlap(page) {
  const boxes = await page.locator('.tree-node .tree-node__box').evaluateAll((els) => els.map((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  }));
  for (let i = 0; i < boxes.length; i += 1) {
    const a = boxes[i];
    assert(a.w >= 44 && a.h >= 44, `ノードのタップ領域が小さい (${a.w}x${a.h})`);
    for (let j = i + 1; j < boxes.length; j += 1) {
      const b = boxes[j];
      const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      assert(!overlap, 'ノードが重なっています');
    }
  }
  const plus = await page.locator('.tree-plus__hit').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
  assert(plus.every((w) => w >= 44), '＋ボタンのタップ領域が44px未満です');
}

// ---------------------------------------------------------------- シナリオ
async function scenarioTitleSetupHelp(browser) {
  const page = await newPage(browser, { width: 1024, height: 768 });
  await check('タイトル：トレーニング・あそびかたのみ表示、バージョン表記', async () => {
    const buttons = await page.locator('.title button').allTextContents();
    assert(buttons.length === 15, `ボタン数（学習コース2つ・学ぶ・チャレンジ・その中の7つのモード・学習記録・あそびかた・設定・効果音） ${buttons.length}`);
    // 学習コース：初期値は小学6年生以上（副題「場合の数」・「もとめる！」なし）
    assert(await page.locator('[data-course="elementary6"]').getAttribute('aria-pressed') === 'true', '初期は小学6年生以上');
    assert((await page.locator('.title__subtitle').textContent()) === '～ 場合の数 ～', '小6以上の副題');
    assert((await page.locator('.title__catch-word').allTextContents()).join(',') === 'つくる！,さがす！,かぞえる！', '小6以上は3つ');
    const bodyBg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const elementaryBg = await bodyBg();
    await page.locator('[data-course="junior2"]').click();
    assert((await page.locator('.title__subtitle').textContent()) === '～ 場合の数と確率 ～', '中2以上の副題');
    assert((await page.locator('.title__catch-word').allTextContents()).join(',') === 'つくる！,さがす！,かぞえる！,もとめる！', '中2以上は4つ');
    assert(await bodyBg() === 'rgb(224, 242, 254)', `中2以上の背景は薄い水色 ${await bodyBg()}`);
    await page.screenshot({ path: path.join(shotDir, 'title-junior2-1024x768.png') });
    await openTitleMode(page, 'training');
    await page.waitForSelector('.setup');
    assert(await bodyBg() === 'rgb(224, 242, 254)', '中2以上の設定画面も薄い水色');
    await page.locator('[data-action="back"]').first().click();
    await page.waitForSelector('.title');
    await page.locator('[data-course="elementary6"]').click();
    assert(await bodyBg() === elementaryBg && elementaryBg !== 'rgb(224, 242, 254)', `小6以上で元の背景に戻る ${await bodyBg()}`);
    assert((await page.locator('.title__footer').textContent()).includes('©2026 T.TAKEMOTO / KEC Glows'), 'クレジット');
    assert((await page.locator('.title__footer').textContent()).includes('Ver. 0.9.1'), 'バージョン');
  });
  await check('タイトル：「学ぶ」「チャレンジ」の2つのボタン（同じ行）。押すとモードのカードが開き、もう一度押すと閉じる', async () => {
    await page.reload();
    await page.waitForSelector('.title');
    const learn = page.locator('[data-action="modes-learn"]');
    const challenge = page.locator('[data-action="modes-challenge"]');
    const [a, b] = [await learn.boundingBox(), await challenge.boundingBox()];
    assert(Math.abs(a.y - b.y) < 1 && a.x < b.x, `同じ行に横並び ${JSON.stringify([a, b])}`);
    assert((await learn.textContent()).includes('学ぶ') && (await challenge.textContent()).includes('チャレンジ'), '文言');
    const visibleCards = () => page.locator('.title__mode-panel .menu-card').evaluateAll((els) => els.filter((e) => e.offsetParent).map((e) => e.dataset.action));
    assert((await visibleCards()).length === 0, '最初はどちらも閉じている');
    assert(await learn.getAttribute('aria-expanded') === 'false', 'aria-expanded=false');
    await learn.click();
    assert((await visibleCards()).join(',') === 'lessons,training,lab,advanced', `学ぶ：${await visibleCards()}`);
    assert(await learn.getAttribute('aria-expanded') === 'true', 'aria-expanded=true');
    await page.screenshot({ path: path.join(shotDir, 'title-learn-1024x768.png') });
    await challenge.click();
    assert((await visibleCards()).join(',') === 'quest,rank,challenge', `チャレンジ：${await visibleCards()}`);
    await page.screenshot({ path: path.join(shotDir, 'title-challenge-1024x768.png') });
    await challenge.click();
    assert((await visibleCards()).length === 0, 'もう一度押すと閉じる');
    // モードから戻ると、開いていたほうが開いたまま
    await openTitleMode(page, 'rank');
    await page.waitForSelector('.rank-setup');
    await page.locator('[data-action="back"]').first().click();
    await page.waitForSelector('.title');
    assert((await visibleCards()).join(',') === 'quest,rank,challenge', `戻っても「チャレンジ」が開いている ${await visibleCards()}`);
    await challenge.click();
  });
  await check('あそびかた：項目の一覧（11項目）から選び、項目ごとのページ（前へ・次へ・項目一覧へ・閉じる・ページ番号）', async () => {
    await page.locator('[data-action="help"]').click();
    await page.waitForSelector('.modal--help');
    const topics = await page.locator('[data-help-topic]').evaluateAll((els) => els.map((e) => e.dataset.helpTopic));
    assert(topics.join(',') === 'basics,operate,counting,probability,quest,rank,challenge,lab,theme,advanced,records', `項目の並び ${topics}`);
    assert(await page.locator('.help__page-number').count() === 0, 'メニューにはページ番号がない');
    await page.locator('[data-help-topic="basics"]').click();
    assert((await page.locator('.help__page-number').textContent()).trim() === '1 / 3', 'はじめに：1 / 3');
    assert(await page.locator('[data-action="prev"]').isDisabled(), '1ページ目で前へは無効');
    await page.locator('[data-action="next"]').click();
    assert((await page.locator('.modal--help').textContent()).includes('学習内容'), '2ページ目：学習コース・学習内容・カテゴリ');
    await page.locator('[data-action="next"]').click();
    assert((await page.locator('.help__page-number').textContent()).trim() === '3 / 3', '3 / 3');
    assert(await page.locator('[data-action="next"]').count() === 0, '最後のページは次への代わりに項目一覧へ');
    await page.locator('[data-action="help-menu-end"]').click();
    await page.locator('[data-help-topic="probability"]').click();
    assert((await page.locator('.help__page-number').textContent()).trim() === '1 / 5', '確率：5ページ');
    for (let i = 0; i < 3; i += 1) await page.locator('[data-action="next"]').click();
    assert((await page.locator('.modal--help').textContent()).includes('赤①'), '確率の4ページ目：同じ色の玉を区別するページ');
    await page.locator('[data-action="help-menu"]').click();
    let total = 0;
    for (const id of topics) {
      await page.locator(`[data-help-topic="${id}"]`).click();
      total += Number((await page.locator('.help__page-number').textContent()).trim().split('/')[1]);
      await page.locator('[data-action="help-menu"]').click();
    }
    assert(total === 43, `全項目で43ページ ${total}`);
    await page.locator('[data-help-topic="records"]').click();
    assert((await page.locator('.modal--help').textContent()).includes('学習記録'), '学習記録の見方');
    await page.screenshot({ path: path.join(shotDir, 'help-1024x768.png') });
    await page.locator('[data-action="close-help"]').click();
    assert(await page.locator('.modal').count() === 0, '閉じる');
  });
  await check('設定：初期値（小6・ミックス・全カテゴリ・入門・5問）、カテゴリの複数選択・すべて選択／解除', async () => {
    await openTitleMode(page, 'training');
    await page.waitForSelector('.setup');
    assert(!(await page.locator('.setup').textContent()).includes('null'), '小6以上の設定画面に「null」を表示しない');
    const pressed = await page.locator('.option[aria-pressed="true"]').evaluateAll((els) => els.map((e) => `${e.dataset.group}=${e.dataset.value}`));
    assert(pressed.join(',') === 'mode=mix,difficulty=1,category=permutation,category=number,category=people,category=menu,category=combination,category=match', pressed.join(','));
    // 並び順：開始ボタン（ヘッダーのすぐ下）→ 問題数 → 学習コース → 出題形式 → 難易度 → 出題カテゴリ
    const order = await page.locator('.setup__label').evaluateAll((els) => els.map((e) => e.textContent));
    assert(order.join(',') === '問題数,出題形式,難易度,出題カテゴリ', `並び順（学習コースはタイトル画面で選ぶ） ${order.join(',')}`);
    const top = await page.evaluate(() => {
      const bar = document.querySelector('.topbar').getBoundingClientRect();
      const start = document.querySelector('[data-action="start"]').getBoundingClientRect();
      const count = document.querySelector('[aria-labelledby="setup-count"]').getBoundingClientRect();
      return { gap: start.top - bar.bottom, aboveCount: start.bottom <= count.top };
    });
    assert(top.gap >= 0 && top.gap < 16 && top.aboveCount, `開始ボタンはヘッダーのすぐ下 ${JSON.stringify(top)}`);
    // 問題数はスライダー（1〜10問、初期値5問）
    const slider = page.locator('[data-action="question-count"]');
    assert((await slider.getAttribute('min')) === '1' && (await slider.getAttribute('max')) === '10', 'スライダーの範囲');
    assert((await slider.inputValue()) === '5' && (await page.locator('[data-count-value]').textContent()) === '5問', '初期値5問');
    // スライダーの右端をタップすると10問、左端で1問
    const box = await slider.boundingBox();
    await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2);
    assert((await slider.inputValue()) === '10', `右端で10問 ${await slider.inputValue()}`);
    assert((await page.locator('[data-action="start"]').textContent()).includes('10問'), '開始ボタンに反映');
    await page.mouse.click(box.x + 4, box.y + box.height / 2);
    assert((await slider.inputValue()) === '1', '左端で1問');
    await setQuestionCount(page, 7);
    assert((await page.locator('[data-count-value]').textContent()) === '7問', '7問');
    assert((await page.locator('[data-action="start"]').textContent()).includes('7問'), '開始ボタンに7問');
    await setQuestionCount(page, 5);
    const note = (id) => page.locator(`[aria-labelledby="${id}"] .setup__note`).textContent();
    assert((await note('setup-category')) === '6/6カテゴリ', 'カテゴリ数');
    assert((await page.locator('[aria-labelledby="setup-count"] .setup__available').textContent()).includes('10問以上'), '出題可能数（自動生成）');
    // 見出しの右に説明、ボタンはアイコンと項目名の1行
    const sameRow = async (sel) => {
      const l = await page.locator(`${sel} .setup__label`).boundingBox();
      const n = await page.locator(`${sel} .setup__note`).boundingBox();
      return n.x > l.x + l.width && Math.abs((n.y + n.height / 2) - (l.y + l.height / 2)) < 10;
    };
    for (const id of ['setup-mode', 'setup-category', 'setup-difficulty', 'setup-count']) {
      assert(await sameRow(`[aria-labelledby="${id}"]`), `${id}: 説明が見出しの右にない`);
    }
    const one = await page.locator('[data-group="category"][data-value="combination"]').evaluate((el) => {
      const [i, t] = [el.querySelector('.option__icon'), el.querySelector('.option__title')].map((x) => x.getBoundingClientRect());
      return Math.abs((i.top + i.height / 2) - (t.top + t.height / 2)) < 6 && i.right <= t.left + 1;
    });
    assert(one, 'アイコンと項目名が横並びでない');
    // 比較問題のチェックボックス（人の並び方・役割 と 組み合わせ方 が選ばれているとき）
    assert(await page.locator('[data-action="include-comparison"]').isChecked(), '比較問題は初期値 ON');
    await page.locator('[data-action="categories-none"]').click();
    assert((await note('setup-category')) === '0/6カテゴリ', 'すべて解除');
    assert(await page.locator('[data-action="start"]').isDisabled(), 'カテゴリなしでは開始できない');
    assert(await page.locator('[data-action="include-comparison"]').count() === 0, '比較問題の欄は出ない');
    await page.locator('[data-group="category"][data-value="people"]').click();
    await page.locator('[data-group="category"][data-value="combination"]').click();
    assert((await note('setup-category')) === '2/6カテゴリ', '複数選択');
    assert(await page.locator('[data-action="include-comparison"]').count() === 1, '比較問題の欄が出る');
    assert(!(await page.locator('[data-action="start"]').isDisabled()), '開始できる');
    await page.locator('[data-group="category"][data-value="people"]').click();
    assert(await page.locator('[data-action="include-comparison"]').count() === 0, '片方だけでは出ない');
    await page.locator('[data-action="categories-all"]').click();
    assert((await note('setup-category')) === '6/6カテゴリ', 'すべて選択');
    // 中学2年生：コイン・サイコロが加わる。学習コースを変えるとすべて選択に戻る
    await page.locator('[data-group="category"][data-value="menu"]').click();
    // 学習コースはタイトル画面で選ぶ
    await page.locator('[data-action="back"]').click();
    await page.locator('[data-course="junior2"]').click();
    await openTitleMode(page, 'training');
    await page.waitForSelector('.setup');
    // 中2は学習内容「確率」が初期値。★の確率は11カテゴリ（試合の組み合わせは確率の対象外、反対の場合は★★から）
    assert((await note('setup-category')) === '11/11カテゴリ', `中2の確率は11カテゴリ・すべて選択 ${await note('setup-category')}`);
    // 作れる問題が少ないカテゴリ（じゃんけん・表・★：6問）は出題可能数で問題数を制限する
    await page.locator('[data-group="mode"][data-value="table"]').click();
    await page.locator('[data-action="categories-none"]').click();
    await page.locator('[data-group="category"][data-value="janken"]').click();
    assert((await page.locator('[aria-labelledby="setup-count"] .setup__available').textContent()).includes('6問'), 'じゃんけん★は6問');
    assert((await page.locator('[data-action="question-count"]').getAttribute('max')) === '6', 'スライダーの上限は6問');
    assert((await page.locator('[data-action="start"]').textContent()).includes('5問'), '選んだ5問のまま');
    await page.screenshot({ path: path.join(shotDir, 'setup-1024x768.png'), fullPage: true });
    // 開始ボタンはヘッダーと一緒に画面の上に固定（下までスクロールしても見える）
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await assertInViewport(page, '[data-action="start"]', '1024x768 開始ボタン');
  });
  await check('設定から開始（選んだ学年・カテゴリ・難易度で出題）→ 中断確認（続ける／中断してもどる）→ もう一度で設定を保持', async () => {
    await page.locator('[data-action="back"]').click();
    await page.locator('[data-course="elementary6"]').click();
    await openTitleMode(page, 'training');
    await page.waitForSelector('.setup');
    await page.locator('[data-group="mode"][data-value="tree"]').click();
    await page.locator('[data-action="categories-none"]').click();
    await page.locator('[data-group="category"][data-value="number"]').click();
    await page.locator('[data-group="difficulty"][data-value="2"]').click();
    await setQuestionCount(page, 3);
    await page.locator('[data-action="start"]').click();
    await page.waitForSelector('.play');
    const qs = await page.evaluate(() => window.__patternBuilder.app.session.questions.map((q) => ({
      type: q.type, d: q.difficulty, g: q.categoryGroup, grade: q.grade,
    })));
    assert(qs.length === 3, `問題数 ${qs.length}`);
    assert(qs.every((q) => q.type === 'tree' && q.d === 2 && q.g === 'number' && q.grade.includes('elementary6')), JSON.stringify(qs));
    assert((await page.locator('.play-header__count').textContent()).includes('/ 3問'), '問題数');
    await page.locator('[data-action="quit"]').click();
    await page.waitForSelector('.modal--confirm');
    await page.locator('.modal [data-action="cancel"]').click();
    assert(await page.locator('.play').count() === 1, '続けるとプレイ画面のまま');
    await page.locator('[data-action="quit"]').click();
    await page.locator('.modal [data-action="ok"]').click();
    await page.waitForSelector('.title');
    await openTitleMode(page, 'training');
    await page.waitForSelector('.setup');
    const pressed = await page.locator('.option[aria-pressed="true"]').evaluateAll((els) => els.map((e) => `${e.dataset.group}=${e.dataset.value}`));
    assert(pressed.join(',') === 'mode=tree,difficulty=2,category=number', `直前の設定を保持 ${pressed.join(',')}`);
    assert((await page.locator('[data-action="question-count"]').inputValue()) === '3', '問題数も保持');
  });
  await page.context().close();
}

async function scenarioTreeFill(browser) {
  const page = await newPage(browser, { width: 768, height: 1024 });
  await startQuestions(page, ['tree-001', 'tree-002']);
  await page.waitForSelector('.play');
  await check('★空欄補充：空欄が残っていると答え合わせできない', async () => {
    assert(await page.locator('[data-action="check"]').isDisabled(), '答え合わせが無効');
    assert((await page.locator('.play-actions__reason').textContent()).includes('4個'), '残り空欄数の表示');
  });
  await check('★空欄補充：固定ノードは変更できず、空欄を選ぶと自動で次の空欄へ進む', async () => {
    let st = await getRunState(page);
    const fixed = dfs(st.tree).find((id) => id !== 'root' && st.tree.nodes[id].isFixed);
    await page.locator(`.tree-node[data-id="${fixed}"]`).count().then((c) => assert(c === 0, '固定ノードはタップ対象外'));
    const firstBlank = dfs(st.tree).find((id) => id !== 'root' && st.tree.nodes[id].itemId === null);
    await page.locator(`.tree-node[data-id="${firstBlank}"]`).click();
    await page.waitForSelector('.panel');
    // A→? は C だけが選べる（A は使用済み、B は同じ親の下にある）
    assert(await page.locator('.panel [data-choice="A"]').isDisabled(), 'A は選べない');
    assert(await page.locator('.panel [data-choice="B"]').isDisabled(), 'B は選べない');
    await page.locator('.panel [data-choice="C"]').click();
    st = await getRunState(page);
    assert(st.tree.nodes[firstBlank].itemId === 'C', '空欄に反映');
    assert(st.ui.activeNodeId && st.ui.activeNodeId !== firstBlank, '次の空欄を自動選択');
  });
  await check('★空欄補充：模範解答と異なる順序で埋める → 1つ戻す → 正解', async () => {
    // B の下の2つの空欄には、模範解答（A, C）と逆の順序（C, A）で入れる
    let st = await getRunState(page);
    while (st.ui.activeNodeId) {
      const node = st.tree.nodes[st.ui.activeNodeId];
      const parentPath = pathOf(st.tree, node.parentId);
      const siblings = st.tree.nodes[node.parentId].children.map((c) => st.tree.nodes[c].itemId);
      const options = neededChildren(st.question, parentPath).filter((x) => !siblings.includes(x)).reverse();
      await page.locator(`.panel [data-choice="${options[0]}"]`).click();
      st = await getRunState(page);
    }
    await page.locator('[data-action="undo"]').click();
    st = await getRunState(page);
    assert(st.tree && dfs(st.tree).some((id) => id !== 'root' && st.tree.nodes[id].itemId === null), '1つ戻すで空欄に戻る');
    const blank = dfs(st.tree).find((id) => id !== 'root' && st.tree.nodes[id].itemId === null);
    await page.locator(`.tree-node[data-id="${blank}"]`).click();
    const parentPath = pathOf(st.tree, st.tree.nodes[blank].parentId);
    const siblings = st.tree.nodes[st.tree.nodes[blank].parentId].children.map((c) => st.tree.nodes[c].itemId);
    await page.locator(`.panel [data-choice="${neededChildren(st.question, parentPath).find((x) => !siblings.includes(x))}"]`).click();
    await page.locator('[data-action="check"]').click();
    await page.waitForSelector('.feedback--success');
    await page.waitForSelector('.complete-burst');
    await waitReady(page);
  });
  await check('かぞえる：キーボード入力（数字・Backspace・Enter）と未入力時の無効化', async () => {
    await page.locator('[data-action="next-step"]').click();
    await page.waitForSelector('.count-card');
    // テンキーは画面下のパネルに開いた状態で始まり、その間は答え合わせなどのボタンを隠す
    assert(await page.locator('.play-actions .panel .numpad').count() === 1, 'テンキーは画面下');
    assert(await page.locator('[data-action="check"]').count() === 0, 'テンキー表示中は答え合わせを隠す');
    await page.locator('.panel [data-panel-action="close"]').click();
    assert(await page.locator('[data-action="check"]').isDisabled(), '未入力では答え合わせ不可');
    await page.locator('[data-action="count-open"]').click();
    assert(await page.locator('.play-actions .panel .numpad').count() === 1, '「数を入力」で開き直す');
    assert((await page.locator('.phase-badge').textContent()) === 'かぞえる', 'ステップのバッジ（かぞえる）');
    await page.keyboard.press('0');
    await page.keyboard.press('7');
    assert((await page.locator('.numpad__value').textContent()) === '7', '先頭の0を整理');
    assert((await page.locator('.panel [data-panel-action="close"]').textContent()) === '決定', '数を入れると「決定」');
    await page.keyboard.press('Backspace');
    assert((await page.locator('.numpad__value').textContent()) === '?', 'Backspace');
    await page.keyboard.press('5');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.feedback--error');
    assert((await page.locator('.feedback--error').textContent()).includes('大きい'), '方向のヒント');
    await page.locator('.numpad__key[data-key="C"]').click();
    await page.keyboard.press('6');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.feedback--success');
    await waitReady(page);
    assert((await page.locator('[data-action="next-question"]').textContent()).includes('次の問題へ'), '次の問題へ');
    // 正解はポップアップだけで知らせ、右側にはメッセージを出さない（最後のステップは「解説を見る」ボタンだけ）
    const box = await page.locator('.feedback--success').boundingBox();
    assert(box.width <= 1 && box.height <= 1, '正解のメッセージは表示しない（読み上げ用のみ）');
    assert(await page.locator('.feedback:not(.visually-hidden)').count() === 0, '正解のメッセージカードを表示しない');
    assert(await page.locator('[data-action="explain"]').isVisible(), '最後のステップでは「解説を見る」ボタン');
    await page.screenshot({ path: path.join(shotDir, 'correct-last-step-768x1024.png') });
  });
  await check('解説：完成した樹形図とすべての結果を読み取り専用で表示', async () => {
    await page.locator('[data-action="explain"]').click();
    await page.waitForSelector('.explain .tree-svg');
    // 解説の図も拡大・縮小できる
    const figWidth = () => page.locator('.explain .tree-svg').evaluate((e) => e.getBoundingClientRect().width);
    const w100 = await figWidth();
    await page.locator('.modal [data-action="zoom-out"]').click();
    assert(Math.abs((await figWidth()) - w100 * 0.75) < 3, '解説の図を縮小');
    await page.locator('.modal [data-action="zoom-in"]').click();
    await page.locator('.modal [data-action="zoom-in"]').click();
    assert(Math.abs((await figWidth()) - w100 * 1.25) < 3, '解説の図を拡大');
    await page.locator('.modal [data-action="zoom-fit"]').click();
    const fig = await page.locator('.explain__figure').evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight }));
    assert(fig.sw <= fig.cw + 1 && fig.sh <= fig.ch + 1, `解説の図の全体表示 ${JSON.stringify(fig)}`);
    await page.locator('.modal [data-action="zoom-fit"]').click();
    assert(await page.locator('.explain .outcome-chip').count() === 6, '6通りの結果');
    assert(await page.locator('.explain__figure [data-action]').count() === 0, '解説の図は操作できない');
    await page.screenshot({ path: path.join(shotDir, 'explain-768x1024.png') });
    // 横長の画面では、左に図・右に解説文
    for (const [w, hgt] of [[1024, 768], [844, 390]]) {
      await page.setViewportSize({ width: w, height: hgt });
      await page.waitForTimeout(100);
      const fig = await page.locator('.explain__visual').boundingBox();
      const body = await page.locator('.explain__body').boundingBox();
      assert(fig.x + fig.width <= body.x + 1 && Math.abs(fig.y - body.y) < 4, `${w}x${hgt}: 図が左・文が右になっていない`);
      await assertInViewport(page, '.modal--explain .modal__actions .btn', `${w}x${hgt} 解説のとじる`);
      // 倍率ボタン（－・＋・全体）と「とじる」は「解説」の見出しと同じ行。下の操作ボタンの帯はない
      const head = await page.evaluate(() => {
        const box = (sel) => document.querySelector(sel).getBoundingClientRect();
        const title = box('.modal--explain .modal__title');
        const mid = (r) => r.top + r.height / 2;
        return {
          sameRow: ['.modal--explain .modal__head [data-action="zoom-in"]', '.modal--explain .modal__head [data-action="zoom-fit"]', '.modal--explain .modal__head .modal__actions .btn']
            .every((sel) => Math.abs(mid(box(sel)) - mid(title)) < 12),
          footer: document.querySelectorAll('.modal--explain > .modal__actions').length,
          figure: box('.modal--explain .explain__figure').height,
        };
      });
      assert(head.sameRow && head.footer === 0, `${w}x${hgt}: 見出しの行に倍率ボタンととじる ${JSON.stringify(head)}`);
      if (hgt <= 500) assert(head.figure >= hgt * 0.6, `${w}x${hgt}: 図の表示領域 ${head.figure}`);
      await page.screenshot({ path: path.join(shotDir, `explain-${w}x${hgt}.png`) });
    }
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.keyboard.press('Escape');
    await page.locator('[data-action="next-question"]').click();
    await page.waitForSelector('.screen--play[data-question-id="tree-002"]');
    const st = await getRunState(page);
    assert(st.stepType === 'build-tree' && st.incorrectCount === 0, '次の問題で状態が初期化');
    assert(await page.locator('.hint-card').count() === 0 && await page.locator('.feedback').count() === 0, 'ヒント・フィードバックが残らない');
  });
  await page.context().close();
}

async function scenarioTreeFree(browser, viewport, tag) {
  const page = await newPage(browser, viewport);
  await startQuestions(page, ['tree-013']);
  await page.waitForSelector('.play');
  await check(`[${tag}] ★★★ tree-013：ルートのみから24通りの樹形図を作成（次の＋へボタン使用）`, async () => {
    await buildTreeByTaps(page, { useNextButton: true });
    const st = await getRunState(page);
    assert(Object.keys(st.tree.nodes).length === 41, `ノード数 ${Object.keys(st.tree.nodes).length}`);
    await assertTreeNodesDoNotOverlap(page);
    await assertInViewport(page, '[data-action="check"]', tag);
    await assertNoHorizontalOverflow(page, tag);
    await page.screenshot({ path: path.join(shotDir, `tree013-built-${tag}.png`) });
    // 階層の見出しは上部に固定せず、図と一緒にスクロールする
    const vp = page.locator('.work-viewport');
    await vp.evaluate((el) => { el.scrollTop = 0; });
    const y0 = await page.locator('.tree-headers__label').first().evaluate((e) => e.getBoundingClientRect().top);
    await vp.evaluate((el) => { el.scrollTop = 200; });
    const y1 = await page.locator('.tree-headers__label').first().evaluate((e) => e.getBoundingClientRect().top);
    assert(Math.abs((y0 - y1) - 200) < 2, `見出しが図と一緒に動かない (${y0} → ${y1})`);
    await vp.evaluate((el) => { el.scrollTop = 0; });
  });
  await check(`[${tag}] 枝の追加パネル：見出しの文なし・下部に表示・「閉じる」は「次の＋へ」の左・追加先に空欄の枠`, async () => {
    const st = await getRunState(page);
    const a = st.tree.nodes.root.children[0];
    await page.locator(`[data-action="plus"][data-id="${a}"]`).click();
    await page.waitForSelector('.play-actions .panel');
    assert(await page.locator('.panel__title').count() === 0, '見出しの文を表示しない');
    assert(await page.locator('[data-action="check"]').count() === 0 && await page.locator('[data-action="hint"]').count() === 0, '答え合わせ・ヒントを隠す');
    const labels = await page.locator('.panel__actions button').evaluateAll((els) => els.map((e) => e.dataset.panelAction));
    assert(labels[0] === 'close', `「閉じる」が先頭（左）にない ${labels}`);
    // 空欄の枠は、選んだ親の子の最後に表示される
    const ghost = page.locator('.tree-node.is-ghost');
    assert(await ghost.count() === 1, '空欄の枠');
    const lastChild = st.tree.nodes[a].children.at(-1);
    const gy = await ghost.evaluate((e) => e.getBoundingClientRect().top);
    const cy = await page.locator(`.tree-node[data-id="${lastChild}"]`).evaluate((e) => e.getBoundingClientRect().top);
    const gx = await ghost.evaluate((e) => e.getBoundingClientRect().left);
    const cx = await page.locator(`.tree-node[data-id="${lastChild}"]`).evaluate((e) => e.getBoundingClientRect().left);
    assert(gy > cy && Math.abs(gx - cx) < 2, `空欄の枠の位置 (${cx},${cy}) → (${gx},${gy})`);
    await page.screenshot({ path: path.join(shotDir, `tree013-ghost-${tag}.png`) });
    // 枠は解答状態に含めない
    const after = await getRunState(page);
    assert(JSON.stringify(after.tree) === JSON.stringify(st.tree), '解答状態は変わらない');
    await page.locator('.panel [data-panel-action="close"]').click();
    assert(await page.locator('.tree-node.is-ghost').count() === 0, '閉じると枠は消える');
    assert(await page.locator('[data-action="check"]').count() === 1, '閉じると答え合わせが戻る');
  });
  await check(`[${tag}] 誤った枝（同じ人の再使用・途中で終わる枝）→ 不正解の詳細フィードバック／追加してもスクロール位置を維持`, async () => {
    const st = await getRunState(page);
    const d = st.tree.nodes.root.children[3];
    await page.locator('.work-viewport').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await page.locator(`[data-action="plus"][data-id="${d}"]`).click();
    const before = await page.locator('.work-viewport').evaluate((el) => el.scrollTop);
    await page.locator('.panel [data-choice="D"]').click();
    const after = await page.locator('.work-viewport').evaluate((el) => el.scrollTop);
    assert(before > 200 && Math.abs(after - before) < 120, `スクロール位置が戻った (${before} → ${after})`);
    await page.locator('.panel [data-panel-action="close"]').click();
    await page.locator('[data-action="check"]').click();
    await page.waitForSelector('.feedback--error');
    const text = await page.locator('.feedback--error').textContent();
    assert(text.includes('同じ人を2回並べていないか'), text);
    assert(text.includes('のびていない枝が1本'), text);
  });
  await check(`[${tag}] 表示倍率：縮小（50%）したまま枝の追加・ノードの編集ができる／全体表示でも操作できる／100%に戻す`, async () => {
    const vpSel = '.work-viewport';
    const svgWidth = () => page.locator('.tree-svg').evaluate((e) => e.getBoundingClientRect().width);
    const w100 = await svgWidth();
    assert((await page.locator('[data-zoom-value]').textContent()) === '100%', '初期は100%');
    await page.locator('[data-action="zoom-out"]').click();
    await page.locator('[data-action="zoom-out"]').click();
    assert((await page.locator('[data-zoom-value]').textContent()) === '50%', '50%');
    assert(await page.locator('[data-action="zoom-out"]').isDisabled(), '50%より小さくできない');
    const w50 = await svgWidth();
    assert(Math.abs(w50 - w100 / 2) < 3, `50%の幅 (${w100} → ${w50})`);
    // 縮小したまま「＋」→ カード追加 → 1つ戻す
    let st = await getRunState(page);
    const before = Object.keys(st.tree.nodes).length;
    const a = st.tree.nodes.root.children[0];
    await page.locator(vpSel).evaluate((el) => { el.scrollTop = 0; });
    await page.locator(`[data-action="plus"][data-id="${a}"]`).click();
    await page.waitForSelector('.panel');
    await page.locator('.panel [data-choice="A"]').click();
    st = await getRunState(page);
    assert(Object.keys(st.tree.nodes).length === before + 1, '縮小表示で枝を追加');
    await page.locator('.panel [data-panel-action="close"]').click();
    await page.locator('[data-action="undo"]').click();
    st = await getRunState(page);
    assert(Object.keys(st.tree.nodes).length === before, '縮小表示で1つ戻す');
    await page.screenshot({ path: path.join(shotDir, `tree013-zoom50-${tag}.png`) });
    // 全体：作業エリアに収まり、ノードをタップすると編集パネルが開く
    await page.locator('[data-action="zoom-fit"]').click();
    assert((await page.locator('[data-action="zoom-fit"]').getAttribute('aria-pressed')) === 'true', '全体ON');
    const fit = await page.locator(vpSel).evaluate((el) => ({
      sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight,
    }));
    assert(fit.sw <= fit.cw + 1 && fit.sh <= fit.ch + 1, `全体表示で収まらない ${JSON.stringify(fit)}`);
    const b = st.tree.nodes.root.children[1];
    await page.locator(`.tree-node[data-id="${b}"]`).click();
    await page.waitForSelector('.panel [data-panel-action="delete"]');
    await page.screenshot({ path: path.join(shotDir, `tree013-fit-${tag}.png`) });
    await page.locator('.panel [data-panel-action="close"]').click();
    // 拡大（125%）→ 「全体」をもう一度押すと100%
    await page.locator('[data-action="zoom-fit"]').click();
    assert((await page.locator('[data-zoom-value]').textContent()) === '100%', '全体OFFで100%');
    await page.locator('[data-action="zoom-in"]').click();
    assert((await page.locator('[data-zoom-value]').textContent()) === '125%', '125%');
    assert(Math.abs(await svgWidth() - w100 * 1.25) < 3, '125%の幅');
    await page.locator('[data-action="zoom-out"]').click();
    assert(Math.abs(await svgWidth() - w100) < 2, '100%に戻る');
    await assertNoHorizontalOverflow(page, tag);
  });
  await check(`[${tag}] リセット：確認ダイアログ（いいえ → そのまま／はい → 最初の状態）→ 1つ戻すで復元`, async () => {
    const before = await getRunState(page);
    const reset = page.locator('[data-action="reset"]');
    assert((await reset.getAttribute('aria-label')) === 'リセット', 'ボタン名');
    if (viewport.height <= 500) {
      assert(!(await page.locator('[data-action="reset"] .btn__text').isVisible()), 'スマートフォン横向きはアイコンのみ');
    }
    await reset.click();
    await page.waitForSelector('.modal--confirm');
    assert((await page.locator('.modal--confirm').textContent()).includes('リセットしますか'), '確認の文');
    await page.screenshot({ path: path.join(shotDir, `reset-confirm-${tag}.png`) });
    await page.locator('.modal [data-action="cancel"]').click();
    let st = await getRunState(page);
    assert(JSON.stringify(st.tree) === JSON.stringify(before.tree), 'いいえ → 変わらない');
    await reset.click();
    await page.locator('.modal [data-action="ok"]').click();
    st = await getRunState(page);
    assert(Object.keys(st.tree.nodes).length === 1, 'はい → 最初の状態');
    await page.locator('[data-action="undo"]').click();
    st = await getRunState(page);
    assert(JSON.stringify(st.tree) === JSON.stringify(before.tree), '1つ戻すで復元');
  });
  await check(`[${tag}] ノード削除（子孫ごと）→ 1つ戻すで復元 → 誤った枝を削除して正解`, async () => {
    let st = await getRunState(page);
    const b = st.tree.nodes.root.children[1];
    const before = Object.keys(st.tree.nodes).length;
    await page.locator(`.tree-node[data-id="${b}"]`).click();
    const del = page.locator('.panel [data-panel-action="delete"]');
    assert((await del.textContent()).includes('この先の9個'), '削除範囲の表示');
    assert(await page.locator('.tree-delete-preview').count() === 1, '削除範囲の強調');
    await del.click();
    st = await getRunState(page);
    assert(Object.keys(st.tree.nodes).length === before - 10, '子孫も削除');
    assert((await page.locator('.phase-badge').textContent()) === 'つくる', 'ステップのバッジ（つくる）');
    await page.locator('[data-action="undo"]').click();
    st = await getRunState(page);
    assert(Object.keys(st.tree.nodes).length === before, '1つ戻すで子孫を含めて復元');
    const wrong = dfs(st.tree).find((id) => {
      const p = pathOf(st.tree, id);
      return p.length === 2 && p[0] === p[1];
    });
    await page.locator(`.tree-node[data-id="${wrong}"]`).click();
    await page.locator('.panel [data-panel-action="delete"]').click();
    await page.locator('[data-action="check"]').click();
    await page.waitForSelector('.feedback--success');
    await waitReady(page);
  });
  await check(`[${tag}] 倍率を変えても解答状態を維持`, async () => {
    const before = await getRunState(page);
    await page.locator('[data-action="zoom-fit"]').click();
    await page.locator('[data-action="zoom-fit"]').click();
    const after = await getRunState(page);
    assert(JSON.stringify(before.tree) === JSON.stringify(after.tree), '解答状態を維持');
  });
  await check(`[${tag}] 場合の数 24 → 問題クリア → 結果画面`, async () => {
    await page.locator('[data-action="next-step"]').click();
    if (viewport.height <= 500) {
      // スマートフォン横向き：テンキーは横6×縦2で、スクロールせずに全キーが見える
      await page.waitForTimeout(150);
      const keys = await page.locator('.play-actions .numpad__key').evaluateAll((els) => els.map((e) => {
        const r = e.getBoundingClientRect();
        return { key: e.dataset.key, y: Math.round(r.y), bottom: r.bottom };
      }));
      const rows = [...new Set(keys.map((k) => k.y))];
      assert(rows.length === 2, `テンキーの行数 ${rows.length}`);
      const firstRow = keys.filter((k) => k.y === Math.min(...rows)).map((k) => k.key).sort().join('');
      assert(firstRow === '123456', `1行目 ${firstRow}`);
      for (const k of keys) {
        const visible = await page.locator(`.play-actions .numpad__key[data-key="${k.key}"]`).evaluate((el) => {
          const r = el.getBoundingClientRect();
          const c = { top: 0, bottom: window.innerHeight }; // 入力パネルは画面下（操作ボタンの場所）に固定
          return r.top >= c.top - 1 && r.bottom <= c.bottom + 1 && r.bottom <= window.innerHeight;
        });
        assert(visible, `キー ${k.key} がスクロールしないと見えない`);
      }
      await page.screenshot({ path: path.join(shotDir, `count-${tag}.png`) });
    }
    await countStep(page, 24);
    await page.waitForSelector('.feedback--success');
    await waitReady(page);
    await page.locator('[data-action="next-question"]').click();
    await page.waitForSelector('.result');
    assert((await page.locator('.qresult').first().textContent()).includes('再挑戦で正解'), '分類');
    assert((await page.locator('.stat--main .stat__value').textContent()).trim() === '0%', '初回正解率');
    await assertNoHorizontalOverflow(page, tag);
    await page.screenshot({ path: path.join(shotDir, `result-${tag}.png`), fullPage: true });
  });
  await page.context().close();
}

async function scenarioTreeSelect(browser) {
  const page = await newPage(browser, { width: 1024, height: 768 });
  await startQuestions(page, ['tree-009']);
  await page.waitForSelector('.play');
  await check('★★ tree-009：第1階層から作成 → 偶数を選ぶ（誤選択 → 修正）→ 2通り', async () => {
    await buildTreeByTaps(page);
    await page.locator('[data-action="check"]').click();
    await waitReady(page);
    await page.locator('[data-action="next-step"]').click();
    let st = await getRunState(page);
    assert(st.stepType === 'select-outcomes', st.stepType);
    const leafOf = (label) => dfs(st.tree).find((id) => pathOf(st.tree, id).join('') === label);
    await page.locator(`.tree-result[data-id="${leafOf('12')}"]`).click();
    await page.locator(`.tree-result[data-id="${leafOf('13')}"]`).click();
    assert((await page.locator('.phase-badge').textContent()) === 'さがす', 'ステップのバッジ（さがす）');
    assert(await page.locator('.work-toolbar__count, .work-toolbar__title, .steps').count() === 0, '選択数・「樹形図」の文字・ステップの一覧は表示しない');
    assert(await page.locator('.tree-edge.is-selected').count() >= 3, '経路の強調');
    await page.locator('[data-action="check"]').click();
    await page.waitForSelector('.feedback--error');
    const text = await page.locator('.feedback--error').textContent();
    assert(text.includes('選び忘れている結果が1個') && text.includes('条件に合わない結果を1個'), text);
    await page.screenshot({ path: path.join(shotDir, 'tree009-select-1024x768.png') });
    await page.locator(`.tree-result[data-id="${leafOf('13')}"]`).click();
    await page.locator(`.tree-node[data-id="${leafOf('32')}"]`).click();
    await page.locator('[data-action="check"]').click();
    await page.waitForSelector('.feedback--success');
    await waitReady(page);
    await page.locator('[data-action="next-step"]').click();
    st = await getRunState(page);
    assert(st.tree.selectedOutcomeNodeIds.length === 2, '選択を引き継いで表示');
    assert((await page.locator('.phase-badge').textContent()) === 'かぞえる', 'かぞえるのバッジ');
    await countStep(page, 2);
    await page.waitForSelector('.feedback--success');
  });
  await check('ヒント：段階表示・再確認は回数に数えない・図は補助表示', async () => {
    await startQuestions(page, ['tree-006']);
    await page.waitForSelector('.screen--play[data-question-id="tree-006"]');
    await page.locator('[data-action="hint"]').click();
    assert(await page.locator('.hint-card__item').count() === 1, 'ヒント1');
    await page.locator('[data-action="hint"]').click();
    assert(await page.locator('.hint-card__item').count() === 2, 'ヒント2');
    await page.locator('[data-action="next-hint"]').click();
    assert(await page.locator('.hint-card__item').count() === 3, 'ヒント3');
    assert(await page.locator('.hint-card__figure .tree-svg').count() === 1, '補助の図');
    const st = await getRunState(page);
    assert(Object.keys(st.tree.nodes).length === 4, '解答状態には書き込まない');
    await page.locator('[data-action="hint"]').click(); // 全表示済み → 閉じる
    await page.locator('[data-action="hint"]').click(); // 再確認
    const level = await page.evaluate(() => window.__patternBuilder.run.step.hintLevel);
    assert(level === 3, `ヒント使用回数 ${level}`);
  });
  await page.context().close();
}

async function scenarioTable(browser) {
  const page = await newPage(browser, { width: 844, height: 390 });
  await startQuestions(page, ['table-002', 'table-005', 'table-009']);
  await page.waitForSelector('.play');
  await check('[844x390] table-002：空欄補充の誤答（1〜3回目の段階的フィードバック）→ 正解を見る', async () => {
    let st = await getRunState(page);
    const blanks = st.model.cellOrder.filter((k) => st.model.cells[k].isBlankTarget);
    await page.locator(`[data-cell="${blanks[0]}"]`).click();
    await page.waitForSelector('.panel');
    assert((await page.locator('.panel__title').textContent()).includes('＋'), '式の表示');
    for (let i = 0; i < blanks.length; i += 1) await page.locator('.panel [data-choice="2"]').click();
    await page.locator('[data-action="check"]').click();
    await page.waitForSelector('.feedback--error');
    assert((await page.locator('.feedback--error').textContent()).includes('6個'), '誤りの数');
    await page.locator('[data-action="check"]').click();
    await page.waitForSelector('.ptable__head.is-focus');
    assert((await page.locator('.feedback--error').textContent()).includes('の行を確認しよう'), '範囲の提示');
    await page.screenshot({ path: path.join(shotDir, 'table002-feedback2-844x390.png') });
    // 「おしい！」のメッセージは × で閉じられる（誤りの範囲の強調は残る）。次の答え合わせで再表示
    await page.locator('[data-action="feedback-close"]').click();
    assert(await page.locator('.feedback--error').count() === 0, 'メッセージを閉じる');
    assert(await page.locator('.ptable__head.is-focus').count() > 0, '閉じても範囲の強調は残る');
    // 操作の説明も × で閉じられ、「説明を表示」で開き直せる
    const mainText = await page.locator('.instruction__main').textContent();
    await page.locator('[data-action="instruction-close"]').click();
    assert(await page.locator('.instruction__main').count() === 0, '説明を閉じる');
    assert(await page.locator('.play-header [data-action="instruction-open"]').isVisible(), 'ヘッダーに「説明を表示」');
    // 問題文も × で閉じられ、ヘッダーの「問題文を表示」で開き直せる
    await page.locator('[data-action="question-close"]').click();
    assert(!(await page.locator('.qcard').isVisible()), '問題文を閉じる');
    await assertInViewport(page, '.play-header [data-action="question-open"]', '844x390 問題文を表示');
    await assertInViewport(page, '.play-header [data-action="instruction-open"]', '844x390 説明を表示');
    await page.screenshot({ path: path.join(shotDir, 'table002-closed-844x390.png') });
    await page.locator('.play-header [data-action="question-open"]').click();
    assert(await page.locator('.qcard').isVisible(), '問題文を開き直す');
    assert(await page.locator('[data-action="question-open"]').count() === 0, '開くとヘッダーのボタンは消える');
    await page.locator('.play-header [data-action="instruction-open"]').click();
    assert((await page.locator('.instruction__main').textContent()) === mainText, '説明を開き直す');
    await page.locator('[data-action="instruction-close"]').click();
    await page.locator('[data-action="check"]').click();
    await page.waitForSelector('.feedback--error');
    await page.locator('[data-action="reveal"]').click();
    await page.waitForSelector('.feedback--revealed');
    st = await getRunState(page);
    assert(st.status === 'revealed', st.status);
    assert(blanks.every((k) => st.table.cells[k].inputValue === String(st.model.cells[k].expectedValue)), '正しい表を表示');
  });
  await check('[844x390] table-002：マス選択（タップで選択・解除）→ 場合の数', async () => {
    await page.locator('[data-action="next-step"]').click();
    let st = await getRunState(page);
    const targets = st.model.targetOutcomeKeys.map((k) => st.model.canonicalCellByOutcome[k]);
    const other = st.model.cellOrder.find((k) => !targets.includes(k));
    await page.locator(`[data-cell="${other}"]`).click();
    assert((await page.locator(`[data-cell="${other}"]`).getAttribute('aria-pressed')) === 'true', '選択');
    await page.locator(`[data-cell="${other}"]`).click();
    assert((await page.locator(`[data-cell="${other}"]`).getAttribute('aria-pressed')) === 'false', '解除');
    // 縮小（75%）したままマスを選ぶ
    const cellSize = () => page.locator(`[data-cell="${other}"]`).evaluate((e) => e.getBoundingClientRect().width);
    const size100 = await cellSize();
    await page.locator('[data-action="zoom-out"]').click();
    assert((await page.locator('[data-zoom-value]').textContent()) === '75%', '75%');
    const size75 = await cellSize();
    assert(Math.abs(size75 - size100 * 0.75) < 2, `75%のマス (${size100} → ${size75})`);
    for (const k of targets.reverse()) await page.locator(`[data-cell="${k}"]`).click();
    assert((await page.locator('.phase-badge').textContent()) === 'さがす', 'さがすのバッジ');
    assert(await page.locator('[data-action="diagonal-cross"]').count() === 0, 'サイコロの表には「対角線に×」を出さない');
    await page.screenshot({ path: path.join(shotDir, 'table002-zoom75-844x390.png') });
    await page.locator('[data-action="zoom-fit"]').click();
    const fit = await page.locator('.work-viewport').evaluate((el) => ({
      sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight,
    }));
    assert(fit.sw <= fit.cw + 1 && fit.sh <= fit.ch + 1, `表の全体表示で収まらない ${JSON.stringify(fit)}`);
    await page.locator('[data-action="zoom-fit"]').click();
    assert(Math.abs(await cellSize() - size100) < 1, '100%に戻る');
    await page.screenshot({ path: path.join(shotDir, 'table002-select-844x390.png') });
    await page.locator('[data-action="check"]').click();
    await page.waitForSelector('.feedback--success');
    await waitReady(page);
    assert(await page.locator('.work-toolbar__count').count() === 0, '正解後は選択数（次の答え）を表示しない');
    await assertInViewport(page, '[data-action="next-step"]', '844x390');
    await page.locator('[data-action="next-step"]').click();
    await countStep(page, 5);
    await page.waitForSelector('.feedback--success');
    await waitReady(page);
    await page.locator('[data-action="next-question"]').click();
    st = await getRunState(page);
    assert(st.questionId === 'table-005', st.questionId);
  });
  // Ver. 0.7.5：トレーニングでは表の「数えるマスを選ぶ」ステップを出さない（すぐに「かぞえる」）
  await check('[844x390] table-005：数えるマスを選ぶステップを出さず「かぞえる」から・ヒントは数え方', async () => {
    let st = await getRunState(page);
    assert(!st.question.steps.some((x) => x.type === 'mark-valid-cells'), 'マスを選ぶステップがない');
    assert(st.question.steps.at(-1).hints.every((x) => !x.text.includes('選んだマス')), 'ヒントに「選んだマス」がない');
    await page.waitForSelector('.count-card');
    assert((await page.locator('.phase-badge').textContent()) === 'かぞえる', 'かぞえるから始まる');
    await wrongThenCount(page, 12, 6);
    await waitReady(page);
    await page.locator('[data-action="next-question"]').click();
    st = await getRunState(page);
    assert(st.questionId === 'table-009', st.questionId);
  });
  await check('[844x390] table-009：マスを選ばずに試合の数を数える（単位「試合」）', async () => {
    await page.waitForSelector('.count-card');
    assert((await page.locator('.numpad__unit').textContent()) === '試合', '単位');
    await wrongThenCount(page, 20, 10);
    await waitReady(page);
    await page.locator('[data-action="next-question"]').click();
    await page.waitForSelector('.result');
  });
  await check('[844x390] 結果画面：分類・再挑戦は初回正解できなかった問題のみ・新しいセッション', async () => {
    const labels = await page.locator('.qresult__badge').allTextContents();
    assert(labels[0].includes('解説確認') && labels[1].includes('再挑戦で正解') && labels[2].includes('再挑戦で正解'), labels.join('/'));
    assert((await page.locator('[data-action="retry"]').textContent()).includes('3問'), '再挑戦数');
    const before = await page.evaluate(() => window.__patternBuilder.app.session.id);
    await page.locator('[data-action="retry"]').click();
    await page.waitForSelector('.play');
    const after = await page.evaluate(() => window.__patternBuilder.app.session);
    assert(after.id !== before && after.isRetry && after.questionIds.length === 3, '新しい再挑戦セッション');
  });
  await page.context().close();
}

/** 第2段階：自動生成問題・比較問題・カテゴリ別結果・生成問題の再挑戦 */
async function scenarioStage2(browser, viewport, tag) {
  const page = await newPage(browser, viewport);
  // 比較問題の2問（並べ方 → 組み合わせ方）を作り、その2問だけで開始する
  const pair = await page.evaluate(async () => {
    const pb = window.__patternBuilder;
    const qs = await pb.startWithSettings({
      grade: 'elementary6', mode: 'tree', categories: ['people', 'combination'], difficulty: 2, questionCount: 3, includeComparison: true,
    }, 4242);
    const i = qs.findIndex((q) => q.comparisonRole === 'ordered');
    return [qs[i], qs[i + 1]];
  });
  await page.evaluate((list) => window.__patternBuilder.startQuestions(list, { ...window.__patternBuilder.app.settings, questionCount: 2 }), pair);
  await page.waitForSelector('.play');
  await check(`[${tag}] 比較問題1/2（並べ方・自動生成）：樹形図を作って数える`, async () => {
    assert(pair[0].comparisonRole === 'ordered' && pair[1].comparisonRole === 'unordered', '並べ方→組み合わせ方の順');
    assert((await page.locator('.qcard__badge').textContent()).includes('1/2'), '比較問題の表示');
    await buildTreeByTaps(page);
    await page.locator('[data-action="check"]').click();
    await page.waitForSelector('.feedback--success');
    await waitReady(page);
    await page.locator('[data-action="next-step"]').click();
    await countStep(page, pair[0].totalCount);
    await page.waitForSelector('.feedback--success');
    await waitReady(page);
    await page.locator('[data-action="next-question"]').click();
    await page.waitForSelector('.qcard__badge');
    assert((await page.locator('.qcard__badge').textContent()).includes('2/2'), '続けて2問目');
  });
  await check(`[${tag}] 比較問題2/2（組み合わせ方の樹形図）：BA と作ると整理方法の誤り → 直して正解 → 比較解説`, async () => {
    const st = await getRunState(page);
    assert(st.question.treeConfig.orderMatters === false && st.question.treeConfig.combinationRule === 'ascending', '順番を区別しない樹形図');
    await buildTreeByTaps(page);
    // 「A→B」を「B」の下に「A」を付けた形に変える：A の下の B を消して、B の下に A を追加
    let tree = (await getRunState(page)).tree;
    const top = (id) => tree.nodes.root.children.find((c) => tree.nodes[c].itemId === id);
    const ab = tree.nodes[top('A')].children.find((c) => tree.nodes[c].itemId === 'B');
    await page.locator(`.tree-node[data-id="${ab}"]`).click();
    await page.locator('.panel [data-panel-action="delete"]').click();
    await page.locator(`[data-action="plus"][data-id="${top('B')}"]`).click();
    await page.locator('.panel [data-choice="A"]').click();
    await page.locator('.panel [data-panel-action="close"]').click();
    await page.locator('[data-action="check"]').click();
    await page.waitForSelector('.feedback--error');
    const text = await page.locator('.feedback--error').textContent();
    assert(text.includes('順に整理'), `整理方法のフィードバック：${text}`);
    await page.screenshot({ path: path.join(shotDir, `stage2-combination-error-${tag}.png`) });
    // 1つ戻す・もう1つ戻すで元の正しい形に戻して正解
    await page.locator('[data-action="undo"]').click();
    await page.locator('[data-action="undo"]').click();
    tree = (await getRunState(page)).tree;
    await page.locator('[data-action="check"]').click();
    await page.waitForSelector('.feedback--success');
    await waitReady(page);
    await page.locator('[data-action="next-step"]').click();
    await countStep(page, pair[1].totalCount);
    await page.waitForSelector('.feedback--success');
    await waitReady(page);
    await page.locator('[data-action="explain"]').click();
    await page.waitForSelector('.cmp');
    const cmp = await page.locator('.cmp').textContent();
    assert(cmp.includes(`${pair[0].totalCount} ÷ 2 ＝ ${pair[1].totalCount}`), `比較解説の計算：${cmp}`);
    assert(cmp.includes('2通り') && cmp.includes('1通り'), '並べ方2通り・組み合わせ方1通り');
    await assertInViewport(page, '.modal--explain .modal__actions .btn', `${tag} 解説のとじる`);
    await page.locator('.cmp').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(shotDir, `stage2-comparison-${tag}.png`) });
    await assertNoHorizontalOverflow(page, `${tag} 比較解説`);
    await page.keyboard.press('Escape');
  });
  await check(`[${tag}] 結果画面：タイトル1行・3つの数値が1行・ボタンは問題別結果の上・生成問題の解説と再挑戦は出題時と同じ内容`, async () => {
    await page.locator('[data-action="next-question"]').click();
    await page.waitForSelector('.result');
    const layout = await page.evaluate(() => {
      const title = document.querySelector('.result__title');
      const lineHeight = parseFloat(getComputedStyle(title).lineHeight) || parseFloat(getComputedStyle(title).fontSize) * 1.3;
      const subs = [...document.querySelectorAll('.result__substats .stat')].map((e) => e.getBoundingClientRect());
      const again = document.querySelector('[data-action="again"]').getBoundingClientRect();
      const toTitle = document.querySelector('[data-action="title"]').getBoundingClientRect();
      const list = document.querySelector('#result-list-title').getBoundingClientRect();
      return {
        titleOneLine: title.getBoundingClientRect().height < lineHeight * 1.5 && title.scrollWidth <= title.clientWidth + 1,
        labels: [...document.querySelectorAll('.stat__label')].map((e) => e.textContent),
        subsOneRow: subs.length === 3 && subs.every((r) => Math.abs(r.top - subs[0].top) < 1),
        buttonsOneRow: Math.abs(again.top - toTitle.top) < 1,
        buttonsAboveList: again.bottom <= list.top && toTitle.bottom <= list.top,
        noCategory: document.querySelectorAll('.cresult').length === 0,
      };
    });
    assert(layout.titleOneLine, `${tag}: TRAINING COMPLETE! が1行に収まらない`);
    assert(layout.labels.join(',') === '初回正解率,最終正解数,ヒント使用,プレイ時間', `表示する数値 ${layout.labels.join(',')}`);
    assert(layout.subsOneRow, `${tag}: 最終正解数・ヒント使用・プレイ時間が1行に並ばない`);
    assert(layout.buttonsOneRow && layout.buttonsAboveList, `${tag}: もう一度・タイトルへのボタンの位置 ${JSON.stringify(layout)}`);
    assert(layout.noCategory, 'カテゴリ別結果は表示しない');
    await assertNoHorizontalOverflow(page, `${tag} 結果画面`);
    await page.screenshot({ path: path.join(shotDir, `stage2-result-${tag}.png`), fullPage: true });
    // 2問目の解説を結果画面から開いても、比較解説が表示される
    await page.locator('.qresult__explain').nth(1).click();
    await page.waitForSelector('.cmp');
    await page.keyboard.press('Escape');
    const before = await page.evaluate(() => JSON.stringify(window.__patternBuilder.app.session.questions[1]));
    await page.locator('[data-action="retry"]').click();
    await page.waitForSelector('.play');
    const after = await page.evaluate(() => JSON.stringify(window.__patternBuilder.app.session.questions[0]));
    assert(before === after, '再挑戦の問題は出題時と完全に同じ');
    const st = await getRunState(page);
    assert(st.tree.nodes.root.children.length === st.question.treeConfig.initialTree.length, '解答状態は初期化');
  });
  await page.context().close();
}

/** 表の「対角線に×」：対角線のマスに×をまとめて付ける・消す（最初から×がある問題・対角線のない表では出さない） */
async function scenarioDiagonal(browser) {
  const page = await newPage(browser, { width: 390, height: 844 });
  // Ver. 0.7.5：table-010 は「数えるマスを選ぶ」ステップを出さなくなったので、マスを選ぶ「さがす」がある table-024 で確かめる
  await startQuestions(page, ['table-024']);
  await page.waitForSelector('.play');
  await check('[390x844] table-024：「対角線に×」で×を付ける・1つ戻す・「×を消す」', async () => {
    assert((await page.locator('.phase-badge').textContent()) === 'さがす', 'バッジ');
    const btn = page.locator('[data-action="diagonal-cross"]');
    assert((await btn.textContent()) === '対角線に×', 'ボタンの文字');
    assert((await page.locator('.work-toolbar').boundingBox()).height <= 38, 'ツールバーが1行');
    await page.locator('[data-cell="r1:c1"]').click();
    assert((await getRunState(page)).table.cells['r1:c1'].isSelected, '対角線のマスを選択');
    await btn.click();
    assert((await btn.textContent()) === '下半分に×', '押すと「下半分に×」');
    assert(await page.locator('.tcell.is-crossed').count() === 4, '対角線の4マスに×');
    let st = await getRunState(page);
    assert(!st.table.cells['r1:c1'].isSelected, '×を付けたマスの選択は解除');
    assert(await page.locator('button[data-cell="r1:c1"]').count() === 0, '×のマスは選べない');
    await page.screenshot({ path: path.join(shotDir, 'table024-diagonal-390x844.png') });
    await page.locator('[data-action="undo"]').click();
    st = await getRunState(page);
    assert(!st.table.diagonalCrossed && st.table.cells['r1:c1'].isSelected, '1つ戻すで×を消して選択も戻る');
    await btn.click();
    // Ver. 0.7.7：「下半分に×」で対角線より左下のマスにも×（4×4 の表の左下は6マス。右上は選べる）
    assert((await btn.textContent()) === '下半分に×', '2回目は「下半分に×」');
    await page.locator('[data-action="diagonal-cross"]').click();
    assert((await btn.textContent()) === '×を消す', '下半分に×のあとは「×を消す」');
    const crossed = await page.locator('.tcell.is-crossed').count();
    assert(crossed === 10, `対角線4マス＋左下6マスに×：${crossed}`);
    assert(await page.locator('.tcell.is-crossed[data-cell-key="r2:c1"]').count() === 1, '左下のマスに×');
    assert(await page.locator('button[data-cell="r1:c2"]').count() === 1, '右上のマスは選べる');
    await page.screenshot({ path: path.join(shotDir, 'table024-lower-cross-390x844.png') });
    await page.locator('[data-action="diagonal-cross"]').click();
    assert(await page.locator('.tcell.is-crossed').count() === 0, '「×を消す」で×が消える');
    assert((await page.locator('[data-action="diagonal-cross"]').textContent()) === '対角線に×', '「対角線に×」に戻る');
  });
  await check('[390x844] 最初から対角線に×がある問題・行と列が違う表・サイコロ・コインの表では「対角線に×」を出さない', async () => {
    for (const id of ['table-005', 'table-004', 'table-001', 'table-018']) {
      await startQuestions(page, [id]);
      await page.waitForFunction((x) => window.__patternBuilder.run?.question.id === x, id);
      assert(await page.locator('[data-action="diagonal-cross"]').count() === 0, `${id}: ボタンなし`);
    }
  });
  await page.context().close();
}

/** 第2段階：表の整数づくり（十の位が0の行も無効）と、長い名前のメニューの樹形図 */
async function scenarioStage2Tables(browser) {
  const page = await newPage(browser, { width: 844, height: 390 });
  await startQuestions(page, ['table-019']);
  await page.waitForSelector('.play');
  await check('[844x390] table-019：十の位が0の行は×、整数をテンキーで入れる → マスを選ばずに数える', async () => {
    const st = await getRunState(page);
    const zeroRow = Object.values(st.model.cells).filter((c) => c.rowValue === 0);
    assert(zeroRow.every((c) => c.kind === 'invalid'), '十の位0は無効');
    const invalidShown = await page.locator('.tcell.is-invalid').count();
    assert(invalidShown === 4 + 3, `×のマス ${invalidShown}`);
    const blanks = st.model.cellOrder.filter((k) => st.model.cells[k].isBlankTarget);
    await page.locator(`[data-cell="${blanks[0]}"]`).click();
    for (const k of blanks) {
      for (const ch of String(st.model.cells[k].expectedValue)) await page.locator(`.panel .numpad__key[data-key="${ch}"]`).click();
      await page.locator('[data-panel-action="enter"]').click();
    }
    await page.locator('[data-action="check"]').click();
    await page.waitForSelector('.feedback--success');
    await waitReady(page);
    await page.locator('[data-action="next-step"]').click();
    // Ver. 0.7.5：「2けたの整数になるマスを選ぶ」ステップは出さず、すぐに数える
    await page.waitForSelector('.count-card');
    await countStep(page, st.model.validOutcomeKeys.length);
    await page.waitForSelector('.feedback--success');
    await page.screenshot({ path: path.join(shotDir, 'stage2-number-table-844x390.png') });
  });
  await page.context().close();
  // 長い名前（サンドイッチ・ウインナー 等）のメニューの樹形図がノードからはみ出さない
  for (const viewport of [{ width: 390, height: 844 }, { width: 1024, height: 768 }]) {
    const tag = `${viewport.width}x${viewport.height}`;
    const p2 = await newPage(browser, viewport);
    await check(`[${tag}] 自動生成のメニュー（3グループ・長い名前）：文字がノードからはみ出さない`, async () => {
      await p2.evaluate(async () => {
        const pb = window.__patternBuilder;
        const qs = await pb.startWithSettings({ grade: 'elementary6', mode: 'tree', categories: ['menu'], difficulty: 1, questionCount: 1 }, 7);
        return qs.length;
      });
      await p2.waitForSelector('.play');
      // 正解の樹形図を表示して確認
      await p2.evaluate(() => {
        const { run, play } = window.__patternBuilder;
        run.answer.tree = (() => { const t = structuredClone(run.answer.tree); return t; })();
        play.render();
      });
      const fits = await p2.locator('.tree-node').evaluateAll((els) => els.every((g) => {
        const box = g.querySelector('.tree-node__box')?.getBoundingClientRect();
        const label = g.querySelector('.tree-node__label')?.getBoundingClientRect();
        return !box || !label || (label.left >= box.left - 1 && label.right <= box.right + 1);
      }));
      assert(fits, 'ノードの文字がはみ出している');
      await assertNoHorizontalOverflow(p2, tag);
      await p2.screenshot({ path: path.join(shotDir, `stage2-menu-${tag}.png`) });
    });
    await p2.context().close();
  }
}

async function scenarioOrientation(browser) {
  for (const [width, height] of [[390, 844], [360, 740], [320, 568]]) {
    const tag = `${width}x${height}`;
    await check(`[${tag}] スマートフォン縦向き：上に樹形図（高さ約44%で固定）・下に問題文と操作／枝の追加・テンキー・横向きへの切り替え`, async () => {
      const page = await newPage(browser, { width, height });
      await assertNoHorizontalOverflow(page, `${tag} title`);
      await revealTitleMode(page, 'training');
      await assertInViewport(page, '[data-action="training"]', `${tag} title`);
      // 中学2年生以上：「つくる！」「さがす！」「かぞえる！」「もとめる！」の4つが同じ行に収まる
      await page.locator('[data-course="junior2"]').click();
      const words = await page.locator('.title__catch-word').evaluateAll((els) => els.map((e) => {
        const r = e.getBoundingClientRect();
        return { top: Math.round(r.top), left: r.left, right: r.right };
      }));
      assert(words.length === 4 && words.every((w) => w.top === words[0].top), `${tag}: 4つのバッジが1行にない ${JSON.stringify(words)}`);
      assert(words[0].left >= 0 && words[3].right <= width, `${tag}: バッジが画面からはみ出している`);
      await page.screenshot({ path: path.join(shotDir, `title-${tag}.png`) });
      await openTitleMode(page, 'training');
      await page.waitForSelector('.setup');
      await assertNoHorizontalOverflow(page, `${tag} setup`);
      const tallest = Math.max(...await page.locator('.option').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height)));
      assert(tallest <= 60, `${tag}: 設定のボタンが1行に収まっていない (${tallest}px)`);
      const clipped = await page.locator('.option').evaluateAll((els) => els.filter((e) => {
        // ボタン内の文字（アイコン・項目名）がボタンの枠の内側に収まっているか（角の ✓ は除く）
        const b = e.getBoundingClientRect();
        return [...e.children].some((c) => { const r = c.getBoundingClientRect(); return r.left < b.left + 1 || r.right > b.right - 1; });
      }).length);
      assert(clipped === 0, `${tag}: 設定のボタンの文字がはみ出している`);
      await page.screenshot({ path: path.join(shotDir, `setup-${tag}.png`), fullPage: true });
      await startQuestions(page, ['tree-013', 'table-007']);
      await page.waitForSelector('.play');
      const box = async (sel) => page.locator(sel).first().boundingBox();
      const header = await box('.play-header');
      const work = await box('.play-work');
      const side = await box('.play-side');
      const actions = await box('.play-actions');
      assert(work.y >= header.y + header.height - 1 && work.y - (header.y + header.height) < 12, `${tag}: 作業エリアがヘッダーの直下にない`);
      assert(Math.abs(work.height - height * 0.44) < 4, `${tag}: 作業エリアの高さ ${work.height}（画面の44% = ${height * 0.44}）`);
      const zoomH = await page.locator('.work-toolbar .zoom .btn').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
      assert(Math.max(...zoomH) <= 32, `${tag}: 倍率ボタンの高さ ${zoomH.join(',')}`);
      assert(side.y >= work.y + work.height - 1 && actions.y >= side.y + side.height - 1, `${tag}: 問題文・操作が作業エリアの下にない`);
      await assertInViewport(page, '[data-action="check"]', `${tag} 答え合わせ`);
      await assertInViewport(page, '.qcard', `${tag} 問題文`);
      await assertNoHorizontalOverflow(page, `${tag} play`);
      const sideStyle = await page.locator('.play-side').evaluate((el) => getComputedStyle(el).overflowY);
      assert(sideStyle === 'auto', `${tag}: 下の領域がスクロールしない (${sideStyle})`);
      await page.screenshot({ path: path.join(shotDir, `portrait-tree-${tag}.png`) });
      // 枝の追加：パネルは画面下、追加先に空欄の枠
      await page.locator('[data-action="plus"][data-id="root"]').click();
      await page.waitForSelector('.play-actions .panel');
      await assertInViewport(page, '.panel [data-choice="D"]', `${tag} カード`);
      await assertInViewport(page, '.panel [data-panel-action="close"]', `${tag} 閉じる`);
      assert(await page.locator('.tree-node.is-ghost').count() === 1, '空欄の枠');
      await page.locator('.panel [data-choice="A"]').click();
      await page.locator('.panel [data-choice="B"]').click();
      let st = await getRunState(page);
      assert(st.tree.nodes.root.children.length === 2, '縦向きで枝を追加');
      const work2 = await box('.play-work');
      assert(Math.abs(work2.height - work.height) < 1, `${tag}: パネルを開いても作業エリアの高さは固定`);
      await page.screenshot({ path: path.join(shotDir, `portrait-add-${tag}.png`) });
      await page.locator('.panel [data-panel-action="close"]').click();
      // 横向きにしても続きから操作でき、縦向きに戻しても同じ
      await page.setViewportSize({ width: height, height: width });
      await page.waitForTimeout(100);
      assert(await page.locator('.play-side').evaluate((el) => getComputedStyle(el).display) === 'flex', '横向きの2列表示');
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(100);
      st = await getRunState(page);
      assert(st.tree.nodes.root.children.length === 2, '向きを変えても解答状態を維持');
      // 表の空欄補充（テンキー）：キーがすべて下の領域の中に見える
      await page.evaluate(() => window.__patternBuilder.startQuestions(['table-007']));
      await page.waitForSelector('.screen--play[data-question-id="table-007"]');
      st = await getRunState(page);
      const blank = st.model.cellOrder.find((k) => st.model.cells[k].isBlankTarget);
      await page.locator(`[data-cell="${blank}"]`).click();
      await page.waitForSelector('.panel .numpad');
      await page.waitForTimeout(200);
      const keysVisible = await page.locator('.panel .numpad__key, [data-panel-action="enter"]').evaluateAll((els) => els.every((el) => {
        const r = el.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= window.innerHeight + 1 && el.closest('.play-actions');
      }));
      assert(keysVisible, `${tag}: テンキーがスクロールしないと見えない`);
      // 表のツールバー（バッジ・倍率ボタン）は1行に収める。サイコロの表には「対角線に×」を出さない
      const tb = await page.locator('.work-toolbar').boundingBox();
      assert(tb.height <= 38, `${tag}: 表のツールバーが1行に収まらない (${tb.height})`);
      assert(await page.locator('[data-action="diagonal-cross"]').count() === 0, `${tag}: サイコロの表に対角線に×`);
      await page.screenshot({ path: path.join(shotDir, `portrait-table-${tag}.png`) });
      await page.context().close();
    });
  }
}

async function scenarioResponsive(browser) {
  const sizes = [
    [568, 320], [667, 375], [932, 430], [768, 1024], [1024, 768], [1024, 1366], [1366, 768], [1920, 1080], [844, 390],
  ];
  for (const [width, height] of sizes) {
    const tag = `${width}x${height}`;
    await check(`[${tag}] タイトル・設定・樹形図（24通り）・表のレイアウト`, async () => {
      const page = await newPage(browser, { width, height }, { touch: width < 1300 });
      await assertNoHorizontalOverflow(page, `${tag} title`);
      await revealTitleMode(page, 'training');
      await assertInViewport(page, '[data-action="training"]', `${tag} title`);
      await page.screenshot({ path: path.join(shotDir, `title-${tag}.png`) });
      await openTitleMode(page, 'training');
      await page.waitForSelector('.setup');
      await assertNoHorizontalOverflow(page, `${tag} setup`);
      await page.screenshot({ path: path.join(shotDir, `setup-${tag}.png`), fullPage: true });
      const tallest = Math.max(...await page.locator('.option').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height)));
      assert(tallest <= 60, `${tag}: 設定のボタンが1行に収まっていない (${tallest}px)`);
      const clipped = await page.locator('.option').evaluateAll((els) => els.filter((e) => {
        // ボタン内の文字（アイコン・項目名）がボタンの枠の内側に収まっているか（角の ✓ は除く）
        const b = e.getBoundingClientRect();
        return [...e.children].some((c) => { const r = c.getBoundingClientRect(); return r.left < b.left + 1 || r.right > b.right - 1; });
      }).length);
      assert(clipped === 0, `${tag}: 設定のボタンの文字がはみ出している`);

      // 表示確認用：tree-013 を完成させた状態をフック経由で作る
      await startQuestions(page, ['tree-013', 'table-007']);
      await page.waitForSelector('.play');
      await page.evaluate(() => {
        const { run, play } = window.__patternBuilder;
        run.mutate((a) => {
          const ids = {};
          for (const o of run.question.correctOutcomes) {
            let parent = 'root';
            o.forEach((item, i) => {
              const key = o.slice(0, i + 1).join('');
              if (!ids[key]) {
                const id = `node-${a.tree.nextId}`;
                a.tree.nextId += 1;
                a.tree.nodes[id] = { id, parentId: parent, depth: i + 1, itemId: item, isFixed: false, children: [] };
                a.tree.nodes[parent].children.push(id);
                ids[key] = id;
              }
              parent = ids[key];
            });
          }
        });
        play.ui.activeParentId = 'root';
        play.render();
      });
      await page.waitForTimeout(150); // パネルの自動スクロールを待つ
      await assertNoHorizontalOverflow(page, `${tag} play`);
      await assertInViewport(page, '.panel', `${tag} panel`);
      for (const sel of ['.panel [data-choice="A"]', '.panel [data-panel-action="close"]']) await assertInViewport(page, sel, `${tag} ${sel}`);
      await assertTreeNodesDoNotOverlap(page);
      const vp = await page.locator('.work-viewport').boundingBox();
      assert(vp.height >= 200, `${tag}: 樹形図エリアが低すぎる (${vp.height})`);
      await page.screenshot({ path: path.join(shotDir, `play-tree013-${tag}.png`) });
      // 2列表示では、右の列（問題文・説明・パネル類）が1つのスクロール領域になっている
      const sideInfo = await page.evaluate(() => {
        const side = document.querySelector('.play-side');
        const cs = getComputedStyle(side);
        const own = (sel) => getComputedStyle(document.querySelector(sel)).overflowY;
        return { display: cs.display, overflow: cs.overflowY, info: own('.play-info'), controls: own('.play-controls') };
      });
      if (sideInfo.display !== 'contents') {
        assert(sideInfo.overflow === 'auto' && sideInfo.info === 'visible' && sideInfo.controls === 'visible', `${tag}: 右の列のスクロール ${JSON.stringify(sideInfo)}`);
      }
      // 枝を追加するパネルは画面下（操作ボタンの場所）に表示し、その間は答え合わせなどのボタンを隠す
      assert(await page.locator('.play-actions .panel').count() === 1, `${tag}: パネルが下部にない`);
      assert(await page.locator('[data-action="check"]').count() === 0, `${tag}: パネル表示中に答え合わせボタンがある`);
      const panel = await page.locator('.panel').boundingBox();
      assert(panel.y >= vp.y + vp.height - 1 || panel.x >= vp.x + vp.width - 1, `${tag}: パネルが樹形図に重なる`);
      await page.locator('.panel [data-panel-action="close"]').click();
      await assertInViewport(page, '[data-action="check"]', `${tag} 閉じた後の答え合わせ`);
      await page.evaluate(() => { const { play } = window.__patternBuilder; play.ui.activeParentId = 'root'; play.render(); });
      // 倍率ボタンが画面内にあり、「全体」で樹形図がエリアに収まる
      await assertInViewport(page, '[data-action="zoom-fit"]', `${tag} 全体ボタン`);
      await page.locator('[data-action="zoom-fit"]').click();
      const fitTree = await page.locator('.work-viewport').evaluate((el) => ({
        sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight,
      }));
      assert(fitTree.sw <= fitTree.cw + 1 && fitTree.sh <= fitTree.ch + 1, `${tag}: 全体表示で収まらない ${JSON.stringify(fitTree)}`);
      // 全体表示で図の上に大きな空白を作らない（見出しの分だけ）。高さか幅のどちらかいっぱいに表示する
      const fitGap = await page.evaluate(() => {
        const vp = document.querySelector('.work-viewport').getBoundingClientRect();
        const svg = document.querySelector('.tree-svg').getBoundingClientRect();
        return { top: svg.top - vp.top, fillH: svg.height / vp.height, fillW: svg.width / vp.width };
      });
      assert(fitGap.top <= 36, `${tag}: 全体表示の上の空白 ${fitGap.top}px`);
      assert(fitGap.fillH > 0.85 || fitGap.fillW > 0.9, `${tag}: 全体表示の図が小さい ${JSON.stringify(fitGap)}`);
      await assertNoHorizontalOverflow(page, `${tag} fit`);
      await page.screenshot({ path: path.join(shotDir, `play-tree013-fit-${tag}.png`) });
      await page.locator('[data-action="zoom-fit"]').click();

      await page.evaluate(() => window.__patternBuilder.startQuestions(['table-007']));
      await page.waitForSelector('.screen--play[data-question-id="table-007"]');
      const st = await getRunState(page);
      const blank = st.model.cellOrder.find((k) => st.model.cells[k].isBlankTarget);
      await page.locator(`[data-cell="${blank}"]`).click();
      await page.waitForSelector('.panel .numpad');
      await page.waitForTimeout(150);
      await assertInViewport(page, '[data-panel-action="enter"]', `${tag} 入力ボタン`);
      const enterVisible = await page.locator('[data-panel-action="enter"]').evaluate((el) => {
        const r = el.getBoundingClientRect();
        const c = { top: 0, bottom: window.innerHeight }; // 入力パネルは画面下（操作ボタンの場所）に固定
        return r.top >= c.top - 1 && r.bottom <= c.bottom + 1;
      });
      assert(enterVisible, `${tag}: 入力ボタンが画面外`);
      if (height <= 500) {
        // スマートフォン横向き：テンキーの全キーがスクロールせずに見える
        const keysVisible = await page.locator('.panel .numpad__key').evaluateAll((els) => els.every((el) => {
          const r = el.getBoundingClientRect();
          const c = { top: 0, bottom: window.innerHeight }; // 入力パネルは画面下（操作ボタンの場所）に固定
          return r.top >= c.top - 1 && r.bottom <= c.bottom + 1 && r.bottom <= window.innerHeight;
        }));
        assert(keysVisible, `${tag}: テンキーのキーがスクロールしないと見えない`);
      }
      await assertNoHorizontalOverflow(page, `${tag} table`);
      assert(await page.locator('[data-action="check"]').count() === 0, `${tag}: テンキー表示中に答え合わせがある`);
      await page.screenshot({ path: path.join(shotDir, `play-table007-pad-${tag}.png`) });
      await page.locator('.panel [data-panel-action="close"]').click();
      await assertInViewport(page, '[data-action="check"]', `${tag} table`);
      const cells = await page.locator('.tcell').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => Math.min(r.width, r.height)));
      const minCell = height <= 500 || width < 600 ? 40 : 44; // スマートフォンは表示量を優先して40px
      assert(Math.min(...cells) >= minCell, `${tag}: マスが${minCell}px未満 (${Math.min(...cells)})`);
      await page.screenshot({ path: path.join(shotDir, `play-table007-${tag}.png`) });
      await page.context().close();
    });
  }
}

// ---------------------------------------------------------------- 実行
let browser;
try {
  await startServer();
  browser = await getBrowser();
  console.log(`ブラウザ: ${browser.version()}  URL: ${BASE}`);
  // PB_ONLY=prob のように指定すると、その部分だけを実行する（開発用。PB_ONLY=base はタイトル・樹形図・表などの基本の確認だけ）
  const only = process.env.PB_ONLY;
  const prob = probabilityScenarios({
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, startQuestions, getRunState, shotDir,
    assertTreeNodesDoNotOverlap,
  });
  if (!only || only === 'prob') {
    console.log('■ 第3段階（確率・分数の入力・反対の場合）');
    await prob.scenarioLearningContentSetup(browser);
    await prob.scenarioProbabilityPhone(browser);
    await prob.scenarioProbabilityInputs(browser);
    await prob.scenarioComplement(browser, { width: 1024, height: 768 }, '1024x768');
    await prob.scenarioComplement(browser, { width: 844, height: 390 }, '844x390');
    await prob.scenarioBallFigure(browser);
    await prob.scenarioFractionResponsive(browser);
    await prob.scenarioJankenThree(browser, { width: 1024, height: 768 }, '1024x768');
    await prob.scenarioJankenThree(browser, { width: 844, height: 390 }, '844x390');
    await prob.scenarioJankenThreePhone(browser);
  }
  const lessons = lessonScenarios({
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir,
  });
  if (!only || only === 'lessons') {
    console.log('■ 第4段階（レッスンモード）');
    await lessons.scenarioLessonMenu(browser);
    await lessons.scenarioLessonFlow(browser);
    await lessons.scenarioAllLessons(browser);
    await lessons.scenarioPracticeReveal(browser);
    await lessons.scenarioLessonResponsive(browser);
  }
  const recs = recordsScenarios({
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir,
  });
  if (!only || only === 'records') {
    console.log('■ 第5段階（パーフェクトチャレンジ・学習記録・保存・引継ぎ）');
    await recs.scenarioChallengePerfect(browser);
    await recs.scenarioChallengeHint(browser);
    await recs.scenarioReloadAbandon(browser);
    await recs.scenarioRecordsAndTransfer(browser);
    await recs.scenarioCorruptSave(browser);
    await recs.scenarioFirstLaunchGrade(browser);
    await recs.scenarioResponsive(browser);
  }
  const sound = soundScenarios({
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir, completeLessonPage: lessons.completePage,
  });
  if (!only || only === 'sound') {
    console.log('■ Ver. 0.5.1（効果音）');
    await sound.scenarioSoundSettings(browser);
    await sound.scenarioSoundPlay(browser);
    await sound.scenarioSoundChallenge(browser);
    await sound.scenarioSoundLesson(browser);
    await sound.scenarioSoundResponsive(browser);
  }
  const dev = developerScenarios({
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir, completeLessonPage: lessons.completePage,
  });
  if (!only || only === 'developer') {
    console.log('■ 開発者確認画面');
    await dev.scenarioTrigger(browser);
    await dev.scenarioFixed(browser);
    await dev.scenarioGenerator(browser);
    await dev.scenarioLessons(browser);
    await dev.scenarioValidation(browser);
    await dev.scenarioResponsive(browser);
  }
  const rank = rankScenarios({
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir,
  });
  if (!only || only === 'rank') {
    console.log('■ 第6-A段階（段位認定）');
    await rank.scenarioFlow(browser);
    await rank.scenarioOvertime(browser);
    await rank.scenarioTimeUp(browser);
    await rank.scenarioProbability(browser);
    await rank.scenarioReload(browser);
    await rank.scenarioResponsive(browser);
    await rank.scenarioDeveloper(browser);
  }
  const quest = questScenarios({
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir,
  });
  if (!only || only === 'quest') {
    console.log('■ 第6-B段階（パターン・クエスト）');
    await quest.scenarioFlow(browser);
    await quest.scenarioDamage(browser);
    await quest.scenarioAbandon(browser);
    await quest.scenarioBoss(browser);
    await quest.scenarioRecordsTransfer(browser);
    await quest.scenarioDeveloper(browser);
    if (!process.env.PB_QUICK) await quest.scenarioResponsive(browser);
  }
  const collection = collectionScenarios({
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir, solveQuestion: quest.solveQuestion, waitBattle: quest.waitBattle,
  });
  if (!only || only === 'collection') {
    console.log('■ 第6-C段階（全ワールド・モンスター図鑑）');
    await collection.scenarioChapters(browser);
    await collection.scenarioChapterClear(browser);
    await collection.scenarioAllClear(browser);
    await collection.scenarioCollection(browser);
    await collection.scenarioOldSave(browser);
    await collection.scenarioDeveloper(browser);
    if (!process.env.PB_QUICK) await collection.scenarioResponsive(browser);
  }
  const ending = endingScenarios({
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir, solveQuestion: quest.solveQuestion, waitBattle: quest.waitBattle,
    solveChallengeQuestion: recs.solveQuestion, collection,
  });
  if (!only || only === 'ending') {
    console.log('■ Ver. 0.7.6（エンディング演出）');
    await ending.scenarioQuestEnding(browser);
    await ending.scenarioChallengeEnding(browser);
    await ending.scenarioPicker(browser);
    if (!process.env.PB_QUICK) await ending.scenarioResponsive(browser);
  }
  const lab = labScenarios({
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir,
  });
  if (!only || only === 'lab') {
    console.log('■ 第7-A段階（確率実験室）');
    await lab.scenarioTitle(browser);
    await lab.scenarioRun(browser);
    await lab.scenarioCoin(browser);
    await lab.scenarioDeveloper(browser);
    if (!process.env.PB_QUICK) await lab.scenarioResponsive(browser);
    console.log('■ 第7-B段階（確率実験室：玉・くじ・じゃんけん・ルーレット・比較）');
    await lab.scenarioBall(browser);
    await lab.scenarioLottery(browser);
    await lab.scenarioJanken(browser);
    await lab.scenarioRoulette(browser);
    await lab.scenarioComparison(browser);
    await lab.scenarioDeveloper7B(browser);
    console.log('■ 確率実験室の追加（グラフの変化・コイン4枚・サイコロ3個）');
    await lab.scenarioMoreParts(browser);
    await lab.scenarioGraphMotion(browser);
    if (!process.env.PB_QUICK) await lab.scenarioResponsive7B(browser);
    console.log('■ 第7-C段階（確率実験室：テーマ実験）');
    await lab.scenarioThemeList(browser);
    await lab.scenarioThemeFlow(browser);
    await lab.scenarioThemeSpecial(browser);
    if (!process.env.PB_QUICK) await lab.scenarioThemeResponsive(browser);
    console.log('■ Ver. 0.8.3（確率実験室：小学6年生以上・縦型の分数・比較実験のグラフの変化）');
    await lab.scenarioV083(browser);
  }
  const adv = advancedScenarios({
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir,
  });
  if (!only || only === 'advanced') {
    console.log('■ 第8-A段階（発展学習：計算で求めよう！ ～順列・組合せ～）');
    await adv.scenarioTitleMenu(browser);
    await adv.scenarioPracticeJikkuri(browser);
    await adv.scenarioFormulaMode(browser);
    await adv.scenarioLesson(browser);
    await adv.scenarioDeveloper(browser);
    await adv.scenarioHelp(browser);
    if (!process.env.PB_QUICK) await adv.scenarioResponsive(browser);
  }
  const exam = examScenarios({
    newPage, check, assert, assertInViewport, assertNoHorizontalOverflow, shotDir,
  });
  if (!only || only === 'exam') {
    console.log('■ 第8-B段階（発展学習：入試チャレンジ）');
    await exam.scenarioSetup(browser);
    await exam.scenarioLearning(browser);
    await exam.scenarioPractice(browser);
    await exam.scenarioDeveloper(browser);
    if (!process.env.PB_QUICK) await exam.scenarioResponsive(browser);
  }
  if (only && only !== 'base') throw new Error(`PB_ONLY=${only} のため、ほかの確認は省略しました`);
  console.log('■ タイトル・設定・あそびかた');
  await scenarioTitleSetupHelp(browser);
  console.log('■ 樹形図（空欄補充）');
  await scenarioTreeFill(browser);
  console.log('■ 樹形図（自由作成・24通り）');
  await scenarioTreeFree(browser, { width: 1024, height: 768 }, '1024x768');
  await scenarioTreeFree(browser, { width: 844, height: 390 }, '844x390');
  console.log('■ 樹形図（結果の選択・ヒント）');
  await scenarioTreeSelect(browser);
  console.log('■ テーブルビルダー・結果画面');
  await scenarioTable(browser);
  console.log('■ 第2段階（自動生成・比較問題・カテゴリ別結果・再挑戦）');
  await scenarioStage2(browser, { width: 1024, height: 768 }, '1024x768');
  await scenarioStage2(browser, { width: 390, height: 844 }, '390x844');
  await scenarioStage2(browser, { width: 844, height: 390 }, '844x390');
  await scenarioStage2Tables(browser);
  await scenarioDiagonal(browser);
  console.log('■ スマートフォン縦向き');
  await scenarioOrientation(browser);
  console.log('■ レスポンシブ表示');
  await scenarioResponsive(browser);
} catch (error) {
  if (String(error.message).startsWith('PB_ONLY')) {
    console.log(`  （${error.message}）`);
  } else {
    console.error(error);
    results.push({ name: 'setup', ok: false, error });
  }
} finally {
  await browser?.close().catch(() => {});
  for (const c of children) c.kill();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} / ${results.length} passed`);
if (consoleErrors.length) {
  console.log('コンソールエラー:');
  for (const e of consoleErrors) console.log(`  ${e}`);
}
console.log(`スクリーンショット: ${path.relative(root, shotDir)}`);
process.exit(failed.length || consoleErrors.length ? 1 : 0);
