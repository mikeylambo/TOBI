import './ui/styles.css';
import { bootProceduralVisualManifest } from './art/procedural/visualManifest';
import { createAudioEngine } from './audio/audioEngine';
import { triggerHaptics } from './audio/haptics';
import { createInputManager } from './input/inputManager';
import { createSaveStore } from './persistence/saveStore';
import { createSceneRenderer } from './render/sceneRenderer';
import { CROSSING_CONFIGS, getDailyDateKey, getDailySeed } from './sim/crossings';
import { createGameEngine } from './sim/engine';
import { getActiveGoals } from './sim/goals';
import { TUNING } from './sim/tuning';
import type { CrossingId, GameMode, GameState, InputFrame, LogicalSlot, SimEvent } from './sim/types';
import { createScreenController, type ScreenName } from './ui/screenController';

bootProceduralVisualManifest();

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLElement;

const saveStore = createSaveStore();
let saveData = saveStore.load();

const params = new URLSearchParams(window.location.search);
const debugEnabled = params.get('debug') === '1';

const parseMode = (v: string | null): GameMode =>
  v === 'stride' || v === 'twister' ? v : 'flow';

const parseCrossing = (v: string | null): CrossingId =>
  v === 'ford' || v === 'spillway' || v === 'cloud' || v === 'daily' || v === 'endless'
    ? v
    : 'endless';

const freshEndlessSeed = (): number => Math.floor(Math.random() * 900_000_000) + 100_000;

let activeDailyDateKey = getDailyDateKey();

const resolveSeed = (crossingId: CrossingId, seedOverride?: number, dailyDateKey?: string): number => {
  if (seedOverride !== undefined) return seedOverride;
  if (crossingId === 'daily') return getDailySeed(dailyDateKey ?? activeDailyDateKey);
  if (crossingId === 'endless') return freshEndlessSeed();
  return CROSSING_CONFIGS[crossingId].defaultSeed;
};

const initialMode = parseMode(params.get('mode'));
const initialCrossing = parseCrossing(params.get('crossing'));
const initialStage = Math.max(1, Math.min(3, Number(params.get('stage')) || 1));
const initialChaos = params.get('chaos') === '1';
const explicitSeedParam = params.get('seed') ? Number(params.get('seed')) : undefined;
const initialSeed = resolveSeed(initialCrossing, explicitSeedParam);

const inputManager = createInputManager({
  chaosKeys: initialChaos,
  gamepadLeftLayout: saveData.settings.gamepadLeftLayout,
});
inputManager.attachWindowListeners(window);

const audio = createAudioEngine();
audio.setVolumes(
  saveData.settings.masterVolume,
  saveData.settings.sfxVolume,
  saveData.settings.musicVolume
);

const renderer = createSceneRenderer(canvas);
const handleViewportResize = (): void => {
  renderer.resize();
};
window.addEventListener('resize', handleViewportResize);
window.addEventListener('orientationchange', () => setTimeout(handleViewportResize, 120));
window.visualViewport?.addEventListener('resize', handleViewportResize);

let engine = createGameEngine({
  crossingId: initialCrossing,
  stage: initialStage,
  mode: initialMode,
  seed: initialSeed,
  chaosKeys: initialChaos,
  extendedWobble: saveData.settings.extendedWobble,
});
renderer.syncCrossing(engine.getState().graph, initialCrossing);
renderer.setScarfPalette(saveData.selectedScarf);

const getPbStoneFor = (crossingId: CrossingId, mode: GameMode, dailyDateKey = activeDailyDateKey): number => {
  if (crossingId === 'endless') return saveData.endlessBest[mode]?.stones ?? 0;
  if (crossingId === 'daily') return saveData.dailyBest[`${dailyDateKey}:${mode}`]?.stones ?? 0;
  return 0;
};

let runStartPbStones = 0;
let runUsedExtendedWobble = saveData.settings.extendedWobble;

