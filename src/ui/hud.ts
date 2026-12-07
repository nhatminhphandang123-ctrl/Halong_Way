import type { AudioEngine } from '../core/audio';
import {
  canCookRecipe,
  FISHING_POOLS,
  getNodeById,
  INGREDIENTS,
  MAX_HOLD,
  RECIPES_MASTER,
  SPICE_IDS,
} from '../core/data';
import type { EventBus } from '../core/eventBus';
import type { GameSimulation } from '../core/simulation';
import type { BotDifficulty, GameEvents, GameMode, GamePhase, GameSnapshot, SetupConfig } from '../core/types';

/**
 * Event-driven DOM HUD controller for Ha Long Cuisine Way.
 * Subscribes to EventBus updates and delegates actions to GameSimulation.
 */
export class HudController {
  private readonly bus: EventBus<GameEvents>;
  private readonly sim: GameSimulation;
  private readonly audio: AudioEngine;
  private readonly unsubs: (() => void)[] = [];
  private readonly domCleanups: (() => void)[] = [];

  private setupConfig: SetupConfig = { mode: 'bot', botDifficulty: 'medium', playerCount: 2, targetScore: 15 };
  private marketSeafoodIdx: number | null = null;
  private marketSpices: string[] = [];
  private toastTimer: number | null = null;
  private isTouch = false;

  private readonly appRoot = document.getElementById('app');
  private readonly menuScreen = document.getElementById('screen-menu');
  private readonly pauseScreen = document.getElementById('screen-pause');
  private readonly gameoverScreen = document.getElementById('screen-gameover');

  constructor(options: {
    bus: EventBus<GameEvents>;
    simulation: GameSimulation;
    audio: AudioEngine;
  }) {
    this.bus = options.bus;
    this.sim = options.simulation;
    this.audio = options.audio;

    this.unsubs.push(
      this.bus.on('state:changed', (snap) => this.syncSnapshot(snap)),
      this.bus.on('phase:changed', (phase) => this.syncPhase(phase)),
      this.bus.on('sfx:play', (sfx) => this.audio.play(sfx)),
      this.bus.on('toast:show', (msg) => this.showToast(msg)),
      this.bus.on('modal:fullHold', ({ caughtId, player }) => this.openFullHoldModal(caughtId, player.hold)),
      this.bus.on('cook:success', ({ recipe, player, targetScore }) => {
        this.openCookModal(recipe.emoji, recipe.name, recipe.points, player.score, targetScore, recipe.fact);
      }),
    );

    this.bindSetupControls();
    this.bindHeaderControls();
    this.bindModalControls();
    this.syncMuteIcon();
    this.syncSnapshot(this.sim.getSnapshot());
  }

  setTouchActive(active: boolean): void {
    this.isTouch = active;
    if (this.appRoot) {
      this.appRoot.dataset.touchActive = active ? 'true' : 'false';
    }
  }

  private onClick(id: string, handler: () => void): void {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('click', handler);
    this.domCleanups.push(() => el.removeEventListener('click', handler));
  }

