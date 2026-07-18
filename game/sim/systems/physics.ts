import { TILE } from '../core/constants';
import { clamp, damp, dot, fromAngle, perp, type Vec2 } from '../core/math';
import { HOVER_TERRAIN, TERRAIN } from '../data/terrain';
import { VEHICLES } from '../data/vehicles';
import { terrainAtPos, terrainAtTile, type WorldState } from '../state';
import type { Command, Vehicle } from '../types';

/**
 * Vehicle movement — three distinct handling models faithful to the original:
 *  - Tank (tracked): turns in place, steering inverts in reverse
 *  - Hummer (wheeled): car physics, needs motion to steer, natural reverse steering
 *  - Hovercraft: low-grip drift, floats over water, sluggish turn
 */
export function moveVehicle(state: WorldState, v: Vehicle, cmd: Command, dt: number): void {
  const def = VEHICLES[v.kind];
  const terr = terrainAtPos(state.map, v.pos);

  let accelMul = terr.accelMul;
  let dragRate = terr.drag;
  let gripRate = terr.grip;
  if (def.hover) {
    const h = HOVER_TERRAIN[terr.id];
    if (h) {
      accelMul = h.accelMul;
      dragRate = h.drag;
      gripRate = h.grip;
    }
  }

  const throttle = clamp(cmd.throttle, -1, 1);
  const steer = clamp(cmd.steer, -1, 1);
  const fwd = fromAngle(v.angle);
  const forwardSpeed = dot(v.vel, fwd);

  // --- body rotation ---
  if (def.wheeled) {
    // a car can't steer while standing still; steering follows direction of travel
    const speedFactor = clamp(Math.abs(forwardSpeed) / 45, 0, 1);
    const dir = forwardSpeed >= 0 ? 1 : -1;
    v.angle += steer * def.turnRate * dt * speedFactor * dir;
  } else if (def.tracked) {
    // tracks steer regardless of motion; reversed when backing up
    const dir = throttle < -0.05 ? -1 : 1;
    v.angle += steer * def.turnRate * dt * dir;
  } else {
    // hovercraft: fans give sluggish authority, no reverse flip
    v.angle += steer * def.turnRate * dt * 0.9;
  }

  // --- engine ---
  const engine = throttle * def.accel * accelMul;
  v.vel.x += fwd.x * engine * dt;
  v.vel.y += fwd.y * engine * dt;

  // --- grip: kill lateral velocity (low grip = drifting) ---
  const side = perp(fwd);
  const lateral = dot(v.vel, side) * damp(gripRate, dt);
  const longitudinal = dot(v.vel, fwd) * damp(dragRate * 0.4, dt);
  v.vel.x = fwd.x * longitudinal + side.x * lateral;
  v.vel.y = fwd.y * longitudinal + side.y * lateral;

  // --- global drag ---
  const d = damp(dragRate, dt);
  v.vel.x *= d;
  v.vel.y *= d;

  // --- speed clamp (soft) ---
  const maxFwd = def.maxSpeed * accelMul;
  const maxRev = def.reverseSpeed;
  const spd = Math.hypot(v.vel.x, v.vel.y);
  const limit = forwardSpeed >= 0 ? maxFwd : Math.max(maxRev, maxFwd * 0.6);
  if (spd > limit) {
    const over = damp(8, dt);
    v.vel.x *= 1 + (limit / spd - 1) * (1 - over);
    v.vel.y *= 1 + (limit / spd - 1) * (1 - over);
  }

  // --- integrate ---
  v.pos.x += v.vel.x * dt;
  v.pos.y += v.vel.y * dt;

  // --- collisions ---
  collideWithTiles(state, v);
  keepInBounds(state, v);
}

