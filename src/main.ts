import './ui/styles.css';
import { bootProceduralVisualManifest } from './art/procedural/visualManifest';
import { createAudioEngine } from './audio/audioEngine';
import { triggerHaptics } from './audio/haptics';
import { fetchDailyLeaderboard } from './net/leaderboardClient';
import { sendRunTelemetry } from './net/telemetry';
import { createInputManager } from './input/inputManager';
import { SAVE_KEY, createSaveStore, mergeSaves, type SaveData } from './persistence/saveStore';
import { createYTPlayablesBridge } from './platform/ytPlayables';
import { createSceneRenderer } from './render/sceneRenderer';
import { CROSSING_CONFIGS, getDailyDateKey, getDailySeed } from './sim/crossings';
import { createGameEngine } from './sim/engine';
import { createRunRecorder, type RunLog } from './sim/replay';
import { getActiveGoals } from './sim/goals';
import { TUNING } from './sim/tuning';
import type { CrossingId, GameMode, GameState, InputFrame, LogicalSlot, SimEvent } from './sim/types';
import { createScreenController, type ScreenName } from './ui/screenController';

bootProceduralVisualManifest();

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLElement;

const yt = createYTPlayablesBridge();

// Every local save is mirrored to YouTube Playables cloud storage (debounced) so no progress is device-bound
let cloudSaveTimer: ReturnType<typeof setTimeout> | null = null;
const cloudMirrorStorage: Storage | undefined =
  typeof localStorage === 'undefined'
    ? undefined
    : new Proxy(localStorage, {
        get(target, prop) {
          if (prop === 'setItem') {
            return (key: string, value: string) => {
              target.setItem(key, value);
              if (key !== SAVE_KEY || !yt.isPlayablesEnv) return;
              if (cloudSaveTimer) clearTimeout(cloudSaveTimer);
              cloudSaveTimer = setTimeout(() => {
                cloudSaveTimer = null;
                yt.saveCloudSave(value);
              }, 400);
            };
          }
          const v = Reflect.get(target, prop, target);
          return typeof v === 'function' ? v.bind(target) : v;
        },
      });
const saveStore = createSaveStore(cloudMirrorStorage);
const flushCloudSave = (): void => {
  if (!cloudSaveTimer) return;
  clearTimeout(cloudSaveTimer);
  cloudSaveTimer = null;
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw) yt.saveCloudSave(raw);
};
window.addEventListener('pagehide', flushCloudSave);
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
let pendingChallengeSeed: number | undefined =
  explicitSeedParam !== undefined && Number.isFinite(explicitSeedParam) ? explicitSeedParam : undefined;
const initialSeed = resolveSeed(initialCrossing, pendingChallengeSeed);

const inputManager = createInputManager({
  chaosKeys: initialChaos,
  gamepadLeftLayout: saveData.settings.gamepadLeftLayout,
});
inputManager.attachWindowListeners(window);

let ytAudioEnabled = yt.isAudioEnabled();

const audio = createAudioEngine();
const applyAudioVolumes = (): void => {
  const m = ytAudioEnabled ? saveData.settings.masterVolume : 0;
  audio.setVolumes(m, saveData.settings.sfxVolume, saveData.settings.musicVolume);
};
applyAudioVolumes();
yt.onAudioChange((enabled) => {
  ytAudioEnabled = enabled;
  applyAudioVolumes();
});
const renderer = createSceneRenderer(canvas);
void yt.loadCloudSave().then((raw) => {
  if (!raw) return;
  try {
    const cloud = JSON.parse(raw) as Partial<SaveData>;
    // Merge, never overwrite: keep any progress made on this device before/while the cloud copy loaded
    saveStore.save(mergeSaves(saveStore.load(), cloud));
    saveData = saveStore.load();
    renderer.setScarfPalette(saveData.selectedScarf);
    applyAudioVolumes();
  } catch {
    // Ignore malformed cloud save
  }
});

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
// Records every sim tick's input so Daily scores can be re-simulated and verified server-side
let runRecorder = createRunRecorder();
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
  runRecorder = createRunRecorder();
  engine = createGameEngine({
    crossingId,
    stage,
    mode,
    seed,
    chaosKeys,
    extendedWobble: saveData.settings.extendedWobble,
  });
  renderer.syncCrossing(engine.getState().graph, crossingId, runStartPbStones);
  if (crossingId === 'daily') {
    renderer.setDailyLeaderStone(0);
    const reqDate = activeDailyDateKey;
    void fetchDailyLeaderboard(reqDate, mode).then((res) => {
      if (engine.getState().crossingId === 'daily' && activeDailyDateKey === reqDate) {
        renderer.setDailyLeaderStone(res.entries[0]?.stones ?? 0);
      }
    });
  } else {
    renderer.setDailyLeaderStone(0);
  }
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

const recordEndlessProgress = (st: Readonly<GameState>): void => {
  if (st.crossingId === 'endless') {
    saveData = saveStore.recordEndlessScore(st.mode, st.stonesCrossed, st.score);
  } else if (st.crossingId === 'daily') {
    saveData = saveStore.recordDailyScore(activeDailyDateKey, st.mode, st.stonesCrossed, st.score);
  }
};

const sendRunEndTelemetry = (ev: 'end' | 'clear', reason: string): void => {
  const st = engine.getState();
  const stone = st.currentStoneId === null ? null : st.graph.stones.find((n) => n.id === st.currentStoneId);
  sendRunTelemetry({
    c: st.crossingId,
    st: st.stage,
    m: st.mode,
    ev,
    at: st.stonesCrossed,
    ty: stone?.type ?? 'bank',
    r: reason,
  });
};