  private bindSetupControls(): void {
    const setMode = (mode: GameMode): void => {
      this.setupConfig.mode = mode;
      document.getElementById('mode-bot-btn')?.classList.toggle('selected', mode === 'bot');
      document.getElementById('mode-pvp-btn')?.classList.toggle('selected', mode === 'pvp');
      const diffGroup = document.getElementById('bot-difficulty-group');
      if (diffGroup) diffGroup.hidden = mode !== 'bot';
    };
    this.onClick('mode-bot-btn', () => setMode('bot'));
    this.onClick('mode-pvp-btn', () => setMode('pvp'));

    document.querySelectorAll<HTMLButtonElement>('.diff-opt').forEach((btn) => {
      const handler = (): void => {
        const diff = (btn.dataset.diff as BotDifficulty) || 'medium';
        this.setupConfig.botDifficulty = diff;
        document.querySelectorAll<HTMLButtonElement>('.diff-opt').forEach((b) => {
          b.classList.toggle('selected', b.dataset.diff === diff);
        });
      };
      btn.addEventListener('click', handler);
      this.domCleanups.push(() => btn.removeEventListener('click', handler));
    });

    document.querySelectorAll<HTMLButtonElement>('.count-opt').forEach((btn) => {
      const handler = (): void => {
        const count = Number(btn.dataset.count) || 2;
        this.setupConfig.playerCount = count;
        document.querySelectorAll<HTMLButtonElement>('.count-opt').forEach((b) => {
          b.classList.toggle('selected', Number(b.dataset.count) === count);
        });
      };
      btn.addEventListener('click', handler);
      this.domCleanups.push(() => btn.removeEventListener('click', handler));
    });

    document.querySelectorAll<HTMLButtonElement>('.goal-opt').forEach((btn) => {
      const handler = (): void => {
        const goal = Number(btn.dataset.goal) || 15;
        this.setupConfig.targetScore = goal;
        document.querySelectorAll<HTMLButtonElement>('.goal-opt').forEach((b) => {
          b.classList.toggle('selected', Number(b.dataset.goal) === goal);
        });
      };
      btn.addEventListener('click', handler);
      this.domCleanups.push(() => btn.removeEventListener('click', handler));
    });

    this.onClick('btn-start', () => {
      this.audio.unlock();
      const goalEl = document.getElementById('goal-score-label');
      if (goalEl) goalEl.textContent = String(this.setupConfig.targetScore);
      this.sim.start(this.setupConfig);
    });
  }

  private bindHeaderControls(): void {
    this.onClick('btn-mute', () => {
      this.audio.unlock();
      this.audio.toggleMute();
      this.syncMuteIcon();
    });
    this.onClick('btn-rules', () => this.toggleModal('modal-rules', true));
    this.onClick('btn-almanac', () => this.openAlmanacModal());
    this.onClick('btn-new-game', () => this.sim.reset());
    this.onClick('btn-resume', () => this.sim.togglePause());
    this.onClick('btn-pause-restart', () => this.sim.start(this.setupConfig));
    this.onClick('btn-restart', () => this.sim.reset());
  }

  private bindModalControls(): void {
    this.onClick('btn-close-rules', () => this.toggleModal('modal-rules', false));
    this.onClick('btn-rules-ok', () => this.toggleModal('modal-rules', false));
    this.onClick('btn-close-almanac', () => this.toggleModal('modal-almanac', false));
    this.onClick('btn-close-market', () => this.toggleModal('modal-market', false));
    this.onClick('btn-cancel-market', () => this.toggleModal('modal-market', false));
    this.onClick('btn-confirm-trade', () => {
      if (this.marketSeafoodIdx !== null && this.marketSpices.length > 0) {
        this.sim.confirmMarketTrade(this.marketSeafoodIdx, this.marketSpices);
        this.toggleModal('modal-market', false);
      }
    });
    this.onClick('btn-close-green', () => this.toggleModal('modal-green', false));
    this.onClick('btn-discard-catch', () => {
      this.toggleModal('modal-fullhold', false);
      this.sim.discardNewlyCaught();
    });
    this.onClick('btn-close-cook', () => {
      this.toggleModal('modal-cook', false);
      this.sim.checkVictory(this.sim.getCurrentPlayer());
    });
  }

  private syncMuteIcon(): void {
    const icon = document.getElementById('sound-icon');
    if (icon) icon.textContent = this.audio.isMuted() ? '🔇' : '🔊';
  }

  private toggleModal(id: string, open: boolean): void {
    const el = document.getElementById(id);
    if (el) el.hidden = !open;
  }

