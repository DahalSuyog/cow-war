# Agent Memory

## 2026-07-19 — Gameplay finesse pass

### What was done

Implemented the first batch of gameplay/UX improvements from `docs/plan-gameplay-finess.md`:

1. **Camera zoom-out**
   - Replaced hardcoded `zoom = 1` with dynamic zoom.
   - Defaults: `0.6×` for single-player, `0.5×` for splitscreen.
   - Added small speed-based zoom-out (up to 12% at 180 px/s).
   - Files: `game/client/GameClient.ts`.

2. **ESC pause**
   - Added `paused` state to `GameClient`.
   - Simulation steps are skipped while paused; rendering and HUD continue.
   - `Esc` and `P` now toggle pause.
   - Files: `game/client/GameClient.ts`, `app/components/GameView.tsx`.

3. **Pause menu with Quit**
   - Added a full-screen pause overlay with **Resume**, **Restart**, **Quit to Main Menu**.
   - The command menu (0/T) is disabled while paused.
   - Files: `app/components/GameView.tsx`, `app/globals.css`.

4. **Off-screen indicators**
   - Added arrows at viewport edges pointing to enemies, teammates, and cows.
   - Implemented as a DOM overlay per viewport.
   - Files: `app/components/GameView.tsx`, `app/globals.css`.

5. **Minimap**
   - Added a small corner minimap generated from the ground layer texture.
   - Shows vehicle dots (team-colored) and cow dots (white).
   - Positioned bottom-right at 140px wide (30% smaller than the first 200px iteration).
   - Files: `game/render/GameRenderer.ts`, `app/components/GameView.tsx`, `app/globals.css`.

### Supporting data changes

Extended `HudState` to carry the new UI data:

- `HudVehicle.x`, `HudVehicle.y` — world positions.
- `HudCow.x`, `HudCow.y` — world positions.
- `HudState.cameras` — per-viewport camera transform.
- `HudState.minimap` — data URL of the minimap image.
- `HudState.paused` — current pause state.
- `HudState.mapWidth`, `HudState.mapHeight` — world bounds.

Files: `game/client/hud.ts`, `game/client/GameClient.ts`.

### Files changed

- `app/components/GameView.tsx`
- `app/globals.css`
- `game/client/GameClient.ts`
- `game/client/hud.ts`
- `game/render/GameRenderer.ts`

### New files

- `docs/plan-gameplay-finess.md` — detailed implementation plan.
- `docs/memory.md` — this file.

### Verification

- `npm test` — 15 sim tests passed.
- `npm run build` — Next.js production build succeeded with no TypeScript/lint errors.

### Next steps / deferred

- Bot skill tuning (`botSkill` is currently unused).
- Player taunts (F5–F8 after a kill).
- F12 boss key.
- Fullscreen toggle.
- Map cycle / vote.
- Key remapping UI.
- Audio volume / music toggle.
- More maps.

### Notes

- The command menu still toggles with `0` (P1) / `T` (P2); ESC now always opens the pause menu.
- The minimap uses a one-time Pixi `RenderTexture` rendered from the ground layer and converted to a data URL.
- The off-screen indicators are computed in screen space using the camera transform sent through `HudState`.
