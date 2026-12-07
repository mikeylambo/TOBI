export type GameMode = 'flow' | 'stride' | 'twister';

export type CrossingId = 'endless' | 'daily' | 'ford' | 'spillway' | 'cloud';

export type StoneType = 'stable' | 'sinker' | 'echo' | 'mist' | 'chord' | 'bridge';

export type HandSide = 'left' | 'right';

export type StandardSlot = 'L0' | 'L1' | 'L2' | 'L3' | 'R0' | 'R1' | 'R2' | 'R3';

export type ChaosSlot =
  | 'KEY_A' | 'KEY_B' | 'KEY_C' | 'KEY_D' | 'KEY_E' | 'KEY_F' | 'KEY_G'
  | 'KEY_H' | 'KEY_I' | 'KEY_J' | 'KEY_K' | 'KEY_L' | 'KEY_M' | 'KEY_N'
  | 'KEY_O' | 'KEY_P' | 'KEY_Q' | 'KEY_R' | 'KEY_S' | 'KEY_T' | 'KEY_U'
  | 'KEY_V' | 'KEY_W' | 'KEY_X' | 'KEY_Y' | 'KEY_Z';

export type LogicalSlot = StandardSlot | ChaosSlot;

export type PlayerState =
  | 'BankIdle'
  | 'Grounded'
  | 'Airborne'
  | 'Stretching'
  | 'Wobbling'
  | 'Falling'
  | 'Cleared';

export type InputDevice = 'keyboard' | 'gamepad' | 'touch';

export type GamepadBrand = 'xbox' | 'playstation' | 'nintendo';

export interface StoneNode {
  id: number;
  index: number;
  x: number;
  y: number;
  z: number;
  type: StoneType;
  side: HandSide;
  slot: LogicalSlot;
  chordSlot?: LogicalSlot;
  sequenceSlots?: [LogicalSlot, LogicalSlot, LogicalSlot];
  hasLantern?: boolean;
  isShortcut: boolean;
  nextIds: number[];
  sinkDuration: number;
  radius: number;
}

export interface CrossingGraph {
  crossingId: CrossingId;
  stage: number;
  seed: number;
  mode: GameMode;
  chaosKeys: boolean;
  stones: StoneNode[];
  finishZ: number;
  finishY: number;
}

export type MenuNavDir = 'up' | 'down' | 'left' | 'right';

export interface InputFrame {
  justPressed: LogicalSlot[];
  held: LogicalSlot[];
  justReleased: LogicalSlot[];
  pausePressed: boolean;
  retryPressed: boolean;
  confirmPressed: boolean;
  backPressed?: boolean;
  menuNav?: MenuNavDir | null;
  activeDevice: InputDevice;
  gamepadBrand: GamepadBrand;
  controllerDisconnected: boolean;
}

export type SimEvent =
  | { type: 'STEP_LAUNCH'; fromId: number | null; toId: number; isShortcut: boolean; oneLegHop: boolean; flowMultiplier: number }
  | { type: 'LAND'; stoneId: number; stoneType: StoneType; flowMultiplier: number; isShortcut: boolean }
  | { type: 'ECHO_BOUNCE'; stoneId: number }
  | { type: 'CHORD_PRIME'; stoneId: number; slot: LogicalSlot }
  | { type: 'BRIDGE_STEP'; stoneId: number; stepIndex: 1 | 2 | 3; x: number; y: number; z: number }
  | { type: 'LANTERN_COLLECT'; stoneId: number; bonus: number; x: number; y: number; z: number }
  | { type: 'SURGE_START' }
  | { type: 'SURGE_END' }
  | { type: 'MILESTONE_GATE'; gateIndex: number; stoneIndex: number; x: number; y: number; z: number }
  | { type: 'STRETCH_START'; backId: number; frontId: number }
  | { type: 'STRETCH_SETTLE'; stoneId: number; settledBack: boolean }
  | { type: 'WOBBLE_START'; stoneId: number; reason: 'wrong_key' | 'mash' | 'tangle'; wrongSlot?: LogicalSlot }
  | { type: 'COMPOSED_SAVE'; stoneId: number }
  | { type: 'SPLASH'; reason: 'mash' | 'wobble_timeout' | 'sink_timeout' | 'released_foot' | 'leap_miss' | 'current_swept'; isSky: boolean; x: number; y: number; z: number }
  | { type: 'CROSSING_CLEAR'; timeSec: number; score: number; dryshod: boolean; maxFlow: number }
  | { type: 'VICTORY_LAND'; x: number; y: number; z: number; dryshod: boolean }
  | { type: 'RESET' };

export interface GameState {
  crossingId: CrossingId;
  stage: number;
  mode: GameMode;
  seed: number;
  chaosKeys: boolean;
  paused: boolean;
  twisterResumeHoldRequired: boolean;
  playerState: PlayerState;
  graph: CrossingGraph;
  currentStoneId: number | null;
  backStoneId: number | null;
  targetStoneId: number | null;
  lastFootSide: HandSide;
  oneLegHop: boolean;
  playerX: number;
  playerY: number;
  playerZ: number;
  arcProgress: number;
  arcDuration: number;
  arcApex: number;
  arcStartX: number;
  arcStartY: number;
  arcStartZ: number;
  wobbleTimer: number;
  wobbleMax: number;
  wobbleReason: 'wrong_key' | 'mash' | 'tangle' | null;
  sinkElapsed: number;
  echoRemaining: number;
  chordHalfSlot: LogicalSlot | null;
  chordTimer: number;
  bridgeProgress: number;
  bridgeCleared: number;
  currentActive: boolean;
  currentZ: number;
  activeLanternStoneId: number | null;
  lanternTimer: number;
  lanternDuration: number;
  lanternsCollected: number;
  surgeActive: boolean;
  surgeTimer: number;
  flow4Streak: number;
  triggeredSurge: boolean;
  echoCleared: number;
  chordCleared: number;
  cleanStreak: number;
  maxCleanStreak: number;
  milestonesCleared: number;
  leapTimer: number;
  splashTimer: number;
  clearTimer: number;
  fallVelY: number;
  elapsedTime: number;
  timeSinceLastStep: number;
  stonesCrossed: number;
  score: number;
  flowSteps: number;
  flowMultiplier: number;
  maxFlow: number;
  wobbleCount: number;
  savedCount: number;
  shortcutCount: number;
  altitudeTier: 0 | 1 | 2 | 3;
  bufferedSlot: LogicalSlot | null;
  bufferedFrames: number;
  dryshod: boolean;
}
