import {
  BOARD_WORLD,
  canCookRecipe,
  FISHING_POOLS,
  getNodeById,
  getReachableNodes,
  getShortestPath,
  INGREDIENTS,
  MAP_NODES,
  MAX_HOLD,
  RECIPES_MASTER,
  SPICE_IDS,
} from './data';
import type { EventBus } from './eventBus';
import { SeededRng } from './rng';
import { SafeStorage } from './storage';
import type {
  BotDifficulty,
  GameEvents,
  GameLogEntry,
  GameMode,
  GamePhase,
  GameSnapshot,
  InputState,
  LifetimeStats,
  PlayerState,
  Recipe,
  SetupConfig,
  TurnPhase,
} from './types';

const STATS_KEY = 'halong_cuisine_stats';
const ALMANAC_KEY = 'halong_cuisine_almanac';

/**
 * Pure deterministic simulation for "Hành Trình Ẩm Thực Vịnh Hạ Long".
 * Zero DOM/Canvas dependencies; communicates via EventBus.
 */
export class GameSimulation {
  private readonly bus: EventBus<GameEvents>;
  private readonly storage: SafeStorage;
  private readonly rng: SeededRng;

  private seed: number;
  private phase: GamePhase = 'menu';
  private turnPhase: TurnPhase = 'ROLL';
  private mode: GameMode = 'bot';
  private botDifficulty: BotDifficulty = 'medium';
  private playerCount = 2;
  private targetScore = 15;
  private tick = 0;
  private elapsedMs = 0;
  private turnNumber = 1;
  private currentPlayerIndex = 0;
  private diceValue: number | null = null;
  private reachableNodes: string[] = [];
  private hoveredNodeId: string | null = null;
  private players: PlayerState[] = [];
  private recipeDeck: Recipe[] = [];
  private openRecipes: Recipe[] = [];
  private logs: GameLogEntry[] = [];
  private pendingCatchItem: string | null = null;
  private winnerId: number | null = null;

  private botStage: 'idle' | 'roll' | 'move' | 'act' | 'end' = 'idle';
  private botTimer = 0;
  private prevPausePressed = false;

  private stats: LifetimeStats;
  private unlockedDishes: Set<string>;

  constructor(options: { bus: EventBus<GameEvents>; storage?: SafeStorage; seed?: number }) {
    this.bus = options.bus;
    this.storage = options.storage ?? new SafeStorage();
    this.seed = options.seed ?? 1337;
    this.rng = new SeededRng(this.seed);

    this.stats = this.storage.getJson<LifetimeStats>(STATS_KEY, {
      gamesPlayed: 0,
      wins: 0,
      dishesCooked: 0,
      trashCleaned: 0,
      bestTurns: null,
    });
    this.unlockedDishes = new Set(this.storage.getJson<string[]>(ALMANAC_KEY, []));

    this.initPreview();
  }

  private initPreview(): void {
    const startNode = getNodeById('tuan_chau');
    this.players = [
      this.createPlayer(0, 'Người Chơi 1', false, startNode.x, startNode.y),
      this.createPlayer(1, 'Máy 1 (AI)', true, startNode.x, startNode.y),
    ];
    this.openRecipes = RECIPES_MASTER.slice(0, 3);
  }

  private createPlayer(id: number, name: string, isBot: boolean, x: number, y: number): PlayerState {
    return {
      id,
      name,
      isBot,
      themeIdx: id,
      position: 'tuan_chau',
      visualX: x,
      visualY: y,
      score: 0,
      dishesCooked: 0,
      trashCleaned: 0,
      hold: [],
    };
  }