const startRun = (
  mode: GameMode,
  crossingId: CrossingId,
  stage: number,
  chaosKeys: boolean,
  seedOverride?: number
): void => {
  // Capture Daily challenge date and seed together atomically so midnight never splits a run
  if (crossingId === 'daily') {
    activeDailyDateKey = getDailyDateKey();
  }
  const seed = resolveSeed(crossingId, seedOverride, activeDailyDateKey);
  runStartPbStones = getPbStoneFor(crossingId, mode, activeDailyDateKey);
  runUsedExtendedWobble = saveData.settings.extendedWobble;
  inputManager.setOptions({ chaosKeys });
  engine = createGameEngine({
    crossingId,
    stage,
    mode,
    seed,
    chaosKeys,
    extendedWobble: saveData.settings.extendedWobble,
  });
  renderer.syncCrossing(engine.getState().graph, crossingId, runStartPbStones);
  screenController.setRunSummary(null);
  screenController.setSelection(mode, crossingId, stage, chaosKeys);
  screenController.setScreen('playing');
  audio.setSuspended(false);
  inputManager.setMenuGuardFrames(TUNING.MENU_GUARD_FRAMES);
};

const advanceToNextStage = (): void => {
  const s = engine.getState();
  if (s.crossingId === 'endless' || s.crossingId === 'daily') {
    startRun(s.mode, s.crossingId, 1, s.chaosKeys);
    return;
  }
  if (s.stage < 3) {
    startRun(s.mode, s.crossingId, s.stage + 1, s.chaosKeys);
  } else {
    const next: CrossingId = s.crossingId === 'ford' ? 'spillway' : 'cloud';
    startRun(s.mode, next, 1, s.chaosKeys);
  }
};

const pauseActiveRun = (): void => {
  engine.setPaused(true);
  audio.setSuspended(true);
  inputManager.clearTouch();
  screenController.setScreen('paused');
  inputManager.setMenuGuardFrames(TUNING.MENU_GUARD_FRAMES);
};

const screenController = createScreenController(uiRoot, {
  onStartRun: (mode, crossingId, stage, chaosKeys) => startRun(mode, crossingId, stage, chaosKeys),
  onRetry: () => {
    const s = engine.getState();
    const keepSeed = s.crossingId === 'endless' || s.crossingId === 'daily' ? undefined : s.seed;
    startRun(s.mode, s.crossingId, s.stage, s.chaosKeys, keepSeed);
  },
  onNextStage: () => advanceToNextStage(),
  onPause: () => pauseActiveRun(),
  onResume: () => {
    engine.setPaused(false);
    audio.setSuspended(false);
    screenController.setScreen('playing');
  },
  onReturnMenu: () => {
    engine.setPaused(true);
    audio.setSuspended(false);
    inputManager.clearTouch();
    screenController.setScreen('hub');
  },
  onTouchDown: (slot, pointerId) => inputManager.handleTouchDown(slot, pointerId),
  onTouchUp: (pointerId) => inputManager.handleTouchUp(pointerId),
  onUpdateSettings: (partial) => {
    saveData = saveStore.updateSettings(partial);
    audio.setVolumes(
      saveData.settings.masterVolume,
      saveData.settings.sfxVolume,
      saveData.settings.musicVolume
    );
    inputManager.setOptions({ gamepadLeftLayout: saveData.settings.gamepadLeftLayout });
    engine.setExtendedWobble(saveData.settings.extendedWobble);
    if (saveData.settings.extendedWobble) {
      runUsedExtendedWobble = true;
    }
  },
  onSetPlayerName: (name) => {
    saveData = saveStore.setPlayerName(name);
  },
  onSelectScarf: (scarf) => {
    saveData = saveStore.setSelectedScarf(scarf);
    renderer.setScarfPalette(scarf);
  },
  onUserGesture: () => audio.unlock(),
});

screenController.setSelection(initialMode, initialCrossing, initialStage, initialChaos);
// Guard against stray address-bar Enter / key events on page load skipping the Title screen
inputManager.setMenuGuardFrames(24);

