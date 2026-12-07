# Hành Trình Ẩm Thực Vịnh Hạ Long — Game Spec

## Overview
- **Genre**: Cultural Board Game (2–4 players, 1P vs AI or Pass & Play)
- **Logical Board**: `900x540` interactive Ha Long Bay map (11 nodes, 20 colored sea routes)
- **Engine**: Vanilla HTML5 Canvas 2D (`#game-stage` canvas for water, routes, islands, 4 wooden bat-wing sailboats, particles) + Event-driven DOM HUD (`index.html`, `src/ui/hud.ts`)

## Core Loop & Rules (from `gdd.md`)
1. **3-Tier Seafood & Land Spices**:
   - Shallow (`Vùng Nông`, 1 Xu, 10% trash): Cá Bống Đục, Tôm Sắt
   - Limestone (`Khe Đá Vôi`, 2 Xu, 15% trash): Mực Mai, Ngán Biển, Sam Biển
   - Deep (`Biển Sâu`, 3 Xu, 25% trash): Sá Sùng, Cua Biển
   - Floating Market (`Chợ Nổi`, 1 Xu/spice): Gạo Nếp, Hành Thì Là, Bún Tươi, Mắm Cát Hải
   - Green Station (`Trạm Xanh`): Trade 1 Rác Biển -> +1 Green Point & 1 free Spice
2. **Turn Flow**:
   - `ROLL`: Roll 1–3 steps (`SeededRng`)
   - `MOVE`: Move 1–3 edges along colored sea routes (`emerald`, `sand`, `sunset`)
   - `ACTION`: Fish, trade at Floating Market, clean trash at Green Station, or skip
   - `COOK_END`: Cook any of the 3 open specialty recipes at any time during your turn (max 5 items in boat hold) and end turn
3. **Victory**: First player to reach `targetScore` (10 / 15 / 20) wins.

## Acceptance Checks
- `npm run verify` passes (`typecheck`, `vitest`, `vite build`, `budget`, `verify:browser` with 0 console/page errors).
- `window.advanceTime(ms)` and `window.render_game_to_text()` deterministically step simulation and return valid JSON state.
