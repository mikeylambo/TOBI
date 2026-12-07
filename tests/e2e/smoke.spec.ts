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
  // YouTube Playables SDK is served by youtube.com (unreachable in CI); stub it so the game runs outside Playables
  await page.route('**/game_api/v1**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: '' })
  );

  // Playables build boots straight into a run; ?menu=1 opens the Title/Hub flow
  await page.goto('/?menu=1');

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

test('Bridge Stone: 3-beat sequence, wobble recovery mid-bridge, and saved best matches Results score', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  await page.route('**/_vercel/insights/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: '' })
  );
  // YouTube Playables SDK is served by youtube.com (unreachable in CI); stub it so the game runs outside Playables
  await page.route('**/game_api/v1**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: '' })
  );
  // Freeze real time so only explicit __GAME.step() frames advance the sim
  await page.clock.install();
  await page.goto('/?instant=1&mode=flow&crossing=endless');
  await page.clock.runFor(500);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);

  type Snap = {
    ps: string;
    screen: string;
    curType: string | null;
    seq: string[] | null;
    bp: number;
    next: { type: string; slot: string; chord?: string } | null;
    bridges: number;
    score: number;
  };
  const snap = () =>
    page.evaluate((): Snap => {
      const g = (window as any).__GAME;
      const s = g.getState();
      const stones = s.graph.stones;
      const cur = s.currentStoneId === null ? null : stones.find((n: any) => n.id === s.currentStoneId);
      const next = cur ? stones.find((n: any) => n.id === cur.nextIds[0]) : stones[0];
      return {
        ps: s.playerState,
        screen: g.getScreen(),
        curType: cur?.type ?? null,
        seq: cur?.sequenceSlots ?? null,
        bp: s.bridgeProgress,
        next: next ? { type: next.type, slot: next.slot, chord: next.chordSlot } : null,
        bridges: s.bridgeCleared,
        score: s.score,
      };
    });
  const step = (n: number) => page.evaluate((f) => (window as any).__GAME.step(f), n);
  const press = async (slot: string) => {
    await page.keyboard.down(SLOT_TO_KEY[slot]);
    await step(1);
    await page.keyboard.up(SLOT_TO_KEY[slot]);
  };

  let wobbledMidBridge = false;
  for (let i = 0; i < 400; i++) {
    const x = await snap();
    expect(x.ps).not.toBe('Falling');
    if (x.bridges >= 2) break;
    if (x.ps === 'Airborne') {
      await step(4);
      continue;
    }
    if (x.curType === 'bridge' && x.seq && x.bp < 3) {
      if (!wobbledMidBridge && x.bp === 1) {
        const wrong = Object.keys(SLOT_TO_KEY).find((k) => !x.seq!.includes(k))!;
        await press(wrong);
        await step(2);
        expect((await snap()).ps).toBe('Wobbling');
        wobbledMidBridge = true;
      }
      await press(x.seq[x.bp]);
      await step(6);
      continue;
    }
    const n = x.next!;
    if (n.type === 'chord' && n.chord) {
      await page.keyboard.down(SLOT_TO_KEY[n.slot]);
      await page.keyboard.down(SLOT_TO_KEY[n.chord]);
      await step(1);
      await page.keyboard.up(SLOT_TO_KEY[n.slot]);
      await page.keyboard.up(SLOT_TO_KEY[n.chord]);
    } else if (n.type === 'echo') {
      await press(n.slot);
      await step(3);
      await press(n.slot);
    } else {
      await press(n.slot);
    }
    await step(16);
  }
  const done = await snap();
  expect(wobbledMidBridge).toBe(true);
  expect(done.bridges).toBeGreaterThanOrEqual(2);

  // Splash right away: saved best must include every point shown on Results
  const wrong = Object.keys(SLOT_TO_KEY).find((k) => k !== done.next?.slot && k !== done.next?.chord)!;
  await press(wrong);
  await step(2);
  await press(wrong);
  await step(2);
  const final = await snap();
  expect(final.ps).toBe('Falling');
  await step(50);
  await page.clock.runFor(200);
  await expect(page.locator('[data-screen="results"]')).toBeVisible({ timeout: 5000 });
  const saved = await page.evaluate(() => {
    for (const v of Object.values(localStorage)) {
      if (v.includes('endlessBest')) return JSON.parse(v).endlessBest.flow.score as number;
    }
    return -1;
  });
  expect(saved).toBe(final.score);
  expect(errors).toEqual([]);
});
