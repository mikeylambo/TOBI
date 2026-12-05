# TOBI *(Working Title)*
## Game Design & Build Handoff Document

**Version:** 0.1
**Status:** Preproduction (Pending Design Approval)
**Last Updated:** 2026-12-05
**Primary Platform:** Web (Desktop Browser — Chrome / Safari / Firefox)
**Engine / Stack:** Three.js + TypeScript + Vite (WebGL2, Web Gamepad API, Web Audio API)
✚ **Base Repo:** From scratch (justified in §29.2 — standalone project, no existing workspace repo)
✚ **Universe:** Standalone
✚ **Pipeline Triage Score:** N/A (Standalone — working default)

**Purpose:** This document is the source of truth for the game's intended player experience, systems, content, presentation, and completion criteria.

If implementation details conflict with the intended player experience, preserve the player experience unless a documented technical constraint prevents it.

---

## 0. Executive Summary

### One-Sentence Pitch
A stylized 3D isometric stepping-stone crossing game where players navigate rivers and sky-borne stones by mapping each stone's footwork to dynamic keyboard or gamepad button prompts, distinguished by three tactile footing modes that train speed-reading, ambidexterity, and composure under pressure.

✚ **Tagline:** *READ AHEAD. STAY COMPOSED. KEEP DRY.*

### Player Fantasy
The player should feel like:
An agile, composed parkourist and Zen acrobat reading a treacherous line of stepping stones at speed—gracefully gliding across water and floating sky-stones when locked in, catching impossible balance recoveries when they stumble, and laughing at their own slapstick wipeouts when panic wins.

### Core Experience
The game is fundamentally about:
1. **Speed-reading ahead** — scanning 2–3 stones down the line while executing the current step.
2. **Tactile hand-to-foot connection** — feeling your fingers physically mirror stride, cadence, and two-footed balance.
3. **Composure under error** — resisting panic-mashing during a wobble to recover your footing cleanly.

The player should spend most of their time:
Reading upcoming stone glyphs, choosing safe vs. shortcut lines, and executing rhythmic, ambidextrous, or held button presses to cross from bank to bank (or climb endlessly into the sky).

### ✚ The Bet
> *Does mapping physical stepping-stone footwork directly onto random, left/right-split, and held controller inputs create a tactile mix of parkour flow, ambidextrous tension, and slapstick wipeouts that feels unlike any standard rhythm or typing game?*

Phase 0 of the Build Order (§40) exists to answer this question and nothing more.

### ✚ Competitive Position
| | Closest existing game | How we differ |
|---|---|---|
| Verb | *Typing of the Dead* / *Rhythm Heaven* / *QWOP* | Prompts live spatially on 3D stones you physically leap across; 3 distinct footing rulesets (Tap-Cadence, Left/Right Stride, Hold-to-Stand Twister) rather than pure typing or pure single-button rhythm. |
| Payoff | *Crossy Road* / *Fall Guys* | Composure-based wobble recovery turns mistakes into clutch saves rather than instant punishment; crossings ascend from sunlit water into literal floating *tobi-ishi* sky-stones. |
| Space / structure | Endless lane runners | Combines hand-tuned discrete bank-to-bank crossings (with finish stairs) and an escalating endless ascent. |

### Target Experience
- **Session length:** 2–15 minutes (individual crossing: 25–60 seconds; instant <0.8s retry)
- **Players:** 1 (Single-player)
- **Perspective:** High angled / isometric 3/4 view (3D, non-first-person)
- **Genre:** Arcade Action / Rhythm-Parkour / Tactile Reaction
- **Audience:** Indie arcade players, rhythm/typing/skill-game fans, gamepad & keyboard players seeking a unique tactile challenge
- **Complexity:** Easy to grasp in 10 seconds, high ambidextrous & mechanical mastery ceiling
- **Primary input:** Dual first-class support — Gamepad (4+4 split) and Keyboard (4+4 home-row split, plus unlockable 26-key Chaos Keys)

---

## 1. Design Pillars
Every system should reinforce these.

### Pillar 1 — Hands Are Feet
- **Meaning:** Controller and keyboard inputs physically mirror the character's footwork, balance, and stride rather than acting as abstract menu prompts.
- **Player consequence:** Players build real ambidexterity, finger independence, and tactile intuition—feeling the difference between left/right steps, rhythmic bounds, and two-footed holds.
- **Reject features that:** Add arbitrary secondary combat buttons, complex combo menus, or unergonomic simultaneous finger stretches.

### Pillar 2 — Read Ahead, React Now
- **Meaning:** Every stone's glyph, hazard type, and branching path must be immediately legible 2–3 steps ahead at gameplay camera distance.
- **Player consequence:** Skillful players enter a speed-reading flow state where their eyes are always ahead of their feet.
- **Reject features that:** Clutter stone tops with visual noise, obscure glyphs behind camera angles or particles, or rely on color alone to distinguish hazards.

### Pillar 3 — Composure Over Panic
- **Meaning:** Mistakes are recoverable through calm, deliberate correction—panic-mashing is what actually drops you.
- **Player consequence:** Every stumble becomes a tense, rewarding micro-moment that makes players steadier, while failed saves produce earned, hilarious wipeouts.
- **Reject features that:** Allow blind button-mashing to accidentally succeed, or punish every minor slip with unfair unreactable instant death.

### ✚ Design Laws
1. **Panic sinks you; composure saves you.** A wrong input triggers a brief wobble; any second wrong input during wobble causes an immediate splash/fall, while one clean correct input recovers balance.
2. **Shape and silhouette before color.** Every stone type is identifiable by geometry/motion even in grayscale.
3. **Zero impossible stretches.** In *Twister* mode, consecutive held inputs must always satisfy ergonomic hand-comfort constraints.
4. **Instant restart, zero lecture.** From splash/fall to standing ready on the starting bank takes ≤ 0.8 seconds with one button press (or automatic quick-reset).
5. **Verified, not reported.** A mechanic or mode exists only when proven playable in a running build.

---

## 2. Anti-Pillars
The game should not become:
- **A dry typing test** — Movement, weight, stone physics, and comedic body language must make every step feel physical.
- **A first-person platformer** — Camera must always preserve 3/4 spatial readability and comedic silhouette.
- **Unreadable visual soup** — Water, sky, and effects stay subordinate to pale stones and dark glyphs.
- **Mash-friendly** — Random frantic pressing must never be a viable strategy.
- **Menu-heavy or grind-gated** — Core modes are immediately playable; unlocks reward mastery without walling off fun.

---

## 3. Reference DNA
| Reference | Take | Do Not Take |
|---|---|---|
| Parkour Stepping Stones clip (`@olivernordin1`) | Winding round pale stones, branching pairs, sunlit concrete-and-grass bank with finish stairs, footwork rhythm | First-person POV, shaky handheld camera |
| *Crossy Road* / *Lonely Mountains: Downhill* | Crisp 3/4 diorama 3D readability, snappy restarts, tactile diorama lighting | Voxel art constraint, grid-locked stiff movement |
| *Rhythm Heaven* / *Crypt of the NecroDancer* | Flow-state cadence, clear audio cues that reinforce timing | Strict song-locked fail states where you can't pause on stable stones |
| *Takeshi's Castle* (Skipping Stones) | Slapstick arm-windmilling wobbles, dramatic splashes, joyful comedy in failure | Unfair hidden-trap RNG (every stone hazard here is telegraphed) |

### Reference Weighting
- Parkour footwork & spatial read-ahead: 35%
- Tactile controller/hand-eye design (*Stride* & *Twister*): 40%
- Slapstick physics & diorama charm: 25%

### ✚ Calibration Data
No external frame-data JSON is required; baseline timing targets are calibrated to human visual-reaction + motor-execution benchmarks:
- Average visual choice reaction: ~250–320ms → **Wobble recovery window:** `450ms` (Stable/Sinker), `300ms` (Mossy).
- Comfortable rhythmic cadence: ~110–145 BPM (`410–545ms` per step) → **Flow sweet-spot window:** `±120ms` around landing beat.
- Target the **feel of composed urgency**; adjust windows in playtesting (§31) if testers feel rushed before reading.

---

## 4. Core Loop

### Moment-to-Moment Loop
**Read 2–3 stones ahead** → **Commit to stone/branch** → **Execute mode-specific input** (Tap-cadence / Left-Right Stride / Hold-and-Shift) → **Land (Flow boost / Safe stand / Wobble recovery)** → **Stone reacts (bob, sink, slip)** → **REPEAT**