  private shuffleRecipes(items: readonly Recipe[]): Recipe[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.rng.int(0, i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  reset(seed?: number): void {
    if (seed !== undefined) {
      this.seed = seed;
    }
    this.rng.reset(this.seed);
    this.phase = 'menu';
    this.turnPhase = 'ROLL';
    this.tick = 0;
    this.elapsedMs = 0;
    this.turnNumber = 1;
    this.currentPlayerIndex = 0;
    this.diceValue = null;
    this.reachableNodes = [];
    this.hoveredNodeId = null;
    this.logs = [];
    this.pendingCatchItem = null;
    this.winnerId = null;
    this.botStage = 'idle';
    this.botTimer = 0;
    this.initPreview();
    this.bus.emit('phase:changed', this.phase);
    this.bus.emit('state:changed', this.getSnapshot());
  }

  start(config?: Partial<SetupConfig>): void {
    this.mode = config?.mode ?? this.mode;
    this.botDifficulty = config?.botDifficulty ?? this.botDifficulty;
    this.playerCount = Math.max(2, Math.min(4, config?.playerCount ?? this.playerCount));
    this.targetScore = config?.targetScore ?? this.targetScore;
    this.rng.reset(this.seed);

    const startNode = getNodeById('tuan_chau');
    this.players = [];
    for (let i = 0; i < this.playerCount; i++) {
      const isBot = this.mode === 'bot' && i > 0;
      const name = isBot ? `Máy ${i} (AI)` : `Người Chơi ${i + 1}`;
      this.players.push(this.createPlayer(i, name, isBot, startNode.x, startNode.y));
    }

    const deck = this.shuffleRecipes(RECIPES_MASTER);
    this.openRecipes = [deck.pop()!, deck.pop()!, deck.pop()!];
    this.recipeDeck = deck;

    this.phase = 'playing';
    this.turnPhase = 'ROLL';
    this.tick = 0;
    this.elapsedMs = 0;
    this.turnNumber = 1;
    this.currentPlayerIndex = 0;
    this.diceValue = null;
    this.reachableNodes = [];
    this.hoveredNodeId = null;
    this.logs = [];
    this.pendingCatchItem = null;
    this.winnerId = null;
    this.botStage = 'idle';
    this.botTimer = 0;

    this.stats.gamesPlayed += 1;
    this.storage.setJson(STATS_KEY, this.stats);

    const diffLabel = this.botDifficulty === 'easy' ? 'Dễ' : this.botDifficulty === 'hard' ? 'Khó' : 'Trung Bình';
    this.addLog(
      `⛵ Bắt đầu ván mới (${this.playerCount} thuyền • ${this.mode === 'bot' ? `vs AI ${diffLabel}` : 'Pass & Play'}) • Mục tiêu ${this.targetScore}đ.`,
      'system',
    );
    this.bus.emit('sfx:play', 'start');
    this.bus.emit('phase:changed', this.phase);
    this.bus.emit('state:changed', this.getSnapshot());
  }

  togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.bus.emit('sfx:play', 'pause');
      this.bus.emit('phase:changed', this.phase);
      this.bus.emit('state:changed', this.getSnapshot());
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.bus.emit('sfx:play', 'pause');
      this.bus.emit('phase:changed', this.phase);
      this.bus.emit('state:changed', this.getSnapshot());
    }
  }

  update(dt: number, input: InputState): void {
    if (input.pausePressed && !this.prevPausePressed) {
      this.togglePause();
    }
    this.prevPausePressed = input.pausePressed;

    if (this.phase !== 'playing') return;

    this.tick += 1;
    this.elapsedMs += dt * 1000;

    // Smooth boat visual interpolation toward target node
    const lerpFactor = Math.min(1, dt * 8.5);
    for (const p of this.players) {
      const node = getNodeById(p.position);
      p.visualX += (node.x - p.visualX) * lerpFactor;
      p.visualY += (node.y - p.visualY) * lerpFactor;
    }

    // Deterministic Bot turn state machine
    if (this.botStage !== 'idle' && this.turnPhase !== 'GAMEOVER') {
      this.botTimer -= dt;
      if (this.botTimer <= 0) {
        this.stepBotMachine();
      }
    }
  }

