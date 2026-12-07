import { test, expect } from '@playwright/test';

const SLOT_TO_KEY: Record<string, string> = {
  L0: 'a',
  L1: 's',
  L2: 'd',
  L3: 'f',
  R0: 'j',
  R1: 'k',
  R2: 'l',
  R3: ';',
};

test('TOBI end-to-end smoke flow: Title → Hub → Wobble & Recovery → Anti-Mash Splash → Clear → Retry', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  // Vercel Web Analytics is only served on Vercel; stub it so local preview doesn't log a 404
  await page.route('**/_vercel/insights/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: '' })
  );

  await page.goto('/');

  // 0. Interactive "PRESS START" boot splash
  const splashBtn = page.locator('#btn-splash-start');
  if (await splashBtn.isVisible().catch(() => false)) {
    await splashBtn.click();
  }

  // 1. Title → Hub → Start Calm Ford
  await expect(page.locator('[data-screen="title"]')).toBeVisible();
  await page.click('#btn-enter');
  await expect(page.locator('[data-screen="hub"]')).toBeVisible();
  await page.click('#btn-start');
  await expect(page.locator('[data-screen="playing"]')).toBeVisible();

  // Helper to get next stone slot and a guaranteed wrong key
  const getNextInfo = async () =>
    page.evaluate(() => {
      const g = (window as unknown as { __GAME: { getState: () => any } }).__GAME;
      const st = g.getState();
      const cur =
        st.currentStoneId === null
          ? null
          : st.graph.stones.find((n: any) => n.id === st.currentStoneId);
      const next =
        cur === null
          ? st.graph.stones[0]
          : st.graph.stones.find((n: any) => n.id === cur.nextIds[0]);
      const allowed =
        cur === null
          ? [st.graph.stones[0].slot]
          : cur.nextIds.map((id: number) => st.graph.stones.find((n: any) => n.id === id).slot);
      return { playerState: st.playerState, nextSlot: next?.slot ?? null, allowed };
    });

  const stepFrames = async (n: number) => {
    await page.evaluate((frames) => {
      (window as unknown as { __GAME: { step: (f: number) => void } }).__GAME.step(frames);
    }, n);
  };

  // Step onto Stone 0
  let info = await getNextInfo();
  await page.keyboard.press(SLOT_TO_KEY[info.nextSlot]);
  await stepFrames(22);
  info = await getNextInfo();
  expect(info.playerState).toBe('Grounded');

  // 2. Trigger Wobble + Composure Recovery
  const wrongSlot = Object.keys(SLOT_TO_KEY).find((k) => !info.allowed.includes(k))!;
  await page.keyboard.press(SLOT_TO_KEY[wrongSlot]);
  await stepFrames(2);
  expect((await getNextInfo()).playerState).toBe('Wobbling');

  // Recover with clean correct key
  await page.keyboard.press(SLOT_TO_KEY[info.nextSlot]);
  await stepFrames(22);
  expect((await getNextInfo()).playerState).toBe('Grounded');

  // 3. Trigger Panic-Mash Splash → Run Complete (New PB) → Play Again
  info = await getNextInfo();
  const wrong2 = Object.keys(SLOT_TO_KEY).find((k) => !info.allowed.includes(k))!;
  await page.keyboard.press(SLOT_TO_KEY[wrong2]);
  await stepFrames(2);
  await page.keyboard.press(SLOT_TO_KEY[wrong2]);
  await stepFrames(2);
  expect((await getNextInfo()).playerState).toBe('Falling');

  // Wait past Run Summary threshold (1.15s = 69 frames)
  await stepFrames(75);
  await expect(page.locator('[data-screen="results"]')).toBeVisible({ timeout: 5000 });
  await expect(page.locator('.tobi-res-heading')).toContainText('NEW PERSONAL BEST');

  // 4. Click Play Again and confirm clean reset into a fresh Endless Ascent run
  await page.click('#btn-retry-res');
  await stepFrames(1);
  await expect(page.locator('[data-screen="playing"]')).toBeVisible();
  expect((await getNextInfo()).playerState).toBe('BankIdle');

  expect(errors).toEqual([]);
});
