# TOBI v1.0 Release Candidate Verification Evidence

- **Audited Commits:** `main` @ `a187312` (Web / Vercel), `yt-playable` @ `babc3f7` (`tobi-yt-playable.zip`)
- **Reproducible Audit Script:** [`scripts/rc-audit.mjs`](../scripts/rc-audit.mjs)
- **Raw JSON Evidence:** [`docs/rc-evidence/rc-audit-results.json`](./rc-evidence/rc-audit-results.json)
- **How to Re-run:**
  ```bash
  npm run typecheck && npm test && npm run build
  node scripts/rc-audit.mjs
  ```

## Summary of Targeted Checks

| Check | Result | Key Evidence |
|---|---|---|
| **1. Wrong Input → Wobble → Clean Recovery (normal keyboard)** | **PASS** | Wrong key `a` → `Wobbling` (`Steady — press [S] cleanly to recover`) → recovery key `s` → `COMPOSED!` → `Grounded` (`stonesCrossed: 1 → 2`, `savedCount: 1`, `flowMultiplier: 1`). Screenshots: `rc_wobble_state.png`, `rc_wobble_recovered.png`. |
| **2a. Spirit Surge ×4 Flow Decay Reset** | **PASS** | Unit test `resets flow4Streak when Flow decays from ×4 due to idling` in [`tests/sim/engine-twister-endless.test.ts`](../tests/sim/engine-twister-endless.test.ts#L268-L333) (`npm test` 31/31). Proves idling at ×4 drops Flow to ×3, resets `flow4Streak` to `0`, and rebuilding ×4 for 6 more stones does not trigger Spirit Surge early (`surgeActive: false`). |
| **2b. Daily River Midnight Rollover (controlled clock + test leaderboard)** | **PASS** | Started at `2026-12-06 23:59:50` (`seed: 3122582742`), crossed 1 stone, advanced clock to `2026-12-07 00:00:20`, crossed 2 more stones, finished & posted `MIDNIGHT_RC`. Results tagline (`Daily River · 2026-12-06 · Flow`), `GET` (`date=2026-12-06`), `POST` (`date: "2026-12-06"`), and `localStorage.dailyBest["2026-12-06:flow"]` all locked to `2026-12-06`; Play Again rolled to `2026-12-07` (`seed: 3139360361`). Screenshot: `rc_daily_midnight_results.png`. |
| **3a. Channel: Public Web (Vercel)** | **PASS** | `dist/` (`main` @ `a187312`) deployed at `https://tobi-weld.vercel.app` (`GET /` → `200`, `GET /api/daily-leaderboard` → `200`, `"persistent": true`). |
| **3b. Channel: YouTube Playables** | **PASS** | Exact artifact `tobi-yt-playable.zip` (5,542,357 bytes, `yt-playable` @ `babc3f7`) extracted and served under `/playables/tobi/`: boots directly into `playing`, `ytgame.game.firstFrameReady()` & `gameReady()` fired, keyboard step advances `0 → 1` stones, `0` 404s, `0` unauthorized external requests, `0` errors. Screenshot: `rc_yt_playable_smoke.png`. |
| **3c. Channel: itch.io HTML5 Zip** | **PASS** | Exact artifact `tobi-itch.zip` (5,542,108 bytes, built via `npm run build:itch`) extracted and served under `/html/123456/`: boots Title → Menu → Playing cleanly, keyboard step advances `0 → 1` stones, `0` 404s, `0` console/page errors. Screenshot: `rc_itch_smoke.png`. |