  getCurrentPlayer(): PlayerState {
    return this.players[this.currentPlayerIndex];
  }

  setHoveredNode(nodeId: string | null): void {
    if (this.hoveredNodeId === nodeId) return;
    this.hoveredNodeId = nodeId;
    this.bus.emit('state:changed', this.getSnapshot());
  }

  rollDice(): boolean {
    if (this.phase !== 'playing' || this.turnPhase !== 'ROLL') return false;
    const roll = this.rng.int(1, 4);
    const p = this.getCurrentPlayer();
    this.diceValue = roll;
    this.reachableNodes = getReachableNodes(p.position, roll);
    this.turnPhase = 'MOVE';
    this.addLog(`🎲 ${p.name} lắc được ${roll} bước.`);
    this.bus.emit('sfx:play', 'dice');
    this.bus.emit('toast:show', `${p.name} lắc được ${roll} bước!`);
    this.bus.emit('state:changed', this.getSnapshot());
    return true;
  }

  movePlayerTo(nodeId: string): boolean {
    if (this.phase !== 'playing' || this.turnPhase !== 'MOVE') return false;
    if (!this.reachableNodes.includes(nodeId)) return false;

    const p = this.getCurrentPlayer();
    const dest = getNodeById(nodeId);
    p.position = nodeId;
    this.reachableNodes = [];
    this.hoveredNodeId = null;
    this.turnPhase = 'ACTION';

    this.addLog(`⛵ ${p.name} chèo thuyền đến ${dest.name}.`);
    this.bus.emit('sfx:play', 'move');
    this.bus.emit('fx:burst', { x: dest.x, y: dest.y, color: '#38BDF8', count: 10 });
    this.bus.emit('state:changed', this.getSnapshot());
    return true;
  }

  performFishing(): boolean {
    if (this.phase !== 'playing' || this.turnPhase !== 'ACTION') return false;
    const p = this.getCurrentPlayer();
    const node = getNodeById(p.position);
    if (node.type !== 'shallow' && node.type !== 'limestone' && node.type !== 'deep') return false;

    const pool = FISHING_POOLS[node.type];
    let caughtId: string;
    if (this.rng.next() < pool.trashRate) {
      caughtId = 'rac_bien';
      this.bus.emit('sfx:play', 'trash');
      this.bus.emit('fx:burst', { x: node.x, y: node.y, color: '#64748B', count: 10 });
    } else {
      caughtId = pool.items[this.rng.int(0, pool.items.length)];
      const isRare = INGREDIENTS[caughtId].value === 3;
      this.bus.emit('sfx:play', isRare ? 'rare' : 'catch');
      this.bus.emit('fx:burst', {
        x: node.x,
        y: node.y,
        color: isRare ? '#F59E0B' : '#0EA5E9',
        count: isRare ? 20 : 12,
      });
    }

    const item = INGREDIENTS[caughtId];

    if (p.hold.length < MAX_HOLD) {
      p.hold.push(caughtId);
      if (caughtId === 'rac_bien') {
        this.addLog(`🗑️ ${p.name} câu phải Rác Biển tại ${node.name}!`, 'trash');
        this.bus.emit('toast:show', 'Ôi không! Câu phải Rác Biển 🗑️');
      } else {
        this.addLog(`🎣 ${p.name} câu được ${item.emoji} ${item.name} (${item.value} Xu) tại ${node.name}.`);
        this.bus.emit('toast:show', `Câu được ${item.emoji} ${item.name}!`);
      }
      this.turnPhase = 'COOK_END';
      this.bus.emit('state:changed', this.getSnapshot());
    } else if (p.isBot) {
      this.handleBotFullHold(p, caughtId);
    } else {
      this.pendingCatchItem = caughtId;
      this.bus.emit('modal:fullHold', { caughtId, player: p });
    }
    return true;
  }