Duration: 0.4–1.5 seconds per stone.

### Match / Crossing Loop
1. Stand on the starting bank (grassy riverside or stone torii platform); first 3 stones are visible ahead.
2. Execute the first stone's glyph to launch onto the crossing.
3. Traverse 18–32 stones across water (or floating sky-stones), navigating Sinkers, Mossy stones, and Split-Pair shortcuts.
4. Either **Splash/Fall** (slapstick tumble → instant <0.8s retry) or **Reach the far bank stairs** (celebration pose, time/flow/composure medal).
5. **Result screen:** Instant Retry, Next Crossing, Switch Mode, or Enter Endless.

### Session Loop
Pick Crossing + Mode → Attempt & wipe out while learning rhythm/hands → Nail clutch wobble recoveries → Clear bank-to-bank → Chase cleaner medal / try *Stride* or *Twister* on the same crossing / push Endless altitude.

### Long-Term Loop
Master all 3 modes across all 3 discrete crossings → Unlock **Chaos Keys** (Full-Alphabet keyboard modifier) and **Combined Mode** (*Stride + Twister* post-launch/stretch) → Chase personal bests in Endless ascent.

### ✚ Fiction ↔ Mechanics Map
| Mechanic / Mode | Fiction meaning |
|---|---|
| Discrete Crossings (Ford → Spillway → Cloud Crossing) | A parkourist's training ascent from grounded river *tobi-ishi* to literal floating sky-stones |
| Stable Limestone | Anchored river stone — a moment of stillness to breathe and read the line |
| Sinker / Dropper Stone | Loose weathered stone that gives way under weight — demands decisive commitment |
| Mossy Stone | Wet moss-rimmed stone — slippery footing that punishes sloppy timing |
| Split-Pair Stones | Winding natural cluster — safe wide detour vs. athletic shortcut leap |
| Wobble Recovery | Arms windmilling to catch balance on one foot before slipping off |
| Endless Ascent | Endless *tobi-ishi* rising from calm water through mist into sunlit clouds |

---

## 5. Player Goals

### Immediate Goals
- Read the glyph on the next stone (and the one after it).
- Execute the right hand/button cleanly without panicking.
- Decide whether to take a Split-Pair shortcut or play it safe.

### Crossing Goal
Reach the far bank and climb onto the finish stairs without falling into the water/mist.

### Secondary Goals
- **Dry Streak / Composure Bonus:** Complete a crossing with zero wobbles (or zero panic splashes).
- **Flow Chain:** Chain consecutive rhythmic landings to build speed and harmonic audio chimes.
- **Shortcut Mastery:** Take risky Split-Pair stones to beat par time.

### Long-Term Goals
- Clear all 3 crossings in all 3 modes (**Flow**, **Stride**, **Twister**).
- Unlock **Chaos Keys** (Full 26-letter keyboard mode).
- Climb as far as possible in **Endless Crossing** (transitioning from river to sky).

---

## 6. Game Rules
- **Win (Discrete Crossing):** Land on the far bank / finish stairs.
- **Win / Milestone (Endless):** Survive as many stones as possible; set new distance & score records.
- **Loss (Fall / Splash):**
  1. Press a second wrong button while already wobbling (panic-mash), OR
  2. Fail to press the correct button before the wobble timer expires, OR
  3. Remain on a Sinker/Dropper stone after it submerges/drops, OR
  4. *(Twister mode)* Release your planted foot's button before planting the next foot (outside an intentional mid-air leap window).
- **Reset:** Automatic or single-press instant reset to starting bank in ≤ 0.8s.

### Scoring
| Action | Result |
|---|---|
| Standard stone landing | +100 pts |
| Clean Cadence ("Flow") landing | +150 pts + increments Flow Multiplier (up to ×4) |
| Split-Pair shortcut stone | +250 pts + skips 1–2 stones ahead |
| Clutch Wobble Recovery | +200 pts ("COMPOSED!") — resets Flow Multiplier to ×1 (no score penalty) |
| Crossing Clear | +1,000 pts + Speed Bonus + Zero-Wobble Bonus ("DRYSHOD") |

### Important Exceptions
- On the **starting bank**, there is no timer and no penalty—players may inspect the first 3 stones and begin when ready.
- In **Twister mode**, if two consecutive stones are separated by a **Leap Gap** (clearly marked with wind-arc rings), releasing the previous button starts a 350ms airborne leap window where pressing and holding the target button lands cleanly.

✚ **Rule budget:** **4 core rules** to play: *(1) Press the glyph on the next stone, (2) Wrong press = wobble; don't mash—press the right glyph to recover, (3) Cracked stones sink once you land, (4) Reach the far stairs.* Mode-specific twist adds 1 rule each (*Stride*: left hand = left foot, right hand = right foot; *Twister*: hold to stay planted).

---

## 7. Player Verbs
| Verb | Input | Function | Commitment | Major Interaction |
|---|---|---|---|---|
| **Step / Leap** | Stone's assigned key/button (Tap in Flow/Stride; Press-and-Hold in Twister) | Jump from current stone to the target stone | Medium (committed arc ~220–320ms) | Triggers stone bob/sink, Flow cadence check, Split-Pair branch selection |
| **Hold Footing** *(Twister)* | Keep current stone's key/button held | Maintain planted foot on stone | Continuous | Releasing early drops foot; holding two keys stretches character between stones |
| **Recover Balance** | Single clean press of the intended stone's glyph during Wobble | Arrest stumble and lunge onto target stone | High-tension | Second wrong press = immediate splash |
| **Quick Retry** | `R` / `Select (Back)` (or any face button on splash) | Instant reset to starting bank | None | Resets river state in <0.8s |
| **Pause** | `Esc` / `Start` | Pause simulation cleanly | None | Guarded by 10f menu-open buffer |

---

## 8. Controls

### Default Controls — Keyboard (4+4 Home-Row Split)
| Hand / Side | Keys | Spatial Role |
|---|---|---|
| **Left Hand** (Left Foot in *Stride*) | `A`, `S`, `D`, `F` | Left-side stones in *Stride*; full pool in *Flow* & *Twister* |
| **Right Hand** (Right Foot in *Stride*) | `J`, `K`, `L`, `;` | Right-side stones in *Stride*; full pool in *Flow* & *Twister* |
| **System** | `Esc` (Pause), `R` (Instant Retry), `Enter`/`Space` (Confirm UI) | Menu & reset |

*(Unlockable **Chaos Keys** modifier is **Keyboard-only** — labeled "Keyboard Only" in the Hub, suspending Gamepad hot-swap while active — and expands Left Hand to `Q W E R T A S D F G Z X C V B` and Right Hand to `Y U I O P H J K L N M`. Works in all 3 modes; strict L/R hand alternation in Twister keeps all 26 keys 100% ergonomic.)*

### Default Controls — Gamepad (Standard Mapping, 4+4 Split)
| Hand / Side | Buttons (Xbox / PS / Nintendo glyphs auto-detected) | Spatial Role |
|---|---|---|
| **Left Hand** (Left Foot in *Stride*) | `D-Pad Left`, `D-Pad Down`, `D-Pad Up`, `D-Pad Right` *(optional setting: swap D-Pad Up/Down with `LB`/`LT` for Twister comfort)* | Left-side stones in *Stride*; full pool in *Flow* & *Twister* |
| **Right Hand** (Right Foot in *Stride*) | `A / ✕`, `B / ○`, `X / □`, `Y / △` | Right-side stones in *Stride*; full pool in *Flow* & *Twister* |
| **System** | `Start` (Pause), `Select/Back` (Instant Retry) | Menu & reset |

### Input Philosophy
- **Buffering:** `6 frames` (100ms at 60Hz) input buffer for the *next* stone while mid-air, so fast Flow players never feel eaten inputs.
- **Simultaneous inputs:**
  - In *Flow* & *Stride*: Pressing two keys simultaneously counts as a **misstep/mash** (triggers wobble or splash) to enforce clean single-finger discipline.
  - In *Twister*: Holding 2 keys simultaneously is the core **two-footed stance**; holding 3+ keys triggers a tangled wobble.