// Interactive "PRESS START" boot splash — waits for player gesture so music begins cleanly on entry
const bootSplashEl = document.getElementById('boot-splash');
let splashActive = Boolean(bootSplashEl && !bootSplashEl.classList.contains('is-dismissed'));
const dismissBootSplash = (unlockAudio = true): void => {
  if (!splashActive) return;
  splashActive = false;
  if (unlockAudio) {
    audio.unlock();
    audio.setSuspended(false);
  }
  bootSplashEl?.classList.add('is-dismissed');
  inputManager.setMenuGuardFrames(18);
};
if (bootSplashEl) {
  bootSplashEl.addEventListener('click', () => dismissBootSplash(true));
  document.getElementById('btn-splash-start')?.addEventListener('click', (e) => {
    e.stopPropagation();
    dismissBootSplash(true);
  });
}

if (params.get('instant') === '1' || params.get('play') === '1') {
  dismissBootSplash(false);
  startRun(initialMode, initialCrossing, initialStage, initialChaos, initialSeed);
}

// Focus loss auto-pause + audio suspend (§20)
window.addEventListener('blur', () => {
  if (screenController.getScreen() === 'playing') {
    pauseActiveRun();
  } else {
    audio.setSuspended(true);
  }
});
window.addEventListener('focus', () => {
  if (screenController.getScreen() !== 'paused') {
    audio.setSuspended(false);
  }
});