/** Circle vs solid tile grid: push out + kill inward velocity. */
function collideWithTiles(state: WorldState, v: Vehicle): void {
  const r = VEHICLES[v.kind].radius;
  const minTx = Math.floor((v.pos.x - r) / TILE);
  const maxTx = Math.floor((v.pos.x + r) / TILE);
  const minTy = Math.floor((v.pos.y - r) / TILE);
  const maxTy = Math.floor((v.pos.y + r) / TILE);

  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (!terrainAtTile(state.map, tx, ty).solid) continue;
      // closest point on tile AABB to circle centre
      const cx = clamp(v.pos.x, tx * TILE, tx * TILE + TILE);
      const cy = clamp(v.pos.y, ty * TILE, ty * TILE + TILE);
      let dx = v.pos.x - cx;
      let dy = v.pos.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r * r) continue;

      let dist = Math.sqrt(d2);
      if (dist < 1e-6) {
        // centre inside the tile: push out along smallest axis
        const left = v.pos.x - tx * TILE;
        const right = tx * TILE + TILE - v.pos.x;
        const top = v.pos.y - ty * TILE;
        const bottom = ty * TILE + TILE - v.pos.y;
        const m = Math.min(left, right, top, bottom);
        if (m === left) { dx = -1; dy = 0; dist = left; }
        else if (m === right) { dx = 1; dy = 0; dist = right; }
        else if (m === top) { dx = 0; dy = -1; dist = top; }
        else { dx = 0; dy = 1; dist = bottom; }
        v.pos.x += dx * (r + 1);
        v.pos.y += dy * (r + 1);
        continue;
      }
      const nx = dx / dist;
      const ny = dy / dist;
      const push = r - dist;
      v.pos.x += nx * push;
      v.pos.y += ny * push;
      // remove velocity into the wall
      const vn = v.vel.x * nx + v.vel.y * ny;
      if (vn < 0) {
        v.vel.x -= vn * nx;
        v.vel.y -= vn * ny;
      }
    }
  }
}

function keepInBounds(state: WorldState, v: Vehicle): void {
  const r = VEHICLES[v.kind].radius;
  v.pos.x = clamp(v.pos.x, r, state.map.widthPx - r);
  v.pos.y = clamp(v.pos.y, r, state.map.heightPx - r);
}

/** Circle-circle separation between vehicles. */
export function collideVehicles(state: WorldState): void {
  const vs = state.vehicles;
  for (let i = 0; i < vs.length; i++) {
    const a = vs[i];
    if (!a.alive) continue;
    const ra = VEHICLES[a.kind].radius;
    for (let j = i + 1; j < vs.length; j++) {
      const b = vs[j];
      if (!b.alive) continue;
      const rb = VEHICLES[b.kind].radius;
      const dx = b.pos.x - a.pos.x;
      const dy = b.pos.y - a.pos.y;
      const minD = ra + rb;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD || d2 < 1e-9) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const overlap = (minD - d) / 2;
      a.pos.x -= nx * overlap;
      a.pos.y -= ny * overlap;
      b.pos.x += nx * overlap;
      b.pos.y += ny * overlap;
      // small momentum exchange
      const push = 30;
      a.vel.x -= nx * push * 0.016;
      a.vel.y -= ny * push * 0.016;
      b.vel.x += nx * push * 0.016;
      b.vel.y += ny * push * 0.016;
    }
  }
}

/** Turret rotation with arc limits (hovercraft fans block the rear). */
export function rotateTurret(v: Vehicle, input: number, dt: number): void {
  const def = VEHICLES[v.kind];
  v.turret += clamp(input, -1, 1) * def.turretRate * dt;
  if (def.turretArc >= Math.PI * 2) {
    // full arc — wrap to (-PI, PI]
    v.turret = ((v.turret + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  } else {
    const half = def.turretArc / 2;
    v.turret = clamp(v.turret, -half, half);
  }
}

export function turretWorldAngle(v: Vehicle): number {
  return v.angle + v.turret;
}

export function muzzlePos(v: Vehicle): Vec2 {
  const a = turretWorldAngle(v);
  const r = VEHICLES[v.kind].radius + 10;
  return { x: v.pos.x + Math.cos(a) * r, y: v.pos.y + Math.sin(a) * r };
}