- **Held inputs:** Ignored for repeat-firing in *Flow*/*Stride* (edge-triggered `onKeyDown`); continuously polled in *Twister* (`isHeld`).
- **Remapping:** Working default — preset toggle for Gamepad Left-hand (`D-Pad 4` vs `LB/LT + D-Pad Left/Right` for *Twister* ergonomics); full custom keybind remapping in post-v1.
- **Analog thresholds:** Triggers (`LT`/`RT`) register as pressed at `> 0.35`, released at `< 0.20` (hysteresis).
- **Controller disconnect:** Auto-pauses gameplay with a clean banner ("Controller disconnected — reconnect or press any key to continue on keyboard").
- **Input during transitions:** `10 frames` (~167ms) menu-open guard so a frantic gameplay press cannot accidentally confirm a menu button.
- **Pause behavior:** Freezes sim clock, water sink timers, and wobble timers completely; on resume in *Twister*, shows a brief "Hold `[KEY]` to resume" prompt so players aren't dropped on unpause.

---

## 9. Movement Specification
*All units in meters (`m`), seconds (`s`), fixed simulation tick rate `60 Hz` (`dt = 1/60s`).*

### Base Movement (Stone-to-Stone Arcs)
- **Standard step distance:** `1.8m – 2.4m` (stone center to center)
- **Shortcut / Leap distance:** `3.2m – 4.0m`
- **Jump arc duration:** `0.24s` (standard step), `0.34s` (shortcut leap), `0.18s` (high Flow ×4 sprint)
- **Jump apex height:** `0.55m` (standard), `1.05m` (shortcut leap)
- **Horizontal interpolation:** Smooth ease-out-quad with slight forward torso lean (`15°–25°` scaled by Flow multiplier)
- **Twister stretch reach:** Up to `2.6m` between planted left and right feet; torso centers between both stones with visible knee bend & balance sway.

### Movement Feel
- **Movement should feel:** Springy, athletic, snappy, and physically grounded—like a real parkourist's weight transferring cleanly from stone to stone.
- **Movement should not feel:** Floaty, sluggish, teleporting, or input-laggy.

### Key Behaviors
- **Starting:** Standing idle on bank with gentle breathing sway; pressing Stone 1 launches immediately with 2f anticipation squash.
- **Landing:** 3f landing compression on knees + stone dips `0.08m` into water with concentric ripple ring.
- **Wobbling:** Character tilts `±22°`, arms windmill rapidly, sweat/water droplets fly, stone tilts toward the water.
- **Recovering:** Snappy forward lunge (`0.18s`) off the wobbling stone directly onto the target stone with a dust/spray puff.
- **Splashing / Falling:** Unconstrained procedural tumble (`angularVelocity` + gravity `18 m/s²`), limbs flailing, big stylized water plume (River crossings) or swirling cloud burst (Cloud Crossing).

---

## 10. Game Feel Bible

### Standard Step / Flow Bound
- **Fantasy:** Effortless parkour grace—touching down and springing forward in one fluid motion.
- **Startup:** 2f knee dip and torso lean toward target stone.
- **Active moment:** Crisp parabolic hop; trailing foot kicks lightly; subtle motion ribbon at Flow ×3+.
- **Impact:** Stone dips `0.08m` and springs back; crisp limestone *clack* + pitched marimba/wooden chime that ascends a pentatonic scale with Flow chain; subtle water ripple.
- **Recovery:** Immediate—6f input buffer allows chaining the next step on the exact landing frame.
- **Success should feel:** Hypnotic, crisp, weightless yet grounded.
- **Failure should feel:** Immediate loss of rhythm—arms flailing, stone tipping.
- **Must never feel:** Mushy, delayed, or unresponsive.

### Wobble & Composure Recovery
- **Fantasy:** Catching yourself on the edge of a wet rock when you almost slipped.
- **Startup:** Wrong press triggers immediate `3f` hitstop, comical *skrrt/slip* audio cue, character tilts sideways with windmilling arms, stone flashes subtle amber rim + wobbles.
- **Active moment:** `450ms` window (`300ms` on Mossy). Slowed subtle heartbeat/creak tension cue.
- **Impact (Recovery):** Pressing the true glyph snaps character into a heroic lunging save—crisp snare/clap chime, `"COMPOSED!"` micro-callout, brief camera punch-in.
- **Impact (Fail / Mash):** Immediate comedic ragdoll-style flop into water/mist, huge splash plume, hollow comedic *PLOP-SPLASH*, `6f` hitstop on water entry.
- **Must never feel:** Unclear *why* you wobbled (the wrong key briefly shakes red on HUD/character while the true stone's glyph pulses).

### Twister Two-Footed Hold & Stretch
- **Fantasy:** Literally walking your fingers across stepping stones while your character balances between them.
- **Startup:** Planting second foot while holding first stretches character's legs across both stones.
- **Active moment:** Both stones gently bob under shared weight; character sways slightly; releasing the trailing foot snaps weight cleanly onto the front stone.
- **Failure:** Releasing the planted foot too early makes that leg slip off the stone into a hilarious splits-splash.

### ✚ Impact Scale
| Event tier | Hitstop | Camera Shake | Visual Flash / Juice | Audio | Haptic (Gamepad) |
|---|---|---|---|---|---|
| **Light** (Standard step) | 0f | None | Stone dip + ripple ring | Stone clack + soft splash | Light pulse (0.15, 25ms) |
| **Medium** (Flow ×3+ / Shortcut) | 2f | 1.5px micro-kick | Pentatonic chime + wind trail | Brighter harmonic clack | Medium tap (0.35, 40ms) |
| **Heavy** (Wobble trigger / Clutch Save) | 3f | 3px lateral jolt | Amber stone rim / recovery burst | Slip creak / crisp clap | Sharp buzz (0.55, 70ms) |
| **Climax** (Splash / Crossing Clear) | 5f | 5px damped shake | Big water plume / confetti petals | Big splash / temple bell chord | Strong rumble (0.85, 160ms) |

---

## 11. Interaction Model (Stones & Hazards)
*(No combat; core interaction is Player Footwork ↔ Stone Hazards & Mode Rules.)*

### ✚ Tell Table (Stone Hazards & States)
Shape and motion carry the read first; color supports it.

| Stone / State | Telegraph / Window | Visual Tell (Shape / Motion) | Audio Tell | Player Response |
|---|---|---|---|---|
| **Stable Limestone** | Always visible | Wide flat octagon/circle, pale warm stone, sits steady | Dry stone *clack* | Safe to pause & read ahead |
| **Sinker / Dropper** | `1.2s` after landing (`0.9s` in Cloud Crossing) | Visible fracture cracks across top + jagged rim; shudders & visibly sinks/drops with bubbles/pebbles once stepped on | Low hollow rumble + bubbling/pebble fall | Step off before it submerges/drops |
| **Mossy Stone** | Always visible | Fluffy 3D moss tufts around rim + wet sheen; narrows wobble recovery to `300ms` | Damp squelch-clack | Prioritize clean, unhurried accuracy |
| **Split-Pair Shortcut** | Always visible (2 stones ahead) | Side-by-side pair: wide flat stone (safe) vs. smaller elevated stone with subtle golden wind-rings (shortcut) | Higher chime on shortcut | Choose safe route or leap shortcut for +250 pts & skip |
| **Twister Leap Gap** | Always visible (Twister only) | Wider gap (`>2.6m`) with glowing wind-arc chevrons between stones | Whoosh on jump | Release previous key & press-hold next mid-air (`350ms` window) |

### Player States
| State | Can Step | Can Recover | Vulnerable to Sink | Exit |
|---|---|---|---|---|
| **BankIdle** | Yes (Stone 1) | N/A | No | Valid input for Stone 1 |
| **Grounded** | Yes | N/A | Yes (if Sinker) | Valid next input / Wrong input → Wobble / Sink timeout → Falling |
| **Airborne** | Buffered (6f) | No | No | Arc complete → Grounded |
| **Stretching** *(Twister)* | Yes (release back foot to complete step, or release front foot to settle back onto back stone) | N/A | Yes (either foot) | Release back foot → Grounded on front / Release front foot → Grounded on back / Release both → Falling |
| **Wobbling** | No (only recovery input) | Yes (`450ms` / `300ms`) | Yes (2× sink rate) | Correct glyph → Airborne (Flow/Stride) or Stretching (Twister, while keeping current stone held) / Wrong glyph or timeout → Falling |
| **Falling / Splashed** | No (Retry only) | No | N/A | Auto-reset (`0.8s`) or Retry press → BankIdle |
| **Cleared** | No | No | No | Results UI |

#### Twister Edge-Case State Rules *(Builder-check calls)*
1. **Wobble while holding Stone N:** Player stays holding Stone N during the wobble; pressing-and-holding Stone N+1 recovers cleanly into `Stretching`.
2. **Tangled wobble (3+ keys held):** Releasing the erroneous extra key recovers cleanly; pressing another wrong key or letting the wobble timer expire splashes.
3. **Releasing front foot while `Stretching`:** Gracefully pulls the foot back and settles onto Stone N (no unfair splash).
4. **Leap Gaps (`>2.6m`, including Split-Pair shortcuts):** Releasing Stone N enters `Airborne` (`350ms` catch window); pressing-and-holding the target stone lands cleanly. (On a Split-Pair where a normal-distance Safe stone sits alongside a Leap-Gap Shortcut, pressing-and-holding the Safe stone enters `Stretching`, while releasing Stone N commits to the Leap-Gap airborne window for the Shortcut.)

---

## 12. Resources

### Flow Chain (Momentum Multiplier)
- **Range:** `0` to `4` (Multiplier `×1` to `×4`)
- **Generated by:** Landing within the cadence sweet-spot (`≤ 550ms` between consecutive clean steps, no wobbles): +1 per 3 clean steps.
- **Spent on / Effect:** Increases score multiplier (`×1 → ×2 → ×3 → ×4`), tightens jump arc duration slightly (`0.24s → 0.18s`), unlocks ascending pentatonic chime harmony and subtle footstep wind-ribbon VFX.
- **Lost by:** Pausing >1.2s on a stone drops chain by 1 tier; triggering a Wobble resets chain to `×1` (not punished further if recovered!).
- **Purpose:** Rewards players who read ahead and stay in rhythmic flow without punishing beginners who need to breathe on stable stones.

---

## 13. Characters & Content Units

### Roster Philosophy
Single stylized agile parkourist/runner in v1—keeps 100% of animation craft focused on ultra-readable legs, left/right foot clarity, arms-windmilling wobbles, and comedic flops.

### ✚ Content Unit Definitions
- **One Stone Type** = 1 distinct 3D mesh silhouette + 1 material/color accent + 1 landing behavior rule + 1 distinct audio cue.
- **One Crossing** = 1 environment palette/lighting preset + 1 water/sky backdrop shader + 1 stone-generator parameter profile (length, hazard weights, gap range) + 1 ambient soundscape.

### Readability Rules
- **Playable Runner:** Always wears a crisp, high-contrast tunic/hoodie silhouette with **distinct left/right shoe accents** (e.g., subtle teal left / coral right trim in *Stride* mode) so players can visually confirm which foot is planted at a glance.
- **Measurable readability test:** Runner silhouette and stone glyphs must remain clearly legible at 1280×720 windowed resolution from gameplay camera distance; button glyphs render at ≥ `36px` effective screen height on the next 3 stones.

---

## 14. AI / NPC Design
Not applicable for v1 (pure single-player skill/arcade game). *(Optional post-v1: Ghost replay of your own Personal Best run.)*

---

## 15. Camera

### Default Camera
- **Perspective:** High angled / isometric-like 3/4 perspective (`PerspectiveCamera` with narrow `34° FOV` for crisp diorama feel without harsh distortion)
- **Pitch:** `42°` downward tilt, slight `12°` horizontal angle so the river/sky path reads diagonally/forward-upward across the screen
- **Tracking target:** Smoothly leads `2.2m` *ahead* of the player along the crossing axis so the next **3–4 stones** are always centered in the upper-middle play area.
- **Smoothing:** Exponential damp (`lambda = 6.5`) on forward axis, tighter (`lambda = 4.0`) on lateral axis so split paths don't jerk the camera.

### Camera Priorities
1. Next 3 upcoming stones and their glyphs (always unobstructed).
2. Player's current stone and footwork silhouette.
3. Sense of progress toward the far bank stairs (or ascending clouds in Cloud Crossing / Endless).

### Special Camera States
| Event | Camera Response |
|---|---|
| Wobble | Subtle `3px` lateral jolt + slight FOV tighten (`34° → 32°`) |
| Clutch Save | Brief `2px` forward punch, eases back to `34°` |
| Splash / Fall | Camera holds briefly (`0.35s`) on the splash/tumble before crisp wipe-reset back to start |
| Crossing Clear | Smoothly orbits slightly lower to frame the runner celebrating on the finish stairs |

---

## 16. Levels / Crossings / World

### Level Design Philosophy
Each crossing uses **one shared, deterministically seeded stone DAG** per crossing/seed with a **mode-specific glyph-assignment pass** (so *Flow*, *Stride*, and *Twister* genuinely play on the exact same river/sky geometry). Standard consecutive stones sit `1.8m–2.4m` apart. **Split-Pair shortcuts** are parallel DAG branches: a shortcut stone placed `3.2m–4.0m` ahead that bypasses 1–2 intermediate safe stones and rejoins the main line after them (playing as a long jump in *Flow*/*Stride* and an optional marked Leap Gap in *Twister*).