  replaceHoldItem(slotIdx: number): void {
    if (!this.pendingCatchItem) return;
    const p = this.getCurrentPlayer();
    if (slotIdx < 0 || slotIdx >= p.hold.length) return;
    const oldItem = INGREDIENTS[p.hold[slotIdx]];
    const newItem = INGREDIENTS[this.pendingCatchItem];
    p.hold[slotIdx] = this.pendingCatchItem;
    this.pendingCatchItem = null;
    this.addLog(`🎒 ${p.name} đổi ${oldItem.emoji} ${oldItem.name} lấy ${newItem.emoji} ${newItem.name}.`);
    this.turnPhase = 'COOK_END';
    this.bus.emit('state:changed', this.getSnapshot());
  }

  discardNewlyCaught(): void {
    if (!this.pendingCatchItem) return;
    const p = this.getCurrentPlayer();
    const newItem = INGREDIENTS[this.pendingCatchItem];
    this.pendingCatchItem = null;
    this.addLog(`🌊 ${p.name} thả lại ${newItem.emoji} ${newItem.name} vì khoang đầy.`);
    this.turnPhase = 'COOK_END';
    this.bus.emit('state:changed', this.getSnapshot());
  }

  confirmMarketTrade(seafoodIdx: number, spiceIds: readonly string[]): boolean {
    if (this.phase !== 'playing' || this.turnPhase !== 'ACTION') return false;
    const p = this.getCurrentPlayer();
    const soldId = p.hold[seafoodIdx];
    if (!soldId || INGREDIENTS[soldId].category !== 'seafood') return false;
    if (spiceIds.length === 0 || spiceIds.length > INGREDIENTS[soldId].value) return false;
    if (p.hold.length - 1 + spiceIds.length > MAX_HOLD) return false;

    const soldItem = INGREDIENTS[soldId];
    p.hold.splice(seafoodIdx, 1);
    p.hold.push(...spiceIds);

    const node = getNodeById(p.position);
    const receivedText = spiceIds.map((id) => `${INGREDIENTS[id].emoji} ${INGREDIENTS[id].name}`).join(', ');
    this.addLog(`🏮 ${p.name} đổi ${soldItem.emoji} ${soldItem.name} lấy ${receivedText}.`, 'trade');
    this.bus.emit('sfx:play', 'trade');
    this.bus.emit('fx:burst', { x: node.x, y: node.y, color: '#F59E0B', count: 14 });
    this.bus.emit('toast:show', 'Trao đổi thành công tại Chợ Nổi!');

    this.turnPhase = 'COOK_END';
    this.bus.emit('state:changed', this.getSnapshot());
    return true;
  }

  confirmGreenClean(spiceId: string): boolean {
    if (this.phase !== 'playing' || this.turnPhase !== 'ACTION') return false;
    const p = this.getCurrentPlayer();
    const trashIdx = p.hold.indexOf('rac_bien');
    if (trashIdx === -1) return false;

    p.hold.splice(trashIdx, 1);
    p.hold.push(spiceId);
    p.score += 1;
    p.trashCleaned += 1;

    this.stats.trashCleaned += 1;
    this.storage.setJson(STATS_KEY, this.stats);

    const node = getNodeById(p.position);
    const sp = INGREDIENTS[spiceId];
    this.addLog(`♻️ ${p.name} dọn Rác Biển: +1 Điểm Xanh & nhận ${sp.emoji} ${sp.name}!`, 'cook');
    this.bus.emit('sfx:play', 'cook');
    this.bus.emit('fx:burst', { x: node.x, y: node.y, color: '#10B981', count: 18 });
    this.bus.emit('toast:show', `+1 Điểm Xanh & nhận ${sp.emoji} ${sp.name}!`);

    if (this.checkVictory(p)) return true;
    this.turnPhase = 'COOK_END';
    this.bus.emit('state:changed', this.getSnapshot());
    return true;
  }

