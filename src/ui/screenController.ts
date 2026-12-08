import { CROSSING_CONFIGS, getDailyDateKey } from '../sim/crossings';
import {
  getActiveGoals,
  SCARF_PALETTES,
  type ScarfPaletteId,
} from '../sim/goals';
import { GAME_TITLE } from '../sim/tuning';
import {
  fetchDailyLeaderboard,
  isPlayablesEnv,
  submitDailyScore,
  type DailyLeaderboardEntry,
} from '../net/leaderboardClient';
import type {
  CrossingId,
  GameMode,
  GameState,
  InputDevice,
  LogicalSlot,
  MenuNavDir,
  SimEvent,
  StandardSlot,
} from '../sim/types';
import type { RunLog } from '../sim/replay';
import { getBestOverallStones, type SaveData, type SaveSettings } from '../persistence/saveStore';

export type ScreenName =
  | 'title'
  | 'hub'
  | 'playing'
  | 'paused'
  | 'results'
  | 'settings'
  | 'howto'
  | 'credits'
  | 'leaderboard';

export interface ScreenCallbacks {
  onStartRun(mode: GameMode, crossingId: CrossingId, stage: number, chaosKeys: boolean): void;
  onRetry(): void;
  onNextStage(): void;
  onPause(): void;
  onResume(): void;
  onReturnMenu(): void;
  onTouchDown(slot: StandardSlot, pointerId: number): void;
  onTouchUp(pointerId: number): void;
  onUpdateSettings(partial: Partial<SaveSettings>): void;
  onSetPlayerName(name: string): void;
  onSelectScarf(scarf: ScarfPaletteId): void;
  onUserGesture(): void;
  getRunLog(): RunLog;
}

export interface RunSummaryMeta {
  isNewBest: boolean;
  stones: number;
  milestones: number;
  score: number;
  maxFlow: number;
  maxCleanStreak?: number;
  dailyDateKey?: string;
  usedExtendedWobble?: boolean;
  completedGoalLabels?: string[];
}

export interface ScreenController {
  getScreen(): ScreenName;
  setScreen(screen: ScreenName): void;
  setRunSummary(summary: RunSummaryMeta | null): void;
  openSettingsFrom(origin: 'title' | 'hub' | 'paused'): void;
  closeSettings(): void;
  openHowToFrom(origin: 'title' | 'hub' | 'paused'): void;
  closeHowTo(): void;
  setSelection(mode: GameMode, crossingId: CrossingId, stage: number, chaosKeys: boolean): void;
  getSelection(): { mode: GameMode; crossingId: CrossingId; stage: number; chaosKeys: boolean };
  cycleMode(delta: number): void;
  cycleCrossing(delta: number): void;
  navigateMenu(dir: MenuNavDir): void;
  activateFocused(): boolean;
  handleBack(): boolean;
  clearDisconnectBanner(): void;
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
  flow: { title: 'Flow', desc: 'Find your cadence and build momentum across the stones.' },
  stride: { title: 'Stride', desc: 'Left foot, right foot. Pure focus and balance.' },
  twister: { title: 'Twister', desc: 'Hold your footing as you stretch from stone to stone.' },
};

const CROSSING_ORDER: CrossingId[] = ['endless', 'daily'];
const BIOME_ACCENTS: Record<CrossingId, string> = {
  endless: '#137a8c',
  daily: '#7c3aed',
  ford: '#22a699',
  spillway: '#d97706',
  cloud: '#e06238',
};

const ICON_SHARE_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3"/><path d="M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>`;
const ICON_CHECK_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
const ICON_MENU_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>`;
const ICON_PAUSE_SVG = `<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="3" y="2.5" width="3.6" height="11" rx="1.4"/><rect x="9.4" y="2.5" width="3.6" height="11" rx="1.4"/></svg>`;
const ICON_LOCK_SVG = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6.5" rx="1.8"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>`;
const ICON_TROPHY_SVG = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 2.5h7v4a3.5 3.5 0 0 1-7 0v-4Z"/><path d="M4.5 4H2.5a1.5 1.5 0 0 0 0 3h2M11.5 4h2a1.5 1.5 0 0 1 0 3h-2M8 10v3M5.5 13.5h5"/></svg>`;

const WORDMARK_EMBLEM_SVG = `
  <svg width="44" height="44" viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <ellipse cx="22" cy="46" rx="15" ry="9" fill="#F2EDE2" stroke="#137A8C" stroke-width="3.5"/>
    <ellipse cx="42" cy="30" rx="13" ry="8" fill="#FFFDF8" stroke="#E06238" stroke-width="3.5"/>
    <ellipse cx="28" cy="15" rx="10" ry="6" fill="#FFF7E6" stroke="#E59326" stroke-width="3"/>
  </svg>
`;

const HERO_LOGO_SVG = `
  <svg class="tobi-hero-logo" width="272" height="74" viewBox="0 0 248 68" fill="none" aria-label="TOBI" role="img">
    <ellipse cx="22" cy="48" rx="14" ry="8" fill="#F2EDE2" stroke="#18A3B8" stroke-width="3.5"/>
    <ellipse cx="40" cy="31" rx="12" ry="7" fill="#FFFDF8" stroke="#EB643B" stroke-width="3.5"/>
    <ellipse cx="27" cy="15" rx="9" ry="5.5" fill="#FFF7E6" stroke="#F0A32E" stroke-width="3"/>
    <path d="M68 18H110V27H94V56H84V27H68V18Z" fill="#FFFDF8"/>
    <rect x="118" y="18" width="38" height="38" rx="19" stroke="#FFFDF8" stroke-width="10"/>
    <path d="M168 18H194C202.5 18 208 22.5 208 29C208 33.4 205.4 36.6 201.4 38C206.4 39.4 209.5 43.2 209.5 48.2C209.5 53.5 204.4 56 195 56H168V18ZM178 26.5V34.2H192.5C196 34.2 198 32.8 198 30.3C198 27.9 196 26.5 192.5 26.5H178ZM178 41.5V48H193.5C197.4 48 199.5 46.8 199.5 44.7C199.5 42.6 197.4 41.5 193.5 41.5H178Z" fill="#FFFDF8"/>
    <rect x="220" y="25" width="11" height="31" rx="5.5" fill="#FFFDF8"/>
    <circle cx="225.5" cy="15" r="5.5" fill="#EB643B"/>
  </svg>
`;

