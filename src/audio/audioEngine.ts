import type { GameState, SimEvent } from '../sim/types';

export interface AudioEngine {
  unlock(): void;
  handleEvents(events: SimEvent[], state: Readonly<GameState>): void;
  updatePulse(state: Readonly<GameState>, dt: number): void;
  setVolumes(master: number, sfx: number, music: number): void;
  setSuspended(suspended: boolean): void;
}

const PENTATONIC_HZ = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];

export function createAudioEngine(): AudioEngine {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let sfxGain: GainNode | null = null;
  let musicGain: GainNode | null = null;
  let ambientStarted = false;

  let masterVol = 0.85;
  let sfxVol = 0.9;
  let musicVol = 0.6;
  let noteStep = 0;
  let pulseTimer = 0;
  let pulseIndex = 0;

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
      musicGain = ctx.createGain();
      masterGain.gain.value = masterVol;
      sfxGain.gain.value = sfxVol;
      musicGain.gain.value = musicVol * 0.25;
      sfxGain.connect(masterGain);
      musicGain.connect(masterGain);
      masterGain.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    if (!ambientStarted && ctx && musicGain) {
      ambientStarted = true;
      startAmbientBed(ctx, musicGain);
    }
    return ctx;
  };

  const startAmbientBed = (ac: AudioContext, dest: GainNode): void => {
    // Gentle filtered river/wind noise bed
    const len = ac.sampleRate * 2;
    const buffer = ac.createBuffer(1, len, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.18;
    }
    const src = ac.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.9;

    src.connect(filter);
    filter.connect(dest);
    src.start();
  };

  const duckAmbient = (ac: AudioContext): void => {
    if (!musicGain) return;
    const now = ac.currentTime;
    const target = musicVol * 0.25;
    musicGain.gain.cancelScheduledValues(now);
    if (target <= 0.0001) {
      musicGain.gain.setValueAtTime(0, now);
      return;
    }
    musicGain.gain.setValueAtTime(target * 0.56, now); // ~5 dB duck
    musicGain.gain.exponentialRampToValueAtTime(target, now + 0.4);
  };

  const updatePulse = (state: Readonly<GameState>, dt: number): void => {
    if (!ctx || !musicGain || musicVol <= 0.001 || state.paused || state.playerState === 'BankIdle' || state.playerState === 'Falling') {
      return;
    }
    if (state.flowMultiplier < 2) {
      pulseTimer = 0;
      return;
    }
    // Adaptive Japanese pentatonic koto/marimba groove that layers in at Flow ×2 → ×4
    const interval = state.flowMultiplier >= 4 ? 0.24 : state.flowMultiplier === 3 ? 0.30 : 0.38;
    pulseTimer += dt;
    if (pulseTimer >= interval) {
      pulseTimer -= interval;
      const pattern = [0, 2, 4, 3, 5, 4, 2, 1];
      const hz = PENTATONIC_HZ[pattern[pulseIndex % pattern.length]] * (state.altitudeTier >= 2 ? 1.5 : 1);
      pulseIndex += 1;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, now);
      const peak = Math.min(0.18, (0.06 + (state.flowMultiplier - 2) * 0.035) * musicVol);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(g);
      g.connect(musicGain);
      osc.start(now);
      osc.stop(now + 0.24);
    }
  };

  const playTone = (
    ac: AudioContext,
    freq: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    freqEnd?: number
  ): void => {
    if (!sfxGain) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  };

  const playNoiseBurst = (ac: AudioContext, duration: number, freq: number, gainPeak: number): void => {
    if (!sfxGain) return;
    const len = Math.max(1, Math.floor(ac.sampleRate * duration));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const g = ac.createGain();
    g.gain.value = gainPeak;
    src.connect(filter);
    filter.connect(g);
    g.connect(sfxGain);
    src.start();
  };

  const handleEvents = (events: SimEvent[], _state: Readonly<GameState>): void => {
    if (events.length === 0 || !ctx) return;
    for (const ev of events) {
      if (ev.type === 'LAND') {
        const pitch = PENTATONIC_HZ[(noteStep + ev.flowMultiplier) % PENTATONIC_HZ.length];
        noteStep += 1;
        if (ev.isShortcut) {
          playTone(ctx, pitch * 1.5, 0.22, 'triangle', 0.32);
          playTone(ctx, pitch * 2.0, 0.26, 'sine', 0.22);
        } else if (ev.stoneType === 'sinker') {
          playTone(ctx, 130, 0.16, 'triangle', 0.34, 75);
          playNoiseBurst(ctx, 0.12, 520, 0.14);
        } else if (ev.stoneType === 'echo') {
          playTone(ctx, pitch * 1.15, 0.14, 'triangle', 0.24);
        } else if (ev.stoneType === 'mist') {
          playNoiseBurst(ctx, 0.1, 1200, 0.16);
          playTone(ctx, pitch * 1.25, 0.18, 'sine', 0.22);
        } else {
          playTone(ctx, 210, 0.06, 'triangle', 0.25, 110);
          playTone(ctx, pitch, 0.18, 'sine', 0.22);
        }
      } else if (ev.type === 'ECHO_BOUNCE') {
        playTone(ctx, 523.25, 0.12, 'triangle', 0.28);
        playTone(ctx, 659.25, 0.16, 'sine', 0.22);
      } else if (ev.type === 'MILESTONE_GATE') {
        duckAmbient(ctx);
        playTone(ctx, 392.0, 0.65, 'sine', 0.28);
        playTone(ctx, 587.33, 0.72, 'triangle', 0.24);
        playTone(ctx, 783.99, 0.85, 'sine', 0.22);
      } else if (ev.type === 'WOBBLE_START') {
        playTone(ctx, 340, 0.16, 'sawtooth', 0.2, 160);
        playTone(ctx, 190, 0.08, 'square', 0.12);
      } else if (ev.type === 'COMPOSED_SAVE') {
        playNoiseBurst(ctx, 0.05, 1800, 0.24);
        playTone(ctx, 392, 0.22, 'triangle', 0.26);
        playTone(ctx, 523.25, 0.26, 'sine', 0.22);
      } else if (ev.type === 'SPLASH') {
        duckAmbient(ctx);
        if (ev.isSky) {
          playTone(ctx, 680, 0.38, 'sine', 0.24, 140);
          playNoiseBurst(ctx, 0.28, 700, 0.22);
        } else {
          playNoiseBurst(ctx, 0.42, 650, 0.42);
          playTone(ctx, 180, 0.28, 'sine', 0.28, 55);
        }
        noteStep = 0;
      } else if (ev.type === 'CROSSING_CLEAR') {
        duckAmbient(ctx);
        // Ascending Japanese pentatonic launch arpeggio
        const ac = ctx;
        const notes = [392.0, 440.0, 523.25, 659.25, 783.99];
        notes.forEach((hz, idx) => {
          setTimeout(() => {
            playTone(ac, hz, 0.36, 'triangle', 0.24);
          }, idx * 75);
        });
      } else if (ev.type === 'VICTORY_LAND') {
        // Resonant temple bell / warm triumphant chord on Torii platform touchdown
        playTone(ctx, 261.63, 1.2, 'sine', 0.32);
        playTone(ctx, 523.25, 1.0, 'triangle', 0.26);
        playTone(ctx, 659.25, 1.1, 'sine', 0.22);
        playTone(ctx, 783.99, 1.15, 'sine', 0.2);
        playTone(ctx, 1046.5, 0.9, 'sine', 0.15);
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
      if (masterGain) masterGain.gain.value = masterVol;
      if (sfxGain) sfxGain.gain.value = sfxVol;
      if (musicGain) musicGain.gain.value = musicVol * 0.25;
    },
    setSuspended: (suspended) => {
      if (!ctx) return;
      if (suspended && ctx.state === 'running') void ctx.suspend();
      if (!suspended && ctx.state === 'suspended') void ctx.resume();
    },
  };
}
