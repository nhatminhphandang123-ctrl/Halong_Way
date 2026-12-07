export type GamePhase = 'menu' | 'playing' | 'paused' | 'gameover';
export type TurnPhase = 'ROLL' | 'MOVE' | 'ACTION' | 'COOK_END' | 'GAMEOVER';
export type GameMode = 'bot' | 'pvp';
export type BotDifficulty = 'easy' | 'medium' | 'hard';

export type SfxName =
  | 'start'
  | 'dice'
  | 'move'
  | 'catch'
  | 'rare'
  | 'trash'
  | 'trade'
  | 'cook'
  | 'gameover'
  | 'pause';

export type NodeType = 'start' | 'shallow' | 'limestone' | 'deep' | 'market' | 'green';
export type RouteColorKey = 'emerald' | 'sand' | 'sunset';

export interface MapNode {
  readonly id: string;
  readonly name: string;
  readonly type: NodeType;
  readonly x: number;
  readonly y: number;
  readonly icon: string;
  readonly desc: string;
}

export interface MapEdge {
  readonly from: string;
  readonly to: string;
  readonly color: RouteColorKey;
}

export interface Ingredient {
  readonly id: string;
  readonly name: string;
  readonly emoji: string;
  readonly value: number;
  readonly category: 'seafood' | 'spice' | 'trash';
  readonly tier: string;
  readonly badgeClass: string;
}

export interface Recipe {
  readonly id: string;
  readonly name: string;
  readonly points: number;
  readonly emoji: string;
  readonly ingredients: readonly string[];
  readonly fact: string;
}

export interface PlayerState {
  id: number;
  name: string;
  isBot: boolean;
  themeIdx: number;
  position: string;
  visualX: number;
  visualY: number;
  score: number;
  dishesCooked: number;
  trashCleaned: number;
  hold: string[];
}

export interface GameLogEntry {
  readonly turn: number;
  readonly message: string;
  readonly type: 'info' | 'cook' | 'trash' | 'trade' | 'system';
}

export interface LifetimeStats {
  gamesPlayed: number;
  wins: number;
  dishesCooked: number;
  trashCleaned: number;
  bestTurns: number | null;
}

export interface InputState {
  moveX: number;
  moveY: number;
  action: boolean;
  pausePressed: boolean;
}

export interface WorldConfig {
  readonly width: number;
  readonly height: number;
}

export interface SetupConfig {
  mode: GameMode;
  botDifficulty: BotDifficulty;
  playerCount: number;
  targetScore: number;
}

export interface GameSnapshot {
  phase: GamePhase;
  turnPhase: TurnPhase;
  mode: GameMode;
  botDifficulty: BotDifficulty;
  playerCount: number;
  targetScore: number;
  seed: number;
  tick: number;
  elapsedMs: number;
  turnNumber: number;
  currentPlayerIndex: number;
  diceValue: number | null;
  reachableNodes: readonly string[];
  hoveredNodeId: string | null;
  players: readonly PlayerState[];
  openRecipes: readonly Recipe[];
  logs: readonly GameLogEntry[];
  pendingCatchItem: string | null;
  unlockedDishes: readonly string[];
  stats: LifetimeStats;
  winnerId: number | null;
  world: WorldConfig;
}

export interface FxBurstEvent {
  x: number;
  y: number;
  color: string;
  count: number;
}

export interface IRenderer {
  readonly engineName: string;
  init(container: HTMLElement): Promise<void> | void;
  render(snapshot: GameSnapshot, alpha: number): void;
  resize(width: number, height: number): void;
  spawnBurst?(event: FxBurstEvent): void;
  spawnVictoryConfetti?(): void;
  dispose(): void;
}

export interface GameEvents {
  'state:changed': GameSnapshot;
  'phase:changed': GamePhase;
  'sfx:play': SfxName;
  'toast:show': string;
  'fx:burst': FxBurstEvent;
  'fx:victory': void;
  'modal:fullHold': { caughtId: string; player: PlayerState };
  'cook:success': { recipe: Recipe; player: PlayerState; targetScore: number };
}
