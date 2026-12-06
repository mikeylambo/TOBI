import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const REPO = path.resolve(import.meta.dirname, '..');
const EVIDENCE_DIR = path.join(REPO, 'docs', 'rc-evidence');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

const SLOT_TO_KEY = {
  L0: 'a', L1: 's', L2: 'd', L3: 'f',
  R0: 'j', R1: 'k', R2: 'l', R3: ';',
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.m4a': 'audio/mp4',
};

function startStaticServer(rootDir, mountPrefix, port) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const urlPath = new URL(req.url, `http://127.0.0.1:${port}`).pathname;
      if (!urlPath.startsWith(mountPrefix)) {
        res.writeHead(404);
        res.end('Not Found (outside mount prefix)');
        return;
      }
      let rel = urlPath.slice(mountPrefix.length);
      if (!rel || rel === '/') rel = 'index.html';
      if (rel.startsWith('/')) rel = rel.slice(1);
      const filePath = path.join(rootDir, rel);
      if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    srv.listen(port, '127.0.0.1', () => resolve(srv));
  });
}

async function waitForServer(url, ms = 10000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Server did not start at ${url}`);
}

const mainCommit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: REPO }).toString().trim();
const ytCommit = execFileSync('git', ['rev-parse', '--short', 'yt-playable'], { cwd: REPO }).toString().trim();

const report = {
  auditedAt: new Date().toISOString(),
  commits: { main: mainCommit, ytPlayable: ytCommit },
  check1_wobbleRecovery: {},
  check2_dailyMidnightRollover: {},
  check3_channels: {
    publicWeb_vercel: {},
    youtubePlayables_zip: {},
    itchIo_zip: {},
  },
};

const previewServer = spawn('npx', ['vite', 'preview', '--port', '4181', '--host', '127.0.0.1'], {
  cwd: REPO,
  stdio: ['ignore', 'pipe', 'pipe'],
});

let ytHttpServer = null;
let itchHttpServer = null;
const ytExtractDir = '/tmp/tobi-yt-playable-smoke';

try {
  await waitForServer('http://127.0.0.1:4181/');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });

  const getNextInfo = (page) =>
    page.evaluate(() => {
      const st = window.__GAME.getState();
      const cur = st.currentStoneId === null ? null : st.graph.stones.find((s) => s.id === st.currentStoneId);
      const next = cur === null ? st.graph.stones[0] : st.graph.stones.find((s) => s.id === cur.nextIds[0]);
      const allowed =
        cur === null
          ? [st.graph.stones[0].slot]
          : cur.nextIds.map((id) => st.graph.stones.find((s) => s.id === id).slot);
      return {
        screen: window.__GAME.getScreen(),
        playerState: st.playerState,
        stonesCrossed: st.stonesCrossed,
        savedCount: st.savedCount,
        wobbleCount: st.wobbleCount,
        flowMultiplier: st.flowMultiplier,
        seed: st.seed,
        nextSlot: next?.slot ?? null,
        allowed,
      };
    });

  const stepFrames = (page, n) => page.evaluate((f) => window.__GAME.step(f), n);

  const dismissSplash = async (page) => {
    const btn = page.locator('#btn-splash-start');
    if (await btn.isVisible().catch(() => false)) {
      await btn.click();
      await page.waitForTimeout(150);
    }
  };

  // =========================================================================
  // CHECK 1: Wrong Input -> Wobble -> Clean Recovery (Normal Keyboard Controls)
  // =========================================================================
  console.error('[AUDIT] Check 1: Wobble -> Clean Recovery');
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto('http://127.0.0.1:4181/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#btn-splash-start');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'rc_splash_start.png') });
    await dismissSplash(page);
    await page.waitForSelector('[data-screen="title"]');
    await page.click('#btn-title-credits');
    await page.waitForSelector('[data-screen="credits"]');
    const creditsText = (await page.locator('.tobi-credits-line').textContent())?.trim() ?? '';
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'rc_credits.png') });
    await page.click('#btn-credits-back');
    await page.waitForSelector('[data-screen="title"]');
    await page.click('#btn-enter');
    await page.waitForSelector('[data-screen="hub"]');
    await page.click('#btn-start');
    await page.waitForSelector('[data-screen="playing"]');

    // Step cleanly onto Stone 0
    let info = await getNextInfo(page);
    await page.keyboard.press(SLOT_TO_KEY[info.nextSlot]);
    await stepFrames(page, 20);
    const onStone0 = await getNextInfo(page);

    // Verify accidental 'r' press mid-run does NOT wipe the active run!
    await page.keyboard.press('r');
    await stepFrames(page, 2);
    const afterMidRunR = await getNextInfo(page);
    const midRunRSafe = afterMidRunR.stonesCrossed === 1 && afterMidRunR.playerState === 'Grounded';

    // Press a guaranteed WRONG key -> Wobbling, then IMMEDIATELY recover before the 450ms wobble timer expires
    const wrongSlot = Object.keys(SLOT_TO_KEY).find((k) => !onStone0.allowed.includes(k));
    await page.keyboard.press(SLOT_TO_KEY[wrongSlot]);
    await stepFrames(page, 2);
    const wobbling = await getNextInfo(page);
    const wobbleTip = await page.locator('.tobi-tip').textContent().catch(() => '');

    // Press the CORRECT next key before wobble expires -> Clean Recovery (COMPOSED!)
    await page.keyboard.press(SLOT_TO_KEY[onStone0.nextSlot]);
    await stepFrames(page, 3);
    const calloutDuringRecovery = await page.locator('.tobi-callout').textContent().catch(() => '');
    await stepFrames(page, 18);
    const recovered = await getNextInfo(page);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'rc_wobble_recovered.png') });

    // Trigger a visual wobble frame on Stone 1 purely to capture the wobble screenshot
    const wrongSlot2 = Object.keys(SLOT_TO_KEY).find((k) => !recovered.allowed.includes(k));
    await page.keyboard.press(SLOT_TO_KEY[wrongSlot2]);
    await stepFrames(page, 2);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'rc_wobble_state.png') });

    report.check1_wobbleRecovery = {
      passed:
        midRunRSafe &&
        onStone0.playerState === 'Grounded' &&
        wobbling.playerState === 'Wobbling' &&
        recovered.playerState === 'Grounded' &&
        recovered.stonesCrossed === onStone0.stonesCrossed + 1 &&
        recovered.savedCount === 1 &&
        pageErrors.length === 0,
      midRunRSafe,
      wrongKeyPressed: SLOT_TO_KEY[wrongSlot],
      recoveryKeyPressed: SLOT_TO_KEY[onStone0.nextSlot],
      stateAfterWrongKey: wobbling.playerState,
      wobbleTip: wobbleTip?.trim() ?? '',
      calloutDuringRecovery: calloutDuringRecovery?.trim() ?? '',
      stateAfterRecovery: recovered.playerState,
      stonesBefore: onStone0.stonesCrossed,
      stonesAfter: recovered.stonesCrossed,
      savedCount: recovered.savedCount,
      flowMultiplierAfterRecovery: recovered.flowMultiplier,
      creditsText,
      pageErrors,
    };
    await ctx.close();
  }

  // =========================================================================
  // CHECK 2: Daily River Midnight Rollover (Controlled Clock + Test Leaderboard)
  // =========================================================================
  console.error('[AUDIT] Check 2: Daily River Midnight Rollover');
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    // Controllable local clock starting at 2026-12-06 23:59:50 local time
    await page.addInitScript(() => {
      const RealDate = window.Date;
      let mockNow = new RealDate(2026, 11, 6, 23, 59, 50, 0).getTime();
      window.__SET_NOW = (ms) => {
        mockNow = ms;
      };
      class MockDate extends RealDate {
        constructor(...args) {
          if (args.length === 0) {
            super(mockNow);
          } else {
            super(...args);
          }
        }
        static now() {
          return mockNow;
        }
      }
      window.Date = MockDate;
    });

    const lbGets = [];
    const lbPosts = [];
    await page.route('**/api/daily-leaderboard**', async (route) => {
      const req = route.request();
      if (req.method() === 'GET') {
        const u = new URL(req.url());
        const d = u.searchParams.get('date');
        const m = u.searchParams.get('mode');
        lbGets.push({ date: d, mode: m });
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            date: d,
            mode: m,
            persistent: true,
            entries: [{ name: 'DEC6_RIVAL', stones: 20, score: 6200, milestones: 0, updatedAt: Date.now() }],
          }),
        });
      }
      if (req.method() === 'POST') {
        const body = JSON.parse(req.postData() || '{}');
        lbPosts.push(body);
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            persistent: true,
            rank: 2,
            entries: [
              { name: 'DEC6_RIVAL', stones: 20, score: 6200, milestones: 0, updatedAt: Date.now() },
              { name: String(body.name || 'RUNNER').toUpperCase(), stones: body.stones, score: body.score, milestones: body.milestones, updatedAt: Date.now() },
            ],
          }),
        });
      }
      return route.continue();
    });

    await page.goto('http://127.0.0.1:4181/', { waitUntil: 'domcontentloaded' });
    await dismissSplash(page);
    await page.waitForSelector('[data-screen="title"]');
    await page.click('#btn-enter');
    await page.waitForSelector('[data-screen="hub"]');

    // Start Daily River (Flow) BEFORE midnight (2026-12-06 23:59:50)
    await page.click('[data-crossing="daily"]');
    await stepFrames(page, 1);
    await page.click('#btn-start');
    await page.waitForSelector('[data-screen="playing"]');

    const seedBeforeMidnight = (await getNextInfo(page)).seed;

    // Cross 1 stone before midnight
    let info = await getNextInfo(page);
    await page.keyboard.press(SLOT_TO_KEY[info.nextSlot]);
    await stepFrames(page, 20);

    // Advance controlled clock across local midnight -> 2026-12-07 00:00:20
    const afterMidnightDateStr = await page.evaluate(() => {
      const nextDay = new Date(2026, 11, 7, 0, 0, 20, 0);
      window.__SET_NOW(nextDay.getTime());
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    });

    // Cross 2 more stones AFTER midnight
    for (let i = 0; i < 2; i++) {
      info = await getNextInfo(page);
      await page.keyboard.press(SLOT_TO_KEY[info.nextSlot]);
      await stepFrames(page, 20);
    }

    // Trigger splash -> Results
    info = await getNextInfo(page);
    const bad = Object.keys(SLOT_TO_KEY).find((k) => !info.allowed.includes(k));
    await page.keyboard.press(SLOT_TO_KEY[bad]);
    await stepFrames(page, 2);
    await page.keyboard.press(SLOT_TO_KEY[bad]);
    await stepFrames(page, 85);
    await page.waitForSelector('[data-screen="results"]', { timeout: 5000 });

    const resultsTagline = (await page.locator('.tobi-res-top-badges .tobi-tagline').textContent())?.trim() ?? '';

    // Submit score after midnight
    await page.fill('#daily-lb-name', 'MIDNIGHT_RC');
    await page.click('#btn-post-score');
    await page.waitForSelector('.tobi-lb-posted', { timeout: 5000 });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'rc_daily_midnight_results.png'), animations: 'disabled' });

    const savedDailyKeys = await page.evaluate(() => {
      const raw = localStorage.getItem('tobi_save_v1');
      return raw ? JSON.parse(raw).dailyBest : {};
    });

    // Click Play Again AFTER midnight -> should roll to 2026-12-07's fresh seed
    await page.click('#btn-retry-res');
    await stepFrames(page, 2);
    await page.waitForSelector('[data-screen="playing"]', { timeout: 5000 });
    const seedAfterMidnightRetry = (await getNextInfo(page)).seed;

    report.check2_dailyMidnightRollover = {
      passed:
        afterMidnightDateStr === '2026-12-07' &&
        resultsTagline.includes('2026-12-06') &&
        lbGets.length === 1 &&
        lbGets[0].date === '2026-12-06' &&
        lbPosts.length === 1 &&
        lbPosts[0].date === '2026-12-06' &&
        savedDailyKeys['2026-12-06:flow']?.stones === 3 &&
        savedDailyKeys['2026-12-07:flow'] === undefined &&
        seedAfterMidnightRetry !== seedBeforeMidnight &&
        pageErrors.length === 0,
      clockAtRunStart: '2026-12-06 23:59:50',
      clockAtFinish: `${afterMidnightDateStr} 00:00:20`,
      resultsTagline,
      leaderboardGets: lbGets,
      leaderboardPosts: lbPosts,
      savedDailyBestKeys: savedDailyKeys,
      seedBeforeMidnight,
      seedAfterMidnightRetry,
      retryRolledToNewDaySeed: seedAfterMidnightRetry !== seedBeforeMidnight,
      pageErrors,
    };
    await ctx.close();
  }

  // =========================================================================
  // CHECK 3A: Channel 1 — Public Web (Vercel live + local dist/)
  // =========================================================================
  console.error('[AUDIT] Check 3A: Public Web (Vercel live check)');
  {
    let liveHomeStatus = null;
    let liveApiStatus = null;
    let liveApiPersistent = null;
    let liveError = null;
    try {
      const homeRes = await fetch('https://tobi-weld.vercel.app/');
      liveHomeStatus = homeRes.status;
      const apiRes = await fetch('https://tobi-weld.vercel.app/api/daily-leaderboard?date=2026-12-06&mode=flow');
      liveApiStatus = apiRes.status;
      const apiJson = await apiRes.json();
      liveApiPersistent = Boolean(apiJson.persistent);
    } catch (e) {
      liveError = String(e);
    }
    report.check3_channels.publicWeb_vercel = {
      artifact: 'dist/ (deployed via Vercel from main)',
      commit: mainCommit,
      liveUrl: 'https://tobi-weld.vercel.app',
      liveHomeStatus,
      liveApiStatus,
      liveApiPersistent,
      liveError,
      passed: liveHomeStatus === 200 && liveApiStatus === 200 && liveApiPersistent === true,
    };
  }

  // =========================================================================
  // CHECK 3B: Channel 2 — YouTube Playables (exact tobi-yt-playable.zip)
  // =========================================================================
  console.error('[AUDIT] Check 3B: YouTube Playables exact zip smoke test');
  {
    const zipPath = path.join(REPO, 'tobi-yt-playable.zip');
    fs.rmSync(ytExtractDir, { recursive: true, force: true });
    fs.mkdirSync(ytExtractDir, { recursive: true });
    execFileSync('unzip', ['-qo', zipPath, '-d', ytExtractDir]);
    const zipSizeBytes = fs.statSync(zipPath).size;

    ytHttpServer = await startStaticServer(ytExtractDir, '/playables/tobi/', 4182);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();

    const ytConsoleErrors = [];
    const ytPageErrors = [];
    const ytFailed4xx = [];
    const ytExternalHosts = [];

    page.on('console', (m) => {
      if (m.type() === 'error') ytConsoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => ytPageErrors.push(e.message));
    const ytAllowedSdkRequests = [];
    page.on('request', (req) => {
      const u = req.url();
      if (u.startsWith('http://') || u.startsWith('https://')) {
        const host = new URL(u).hostname;
        if (host !== '127.0.0.1' && host !== 'localhost') {
          if (u.startsWith('https://www.youtube.com/game_api/v1')) {
            ytAllowedSdkRequests.push(u);
          } else {
            ytExternalHosts.push(u);
          }
        }
      }
    });
    page.on('response', (res) => {
      if (res.status() >= 400) ytFailed4xx.push({ status: res.status(), url: res.url() });
    });

    // Stub the official YouTube Playables SDK script so we can spy on firstFrameReady/gameReady
    await page.route('https://www.youtube.com/game_api/v1', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: `
          window.__YT_CALLS = [];
          window.ytgame = {
            SDK_VERSION: '1.0.0-stub',
            IN_PLAYABLES_ENV: true,
            game: {
              firstFrameReady: () => window.__YT_CALLS.push('firstFrameReady'),
              gameReady: () => window.__YT_CALLS.push('gameReady'),
              saveData: () => Promise.resolve(),
              loadData: () => Promise.resolve(''),
            },
            engagement: {
              sendScore: (s) => { window.__YT_CALLS.push('sendScore:' + (s && s.value)); return Promise.resolve(); },
            },
            system: {
              onAudioEnabledChange: () => {},
              onPause: () => {},
              onResume: () => {},
              isAudioEnabled: () => true,
            },
          };
        `,
      })
    );

    await page.goto('http://127.0.0.1:4182/playables/tobi/index.html', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-screen="playing"]', { timeout: 20000 });
    await page.waitForTimeout(400);

    const beforeStep = await getNextInfo(page);
    await page.keyboard.press(SLOT_TO_KEY[beforeStep.nextSlot]);
    await stepFrames(page, 20);
    const afterStep = await getNextInfo(page);
    const ytCalls = await page.evaluate(() => window.__YT_CALLS);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'rc_yt_playable_smoke.png') });

    report.check3_channels.youtubePlayables_zip = {
      artifact: 'tobi-yt-playable.zip',
      zipSizeBytes,
      commit: ytCommit,
      bootedDirectToPlaying: beforeStep.screen === 'playing',
      stonesBefore: beforeStep.stonesCrossed,
      stonesAfter: afterStep.stonesCrossed,
      ytSdkCalls: ytCalls,
      allowedSdkRequests: ytAllowedSdkRequests,
      failedRequests: ytFailed4xx,
      unauthorizedExternalRequests: ytExternalHosts,
      consoleErrors: ytConsoleErrors,
      pageErrors: ytPageErrors,
      passed:
        beforeStep.screen === 'playing' &&
        afterStep.stonesCrossed === 1 &&
        ytCalls.includes('firstFrameReady') &&
        ytCalls.includes('gameReady') &&
        ytFailed4xx.length === 0 &&
        ytExternalHosts.length === 0 &&
        ytConsoleErrors.length === 0 &&
        ytPageErrors.length === 0,
    };
    await ctx.close();
  }

  // =========================================================================
  // CHECK 3C: Channel 3 — itch.io Exact Zip Smoke Test under /html/123456/
  // =========================================================================
  console.error('[AUDIT] Check 3C: itch.io exact zip smoke test');
  const itchExtractDir = '/tmp/tobi-itch-smoke';
  {
    const itchZipPath = path.join(REPO, 'tobi-itch.zip');
    fs.rmSync(itchExtractDir, { recursive: true, force: true });
    fs.mkdirSync(itchExtractDir, { recursive: true });
    execFileSync('unzip', ['-qo', itchZipPath, '-d', itchExtractDir]);
    const itchZipSizeBytes = fs.statSync(itchZipPath).size;

    itchHttpServer = await startStaticServer(itchExtractDir, '/html/123456/', 4183);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    const itch404s = [];
    const itchPageErrors = [];
    const itchConsoleErrors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') itchConsoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => itchPageErrors.push(e.message));
    page.on('response', (res) => {
      if (res.status() >= 400) itch404s.push({ status: res.status(), url: res.url() });
    });

    await page.goto('http://127.0.0.1:4183/html/123456/index.html', { waitUntil: 'domcontentloaded' });
    await dismissSplash(page);
    await page.waitForSelector('[data-screen="title"]', { timeout: 8000 });
    await page.click('#btn-enter');
    await page.waitForSelector('[data-screen="hub"]', { timeout: 5000 });
    await page.click('#btn-start');
    await page.waitForSelector('[data-screen="playing"]', { timeout: 5000 });

    const beforeStep = await getNextInfo(page);
    await page.keyboard.press(SLOT_TO_KEY[beforeStep.nextSlot]);
    await stepFrames(page, 20);
    const afterStep = await getNextInfo(page);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'rc_itch_smoke.png') });

    report.check3_channels.itchIo_zip = {
      artifact: 'tobi-itch.zip',
      zipSizeBytes: itchZipSizeBytes,
      commit: mainCommit,
      bootedUnderSubpath: true,
      stonesBefore: beforeStep.stonesCrossed,
      stonesAfter: afterStep.stonesCrossed,
      failedRequests: itch404s,
      consoleErrors: itchConsoleErrors,
      pageErrors: itchPageErrors,
      passed:
        afterStep.stonesCrossed === 1 &&
        itch404s.length === 0 &&
        itchConsoleErrors.length === 0 &&
        itchPageErrors.length === 0,
    };
    await ctx.close();
    fs.rmSync(itchExtractDir, { recursive: true, force: true });
  }

  // Mobile portrait Menu check (390x844) to verify Run Goal wrapping & active swatch polish
  console.error('[AUDIT] Bonus: Mobile portrait Menu visual check');
  {
    const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const mPage = await mCtx.newPage();
    await mPage.goto('http://127.0.0.1:4181/?touch=1', { waitUntil: 'domcontentloaded' });
    await dismissSplash(mPage);
    await mPage.waitForSelector('[data-screen="title"]');
    await mPage.click('#btn-enter');
    await mPage.waitForSelector('[data-screen="hub"]');
    await mPage.screenshot({ path: path.join(EVIDENCE_DIR, 'rc_mobile_portrait_menu.png') });
    await mCtx.close();
  }

  await browser.close();
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'rc-audit-results.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  previewServer.kill();
  ytHttpServer?.close();
  itchHttpServer?.close();
  fs.rmSync(ytExtractDir, { recursive: true, force: true });
}