  private showToast(msg: string): void {
    const el = document.getElementById('map-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('visible');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      el.classList.remove('visible');
    }, 2400);
  }

  private syncPhase(phase: GamePhase): void {
    if (this.menuScreen) this.menuScreen.hidden = phase !== 'menu';
    if (this.pauseScreen) this.pauseScreen.hidden = phase !== 'paused';
    if (this.gameoverScreen) this.gameoverScreen.hidden = phase !== 'gameover';
  }

  private syncSnapshot(snap: GameSnapshot): void {
    this.syncPhase(snap.phase);

    const almanacBadge = document.getElementById('almanac-count-badge');
    if (almanacBadge) almanacBadge.textContent = `${snap.unlockedDishes.length}/10`;

    const turnBadge = document.getElementById('turn-counter-badge');
    if (turnBadge) turnBadge.textContent = `Vòng ${snap.turnNumber}`;

    this.renderTurnBar(snap);
    this.renderActionBar(snap);
    this.renderPlayersPanel(snap);
    this.renderRecipesPanel(snap);
    this.renderLogs(snap);

    if (snap.phase === 'gameover' && snap.winnerId !== null) {
      this.renderVictoryModal(snap);
    }
  }

  private renderTurnBar(snap: GameSnapshot): void {
    const p = snap.players[snap.currentPlayerIndex];
    if (!p) return;

    const dot = document.getElementById('active-player-dot');
    if (dot) dot.className = `player-dot dot-${p.themeIdx}`;

    const label = document.getElementById('active-player-label');
    if (label) label.textContent = `Lượt của ${p.name}`;

    const botBadge = document.getElementById('bot-thinking-badge');
    if (botBadge) botBadge.hidden = !p.isBot || snap.phase !== 'playing';

    const activeStep = snap.turnPhase === 'ROLL' || snap.turnPhase === 'MOVE' ? 1 : snap.turnPhase === 'ACTION' ? 2 : 3;
    [1, 2, 3].forEach((n) => {
      const el = document.getElementById(`step-badge-${n}`);
      if (!el) return;
      el.className = n === activeStep ? 'step-pill active' : n < activeStep ? 'step-pill done' : 'step-pill';
    });
  }

  private renderActionBar(snap: GameSnapshot): void {
    const p = snap.players[snap.currentPlayerIndex];
    if (!p) return;

    const diceVal = document.getElementById('dice-value');
    const titleEl = document.getElementById('action-title');
    const subEl = document.getElementById('action-subtitle');
    const btnBox = document.getElementById('action-buttons');
    if (!diceVal || !titleEl || !subEl || !btnBox) return;

    diceVal.textContent = snap.diceValue ? String(snap.diceValue) : '🎲';
    const node = getNodeById(p.position);

    if (p.isBot && snap.phase === 'playing') {
      titleEl.textContent = `🤖 ${p.name} đang điều khiển thuyền...`;
      subEl.textContent = 'Máy đang tính toán hải trình, thả câu và nấu đặc sản.';
      btnBox.innerHTML = `<span class="bot-badge">Đang tự động chạy...</span>`;
      return;
    }

    btnBox.replaceChildren();
    if (snap.turnPhase === 'ROLL') {
      titleEl.textContent = 'Bước 1: Lắc Xúc Xắc Chèo Thuyền';
      subEl.textContent = this.isTouch
        ? `Đang ở ${node.name}. Chạm Lắc Xúc Xắc (1–3 bước).`
        : `Đang ở ${node.name}. Lắc xúc xắc (1–3 bước) để mở hải trình.`;
      const btn = this.makeBtn('🎲 Lắc Xúc Xắc', 'btn-primary', () => this.sim.rollDice(), 'btn-roll-dice');
      btnBox.appendChild(btn);
    } else if (snap.turnPhase === 'MOVE') {
      titleEl.textContent = `Bước 1: Bạn lắc được ${snap.diceValue} bước!`;
      subEl.textContent = 'Chạm hòn đảo phát sáng trên bản đồ hoặc chọn nhanh bên dưới:';
      for (const destId of snap.reachableNodes) {
        const dest = getNodeById(destId);
        const chip = this.makeBtn(`${dest.icon} ${dest.name}`, 'dest-chip', () => this.sim.movePlayerTo(destId));
        chip.dataset.destNode = destId;
        btnBox.appendChild(chip);
      }
    } else if (snap.turnPhase === 'ACTION') {
      const hasSeafood = p.hold.some((id) => INGREDIENTS[id].category === 'seafood');
      const hasTrash = p.hold.includes('rac_bien');

      if (node.type === 'shallow' || node.type === 'limestone' || node.type === 'deep') {
        const pool = FISHING_POOLS[node.type];
        const xu = node.type === 'shallow' ? 1 : node.type === 'limestone' ? 2 : 3;
        titleEl.textContent = `Bước 2: Thả Câu tại ${node.name}`;
        subEl.textContent = `Hải sản ${xu} Xu • Tỷ lệ rác biển: ${Math.round(pool.trashRate * 100)}%.`;
        btnBox.appendChild(this.makeBtn('🎣 Thả Câu', 'btn-primary', () => this.sim.performFishing(), 'btn-fish'));
      } else if (node.type === 'market') {
        titleEl.textContent = `Bước 2: Ghé ${node.name}`;
        subEl.textContent = hasSeafood ? 'Đổi 1 hải sản lấy gia vị đất liền.' : 'Chưa có hải sản trong khoang.';
        const btn = this.makeBtn('🏮 Mở Chợ Nổi', 'btn-primary', () => this.openMarketModal(p.hold), 'btn-open-market');
        btn.disabled = !hasSeafood;
        btnBox.appendChild(btn);
      } else if (node.type === 'green') {
        titleEl.textContent = `Bước 2: Ghé ${node.name}`;
        subEl.textContent = hasTrash ? 'Nộp 1 Rác Biển nhận +1 Điểm Xanh & 1 Gia Vị!' : 'Không có Rác Biển trong khoang.';
        const btn = this.makeBtn('♻️ Dọn Rác', 'btn-primary', () => this.openGreenModal(), 'btn-open-green');
        btn.disabled = !hasTrash;
        btnBox.appendChild(btn);
      } else {
        titleEl.textContent = `Bước 2: Nghỉ chân tại ${node.name}`;
        subEl.textContent = 'Bạn có thể nấu ăn (nếu đủ nguyên liệu) hoặc kết thúc lượt.';
      }

      if (hasTrash && node.type !== 'green') {
        btnBox.appendChild(this.makeBtn('🗑️ Vứt 1 Rác', 'btn-outline', () => this.sim.dumpTrashAction()));
      }
      snap.openRecipes.forEach((recipe, rIdx) => {
        if (canCookRecipe(p, recipe)) {
          btnBox.appendChild(
            this.makeBtn(`🔥 Nấu ${recipe.emoji} ${recipe.name} (+${recipe.points}đ)`, 'cook-quick-btn', () =>
              this.sim.cookRecipe(rIdx),
            ),
          );
        }
      });
      btnBox.appendChild(this.makeBtn('Bỏ qua →', 'btn-outline', () => this.sim.skipActionPhase(), 'btn-skip-action'));
    } else if (snap.turnPhase === 'COOK_END') {
      const cookableCount = snap.openRecipes.filter((r) => canCookRecipe(p, r)).length;
      titleEl.textContent = 'Bước 3: Nấu Đặc Sản & Kết Thúc Lượt';
      subEl.textContent =
        cookableCount > 0 ? `Đủ nguyên liệu nấu ${cookableCount} món! Chạm nút xanh để nấu ngay.` : 'Bấm Kết Thúc Lượt để chuyển lượt.';
      snap.openRecipes.forEach((recipe, rIdx) => {
        if (canCookRecipe(p, recipe)) {
          btnBox.appendChild(
            this.makeBtn(`🔥 Nấu ${recipe.emoji} ${recipe.name} (+${recipe.points}đ)`, 'cook-quick-btn', () =>
              this.sim.cookRecipe(rIdx),
            ),
          );
        }
      });
      btnBox.appendChild(this.makeBtn('✅ Kết Thúc Lượt', 'btn-primary', () => this.sim.endTurn(), 'btn-end-turn'));
    }
  }

  private makeBtn(label: string, className: string, onClick: () => void, id?: string): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    if (id) btn.id = id;
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  }

  private renderPlayersPanel(snap: GameSnapshot): void {
    const panel = document.getElementById('players-panel');
    if (!panel) return;
    panel.innerHTML = snap.players
      .map((p, idx) => {
        const isActive = idx === snap.currentPlayerIndex && snap.phase === 'playing';
        const node = getNodeById(p.position);
        const slots = Array.from({ length: MAX_HOLD })
          .map((_, sIdx) => {
            const id = p.hold[sIdx];
            if (!id) return `<div class="hold-slot">Trống</div>`;
            const it = INGREDIENTS[id];
            return `<div class="hold-slot filled ${it.badgeClass}" title="${it.name}"><span>${it.emoji}</span><span>${it.name}</span><span class="slot-val">${it.value}x</span></div>`;
          })
          .join('');
        return `
          <div class="player-card ${isActive ? 'active' : ''}">
            <div class="player-head">
              <div class="player-id-row">
                <span class="p-badge">${p.isBot ? 'AI' : `P${idx + 1}`}</span>
                <div>
                  <strong style="font-size:13px">${p.name}</strong>
                  <div style="font-size:11px;color:#64748b">📍 ${node.name}</div>
                </div>
              </div>
              <span class="p-score">🏆 ${p.score}/${snap.targetScore}</span>
            </div>
            <div class="hold-grid">${slots}</div>
          </div>
        `;
      })
      .join('');
  }

  private renderRecipesPanel(snap: GameSnapshot): void {
    const container = document.getElementById('recipes-container');
    const curr = snap.players[snap.currentPlayerIndex];
    if (!container || !curr) return;

    container.replaceChildren();
    snap.openRecipes.forEach((recipe, idx) => {
      const cookable = !curr.isBot && snap.phase === 'playing' && canCookRecipe(curr, recipe);
      const card = document.createElement('div');
      card.className = `recipe-card ${cookable ? 'cookable' : ''}`;

      const tempHold = [...curr.hold];
      const reqHtml = recipe.ingredients
        .map((reqId) => {
          const item = INGREDIENTS[reqId];
          const found = tempHold.indexOf(reqId);
          const has = found !== -1;
          if (has) tempHold.splice(found, 1);
          return `<span class="req-pill ${has ? 'has' : ''}">${item.emoji} ${item.name}${has ? ' ✓' : ''}</span>`;
        })
        .join('');

      card.innerHTML = `
        <div class="recipe-top">
          <div class="recipe-title-row">
            <span class="recipe-emoji">${recipe.emoji}</span>
            <div>
              <h3 class="recipe-name">${recipe.name}</h3>
              <span class="recipe-pts">+${recipe.points} Điểm Đặc Sản</span>
            </div>
          </div>
        </div>
        <div class="req-list">${reqHtml}</div>
      `;

      const cookBtn = this.makeBtn('🔥 Nấu Món Này!', `btn-cook ${cookable ? 'ready' : ''}`, () => this.sim.cookRecipe(idx));
      cookBtn.disabled = !cookable;
      card.querySelector('.recipe-top')?.appendChild(cookBtn);
      container.appendChild(card);
    });
  }

  private renderLogs(snap: GameSnapshot): void {
    const list = document.getElementById('game-log-list');
    if (!list) return;
    list.innerHTML = snap.logs
      .map((l) => `<div><span style="color:#94a3b8">[V${l.turn}]</span> ${l.message}</div>`)
      .join('');
  }

  private openAlmanacModal(): void {
    const snap = this.sim.getSnapshot();
    const statsBar = document.getElementById('almanac-stats-bar');
    const grid = document.getElementById('almanac-grid');
    if (statsBar) {
      const s = snap.stats;
      statsBar.innerHTML = `
        <div class="stat-card"><small>Ván đã chơi</small><br><strong>${s.gamesPlayed}</strong></div>
        <div class="stat-card"><small>Chiến thắng</small><br><strong>${s.wins}</strong></div>
        <div class="stat-card"><small>Món đã nấu</small><br><strong>${s.dishesCooked}</strong></div>
        <div class="stat-card"><small>Rác đã dọn</small><br><strong>${s.trashCleaned}</strong></div>
      `;
    }
    if (grid) {
      const unlocked = new Set(snap.unlockedDishes);
      grid.innerHTML = RECIPES_MASTER.map((r) => {
        const has = unlocked.has(r.id);
        return `
          <div class="almanac-item ${has ? '' : 'locked'}">
            <strong>${has ? r.emoji : '❓'} ${r.name} (+${r.points}đ)</strong>
            <p>${has ? r.fact : 'Hãy chế biến món này để mở khóa câu chuyện văn hóa!'}</p>
          </div>
        `;
      }).join('');
    }
    this.toggleModal('modal-almanac', true);
  }

  private openMarketModal(hold: readonly string[]): void {
    this.marketSeafoodIdx = null;
    this.marketSpices = [];
    this.renderMarketModal(hold);
    this.toggleModal('modal-market', true);
  }

  private renderMarketModal(hold: readonly string[]): void {
    const seafoodEl = document.getElementById('market-seafood-list');
    const spiceSec = document.getElementById('market-spice-section');
    const creditBadge = document.getElementById('market-credit-badge');
    const spiceBtns = document.getElementById('market-spice-buttons');
    const previewEl = document.getElementById('market-selected-preview');
    const capNote = document.getElementById('market-capacity-note');
    const confirmBtn = document.getElementById('btn-confirm-trade') as HTMLButtonElement | null;
    if (!seafoodEl || !spiceSec || !creditBadge || !spiceBtns || !previewEl || !capNote || !confirmBtn) return;

    seafoodEl.replaceChildren();
    hold.forEach((id, idx) => {
      const item = INGREDIENTS[id];
      if (item.category !== 'seafood') return;
      const btn = this.makeBtn(`${item.emoji} ${item.name} (${item.value} Xu)`, `choice-card ${this.marketSeafoodIdx === idx ? 'selected' : ''}`, () => {
        this.marketSeafoodIdx = idx;
        this.marketSpices = [];
        this.renderMarketModal(this.sim.getCurrentPlayer().hold);
      });
      seafoodEl.appendChild(btn);
    });

    if (this.marketSeafoodIdx === null) {
      spiceSec.classList.add('disabled');
      creditBadge.textContent = 'Còn lại: 0 Xu';
      confirmBtn.disabled = true;
      return;
    }

    const chosen = INGREDIENTS[hold[this.marketSeafoodIdx]];
    const maxByHold = MAX_HOLD - (hold.length - 1);
    const maxAllowed = Math.min(chosen.value, maxByHold);
    const remaining = maxAllowed - this.marketSpices.length;

    spiceSec.classList.remove('disabled');
    creditBadge.textContent = `Có thể chọn thêm: ${remaining} món`;
    capNote.hidden = maxByHold >= chosen.value;
    if (maxByHold < chosen.value) {
      capNote.textContent = `Khoang chỉ còn sức chứa tối đa ${maxByHold} món sau khi đổi.`;
    }

    spiceBtns.replaceChildren();
    SPICE_IDS.forEach((sId) => {
      const sp = INGREDIENTS[sId];
      const b = this.makeBtn(`${sp.emoji} ${sp.name} (+1)`, 'btn-outline amber', () => {
        this.marketSpices.push(sId);
        this.renderMarketModal(this.sim.getCurrentPlayer().hold);
      });
      b.disabled = remaining <= 0;
      spiceBtns.appendChild(b);
    });

    previewEl.replaceChildren();
    this.marketSpices.forEach((sId, idx) => {
      const sp = INGREDIENTS[sId];
      previewEl.appendChild(
        this.makeBtn(`${sp.emoji} ${sp.name} ✕`, 'req-pill has', () => {
          this.marketSpices.splice(idx, 1);
          this.renderMarketModal(this.sim.getCurrentPlayer().hold);
        }),
      );
    });
    confirmBtn.disabled = this.marketSpices.length === 0;
  }

  private openGreenModal(): void {
    const list = document.getElementById('green-spice-list');
    if (!list) return;
    list.replaceChildren();
    SPICE_IDS.forEach((sId) => {
      const sp = INGREDIENTS[sId];
      list.appendChild(
        this.makeBtn(`${sp.emoji} ${sp.name}`, 'choice-card', () => {
          this.toggleModal('modal-green', false);
          this.sim.confirmGreenClean(sId);
        }),
      );
    });
    this.toggleModal('modal-green', true);
  }

  private openFullHoldModal(caughtId: string, hold: readonly string[]): void {
    const newItem = INGREDIENTS[caughtId];
    const lbl = document.getElementById('newly-caught-label');
    const list = document.getElementById('fullhold-items-list');
    if (lbl) lbl.textContent = `${newItem.emoji} ${newItem.name} (${newItem.value} Xu)`;
    if (list) {
      list.replaceChildren();
      hold.forEach((id, idx) => {
        const it = INGREDIENTS[id];
        list.appendChild(
          this.makeBtn(`Bỏ ${it.emoji} ${it.name} (${it.value} Xu)`, 'btn-outline', () => {
            this.toggleModal('modal-fullhold', false);
            this.sim.replaceHoldItem(idx);
          }),
        );
      });
    }
    this.toggleModal('modal-fullhold', true);
  }

  private openCookModal(emoji: string, name: string, pts: number, total: number, target: number, fact: string): void {
    const eEl = document.getElementById('cook-modal-emoji');
    const tEl = document.getElementById('cook-modal-title');
    const pEl = document.getElementById('cook-modal-points');
    const fEl = document.getElementById('cook-modal-fact');
    if (eEl) eEl.textContent = emoji;
    if (tEl) tEl.textContent = name;
    if (pEl) pEl.textContent = `+${pts} Điểm Đặc Sản (Tổng: ${total}/${target})`;
    if (fEl) fEl.textContent = fact;
    this.toggleModal('modal-cook', true);
  }

  private renderVictoryModal(snap: GameSnapshot): void {
    const winner = snap.players.find((p) => p.id === snap.winnerId);
    if (!winner) return;
    const titleEl = document.getElementById('victory-title');
    const subEl = document.getElementById('victory-subtitle');
    const gridEl = document.getElementById('victory-stats');
    if (titleEl) titleEl.textContent = `${winner.name} Chiến Thắng!`;
    if (subEl) subEl.textContent = `Đạt ${winner.score} điểm sau ${snap.turnNumber} vòng chèo thuyền.`;
    if (gridEl) {
      gridEl.innerHTML = snap.players
        .map(
          (pl) => `
          <div class="victory-card">
            <strong>${pl.name}</strong>
            <div style="font-size:18px;font-weight:800;color:#0f766e">${pl.score} điểm</div>
            <small>🍲 ${pl.dishesCooked} món • ♻️ ${pl.trashCleaned} rác</small>
          </div>
        `,
        )
        .join('');
    }
  }

  dispose(): void {
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    for (const unsub of this.unsubs) unsub();
    this.unsubs.length = 0;
    for (const cleanup of this.domCleanups) cleanup();
    this.domCleanups.length = 0;
  }
}
