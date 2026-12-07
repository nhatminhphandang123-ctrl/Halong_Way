import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/eventBus';
import { getReachableNodes, getShortestPath } from '../../src/core/data';
import { GameSimulation } from '../../src/core/simulation';
import type { GameEvents, InputState } from '../../src/core/types';

const IDLE_INPUT: InputState = {
  moveX: 0,
  moveY: 0,
  action: false,
  pausePressed: false,
};

describe('GameSimulation (Ha Long Cuisine Way)', () => {
  it('produces identical snapshots for identical seeds and actions', () => {
    const simA = new GameSimulation({ bus: new EventBus<GameEvents>(), seed: 42 });
    const simB = new GameSimulation({ bus: new EventBus<GameEvents>(), seed: 42 });

    simA.start({ mode: 'bot', playerCount: 3, targetScore: 15 });
    simB.start({ mode: 'bot', playerCount: 3, targetScore: 15 });

    simA.rollDice();
    simB.rollDice();

    const destA = simA.getSnapshot().reachableNodes[0];
    const destB = simB.getSnapshot().reachableNodes[0];
    expect(destA).toBe(destB);

    simA.movePlayerTo(destA);
    simB.movePlayerTo(destB);

    for (let i = 0; i < 30; i++) {
      simA.update(1 / 60, IDLE_INPUT);
      simB.update(1 / 60, IDLE_INPUT);
    }

    expect(simA.getSnapshot()).toEqual(simB.getSnapshot());
    expect(simA.getSnapshot().players.length).toBe(3);
  });

  it('transitions menu -> playing -> paused -> playing -> menu cleanly', () => {
    const bus = new EventBus<GameEvents>();
    const phases: string[] = [];
    bus.on('phase:changed', (p) => phases.push(p));

    const sim = new GameSimulation({ bus, seed: 7 });
    expect(sim.getSnapshot().phase).toBe('menu');

    sim.start({ mode: 'pvp', playerCount: 2, targetScore: 10 });
    expect(sim.getSnapshot().phase).toBe('playing');

    sim.update(1 / 60, { ...IDLE_INPUT, pausePressed: true });
    expect(sim.getSnapshot().phase).toBe('paused');

    const frozenTick = sim.getSnapshot().tick;
    sim.update(1 / 60, IDLE_INPUT);
    expect(sim.getSnapshot().tick).toBe(frozenTick);

    sim.togglePause();
    expect(sim.getSnapshot().phase).toBe('playing');

    sim.reset(99);
    expect(sim.getSnapshot().phase).toBe('menu');
    expect(sim.getSnapshot().seed).toBe(99);
    expect(phases).toEqual(['playing', 'paused', 'playing', 'menu']);
  });

  it('computes BFS reachable nodes and shortest paths accurately', () => {
    const reachable1 = getReachableNodes('tuan_chau', 1);
    expect(reachable1).toEqual(['trong_mai', 'ti_top', 'cua_van']);

    const path = getShortestPath('tuan_chau', 'sung_sot');
    expect(path[0]).toBe('tuan_chau');
    expect(path[path.length - 1]).toBe('sung_sot');
    expect(path.length).toBe(4);
  });

  it('executes full turn cycle and advances bot turn deterministically', () => {
    const sim = new GameSimulation({ bus: new EventBus<GameEvents>(), seed: 123 });
    sim.start({ mode: 'bot', playerCount: 2, targetScore: 15 });

    expect(sim.rollDice()).toBe(true);
    const snapMove = sim.getSnapshot();
    expect(snapMove.turnPhase).toBe('MOVE');
    expect(snapMove.reachableNodes.length).toBeGreaterThan(0);

    expect(sim.movePlayerTo(snapMove.reachableNodes[0])).toBe(true);
    expect(sim.getSnapshot().turnPhase).toBe('ACTION');

    sim.skipActionPhase();
    expect(sim.getSnapshot().turnPhase).toBe('COOK_END');

    sim.endTurn();
    expect(sim.getSnapshot().currentPlayerIndex).toBe(1);

    // Advance 4 seconds so Bot completes its entire turn and hands back to P1
    for (let i = 0; i < 240; i++) {
      sim.update(1 / 60, IDLE_INPUT);
    }
    expect(sim.getSnapshot().currentPlayerIndex).toBe(0);
    expect(sim.getSnapshot().turnNumber).toBe(2);
  });

  it('supports easy, medium, and hard bot difficulties deterministically', () => {
    for (const diff of ['easy', 'medium', 'hard'] as const) {
      const sim = new GameSimulation({ bus: new EventBus<GameEvents>(), seed: 77 });
      sim.start({ mode: 'bot', botDifficulty: diff, playerCount: 2, targetScore: 15 });
      expect(sim.getSnapshot().botDifficulty).toBe(diff);

      sim.rollDice();
      sim.movePlayerTo(sim.getSnapshot().reachableNodes[0]);
      sim.skipActionPhase();
      sim.endTurn();

      for (let i = 0; i < 240; i++) {
        sim.update(1 / 60, IDLE_INPUT);
      }
      expect(sim.getSnapshot().currentPlayerIndex).toBe(0);
      expect(sim.getSnapshot().turnNumber).toBe(2);
    }
  });
});
