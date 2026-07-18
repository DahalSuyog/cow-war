import {
  MAX_MINES_PER_PLAYER,
  MINE_ARM_TICKS,
  MINE_LIFE_TICKS,
  SELF_DESTRUCT_TICKS,
  TICK_RATE,
} from '../core/constants';
import { angleDelta, dist, fromAngle, wrapAngle, type Vec2 } from '../core/math';
import { TILE } from '../core/constants';
import { VEHICLES } from '../data/vehicles';
import { WEAPON_ORDER, WEAPONS } from '../data/weapons';
import { findVehicle, nextId, posIsSolid, type WorldState } from '../state';
import type { Command, Projectile, Vehicle, WeaponId } from '../types';
import { damageVehicle, explode, killVehicle, knockback } from './combat';
import { muzzlePos, turretWorldAngle } from './physics';

/* ------------------------------ firing ----------------------------- */

export function handleWeaponInput(state: WorldState, v: Vehicle, cmd: Command): void {
  if (!v.alive) return;

  // weapon switching
  if (cmd.weaponSlot && cmd.weaponSlot !== 'mine') {
    v.weapon = cmd.weaponSlot;
  } else if (cmd.weaponNext) {
    const usable: WeaponId[] = WEAPON_ORDER.filter((w) => w !== 'mine');
    const i = usable.indexOf(v.weapon);
    v.weapon = usable[(i + 1) % usable.length];
  }

  // self destruct
  if (cmd.selfDestruct && v.selfDestructAt < 0) {
    v.selfDestructAt = state.tick + SELF_DESTRUCT_TICKS;
    state.events.push({ t: 'selfDestruct', vehicleId: v.id });
  }

  // mine drop (separate key, like the original)
  if (cmd.mine) {
    dropMine(state, v);
  }

  // fire
  if (cmd.fire && state.tick >= v.cooldownUntil) {
    fireWeapon(state, v);
  }
}

function fireWeapon(state: WorldState, v: Vehicle): void {
  const def = WEAPONS[v.weapon];

  // BFG second press detonates the orb
  if (v.weapon === 'bfg' && v.bfgOrbId >= 0) {
    const orb = state.projectiles.find((p) => p.id === v.bfgOrbId);
    if (orb) {
      orb.life = 0;
      detonateBfg(state, orb);
      v.bfgOrbId = -1;
      v.cooldownUntil = state.tick + def.cooldown * TICK_RATE;
      return;
    }
    v.bfgOrbId = -1;
  }

  // guided missile: only one controlled at a time
  if (v.weapon === 'guided' && v.guidedProjId >= 0) return;

  const angle = turretWorldAngle(v);
  const muzzle = muzzlePos(v);

  if (def.projectileSpeed <= 0) {
    // hitscan (railgun)
    fireRailgun(state, v, muzzle, angle);
  } else {
    const spread = def.spread > 0 ? state.rng.range(-def.spread, def.spread) : 0;
    const a = angle + spread;
    const proj: Projectile = {
      id: nextId(state),
      ownerId: v.id,
      team: v.team,
      kind: v.weapon,
      pos: { ...muzzle },
      vel: fromAngle(a, def.projectileSpeed),
      life: Math.ceil(def.life * TICK_RATE),
      damage: def.damage,
      splash: def.splash,
      splashDamage: def.splashDamage,
      turnRate: def.steerRate / TICK_RATE,
      targetId: -1,
      bomblet: false,
    };
    state.projectiles.push(proj);
    if (v.weapon === 'guided') v.guidedProjId = proj.id;
    if (v.weapon === 'bfg') v.bfgOrbId = proj.id;
    // inherit a bit of vehicle velocity
    proj.vel.x += v.vel.x * 0.35;
    proj.vel.y += v.vel.y * 0.35;
  }

  if (def.recoil > 0) knockback(v, angle + Math.PI, def.recoil);
  v.cooldownUntil = state.tick + def.cooldown * TICK_RATE;
  state.events.push({ t: 'fire', kind: v.weapon, pos: muzzle, angle, ownerId: v.id });
}