### Standard Metrics
- **Discrete Crossing length:** 18 stones (*Calm Ford*) → 24 stones (*Mossy Spillway*) → 28 stones (*Cloud Crossing*).
- **Traversal time:** ~18–45 seconds per crossing.
- **Sightline philosophy:** Always show 3–4 stones ahead; never spawn a glyph off-screen or occluded by props.

### Discrete Crossings (v1 — 3 Crossings)

#### Crossing 1 — Calm Ford
- **Fantasy:** Sunlit stone garden river crossing (directly inspired by the reference photo).
- **Gameplay identity:** Teaches read-ahead, rhythm, and composure recovery.
- **Stone mix:** 75% Stable Limestone, 25% Sinker. No Mossy, no Split-Pairs until the final 5 stones (1 optional Split-Pair teaser).
- **Visual identity:** Bright daylight, lush green grassy banks, wooden/concrete finish stairs, clear jade-teal water with gentle ripples.

#### Crossing 2 — Mossy Spillway
- **Fantasy:** Faster-moving concrete spillway with weathered, moss-rimmed stones and branching clusters.
- **Gameplay identity:** Introduces risk/reward route choices (Split-Pairs) and precision timing (Mossy stones).
- **Stone mix:** 35% Stable, 30% Sinker, 20% Mossy, 15% Split-Pairs.
- **Visual identity:** Crisp late-afternoon sun, faster-flowing white-streaked spillway current, warm amber reflections.

#### Crossing 3 — Cloud Crossing *(Literal Tobi-Ishi)*
- **Fantasy:** Stepping stones literally levitating across a sunlit mountain gorge above a sea of clouds!
- **Gameplay identity:** Peak v1 test—all 4 stone types, tighter Sinker/Dropper timers (`0.9s`), dynamic bobbing altitude, and exhilarating skyward leaps.
- **Stone mix:** 20% Stable, 35% Dropper (plummets into mist when stepped on), 25% Mossy, 20% Split-Pairs.
- **Visual identity:** Golden-hour sky, drifting volumetric-style low-poly clouds below, floating stone lanterns, gentle upward wind motes, temple stairs waiting on the far cliff.

### Endless Crossing (Ascent)
- Starts at river level (*Calm Ford* palette) and seamlessly **rises in altitude** every 20 stones: River (0–19) → Swift Spillway (20–39) → Mist Gorge (40–59) → Literal Floating Sky-Stones (60+), smoothly blending lighting, sky, and water-to-cloud backdrop while escalating hazard density.

---

## 17. Progression

### Within-Session Progression
- Completing a crossing awards Bronze / Silver / Gold ("DRYSHOD") medals based on clear + time + zero-wobble composure.
- All **3 Modes** (*Flow*, *Stride*, *Twister*) and **Endless** are unlocked from the start so players can immediately explore what excites them.

### Permanent Progression
- **Chaos Keys Unlock:** Clearing any 2 crossings (or reaching 30 stones in Endless) unlocks the **Chaos Keys** (Full 26-letter Keyboard) toggle.
- Tracks best time, highest Flow chain, and Dryshod medal per Crossing × Mode, plus Endless high score per Mode.

### Unlock Philosophy
- **Unlocks should provide:** Fun remix modifiers and mastery badges.
- **Unlocks should not:** Gate core modes, require grinding currencies, or add stat upgrades that break fairness.

---

## 18. Modes (All 3 Ship in v1)

### Mode 1 — Flow *(Tap & Cadence)* — **v1**
- **Players:** 1
- **Objective:** Cross cleanly while building rhythmic Flow momentum.
- **Rules:** Any of the 8 active inputs can appear on any stone. Single tap to leap; rhythmic chaining builds Flow ×1–×4. Wrong press → Wobble (`450ms`).
- **Differences from core:** Baseline ruleset; most accessible entry point.

