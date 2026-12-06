// Lightweight, zero-crash wrapper around the official YouTube Playables SDK (window.ytgame)

interface YTGameSDK {
  SDK_VERSION?: string;
  IN_PLAYABLES_ENV?: boolean;
  game?: {
    firstFrameReady(): void;
    gameReady(): void;
    saveData(data: string): Promise<void>;
    loadData(): Promise<string>;
  };
  engagement?: {
    sendScore(score: { value: number }): Promise<void>;
  };
  system?: {
    isAudioEnabled(): boolean;
    onAudioEnabledChange(cb: (isAudioEnabled: boolean) => void): () => void;
    onPause(cb: () => void): () => void;
    onResume(cb: () => void): () => void;
  };
}

declare global {
  interface Window {
    ytgame?: YTGameSDK;
  }
}

export interface YTPlayablesBridge {
  isPlayablesEnv: boolean;
  isAudioEnabled(): boolean;
  signalFirstFrameReady(): void;
  signalGameReady(): void;
  sendScore(score: number): void;
  loadCloudSave(): Promise<string | null>;
  saveCloudSave(json: string): void;
  onAudioChange(cb: (enabled: boolean) => void): void;
  onLifecycle(onPause: () => void, onResume: () => void): void;
}

export function createYTPlayablesBridge(): YTPlayablesBridge {
  const sdk = typeof window !== 'undefined' ? window.ytgame : undefined;
  let firstFrameSent = false;
  let gameReadySent = false;

  return {
    isPlayablesEnv: Boolean(sdk?.IN_PLAYABLES_ENV),
    isAudioEnabled: () => (sdk?.system?.isAudioEnabled ? sdk.system.isAudioEnabled() : true),
    signalFirstFrameReady: () => {
      if (firstFrameSent) return;
      firstFrameSent = true;
      try {
        sdk?.game?.firstFrameReady();
      } catch {
        // Ignore outside Playables environment
      }
    },
    signalGameReady: () => {
      if (gameReadySent) return;
      gameReadySent = true;
      try {
        sdk?.game?.gameReady();
      } catch {
        // Ignore outside Playables environment
      }
    },
    sendScore: (score: number) => {
      if (!Number.isFinite(score) || score <= 0) return;
      try {
        void sdk?.engagement?.sendScore({ value: Math.floor(score) });
      } catch {
        // Ignore outside Playables environment
      }
    },
    loadCloudSave: async () => {
      try {
        if (!sdk?.game?.loadData) return null;
        const data = await sdk.game.loadData();
        return typeof data === 'string' && data.length > 0 ? data : null;
      } catch {
        return null;
      }
    },
    saveCloudSave: (json: string) => {
      try {
        void sdk?.game?.saveData(json);
      } catch {
        // Ignore outside Playables environment
      }
    },
    onAudioChange: (cb) => {
      try {
        sdk?.system?.onAudioEnabledChange(cb);
      } catch {
        // Ignore outside Playables environment
      }
    },
    onLifecycle: (onPause, onResume) => {
      try {
        sdk?.system?.onPause(onPause);
        sdk?.system?.onResume(onResume);
      } catch {
        // Ignore outside Playables environment
      }
    },
  };
}
