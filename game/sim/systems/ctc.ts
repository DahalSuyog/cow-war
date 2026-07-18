import {
  COW_DROP_DELAY_TICKS,
  COW_IDLE_WANDER_RADIUS,
  COW_PICKUP_RADIUS,
  COW_WALK_SPEED,
  TICK_RATE,
} from '../core/constants';
import { clamp, dist, norm } from '../core/math';
import { VEHICLES } from '../data/vehicles';
import { nextId, onBase, terrainAtPos, type WorldState } from '../state';
import type { Cow, TeamState, Vehicle } from '../types';

/* ------------------------------------------------------------------ */
/* Capture The Cow — the signature mode. Cows are invulnerable, walk, */
/* can be stolen, dropped and returned.                               */
/* ------------------------------------------------------------------ */

export function createCows(state: WorldState): Cow[] {
  return state.teams.map((t) => ({
    id: nextId(state),
    team: t.id,
    state: 'atBase',
    pos: { ...t.baseCenter },
    carrierId: -1,
    droppedAt: 0,
    wanderTarget: { ...t.baseCenter },
    angle: state.rng.range(0, Math.PI * 2),
  }));
}

export function stepCows(state: WorldState, dt: number): void {
  for (const cow of state.cows) {
    switch (cow.state) {
      case 'atBase':
        wander(state, cow, dt, state.teams[cow.team].baseCenter);
        break;
      case 'carried': {
        const carrier = state.vehicles.find((v) => v.id === cow.carrierId);
        if (!carrier || !carrier.alive) {
          dropCow(state, cow);
          break;
        }
        // cow rides on the vehicle
        cow.pos.x = carrier.pos.x;
        cow.pos.y = carrier.pos.y;
        cow.angle = carrier.angle;
        // capture check: carrier on own base
        if (onBase(state, carrier.pos, carrier.team)) {
          capture(state, cow, carrier);
        }
        break;
      }
      case 'dropped': {
        if (state.tick - cow.droppedAt >= COW_DROP_DELAY_TICKS) {
          cow.state = 'returning';
        }
        break;
      }
      case 'returning': {
        const home = state.teams[cow.team].baseCenter;
        const d = dist(cow.pos, home);
        if (d < 20) {
          returnCow(state, cow, -1);
          break;
        }
        const dir = norm({ x: home.x - cow.pos.x, y: home.y - cow.pos.y });
        const terr = terrainAtPos(state.map, cow.pos);
        const speed = COW_WALK_SPEED * (terr.solid ? 1 : clamp(terr.accelMul, 0.5, 1.2));
        const nx = cow.pos.x + dir.x * speed * dt;
        const ny = cow.pos.y + dir.y * speed * dt;
        // cows don't walk through walls — slide along
        if (!terrainAtPos(state.map, { x: nx, y: cow.pos.y }).solid) cow.pos.x = nx;
        if (!terrainAtPos(state.map, { x: cow.pos.x, y: ny }).solid) cow.pos.y = ny;
        cow.angle = Math.atan2(dir.y, dir.x);
        break;
      }
    }
    if (cow.state !== 'carried') {
      checkPickup(state, cow);
    }
  }
}

/** Grazing — cows amble around a point. */
function wander(state: WorldState, cow: Cow, dt: number, anchor: { x: number; y: number }): void {
  if (state.rng.chance(0.005)) {
    cow.wanderTarget = {
      x: anchor.x + state.rng.range(-COW_IDLE_WANDER_RADIUS, COW_IDLE_WANDER_RADIUS),
      y: anchor.y + state.rng.range(-COW_IDLE_WANDER_RADIUS, COW_IDLE_WANDER_RADIUS),
    };
  }
  const d = dist(cow.pos, cow.wanderTarget);
  if (d > 6) {
    const dir = norm({ x: cow.wanderTarget.x - cow.pos.x, y: cow.wanderTarget.y - cow.pos.y });
    const speed = COW_WALK_SPEED * 0.35;
    const nx = cow.pos.x + dir.x * speed * dt;
    const ny = cow.pos.y + dir.y * speed * dt;
    if (!terrainAtPos(state.map, { x: nx, y: ny }).solid) {
      cow.pos.x = nx;
      cow.pos.y = ny;
    }
    cow.angle = Math.atan2(dir.y, dir.x);
  }
}

function checkPickup(state: WorldState, cow: Cow): void {
  for (const v of state.vehicles) {
    if (!v.alive) continue;
    const d = dist(v.pos, cow.pos);
    if (d > COW_PICKUP_RADIUS + VEHICLES[v.kind].radius) continue;

    if (v.team !== cow.team) {
      // STEAL!
      cow.state = 'carried';
      cow.carrierId = v.id;
      v.carryingCow = cow.id;
      state.events.push({ t: 'cowStolen', cowId: cow.id, byId: v.id, cowTeam: cow.team });
    } else if (cow.state === 'dropped' || cow.state === 'returning') {
      // friendly touch sends the cow home
      returnCow(state, cow, v.id);
    }
    return;
  }
}

export function dropCowIfCarried(state: WorldState, v: Vehicle): void {
  if (v.carryingCow < 0) return;
  const cow = state.cows.find((c) => c.id === v.carryingCow);
  v.carryingCow = -1;
  if (cow) dropCow(state, cow);
}

function dropCow(state: WorldState, cow: Cow): void {
  const carrier = state.vehicles.find((v) => v.id === cow.carrierId);
  if (carrier) carrier.carryingCow = -1;
  cow.state = 'dropped';
  cow.carrierId = -1;
  cow.droppedAt = state.tick;
  cow.wanderTarget = { ...cow.pos };
  state.events.push({ t: 'cowDropped', cowId: cow.id, pos: { ...cow.pos }, cowTeam: cow.team });
}

function returnCow(state: WorldState, cow: Cow, byId: number): void {
  cow.state = 'atBase';
  cow.carrierId = -1;
  cow.pos = { ...state.teams[cow.team].baseCenter };
  cow.wanderTarget = { ...cow.pos };
  state.events.push({ t: 'cowReturned', cowId: cow.id, cowTeam: cow.team, byId });
}

function capture(state: WorldState, cow: Cow, carrier: Vehicle): void {
  const team: TeamState = state.teams[carrier.team];
  team.captures++;
  carrier.captures++;
  carrier.carryingCow = -1;

  // capturer heals — small reward
  carrier.hp = Math.min(carrier.maxHp, carrier.hp + carrier.maxHp * 0.35);

  state.events.push({ t: 'capture', team: team.id, byId: carrier.id, captures: team.captures });

  // cow trots back to its own base
  returnCow(state, cow, -1);

  // win check
  if (team.captures >= state.config.cowLimit) {
    endMatch(state, team.id);
  }
}

export function endMatch(state: WorldState, winner: number | null): void {
  if (state.phase === 'over') return;
  state.phase = 'over';
  state.winner = winner;
  state.events.push({ t: 'gameOver', winner });
}

/** Time-limit expiry — most captures wins, tie → most kills, then draw. */
export function decideByTime(state: WorldState): void {
  let best: number | null = null;
  let bestScore = -1;
  let tie = false;
  for (const t of state.teams) {
    const score = t.captures * 10000 + t.kills;
    if (score > bestScore) {
      bestScore = score;
      best = t.id;
      tie = false;
    } else if (score === bestScore) {
      tie = true;
    }
  }
  endMatch(state, tie ? null : best);
}