### Mode 2 — Stride *(Left-Foot / Right-Foot)* — **v1**
- **Players:** 1
- **Objective:** Train ambidexterity and spatial hand-eye coordination.
- **Rules:** Stones on the left half of the path (tinted cool-slate rim / left-foot icon) require **Left-hand inputs** (`A S D F` / `D-Pad`); stones on the right half (warm-terracotta rim / right-foot icon) require **Right-hand inputs** (`J K L ;` / `A B X Y`). Consecutive stones on the same side trigger a playful **one-legged hop** animation.
- **Differences from core:** Stone generator biases toward alternating left/right zig-zags with intentional occasional same-side hops.

### Mode 3 — Twister *(Hold to Stand)* — **v1**
- **Players:** 1
- **Objective:** Tactile two-footed finger-twister across the stones.
- **Rules:** Standing on a stone requires **holding** its input down. To step onto the next stone, press and hold the next stone's input *before* releasing the previous one (character visibly stretches between both stones until you release the trailing foot). Marked **Leap Gaps** (`>2.6m`, including Split-Pair shortcuts) allow releasing the previous key and catching the next key mid-air (`350ms` window).
- **Differences from core:** Enforces **strict Left-Hand ↔ Right-Hand alternation** on every non-Leap-Gap step (including across Split-Pair merges). This guarantees 100% standard Gamepad (`D-Pad + ABXY`) compatibility, zero impossible stretches, seamless mid-run Keyboard ↔ Gamepad hot-swap, and full ergonomic support even with 26-letter *Chaos Keys*.

*(Post-launch stretch: **Stride + Twister Combined** and **Ghost Replays**.)*

---

## 19. Difficulty

### Philosophy
- **Difficulty should test:** Speed-reading ahead, composure during wobbles, ambidextrous coordination, and route choice.
- **It should not require:** Memorizing hidden traps, frame-perfect 1f inputs, or painful hand contortions.

### ✚ Pacing Curve (Endless & Discrete Escalation)
| Stage / Stone # | Sinker Timer | Hazard Weight (Non-Stable) | Split-Pairs | What Player Should Be Learning |
|---|---|---|---|---|
| Stones 1–8 (*Calm Ford*) | `1.35s` | 20% (Sinkers only) | 0% | Reading 2 stones ahead + Wobble recovery |
| Stones 9–18 (*Calm Ford*) | `1.20s` | 35% (Sinkers) | 10% | Balancing pause vs. commitment |
| Stones 19–35 (*Spillway*) | `1.10s` | 60% (Sinkers + Mossy) | 18% | Risk/reward shortcut reading + clean accuracy on Mossy |
| Stones 36–60 (*Cloud Crossing*) | `0.95s` | 75% (Droppers + Mossy) | 22% | High-speed composure + sky-stone rhythm |
| Stones 60+ (*Endless Sky*) | Floors at `0.80s` | Caps at 85% | 25% | Pure flow-state endurance |

✚ **Spawn / Generation Rules:**
- Never assign the identical key/button to two immediately consecutive stones in *Twister* mode (and avoid >2 repeats in a row in *Flow*).
- First 2 stones of every crossing are always **Stable** so the player enters cleanly.
- Split-Pair stones always share distinct, non-conflicting glyphs (never the same key on both branches!).

---

## 20. UX Flow

### Master Flow
```
BOOT (WebGL + Audio unlock on first press)
 ↓
TITLE (Live sunlit 3D river diorama in background — press any key/button)
 ↓
MAIN HUB (Select Mode: Flow / Stride / Twister | Select Crossing: Calm Ford / Mossy Spillway / Cloud Crossing / Endless | Toggle: Chaos Keys if unlocked)
 ↓
GAMEPLAY (BankIdle → Active Crossing → Splash/Auto-Reset OR Far Bank Clear)
 ↓
RESULTS (Time, Score, Flow Max, Dryshod Medal)
 ├─ NEXT CROSSING
 ├─ RETRY (Instant)
 ├─ SWITCH MODE
 └─ HUB
```

### Edge Cases
- **Controller / Keyboard hot-swap:** Seamlessly switches displayed stone glyphs (e.g. `A S D F` ↔ `D-Pad / ABXY`) the instant input is detected from the other device—even mid-run!
- **Focus loss / Tab switch:** Auto-pauses simulation cleanly.
- **Audio autoplay policy:** Initializes Web Audio context on first key/button/click.
- **Corrupted `localStorage`:** Falls back cleanly to fresh defaults without crashing.

---

## 21. UI / HUD

### Information Hierarchy
1. **Diegetic stone glyphs** on the next 3 stones (world-space, highest visual contrast).
2. **Wobble / Sink danger cues** (diegetic stone tilt/shudder + character arm-flail).
3. **Minimal HUD:** Progress/Distance, Flow Multiplier, Timer.

### HUD Elements
| Element | Purpose | Location | Visibility |
|---|---|---|---|
| Progress Bar / Stone Count | Distance to far bank (or Endless stone count) | Top-center | Always in gameplay |
| Flow Badge (`×1`–`×4`) | Current cadence multiplier | Top-right | Appears at ×2+ |
| Mode & Device Pill | Subtle reminder (`STRIDE` / `TWISTER` + Gamepad/KB icon) | Top-left | Always in gameplay |
| Micro-Callout | `"COMPOSED!"` / `"SHORTCUT!"` / `"FLOW ×4!"` | Near runner (brief 0.7s fade) | On event only |

✚ **HUD budget:** Top-center progress, top-right Flow badge, top-left mode pill, and brief diegetic callouts. **Nothing else.** No sprawling key-legend panels cluttering gameplay once onboarding fades.

### UI Style
- **Shape language:** Rounded river-stone pills, clean ink borders, generous negative space.
- **Typography:** Bold geometric sans-serif (`Inter` / `Space Grotesk` or bundled clean webfont) with heavy glyph legibility on stones.
- **Motion:** Crisp 120ms ease-out transitions; zero sluggish menus.

### ✚ Glossary
| Term | Meaning |
|---|---|
| **Flow** | Tap-and-cadence mode, and the rhythmic chain multiplier (`×1`–`×4`) |
| **Stride** | Left-hand = left foot, right-hand = right foot ambidexterity mode |
| **Twister** | Hold-to-stand finger-twister mode |
| **Wobble** | Recoverable stumble state triggered by a wrong press |
| **Composed** | Recovering cleanly from a Wobble without mashing |
| **Dryshod** | Clearing a crossing with zero wobbles and zero falls |
| **Chaos Keys** | Unlockable 26-letter full-keyboard modifier |

---

## 22. Tutorial / Onboarding

### Player Should Learn
Within **15 seconds**, a new player understands:
1. Pressing the glyph on the next stone jumps you there.
2. Wrong press = Wobble; stay calm and press the true glyph to recover (mashing drops you).
3. Cracked stones sink; reach the far stairs.

### Teaching Order (Diegetic, No Walls of Text)
1. On **BankIdle**, Stone 1 pulses gently with a tiny floating prompt above it (`PRESS [A]`). Fades permanently once stepped on.
2. First time a player triggers a **Wobble**, a brief 1-line micro-tip appears: *"Don't mash — press `[KEY]` to recover!"* Retires after their first successful recovery.
3. First time entering **Stride** or **Twister**, a 1-line diegetic banner on the bank explains the single extra rule (*"Left hand = Left foot · Right hand = Right foot"* / *"Hold to stay planted — press next before lifting"*), fading once they step onto Stone 2.

---

## 23. Visual Direction

### Visual Thesis
A sunlit, tactile low-poly diorama inspired by Japanese river-garden *tobi-ishi* and sunlit parkour spillways—evolving from tranquil jade water to golden-hour floating sky-stones. Everything is built for instant speed-reading: dark ink-like glyphs on pale flat limestone, warm stylized lighting, and expressive silhouette comedy.

### Character Art
- **Proportions:** Stylized agile proportions (~1.6m tall, slightly exaggerated feet/shoes and arms so foot-plants and arm-windmilling read clearly from 42° above).
- **Shape language:** Clean faceted low-poly forms with distinct articulated limbs (torso, head, L/R upper+lower legs, L/R arms).
- **Materials:** Matte stylized diffuse with crisp rim highlight; subtle L/R shoe color accent.

### Environment Art
- **Geometry:** Low-poly organic beveled stones, sculpted grassy/concrete banks, wooden/stone finish stairs, stylized water plane with vertex/shader ripples, drifting cloud clusters in Cloud Crossing.
- **Lighting:** Warm directional sunlight + cool sky hemisphere fill + soft grounded contact shadows under every stone and foot.
- **Color:** Deep jade-teal water (`#1E5B63`), warm pale limestone (`#F2EDE2`), lush moss (`#4A8C4F`), golden-hour amber/coral (`#F2994A`) in Cloud Crossing.