const stepFixedTick = (): { events: SimEvent[]; frame: InputFrame } => {
  const frame = inputManager.poll();
  const screen = screenController.getScreen();
  let events: SimEvent[] = [];

  if (splashActive) {
    if (frame.confirmPressed || frame.pausePressed) {
      dismissBootSplash(true);
    }
    return { events, frame };
  }

  if (frame.justPressed.length > 0 || frame.confirmPressed) {
    audio.unlock();
  }

  if (screen === 'credits' && frame.pausePressed) {
    screenController.setScreen('title');
    inputManager.setMenuGuardFrames(TUNING.MENU_GUARD_FRAMES);
  } else if (screen === 'title' && frame.confirmPressed) {
    screenController.setScreen('hub');
    inputManager.setMenuGuardFrames(TUNING.MENU_GUARD_FRAMES);
  } else if (screen === 'hub') {
    if (frame.pausePressed) {
      screenController.setScreen('title');
      inputManager.setMenuGuardFrames(TUNING.MENU_GUARD_FRAMES);
    }
    if (frame.justPressed.includes('L0') || frame.justPressed.includes('KEY_A')) screenController.cycleMode(-1);
    if (frame.justPressed.includes('L3') || frame.justPressed.includes('KEY_F')) screenController.cycleMode(1);
    if (frame.justPressed.includes('L1') || frame.justPressed.includes('KEY_S')) screenController.cycleCrossing(1);
    if (frame.justPressed.includes('L2') || frame.justPressed.includes('KEY_D')) screenController.cycleCrossing(-1);
    if (frame.confirmPressed) {
      const sel = screenController.getSelection();
      startRun(sel.mode, sel.crossingId, sel.stage, sel.chaosKeys);
    }
  } else if (screen === 'playing') {
    if (frame.pausePressed || frame.controllerDisconnected) {
      pauseActiveRun();
    } else {
      events = engine.step(frame);
      audio.handleEvents(events, engine.getState());
      triggerHaptics(events, saveData.settings.hapticsEnabled);

      for (const ev of events) {
        if (ev.type === 'LAND') {
          const stNow = engine.getState();
          if (!saveData.onboarding.steppedFirst) saveData = saveStore.markOnboarding('steppedFirst');
          if (stNow.stonesCrossed >= 3 && !saveData.onboarding.completedIntro) {
            saveData = saveStore.markOnboarding('completedIntro');
          }
          const landedStone = stNow.graph.stones.find((s) => s.id === ev.stoneId);
          if (landedStone?.type === 'sinker' && !saveData.onboarding.seenSinker) {
            saveData = saveStore.markOnboarding('seenSinker');
          } else if (landedStone?.type === 'echo' && !saveData.onboarding.seenEcho) {
            saveData = saveStore.markOnboarding('seenEcho');
          } else if (landedStone?.type === 'mist' && !saveData.onboarding.seenMist) {
            saveData = saveStore.markOnboarding('seenMist');
          } else if (landedStone?.type === 'chord' && !saveData.onboarding.seenChord) {
            saveData = saveStore.markOnboarding('seenChord');
          }
          if (stNow.mode === 'stride' && !saveData.onboarding.seenStride) {
            saveData = saveStore.markOnboarding('seenStride');
          }
          if (stNow.mode === 'twister' && !saveData.onboarding.seenTwister) {
            saveData = saveStore.markOnboarding('seenTwister');
          }
          if (stNow.crossingId === 'endless') {
            saveData = saveStore.recordEndlessScore(
              stNow.mode,
              stNow.stonesCrossed,
              stNow.score
            );
          } else if (stNow.crossingId === 'daily') {
            saveData = saveStore.recordDailyScore(
              activeDailyDateKey,
              stNow.mode,
              stNow.stonesCrossed,
              stNow.score
            );
          }
        } else if (ev.type === 'ECHO_BOUNCE' && !saveData.onboarding.seenEcho) {
          saveData = saveStore.markOnboarding('seenEcho');
        } else if (ev.type === 'COMPOSED_SAVE' && !saveData.onboarding.recoveredWobble) {
          saveData = saveStore.markOnboarding('recoveredWobble');
        } else if (ev.type === 'CROSSING_CLEAR') {
          const st = engine.getState();
          if (st.crossingId !== 'endless' && st.crossingId !== 'daily') {
            saveData = saveStore.recordCrossingClear(st.crossingId, st.mode, {
              timeSec: ev.timeSec,
              score: ev.score,
              dryshod: ev.dryshod,
              maxFlow: ev.maxFlow,
            });
          }
        }
      }

      // Show Endless/Daily Run Summary right after splash on every completed run (>= 1 stone)
      const stAfter = engine.getState();
      if (
        (stAfter.crossingId === 'endless' || stAfter.crossingId === 'daily') &&
        stAfter.playerState === 'Falling' &&
        stAfter.splashTimer >= 1.15 &&
        stAfter.stonesCrossed >= 1
      ) {
        const newlyDone = getActiveGoals(saveData.completedGoalIds).filter((g) => g.check(stAfter));
        if (newlyDone.length > 0) {
          saveData = saveStore.completeGoals(newlyDone.map((g) => g.id));
        }
        screenController.setRunSummary({
          isNewBest: stAfter.stonesCrossed > runStartPbStones && stAfter.stonesCrossed > 0,
          stones: stAfter.stonesCrossed,
          milestones: stAfter.milestonesCleared,
          score: stAfter.score,
          maxFlow: stAfter.maxFlow,
          dailyDateKey: stAfter.crossingId === 'daily' ? activeDailyDateKey : undefined,
          usedExtendedWobble: runUsedExtendedWobble,
          completedGoalLabels: newlyDone.map((g) => g.label),
        });
        inputManager.clearTouch();
        engine.setPaused(true);
        screenController.setScreen('results');
        inputManager.setMenuGuardFrames(TUNING.MENU_GUARD_FRAMES);
      }

      // Let the player savor the heroic victory leap + Torii fireworks before showing Results
      if (stAfter.playerState === 'Cleared' && stAfter.clearTimer >= 1.35) {
        screenController.setScreen('results');
        inputManager.setMenuGuardFrames(TUNING.MENU_GUARD_FRAMES);
      }
    }
  } else if (screen === 'paused') {
    if (frame.pausePressed || frame.confirmPressed) {
      screenController.clearDisconnectBanner();
      engine.setPaused(false);
      audio.setSuspended(false);
      screenController.setScreen('playing');
    } else if (frame.retryPressed) {
      screenController.clearDisconnectBanner();
      const s = engine.getState();
      const keepSeed = s.crossingId === 'endless' || s.crossingId === 'daily' ? undefined : s.seed;
      startRun(s.mode, s.crossingId, s.stage, s.chaosKeys, keepSeed);
    }
  } else if (screen === 'results') {
    if (frame.retryPressed) {
      const s = engine.getState();
      const keepSeed = s.crossingId === 'endless' || s.crossingId === 'daily' ? undefined : s.seed;
      startRun(s.mode, s.crossingId, s.stage, s.chaosKeys, keepSeed);
    } else if (frame.confirmPressed) {
      advanceToNextStage();
    }
  } else if (screen === 'settings' && (frame.pausePressed || frame.confirmPressed)) {
    screenController.closeSettings();
    inputManager.setMenuGuardFrames(TUNING.MENU_GUARD_FRAMES);
  } else if (screen === 'howto' && (frame.pausePressed || frame.confirmPressed)) {
    screenController.closeHowTo();
    inputManager.setMenuGuardFrames(TUNING.MENU_GUARD_FRAMES);
  } else if (screen === 'leaderboard' && frame.pausePressed) {
    screenController.setScreen('hub');
    inputManager.setMenuGuardFrames(TUNING.MENU_GUARD_FRAMES);
  }

  return { events, frame };
};

