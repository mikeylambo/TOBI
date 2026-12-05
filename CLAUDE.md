# CLAUDE.md — TOBI Builder Law

Source of truth: `docs/GDD.md`.

## Pillars & Design Laws
1. **Hands Are Feet** — Keyboard (`A S D F` + `J K L ;`) and Gamepad (`D-Pad 4` / `LB/LT` + `ABXY`) physically mirror stride, cadence, and two-footed holds.
2. **Read Ahead, React Now** — Every stone's glyph, hazard silhouette, and Split-Pair branch must be readable 2–3 steps ahead at 42° 3/4 camera distance.
3. **Composure Over Panic** — Wrong press → Wobble (`450ms` std, `300ms` mossy). Panic-mashing (second wrong press during Wobble) → immediate Splash. Single clean press → Clutch Recovery.
4. **Zero impossible stretches** — *Twister* enforces strict Left-Hand ↔ Right-Hand alternation on all non-Leap-Gap steps.
5. **Instant restart, zero lecture** — Splash to BankIdle in ≤ `0.8s`.
6. **Verified, not reported** — Run `npm run gates` before every commit.

## Architecture Laws
- `src/sim/` is pure TypeScript at fixed `60Hz` with zero `three`, `window`, or `document` imports.
- Seeded Mulberry32 RNG only inside `src/sim/`.
- Working title `TOBI` lives in one constant (`GAME_TITLE` in `src/sim/tuning.ts`).
- Built on `@slu/web-shell` (`Web-Game-Shell-v1.02`).
- HUD budget: top-center progress, top-right Flow badge (`×2+`), top-left Mode + Device pill, brief diegetic callouts. Nothing else.

## Gate Command
```bash
npm run gates
```
