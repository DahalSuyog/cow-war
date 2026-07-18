import { AI_REPATH_TICKS, AI_THINK_TICKS, AI_VISION_RANGE, TICK_RATE } from '../core/constants';
import { findPath } from '../core/astar';
import { angleDelta, clamp, dist, norm, type Vec2 } from '../core/math';
import { VEHICLES } from '../data/vehicles';
import type { Command, Cow, Role, Vehicle } from '../types';
import { emptyCommand } from '../types';
import type { WorldState } from '../state';
import { guideToward } from './weapons';

/* ------------------------------------------------------------------ */
/* Bot AI — role-based brains producing the same Commands as humans.  */
/* Roles: freelance (hunt), retrieve (steal cow), defend (guard base) */
/* ------------------------------------------------------------------ */

export function makeBrain(role: Role): Vehicle['ai'] {
  return {
    role,
    orderedRole: null,
    targetVehicleId: -1,
    path: [],
    pathTick: -9999,
    repathAt: 0,
    thinkAt: 0,
    wanderTarget: null,
    stuckSince: 0,
    lastPos: { x: 0, y: 0 },
    engageUntil: 0,
  };
}

export function botCommand(state: WorldState, v: Vehicle): Command {
  const cmd = emptyCommand(v.playerId);
  const ai = v.ai!;
  if (!v.alive || state.phase !== 'playing') return cmd;

  const role = ai.orderedRole ?? ai.role;

  /* ------------------------- decide objective ------------------------ */
  if (state.tick >= ai.thinkAt) {
    ai.thinkAt = state.tick + AI_THINK_TICKS;
    think(state, v, role);
  }

  /* ------------------------- driving target -------------------------- */
  let driveTarget: Vec2 | null = null;

  const carrying = v.carryingCow >= 0;
  if (carrying) {
    // run home!
    driveTarget = state.teams[v.team].baseCenter;
  } else if (ai.targetVehicleId >= 0) {
    const target = state.vehicles.find((t) => t.id === ai.targetVehicleId);
    if (target && target.alive) driveTarget = target.pos;
  }

  if (!driveTarget) {
    if (!ai.wanderTarget || dist(v.pos, ai.wanderTarget) < 80 || state.rng.chance(0.002)) {
      ai.wanderTarget = randomPoint(state, v);
    }
    driveTarget = ai.wanderTarget;
  }

  /* ---------------------------- pathfinding -------------------------- */
  const far = dist(v.pos, driveTarget) > 220;
  if (far && state.tick >= ai.repathAt) {
    ai.repathAt = state.tick + AI_REPATH_TICKS;
    ai.path = findPath(state.map, v.pos, driveTarget, VEHICLES[v.kind].hover);
    ai.pathTick = state.tick;
  }
  if (!far) ai.path = [];

  let steerTarget = driveTarget;
  if (ai.path.length > 0) {
    // follow waypoints
    while (ai.path.length > 0 && dist(v.pos, ai.path[0]) < 46) ai.path.shift();
    if (ai.path.length > 0) steerTarget = ai.path[0];
  }

  /* ------------------------- drive controls -------------------------- */
  const wantAngle = Math.atan2(steerTarget.y - v.pos.y, steerTarget.x - v.pos.x);
  const dAngle = angleDelta(v.angle, wantAngle);
  cmd.steer = clamp(dAngle * 2.2, -1, 1);

  const distToTarget = dist(v.pos, steerTarget);
  const engaging = ai.targetVehicleId >= 0 && state.tick < ai.engageUntil;

  if (Math.abs(dAngle) > 2.2 && distToTarget < 200) {
    // target behind us — reverse out (unless wheeled: do a 3-point turn)
    cmd.throttle = VEHICLES[v.kind].wheeled ? 0.6 : -0.7;
  } else if (Math.abs(dAngle) > 1.4) {
    cmd.throttle = 0.35;
  } else {
    cmd.throttle = engaging && distToTarget < 260 ? 0.5 : 1;
  }

  // unstick: if barely moving while trying to move, jink
  if (state.tick % 30 === 0) {
    const moved = dist(v.pos, ai.lastPos);
    if (moved < 8 && Math.abs(cmd.throttle) > 0.3) {
      ai.stuckSince = state.tick;
      ai.path = [];
      ai.repathAt = state.tick; // force repath
      ai.wanderTarget = randomPoint(state, v);
    }
    ai.lastPos = { ...v.pos };
  }
  if (state.tick - ai.stuckSince < 45 && ai.stuckSince > 0) {
    cmd.throttle = -0.8;
    cmd.steer = -cmd.steer;
  }

  /* ------------------------------ combat ----------------------------- */
  const enemy = nearestVisibleEnemy(state, v);
  if (enemy) {
    // aim turret at predicted position
    const projSpeed = 500; // rough average for lead
    const tof = dist(v.pos, enemy.pos) / projSpeed;
    const aimPos = {
      x: enemy.pos.x + enemy.vel.x * tof,
      y: enemy.pos.y + enemy.vel.y * tof,
    };
    const want = Math.atan2(aimPos.y - v.pos.y, aimPos.x - v.pos.x);
    const dTurret = angleDelta(v.angle + v.turret, want);
    cmd.turret = clamp(dTurret * 3, -1, 1);

    // fire when roughly aimed and in range
    const d = dist(v.pos, enemy.pos);
    if (Math.abs(dTurret) < 0.15 && d < 640) {
      cmd.fire = true;
    }

    // pick weapon by range sometimes
    if (state.rng.chance(0.004)) {
      if (d > 500) v.weapon = 'railgun';
      else if (d > 260) v.weapon = state.rng.pick(['rockets', 'homing', 'machinegun'] as const);
      else v.weapon = state.rng.pick(['machinegun', 'rockets', 'cluster'] as const);
    }

    // drop a mine when fleeing close pursuers
    if (d < 150 && state.rng.chance(0.01)) cmd.mine = true;
  } else {
    // relax turret forward
    cmd.turret = clamp(angleDelta(v.angle + v.turret, v.angle) * 2, -1, 1);
  }

  // guided missile steering
  if (v.guidedProjId >= 0) {
    const proj = state.projectiles.find((p) => p.id === v.guidedProjId);
    if (proj && enemy) {
      cmd.guide = guideToward(proj, enemy.pos);
      cmd.fire = false; // don't refire while guiding
    }
  }

  return cmd;
}

