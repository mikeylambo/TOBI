import { CROSSING_CONFIGS } from '../sim/crossings';
import { GAME_TITLE } from '../sim/tuning';
import type { CrossingId, GameMode, GameState, InputDevice, LogicalSlot, SimEvent } from '../sim/types';
import type { SaveData, SaveSettings } from '../persistence/saveStore';

export type ScreenName = 'title' | 'hub' | 'playing' | 'paused' | 'results' | 'settings';

export interface ScreenCallbacks {
  onStartRun(mode: GameMode, crossingId: CrossingId, chaosKeys: boolean): void;
  onRetry(): void;
  onNextCrossing(): void;
  onResume(): void;
  onReturnHub(): void;
  onUpdateSettings(partial: Partial<SaveSettings>): void;
  onUserGesture(): void;
}

export interface ScreenController {
  getScreen(): ScreenName;
  setScreen(screen: ScreenName): void;
  setSelection(mode: GameMode, crossingId: CrossingId, chaosKeys: boolean): void;
  update(
    state: Readonly<GameState>,
    events: SimEvent[],
    save: SaveData,
    activeDevice: InputDevice,
    getGlyph: (slot: LogicalSlot) => string,
    controllerDisconnected: boolean,
    debugEnabled: boolean,
    dt: number
  ): void;
}

const MODE_LABELS: Record<GameMode, { title: string; desc: string }> = {
  flow: { title: 'Flow', desc: 'Tap & cadence momentum' },
  stride: { title: 'Stride', desc: 'Left hand = Left foot · Right hand = Right foot' },
  twister: { title: 'Twister', desc: 'Hold to stay planted · Stretch to next stone' },
};

const CROSSING_ORDER: CrossingId[] = ['ford', 'spillway', 'cloud', 'endless'];