export function createScreenController(
  root: HTMLElement,
  callbacks: ScreenCallbacks
): ScreenController {
  let screen: ScreenName = 'title';
  let settingsOrigin: 'title' | 'hub' | 'paused' = 'hub';
  let howToOrigin: 'title' | 'hub' | 'paused' = 'hub';
  let howToTab: 'basics' | 'stones' = 'basics';
  let splashShown = false;
  let selectedMode: GameMode = 'flow';
  let selectedCrossing: CrossingId = 'endless';
  let selectedStage = 1;
  let selectedChaos = false;
  let lastRenderedKey = '';
  let lastRenderedScreen: ScreenName | null = null;
  let focusedIndex = -1;
  // Side-feed callouts (gate, lantern, surge, …): each has its own timer and they stack at the
  // right edge so the river and upcoming glyphs in the middle of the screen stay clear.
  type CalloutKind = 'gate' | 'lantern' | 'surge' | 'bridge' | 'save' | 'shortcut' | 'clear';
  interface Callout { id: number; text: string; kind: CalloutKind; timer: number; max: number }
  const CALLOUT_LIMIT = 3;
  let callouts: Callout[] = [];
  let calloutSeq = 0;
  let lastCalloutKey = '';
  const pushCallout = (text: string, kind: CalloutKind, seconds: number): void => {
    callouts.unshift({ id: ++calloutSeq, text, kind, timer: seconds, max: seconds });
    if (callouts.length > CALLOUT_LIMIT) callouts.length = CALLOUT_LIMIT;
  };
  let postSplashTip = '';
  let disconnectBanner = false;
  let runSummary: RunSummaryMeta | null = null;
  let lbEntries: DailyLeaderboardEntry[] = [];
  let lbLoading = false;
  let lbOffline = false;
  let lbLoadedKey = '';
  let lbSubmittedRank: number | null = null;
  let lbSubmitting = false;
  let lbRejected = false;
  let lbMode: GameMode = 'flow';
  let resultsAnimated = false;
  let draftPlayerName: string | null = null;

  const renderLbRowsMarkup = (playerName: string, limit: number, emptyMsg: string): string => {
    if (lbLoading) return `<div class="tobi-lb-empty">Loading today’s standings…</div>`;
    if (lbRejected) return `<div class="tobi-lb-empty">This run couldn’t be verified, so it wasn’t posted.</div>`;
    if (lbOffline) return `<div class="tobi-lb-empty">Leaderboard unavailable offline.</div>`;
    if (lbEntries.length === 0) return `<div class="tobi-lb-empty">${emptyMsg}</div>`;
    return lbEntries
      .slice(0, limit)
      .map(
        (entry, idx) => `
      <div class="tobi-lb-row ${playerName && entry.name === playerName ? 'me' : ''}">
        <span class="tobi-lb-rank">#${idx + 1}</span>
        <span class="tobi-lb-name">${entry.name}</span>
        <span class="tobi-lb-meta">${entry.stones} stones · ${entry.score.toLocaleString()}</span>
      </div>`
      )
      .join('');
  };

  const loadDailyBoard = (mode: GameMode, force = false, dateOverride?: string, highlightName = ''): void => {
    const date = dateOverride ?? getDailyDateKey();
    const key = `${date}:${mode}`;
    // Reuse both pending AND completed requests for the same date+mode (prevents fetch storms)
    if (!force && lbLoadedKey === key) return;
    lbLoadedKey = key;
    lbLoading = true;
    lbOffline = false;
    if (screen === 'leaderboard') {
      lastRenderedKey = '';
    }
    void fetchDailyLeaderboard(date, mode).then((res) => {
      if (lbLoadedKey !== key) return;
      lbLoading = false;
      lbEntries = res.entries;
      lbOffline = Boolean(res.offline);
      if (screen === 'results') {
        // Patch standings in-place so the name input keeps focus and typed text intact
        const rowsEl = root.querySelector<HTMLElement>('#daily-lb-rows');
        if (rowsEl) {
          rowsEl.innerHTML = renderLbRowsMarkup(highlightName, 5, 'No scores posted yet today — claim #1!');
        }
      } else if (screen === 'leaderboard') {
        lastRenderedKey = '';
      }
    });
  };

  const isTouchDevice = (): boolean =>
    typeof window !== 'undefined' &&
    (window.matchMedia('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0 ||
      new URLSearchParams(window.location.search).get('touch') === '1');

  const setScreen = (next: ScreenName): void => {
    if (screen !== next) {
      screen = next;
      lastRenderedKey = '';
    }
  };

  const openSettingsFrom = (origin: 'title' | 'hub' | 'paused'): void => {
    settingsOrigin = origin;
    setScreen('settings');
  };

  const closeSettings = (): void => {
    setScreen(settingsOrigin);
  };

  const openHowToFrom = (origin: 'title' | 'hub' | 'paused'): void => {
    howToOrigin = origin;
    setScreen('howto');
  };

  const closeHowTo = (): void => {
    setScreen(howToOrigin);
  };

  const renderStaticScreen = (save: SaveData, state: Readonly<GameState>): void => {
    if (screen === 'title') {
      splashShown = true;
      root.innerHTML = `
        <div class="tobi-title-screen" data-screen="title">
          <div class="tobi-hero-header">
            <div class="tobi-wordmark-wrap">
              ${HERO_LOGO_SVG}
            </div>
          </div>
          <div class="tobi-hero-dock">
            <div class="tobi-row" style="margin:0;">
              <button class="tobi-btn primary-glow" id="btn-enter">PLAY</button>
              <button class="tobi-btn secondary" id="btn-title-howto">HOW TO PLAY</button>
              <button class="tobi-btn secondary" id="btn-title-settings">SETTINGS</button>
              <button class="tobi-btn secondary" id="btn-title-credits">CREDITS</button>
            </div>
          </div>
        </div>
      `;
      root.querySelector('#btn-enter')?.addEventListener('click', () => {
        callbacks.onUserGesture();
        setScreen('hub');
      });
      root.querySelector('#btn-title-howto')?.addEventListener('click', () => {
        callbacks.onUserGesture();
        openHowToFrom('title');
      });
      root.querySelector('#btn-title-settings')?.addEventListener('click', () => {
        callbacks.onUserGesture();
        openSettingsFrom('title');
      });
      root.querySelector('#btn-title-credits')?.addEventListener('click', () => {
        callbacks.onUserGesture();
        setScreen('credits');
      });
      return;
    }

    if (screen === 'credits') {
      root.innerHTML = `
        <div class="tobi-overlay" data-screen="credits">
          <div class="tobi-card" style="max-width:440px;">
            <div class="tobi-card-brand" style="margin-bottom:8px;">
              ${WORDMARK_EMBLEM_SVG}
              <h2 class="tobi-card-title">CREDITS</h2>
            </div>
            <p class="tobi-credits-line" style="font-size:16px;font-weight:700;color:var(--stone-ink);margin:14px 0 22px;line-height:1.5;">
              Designed, Developed, Music by Mikey Lambo
            </p>
            <div class="tobi-row" style="margin:0;">
              <button class="tobi-btn primary-glow" id="btn-credits-back">BACK</button>
            </div>
          </div>
        </div>
      `;
      root.querySelector('#btn-credits-back')?.addEventListener('click', () => {
        setScreen('title');
      });
      return;
    }

    if (screen === 'hub') {
      if (selectedMode === 'twister' && !save.twisterUnlocked) {
        selectedMode = 'flow';
      }
      const modeBtns = (['flow', 'stride', 'twister'] as GameMode[])
        .map((m) => {
          if (m === 'twister' && !save.twisterUnlocked) {
            return `<button class="tobi-btn secondary" disabled style="opacity:0.55;cursor:not-allowed;" title="Reach 100 stones in Endless or Daily to unlock">${ICON_LOCK_SVG} Twister (100)</button>`;
          }
          return `<button class="tobi-btn ${selectedMode === m ? 'active' : 'secondary'}" data-mode="${m}">${MODE_LABELS[m].title}</button>`;
        })
        .join('');

      const todayKey = getDailyDateKey();
      if (selectedCrossing !== 'endless' && selectedCrossing !== 'daily') {
        selectedCrossing = 'endless';
      }
      const crossingCards = CROSSING_ORDER.map((cid) => {
        const cfg = CROSSING_CONFIGS[cid];
        const endRec = cid === 'endless' ? save.endlessBest[selectedMode] : null;
        const dailyRec = cid === 'daily' ? save.dailyBest[`${todayKey}:${selectedMode}`] : null;
        const statLine =
          cid === 'endless'
            ? endRec && endRec.stones > 0
              ? `<div class="tobi-crossing-stat">Personal Best <strong>${endRec.stones} stones</strong></div>`
              : `<div class="tobi-crossing-stat">Endlessly Fresh River</div>`
            : dailyRec && dailyRec.stones > 0
              ? `<div class="tobi-crossing-stat">Today’s Best <strong>${dailyRec.stones} stones</strong></div>`
              : `<div class="tobi-crossing-stat">Shared daily seed · ${todayKey.slice(5)}</div>`;
        const badge =
          cid === 'daily'
            ? `<span class="tobi-badge" style="background:#7c3aed">${todayKey.slice(5)}</span>`
            : '';
        return `
          <div class="tobi-crossing-card ${selectedCrossing === cid ? 'selected' : ''}" style="--biome-accent:${BIOME_ACCENTS[cid]}" data-crossing="${cid}">
            <div class="tobi-crossing-title"><span>${cfg.name}</span>${badge}</div>
            ${statLine}
          </div>
        `;
      }).join('');

      const stagePickerHtml = '';

      const nextGoal = getActiveGoals(save.completedGoalIds)[0];
      const nextGoalHtml = nextGoal
        ? `<div class="tobi-next-goal">Next goal · <strong>${nextGoal.short}</strong></div>`
        : '';

      root.innerHTML = `
        <div class="tobi-overlay" data-screen="hub">
          <div class="tobi-card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <button class="tobi-btn secondary" id="btn-back-title" style="padding:7px 14px;font-size:11px;">← TITLE</button>
              <div class="tobi-card-brand" style="margin:0;">
                ${WORDMARK_EMBLEM_SVG}
                <h2 class="tobi-card-title">${GAME_TITLE}</h2>
              </div>
              <button class="tobi-btn secondary" id="btn-menu-howto" style="padding:7px 14px;font-size:11px;">HOW TO</button>
            </div>
            <div class="tobi-row" style="margin:14px 0 6px;">${modeBtns}</div>
            <div class="tobi-mode-desc">${MODE_LABELS[selectedMode].desc}</div>
            <div class="tobi-grid">${crossingCards}</div>
            ${stagePickerHtml}
            ${nextGoalHtml}
            <div class="tobi-row" style="margin-top:16px;">
              <button class="tobi-btn primary-glow" id="btn-start">START</button>
              ${selectedCrossing === 'daily' && !isPlayablesEnv() ? `<button class="tobi-btn secondary" id="btn-daily-lb">${ICON_TROPHY_SVG} BOARD</button>` : ''}
              <button class="tobi-btn secondary" id="btn-settings">SETTINGS</button>
            </div>
          </div>
        </div>
      `;


      root.querySelector('#btn-back-title')?.addEventListener('click', () => {
        callbacks.onUserGesture();
        setScreen('title');
      });
      root.querySelector('#btn-menu-howto')?.addEventListener('click', () => {
        callbacks.onUserGesture();
        openHowToFrom('hub');
      });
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
          selectedStage = 1;
          lastRenderedKey = '';
        });
      });
      root.querySelectorAll<HTMLButtonElement>('[data-stage]').forEach((btn) => {
        btn.addEventListener('click', () => {
          callbacks.onUserGesture();
          selectedStage = Number(btn.dataset.stage) || 1;
          lastRenderedKey = '';
        });
      });
      root.querySelector('#btn-start')?.addEventListener('click', () => {
        callbacks.onUserGesture();
        callbacks.onStartRun(selectedMode, selectedCrossing, selectedStage, selectedChaos);
      });
      root.querySelector('#btn-daily-lb')?.addEventListener('click', () => {
        callbacks.onUserGesture();
        lbMode = selectedMode;
        loadDailyBoard(lbMode, true);
        setScreen('leaderboard');
      });
      root.querySelector('#btn-settings')?.addEventListener('click', () => {
        callbacks.onUserGesture();
        openSettingsFrom('hub');
      });
      return;
    }

    if (screen === 'paused') {
      root.innerHTML = `
        <div class="tobi-overlay" data-screen="paused">
          <div class="tobi-card" style="max-width:440px;">
            <h2 class="tobi-card-title" style="margin-bottom:10px;">PAUSED</h2>
            ${disconnectBanner ? `<p style="color:#e06238;font-weight:700;font-size:13px;">Controller disconnected — reconnect or continue on keyboard.</p>` : ''}
            <div class="tobi-row">
              <button class="tobi-btn primary-glow" id="btn-resume">RESUME</button>
              <button class="tobi-btn secondary" id="btn-retry">RETRY</button>
            </div>
            <div class="tobi-row" style="margin-top:6px;">
              <button class="tobi-btn secondary" id="btn-pause-howto">HOW TO PLAY</button>
              <button class="tobi-btn secondary" id="btn-pause-settings">SETTINGS</button>
              <button class="tobi-btn secondary" id="btn-hub">MENU</button>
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
      root.querySelector('#btn-pause-howto')?.addEventListener('click', () => {
        openHowToFrom('paused');
      });
      root.querySelector('#btn-pause-settings')?.addEventListener('click', () => {
        openSettingsFrom('paused');
      });
      root.querySelector('#btn-hub')?.addEventListener('click', () => {
        disconnectBanner = false;
        callbacks.onReturnMenu();
      });
      return;
    }

    if (screen === 'results') {
      const cfg = CROSSING_CONFIGS[state.crossingId];
      const isEndlessOrDaily = state.crossingId === 'endless' || state.crossingId === 'daily';

      if (isEndlessOrDaily) {
        const stones = runSummary?.stones ?? state.stonesCrossed;
        const milestones = runSummary?.milestones ?? state.milestonesCleared;
        const score = runSummary?.score ?? state.score;
        const bestStreak = runSummary?.maxCleanStreak ?? state.maxCleanStreak;
        const isNewBest = Boolean(runSummary?.isNewBest);
        const dateKey = runSummary?.dailyDateKey ?? getDailyDateKey();
        const isDaily = state.crossingId === 'daily';
        const dateLabel = isDaily ? ` · ${dateKey}` : '';
        const biomeTrail = [
          '🌊',
          stones >= 25 ? '⛩️🌅' : '',
          stones >= 50 ? '⛩️☁️' : '',
          stones >= 75 ? '⛩️🌙' : '',
          stones >= 100 ? '⛩️✨' : '',
        ].join('');
        const challengeUrl = isDaily
          ? `https://tobi-weld.vercel.app/?mode=${state.mode}&crossing=daily`
          : `https://tobi-weld.vercel.app/?mode=${state.mode}&crossing=endless&seed=${state.seed}`;
        const shareText = `TOBI ${cfg.name}${dateLabel} (${MODE_LABELS[state.mode].title})\n${biomeTrail} · ${stones} stones · ${bestStreak} streak · ${score.toLocaleString()} pts\nRace this river: ${challengeUrl}`;

        // YouTube Playables: no online board (CSP) and no off-platform links, so hide standings + Share
        const inPlayables = isPlayablesEnv();
        if (isDaily && !inPlayables) {
          loadDailyBoard(state.mode, false, dateKey, save.playerName);
        }

        const lbRowsHtml = renderLbRowsMarkup(save.playerName, 5, 'No scores posted yet today — claim #1!');
        const inputVal = draftPlayerName !== null ? draftPlayerName : save.playerName;

        const usedAssist = Boolean(runSummary?.usedExtendedWobble || save.settings.extendedWobble);
        const dailyBoardHtml = isDaily && !inPlayables
          ? `
            <div class="tobi-lb-box">
              <div class="tobi-lb-header">DAILY STANDINGS · ${MODE_LABELS[state.mode].title.toUpperCase()}</div>
              <div id="daily-lb-rows">${lbRowsHtml}</div>
              ${
                usedAssist
                  ? `<div class="tobi-lb-empty" id="daily-lb-assist-note">Extended Wobble active — practice run (turn off in Settings to post).</div>`
                  : lbSubmittedRank !== null
                    ? `<div class="tobi-lb-posted">POSTED! RANK #${lbSubmittedRank} TODAY</div>`
                    : stones >= 1
                      ? `<form class="tobi-lb-form" id="daily-lb-form">
                          <input class="tobi-lb-input" id="daily-lb-name" type="text" maxlength="14" placeholder="YOUR NAME" value="${inputVal}" autocomplete="off" />
                          <button class="tobi-btn active" type="submit" id="btn-post-score" ${lbSubmitting ? 'disabled' : ''}>${lbSubmitting ? 'POSTING…' : 'POST'}</button>
                        </form>`
                      : ''
              }
            </div>`
          : '';

        const biomeColor =
          stones >= 75
            ? '#7c3aed'
            : stones >= 50
              ? '#e06238'
              : stones >= 25
                ? '#d97706'
                : '#137a8c';
        const nextGateIn = 25 - (stones % 25);
        const gatePct = Math.round(((stones % 25) / 25) * 100);
        // One goal only: whichever is closer — the next Torii Gate, or unlocking Twister (100 stones)
        const twisterIn = 100 - stones;
        const showTwister = !save.twisterUnlocked && twisterIn > 0 && twisterIn <= nextGateIn;
        const goalText = showTwister
          ? `Twister unlocks in <strong>${twisterIn}</strong> stones`
          : `Next Torii Gate in <strong>${nextGateIn}</strong> stones`;
        const goalPct = showTwister ? stones : gatePct;
        const milestoneBarHtml = `<div class="tobi-res-goal">
               <div class="tobi-res-goal-row"><span>${goalText}</span></div>
               <div class="tobi-res-goal-track"><div class="tobi-res-goal-fill" style="width:${Math.max(4, goalPct)}%;background:${biomeColor}"></div></div>
             </div>`;

        const goalUnlockHtml =
          runSummary?.completedGoalLabels && runSummary.completedGoalLabels.length > 0
            ? `<div class="tobi-goal-banner">✓ ${runSummary.completedGoalLabels[0]}</div>`
            : '';

        root.innerHTML = `
          <div class="tobi-overlay" data-screen="results">
            <div class="tobi-card tobi-results-card ${isNewBest ? 'is-pb' : ''}" style="max-width:480px;">
              <div class="tobi-res-top-badges">
                <span class="tobi-tagline" style="margin:0;">${cfg.name}${dateLabel} · ${MODE_LABELS[state.mode].title}</span>
              </div>
              <h2 class="tobi-res-heading ${isNewBest ? 'pb-shimmer' : ''}">
                ${isNewBest ? 'NEW PERSONAL BEST' : 'RUN COMPLETE'}
              </h2>
              ${goalUnlockHtml}
              <div class="tobi-res-stats">
                <div class="tobi-stat-tile ${resultsAnimated ? 'no-anim' : ''}" style="--stagger:0">
                  <div class="tobi-stat-val" data-count-to="${stones}">${resultsAnimated ? stones.toLocaleString() : '0'}</div>
                  <div class="tobi-stat-lbl">STONES</div>
                </div>
                <div class="tobi-stat-tile ${resultsAnimated ? 'no-anim' : ''}" style="--stagger:1">
                  <div class="tobi-stat-val" data-count-to="${score}">${resultsAnimated ? score.toLocaleString() : '0'}</div>
                  <div class="tobi-stat-lbl">SCORE</div>
                </div>
              </div>
              ${milestoneBarHtml}
              ${dailyBoardHtml}
              <div class="tobi-row" style="margin-top:10px;">
                <button class="tobi-btn primary-glow" id="btn-retry-res">PLAY AGAIN</button>
                ${inPlayables ? '' : `<button class="tobi-btn secondary tobi-icon-btn" id="btn-share-res" aria-label="Share" title="Share">${ICON_SHARE_SVG}</button>`}
                <button class="tobi-btn secondary tobi-icon-btn" id="btn-hub-res" aria-label="Menu" title="Menu">${ICON_MENU_SVG}</button>
              </div>
              <div class="tobi-share-status" id="share-status" role="status" hidden></div>
              <textarea class="tobi-share-fallback" id="share-fallback" readonly style="display:none;"></textarea>
            </div>
          </div>
        `;

        // Smooth ease-out count-up animation (runs once per run so leaderboard refresh never flickers)
        if (!resultsAnimated) {
          resultsAnimated = true;
          root.querySelectorAll<HTMLElement>('[data-count-to]').forEach((el) => {
            const target = Number(el.dataset.countTo) || 0;
            if (target <= 0 || save.settings.reducedMotion) {
              el.textContent = target.toLocaleString();
              return;
            }
            const startTs = performance.now();
            const dur = 520;
            const tick = (now: number) => {
              const p = Math.min(1, (now - startTs) / dur);
              const eased = 1 - Math.pow(1 - p, 3);
              el.textContent = Math.round(target * eased).toLocaleString();
              if (p < 1) requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          });
        }
        root.querySelector('#btn-retry-res')?.addEventListener('click', () => callbacks.onRetry());
        root.querySelector('#btn-hub-res')?.addEventListener('click', () => callbacks.onReturnMenu());
        root.querySelector('#btn-share-res')?.addEventListener('click', (e) => {
          const btn = e.currentTarget as HTMLButtonElement;
          const showManualFallback = () => {
            const box = root.querySelector<HTMLTextAreaElement>('#share-fallback');
            if (box) {
              box.value = shareText;
              box.style.display = 'block';
              box.focus();
              box.select();
            }
            setShareStatus('Copy the text below');
          };
          const setShareStatus = (msg: string) => {
            const status = root.querySelector<HTMLElement>('#share-status');
            if (status) {
              status.textContent = msg;
              status.hidden = false;
            }
          };
          if (navigator.clipboard?.writeText) {
            void navigator.clipboard.writeText(shareText).then(
              () => {
                // Stay icon-sized: swap to a check and confirm in a caption below the row
                btn.innerHTML = ICON_CHECK_SVG;
                btn.classList.add('is-done');
                btn.setAttribute('aria-label', 'Copied');
                setShareStatus('Link copied');
              },
              () => {
                showManualFallback();
              }
            );
          } else {
            showManualFallback();
          }
        });
        const nameInput = root.querySelector<HTMLInputElement>('#daily-lb-name');
        nameInput?.addEventListener('keydown', (e) => e.stopPropagation());
        nameInput?.addEventListener('keyup', (e) => e.stopPropagation());
        nameInput?.addEventListener('input', () => {
          draftPlayerName = nameInput.value;
        });
        root.querySelector<HTMLFormElement>('#daily-lb-form')?.addEventListener('submit', (e) => {
          e.preventDefault();
          if (lbSubmitting) return;
          const rawName = (nameInput?.value ?? '').trim() || 'RUNNER';
          callbacks.onSetPlayerName(rawName);
          lbSubmitting = true;
          lastRenderedKey = '';
          void submitDailyScore({
            date: dateKey,
            mode: state.mode,
            name: rawName,
            stones,
            score,
            milestones,
            chaosKeys: state.chaosKeys,
            replay: callbacks.getRunLog(),
          }).then((res) => {
            lbSubmitting = false;
            if (res.ok) {
              lbEntries = res.entries;
              lbSubmittedRank = res.rank ?? 1;
              lbOffline = false;
              lbRejected = false;
            } else {
              lbOffline = Boolean(res.offline);
              lbRejected = Boolean(res.rejected);
            }
            lastRenderedKey = '';
          });
        });
        return;
      }

      const hasNext = !(state.crossingId === 'cloud' && state.stage >= 3);
      const nextLabel = state.stage < 3 ? `STAGE ${state.stage + 1}` : 'NEXT CROSSING';
      root.innerHTML = `
        <div class="tobi-overlay" data-screen="results">
          <div class="tobi-card" style="max-width:480px;">
            <div class="tobi-tagline" style="margin-bottom:6px;">${cfg.name} · Stage ${state.stage} · ${MODE_LABELS[state.mode].title}</div>
            <h2 style="margin:0 0 12px;font-size:30px;font-weight:900;">
              ${hasNext ? 'STAGE CLEAR!' : 'ALL CROSSINGS CLEARED!'}
            </h2>
            ${hasNext ? '' : `<p style="margin:0 0 14px;">You crossed every river in ${MODE_LABELS[state.mode].title}. Try another mode, or chase your best in Endless Ascent.</p>`}
            <div class="tobi-row" style="gap:14px;margin-bottom:18px;">
              <div class="tobi-pill">TIME ${state.elapsedTime.toFixed(2)}s</div>
              <div class="tobi-pill">SCORE ${state.score}</div>
              <div class="tobi-pill">MAX FLOW ×${state.maxFlow}</div>
            </div>
            <div class="tobi-row">
              ${hasNext ? `<button class="tobi-btn primary-glow" id="btn-next">${nextLabel}</button>` : ''}
              <button class="tobi-btn ${hasNext ? 'secondary' : 'primary-glow'}" id="btn-retry-res">RETRY</button>
              <button class="tobi-btn secondary" id="btn-hub-res">MENU</button>
            </div>
          </div>
        </div>
      `;
      root.querySelector('#btn-next')?.addEventListener('click', () => callbacks.onNextStage());
      root.querySelector('#btn-retry-res')?.addEventListener('click', () => callbacks.onRetry());
      root.querySelector('#btn-hub-res')?.addEventListener('click', () => callbacks.onReturnMenu());
      return;
    }

    if (screen === 'settings') {
      const s = save.settings;
      const touch = isTouchDevice();
      const bestStones = getBestOverallStones(save);
      const goalsDone = save.completedGoalIds.length;
      const scarfSwatchesHtml = SCARF_PALETTES.map((pal) => {
        const unlocked = pal.isUnlocked(bestStones, goalsDone);
        const active = save.selectedScarf === pal.id;
        return `<button class="tobi-swatch ${active ? 'active' : ''} ${unlocked ? '' : 'locked'}" data-scarf="${pal.id}" style="--swatch:${pal.cssColor}" ${unlocked ? '' : 'disabled'} title="${pal.name} (${unlocked ? 'Unlocked' : pal.unlockHint})" aria-label="${pal.name}">${unlocked ? '' : ICON_LOCK_SVG}</button>`;
      }).join('');
      const keyboardRowHtml = touch
        ? ''
        : `<div class="tobi-setting-row">
             <span>Full Keyboard Mode</span>
             ${
               save.chaosKeysUnlocked
                 ? `<button class="tobi-btn secondary" id="btn-chaos">${selectedChaos ? 'ON' : 'OFF'}</button>`
                 : `<button class="tobi-btn secondary" disabled style="opacity:0.55;cursor:not-allowed;" title="Reach 30 stones in Endless or Daily to unlock">${ICON_LOCK_SVG} 30 stones</button>`
             }
           </div>`;
      root.innerHTML = `
        <div class="tobi-overlay" data-screen="settings">
          <div class="tobi-card" style="max-width:480px;text-align:left;">
            <h2 class="tobi-card-title" style="margin:0 0 14px;text-align:center;">SETTINGS</h2>
            <div class="tobi-setting-row">
              <span>Master Volume</span>
              <input type="range" min="0" max="1" step="0.05" value="${s.masterVolume}" id="set-master-vol" />
            </div>
            <div class="tobi-setting-row">
              <span>Sound Effects</span>
              <input type="range" min="0" max="1" step="0.05" value="${s.sfxVolume}" id="set-sfx-vol" />
            </div>
            <div class="tobi-setting-row">
              <span>Music</span>
              <input type="range" min="0" max="1" step="0.05" value="${s.musicVolume}" id="set-music-vol" />
            </div>
            <div class="tobi-setting-row">
              <span>Reduce Motion</span>
              <button class="tobi-btn secondary" id="set-motion">${s.reducedMotion ? 'ON' : 'OFF'}</button>
            </div>
            <div class="tobi-setting-row">
              <span>Generous Recovery</span>
              <button class="tobi-btn secondary" id="set-wobble">${s.extendedWobble ? 'ON' : 'OFF'}</button>
            </div>
            ${
              !touch
                ? `<div class="tobi-setting-row">
                    <span>Controller Vibration</span>
                    <button class="tobi-btn secondary" id="set-haptics">${s.hapticsEnabled ? 'ON' : 'OFF'}</button>
                  </div>
                  <div class="tobi-setting-row">
                    <span>Left-Hand Mapping</span>
                    <button class="tobi-btn secondary" id="set-gplayout">${s.gamepadLeftLayout === 'dpad' ? 'D-Pad' : 'LB/LT + D-Pad'}</button>
                  </div>`
                : ''
            }
            ${keyboardRowHtml}
            <div class="tobi-setting-row">
              <span>Scarf</span>
              <div class="tobi-swatch-row" aria-label="Scarf Color">${scarfSwatchesHtml}</div>
            </div>
            <div class="tobi-row" style="margin-top:18px;">
              <button class="tobi-btn primary-glow" id="btn-back-hub">DONE</button>
            </div>
          </div>
        </div>
      `;
      root.querySelector<HTMLInputElement>('#set-master-vol')?.addEventListener('input', (e) => {
        callbacks.onUpdateSettings({ masterVolume: Number((e.target as HTMLInputElement).value) });
      });
      root.querySelector<HTMLInputElement>('#set-sfx-vol')?.addEventListener('input', (e) => {
        callbacks.onUpdateSettings({ sfxVolume: Number((e.target as HTMLInputElement).value) });
      });
      root.querySelector<HTMLInputElement>('#set-music-vol')?.addEventListener('input', (e) => {
        callbacks.onUpdateSettings({ musicVolume: Number((e.target as HTMLInputElement).value) });
      });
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
      root.querySelectorAll<HTMLButtonElement>('[data-scarf]').forEach((btn) => {
        btn.addEventListener('click', () => {
          callbacks.onUserGesture();
          callbacks.onSelectScarf(btn.dataset.scarf as ScarfPaletteId);
          lastRenderedKey = '';
        });
      });
      root.querySelector('#btn-chaos')?.addEventListener('click', () => {
        callbacks.onUserGesture();
        selectedChaos = !selectedChaos;
        lastRenderedKey = '';
      });
      root.querySelector('#btn-back-hub')?.addEventListener('click', () => closeSettings());
      return;
    }

    if (screen === 'howto') {
      const touch = isTouchDevice();
      const ctrlText = touch
        ? 'Tap the <strong>Left Pad (◀ ▼ ▲ ▶)</strong> and <strong>Right Pad (A B X Y)</strong> to match the symbol on the next stone.'
        : 'Press <strong>A S D F</strong> (Left) and <strong>J K L ;</strong> (Right)—or use a controller (<strong>D-Pad + ABXY</strong>)—to match the next stone.';

      const basicsHtml = `
        <div class="tobi-setting-row" style="display:block;">
          <div style="font-size:11px;color:#137a8c;text-transform:uppercase;letter-spacing:0.1em;">Controls</div>
          <div style="font-weight:500;font-size:13px;color:#374151;margin-top:4px;line-height:1.45;">${ctrlText}</div>
        </div>
        <div class="tobi-setting-row" style="display:block;">
          <div style="font-size:11px;color:#e06238;text-transform:uppercase;letter-spacing:0.1em;">Keep Your Balance</div>
          <div style="font-weight:500;font-size:13px;color:#374151;margin-top:4px;line-height:1.45;">A misstep makes you wobble. Don't mash—pause a beat and hit the right symbol cleanly to recover.</div>
        </div>
        <div class="tobi-setting-row" style="display:block;">
          <div style="font-size:11px;color:#7c3aed;text-transform:uppercase;letter-spacing:0.1em;">Torii Gates &amp; Current</div>
          <div style="font-weight:500;font-size:13px;color:#374151;margin-top:4px;line-height:1.45;">Cross a Torii gate every 25 stones to ascend into floating sky-stones. Past Stone 25, a chasing current rises behind you—don’t linger.</div>
        </div>
        <div class="tobi-setting-row" style="display:block;border-bottom:none;">
          <div style="font-size:11px;color:#d97706;text-transform:uppercase;letter-spacing:0.1em;">Lanterns &amp; Spirit Surge</div>
          <div style="font-weight:500;font-size:13px;color:#374151;margin-top:4px;line-height:1.45;">Reach fading Golden Lanterns for bonus points. Chain 15 clean stones without wobbling to ignite <strong>Spirit Surge (×2 score)</strong>.</div>
        </div>
      `;

      const stonesHtml = `
        <div class="tobi-stone-row">
          <div class="tobi-stone-icon">
            <svg viewBox="0 0 48 48" width="40" height="40"><circle cx="24" cy="24" r="20" fill="#f6f1e6" stroke="#1a1d21" stroke-opacity="0.25" stroke-width="3"/><text x="24" y="29" text-anchor="middle" font-size="16" font-weight="800" fill="#151920">A</text></svg>
          </div>
          <div><strong style="font-size:13px;">Limestone</strong><div style="font-size:12px;color:#525d68;">Steady footing. Catch your breath and read ahead.</div></div>
        </div>
        <div class="tobi-stone-row">
          <div class="tobi-stone-icon">
            <svg viewBox="0 0 48 48" width="40" height="40"><polygon points="24,4 40,12 44,28 34,42 14,42 4,28 8,12" fill="#c9c2b5" stroke="#3b3732" stroke-width="2.5"/><path d="M12 16 L24 24 L36 18 M24 24 L20 38" stroke="#2c2925" stroke-width="2.2" fill="none"/></svg>
          </div>
          <div><strong style="font-size:13px;">Cracked Stone</strong><div style="font-size:12px;color:#525d68;">Sinks beneath your feet. Keep moving.</div></div>
        </div>
        <div class="tobi-stone-row">
          <div class="tobi-stone-icon">
            <svg viewBox="0 0 48 48" width="40" height="40"><circle cx="24" cy="24" r="20" fill="#f5f0ff" stroke="#7c3aed" stroke-width="3.5"/><circle cx="24" cy="24" r="14" fill="none" stroke="#7c3aed" stroke-opacity="0.45" stroke-width="2"/><text x="24" y="28" text-anchor="middle" font-size="13" font-weight="800" fill="#7c3aed">×2</text></svg>
          </div>
          <div><strong style="font-size:13px;">Echo Stone (×2)</strong><div style="font-size:12px;color:#525d68;">Tap its symbol twice in rhythm to spring forward.</div></div>
        </div>
        <div class="tobi-stone-row">
          <div class="tobi-stone-icon">
            <svg viewBox="0 0 48 48" width="40" height="40"><circle cx="24" cy="24" r="20" fill="#e5edf2" stroke="#64748b" stroke-width="3"/><text x="24" y="30" text-anchor="middle" font-size="18" font-weight="800" fill="#475569">?</text></svg>
          </div>
          <div><strong style="font-size:13px;">Mist Stone (?)</strong><div style="font-size:12px;color:#57606a;">Stays veiled until you reach the stone right before it.</div></div>
        </div>
        <div class="tobi-stone-row">
          <div class="tobi-stone-icon">
            <svg viewBox="0 0 48 48" width="40" height="40"><rect x="3" y="10" width="42" height="28" rx="14" fill="#f6f1e6" stroke="#d98a1e" stroke-width="2.5"/><circle cx="15" cy="24" r="9" fill="none" stroke="#137a8c" stroke-width="2.5"/><circle cx="33" cy="24" r="9" fill="none" stroke="#d95732" stroke-width="2.5"/></svg>
          </div>
          <div><strong style="font-size:13px;">Chord Stone</strong><div style="font-size:12px;color:#57606a;">Tap both left and right symbols together to leap.</div></div>
        </div>
        <div class="tobi-stone-row">
          <div class="tobi-stone-icon">
            <svg viewBox="0 0 48 48" width="40" height="40"><rect x="11" y="3" width="26" height="42" rx="6" fill="#f6f1e6" stroke="#d98a1e" stroke-width="2.5"/><circle cx="24" cy="12" r="4.5" fill="#137a8c"/><circle cx="24" cy="24" r="4.5" fill="#d95732"/><circle cx="24" cy="36" r="4.5" fill="#137a8c"/></svg>
          </div>
          <div><strong style="font-size:13px;">Bridge Stone (3-Beat)</strong><div style="font-size:12px;color:#57606a;">Sprint all 3 symbols in order across the long slab for +300.</div></div>
        </div>
      `;

      root.innerHTML = `
        <div class="tobi-overlay" data-screen="howto">
          <div class="tobi-card" style="max-width:500px;text-align:left;">
            <h2 class="tobi-card-title" style="text-align:center;margin-bottom:8px;">HOW TO PLAY</h2>
            <div class="tobi-row" style="margin:4px 0 10px;">
              <button class="tobi-btn ${howToTab === 'basics' ? 'active' : 'secondary'}" id="tab-basics">BASICS</button>
              <button class="tobi-btn ${howToTab === 'stones' ? 'active' : 'secondary'}" id="tab-stones">THE STONES</button>
            </div>
            ${howToTab === 'basics' ? basicsHtml : stonesHtml}
            <div class="tobi-row" style="margin-top:12px;">
              <button class="tobi-btn primary-glow" id="btn-close-howto">GOT IT</button>
            </div>
          </div>
        </div>
      `;
      root.querySelector('#tab-basics')?.addEventListener('click', () => {
        howToTab = 'basics';
        lastRenderedKey = '';
      });
      root.querySelector('#tab-stones')?.addEventListener('click', () => {
        howToTab = 'stones';
        lastRenderedKey = '';
      });
      root.querySelector('#btn-close-howto')?.addEventListener('click', () => closeHowTo());
      return;
    }

    if (screen === 'leaderboard') {
      const dateKey = getDailyDateKey();
      const modeTabs = (['flow', 'stride', 'twister'] as GameMode[])
        .map(
          (m) =>
            `<button class="tobi-btn ${lbMode === m ? 'active' : 'secondary'}" data-lb-mode="${m}">${MODE_LABELS[m].title}</button>`
        )
        .join('');

      const rowsHtml = lbLoading
        ? `<div class="tobi-lb-empty">Loading today’s standings…</div>`
        : lbOffline
          ? `<div class="tobi-lb-empty">Leaderboard unavailable offline.</div>`
          : lbEntries.length === 0
            ? `<div class="tobi-lb-empty">No scores posted yet for ${dateKey}. Run Daily River to claim #1!</div>`
            : lbEntries
                .map(
                  (entry, idx) => `
                <div class="tobi-lb-row ${save.playerName && entry.name === save.playerName ? 'me' : ''}">
                  <span class="tobi-lb-rank">#${idx + 1}</span>
                  <span class="tobi-lb-name">${entry.name}</span>
                  <span class="tobi-lb-meta">${entry.stones} stones · ${entry.score.toLocaleString()}</span>
                </div>`
                )
                .join('');

      root.innerHTML = `
        <div class="tobi-overlay" data-screen="leaderboard">
          <div class="tobi-card" style="max-width:480px;">
            <div class="tobi-tagline" style="margin-bottom:4px;">DAILY RIVER · ${dateKey}</div>
            <h2 class="tobi-card-title" style="margin-bottom:8px;">TOP SCORES</h2>
            <div class="tobi-row" style="margin:6px 0 10px;">${modeTabs}</div>
            <div class="tobi-lb-box">${rowsHtml}</div>
            <div class="tobi-row" style="margin-top:12px;">
              <button class="tobi-btn primary-glow" id="btn-lb-play">PLAY DAILY</button>
              <button class="tobi-btn secondary" id="btn-lb-back">BACK</button>
            </div>
          </div>
        </div>
      `;

      root.querySelectorAll<HTMLButtonElement>('[data-lb-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          lbMode = btn.dataset.lbMode as GameMode;
          loadDailyBoard(lbMode, true);
        });
      });
      root.querySelector('#btn-lb-play')?.addEventListener('click', () => {
        callbacks.onUserGesture();
        const playMode = lbMode === 'twister' && !save.twisterUnlocked ? 'flow' : lbMode;
        callbacks.onStartRun(playMode, 'daily', 1, selectedChaos);
      });
      root.querySelector('#btn-lb-back')?.addEventListener('click', () => {
        setScreen('hub');
      });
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
        pushCallout('COMPOSED!', 'save', 1.1);
        postSplashTip = '';
      } else if (ev.type === 'LAND') {
        postSplashTip = '';
        if (ev.isShortcut) {
          pushCallout('SHORTCUT!', 'shortcut', 1.1);
        }
      } else if (ev.type === 'SPLASH' && !save.onboarding.recoveredWobble) {
        if (ev.reason === 'mash') {
          postSplashTip = 'Don’t rush a wobble — pause a beat and hit the right symbol cleanly.';
        } else if (ev.reason === 'wobble_timeout') {
          postSplashTip = 'You can save a wobble — hit the next symbol cleanly before you slip.';
        }
      } else if (ev.type === 'LANTERN_COLLECT') {
        pushCallout(`LANTERN +${ev.bonus}`, 'lantern', 1.4);
      } else if (ev.type === 'BRIDGE_STEP' && ev.stepIndex === 3) {
        pushCallout('BRIDGE +300', 'bridge', 1.3);
      } else if (ev.type === 'SURGE_START') {
        pushCallout('SPIRIT SURGE ×2', 'surge', 1.6);
      } else if (ev.type === 'MILESTONE_GATE') {
        pushCallout(`TORII GATE ${ev.gateIndex}`, 'gate', 1.6);
      } else if (ev.type === 'VICTORY_LAND') {
        pushCallout('CROSSED!', 'clear', 1.6);
      }
    }
    if (callouts.length > 0) {
      for (const co of callouts) co.timer -= dt;
      callouts = callouts.filter((co) => co.timer > 0);
    }

    if (screen !== 'playing') {
      const lbKeyPart =
        screen === 'results'
          ? `${lbSubmitting}|${lbSubmittedRank}`
          : `${lbMode}|${lbLoading}|${lbOffline}|${lbSubmitting}|${lbSubmittedRank}|${lbEntries.length}`;
      const key = `${screen}|${howToTab}|${selectedMode}|${selectedCrossing}|${selectedStage}|${selectedChaos}|${save.chaosKeysUnlocked}|${save.twisterUnlocked}|${save.selectedScarf}|${save.completedGoalIds.length}|${save.playerName}|${lbKeyPart}|${JSON.stringify(save.settings)}|${state.score}|${disconnectBanner}`;
      if (key !== lastRenderedKey) {
        const sameScreen = screen === lastRenderedScreen;
        lastRenderedKey = key;
        lastRenderedScreen = screen;
        renderStaticScreen(save, state);
        if (sameScreen) {
          root.querySelectorAll('.tobi-card').forEach((el) => el.classList.add('no-enter'));
        } else {
          focusedIndex = -1;
        }
        applyFocusRing();
      }
      return;
    }

    // Minimal Gameplay HUD (§21 HUD budget)
    const totalMain = state.graph.stones.filter((s) => !s.isShortcut).length;
    const isEndless = state.crossingId === 'endless' || state.crossingId === 'daily';
    const pct = isEndless ? 100 : Math.min(100, Math.round((state.stonesCrossed / totalMain) * 100));
    const progressLabel = isEndless
      ? `${state.stonesCrossed} STONES · ${state.score}`
      : `${state.stonesCrossed} / ${totalMain}`;

    // Live contextual onboarding micro-tips (§22) — retires automatically once learned
    const verb = isTouchDevice() ? 'Tap' : 'Press';
    const curStone =
      state.currentStoneId !== null
        ? state.graph.stones.find((s) => s.id === state.currentStoneId) ?? null
        : null;
    const nextStone =
      state.currentStoneId === null
        ? state.graph.stones[0] ?? null
        : curStone && curStone.nextIds.length > 0
          ? state.graph.stones.find((s) => s.id === curStone.nextIds[0]) ?? null
          : null;

    let tip = '';
    const pulseSlots = new Set<LogicalSlot>();
    if (state.twisterResumeHoldRequired && curStone) {
      tip = `Hold [${getGlyph(curStone.slot)}] to resume`;
      pulseSlots.add(curStone.slot);
    } else if (postSplashTip && (state.playerState === 'Falling' || state.playerState === 'BankIdle')) {
      tip = postSplashTip;
    } else if (state.playerState === 'Wobbling' && !save.onboarding.recoveredWobble && nextStone) {
      if (curStone?.type === 'bridge' && curStone.sequenceSlots && state.bridgeProgress < 3) {
        const needed = curStone.sequenceSlots[state.bridgeProgress];
        tip = `Steady — ${verb.toLowerCase()} [${getGlyph(needed)}] cleanly to recover`;
        pulseSlots.add(needed);
      } else if (nextStone.type === 'chord' && nextStone.chordSlot) {
        tip = `Steady — ${verb.toLowerCase()} [${getGlyph(nextStone.slot)}] + [${getGlyph(nextStone.chordSlot)}] together`;
        pulseSlots.add(nextStone.slot);
        pulseSlots.add(nextStone.chordSlot);
      } else {
        tip = `Steady — ${verb.toLowerCase()} [${getGlyph(nextStone.slot)}] cleanly to recover`;
        pulseSlots.add(nextStone.slot);
      }
    } else if (state.playerState === 'BankIdle' && nextStone) {
      if (state.mode === 'stride' && !save.onboarding.seenStride) {
        tip = `Left foot, right foot · ${verb} [${getGlyph(nextStone.slot)}]`;
        pulseSlots.add(nextStone.slot);
      } else if (state.mode === 'twister' && !save.onboarding.seenTwister) {
        tip = `Hold [${getGlyph(nextStone.slot)}] to stay planted, then hold the next stone`;
        pulseSlots.add(nextStone.slot);
      } else if (!save.onboarding.completedIntro) {
        tip = `${verb} [${getGlyph(nextStone.slot)}] to leap onto the first stone`;
        pulseSlots.add(nextStone.slot);
      }
    } else if (
      (state.playerState === 'Grounded' || state.playerState === 'Airborne') &&
      nextStone
    ) {
      if (!save.onboarding.completedIntro && state.stonesCrossed === 1) {
        tip = `Nice! ${verb} [${getGlyph(nextStone.slot)}] to keep your rhythm`;
        pulseSlots.add(nextStone.slot);
      } else if (!save.onboarding.completedIntro && state.stonesCrossed === 2) {
        tip = `One more — ${verb.toLowerCase()} [${getGlyph(nextStone.slot)}] to build your rhythm`;
        pulseSlots.add(nextStone.slot);
      } else if (
        curStone?.type === 'bridge' &&
        curStone.sequenceSlots &&
        state.bridgeProgress < 3 &&
        !save.onboarding.seenBridge
      ) {
        const needed = curStone.sequenceSlots[state.bridgeProgress];
        tip = `Bridge — ${verb.toLowerCase()} [${getGlyph(needed)}] next (${state.bridgeProgress + 1} of 3)`;
        pulseSlots.add(needed);
      } else if (nextStone.type === 'bridge' && nextStone.sequenceSlots && !save.onboarding.seenBridge) {
        const [a, b, c] = nextStone.sequenceSlots;
        tip = `Bridge Stone ahead — ${verb.toLowerCase()} [${getGlyph(a)}] [${getGlyph(b)}] [${getGlyph(c)}] in order`;
        pulseSlots.add(a);
      } else if (nextStone.type === 'chord' && nextStone.chordSlot && !save.onboarding.seenChord) {
        tip = `Chord Stone — ${verb.toLowerCase()} [${getGlyph(nextStone.slot)}] + [${getGlyph(nextStone.chordSlot)}] together!`;
        pulseSlots.add(nextStone.slot);
        pulseSlots.add(nextStone.chordSlot);
      } else if (nextStone.type === 'echo' && state.mode !== 'twister' && state.echoRemaining > 0 && !save.onboarding.seenEcho) {
        tip = `Echo primed! ${verb} [${getGlyph(nextStone.slot)}] once more to leap!`;
        pulseSlots.add(nextStone.slot);
      } else if (nextStone.type === 'echo' && state.mode !== 'twister' && !save.onboarding.seenEcho) {
        tip = `Echo Stone (×2) ahead — ${verb.toLowerCase()} [${getGlyph(nextStone.slot)}] twice to leap onto it`;
        pulseSlots.add(nextStone.slot);
      } else if (nextStone.type === 'sinker' && !save.onboarding.seenSinker) {
        tip = `Cracked Stone ahead — it sinks if you hesitate, keep moving!`;
      } else if (nextStone.type === 'mist' && !save.onboarding.seenMist) {
        tip = `Mist Stone revealed — ${verb.toLowerCase()} [${getGlyph(nextStone.slot)}] to cross`;
      }
    }

    const deviceLabel = state.chaosKeys
      ? 'CHAOS KB'
      : activeDevice === 'gamepad'
        ? 'GAMEPAD'
        : activeDevice === 'touch'
          ? 'TOUCH'
          : 'KB';

    const showTouchDock =
      !state.chaosKeys &&
      (activeDevice === 'touch' ||
        (typeof window !== 'undefined' &&
          (window.matchMedia('(pointer: coarse)').matches ||
            navigator.maxTouchPoints > 0 ||
            new URLSearchParams(window.location.search).get('touch') === '1')));

    // Mount HUD DOM skeleton once when entering 'playing' to avoid per-frame DOM churn (Important #4)
    if (lastRenderedKey !== 'playing') {
      root.innerHTML = `
        <div class="tobi-hud" data-screen="playing">
          <div class="tobi-hud-top">
            <div class="tobi-pill tobi-hud-counter">
              <span><span class="tobi-hud-stones" id="hud-stones">0</span><span class="tobi-hud-stones-lbl" id="hud-stones-lbl">STONES</span></span>
              <span class="tobi-hud-score" id="hud-score">0</span>
            </div>
            <div class="tobi-hud-right">
              <div class="tobi-pill tobi-flow-badge" id="hud-flow" style="display:none;"></div>
              <button class="tobi-pause-btn" id="hud-pause-btn" aria-label="Pause">${ICON_PAUSE_SVG}</button>
            </div>
          </div>
          <div class="tobi-callout-feed" id="hud-callouts" aria-live="polite"></div>
          <div class="tobi-tip" id="hud-tip" style="display:none;"></div>
          <div class="tobi-touch-dock" id="hud-touch-dock" style="display:none;">
            <div class="tobi-diamond">
              <button class="tobi-pad left-hand pos-top" data-slot="L2">▲</button>
              <button class="tobi-pad left-hand pos-left" data-slot="L0">◀</button>
              <button class="tobi-pad left-hand pos-right" data-slot="L3">▶</button>
              <button class="tobi-pad left-hand pos-bottom" data-slot="L1">▼</button>
            </div>
            <div class="tobi-diamond">
              <button class="tobi-pad right-hand pos-top" data-slot="R3">Y</button>
              <button class="tobi-pad right-hand pos-left" data-slot="R2">X</button>
              <button class="tobi-pad right-hand pos-right" data-slot="R1">B</button>
              <button class="tobi-pad right-hand pos-bottom" data-slot="R0">A</button>
            </div>
          </div>
          <div class="tobi-debug" id="hud-debug" style="display:none;"></div>
        </div>
      `;

      root.querySelector('#hud-pause-btn')?.addEventListener('click', () => {
        callbacks.onPause();
      });

      root.querySelectorAll<HTMLButtonElement>('.tobi-pad').forEach((btn) => {
        const slot = btn.dataset.slot as StandardSlot;
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          btn.setPointerCapture(e.pointerId);
          btn.classList.add('pressed');
          callbacks.onUserGesture();
          callbacks.onTouchDown(slot, e.pointerId);
        });
        const release = (e: PointerEvent) => {
          btn.classList.remove('pressed');
          callbacks.onTouchUp(e.pointerId);
        };
        btn.addEventListener('pointerup', release);
        btn.addEventListener('pointercancel', release);
      });

      lastRenderedKey = 'playing';
    }

    const touchDockEl = root.querySelector<HTMLElement>('#hud-touch-dock');
    if (touchDockEl) {
      touchDockEl.style.display = showTouchDock ? 'flex' : 'none';
      if (showTouchDock) {
        touchDockEl.querySelectorAll<HTMLButtonElement>('.tobi-pad').forEach((btn) => {
          btn.classList.toggle('hint-pulse', pulseSlots.has(btn.dataset.slot as LogicalSlot));
        });
      }
    }

    const stonesEl = root.querySelector<HTMLElement>('#hud-stones');
    if (stonesEl) stonesEl.textContent = isEndless ? String(state.stonesCrossed) : `${state.stonesCrossed}/${totalMain}`;

    const stonesLblEl = root.querySelector<HTMLElement>('#hud-stones-lbl');
    if (stonesLblEl) stonesLblEl.textContent = state.crossingId === 'daily' ? 'DAILY' : 'STONES';

    const scoreEl = root.querySelector<HTMLElement>('#hud-score');
    if (scoreEl) scoreEl.textContent = state.score.toLocaleString();

    const flowEl = root.querySelector<HTMLElement>('#hud-flow');
    if (flowEl) {
      flowEl.style.display = state.surgeActive || state.flowMultiplier >= 2 ? 'block' : 'none';
      flowEl.classList.toggle('surge', state.surgeActive);
      flowEl.textContent = state.surgeActive ? 'SURGE ×2' : `×${state.flowMultiplier}`;
    }

    const feedEl = root.querySelector<HTMLElement>('#hud-callouts');
    if (feedEl) {
      // Diff by id so callouts already on screen keep their position and don't replay the slide-in
      const key = callouts.map((co) => `${co.id}${co.timer < 0.3 ? 'o' : ''}`).join(',');
      if (key !== lastCalloutKey) {
        lastCalloutKey = key;
        const live = new Set(callouts.map((co) => String(co.id)));
        feedEl.querySelectorAll<HTMLElement>('.tobi-callout').forEach((el) => {
          if (!live.has(el.dataset.id ?? '')) el.remove();
        });
        callouts.forEach((co, idx) => {
          let el = feedEl.querySelector<HTMLElement>(`.tobi-callout[data-id="${co.id}"]`);
          if (!el) {
            el = document.createElement('div');
            el.className = `tobi-callout ${co.kind}`;
            el.dataset.id = String(co.id);
            el.textContent = co.text;
          }
          el.classList.toggle('out', co.timer < 0.3);
          if (feedEl.children[idx] !== el) feedEl.insertBefore(el, feedEl.children[idx] ?? null);
        });
      }
    }

    const tipEl = root.querySelector<HTMLElement>('#hud-tip');
    if (tipEl) {
      tipEl.style.display = tip ? 'block' : 'none';
      if (tip) tipEl.textContent = tip;
    }

    const debugEl = root.querySelector<HTMLElement>('#hud-debug');
    if (debugEl) {
      debugEl.style.display = debugEnabled ? 'block' : 'none';
      if (debugEnabled) {
        debugEl.textContent = `state=${state.playerState} stone=${state.currentStoneId ?? 'bank'} wobble=${state.wobbleTimer.toFixed(2)} sink=${state.sinkElapsed.toFixed(2)} tier=${state.altitudeTier} seed=${state.seed}`;
      }
    }
  };

  const MODES_ORDER: GameMode[] = ['flow', 'stride', 'twister'];

  const DEFAULT_FOCUS_ID: Partial<Record<ScreenName, string>> = {
    title: 'btn-enter',
    hub: 'btn-start',
    paused: 'btn-resume',
    results: 'btn-retry-res',
    settings: 'btn-back-hub',
    howto: 'btn-close-howto',
    credits: 'btn-credits-back',
    leaderboard: 'btn-lb-back',
  };

  const getFocusables = (): HTMLElement[] => {
    const els = Array.from(
      root.querySelectorAll<HTMLElement>(
        'button:not([disabled]), .tobi-crossing-card, input[type="range"]:not([disabled]), input[type="text"]:not([disabled])'
      )
    );
    return els.filter((el) => el.offsetParent !== null);
  };

  const applyFocusRing = (): void => {
    root.querySelectorAll('.tobi-gp-focus').forEach((el) => el.classList.remove('tobi-gp-focus'));
    if (focusedIndex < 0) return;
    const list = getFocusables();
    if (list.length === 0) return;
    const clamped = ((focusedIndex % list.length) + list.length) % list.length;
    focusedIndex = clamped;
    const target = list[clamped];
    target.classList.add('tobi-gp-focus');
    target.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  };

  const navigateMenu = (dir: MenuNavDir): void => {
    if (screen === 'playing') return;
    const list = getFocusables();
    if (list.length === 0) return;

    // If a range slider is currently focused, Left/Right adjusts its value directly
    if (focusedIndex >= 0 && focusedIndex < list.length && (dir === 'left' || dir === 'right')) {
      const cur = list[focusedIndex];
      if (cur instanceof HTMLInputElement && cur.type === 'range') {
        const step = Number(cur.step) || 0.05;
        const min = Number(cur.min) || 0;
        const max = Number(cur.max) || 1;
        const nextVal = Math.min(max, Math.max(min, Number(cur.value) + (dir === 'right' ? step : -step)));
        cur.value = String(Number(nextVal.toFixed(2)));
        cur.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
    }

    if (focusedIndex < 0) {
      const defId = DEFAULT_FOCUS_ID[screen];
      const defIdx = defId ? list.findIndex((el) => el.id === defId) : 0;
      focusedIndex = defIdx >= 0 ? defIdx : 0;
    } else {
      const delta = dir === 'down' || dir === 'right' ? 1 : -1;
      focusedIndex = (focusedIndex + delta + list.length) % list.length;
    }
    applyFocusRing();
  };

  const activateFocused = (): boolean => {
    if (screen === 'playing') return false;
    const list = getFocusables();
    if (list.length === 0) return false;
    let target: HTMLElement | undefined;
    if (focusedIndex >= 0 && focusedIndex < list.length) {
      target = list[focusedIndex];
    } else {
      const defId = DEFAULT_FOCUS_ID[screen];
      target = (defId ? list.find((el) => el.id === defId) : undefined) ?? list[0];
    }
    if (!target) return false;
    if (target instanceof HTMLInputElement && target.type === 'text') {
      target.focus();
      return true;
    }
    target.click();
    return true;
  };

  const handleBack = (): boolean => {
    if (screen === 'playing') return false;
    if (screen === 'credits') {
      setScreen('title');
      return true;
    }
    if (screen === 'howto') {
      closeHowTo();
      return true;
    }
    if (screen === 'settings') {
      closeSettings();
      return true;
    }
    if (screen === 'leaderboard') {
      setScreen('hub');
      return true;
    }
    if (screen === 'hub') {
      setScreen('title');
      return true;
    }
    if (screen === 'results') {
      callbacks.onReturnMenu();
      return true;
    }
    if (screen === 'paused') {
      disconnectBanner = false;
      callbacks.onResume();
      return true;
    }
    return false;
  };

  return {
    getScreen: () => screen,
    setScreen,
    setRunSummary: (summary) => {
      runSummary = summary;
      lbSubmittedRank = null;
      lbRejected = false;
      lbSubmitting = false;
      lbLoadedKey = '';
      resultsAnimated = false;
      draftPlayerName = null;
      lastRenderedKey = '';
    },
    openSettingsFrom,
    closeSettings,
    openHowToFrom,
    closeHowTo,
    setSelection: (mode, crossingId, stage, chaosKeys) => {
      selectedMode = mode;
      selectedCrossing = crossingId;
      selectedStage = stage;
      selectedChaos = chaosKeys;
      lastRenderedKey = '';
    },
    getSelection: () => ({
      mode: selectedMode,
      crossingId: selectedCrossing,
      stage: selectedStage,
      chaosKeys: selectedChaos,
    }),
    cycleMode: (delta: number) => {
      const idx = MODES_ORDER.indexOf(selectedMode);
      selectedMode = MODES_ORDER[(idx + delta + MODES_ORDER.length) % MODES_ORDER.length];
      lastRenderedKey = '';
    },
    cycleCrossing: (delta: number) => {
      const idx = CROSSING_ORDER.indexOf(selectedCrossing);
      selectedCrossing = CROSSING_ORDER[(idx + delta + CROSSING_ORDER.length) % CROSSING_ORDER.length];
      lastRenderedKey = '';
    },
    navigateMenu,
    activateFocused,
    handleBack,
    clearDisconnectBanner: () => {
      disconnectBanner = false;
      lastRenderedKey = '';
    },
    update,
  };
}
