import { DT, TICK_RATE } from './core/constants';
import { RNG } from './core/rng';
import { getMap } from './data/maps';
import { VEHICLES } from './data/vehicles';
import type { Command, MatchConfig, Vehicle } from './types';
import { nextId, type WorldState } from './state';
import { makeBrain, botCommand } from './systems/ai';
import { respawnVehicle } from './systems/combat';
import { createCows, decideByTime, stepCows } from './systems/ctc';
import { collideVehicles, moveVehicle, rotateTurret } from './systems/physics';
import {
  handleWeaponInput,
  stepMines,
  stepProjectiles,
  stepSelfDestruct,
} from './systems/weapons';

export const TEAM_COLORS = [0x4da6ff, 0xff5a5a, 0x6ddf6d, 0xffd24d];
export const TEAM_NAMES = ['Blue', 'Red', 'Green', 'Gold'];

export function createWorld(config: MatchConfig): WorldState {
  const map = getMap(config.mapId);
  const rng = new RNG(config.seed);

  const state: WorldState = {
    tick: 0,
    rng,
    map,
    config,
    phase: 'countdown',
    countdownUntil: TICK_RATE * 3,
    endsAt: config.timeLimitSec > 0 ? TICK_RATE * (3 + config.timeLimitSec) : 0,
    winner: null,
    vehicles: [],
    projectiles: [],
    mines: [],
    cows: [],
    wrecks: [],
    teams: [],
    events: [],
    nextEntityId: 1,
  };

  // teams from the map's bases
  for (const base of map.bases) {
    state.teams.push({
      id: base.team,
      color: TEAM_COLORS[base.team],
      name: TEAM_NAMES[base.team],
      captures: 0,
      kills: 0,
      baseTiles: base.tiles,
      baseCenter: base.center,
    });
  }

  // vehicles for each player slot
  for (const slot of config.players) {
    const def = VEHICLES[slot.vehicleKind];
    const maxHp = Math.round(def.armor * config.armorMul);
    const v: Vehicle = {
      id: nextId(state),
      playerId: slot.id,
      name: slot.name,
      isBot: slot.isBot,
      team: slot.team,
      kind: slot.vehicleKind,
      pos: { x: 0, y: 0 },
      vel: { x: 0, y: 0 },
      angle: 0,
      turret: 0,
      hp: maxHp,
      maxHp,
      alive: false,
      respawnAt: 0,
      weapon: 'machinegun',
      cooldownUntil: 0,
      selfDestructAt: -1,
      minesActive: 0,
      carryingCow: -1,
      guidedProjId: -1,
      bfgOrbId: -1,
      kills: 0,
      deaths: 0,
      captures: 0,
      streakCount: 0,
      lastKillTick: -99999,
      hornAt: -99999,
      ai: slot.isBot ? makeBrain(defaultBotRole(state, slot.id, slot.team)) : undefined,
    };
    respawnVehicle(state, v); // places at a spawn and sets alive
    state.vehicles.push(v);
  }

  // bots that died-and-respawned before start shouldn't exist; reset respawn bookkeeping
  for (const v of state.vehicles) {
    v.respawnAt = 0;
  }

  // one cow per team, grazing at its base
  state.cows = createCows(state);

  // clear spawn events from setup
  state.events = [];
  return state;
}

/** Default squad composition: first bot defends, second retrieves, rest freelance. */
function defaultBotRole(state: WorldState, slotId: number, team: number): 'freelance' | 'retrieve' | 'defend' {
  const teamBots = state.vehicles.filter((v) => v.team === team && v.isBot).length;
  if (teamBots === 0) return 'defend';
  if (teamBots === 1) return 'retrieve';
  return 'freelance';
}

/**
 * Advance the simulation one fixed tick.
 * `humanCommands` — commands for human-controlled player slots; bots produce
 * their own internally so the whole world steps from Commands only.
 */
export function stepWorld(state: WorldState, humanCommands: Command[]): void {
  state.tick++;
  state.events = [];

  const dt = DT;
  const commands = new Map<number, Command>();

  if (state.phase === 'countdown' && state.tick >= state.countdownUntil) {
    state.phase = 'playing';
  }
  if (state.phase === 'playing' && state.endsAt > 0 && state.tick >= state.endsAt) {
    decideByTime(state);
  }

  for (const c of humanCommands) commands.set(c.playerId, c);

  // bots think in Commands, exactly like humans
  for (const v of state.vehicles) {
    if (!v.isBot) continue;
    commands.set(v.playerId, botCommand(state, v));
  }

  // apply squad orders
  for (const c of commands.values()) {
    if (c.order) {
      const bot = state.vehicles.find((v) => v.id === c.order!.botVehicleId && v.isBot);
      if (bot && bot.ai && bot.team === state.vehicles.find((x) => x.playerId === c.playerId)?.team) {
        bot.ai.orderedRole = c.order.role;
        bot.ai.targetVehicleId = -1;
        bot.ai.wanderTarget = null;
        state.events.push({ t: 'order', botVehicleId: bot.id, role: c.order.role });
      }
    }
  }

  const playing = state.phase === 'playing';

  for (const v of state.vehicles) {
    const cmd = commands.get(v.playerId);
    if (!v.alive) {
      if (playing && state.tick >= v.respawnAt) respawnVehicle(state, v);
      continue;
    }
    if (!playing) continue;
    if (!cmd) continue;

    if (cmd.horn && state.tick - v.hornAt > TICK_RATE) {
      v.hornAt = state.tick;
      state.events.push({ t: 'horn', vehicleId: v.id });
    }

    moveVehicle(state, v, cmd, dt);
    rotateTurret(v, cmd.turret, dt);
    handleWeaponInput(state, v, cmd);
  }

  if (playing) {
    collideVehicles(state);
    stepProjectiles(state, commands, dt);
    stepMines(state);
    stepSelfDestruct(state);
    stepCows(state, dt);

    // wrecks fade
    for (let i = state.wrecks.length - 1; i >= 0; i--) {
      if (state.tick >= state.wrecks[i].fadeAt) state.wrecks.splice(i, 1);
    }
  }
}

/** Drain events after a step (render/audio/HUD consume them). */
export function drainEvents(state: WorldState): WorldState['events'] {
  const ev = state.events;
  state.events = [];
  return ev;
}
