import {
  RESPAWN_TICKS,
  STREAK_NAMES,
  STREAK_WINDOW_TICKS,
  TAUNTS,
} from '../core/constants';
import { fromAngle, type Vec2 } from '../core/math';
import { VEHICLES } from '../data/vehicles';
import { findVehicle, nextId, type WorldState } from '../state';
import type { Vehicle } from '../types';
import { dropCowIfCarried } from './ctc';

export function damageVehicle(
  state: WorldState,
  v: Vehicle,
  amount: number,
  killerId: number,
): void {
  if (!v.alive || state.phase !== 'playing') return;
  v.hp -= amount;
  if (v.hp <= 0) killVehicle(state, v, killerId);
}

export function killVehicle(
  state: WorldState,
  v: Vehicle,
  killerId: number,
): void {
  if (!v.alive) return;
  v.alive = false;
  v.hp = 0;
  v.deaths++;
  v.respawnAt = state.tick + RESPAWN_TICKS;
  v.selfDestructAt = -1;
  v.guidedProjId = -1;
  v.bfgOrbId = -1;

  const suicide = killerId === v.id || killerId < 0;
  const killer = killerId >= 0 ? findVehicle(state, killerId) : undefined;

  dropCowIfCarried(state, v);

  // wreck
  state.wrecks.push({
    id: nextId(state),
    kind: v.kind,
    team: v.team,
    pos: { ...v.pos },
    angle: v.angle,
    fadeAt: state.tick + 60 * 20,
  });

  // release this vehicle's mines back to its pool over time (they stay live)
  state.events.push({
    t: 'death',
    vehicleId: v.id,
    killerId: killer ? killer.id : -1,
    pos: { ...v.pos },
    suicide: suicide || !killer || killer.team === v.team,
  });
  state.events.push({ t: 'explosion', pos: { ...v.pos }, radius: 90, big: true });

  // scoring + streaks (only enemy kills count)
  if (killer && killer.team !== v.team && killer.id !== v.id) {
    killer.kills++;
    state.teams[killer.team].kills++;
    if (state.tick - killer.lastKillTick <= STREAK_WINDOW_TICKS) {
      killer.streakCount++;
    } else {
      killer.streakCount = 1;
    }
    killer.lastKillTick = state.tick;
    if (killer.streakCount >= 2) {
      const level = Math.min(killer.streakCount, STREAK_NAMES.length - 1);
      state.events.push({ t: 'streak', vehicleId: killer.id, level });
    }
    // bots taunt sometimes (30% like the original default)
    if (killer.isBot && state.rng.chance(0.3)) {
      state.events.push({
        t: 'taunt',
        fromId: killer.id,
        toId: v.id,
        text: state.rng.pick(TAUNTS),
      });
    }
  }
}

export function respawnVehicle(state: WorldState, v: Vehicle): void {
  const def = VEHICLES[v.kind];
  const spawn = pickSpawn(state, v.team);
  v.pos = { ...spawn };
  v.vel = { x: 0, y: 0 };
  // face the map centre
  v.angle = Math.atan2(state.map.heightPx / 2 - v.pos.y, state.map.widthPx / 2 - v.pos.x);
  v.turret = 0;
  v.hp = v.maxHp;
  v.alive = true;
  v.streakCount = 0;
  v.carryingCow = -1;
  state.events.push({ t: 'respawn', vehicleId: v.id, pos: { ...v.pos } });
}

export function pickSpawn(state: WorldState, team: number): Vec2 {
  const map = state.map;
  let candidates = map.spawns.length > 0 ? map.spawns : map.bases.flatMap((b) => b.tiles);
  // strongly prefer spawn pads near our own base
  const ownBase = state.teams[team]?.baseCenter;
  if (ownBase) {
    const nearOwn = candidates.filter(
      (c) => Math.hypot(c.x - ownBase.x, c.y - ownBase.y) < 64 * 7,
    );
    if (nearOwn.length > 0) candidates = nearOwn;
  }
  // prefer spawns far from enemies
  let best: Vec2 | null = null;
  let bestScore = -1;
  for (let i = 0; i < 8; i++) {
    const c = state.rng.pick(candidates);
    let nearest = Infinity;
    for (const v of state.vehicles) {
      if (!v.alive || v.team === team) continue;
      const d = Math.hypot(v.pos.x - c.x, v.pos.y - c.y);
      if (d < nearest) nearest = d;
    }
    const score = nearest + state.rng.range(0, 200);
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best ?? { x: map.widthPx / 2, y: map.heightPx / 2 };
}

/** Radial blast — harms everyone in range (including the shooter), scaled by distance. */
export function splashDamage(
  state: WorldState,
  pos: Vec2,
  radius: number,
  maxDamage: number,
  ownerId: number,
): void {
  for (const v of state.vehicles) {
    if (!v.alive) continue;
    const d = Math.hypot(v.pos.x - pos.x, v.pos.y - pos.y);
    const rr = radius + VEHICLES[v.kind].radius;
    if (d > rr) continue;
    const falloff = 1 - (d / rr) * 0.7; // 100%..30%
    damageVehicle(state, v, maxDamage * falloff, ownerId);
  }
}

export function explode(
  state: WorldState,
  pos: Vec2,
  radius: number,
  damage: number,
  ownerId: number,
  big = false,
): void {
  splashDamage(state, pos, radius, damage, ownerId);
  state.events.push({ t: 'explosion', pos: { ...pos }, radius, big });
}

export function knockback(v: Vehicle, angle: number, force: number): void {
  const k = fromAngle(angle, force);
  v.vel.x += k.x;
  v.vel.y += k.y;
}
