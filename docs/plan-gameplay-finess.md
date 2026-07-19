# Gameplay Finesse Plan

> Scope: compare `cow-war` against original `RecWar`, then implement the highest-impact improvements.
> Locked scope: camera zoom-out + ESC pause + pause menu + off-screen indicators + minimap.
> Date: 2026-07-19

---

## Scope decisions

| Decision | Option chosen |
|----------|---------------|
| 1. Scope | **B** — 3 immediate fixes + off-screen indicators + minimap |
| 2. ESC behavior | **B** — ESC always toggles pause menu directly; command menu keeps its own toggle (`0` / `T`) |
| 3. Camera zoom | **A** — 0.6× single-player, 0.5× splitscreen |
| 4. Pause menu | **A** — Resume, Restart, Quit to Main Menu |

---

## Background

- `cow-war` is at `/home/suyogdahal/Desktop/project/cow-war`.
- Original `RecWar` is at `/home/suyogdahal/Desktop/project/recwar`.
- Current stack: Next.js + TypeScript + PixiJS v8, pure-TS simulation, WebAudio, procedural 2.5D sprites.
- RecWar shipped Deathmatch, Team War, and Capture The Cow; `cow-war` intentionally only implements CTC.

---

## 1. Camera zoom-out — "map feels too close"

### Goal
Show more of the arena at once. Each tile currently renders at 64 screen pixels (`zoom = 1`), which makes vehicles and the map feel large and cramped on modern displays. Reduce the default zoom and add a small dynamic zoom-out at high speed.

### Files
- `game/client/GameClient.ts`
- `game/render/GameRenderer.ts`

### Implementation

1. Add constants near the top of `GameClient.ts`:

   ```ts
   const BASE_ZOOM_1P = 0.6;
   const BASE_ZOOM_2P = 0.5;
   const SPEED_ZOOM_BONUS = 0.12; // up to 12% extra zoom-out at speed
   const MAX_SPEED_ZOOM = 180;    // px/s; beyond this, full speed bonus applies
   ```

2. In `GameClient.render` (where `r.cameraFor` is called), replace the hardcoded `1` zoom with:

   ```ts
   const baseZoom = this.humans.length > 1 ? BASE_ZOOM_2P : BASE_ZOOM_1P;
   const speed = v && v.alive ? Math.hypot(v.vel.x, v.vel.y) : 0;
   const zoom = baseZoom * (
     1 - Math.min(speed, MAX_SPEED_ZOOM) / MAX_SPEED_ZOOM * SPEED_ZOOM_BONUS
   );
   return r.cameraFor(pos, this.state.map, viewW, h, zoom);
   ```

3. Verify `GameRenderer.cameraFor` clamps correctly at sub-1 zoom levels. Current implementation computes:

   ```ts
   const halfW = viewW / 2 / zoom;
   const halfH = viewH / 2 / zoom;
   ```

   This should already handle clamping, but test edge cases at the map boundaries.

### Future ideas (not in this scope)
- Add a settings slider for zoom.
- Camera lookahead based on velocity.

---

## 2. ESC pause — "couldn't press esc to pause"

### Goal
Pressing `Esc` or `P` freezes the simulation. When paused, the game still renders and the pause menu is shown, but physics, weapons, and AI do not advance.

### Files
- `game/client/GameClient.ts`
- `game/client/input.ts`
- `game/client/hud.ts`

### Implementation

1. Add pause state to `GameClient`:

   ```ts
   private paused = false;

   setPaused(p: boolean): void {
     this.paused = p;
   }
   ```

2. In `GameClient.loop`, skip simulation steps while paused:

   ```ts
   if (!this.paused) {
     while (this.accumulator >= DT && steps < 5) {
       this.tick();
       this.accumulator -= DT;
       steps++;
     }
   }
   ```

3. Keep rendering and HUD updates running while paused.

4. Add `paused: boolean` to `HudState` in `game/client/hud.ts` and populate it in `GameClient.buildHud`.

