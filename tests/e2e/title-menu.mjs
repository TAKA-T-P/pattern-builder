/**
 * タイトル画面の「学ぶ」「チャレンジ」。E2E から各モードのカードを押すための共通の手順。
 * カードは「学ぶ」「チャレンジ」のボタンを押して開いたときだけ表示されるので、閉じていれば先に開く。
 */
export const TITLE_MODE_GROUP = {
  lessons: 'learn', training: 'learn', lab: 'learn', advanced: 'learn',
  quest: 'challenge', rank: 'challenge', challenge: 'challenge',
};

/** モードのカードを表示して（必要なら「学ぶ」「チャレンジ」を開いて）、そのカードを返す */
export async function revealTitleMode(page, action) {
  const card = page.locator(`.title__mode-panel [data-action="${action}"]`);
  if (!(await card.isVisible())) await page.locator(`[data-action="modes-${TITLE_MODE_GROUP[action]}"]`).click();
  await card.scrollIntoViewIfNeeded();
  return card;
}

/** タイトル画面からモードを開く */
export async function openTitleMode(page, action) {
  await (await revealTitleMode(page, action)).click();
}
