import {
  BOAT_THEMES,
  BOARD_WORLD,
  getNodeById,
  getShortestPath,
  MAP_EDGES,
  MAP_NODES,
  NODE_STYLES,
  ROUTE_COLORS,
} from '../core/data';
import type { FxBurstEvent, GameSnapshot, IRenderer, MapNode } from '../core/types';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface Ripple {
  x: number;
  y: number;
  r: number;
  life: number;
  color: string;
}

/**
 * Vanilla HTML5 Canvas 2D renderer for the 900x540 Ha Long Bay board.
 * Clamps DPR <= 2, handles pointer hit-testing for islands, and never mutates state.
 */
export class VanillaCanvasRenderer implements IRenderer {
  readonly engineName = 'vanilla-canvas2d';

  private container: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private dpr = 1;
  private latestSnapshot: GameSnapshot | null = null;

  private particles: Particle[] = [];
  private ripples: Ripple[] = [];
  private animTime = 0;

  private pointerDownPos: { x: number; y: number; pointerId: number } | null = null;

  private readonly onNodeSelect?: (nodeId: string) => void;
  private readonly onNodeHover?: (nodeId: string | null) => void;

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    const node = this.hitTestNode(e);
    if (this.canvas) {
      const reachable =
        node &&
        this.latestSnapshot?.turnPhase === 'MOVE' &&
        this.latestSnapshot.reachableNodes.includes(node.id) &&
        !this.latestSnapshot.players[this.latestSnapshot.currentPlayerIndex]?.isBot;
      this.canvas.style.cursor = reachable ? 'pointer' : 'default';
    }
    this.onNodeHover?.(node ? node.id : null);
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    const down = this.pointerDownPos;
    this.pointerDownPos = null;
    if (down && down.pointerId === e.pointerId) {
      const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (dist > 14) return;
    }