  dumpTrashAction(): boolean {
    if (this.phase !== 'playing' || this.turnPhase !== 'ACTION') return false;
    const p = this.getCurrentPlayer();
    const trashIdx = p.hold.indexOf('rac_bien');
    if (trashIdx === -1) return false;
    p.hold.splice(trashIdx, 1);
    this.addLog(`🗑️ ${p.name} vứt bỏ 1 Rác Biển để giải phóng khoang.`, 'trash');
    this.turnPhase = 'COOK_END';
    this.bus.emit('state:changed', this.getSnapshot());
    return true;
  }

  skipActionPhase(): void {
    if (this.phase !== 'playing' || this.turnPhase !== 'ACTION') return;
    this.turnPhase = 'COOK_END';
    this.bus.emit('state:changed', this.getSnapshot());
  }

  cookRecipe(openIdx: number): boolean {
    if (this.phase !== 'playing' || this.turnPhase === 'GAMEOVER') return false;
    const p = this.getCurrentPlayer();
    const recipe = this.openRecipes[openIdx];
    if (!recipe || !canCookRecipe(p, recipe)) return false;

    for (const reqId of recipe.ingredients) {
      const idx = p.hold.indexOf(reqId);
      if (idx !== -1) p.hold.splice(idx, 1);
    }

    p.score += recipe.points;
    p.dishesCooked += 1;

    if (!p.isBot) {
      this.stats.dishesCooked += 1;
      this.storage.setJson(STATS_KEY, this.stats);
      if (!this.unlockedDishes.has(recipe.id)) {
        this.unlockedDishes.add(recipe.id);
        this.storage.setJson(ALMANAC_KEY, [...this.unlockedDishes]);
      }
    }

    const node = getNodeById(p.position);
    this.addLog(`🍲 ${p.name} chế biến ${recipe.name} (+${recipe.points} điểm)!`, 'cook');
    this.bus.emit('sfx:play', 'cook');
    this.bus.emit('fx:burst', { x: node.x, y: node.y, color: '#10B981', count: 24 });

    if (this.recipeDeck.length === 0) {
      const openIds = this.openRecipes.map((r) => r.id);
      this.recipeDeck = this.shuffleRecipes(RECIPES_MASTER.filter((r) => !openIds.includes(r.id)));
    }
    this.openRecipes[openIdx] = this.recipeDeck.pop()!;
    this.bus.emit('state:changed', this.getSnapshot());

    if (!p.isBot) {
      this.bus.emit('cook:success', { recipe, player: p, targetScore: this.targetScore });
    } else {
      this.bus.emit('toast:show', `🤖 ${p.name} nấu ${recipe.name} (+${recipe.points}đ)!`);
      this.checkVictory(p);
    }
    return true;
  }

  checkVictory(player: PlayerState): boolean {
    if (player.score >= this.targetScore) {
      this.phase = 'gameover';
      this.turnPhase = 'GAMEOVER';
      this.winnerId = player.id;
      this.botStage = 'idle';

      if (!player.isBot) {
        this.stats.wins += 1;
        if (this.stats.bestTurns === null || this.turnNumber < this.stats.bestTurns) {
          this.stats.bestTurns = this.turnNumber;
        }
        this.storage.setJson(STATS_KEY, this.stats);
      }

      this.addLog(`🏆 ${player.name} đạt ${player.score} điểm và GIÀNH CHIẾN THẮNG!`, 'system');
      this.bus.emit('sfx:play', 'gameover');
      this.bus.emit('fx:victory', undefined);
      this.bus.emit('phase:changed', this.phase);
      this.bus.emit('state:changed', this.getSnapshot());
      return true;
    }
    return false;
  }