✚ **Value contrast rule:** Water and sky backdrops sit mid-to-dark; stepping stones are always the brightest flat surfaces; button glyphs are deep ink-charcoal (`#1A1D21`) stamped cleanly onto stone tops.

### Rendering Recipe
- Three.js `WebGLRenderer` with ACES Filmic tone mapping, soft PCF shadow map (`1024×1024` directional light following player), custom lightweight animated water ripple shader, crisp `CanvasTexture` glyph decals baked per key/gamepad icon (with high-DPI mipmaps so glyphs stay razor-sharp at 42° pitch), and subtle distance fog for Cloud Crossing depth.

### ✚ Asset Pipeline
100% procedural Three.js geometry + high-DPI procedural `CanvasTexture` glyphs + Web Audio synthesis for v1—zero external asset loading bottlenecks, instantly replaceable with custom GLB meshes later without touching simulation logic.

### Visual Anti-Targets
- Avoid photorealistic murky textures that hide button glyphs.
- Avoid neon/bloom overload that fatigues eyes during speed-reading.
- Avoid cluttered foreground trees/props that ever pass between the camera and stones.

---

## 24. Animation Direction

### Animation Philosophy
1. Gameplay readability (which foot is planted, whether you're wobbling, where you're leaping)
2. Responsiveness (snappy 2f startup, immediate reaction)
3. Personality & slapstick comedy
4. Realism

### Required Procedural Animation Set
- `BankIdle` (gentle breathing + looking down the river)
- `JumpArc` (lean forward, trailing leg kick, squash-and-stretch)
- `Land` (knee compression + stone dip sync)
- `OneLegHop` (*Stride* same-side consecutive stones)
- `TwisterStretch` (procedural 2-foot IK pinning left foot to Stone A and right foot to Stone B!)
- `Wobble` (torso tilt + fast arm windmilling)
- `ClutchSave` (dramatic forward recovery lunge)
- `SplashTumble` (spinning flail + water splash / cloud plunge)
- `VictoryStairs` (jog up finish stairs + joyful fist pump)

---

## 25. VFX Direction
- **Standard Landing:** Concentric expanding white water-ripple ring around stone + 3–4 tiny water droplets.
- **Flow ×3+:** Subtle translucent wind-ribbon trailing the runner's feet.
- **Sinker Warning:** Rising water bubbles + tiny stone crumbles falling off edges.
- **Wobble:** Cartoon sweat/water droplets + warm amber ring around the tilting stone.
- **Clutch Save:** Crisp radial white ring burst + `"COMPOSED!"` pop.
- **✚ Signature Effect:** **The Slapstick Splash Plume** — tall, stylized multi-ring crown splash + floating bubbles (in river) or dramatic cartoon cloud-poof ring (in Cloud Crossing), with Reduced-Motion mode toning down camera shake while keeping the splash readable.

---

## 26. Audio Direction

### Audio Thesis
Tactile, organic percussion meets meditative Zen chimes—every step sounds like real stone and water, scaling into a joyful pentatonic melody when you hit Flow, punctuated by unmistakable slapstick splashes.

### Music
- **Genres:** Minimalist ambient marimba / plucked koto-style procedural backing + gentle river/wind ambience.
- **Adaptive behavior:** Calm ambient water/wind at Flow ×1; soft rhythmic pulse fades in at Flow ×2–×4; subtly swells with airy chimes as you ascend into Cloud Crossing. Separate Music and SFX volume sliders.

### SFX Cue Sheet (Procedural Web Audio — Distinct Timbre Rule)
- **Stable Land:** Crisp dry limestone *clack* + pitched pentatonic marimba note (ascends with Flow).
- **Sinker Land:** Deeper hollow *thud* + rising bubble/crumble rattle as timer runs down.
- **Mossy Land:** Soft wet *squish-tap*.
- **Shortcut Land:** Bright harmonic double-chime + airy *whoosh*.
- **Wobble:** Quick comical *skrrt/slip* pitch-slide + tense low woodblock tick.
- **Clutch Save:** Crisp snappy *clap* + warm resolving chord.
- **Splash / Sky Fall:** Big frothy filtered-noise *SPLASH* (river) or descending comical whistle + soft cloud *POOF* (sky).
- **Crossing Clear:** Resonant temple bell / warm major pentatonic flourish.

### ✚ Mix
SFX sits +3 dB above ambient music; Splash and Clear stingers duck ambient bed by 5 dB for 400ms.

---

## 27. Haptics (Web Gamepad `vibrationActuator`)
| Event | Intensity (Weak / Strong) | Duration | Pattern |
|---|---|---|---|
| Standard Land | 0.15 / 0.05 | 25ms | Single crisp tap |
| Flow Shortcut | 0.35 / 0.15 | 40ms | Snappy double-tap |
| Wobble Trigger | 0.60 / 0.30 | 75ms | Off-balance shudder |
| Splash / Fall | 0.40 / 0.85 | 160ms | Heavy thud fade |
| Crossing Clear | 0.30 / 0.30 | 100ms | Warm pulse |

*(Gracefully skipped on browsers/controllers without haptic support; toggleable in Settings.)*

---

## 28. Content Matrix (v1)
| Category | Item | Sim Logic | 3D Procedural Art | VFX | Audio | Status |
|---|---|---|---|---|---|---|
| **Modes** | Flow, Stride, Twister | All 3 | Shared + L/R shoes + IK stretch | Shared | Shared | Planned |
| **Stones** | Stable, Sinker, Mossy, Split-Pair | All 4 | 4 distinct silhouettes | 4 cues | 4 cues | Planned |
| **Crossings** | Calm Ford, Mossy Spillway, Cloud Crossing, Endless | Seeded gen | 3 biomes + seamless Endless blend | Water + Sky | 3 soundscapes | Planned |
| **UI** | Title, Hub, HUD, Pause, Results, Settings | Screen state | Stone-pill CSS UI | Transitions | UI clicks | Planned |

---

## 29. Technical Design

### 29.1 Technology
- **Engine / Renderer:** `Three.js` (WebGL2)
- **Language:** `TypeScript` (strict mode)
- **Bundler / Dev Server:** `Vite`
- **Testing:** `Vitest` (unit + headless simulation invariants) + Playwright (E2E smoke test)
- **Physics:** Custom deterministic fixed-timestep (`60Hz`) kinematic arc + procedural wobble/tumble simulation (no bloated external physics engine needed)
- **Audio:** Procedural `Web Audio API` synthesizer
- **Persistence:** `localStorage` with schema versioning & fallback

### ✚ 29.2 Foundation & Reuse
**Base:** From scratch inside `/Users/mikeparker/.gemini/antigravity/scratch/tobi` (standalone project, no active workspace or donor repo available in this environment).

