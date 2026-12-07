import type { GameState, SimEvent } from '../sim/types';

export interface AudioEngine {
  unlock(): void;
  handleEvents(events: SimEvent[], state: Readonly<GameState>): void;
  updatePulse(state: Readonly<GameState>, dt: number, isMenu?: boolean): void;
  setVolumes(master: number, sfx: number, music: number): void;
  setSuspended(suspended: boolean): void;
}

const PENTATONIC_HZ = [293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99];

/** Generate warm pink-ish noise (Paul Kellet's filter) for realistic water, wind & stone Foley. */
function createPinkNoiseBuffer(ac: AudioContext, seconds: number): AudioBuffer {
  const len = Math.max(1, Math.floor(ac.sampleRate * seconds));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const out = buffer.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
    b6 = white * 0.115926;
  }
  return buffer;
}

export function createAudioEngine(): AudioEngine {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let sfxGain: GainNode | null = null;
  let ambienceGain: GainNode | null = null;
  let musicGain: GainNode | null = null;

  let riverGain: GainNode | null = null;
  let rapidsGain: GainNode | null = null;
  let windGain: GainNode | null = null;
  let sharedNoiseBuf: AudioBuffer | null = null;

  let ambientStarted = false;
  let musicAttempted = false;
  let musicLoaded = false;

  let masterVol = 0.85;
  let sfxVol = 0.9;
  let musicVol = 0.6;
  let noteStep = 0;
  let sinkCreakTimer = 0;
  let windChimeTimer = 2.8;

  const ensureContext = (): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
      masterGain = ctx.createGain();
      sfxGain = ctx.createGain();
      ambienceGain = ctx.createGain();
      musicGain = ctx.createGain();

      masterGain.gain.value = masterVol;
      sfxGain.gain.value = sfxVol;
      ambienceGain.gain.value = sfxVol * 0.55;
      musicGain.gain.value = musicVol * 0.85;

      sfxGain.connect(masterGain);
      ambienceGain.connect(masterGain);
      musicGain.connect(masterGain);
      masterGain.connect(ctx.destination);

      sharedNoiseBuf = createPinkNoiseBuffer(ctx, 3.0);
    }
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    if (!ambientStarted && ctx && ambienceGain && sharedNoiseBuf) {
      ambientStarted = true;
      startBiomeAmbience(ctx, ambienceGain, sharedNoiseBuf);
    }
    if (!musicAttempted && ctx && musicGain) {
      musicAttempted = true;
      void loadFullOstTheme(ctx, musicGain, './audio/ost-theme.m4a');
    }
    return ctx;
  };

  /** Load Mike's full-mix Shadowed Harp OST (71 BPM) cleanly with seamless looping. */
  const loadFullOstTheme = async (ac: AudioContext, dest: GainNode, url: string): Promise<void> => {
    try {
      const res = await fetch(url);
      if (!res.ok || (res.headers.get('content-type') ?? '').includes('text/html')) {
        return;
      }
      const buffer = await ac.decodeAudioData(await res.arrayBuffer());
      const src = ac.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(dest);
      src.start(ac.currentTime + 0.04);
      musicLoaded = true;
    } catch {
      // OST unavailable offline — stay cleanly on biome ambience + Foley
    }
  };

  const startBiomeAmbience = (ac: AudioContext, dest: GainNode, noiseBuf: AudioBuffer): void => {
    // 1. Deep river current bed (warm low-mid rushing water)
    const riverSrc = ac.createBufferSource();
    riverSrc.buffer = noiseBuf;
    riverSrc.loop = true;
    const riverFilter = ac.createBiquadFilter();
    riverFilter.type = 'lowpass';
    riverFilter.frequency.value = 380;
    riverFilter.Q.value = 0.7;

    const riverLfo = ac.createOscillator();
    riverLfo.frequency.value = 0.22;
    const riverLfoGain = ac.createGain();
    riverLfoGain.gain.value = 95;
    riverLfo.connect(riverLfoGain);
    riverLfoGain.connect(riverFilter.frequency);
    riverLfo.start();

    riverGain = ac.createGain();
    riverGain.gain.value = 0.42;
    riverSrc.connect(riverFilter);
    riverFilter.connect(riverGain);
    riverGain.connect(dest);
    riverSrc.start();

    // 2. Sparkling rapids / brook shimmer (gentle high-mid water froth)
    const rapidsSrc = ac.createBufferSource();
    rapidsSrc.buffer = noiseBuf;
    rapidsSrc.loop = true;
    const rapidsFilter = ac.createBiquadFilter();
    rapidsFilter.type = 'bandpass';
    rapidsFilter.frequency.value = 1650;
    rapidsFilter.Q.value = 1.3;

    const rapidsLfo = ac.createOscillator();
    rapidsLfo.frequency.value = 0.35;
    const rapidsLfoGain = ac.createGain();
    rapidsLfoGain.gain.value = 320;
    rapidsLfo.connect(rapidsLfoGain);
    rapidsLfoGain.connect(rapidsFilter.frequency);
    rapidsLfo.start();

    rapidsGain = ac.createGain();
    rapidsGain.gain.value = 0.14;
    rapidsSrc.connect(rapidsFilter);
    rapidsFilter.connect(rapidsGain);
    rapidsGain.connect(dest);
    rapidsSrc.start();

    // 3. Cloud Gorge high-altitude breeze (fades in smoothly as player climbs)
    const windSrc = ac.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    const windFilter = ac.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 720;
    windFilter.Q.value = 2.4;

    const windLfo = ac.createOscillator();
    windLfo.frequency.value = 0.14;
    const windLfoGain = ac.createGain();
    windLfoGain.gain.value = 240;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windFilter.frequency);
    windLfo.start();

    windGain = ac.createGain();
    windGain.gain.value = 0.0001;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(dest);
    windSrc.start();
  };

  const duckMix = (ac: AudioContext): void => {
    const now = ac.currentTime;
    if (musicGain && musicLoaded) {
      const target = musicVol * 0.85;
      musicGain.gain.cancelScheduledValues(now);
      if (target <= 0.0001) {
        musicGain.gain.setValueAtTime(0, now);
      } else {
        musicGain.gain.setValueAtTime(target * 0.58, now);
        musicGain.gain.exponentialRampToValueAtTime(target, now + 0.55);
      }
    }
    if (ambienceGain) {
      const target = sfxVol * 0.55;
      ambienceGain.gain.cancelScheduledValues(now);
      if (target <= 0.0001) {
        ambienceGain.gain.setValueAtTime(0, now);
      } else {
        ambienceGain.gain.setValueAtTime(target * 0.55, now);
        ambienceGain.gain.exponentialRampToValueAtTime(target, now + 0.5);
      }
    }
  };

  const playTone = (
    ac: AudioContext,
    freq: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    freqEnd?: number,
    delaySec = 0,
    attackSec = 0.006
  ): void => {
    if (!sfxGain) return;
    const start = ac.currentTime + delaySec;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + duration);
    }
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(gainPeak, start + attackSec);
    g.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(g);
    g.connect(sfxGain);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  };

  const playFilteredNoise = (
    ac: AudioContext,
    duration: number,
    freqStart: number,
    gainPeak: number,
    filterType: BiquadFilterType = 'bandpass',
    q = 1.2,
    freqEnd?: number,
    delaySec = 0
  ): void => {
    if (!sfxGain) return;
    const start = ac.currentTime + delaySec;
    const len = Math.max(1, Math.floor(ac.sampleRate * duration));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 1.5);
      ch[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    const filter = ac.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, start);
    if (freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + duration);
    }
    filter.Q.value = q;
    const g = ac.createGain();
    g.gain.setValueAtTime(gainPeak, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(sfxGain);
    src.start(start);
  };

  /** Organic limestone footstep: crisp sole click + damped hollow stone thud + subtle harmonic tint. */
  const playStoneFootstep = (ac: AudioContext, flowMult: number, isShortcut: boolean): void => {
    const jitter = 0.96 + Math.random() * 0.08;
    // Sole-on-stone contact transient
    playFilteredNoise(ac, 0.032, 1650 * jitter, 0.22, 'bandpass', 1.8, 900);
    // Warm limestone body thump
    playTone(ac, 185 * jitter, 0.075, 'triangle', 0.28, 92, 0, 0.003);
    // Subtle natural pitch resonance that warms up slightly with Flow cadence
    const harmonic = PENTATONIC_HZ[(noteStep + flowMult) % PENTATONIC_HZ.length];
    noteStep += 1;
    const toneVol = isShortcut ? 0.16 : 0.065 + Math.min(3, flowMult - 1) * 0.02;
    playTone(ac, harmonic * (isShortcut ? 1.5 : 1), isShortcut ? 0.22 : 0.11, 'sine', toneVol, undefined, 0.004);
  };

  const updatePulse = (state: Readonly<GameState>, dt: number, isMenu = false): void => {
    if (!ctx) return;
    const now = ctx.currentTime;

    // Crossfade river current ↔ high-altitude Cloud Gorge wind smoothly with elevation
    const skyBlend = isMenu
      ? 0
      : state.crossingId === 'cloud'
        ? 1
        : Math.min(1, Math.max(0, (state.playerY - 1.5) / 8.5));
    if (riverGain && rapidsGain && windGain) {
      const riverTarget = Math.max(0.0001, (1 - skyBlend * 0.92) * 0.42);
      const rapidsTarget = Math.max(0.0001, (1 - skyBlend) * (0.14 + (isMenu ? 0 : state.altitudeTier * 0.04)));
      const windTarget = Math.max(0.0001, skyBlend * 0.36);
      riverGain.gain.setTargetAtTime(riverTarget, now, 0.25);
      rapidsGain.gain.setTargetAtTime(rapidsTarget, now, 0.25);
      windGain.gain.setTargetAtTime(windTarget, now, 0.25);
    }

    if (state.paused || isMenu) return;

    // Subtle stone-creak rumble while standing on a Sinker stone
    if (state.playerState === 'Grounded' && state.sinkElapsed > 0.12 && sfxVol > 0.001) {
      sinkCreakTimer += dt;
      if (sinkCreakTimer >= 0.16) {
        sinkCreakTimer = 0;
        playFilteredNoise(ctx, 0.055, 360 + Math.random() * 140, 0.09, 'bandpass', 2.4, 210);
        playTone(ctx, 92 + Math.random() * 18, 0.06, 'triangle', 0.08, 60);
      }
    } else {
      sinkCreakTimer = 0;
    }

    // Delicate bamboo/wind-chime glint occasionally while floating in Cloud Gorge
    if (skyBlend > 0.55 && state.playerState !== 'Falling' && sfxVol > 0.001) {
      windChimeTimer -= dt;
      if (windChimeTimer <= 0) {
        windChimeTimer = 3.6 + Math.random() * 2.8;
        const chimeHz = PENTATONIC_HZ[Math.floor(Math.random() * PENTATONIC_HZ.length)] * 2;
        playTone(ctx, chimeHz, 0.85, 'sine', 0.045, undefined, 0, 0.015);
      }
    }
  };

  const handleEvents = (events: SimEvent[], state: Readonly<GameState>): void => {
    if (events.length === 0 || !ctx) return;
    for (const ev of events) {
      if (ev.type === 'STEP_LAUNCH') {
        // Subtle athletic foot-spring + cloth air whoosh
        playFilteredNoise(ctx, 0.055, 1300, 0.075, 'highpass', 0.8, 2200);
        playTone(ctx, 130, 0.045, 'sine', 0.07, 210, 0, 0.003);
      } else if (ev.type === 'LAND') {
        if (ev.stoneType === 'sinker') {
          // Hollow brittle crack + gravel crunch
          playFilteredNoise(ctx, 0.08, 720, 0.24, 'bandpass', 1.4, 340);
          playTone(ctx, 145, 0.14, 'triangle', 0.3, 68, 0, 0.003);
        } else if (ev.stoneType === 'mist') {
          // Airy mist dispersion + soft damp stone tap
          playFilteredNoise(ctx, 0.14, 1800, 0.16, 'bandpass', 1.1, 780);
          playStoneFootstep(ctx, ev.flowMultiplier, false);
        } else {
          playStoneFootstep(ctx, ev.flowMultiplier, ev.isShortcut);
        }
        // Subtle pentatonic koto/chime note climbing with Clean Streak (blossoms during Spirit Surge)
        if (state.cleanStreak >= 2 && sfxVol > 0.001) {
          const idx = (state.cleanStreak - 2) % PENTATONIC_HZ.length;
          const octave = state.cleanStreak >= 12 ? 2 : 1;
          const hz = PENTATONIC_HZ[idx] * octave;
          const gain = Math.min(0.11, 0.055 + Math.min(state.cleanStreak, 20) * 0.0025);
          playTone(ctx, hz, 0.22, 'triangle', gain, undefined, 0, 0.004);
          if (state.surgeActive) {
            playTone(ctx, hz * 2, 0.28, 'sine', 0.055, undefined, 0.018, 0.006);
          }
        }
      } else if (ev.type === 'ECHO_BOUNCE') {
        // Resonant harmonic stone prime (tactile knock + warm bell overtone)
        playFilteredNoise(ctx, 0.028, 1900, 0.15, 'bandpass', 2.0);
        playTone(ctx, 523.25, 0.16, 'triangle', 0.2, undefined, 0, 0.004);
        playTone(ctx, 783.99, 0.22, 'sine', 0.15, undefined, 0.025, 0.006);
      } else if (ev.type === 'CHORD_PRIME') {
        playFilteredNoise(ctx, 0.02, 2100, 0.12, 'bandpass', 2.2);
        playTone(ctx, 440.0, 0.1, 'triangle', 0.14, undefined, 0, 0.003);
      } else if (ev.type === 'BRIDGE_STEP') {
        // Rising 3-note pentatonic sprint riff across the long Bridge slab
        const riffNotes = [PENTATONIC_HZ[0], PENTATONIC_HZ[2], PENTATONIC_HZ[4] * 2];
        const hz = riffNotes[ev.stepIndex - 1] ?? PENTATONIC_HZ[0];
        playFilteredNoise(ctx, 0.026, 1600 + ev.stepIndex * 320, 0.12, 'bandpass', 1.8);
        playTone(ctx, hz, 0.22, 'triangle', 0.15, undefined, 0, 0.003);
        if (ev.stepIndex === 3) {
          playTone(ctx, hz * 1.5, 0.3, 'sine', 0.11, undefined, 0.035, 0.006);
        }
      } else if (ev.type === 'LANTERN_COLLECT') {
        playTone(ctx, 587.33, 0.24, 'triangle', 0.2, undefined, 0, 0.005);
        playTone(ctx, 880.0, 0.3, 'sine', 0.18, undefined, 0.045, 0.006);
        playTone(ctx, 1174.66, 0.4, 'sine', 0.14, undefined, 0.09, 0.008);
      } else if (ev.type === 'SURGE_START') {
        playTone(ctx, 392.0, 0.55, 'triangle', 0.22, undefined, 0, 0.01);
        playTone(ctx, 587.33, 0.65, 'sine', 0.18, undefined, 0.05, 0.01);
        playTone(ctx, 783.99, 0.8, 'sine', 0.16, undefined, 0.1, 0.012);
      } else if (ev.type === 'MILESTONE_GATE') {
        // Sacred wooden clapper (hyōshigi) + deep resonant shrine bell
        duckMix(ctx);
        playFilteredNoise(ctx, 0.035, 2200, 0.25, 'bandpass', 3.2);
        playTone(ctx, 220.0, 1.45, 'sine', 0.26, undefined, 0.02, 0.008);
        playTone(ctx, 329.63, 1.25, 'triangle', 0.16, undefined, 0.02, 0.008);
        playTone(ctx, 659.25, 1.05, 'sine', 0.13, undefined, 0.04, 0.01);
        playTone(ctx, 987.77, 1.35, 'sine', 0.08, undefined, 0.07, 0.015);
      } else if (ev.type === 'WOBBLE_START') {
        // Gritty wet-stone shoe slip scrape + hollow low thud
        playFilteredNoise(ctx, 0.14, 1400, 0.26, 'bandpass', 1.6, 480);
        playTone(ctx, 175, 0.14, 'triangle', 0.22, 95, 0, 0.005);
      } else if (ev.type === 'COMPOSED_SAVE') {
        // Confident dry foot plant + crisp crystalline recovery glint
        playFilteredNoise(ctx, 0.035, 1750, 0.22, 'bandpass', 1.8);
        playTone(ctx, 392.0, 0.18, 'triangle', 0.18, undefined, 0, 0.004);
        playTone(ctx, 587.33, 0.24, 'sine', 0.16, undefined, 0.03, 0.006);
      } else if (ev.type === 'SPLASH') {
        duckMix(ctx);
        if (ev.isSky) {
          // Airy sweeping wind gust + soft cloud poof
          playFilteredNoise(ctx, 0.36, 950, 0.28, 'bandpass', 0.9, 320);
          playTone(ctx, 420, 0.32, 'sine', 0.14, 130);
        } else {
          // Deep water plunge + splash spray + rising bubble pops
          playTone(ctx, 145, 0.26, 'sine', 0.32, 46, 0, 0.004);
          playFilteredNoise(ctx, 0.44, 1100, 0.44, 'bandpass', 0.85, 380);
          playTone(ctx, 310, 0.075, 'sine', 0.11, 620, 0.09, 0.004);
          playTone(ctx, 410, 0.07, 'sine', 0.09, 790, 0.16, 0.004);
          playTone(ctx, 520, 0.065, 'sine', 0.07, 940, 0.23, 0.004);
        }
        noteStep = 0;
      } else if (ev.type === 'CROSSING_CLEAR') {
        duckMix(ctx);
        const ac = ctx;
        const notes = [392.0, 440.0, 523.25, 659.25, 783.99];
        notes.forEach((hz, idx) => {
          playTone(ac, hz, 0.38, 'triangle', 0.18, undefined, idx * 0.075, 0.006);
        });
      } else if (ev.type === 'VICTORY_LAND') {
        playTone(ctx, 261.63, 1.3, 'sine', 0.28);
        playTone(ctx, 523.25, 1.05, 'triangle', 0.2);
        playTone(ctx, 659.25, 1.1, 'sine', 0.16);
        playTone(ctx, 783.99, 1.15, 'sine', 0.14);
      }
    }
  };

  return {
    unlock: () => {
      ensureContext();
    },
    handleEvents,
    updatePulse,
    setVolumes: (master, sfx, music) => {
      masterVol = master;
      sfxVol = sfx;
      musicVol = music;
      const now = ctx?.currentTime ?? 0;
      if (masterGain) {
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setValueAtTime(masterVol, now);
      }
      if (sfxGain) {
        sfxGain.gain.cancelScheduledValues(now);
        sfxGain.gain.setValueAtTime(sfxVol, now);
      }
      if (ambienceGain) {
        ambienceGain.gain.cancelScheduledValues(now);
        ambienceGain.gain.setValueAtTime(sfxVol * 0.55, now);
      }
      if (musicGain) {
        musicGain.gain.cancelScheduledValues(now);
        musicGain.gain.setValueAtTime(musicVol * 0.85, now);
      }
    },
    setSuspended: (suspended) => {
      if (!ctx) return;
      if (suspended && ctx.state === 'running') void ctx.suspend();
      if (!suspended && ctx.state === 'suspended') void ctx.resume();
    },
  };
}