  endTurn(): void {
    if (this.phase !== 'playing' || this.turnPhase === 'GAMEOVER') return;
    this.currentPlayerIndex = (this.currentPlayerIndex + 1) % this.players.length;
    if (this.currentPlayerIndex === 0) {
      this.turnNumber += 1;
    }
    this.turnPhase = 'ROLL';
    this.diceValue = null;
    this.reachableNodes = [];
    this.hoveredNodeId = null;

    const nextPlayer = this.getCurrentPlayer();
    if (nextPlayer.isBot) {
      this.botStage = 'roll';
      this.botTimer = 0.65;
    } else {
      this.botStage = 'idle';
    }
    this.bus.emit('state:changed', this.getSnapshot());
  }

  private stepBotMachine(): void {
    const bot = this.getCurrentPlayer();
    if (!bot.isBot || this.turnPhase === 'GAMEOVER') {
      this.botStage = 'idle';
      return;
    }

    if (this.botStage === 'roll') {
      if (this.botTryCook(bot) && this.phase === 'gameover') return;
      this.rollDice();
      this.botStage = 'move';
      this.botTimer = 0.7;
    } else if (this.botStage === 'move') {
      const dest = this.chooseBotDestination(bot, this.reachableNodes);
      this.movePlayerTo(dest);
      this.botStage = 'act';
      this.botTimer = 0.7;
    } else if (this.botStage === 'act') {
      this.performBotAction(bot);
      this.botStage = 'end';
      this.botTimer = 0.7;
    } else if (this.botStage === 'end') {
      this.botTryCook(bot);
      if (this.phase === 'gameover') return;
      this.endTurn();
    }
  }

  private getBotTargetRecipe(bot: PlayerState): Recipe {
    if (this.botDifficulty === 'easy') {
      return this.openRecipes[0];
    }

    let best = this.openRecipes[0];
    let bestScore = -999;
    for (const r of this.openRecipes) {
      const missing = this.getMissingIngredients(bot, r).length;
      let heuristic = this.botDifficulty === 'hard' ? r.points * 3 - missing * 4 : r.points * 2 - missing * 5;

      if (this.botDifficulty === 'hard') {
        const hasRare = r.ingredients.some((id) => INGREDIENTS[id].value === 3 && bot.hold.includes(id));
        if (hasRare) heuristic += 3;
        const opponentThreat = this.players.some(
          (pl) => pl.id !== bot.id && this.getMissingIngredients(pl, r).length <= 1,
        );
        if (opponentThreat && r.points >= 5) heuristic += 2;
      }

      if (heuristic > bestScore) {
        bestScore = heuristic;
        best = r;
      }
    }
    return best;
  }

  private getMissingIngredients(bot: PlayerState, recipe: Recipe): string[] {
    const temp = [...bot.hold];
    const missing: string[] = [];
    for (const req of recipe.ingredients) {
      const idx = temp.indexOf(req);
      if (idx !== -1) temp.splice(idx, 1);
      else missing.push(req);
    }
    return missing;
  }

  private pickStepTowardGoals(reachable: readonly string[], goalIds: readonly string[]): string | null {
    for (const gid of goalIds) {
      if (reachable.includes(gid)) return gid;
    }
    let bestNode: string | null = null;
    let bestDist = 999;
    for (const cand of reachable) {
      for (const gid of goalIds) {
        const dist = getShortestPath(cand, gid).length - 1;
        if (dist > 0 && dist < bestDist) {
          bestDist = dist;
          bestNode = cand;
        }
      }
    }
    return bestNode;
  }