    const node = this.hitTestNode(e);
    if (!node || !this.latestSnapshot) return;
    const curr = this.latestSnapshot.players[this.latestSnapshot.currentPlayerIndex];
    if (
      this.latestSnapshot.phase === 'playing' &&
      this.latestSnapshot.turnPhase === 'MOVE' &&
      curr &&
      !curr.isBot &&
      this.latestSnapshot.reachableNodes.includes(node.id)
    ) {
      this.onNodeSelect?.(node.id);
    }
  };

  private readonly handlePointerCancel = (): void => {
    this.pointerDownPos = null;
  };

  constructor(callbacks?: {
    onNodeSelect?: (nodeId: string) => void;
    onNodeHover?: (nodeId: string | null) => void;
  }) {
    this.onNodeSelect = callbacks?.onNodeSelect;
    this.onNodeHover = callbacks?.onNodeHover;
  }

  init(container: HTMLElement): void {
    this.container = container;
    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'pan-y pinch-zoom';
    container.replaceChildren(canvas);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D canvas context');
    }

    this.canvas = canvas;
    this.ctx = ctx;

    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerdown', this.handlePointerDown, { passive: true });
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('pointercancel', this.handlePointerCancel);

    this.resize(container.clientWidth || BOARD_WORLD.width, container.clientHeight || BOARD_WORLD.height);
  }

  resize(width: number, height: number): void {
    if (!this.canvas || !this.ctx) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
  }

  spawnBurst(event: FxBurstEvent): void {
    for (let i = 0; i < event.count; i++) {
      const angle = (Math.PI * 2 * i) / event.count;
      const speed = 45 + (i % 4) * 24;
      this.particles.push({
        x: event.x,
        y: event.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 20,
        life: 0.75,
        maxLife: 0.75,
        size: 3 + (i % 3),
        color: event.color,
      });
    }
    this.ripples.push({ x: event.x, y: event.y, r: 12, life: 0.85, color: event.color });
  }

  spawnVictoryConfetti(): void {
    const colors = ['#F59E0B', '#10B981', '#E11D48', '#0284C7', '#A855F7'];
    for (let i = 0; i < 60; i++) {
      this.particles.push({
        x: 120 + ((i * 37) % 660),
        y: 40 + ((i * 23) % 140),
        vx: ((i % 7) - 3) * 32,
        vy: -40 - (i % 5) * 18,
        life: 2.2,
        maxLife: 2.2,
        size: 4 + (i % 3),
        color: colors[i % colors.length],
      });
    }
  }

  private hitTestNode(e: PointerEvent): MapNode | null {
    if (!this.canvas) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const scale = Math.min(rect.width / BOARD_WORLD.width, rect.height / BOARD_WORLD.height);
    const offsetX = (rect.width - BOARD_WORLD.width * scale) / 2;
    const offsetY = (rect.height - BOARD_WORLD.height * scale) / 2;

    const lx = (e.clientX - rect.left - offsetX) / scale;
    const ly = (e.clientY - rect.top - offsetY) / scale;

    // Ensure at least ~28 CSS px tap radius on touch screens (56px hit target)
    const hitRadius = e.pointerType === 'touch' ? Math.max(36, 28 / scale) : 30;
    const maxDistSq = hitRadius * hitRadius;

    let closest: MapNode | null = null;
    let bestDistSq = maxDistSq;
    const reachable =
      this.latestSnapshot?.turnPhase === 'MOVE' ? new Set(this.latestSnapshot.reachableNodes) : null;

    for (const node of MAP_NODES) {
      const dx = lx - node.x;
      const dy = ly - node.y;
      const distSq = dx * dx + dy * dy;
      if (distSq <= bestDistSq) {
        // Prefer reachable nodes if touch circles overlap slightly
        if (closest && reachable && reachable.has(closest.id) && !reachable.has(node.id)) {
          continue;
        }
        bestDistSq = distSq;
        closest = node;
      }
    }
    return closest;
  }

  private stepFx(dt: number): void {
    this.animTime += dt;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.r += 52 * dt;
      r.life -= dt;
      if (r.life <= 0) this.ripples.splice(i, 1);
    }
  }

  render(snapshot: GameSnapshot, _alpha: number): void {
    if (!this.ctx || !this.canvas) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

    this.latestSnapshot = snapshot;
    this.stepFx(1 / 60);

    const ctx = this.ctx;
    const cssW = this.canvas.width / this.dpr;
    const cssH = this.canvas.height / this.dpr;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // Water fill background
    const bgGrad = ctx.createLinearGradient(0, 0, cssW, cssH);
    bgGrad.addColorStop(0, '#CCF1EE');
    bgGrad.addColorStop(0.5, '#9BE0DB');
    bgGrad.addColorStop(1, '#6AC3C5');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, cssW, cssH);

    const scale = Math.min(cssW / BOARD_WORLD.width, cssH / BOARD_WORLD.height);
    const offsetX = (cssW - BOARD_WORLD.width * scale) / 2;
    const offsetY = (cssH - BOARD_WORLD.height * scale) / 2;
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    this.drawBackdrop(ctx);
    this.drawRoutes(ctx, snapshot);
    this.drawNodes(ctx, snapshot);
    this.drawBoats(ctx, snapshot);
    this.drawFx(ctx);

    ctx.restore();
  }

  private drawBackdrop(ctx: CanvasRenderingContext2D): void {
    // Deep water accent on right
    ctx.fillStyle = 'rgba(82, 178, 184, 0.25)';
    ctx.beginPath();
    ctx.moveTo(650, 0);
    ctx.quadraticCurveTo(610, 150, 670, 280);
    ctx.quadraticCurveTo(690, 410, 630, 540);
    ctx.lineTo(900, 540);
    ctx.lineTo(900, 0);
    ctx.closePath();
    ctx.fill();

    // Animated water shimmer glints
    ctx.lineCap = 'round';
    ctx.lineWidth = 2;
    for (let i = 0; i < 18; i++) {
      const x = ((i * 137) % 820) + 40;
      const y = ((i * 89) % 460) + 40;
      const alpha = (Math.sin(this.animTime * 1.4 + i * 0.7) * 0.5 + 0.5) * 0.42;
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(x - 10, y);
      ctx.lineTo(x + 10, y);
      ctx.stroke();
    }

    // Decorative karst silhouettes
    const karsts = [
      [155, 110, 170, 72, 185, 110, '#5AA897'],
      [178, 112, 195, 68, 212, 112, '#225B55'],
      [310, 355, 332, 308, 354, 355, '#225B55'],
      [342, 357, 358, 326, 374, 357, '#5AA897'],
      [495, 140, 512, 95, 530, 140, '#225B55'],
      [675, 315, 695, 270, 715, 315, '#225B55'],
      [30, 370, 55, 320, 85, 370, '#5AA897'],
    ] as const;

    ctx.save();
    ctx.globalAlpha = 0.5;
    for (const [x1, y1, cx, cy, x2, y2, color] of karsts) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(cx, cy, x2, y2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Compass rose
    ctx.save();
    ctx.translate(52, 488);
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.strokeStyle = '#0F766E';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(4, -4);
    ctx.lineTo(-4, -4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0F766E';
    ctx.font = '800 9px "Be Vietnam Pro", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('B', 0, -25);
    ctx.restore();
  }

  private drawRoutes(ctx: CanvasRenderingContext2D, snapshot: GameSnapshot): void {
    const curr = snapshot.players[snapshot.currentPlayerIndex];
    const isHumanMove = snapshot.turnPhase === 'MOVE' && curr && !curr.isBot;
    const highlightSet = new Set<string>();

    if (isHumanMove && snapshot.hoveredNodeId && snapshot.reachableNodes.includes(snapshot.hoveredNodeId)) {
      const path = getShortestPath(curr.position, snapshot.hoveredNodeId);
      for (let i = 0; i < path.length - 1; i++) {
        highlightSet.add(`${path[i]}|${path[i + 1]}`);
        highlightSet.add(`${path[i + 1]}|${path[i]}`);
      }
    }

    ctx.lineCap = 'round';
    for (const edge of MAP_EDGES) {
      const a = getNodeById(edge.from);
      const b = getNodeById(edge.to);
      const isHi = highlightSet.has(`${edge.from}|${edge.to}`);

      ctx.save();
      ctx.strokeStyle = isHi ? '#FBBF24' : ROUTE_COLORS[edge.color];
      ctx.lineWidth = isHi ? 5.5 : 3;
      ctx.globalAlpha = isHi ? 0.95 : 0.55;
      ctx.setLineDash(isHi ? [] : [7, 6]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawNodes(ctx: CanvasRenderingContext2D, snapshot: GameSnapshot): void {
    const pulse = (Math.sin(this.animTime * 4) + 1) * 0.5;

    for (const node of MAP_NODES) {
      const style = NODE_STYLES[node.type];
      const isReachable = snapshot.turnPhase === 'MOVE' && snapshot.reachableNodes.includes(node.id);

      ctx.save();
      ctx.translate(node.x, node.y);

      if (isReachable) {
        ctx.strokeStyle = `rgba(251, 191, 36, ${(0.9 - pulse * 0.55).toFixed(2)})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 26 + pulse * 10, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = 'rgba(254, 240, 138, 0.38)';
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.fill();
      }

      // Main circle
      ctx.shadowColor = 'rgba(15, 76, 92, 0.25)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = style.fill;
      ctx.strokeStyle = isReachable ? '#FEF08A' : '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      // Icon
      ctx.font = '18px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(node.icon, 0, 1);

      // Name pill
      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.strokeStyle = style.stroke;
      ctx.lineWidth = 1.2;
      this.roundRect(ctx, -58, 23, 116, 20, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.font = '700 10.5px "Be Vietnam Pro", sans-serif';
      ctx.fillText(node.name, 0, 33.5);

      ctx.fillStyle = style.text;
      ctx.font = '700 9px "Be Vietnam Pro", sans-serif';
      ctx.fillText(node.desc, 0, 52);

      ctx.restore();
    }
  }

  private drawBoats(ctx: CanvasRenderingContext2D, snapshot: GameSnapshot): void {
    const offsets: readonly [number, number][] = [
      [-16, -18],
      [16, -16],
      [-16, 12],
      [16, 12],
    ];
    const groups = new Map<string, number[]>();
    snapshot.players.forEach((p) => {
      const list = groups.get(p.position) ?? [];
      list.push(p.id);
      groups.set(p.position, list);
    });

    for (const p of snapshot.players) {
      const group = groups.get(p.position) ?? [p.id];
      const idx = group.indexOf(p.id);
      const [ox, oy] = group.length === 1 ? [0, -16] : offsets[idx % offsets.length];
      const theme = BOAT_THEMES[p.themeIdx];
      const label = p.isBot ? `A${p.id}` : `P${p.id + 1}`;

      ctx.save();
      ctx.translate(p.visualX + ox - 20, p.visualY + oy - 24);
      ctx.shadowColor = 'rgba(15, 76, 92, 0.28)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;

      // Hull
      ctx.fillStyle = theme.hull;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(4, 28);
      ctx.quadraticCurveTo(20, 35, 36, 28);
      ctx.lineTo(32, 34);
      ctx.quadraticCurveTo(20, 39, 8, 34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Mast
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(20, 5);
      ctx.lineTo(20, 29);
      ctx.stroke();

      // Bat-wing sails
      ctx.fillStyle = theme.sailMain;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(20, 6);
      ctx.quadraticCurveTo(34, 12, 31, 26);
      ctx.lineTo(20, 26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = theme.sailSub;
      ctx.beginPath();
      ctx.moveTo(19, 9);
      ctx.quadraticCurveTo(9, 14, 11, 26);
      ctx.lineTo(19, 26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Badge
      ctx.fillStyle = theme.sailMain;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(34, 8, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 8px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 34, 8.5);

      ctx.restore();
    }
  }

  private drawFx(ctx: CanvasRenderingContext2D): void {
    for (const r of this.ripples) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, r.life / 0.85) * 0.65;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  dispose(): void {
    if (this.canvas) {
      this.canvas.removeEventListener('pointermove', this.handlePointerMove);
      this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
      this.canvas.removeEventListener('pointerup', this.handlePointerUp);
      this.canvas.removeEventListener('pointercancel', this.handlePointerCancel);
    }
    if (this.container) {
      this.container.replaceChildren();
    }
    this.canvas = null;
    this.ctx = null;
    this.container = null;
  }
}

export function createRenderer(callbacks?: {
  onNodeSelect?: (nodeId: string) => void;
  onNodeHover?: (nodeId: string | null) => void;
}): IRenderer {
  return new VanillaCanvasRenderer(callbacks);
}