5. In `game/client/input.ts`:
   - Add an `onPause` callback parameter to `InputManager`.
   - In the `keydown` handler, detect `Escape` and `KeyP` and call `onPause()`.
   - Make sure the handler does **not** call `preventDefault()` on `Escape` so the browser does not trap the user.
   - Keep `T` / `Digit0` as the sole command-menu toggle (same button opens and closes it).

6. From `GameClient`, pass the pause toggle:

   ```ts
   this.input = new InputManager(
     (pi) => { /* existing player input callback */ },
     () => this.audio.init(),
     () => this.setPaused(!this.paused),
   );
   ```

---

## 3. Pause menu overlay — "so we can quit the game"

### Goal
When paused, show a clean overlay with **Resume**, **Restart**, and **Quit to Main Menu**.

### Files
- `app/components/GameView.tsx`

### Implementation

1. Add state:

   ```ts
   const [paused, setPaused] = useState(false);
   const [pauseMenu, setPauseMenu] = useState(false);
   ```

2. Sync `paused` from the HUD callback:

   ```ts
   onHud: (hud) => {
     setHud(hud);
     setPaused(hud.paused);
   },
   ```

3. Handle ESC / P at the React level:

   ```ts
   useEffect(() => {
     const onKey = (e: KeyboardEvent) => {
       if (e.code === 'Escape' || e.code === 'KeyP') {
         const next = !pauseMenu;
         setPauseMenu(next);
         clientRef.current?.setPaused(next);
         // ESC always prioritizes pause menu, so close command menu if open
         setMenuFor(null);
       }
     };
     window.addEventListener('keydown', onKey);
     return () => window.removeEventListener('keydown', onKey);
   }, [pauseMenu]);
   ```

4. Render the pause overlay when `paused` is true:

   ```tsx
   {paused && (
     <div className="win-overlay">
       <div className="win-title" style={{ color: '#ffd24d' }}>PAUSED</div>
       <div className="win-buttons">
         <button
           className="big-btn"
           onClick={() => {
             setPauseMenu(false);
             clientRef.current?.setPaused(false);
           }}
         >
           RESUME
         </button>
         <button className="big-btn" onClick={onRestart}>
           RESTART
         </button>
         <button className="big-btn secondary" onClick={onExitToMenu}>
           QUIT TO MENU
         </button>
       </div>
     </div>
   )}
   ```

5. Reuse existing `.win-overlay` / `.big-btn` / `.secondary` classes. If `.secondary` does not exist, add minimal styles in `app/globals.css` or inline.

---

## 4. Off-screen indicators

### Goal
Draw arrows at the viewport edge pointing to important off-screen targets: enemies, teammates, and the cow.

### Files
- `app/components/GameView.tsx` (DOM overlay approach)

### Implementation

1. Create a new overlay component `<Indicators>` inside `GameView.tsx`.

2. Props:

   ```ts
   interface IndicatorsProps {
     human: HumanSlot;          // viewport owner
     vehicles: HudVehicle[];
     cows: HudCow[];
     camera: { x: number; y: number; zoom: number; w: number; h: number };
     map: { width: number; height: number };
   }
   ```

3. For each target not currently inside the viewport rectangle:
   - Compute vector from camera center to target.
   - Compute the on-screen edge intersection.
   - Clamp to viewport bounds minus a small margin.
   - Render an arrow `div` or SVG rotated toward the target.
   - Use team colors for vehicles; use a distinct icon/color for the cow.

4. Targets to indicate:
   - All enemy vehicles.
   - The cow if it is not being carried by the local human.
   - Optionally teammates (can be a thinner/transparent arrow).

5. Hide indicators for targets that are on-screen.

### Future ideas
- Use Pixi graphics instead of DOM overlay for smoother integration.
- Add distance labels next to arrows.

---

## 5. Minimap

### Goal
Add a small corner map showing the whole arena and positions of vehicles, cows, and viewport rectangles.

### Files
- `game/render/GameRenderer.ts`
- `app/components/GameView.tsx`