export function createScreenController(
  root: HTMLElement,
  callbacks: ScreenCallbacks
): ScreenController {
  let screen: ScreenName = 'title';
  let selectedMode: GameMode = 'flow';
  let selectedCrossing: CrossingId = 'ford';
  let selectedChaos = false;
  let lastRenderedKey = '';
  let calloutText = '';
  let calloutTimer = 0;
  let disconnectBanner = false;

  const setScreen = (next: ScreenName): void => {
    if (screen !== next) {
      screen = next;
      lastRenderedKey = '';
    }
  };

  const renderStaticScreen = (save: SaveData, state: Readonly<GameState>): void => {
    if (screen === 'title') {
      root.innerHTML = `
        <div class="tobi-overlay" data-screen="title">
          <div class="tobi-card">
            <h1 class="tobi-title">${GAME_TITLE}</h1>
            <p class="tobi-tagline">READ AHEAD · STAY COMPOSED · KEEP DRY</p>
            <p style="margin:0 0 22px;color:#4a5159;font-size:15px;">
              Three tactile stepping-stone modes across sunlit rivers and floating sky-stones.<br/>
              Keyboard (<strong>A S D F</strong> + <strong>J K L ;</strong>) &amp; Gamepad supported.
            </p>
            <button class="tobi-btn" id="btn-enter">ENTER CROSSINGS</button>
          </div>
        </div>
      `;
      root.querySelector('#btn-enter')?.addEventListener('click', () => {
        callbacks.onUserGesture();
        setScreen('hub');
      });
      return;
    }

    if (screen === 'hub') {
      const modeBtns = (['flow', 'stride', 'twister'] as GameMode[])
        .map(
          (m) => `
          <button class="tobi-btn ${selectedMode === m ? 'active' : 'secondary'}" data-mode="${m}">
            ${MODE_LABELS[m].title}
          </button>`
        )
        .join('');

      const crossingCards = CROSSING_ORDER.map((cid) => {
        const cfg = CROSSING_CONFIGS[cid];
        const rec = cid === 'endless' ? null : save.records[`${cid}:${selectedMode}`];
        const endRec = cid === 'endless' ? save.endlessBest[selectedMode] : null;
        const badge = rec?.dryshod
          ? `<span class="tobi-badge">DRYSHOD</span>`
          : rec
            ? `<span class="tobi-badge" style="background:#1e7f8c">${rec.bestTimeSec.toFixed(1)}s</span>`
            : endRec && endRec.stones > 0
              ? `<span class="tobi-badge" style="background:#1e7f8c">${endRec.stones} stones</span>`
              : '';
        return `
          <div class="tobi-crossing-card ${selectedCrossing === cid ? 'selected' : ''}" data-crossing="${cid}">
            <div class="tobi-crossing-title"><span>${cfg.name}</span>${badge}</div>
            <div class="tobi-crossing-sub">${cfg.subtitle}</div>
          </div>
        `;
      }).join('');

      const chaosBtn = save.chaosKeysUnlocked
        ? `<button class="tobi-btn ${selectedChaos ? 'active' : 'secondary'}" id="btn-chaos">
             Chaos Keys (26-Key · Keyboard Only): ${selectedChaos ? 'ON' : 'OFF'}
           </button>`
        : `<div style="font-size:12px;color:#5a6068;margin-bottom:10px;">
             Clear 2 crossings or reach 30 Endless stones to unlock <strong>Chaos Keys (26-Key)</strong>
           </div>`;

      root.innerHTML = `
        <div class="tobi-overlay" data-screen="hub">
          <div class="tobi-card">
            <h2 style="margin:0 0 4px;font-size:28px;font-weight:900;letter-spacing:0.1em;">${GAME_TITLE}</h2>
            <div style="font-size:13px;color:#5a6068;margin-bottom:12px;">${MODE_LABELS[selectedMode].desc}</div>
            <div class="tobi-row">${modeBtns}</div>
            <div class="tobi-grid">${crossingCards}</div>
            ${chaosBtn}
            <div class="tobi-row" style="margin-top:14px;">
              <button class="tobi-btn" id="btn-start">START CROSSING</button>
              <button class="tobi-btn secondary" id="btn-settings">SETTINGS</button>
            </div>
          </div>
        </div>
      `;

      root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          callbacks.onUserGesture();
          selectedMode = btn.dataset.mode as GameMode;
          lastRenderedKey = '';
        });
      });
      root.querySelectorAll<HTMLDivElement>('[data-crossing]').forEach((card) => {
        card.addEventListener('click', () => {
          callbacks.onUserGesture();
          selectedCrossing = card.dataset.crossing as CrossingId;
          lastRenderedKey = '';
        });
      });
      root.querySelector('#btn-chaos')?.addEventListener('click', () => {
        callbacks.onUserGesture();
        selectedChaos = !selectedChaos;
        lastRenderedKey = '';
      });
      root.querySelector('#btn-start')?.addEventListener('click', () => {
        callbacks.onUserGesture();
        callbacks.onStartRun(selectedMode, selectedCrossing, selectedChaos);
      });
      root.querySelector('#btn-settings')?.addEventListener('click', () => {
        callbacks.onUserGesture();
        setScreen('settings');
      });
      return;
    }

    if (screen === 'paused') {
      root.innerHTML = `
        <div class="tobi-overlay" data-screen="paused">
          <div class="tobi-card" style="max-width:420px;">
            <h2 style="margin:0 0 10px;font-weight:900;">PAUSED</h2>
            ${disconnectBanner ? `<p style="color:#d96b43;font-weight:700;font-size:13px;">Controller disconnected — reconnect or continue on keyboard.</p>` : ''}
            <div class="tobi-row">
              <button class="tobi-btn" id="btn-resume">RESUME</button>
              <button class="tobi-btn secondary" id="btn-retry">RETRY</button>
              <button class="tobi-btn secondary" id="btn-hub">HUB</button>
            </div>
          </div>
        </div>
      `;
      root.querySelector('#btn-resume')?.addEventListener('click', () => {
        disconnectBanner = false;
        callbacks.onResume();
      });
      root.querySelector('#btn-retry')?.addEventListener('click', () => {
        disconnectBanner = false;
        callbacks.onRetry();
      });
      root.querySelector('#btn-hub')?.addEventListener('click', () => {
        disconnectBanner = false;
        callbacks.onReturnHub();
      });
      return;
    }

    if (screen === 'results') {
      const cfg = CROSSING_CONFIGS[state.crossingId];
      const hasNext = state.crossingId === 'ford' || state.crossingId === 'spillway';
      root.innerHTML = `
        <div class="tobi-overlay" data-screen="results">
          <div class="tobi-card" style="max-width:480px;">
            <div class="tobi-tagline" style="margin-bottom:6px;">${cfg.name} · ${MODE_LABELS[state.mode].title}</div>
            <h2 style="margin:0 0 12px;font-size:32px;font-weight:900;">
              ${state.dryshod ? 'DRYSHOD CLEAR!' : 'CROSSING CLEAR!'}
            </h2>
            <div class="tobi-row" style="gap:18px;margin-bottom:18px;">
              <div class="tobi-pill">TIME ${state.elapsedTime.toFixed(2)}s</div>
              <div class="tobi-pill">SCORE ${state.score}</div>
              <div class="tobi-pill">MAX FLOW ×${state.maxFlow}</div>
            </div>
            <div class="tobi-row">
              ${hasNext ? `<button class="tobi-btn" id="btn-next">NEXT CROSSING</button>` : ''}
              <button class="tobi-btn ${hasNext ? 'secondary' : ''}" id="btn-retry-res">RETRY</button>
              <button class="tobi-btn secondary" id="btn-hub-res">HUB</button>
            </div>
          </div>
        </div>
      `;
      root.querySelector('#btn-next')?.addEventListener('click', () => callbacks.onNextCrossing());
      root.querySelector('#btn-retry-res')?.addEventListener('click', () => callbacks.onRetry());
      root.querySelector('#btn-hub-res')?.addEventListener('click', () => callbacks.onReturnHub());
      return;
    }

    if (screen === 'settings') {
      const s = save.settings;
      root.innerHTML = `
        <div class="tobi-overlay" data-screen="settings">
          <div class="tobi-card" style="max-width:480px;text-align:left;">
            <h2 style="margin:0 0 14px;text-align:center;font-weight:900;">SETTINGS</h2>
            <div class="tobi-setting-row">
              <span>Reduced Motion</span>
              <button class="tobi-btn secondary" id="set-motion">${s.reducedMotion ? 'ON' : 'OFF'}</button>
            </div>
            <div class="tobi-setting-row">
              <span>Extended Wobble Assist (+40%)</span>
              <button class="tobi-btn secondary" id="set-wobble">${s.extendedWobble ? 'ON' : 'OFF'}</button>
            </div>
            <div class="tobi-setting-row">
              <span>Gamepad Haptics</span>
              <button class="tobi-btn secondary" id="set-haptics">${s.hapticsEnabled ? 'ON' : 'OFF'}</button>
            </div>
            <div class="tobi-setting-row">
              <span>Gamepad Left-Hand Layout</span>
              <button class="tobi-btn secondary" id="set-gplayout">${s.gamepadLeftLayout === 'dpad' ? 'D-Pad 4' : 'LB/LT + D-Pad L/R'}</button>
            </div>
            <div class="tobi-row" style="margin-top:18px;">
              <button class="tobi-btn" id="btn-back-hub">DONE</button>
            </div>
          </div>
        </div>
      `;
      root.querySelector('#set-motion')?.addEventListener('click', () => {
        callbacks.onUpdateSettings({ reducedMotion: !s.reducedMotion });
        lastRenderedKey = '';
      });
      root.querySelector('#set-wobble')?.addEventListener('click', () => {
        callbacks.onUpdateSettings({ extendedWobble: !s.extendedWobble });
        lastRenderedKey = '';
      });
      root.querySelector('#set-haptics')?.addEventListener('click', () => {
        callbacks.onUpdateSettings({ hapticsEnabled: !s.hapticsEnabled });
        lastRenderedKey = '';
      });
      root.querySelector('#set-gplayout')?.addEventListener('click', () => {
        callbacks.onUpdateSettings({
          gamepadLeftLayout: s.gamepadLeftLayout === 'dpad' ? 'shoulders' : 'dpad',
        });
        lastRenderedKey = '';
      });
      root.querySelector('#btn-back-hub')?.addEventListener('click', () => setScreen('hub'));
    }
  };

  const update = (
    state: Readonly<GameState>,
    events: SimEvent[],
    save: SaveData,
    activeDevice: InputDevice,
    getGlyph: (slot: LogicalSlot) => string,
    controllerDisconnected: boolean,
    debugEnabled: boolean,
    dt: number
  ): void => {
    if (controllerDisconnected) {
      disconnectBanner = true;
    }

    for (const ev of events) {
      if (ev.type === 'COMPOSED_SAVE') {
        calloutText = 'COMPOSED!';
        calloutTimer = 0.75;
      } else if (ev.type === 'LAND' && ev.isShortcut) {
        calloutText = 'SHORTCUT!';
        calloutTimer = 0.75;
      } else if (ev.type === 'LAND' && ev.flowMultiplier === 4) {
        calloutText = 'FLOW ×4!';
        calloutTimer = 0.65;
      }
    }
    if (calloutTimer > 0) {
      calloutTimer = Math.max(0, calloutTimer - dt);
      if (calloutTimer === 0) calloutText = '';
    }

    if (screen !== 'playing') {
      const key = `${screen}|${selectedMode}|${selectedCrossing}|${selectedChaos}|${save.chaosKeysUnlocked}|${JSON.stringify(save.settings)}|${state.score}|${disconnectBanner}`;
      if (key !== lastRenderedKey) {
        lastRenderedKey = key;
        renderStaticScreen(save, state);
      }
      return;
    }

    // Minimal Gameplay HUD (§21 HUD budget)
    const totalMain = state.graph.stones.filter((s) => !s.isShortcut).length;
    const pct = state.crossingId === 'endless' ? 100 : Math.min(100, Math.round((state.stonesCrossed / totalMain) * 100));
    const progressLabel =
      state.crossingId === 'endless'
        ? `${state.stonesCrossed} STONES`
        : `${state.stonesCrossed} / ${totalMain}`;

    // Diegetic retiring onboarding micro-tip (§22)
    let tip = '';
    if (state.twisterResumeHoldRequired && state.currentStoneId !== null) {
      const cur = state.graph.stones.find((s) => s.id === state.currentStoneId);
      if (cur) tip = `Hold [${getGlyph(cur.slot)}] to resume`;
    } else if (state.playerState === 'Wobbling' && !save.onboarding.recoveredWobble) {
      const cur = state.currentStoneId !== null ? state.graph.stones.find((s) => s.id === state.currentStoneId) : null;
      const next = cur && cur.nextIds.length > 0 ? state.graph.stones.find((s) => s.id === cur.nextIds[0]) : null;
      if (next) tip = `Don't mash — press [${getGlyph(next.slot)}] cleanly to recover!`;
    } else if (state.playerState === 'BankIdle') {
      const first = state.graph.stones[0];
      if (state.mode === 'stride' && !save.onboarding.seenStride) {
        tip = `Stride: Left hand = Left foot · Right hand = Right foot · Press [${getGlyph(first.slot)}]`;
      } else if (state.mode === 'twister' && !save.onboarding.seenTwister) {
        tip = `Twister: Hold [${getGlyph(first.slot)}] to stay planted, then hold next before lifting`;
      } else if (!save.onboarding.steppedFirst && first) {
        tip = `Press [${getGlyph(first.slot)}] to step onto the first stone`;
      }
    }

    const deviceLabel = state.chaosKeys ? 'CHAOS KB' : activeDevice === 'gamepad' ? 'GAMEPAD' : 'KB';
    const debugHtml = debugEnabled
      ? `<div class="tobi-debug">state=${state.playerState} stone=${state.currentStoneId ?? 'bank'} wobble=${state.wobbleTimer.toFixed(2)} sink=${state.sinkElapsed.toFixed(2)} tier=${state.altitudeTier} seed=${state.seed}</div>`
      : '';

    root.innerHTML = `
      <div class="tobi-hud" data-screen="playing">
        <div class="tobi-hud-top">
          <div class="tobi-pill">${MODE_LABELS[state.mode].title.toUpperCase()} · ${deviceLabel}</div>
          <div class="tobi-pill tobi-progress-wrap">
            <span>${progressLabel}</span>
            ${state.crossingId !== 'endless' ? `<div class="tobi-progress-track"><div class="tobi-progress-fill" style="width:${pct}%"></div></div>` : ''}
            <span>${state.elapsedTime.toFixed(1)}s</span>
          </div>
          <div>${state.flowMultiplier >= 2 ? `<div class="tobi-pill tobi-flow-badge">FLOW ×${state.flowMultiplier}</div>` : ''}</div>
        </div>
        ${calloutText ? `<div class="tobi-callout">${calloutText}</div>` : ''}
        ${tip ? `<div class="tobi-tip">${tip}</div>` : ''}
        ${debugHtml}
      </div>
    `;
    lastRenderedKey = 'playing';
  };

  return {
    getScreen: () => screen,
    setScreen,
    setSelection: (mode, crossingId, chaosKeys) => {
      selectedMode = mode;
      selectedCrossing = crossingId;
      selectedChaos = chaosKeys;
      lastRenderedKey = '';
    },
    update,
  };
}
