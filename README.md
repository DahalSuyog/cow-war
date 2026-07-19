# Cow War

A browser-native remake of **RecWar (Recreational Warfare, 2002)** — focused on its signature **Capture The Cow** mode.

Drive a vehicle, rotate your turret, steal the enemy's invulnerable walking cow, and bring it back to your base. First team to the cow limit wins.

## Play it

```bash
npm install
npm run dev
# open http://localhost:3000
```

Or build for production / Vercel:

```bash
npm run build
npm start
```

## Tech stack

- **Next.js 15 + React + TypeScript**
- **PixiJS v8** (WebGL2) for rendering — procedural 2.5D sprites, shadows, particles, glow
- **Pure deterministic simulation** in TypeScript, separate from rendering — designed so it can move to a server later for online multiplayer
- **Web Audio API** synthesized sound — no audio assets

## Features

- 3 vehicles with distinct physics:
  - **Tank** — tracked, turns in place, full turret
  - **Hummer** — car physics, can't turn while stationary
  - **Hovercraft** — drifts, floats over water, turret blocked by rear fans
- 8 weapons + self-destruct: machine gun, rockets, homing missile, guided missile, cluster bomb, railgun, BFG, mines
- Capture The Cow rules: steal, carry, drop, walk home, friendly return, captures
- 2–4 teams, configurable bot count per team
- Squad commands: order bot teammates to **Defend**, **Retrieve**, or go **Freelance**
- 3 maps: Arena, Castle Isles (4 teams), Ice Rink
- Single player vs bots **and** local 2-player splitscreen
- Kill streaks, taunts, win scoreboard
- Deterministic, seeded simulation with full unit tests

## Controls

**Player 1**
- Arrows — drive
- Right Ctrl — fire
- Right Shift — next weapon
- Enter — drop mine
- `,` / `.` — rotate turret
- `\` — self-destruct
- Backspace — horn
- `0` — squad orders menu
- `1`–`7` — direct weapon select (single-player only)

**Player 2**
- E / D — throttle / brake
- S / F — steer
- Z — fire
- A — next weapon
- X — mine
- W / R — turret
- C — self-destruct
- Q — horn
- T — squad orders menu

Global: **M** — mute sound

## Project structure

```
app/                 # Next.js pages & React UI
  components/
    Menu.tsx         # Match setup
    GameView.tsx     # Canvas mount + HUD overlays
game/
  sim/               # Pure game simulation (no DOM/Pixi)
    core/            # math, seeded RNG, A*, constants
    data/            # vehicles, weapons, terrain, maps
    systems/         # physics, weapons, combat, CTC, AI
    world.ts         # createWorld / stepWorld
  render/            # Pixi renderer + effects
  client/            # Input, audio, GameClient loop
```

## Tests

```bash
npm test          # unit tests for the sim
npm run typecheck # TypeScript
npm run build     # production build
```

## License / credit

Inspired by **Recreational Warfare** by Willem Janssen (2002). The original sprites, sounds, and name belong to its creator; this is an independent fan-made engine recreation for modern browsers.
