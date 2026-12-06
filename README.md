# TOBI *(飛び石 · Stepping Stones)*

![TOBI Hero Key Art](public/art/key-art.jpg)

**Read ahead. Stay composed. Keep dry.**

A stylized 3D stepping-stone crossing game where your keyboard, gamepad, or two thumbs become your runner's feet—leaping across sunlit rivers and floating sky-stones to reach the far Torii gate.

### Play Now
- **Main Title & Full Experience:** https://tobi-weld.vercel.app
- **Zero-Friction Instant Play (YT Playable style):** https://tobi-weld.vercel.app/?mode=flow&crossing=ford&instant=1
- **Try Cloud Crossing (floating sky-stones):** https://tobi-weld.vercel.app/?crossing=cloud&mode=flow&instant=1
- **Try Twister (hold-to-stand):** https://tobi-weld.vercel.app/?crossing=ford&mode=twister&instant=1

---

### Three Tactile Modes
- **Flow** — Tap in cadence to build momentum (`×1`–`×4`), read 2–3 stones ahead, and leap risky Split-Pair shortcuts.
- **Stride** — Ambidexterity & hand-eye coordination: Left hand = Left foot, Right hand = Right foot (with one-legged hops on same-side stones).
- **Twister** — Finger-twister footing: Hold a stone's button to stay planted, stretch to the next stone before lifting off, and catch airborne Leap Gaps.

### The Composure Rule
*Panic sinks you; composure saves you.* A mistimed or wrong press triggers a brief arm-windmilling **Wobble** (`450ms`, or `300ms` on mossy stones). Panic-mashing drops you straight into the water—pausing a split second and pressing the true glyph cleanly pulls off a clutch recovery.

### Controls (Live Hot-Swap)
- **Keyboard:** `A S D F` (Left) + `J K L ;` (Right) · `R` instant retry · `Esc` pause *(unlock **Chaos Keys** for full 26-letter keyboard play)*
- **Gamepad:** `D-Pad` (or `LB/LT + D-Pad L/R` in Settings) + `A B X Y` (auto-detects Xbox / PlayStation / Nintendo glyphs + haptics)
- **Mobile Touch:** Multi-touch 4+4 stone thumb pads (preview on desktop with `?touch=1`)

---

### Local Development & Verification

```bash
npm install
npm run dev       # Start Vite dev server
npm run typecheck # Strict TypeScript check
npm test          # Run 29 Vitest simulation, input & persistence invariant tests
npm run build     # Production Vite bundle
npm run gates     # Full typecheck + unit tests + build + Playwright E2E smoke test
```

### Architecture & Design Docs
- **Design Source of Truth:** [`docs/GDD.md`](docs/GDD.md)
- **Pure 60Hz Simulation:** `src/sim/` (zero Three.js or DOM imports, deterministic seeded RNG)
- **3D Diorama Renderer:** `src/render/` (Three.js, custom GLSL water shader, painterly equirectangular skyboxes + PMREM IBL, selective bloom, drop-in GLB runner hook)
- **Procedural Audio & Haptics:** `src/audio/` (Web Audio API synthesizer + Gamepad vibration)