// Dev & E2E verification hook (§29.3 / §32)
declare global {
  interface Window {
    __GAME?: {
      getState(): Readonly<GameState>;
      getScreen(): ScreenName;
      getGlyph(slot: LogicalSlot): string;
      selectRun(mode: GameMode, crossingId: CrossingId, seed?: number, chaosKeys?: boolean): void;
      step(frames: number): void;
    };
  }
}

window.__GAME = {
  getState: () => engine.getState(),
  getScreen: () => screenController.getScreen(),
  getGlyph: (slot) => inputManager.getGlyphLabel(slot),
  selectRun: (mode, crossingId, seed, chaosKeys = false) =>
    startRun(mode, crossingId, 1, chaosKeys, seed),
  step: (frames: number) => {
    let allEvents: SimEvent[] = [];
    let lastFrame: InputFrame | null = null;
    for (let i = 0; i < frames; i++) {
      const { events, frame } = stepFixedTick();
      if (events.length > 0) allEvents = allEvents.concat(events);
      lastFrame = frame;
    }
    renderer.render(
      engine.getState(),
      allEvents,
      (s) => inputManager.getGlyphLabel(s),
      TUNING.DT * Math.max(1, frames),
      saveData.settings.reducedMotion
    );
    screenController.update(
      engine.getState(),
      allEvents,
      saveData,
      lastFrame?.activeDevice ?? inputManager.getActiveDevice(),
      (s) => inputManager.getGlyphLabel(s),
      lastFrame?.controllerDisconnected ?? false,
      debugEnabled,
      TUNING.DT * Math.max(1, frames)
    );
  },
};

// Main fixed-timestep accumulator loop
let lastTime = performance.now();
let accumulator = 0;

const loop = (now: number): void => {
  const rawDt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  accumulator += rawDt;

  let allEvents: SimEvent[] = [];
  let lastFrame: InputFrame | null = null;
  let anyDisconnected = false;

  while (accumulator >= TUNING.DT) {
    const { events, frame } = stepFixedTick();
    if (events.length > 0) allEvents = allEvents.concat(events);
    if (frame.controllerDisconnected) anyDisconnected = true;
    lastFrame = frame;
    accumulator -= TUNING.DT;
  }

  audio.updatePulse(engine.getState(), rawDt, screenController.getScreen() !== 'playing');

  renderer.render(
    engine.getState(),
    allEvents,
    (s) => inputManager.getGlyphLabel(s),
    rawDt,
    saveData.settings.reducedMotion
  );

  screenController.update(
    engine.getState(),
    allEvents,
    saveData,
    lastFrame?.activeDevice ?? inputManager.getActiveDevice(),
    (s) => inputManager.getGlyphLabel(s),
    anyDisconnected,
    debugEnabled,
    rawDt
  );

  requestAnimationFrame(loop);
};

requestAnimationFrame(loop);