### Implementation

1. In `GameRenderer`, generate a minimap texture once when the map is set.

   ```ts
   private minimapTexture?: Texture;

   setMap(map: MapDef) {
     // ... existing ground map build ...
     this.minimapTexture = this.createMinimapTexture(map);
   }

   private createMinimapTexture(map: MapDef): Texture {
     const width = 200;
     const height = Math.round(width * (map.height / map.width));
     const renderTexture = RenderTexture.create({ width, height });
     // Render scaled-down ground layer into renderTexture
     // For simplicity, create a new Graphics object and draw colored rectangles per tile
     return renderTexture;
   }
   ```

2. Expose the minimap texture via `HudState` or a direct getter on `GameRenderer`.

3. In `GameView.tsx`, render the minimap:

   ```tsx
   <div className="minimap">
     <img src={minimapTextureUrl} alt="minimap" />
     {vehicles.map(v => (
       <div
         key={v.id}
         className="minimap-dot"
         style={{
           left: `${(v.x / mapWidth) * 100}%`,
           top: `${(v.y / mapHeight) * 100}%`,
           backgroundColor: v.color,
         }}
       />
     ))}
     {cows.map(c => (
       <div
         key={c.id}
         className="minimap-dot cow"
         style={{
           left: `${(c.x / mapWidth) * 100}%`,
           top: `${(c.y / mapHeight) * 100}%`,
         }}
       />
     ))}
   </div>
   ```

4. Add basic styles:

   ```css
   .minimap {
     position: absolute;
     bottom: 12px;
     right: 12px;
     width: 200px;
     aspect-ratio: var(--map-ratio);
     border: 2px solid rgba(255, 255, 255, 0.4);
     background: rgba(0, 0, 0, 0.3);
     overflow: hidden;
   }
   .minimap-dot {
     position: absolute;
     width: 6px;
     height: 6px;
     border-radius: 50%;
     transform: translate(-50%, -50%);
   }
   .minimap-dot.cow {
     background: white;
   }
   ```

### Future ideas
- Show viewport rectangles for each human.
- Make the minimap clickable to pan the camera in a spectator mode.

---

## Broader improvements (deferred)

These were identified but are **not** in the current scope:

- **Bot skill tuning** — `botSkill` is stored but unused; tie it to vision, aim accuracy, reaction time, and pathfinding.
- **Player taunts** — F5–F8 after a kill.
- **F12 boss key** — instantly hide the game.
- **Fullscreen toggle** — F11.
- **Map cycle / vote** — after each round.
- **Spawn spreading** — randomize spawn positions around bases.
- **Weapon cooldown / ammo UI** — clearer HUD.
- **Scoreboard on Tab** — live match stats.
- **Kill feed readability** — icons and better colors.
- **Key remapping UI**.
- **Audio volume / music toggle**.
- **More maps** — RecWar shipped 17.

---

## Testing checklist

Run after each batch:

1. `npm test` — all sim tests pass.
2. `npm run build` — no TypeScript errors.
3. `npm run dev` — menu loads.
4. Start a single-player match:
   - Camera shows more of the map.
   - Driving fast causes a slight additional zoom-out.
5. Press `Esc`:
   - Simulation pauses.
   - Pause menu appears.
   - If command menu was open, it closes.
6. Click **Resume**:
   - Menu closes.
   - Game continues from the same state.
7. Press `Esc` again → pause menu reopens.
8. Click **Quit to Main Menu** → returns to menu.
9. Start a two-player match:
   - Both viewports are zoomed out.
   - No black borders at map edges.
10. Verify off-screen indicators:
    - Drive a vehicle off-screen → arrow appears at viewport edge.
    - Cow off-screen → cow indicator appears.
11. Verify minimap:
    - Dots move as vehicles move.
    - Cow dot is visible and updates.

---

## Notes

- Do not change RecWar source; only read it for reference.
- Keep changes minimal and follow the existing TypeScript style.
- The `docs/` directory is for planning only; it does not affect the build.