/* ------------------------------ thinking --------------------------- */

function think(state: WorldState, v: Vehicle, role: Role): void {
  const ai = v.ai!;
  const myBase = state.teams[v.team].baseCenter;

  // highest priority: someone is carrying OUR cow — hunt them
  const thief = state.vehicles.find(
    (t) => t.alive && t.team !== v.team && t.carryingCow >= 0 && cowTeam(state, t.carryingCow) === v.team,
  );
  if (thief && role !== 'defend') {
    ai.targetVehicleId = thief.id;
    ai.engageUntil = state.tick + TICK_RATE * 2;
    return;
  }
  if (thief && role === 'defend') {
    ai.targetVehicleId = thief.id;
    ai.engageUntil = state.tick + TICK_RATE * 2;
    return;
  }

  // carriers: teammates carrying enemy cow — escort them
  if (v.carryingCow >= 0) {
    ai.targetVehicleId = -1;
    return;
  }

  switch (role) {
    case 'retrieve': {
      // find a stealable enemy cow
      const cow = bestCowToSteal(state, v);
      if (cow) {
        ai.wanderTarget = { ...cow.pos };
        ai.targetVehicleId = -1;
      }
      break;
    }
    case 'defend': {
      // hover near own base; engage anyone close to it
      const intruder = nearestEnemyTo(state, myBase, 720, v.team);
      if (intruder) {
        ai.targetVehicleId = intruder.id;
        ai.engageUntil = state.tick + TICK_RATE * 2;
      } else {
        ai.targetVehicleId = -1;
        if (!ai.wanderTarget || dist(ai.wanderTarget, myBase) > 260) {
          ai.wanderTarget = {
            x: myBase.x + state.rng.range(-180, 180),
            y: myBase.y + state.rng.range(-180, 180),
          };
        }
      }
      break;
    }
    case 'freelance': {
      const enemy = nearestEnemyTo(state, v.pos, AI_VISION_RANGE * 1.6, v.team);
      if (enemy) {
        ai.targetVehicleId = enemy.id;
        ai.engageUntil = state.tick + TICK_RATE * 2;
      } else {
        ai.targetVehicleId = -1;
        // drift toward enemy cow areas — pressure the objective
        if (!ai.wanderTarget || state.rng.chance(0.01)) {
          const cow = bestCowToSteal(state, v);
          if (cow && state.rng.chance(0.5)) ai.wanderTarget = { ...cow.pos };
        }
      }
      break;
    }
  }
}

function cowTeam(state: WorldState, cowId: number): number {
  return state.cows.find((c) => c.id === cowId)?.team ?? -1;
}

function bestCowToSteal(state: WorldState, v: Vehicle): Cow | undefined {
  let best: Cow | undefined;
  let bestD = Infinity;
  for (const c of state.cows) {
    if (c.team === v.team) continue;
    if (c.state === 'carried') continue;
    const d = dist(v.pos, c.pos);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

function nearestEnemyTo(
  state: WorldState,
  pos: Vec2,
  maxDist: number,
  myTeam: number,
): Vehicle | undefined {
  let best: Vehicle | undefined;
  let bestD = maxDist;
  for (const t of state.vehicles) {
    if (!t.alive || t.team === myTeam) continue;
    const d = dist(pos, t.pos);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}

function nearestVisibleEnemy(state: WorldState, v: Vehicle): Vehicle | undefined {
  return nearestEnemyTo(state, v.pos, AI_VISION_RANGE, v.team);
}

function randomPoint(state: WorldState, v: Vehicle): Vec2 {
  for (let i = 0; i < 10; i++) {
    const p = {
      x: state.rng.range(80, state.map.widthPx - 80),
      y: state.rng.range(80, state.map.heightPx - 80),
    };
    const t = state.map.tiles[Math.floor(p.y / 64) * state.map.w + Math.floor(p.x / 64)];
    if (t && t !== 'bunker' && t !== 'rock' && t !== 'water') return p;
  }
  return { ...state.teams[v.team].baseCenter };
}