const pauseActiveRun = (): void => {
  engine.setPaused(true);
  audio.setSuspended(true);
  inputManager.clearTouch();
  screenController.setScreen('paused');
  inputManager.setMenuGuardFrames(TUNING.MENU_GUARD_FRAMES);
};

const screenController = createScreenController(uiRoot, {
  onStartRun: (mode, crossingId, stage, chaosKeys) => {
    const seedToUse =
      pendingChallengeSeed !== undefined && crossingId === initialCrossing ? pendingChallengeSeed : undefined;
    pendingChallengeSeed = undefined;
    startRun(mode, crossingId, stage, chaosKeys, seedToUse);
  },
  onRetry: () => {
    const s = engine.getState();
    const keepSeed = s.crossingId === 'endless' || s.crossingId === 'daily' ? undefined : s.seed;
    startRun(s.mode, s.crossingId, s.stage, s.chaosKeys, keepSeed);
  },
  onNextStage: () => advanceToNextStage(),
  onPause: () => pauseActiveRun(),
  onResume: () => {
    if (engine.getState().paused) runRecorder.markResume();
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
    applyAudioVolumes();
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
  getRunLog: (): RunLog => runRecorder.getLog(),
});

screenController.setSelection(initialMode, initialCrossing, initialStage, initialChaos);
// YouTube Playables zero-friction entry: boot straight into gameplay unless ?menu=1
inputManager.setMenuGuardFrames(24);
if (params.get('menu') !== '1') {
  startRun(initialMode, initialCrossing, initialStage, initialChaos, initialSeed);
}

// YouTube Playables + Focus loss auto-pause + audio suspend (§20)
const pauseFromHost = (): void => {
  flushCloudSave();
  if (screenController.getScreen() === 'playing') {
    pauseActiveRun();
  } else {
    audio.setSuspended(true);
  }
};
const resumeFromHost = (): void => {
  if (screenController.getScreen() !== 'paused') {
    audio.setSuspended(false);
  }
};
yt.onLifecycle(pauseFromHost, resumeFromHost);
window.addEventListener('blur', pauseFromHost);
window.addEventListener('focus', resumeFromHost);

const stepFixedTick = (): { events: SimEvent[]; frame: InputFrame } => {
  const frame = inputManager.poll();
  const screen = screenController.getScreen();
  let events: SimEvent[] = [];

  if (frame.justPressed.length > 0 || frame.confirmPressed) {
    audio.unlock();
  }

  if (screen !== 'playing') {
    if (frame.menuNav) {
      screenController.navigateMenu(frame.menuNav);
    } else if (frame.backPressed || frame.pausePressed) {
      if (screenController.handleBack()) {
        inputManager.setMenuGuardFrames(TUNING.MENU_GUARD_FRAMES);
      }
    } else if ((screen === 'paused' || screen === 'results') && frame.retryPressed) {
      screenController.clearDisconnectBanner();
      const s = engine.getState();
      const keepSeed = s.crossingId === 'endless' || s.crossingId === 'daily' ? undefined : s.seed;
      startRun(s.mode, s.crossingId, s.stage, s.chaosKeys, keepSeed);
    } else if (frame.confirmPressed) {
      if (screenController.activateFocused()) {
        inputManager.setMenuGuardFrames(TUNING.MENU_GUARD_FRAMES);
      }
    }
    return { events, frame };
  }

  if (screen === 'playing') {
    if (frame.pausePressed || frame.controllerDisconnected) {
      pauseActiveRun();
    } else {
      events = runRecorder.step(engine, frame);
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
          recordEndlessProgress(stNow);
        } else if (ev.type === 'SPLASH') {
          // Score earned after the last landing (Bridge beats, Echo bounce, composed saves) must persist too
          recordEndlessProgress(engine.getState());
          sendRunEndTelemetry('end', ev.reason);
        } else if (ev.type === 'ECHO_BOUNCE' && !saveData.onboarding.seenEcho) {
          saveData = saveStore.markOnboarding('seenEcho');
        } else if (ev.type === 'BRIDGE_STEP' && ev.stepIndex === 3 && !saveData.onboarding.seenBridge) {
          saveData = saveStore.markOnboarding('seenBridge');
        } else if (ev.type === 'COMPOSED_SAVE' && !saveData.onboarding.recoveredWobble) {
          saveData = saveStore.markOnboarding('recoveredWobble');
        } else if (ev.type === 'CROSSING_CLEAR') {
          sendRunEndTelemetry('clear', 'none');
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
        stAfter.splashTimer >= 0.7 &&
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
          maxCleanStreak: stAfter.maxCleanStreak,
          dailyDateKey: stAfter.crossingId === 'daily' ? activeDailyDateKey : undefined,
          usedExtendedWobble: runUsedExtendedWobble,
          completedGoalLabels: newlyDone.map((g) => g.short),
        });
        yt.sendScore(stAfter.score);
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
      getRunLog(): RunLog;
      selectRun(mode: GameMode, crossingId: CrossingId, seed?: number, chaosKeys?: boolean): void;
      step(frames: number): void;
    };
  }
}

window.__GAME = {
  getState: () => engine.getState(),
  getScreen: () => screenController.getScreen(),
  getGlyph: (slot) => inputManager.getGlyphLabel(slot),
  getRunLog: () => runRecorder.getLog(),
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
  yt.signalFirstFrameReady();
  yt.signalGameReady();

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