  private chooseBotDestination(bot: PlayerState, reachable: readonly string[]): string {
    if (this.botDifficulty === 'easy' && this.rng.next() < 0.4) {
      return reachable[this.rng.int(0, reachable.length)];
    }

    const target = this.getBotTargetRecipe(bot);
    const missing = this.getMissingIngredients(bot, target);
    const needsSpice = missing.some((id) => INGREDIENTS[id].category === 'spice');
    const hasSeafood = bot.hold.some((id) => INGREDIENTS[id].category === 'seafood');
    const hasTrash = bot.hold.includes('rac_bien');

    if (this.botDifficulty === 'hard') {
      const marketIds = MAP_NODES.filter((n) => n.type === 'market').map((n) => n.id);
      if (hasTrash && (reachable.includes('tram_xanh') || bot.hold.length >= MAX_HOLD - 1)) {
        const step = this.pickStepTowardGoals(reachable, ['tram_xanh']);
        if (step) return step;
      }
      if ((needsSpice || bot.hold.length >= MAX_HOLD) && hasSeafood) {
        const step = this.pickStepTowardGoals(reachable, marketIds);
        if (step) return step;
      }
      const missingSeafood = missing.find((id) => INGREDIENTS[id].category === 'seafood');
      if (missingSeafood) {
        const tier = INGREDIENTS[missingSeafood].tier;
        const tierIds = MAP_NODES.filter((n) => n.type === tier).map((n) => n.id);
        const step = this.pickStepTowardGoals(reachable, tierIds);
        if (step) return step;
      }
      const deepOrLimestone = MAP_NODES.filter((n) => n.type === 'deep' || n.type === 'limestone').map((n) => n.id);
      const step = this.pickStepTowardGoals(reachable, deepOrLimestone);
      if (step) return step;
    }

    if (hasTrash && reachable.includes('tram_xanh')) return 'tram_xanh';
    if (needsSpice && hasSeafood) {
      const market = reachable.find((id) => getNodeById(id).type === 'market');
      if (market) return market;
    }
    const missingSeafood = missing.find((id) => INGREDIENTS[id].category === 'seafood');
    if (missingSeafood) {
      const desiredTier = INGREDIENTS[missingSeafood].tier;
      const match = reachable.find((id) => getNodeById(id).type === desiredTier);
      if (match) return match;
    }
    const anyFish = reachable.filter((id) => ['deep', 'limestone', 'shallow'].includes(getNodeById(id).type));
    if (anyFish.length > 0) return anyFish[this.rng.int(0, anyFish.length)];
    return reachable[this.rng.int(0, reachable.length)];
  }

  private performBotAction(bot: PlayerState): void {
    const node = getNodeById(bot.position);
    if (node.type === 'shallow' || node.type === 'limestone' || node.type === 'deep') {
      this.performFishing();
    } else if (node.type === 'green' && bot.hold.includes('rac_bien')) {
      const target = this.getBotTargetRecipe(bot);
      const missing = this.getMissingIngredients(bot, target);
      const wanted = missing.find((id) => INGREDIENTS[id].category === 'spice') ?? SPICE_IDS[0];
      this.confirmGreenClean(wanted);
    } else if (node.type === 'market') {
      if (this.botDifficulty === 'easy' && this.rng.next() < 0.25) {
        this.skipActionPhase();
        return;
      }
      const target = this.getBotTargetRecipe(bot);
      const missing = this.getMissingIngredients(bot, target);
      const neededSpices = missing.filter((id) => INGREDIENTS[id].category === 'spice');

      if (this.botDifficulty === 'hard') {
        for (const r of this.openRecipes) {
          if (r.id === target.id) continue;
          for (const req of this.getMissingIngredients(bot, r)) {
            if (INGREDIENTS[req].category === 'spice') neededSpices.push(req);
          }
        }
      }

      const seafood = bot.hold
        .map((id, idx) => ({ id, idx, item: INGREDIENTS[id] }))
        .filter((e) => e.item.category === 'seafood');
      if (seafood.length > 0 && neededSpices.length > 0) {
        const chosen = seafood.find((e) => !target.ingredients.includes(e.id)) ?? seafood[0];
        const maxCanTake = Math.min(chosen.item.value, MAX_HOLD - (bot.hold.length - 1));
        const toReceive: string[] = [];
        for (let i = 0; i < maxCanTake; i++) {
          toReceive.push(neededSpices[i] ?? SPICE_IDS[i % SPICE_IDS.length]);
        }
        this.confirmMarketTrade(chosen.idx, toReceive);
      } else {
        this.skipActionPhase();
      }
    } else {
      this.skipActionPhase();
    }
  }