**Why from scratch (and why Approach #1 won over Canvas 2D and Unity):**
- **Three.js + TypeScript + Vite (Chosen):** Gives real 3D stone dipping/tilting, articulated 2-foot procedural IK stretching for *Twister* mode, effortless River-to-Cloud Crossing altitude transitions, native Keyboard + Web Gamepad API, and an instant browser playtest loop.
- **2.5D Canvas (Rejected):** Harder to sell 3D stone tilt/sink depth, 2-legged stretches, and skyward floating-stone perspective.
- **Unity (Rejected):** Slower editor-bound iteration loop for building and playtesting together right now.

### 29.3 Architecture Principles
1. **Simulation completely decoupled from rendering:** `src/sim/` runs purely in TypeScript at fixed `60Hz` with zero Three.js or DOM imports—100% unit-testable headlessly.
2. **One source of truth:** `GameState` owns all authoritative gameplay state; renderer (`src/render/`) and audio (`src/audio/`) only read state and subscribe to sim events.
3. **Data-driven tuning:** All timers, distances, and weights live in `src/sim/tuning.ts`.
4. **Input abstraction:** `src/input/` normalizes Keyboard and Gamepad into abstract logical slots (`L0..L3`, `R0..R3`, or `KEY_A..KEY_Z` in Chaos Keys) + tracks active device for instant glyph hot-swapping.
5. **Seeded RNG only inside simulation:** Mulberry32 PRNG for deterministic river generation and reproducible tests; `Math.random()` allowed only for cosmetic particles.
6. **Dev hook (`window.__GAME`):** Exposes state snapshot, mode/crossing jump, and headless step control for automated verification.

---

## 30. Source-of-Truth Rules
| Data | Owner |
|---|---|
| Gameplay numbers & timers | `src/sim/tuning.ts` |
| Crossing & stone definitions | `src/sim/crossings.ts` |
| Active run state (player, stones, timers, score) | `src/sim/engine.ts` |
| Input device state & glyph mapping | `src/input/inputManager.ts` |
| Best scores, medals, unlocks, settings | `src/persistence/saveStore.ts` |
| Active screen / modal state | `src/ui/screenController.ts` |

---

## 31. Tuning

### ✚ Tuning Table
| Group | Name | Value | Status | Why / reference |
|---|---|---|---|---|
| Sim | `TICK_HZ` | `60` | LOCKED | Deterministic fixed timestep |
| Input | `INPUT_BUFFER_FRAMES` | `6` (100ms) | provisional | Snappy Flow chaining without accidental double-steps |
| Input | `MENU_GUARD_FRAMES` | `10` (167ms) | LOCKED | Prevents gameplay press from confirming pause/results |
| Movement | `STEP_DURATION_BASE` | `0.24s` | provisional | Crisp parkour hop; scales down to `0.18s` at Flow ×4 |
| Movement | `SHORTCUT_DURATION` | `0.34s` | provisional | Higher, more dramatic leap arc |
| Wobble | `WOBBLE_WINDOW_STD` | `0.45s` | provisional | Enough to stop, read glyph, and recover with composure |
| Wobble | `WOBBLE_WINDOW_MOSSY` | `0.30s` | provisional | Rewards clean precision on slippery stones |
| Sinker | `SINK_TIME_FORD` | `1.35s` | provisional | Forgiving intro commitment window |
| Sinker | `SINK_TIME_CLOUD` | `0.95s` | provisional | Tense sky-stone pace |
| Twister | `TWISTER_LEAP_WINDOW` | `0.35s` | provisional | Mid-air catch window on marked Leap Gaps |
| Reset | `SPLASH_RESET_DELAY` | `0.75s` | provisional | Fast enough to feel effortless, long enough to enjoy the splash |
| Flow | `FLOW_CADENCE_MAX_GAP` | `0.55s` | provisional | Keeps Flow rewarding without forcing frantic rushing |

---

## 32. Debug / Development Tools
- URL query flags for fast testing: `?mode=flow|stride|twister`, `?crossing=ford|spillway|cloud|endless`, `?seed=12345`, `?chaos=1`, `?debug=1`.
- `?debug=1` overlay shows FPS, current player state, wobble/sink timers, active held slots, and seed.
- `window.__GAME.step(frames)` allows deterministic headless stepping in tests.

---

## 33. Telemetry / Playtest Metrics
| Metric | Target |
|---|---|
| First-crossing clear rate (Calm Ford, Flow) | ≥ 75% within first 5 attempts |
| Wobble clutch-save rate (after first 3 runs) | 30%–55% (proves composure recovery is genuinely achievable, not fake) |
| Panic-mash splash rate | Noticeably higher on attempt 1 than attempt 5 (proves the lesson lands!) |
| Twister impossible-stretch rate | `0%` (enforced by automated generator invariant test) |
| Frame time on desktop Chrome | ≤ 8ms (locked 60fps) |

---

## 34. Playtest Questions
- **Comprehension:** Did you immediately realize you could recover from a Wobble by staying calm instead of mashing?
- **Ambidexterity (*Stride*):** Did your left/right hands naturally sync with the runner's left/right feet, or did any glyph placement feel confusing?
- **Tactile Feel (*Twister*):** Did holding and shifting fingers feel playful and physical, or did any sequence feel physically awkward?
- **Visual Arc:** How did the transition from river stones to floating *Cloud Crossing* stones feel?
- **Motivation:** Which mode made you hit Retry the fastest?

---

## 35. Accessibility
- **Shape + Motion over Color:** Every stone type and *Stride* left/right indicator uses distinct geometry/icons, not color alone.
- **Reduced Motion toggle:** Disables camera shake and reduces tumble spin while keeping all gameplay tells intact.
- **Extended Wobble Assist toggle:** Increases wobble recovery window by +40% (`0.45s → 0.63s`) for players wanting a more meditative pace.
- **Gamepad Left-Hand Ergonomics toggle:** Switch *Stride/Twister* left-hand buttons between `D-Pad 4` and `LB/LT + D-Pad L/R`.
- **Volume controls:** Independent Master, SFX, and Ambient Music sliders + Haptics toggle.

---

## 36. Performance Targets
- **Target Hardware:** Any modern desktop/laptop browser (2019+ MacBook/Windows laptop with integrated graphics).
- **FPS:** Locked `60 FPS` (`≤ 16.6ms` frame budget; sim step `≤ 1ms`).
- **Load time:** `< 1.5s` initial load (all procedural geometry & Web Audio, bundle `< 1.5MB` gzipped).
- **Draw calls:** `< 80` active draw calls during gameplay (instanced ripples/particles, pooled stone meshes).

---

## 37. Save / Persistence
- Stored in `localStorage` under `tobi_save_v1`.
- Saves on Crossing Clear, Endless personal best, Unlock earned, or Settings change.
- Persists: best time / score / Dryshod medal per Crossing × Mode, Endless best per Mode, Chaos Keys unlock state, Settings (audio, haptics, reduced motion, wobble assist, gamepad layout).
- Includes schema version check and graceful reset on corrupted JSON.

---

## 38. Multiplayer / Networking
Out of scope for v1 (single-player local web game).

---

## 39. Production Scope

### Must Ship (v1)
- Stylized 3D Three.js isometric 3/4 view with animated water & sky-stone clouds.
- All 3 footing modes: **Flow**, **Stride**, **Twister**.
- All 4 stone types: **Stable**, **Sinker/Dropper**, **Mossy**, **Split-Pair**.
- 3 Discrete Crossings (**Calm Ford**, **Mossy Spillway**, **Cloud Crossing**) + **Endless Ascent**.
- Dual first-class **Keyboard (`A S D F` + `J K L ;`)** and **Gamepad (4+4)** support with seamless live glyph hot-swap.
- Wobble-to-Splash composure recovery + anti-mash rule + instant `<0.8s` reset.
- Procedural articulated runner with L/R foot distinction, 2-foot Twister stretch, arm-windmilling wobble, and slapstick splash.
- Procedural Web Audio SFX + adaptive ambient music + Gamepad haptics.
- Unlockable **Chaos Keys** (Full 26-letter Keyboard modifier).
- Full UX flow (Title → Hub → Gameplay → Pause → Results → Settings) + persistence.

### Should Ship
- Accessibility toggles (Reduced Motion, Extended Wobble Assist, Gamepad Left-Hand preset).
- Diegetic first-run micro-prompts that retire automatically.

### Nice to Have (Post-v1)
- **Stride + Twister** combined hardcore mode.
- Ghost replay of personal best crossing.
- Custom per-key remapping UI.
- Daily seeded river challenge.

### Explicitly Out of Scope
- First-person camera mode.
- Online multiplayer or server backend.
- Complex character customization / currency shop.

---

## 40. Build Order

### ✚ Phase 0 — Thesis Proof (The Bet)
Build the smallest playable 3D slice: 1 river (*Calm Ford* with Stable + Sinker stones), 1 runner, high 3/4 camera, keyboard + gamepad input, **Flow** + **Wobble-to-Splash** composure recovery, and a quick toggle to test **Stride** and **Twister** footing on the exact same stones.
- **Exit condition:** The game runs in browser; you can step across 18 stones on keyboard or gamepad, recover cleanly from a wobble (and splash if you panic-mash), and feel the distinct difference between Flow, Stride, and Twister.

### Phase 1 — Foundation & Sim Invariants
- Solidify `src/sim/` pure-TS engine, seeded generator with ergonomic *Twister* constraints, all 4 stone types, and Vitest invariant suite.
- **Exit condition:** `npm test` proves deterministic generation, 0% impossible Twister stretches, wobble/anti-mash rules, and full crossing completion headlessly.

### Phase 2 — Full Core Playable (All 3 Modes + 3 Crossings + Endless)
- Wire **Calm Ford**, **Mossy Spillway**, **Cloud Crossing** (literal floating sky-stones), and **Endless Ascent** + **Chaos Keys** modifier.
- **Exit condition:** Every mode and every crossing is playable end-to-end with instant retry and win/loss resolution.

### Phase 3 — Visuals, Animation & VFX Polish
- Articulated runner with 2-foot Twister IK stretch, one-legged Stride hops, arm-windmilling wobble, custom water ripple shader, Cloud Crossing volumetric-style clouds & sky lanterns, signature splash plumes.
- **Exit condition:** Passes the 5-second silent clip test (§43) and 36px glyph readability rule.

### Phase 4 — Audio, Haptics & UX Flow
- Procedural Web Audio SFX cue sheet, adaptive pentatonic Flow chimes, Gamepad haptics, full Title/Hub/Pause/Results/Settings screens, diegetic onboarding, `localStorage` persistence.
- **Exit condition:** Full start-to-finish flow works on both keyboard and gamepad with zero dead ends.

### Phase 5 — Verification & Release Candidate
- Run automated gate command (`typecheck` + `test` + `build` + Playwright E2E smoke test), verify 60fps performance, tune feel numbers from playtest.
- **Exit condition:** §42 Definition of Done and §43 Definition of Great are both verified in a live browser session.

---

## 41. Verification

### ✚ Gate Command
```bash
npm run gates
```
Runs in sequence: `tsc --noEmit` → `vitest run` → `vite build` → Playwright E2E smoke test.

### ✚ End-to-End Smoke Test
Automated Playwright test boots the built app, enters gameplay from Title → Hub, completes a short seeded crossing via simulated inputs, triggers a wobble + recovery, triggers a panic splash + auto-reset, verifies Results screen → Retry, and asserts zero console/page errors.

### Automated Tests (Vitest)
- Deterministic seeded crossing produces identical stone sequences.
- Generator invariant: zero identical consecutive glyphs in *Twister*, zero conflicting glyphs on Split-Pairs, 100% ergonomic reach compliance.
- Wobble rule: wrong press → Wobble; second wrong press → Splash; correct press within window → Recovered.
- Sinker rule: staying past sink duration → Splash.
- Persistence round-trip & corrupt-JSON fallback.

✚ **Acceptance rule:** A feature is done only when verified in a running build with passing gates and live visual/play confirmation.

---

## 42. Definition of Done
- [ ] All 3 modes (*Flow*, *Stride*, *Twister*) playable end-to-end on both Keyboard and Gamepad.
- [ ] All 4 stone types (Stable, Sinker/Dropper, Mossy, Split-Pair) visually distinct and mechanically verified.
- [ ] All 3 Discrete Crossings (*Calm Ford*, *Mossy Spillway*, *Cloud Crossing*) + *Endless Ascent* + *Chaos Keys* unlock complete.
- [ ] Live Keyboard ↔ Gamepad glyph hot-swapping works mid-run.
- [ ] Procedural animations (hop, 2-foot Twister stretch, wobble windmilling, slapstick splash) and VFX complete.
- [ ] Procedural Web Audio SFX, adaptive ambience, and Gamepad haptics complete.
- [ ] Full UX flow (Title, Hub, Gameplay, Pause, Results, Settings) + persistence + accessibility toggles complete.
- [ ] `npm run gates` passes cleanly with zero console errors at 60 FPS.

---

## 43. Definition of Great
The game succeeds creatively if:
1. **The 5-Second Silent Clip Test:** A muted 5-second clip immediately identifies this game and no other—a stylized runner reading bold glyphs on sunlit river or floating sky-stones, visibly stretching feet between stones or windmilling arms in a clutch save before a comedic splash.
2. **The Composure Lesson Lands:** Within 5 minutes, a new player visibly stops panic-mashing on wobbles, takes a split-second breath, and pulls off a clutch recovery that makes them grin.
3. **Three Distinct Hand-Feels:** Switching from *Flow* to *Stride* to *Twister* on the exact same river feels like three genuinely different physical instruments for your hands.
4. **Speed-Reading Flow:** Experienced players report reading 2–3 stones ahead effortlessly without ever squinting at a glyph.
5. **The Sky Payoff:** Reaching *Cloud Crossing* (or ascending out of the water in *Endless*) creates an unmistakable "whoa, they're literal flying stones!" moment.

---

## 44. Autonomous Decision Rules
1. Preserve the Design Pillars (§1) and Design Laws above all else.
2. Preserve glyph readability and 60fps responsiveness before adding visual flair.
3. Keep `src/sim/` pure and renderer-free.
4. Do not invent currencies, shops, or extra modes beyond §39.
5. Do not weaken the anti-mash composure law to make the game artificially easier.
6. Log meaningful implementation defaults in `DECISIONS.md`.

---

## 45. Builder Instructions
- Build phase-by-phase through §40, keeping the game playable at every milestone.
- Run `npm run gates` before every commit.
- Never silently substitute a simpler mechanic for *Stride* or *Twister* footing.
- Report only what is verified in a running build.

---

## 46. Open Questions
| Question | Importance | Working Default | Blocks Build? |
|---|---|---|---|
| Final commercial title (working codename: *TOBI*) | Low | Use **TOBI** as working title in UI; keep title string centralized in one constant for easy rename | No |
| Gamepad left-hand default for *Twister* (`D-Pad 4` vs `LB/LT + D-Pad L/R`) | Medium | Default to `D-Pad 4` for symmetry, with Settings toggle for `LB/LT + D-Pad L/R` | No |
| Exact Wobble recovery window (`450ms` vs `500ms`) | Medium | Start at `450ms` (Stable) / `300ms` (Mossy); tune during Phase 0 playtest | No |

---

## 47. Decisions Log
| Date | Decision | Reason | Affected Systems |
|---|---|---|---|
| 2026-12-05 | High angled 3/4 Three.js 3D web game | Best glyph readability + 3D stone tilt/sink + 2-foot Twister stretch + instant browser/gamepad playtesting | Rendering, Camera, Tech |
| 2026-12-05 | All 3 footing modes (*Flow*, *Stride*, *Twister*) in v1 | Share one river engine; form natural progression from accessible rhythm → ambidexterity → tactile mastery | Sim, Input, Generator |
| 2026-12-05 | Wobble-to-Splash with anti-mash recovery | Teaches real composure under error rather than perfectionism; creates clutch saves and funnier wipeouts | Sim, Animation, Feel |
| 2026-12-05 | 4+4 home-row default (`A S D F` + `J K L ;`) + unlockable Chaos Keys | 1:1 symmetry with gamepad, trains touch-typing ambidexterity, ergonomic for Twister | Input, Progression |
| 2026-12-05 | Dialed v1 scope to 4 stone types + 3 crossings (+ Endless), culminating in literal floating sky-stones | Tighter craft and sharper readability; fulfills *tobi-ishi* ("flying stones") visual arc | Content, Levels, Art |
| 2026-12-05 | Strict Left-Hand ↔ Right-Hand alternation in *Twister* | Guarantees 100% Gamepad `D-Pad + ABXY` playability, zero impossible stretches, live hot-swap, and ergonomic Chaos Keys | Generator, Input, Twister |

---

## 48. Reference Library
- **Gameplay / Visual Seed:** Parkour river stepping stones clip (`@olivernordin1` — winding pale round stones, split clusters, sunlit grassy bank + finish stairs). *(Store in `docs/refs/` when project repo is initialized.)*
- **Camera / Diorama Feel:** *Crossy Road*, *Lonely Mountains: Downhill* (high 3/4 readability, crisp lighting).
- **Comedy / Wobble Energy:** *Takeshi's Castle* Skipping Stones (windmilling balance saves & splash flops).

---

## 49. Handoff Checklist
- [x] One-sentence pitch, player fantasy, and The Bet stated.
- [x] Pillars, Design Laws, and Anti-Pillars explicit.
- [x] Core loop, rules, verbs, controls, and movement spec defined with units.
- [x] Game feel bible, impact scale, and tell table defined.
- [x] Modes, content set (4 stones / 3 crossings + Endless), and pacing curve defined.
- [x] UX flow, HUD budget, onboarding, visual/animation/VFX/audio/haptics specs defined.
- [x] Tech architecture, source-of-truth rules, tuning table, and verification gates defined.
- [x] Open questions carry working defaults; no build-blocking questions remain.

---

## 50. Final Handoff Directive
Build the game described by this document, not merely the feature list.

The intended result is:
A crisp, sunlit 3D stepping-stone crossing game that transforms a keyboard or gamepad into your character's feet—teaching speed-reading, ambidexterity, and composure under pressure across rivers and floating sky-stones, with joyful slapstick splashes whenever panic wins.

The project is finished only when it satisfies both **§42 Definition of Done** and **§43 Definition of Great**.