function fireRailgun(state: WorldState, v: Vehicle, from: Vec2, angle: number): void {
  const dir = fromAngle(angle);
  const maxDist = 1400;
  let end: Vec2 = { x: from.x + dir.x * maxDist, y: from.y + dir.y * maxDist };

  // march the beam until it hits a solid tile
  const step = 8;
  let wallDist = maxDist;
  for (let d = step; d <= maxDist; d += step) {
    const p = { x: from.x + dir.x * d, y: from.y + dir.y * d };
    if (posIsSolid(state.map, p)) {
      wallDist = d;
      end = p;
      break;
    }
  }

  // pierce: damage every vehicle whose centre is near the beam (except shooter)
  const def = WEAPONS.railgun;
  for (const target of state.vehicles) {
    if (!target.alive || target.id === v.id) continue;
    const t = clamp01(
      ((target.pos.x - from.x) * dir.x + (target.pos.y - from.y) * dir.y) / wallDist,
    );
    const px = from.x + dir.x * wallDist * t;
    const py = from.y + dir.y * wallDist * t;
    const d = Math.hypot(target.pos.x - px, target.pos.y - py);
    if (d < VEHICLES[target.kind].radius + 6) {
      damageVehicle(state, target, def.damage, v.id);
      state.events.push({ t: 'hit', pos: { x: px, y: py } });
    }
  }
  state.events.push({ t: 'rail', from: { ...from }, to: end, team: v.team });
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/* ------------------------------- mines ----------------------------- */

export function dropMine(state: WorldState, v: Vehicle): void {
  if (!v.alive) return;
  if (v.minesActive >= MAX_MINES_PER_PLAYER) return;
  if (state.tick < v.cooldownUntil) return;

  // drop behind the vehicle
  const back = fromAngle(v.angle + Math.PI, VEHICLES[v.kind].radius + 10);
  const pos = { x: v.pos.x + back.x, y: v.pos.y + back.y };
  if (posIsSolid(state.map, pos)) return;

  state.mines.push({
    id: nextId(state),
    ownerId: v.id,
    team: v.team,
    pos,
    armAt: state.tick + MINE_ARM_TICKS,
    explodeAt: state.tick + MINE_LIFE_TICKS,
  });
  v.minesActive++;
  v.cooldownUntil = state.tick + WEAPONS.mine.cooldown * TICK_RATE;
  state.events.push({ t: 'mineDrop', pos: { ...pos } });
}

export function stepMines(state: WorldState): void {
  const def = WEAPONS.mine;
  for (let i = state.mines.length - 1; i >= 0; i--) {
    const m = state.mines[i];
    let boom = state.tick >= m.explodeAt; // self-destruct fuse (humane, like the original)

    if (!boom && state.tick >= m.armAt) {
      // proximity trigger — any vehicle except the owner
      for (const v of state.vehicles) {
        if (!v.alive || v.id === m.ownerId) continue;
        if (dist(v.pos, m.pos) < 30 + VEHICLES[v.kind].radius) {
          boom = true;
          break;
        }
      }
    }

    if (boom) {
      const owner = findVehicle(state, m.ownerId);
      if (owner) owner.minesActive = Math.max(0, owner.minesActive - 1);
      explode(state, m.pos, def.splash, def.damage, m.ownerId);
      state.mines.splice(i, 1);
    }
  }
}

/* ---------------------------- projectiles -------------------------- */

export function stepProjectiles(state: WorldState, commands: Map<number, Command>, dt: number): void {
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    p.life--;

    // steering
    if (p.kind === 'guided') {
      const owner = findVehicle(state, p.ownerId);
      const cmd = owner ? commands.get(owner.playerId) : undefined;
      if (owner && owner.alive && cmd) {
        const a = Math.atan2(p.vel.y, p.vel.x) + p.turnRate * Math.max(-1, Math.min(1, cmd.guide)) * 60 * dt;
        const spd = Math.hypot(p.vel.x, p.vel.y);
        p.vel.x = Math.cos(a) * spd;
        p.vel.y = Math.sin(a) * spd;
      } else if (owner) {
        owner.guidedProjId = -1;
      }
    } else if (p.kind === 'homing') {
      steerHoming(state, p, dt);
    }

    p.pos.x += p.vel.x * dt;
    p.pos.y += p.vel.y * dt;

    // lifetime over
    if (p.life <= 0) {
      detonate(state, p);
      state.projectiles.splice(i, 1);
      continue;
    }

    // wall hit
    if (posIsSolid(state.map, p.pos)) {
      detonate(state, p);
      state.projectiles.splice(i, 1);
      continue;
    }

    // vehicle hit
    let hit = false;
    for (const v of state.vehicles) {
      if (!v.alive || v.id === p.ownerId) continue;
      if (v.team === p.team) continue; // no friendly direct hits
      if (dist(v.pos, p.pos) < VEHICLES[v.kind].radius + 4) {
        detonate(state, p, v);
        state.projectiles.splice(i, 1);
        hit = true;
        break;
      }
    }
    if (hit) continue;
  }
}