  private handleBotFullHold(bot: PlayerState, caughtId: string): void {
    if (caughtId === 'rac_bien') {
      this.addLog(`🌊 ${bot.name} thả lại Rác Biển vì khoang đầy.`);
    } else {
      const trashIdx = bot.hold.indexOf('rac_bien');
      if (trashIdx !== -1) {
        bot.hold[trashIdx] = caughtId;
        this.addLog(`🎒 ${bot.name} bỏ Rác Biển để giữ ${INGREDIENTS[caughtId].emoji} ${INGREDIENTS[caughtId].name}.`);
      } else {
        const target = this.getBotTargetRecipe(bot);
        let dropIdx = 0;
        let bestDropScore = 999;
        for (let i = 0; i < bot.hold.length; i++) {
          const id = bot.hold[i];
          const neededForTarget = this.botDifficulty === 'hard' && target.ingredients.includes(id) ? 10 : 0;
          const score = INGREDIENTS[id].value + neededForTarget;
          if (score < bestDropScore) {
            bestDropScore = score;
            dropIdx = i;
          }
        }
        const newNeeded = this.botDifficulty === 'hard' && target.ingredients.includes(caughtId) ? 10 : 0;
        const newScore = INGREDIENTS[caughtId].value + newNeeded;
        if (newScore >= bestDropScore) {
          const old = INGREDIENTS[bot.hold[dropIdx]];
          bot.hold[dropIdx] = caughtId;
          this.addLog(`🎒 ${bot.name} thay ${old.emoji} ${old.name} bằng ${INGREDIENTS[caughtId].emoji} ${INGREDIENTS[caughtId].name}.`);
        } else {
          this.addLog(`🌊 ${bot.name} thả lại ${INGREDIENTS[caughtId].emoji} ${INGREDIENTS[caughtId].name} vì khoang đầy.`);
        }
      }
    }
    this.turnPhase = 'COOK_END';
    this.bus.emit('state:changed', this.getSnapshot());
  }

  private botTryCook(bot: PlayerState): boolean {
    let bestIdx = -1;
    let bestPts = -1;
    this.openRecipes.forEach((r, idx) => {
      if (canCookRecipe(bot, r) && r.points > bestPts) {
        bestPts = r.points;
        bestIdx = idx;
      }
    });
    if (bestIdx !== -1) {
      return this.cookRecipe(bestIdx);
    }
    return false;
  }

  private addLog(message: string, type: GameLogEntry['type'] = 'info'): void {
    this.logs.unshift({ turn: this.turnNumber, message, type });
    if (this.logs.length > 50) this.logs.pop();
  }

  getSnapshot(): GameSnapshot {
    return {
      phase: this.phase,
      turnPhase: this.turnPhase,
      mode: this.mode,
      botDifficulty: this.botDifficulty,
      playerCount: this.playerCount,
      targetScore: this.targetScore,
      seed: this.seed,
      tick: this.tick,
      elapsedMs: this.elapsedMs,
      turnNumber: this.turnNumber,
      currentPlayerIndex: this.currentPlayerIndex,
      diceValue: this.diceValue,
      reachableNodes: [...this.reachableNodes],
      hoveredNodeId: this.hoveredNodeId,
      players: this.players.map((p) => ({ ...p, hold: [...p.hold] })),
      openRecipes: [...this.openRecipes],
      logs: [...this.logs],
      pendingCatchItem: this.pendingCatchItem,
      unlockedDishes: [...this.unlockedDishes],
      stats: { ...this.stats },
      winnerId: this.winnerId,
      world: BOARD_WORLD,
    };
  }
}
