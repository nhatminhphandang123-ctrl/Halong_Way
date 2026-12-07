import type { GameLoop } from '../core/loop';
import type { GameSimulation } from '../core/simulation';
import type { IRenderer } from '../core/types';

declare global {
  interface Window {
    advanceTime?: (ms: number) => void;
    render_game_to_text?: () => string;
    resetGame?: (seed?: number) => void;
  }
}

export function shouldEnableTestHooks(): boolean {
  if (import.meta.env.DEV) return true;
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('test') === '1';
}

/**
 * Exposes deterministic advanceTime(ms) and render_game_to_text() hooks for automated
 * Playwright / Chrome DevTools MCP playtesting in dev and ?test=1 builds.
 */
export function installTestHooks(options: {
  simulation: GameSimulation;
  loop: GameLoop;
  renderer: IRenderer;
}): void {
  if (typeof window === 'undefined' || !shouldEnableTestHooks()) return;

  const { simulation, loop, renderer } = options;

  window.advanceTime = (ms: number): void => {
    loop.stepManual(ms);
  };

  window.resetGame = (seed?: number): void => {
    simulation.reset(seed);
    loop.renderNow();
  };

  window.render_game_to_text = (): string => {
    const s = simulation.getSnapshot();
    return JSON.stringify({
      engine: renderer.engineName,
      phase: s.phase,
      turnPhase: s.turnPhase,
      seed: s.seed,
      tick: s.tick,
      elapsedMs: Math.round(s.elapsedMs),
      turnNumber: s.turnNumber,
      currentPlayerIndex: s.currentPlayerIndex,
      diceValue: s.diceValue,
      reachableNodes: s.reachableNodes,
      players: s.players.map((p) => ({
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        position: p.position,
        score: p.score,
        hold: p.hold,
      })),
      openRecipes: s.openRecipes.map((r) => r.id),
      unlockedDishesCount: s.unlockedDishes.length,
    });
  };
}