function steerHoming(state: WorldState, p: Projectile, dt: number): void {
  // (re)acquire nearest visible enemy
  let target = p.targetId >= 0 ? findVehicle(state, p.targetId) : undefined;
  if (!target || !target.alive || target.team === p.team) {
    target = undefined;
    let best = 560;
    for (const v of state.vehicles) {
      if (!v.alive || v.team === p.team) continue;
      const d = dist(v.pos, p.pos);
      if (d < best) {
        best = d;
        target = v;
      }
    }
    p.targetId = target ? target.id : -1;
  }
  if (!target) return;
  const cur = Math.atan2(p.vel.y, p.vel.x);
  const want = Math.atan2(target.pos.y - p.pos.y, target.pos.x - p.pos.x);
  const delta = angleDelta(cur, want);
  const maxTurn = p.turnRate * 60 * dt;
  const a = cur + Math.max(-maxTurn, Math.min(maxTurn, delta));
  const spd = Math.hypot(p.vel.x, p.vel.y);
  p.vel.x = Math.cos(a) * spd;
  p.vel.y = Math.sin(a) * spd;
}

function detonate(state: WorldState, p: Projectile, directHit?: Vehicle): void {
  const owner = findVehicle(state, p.ownerId);
  if (owner) {
    if (owner.guidedProjId === p.id) owner.guidedProjId = -1;
    if (owner.bfgOrbId === p.id) owner.bfgOrbId = -1;
  }

  if (p.kind === 'bfg') {
    detonateBfg(state, p);
    return;
  }

  if (directHit) {
    damageVehicle(state, directHit, p.damage, p.ownerId);
    state.events.push({ t: 'hit', pos: { ...p.pos } });
  }
  if (p.splash > 0) {
    explode(state, p.pos, p.splash, p.splashDamage, p.ownerId);
  } else if (!directHit) {
    state.events.push({ t: 'hit', pos: { ...p.pos } });
  }

  // cluster bomb splits into bomblets
  if (p.kind === 'cluster' && !p.bomblet) {
    const def = WEAPONS.cluster;
    for (let k = 0; k < def.bomblets; k++) {
      const a = (k / def.bomblets) * Math.PI * 2 + state.rng.range(-0.2, 0.2);
      state.projectiles.push({
        id: nextId(state),
        ownerId: p.ownerId,
        team: p.team,
        kind: 'cluster',
        pos: { ...p.pos },
        vel: fromAngle(a, state.rng.range(120, 220)),
        life: Math.ceil(state.rng.range(0.25, 0.5) * TICK_RATE),
        damage: def.damage,
        splash: def.splash,
        splashDamage: def.splashDamage,
        turnRate: 0,
        targetId: -1,
        bomblet: true,
      });
    }
  }
}

function detonateBfg(state: WorldState, p: Projectile): void {
  state.events.push({ t: 'bfgDetonate', pos: { ...p.pos } });
  explode(state, p.pos, p.splash, p.splashDamage, p.ownerId, true);
}

/* -------------------------- self destruct -------------------------- */

export function stepSelfDestruct(state: WorldState): void {
  for (const v of state.vehicles) {
    if (!v.alive || v.selfDestructAt < 0) continue;
    if (state.tick >= v.selfDestructAt) {
      explode(state, v.pos, 100, 60, v.id, true);
      killVehicle(state, v, -1);
    }
  }
}

/** Guided missile steering helper for AI/human command building. */
export function guideInputFor(cmd: Command): number {
  return Math.max(-1, Math.min(1, cmd.guide));
}

/** Angle the guided projectile should turn toward a world point (used by AI). */
export function guideToward(proj: Projectile, target: Vec2): number {
  const cur = Math.atan2(proj.vel.y, proj.vel.x);
  const want = Math.atan2(target.y - proj.pos.y, target.x - proj.pos.x);
  const d = wrapAngle(want - cur);
  return Math.max(-1, Math.min(1, d * 3));
}
