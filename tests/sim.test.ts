import { describe, expect, it } from 'vitest';
import { getMap, MAPS, parseMap } from '../game/sim/data/maps';
import { createWorld, stepWorld, drainEvents } from '../game/sim/world';
import { emptyCommand, type MatchConfig, type SimEvent } from '../game/sim/types';
import { TILE, TICK_RATE } from '../game/sim/core/constants';
import { findPath } from '../game/sim/core/astar';

function baseConfig(over: Partial<MatchConfig> = {}): MatchConfig {
  return {
    mapId: 'arena',
    seed: 42,
    cowLimit: 3,
    timeLimitSec: 0,
    armorMul: 1,
    players: [
      { id: 1, name: 'P1', isBot: false, team: 0, vehicleKind: 'tank', botSkill: 0.5 },
      { id: 2, name: 'P2', isBot: false, team: 1, vehicleKind: 'hummer', botSkill: 0.5 },
    ],
    ...over,
  };
}

function stepN(state: ReturnType<typeof createWorld>, n: number, cmds = [emptyCommand(1), emptyCommand(2)]) {
  const events: SimEvent[] = [];
  for (let i = 0; i < n; i++) {
    stepWorld(state, cmds);
    events.push(...drainEvents(state));
  }
  return events;
}

describe('maps', () => {
  it('all maps parse with consistent rows and have bases + spawns', () => {
    for (const m of MAPS) {
      expect(m.tiles.length).toBe(m.w * m.h);
      expect(m.bases.length).toBeGreaterThanOrEqual(2);
      expect(m.spawns.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('pads ragged rows with solid border', () => {
    const m = parseMap('t', 't', ['###', '#.#', '###']);
    expect(m.w).toBe(3);
    expect(m.tiles.length).toBe(9);
  });
});

describe('world setup', () => {
  it('creates teams, vehicles and one cow per team', () => {
    const s = createWorld(baseConfig());
    expect(s.teams.length).toBe(2);
    expect(s.vehicles.length).toBe(2);
    expect(s.cows.length).toBe(2);
    for (const c of s.cows) expect(c.state).toBe('atBase');
  });

  it('vehicles spawn on non-solid tiles', () => {
    const s = createWorld(baseConfig());
    for (const v of s.vehicles) {
      const t = s.map.tiles[Math.floor(v.pos.y / TILE) * s.map.w + Math.floor(v.pos.x / TILE)];
      expect(['bunker', 'rock']).not.toContain(t);
    }
  });
});

describe('vehicle physics', () => {
  it('tank turns in place; hummer does not turn while stationary', () => {
    const s = createWorld(baseConfig());
    stepN(s, TICK_RATE * 3 + 2); // pass countdown
    const tank = s.vehicles.find((v) => v.kind === 'tank')!;
    const hummer = s.vehicles.find((v) => v.kind === 'hummer')!;

    const tankA0 = tank.angle;
    const humA0 = hummer.angle;
    // steer only, no throttle
    const cmds = [emptyCommand(1), emptyCommand(2)];
    cmds[0].steer = 1;
    cmds[1].steer = 1;
    for (let i = 0; i < 30; i++) stepWorld(s, cmds);

    expect(Math.abs(tank.angle - tankA0)).toBeGreaterThan(0.2);
    expect(Math.abs(hummer.angle - humA0)).toBeLessThan(0.001);
  });

  it('throttle moves the vehicle forward', () => {
    const s = createWorld(baseConfig());
    stepN(s, TICK_RATE * 3 + 2);
    const tank = s.vehicles[0];
    const p0 = { ...tank.pos };
    const cmds = [emptyCommand(1), emptyCommand(2)];
    cmds[0].throttle = 1;
    for (let i = 0; i < 60; i++) stepWorld(s, cmds);
    const moved = Math.hypot(tank.pos.x - p0.x, tank.pos.y - p0.y);
    expect(moved).toBeGreaterThan(50);
  });

  it('hovercraft turret is clamped to its arc', () => {
    const s = createWorld(baseConfig());
    const hover = s.vehicles[0];
    hover.kind = 'hovercraft';
    stepN(s, TICK_RATE * 3 + 2);
    const cmds = [emptyCommand(1), emptyCommand(2)];
    cmds[0].turret = 1;
    for (let i = 0; i < 120; i++) stepWorld(s, cmds);
    expect(Math.abs(hover.turret)).toBeLessThanOrEqual(Math.PI / 2 + 0.01);
  });
});

describe('combat', () => {
  it('firing a weapon creates projectiles and can kill, then respawn', () => {
    const s = createWorld(baseConfig());
    stepN(s, TICK_RATE * 3 + 2);
    const [a, b] = s.vehicles;
    // place them face to face
    a.pos = { x: 500, y: 500 };
    b.pos = { x: 640, y: 500 };
    a.angle = 0; // facing +x (toward b)
    a.turret = 0;
    a.vel = { x: 0, y: 0 };
    b.vel = { x: 0, y: 0 };
    a.weapon = 'railgun';
    b.hp = 30;

    const cmds = [emptyCommand(1), emptyCommand(2)];
    cmds[0].fire = true;
    const events = stepN(s, 10, cmds);
    expect(b.alive).toBe(false);
    expect(events.some((e) => e.t === 'death')).toBe(true);
    expect(a.kills).toBe(1);

    // respawns after delay
    stepN(s, TICK_RATE * 3 + 5, [emptyCommand(1), emptyCommand(2)]);
    expect(b.alive).toBe(true);
    expect(b.hp).toBe(b.maxHp);
  });
});

describe('capture the cow', () => {
  it('steal → carry → capture increments score and resets cow', () => {
    const s = createWorld(baseConfig());
    stepN(s, TICK_RATE * 3 + 2);
    const thief = s.vehicles.find((v) => v.team === 0)!;
    const enemyCow = s.cows.find((c) => c.team === 1)!;

    // walk onto the enemy cow
    thief.pos = { ...enemyCow.pos };
    const events1 = stepN(s, 2, [emptyCommand(1), emptyCommand(2)]);
    expect(enemyCow.state).toBe('carried');
    expect(events1.some((e) => e.t === 'cowStolen')).toBe(true);

    // drive onto own base
    thief.pos = { ...s.teams[0].baseCenter };
    const events2 = stepN(s, 2, [emptyCommand(1), emptyCommand(2)]);
    expect(s.teams[0].captures).toBe(1);
    expect(enemyCow.state).toBe('atBase');
    expect(events2.some((e) => e.t === 'capture' && e.team === 0)).toBe(true);
  });

  it('carrier death drops the cow; friendly touch returns it', () => {
    const s = createWorld(baseConfig());
    stepN(s, TICK_RATE * 3 + 2);
    const thief = s.vehicles.find((v) => v.team === 0)!;
    const defender = s.vehicles.find((v) => v.team === 1)!;
    const enemyCow = s.cows.find((c) => c.team === 1)!;

    thief.pos = { ...enemyCow.pos };
    stepN(s, 2, [emptyCommand(1), emptyCommand(2)]);
    expect(enemyCow.state).toBe('carried');

    // kill the thief from 200px away on the open-field side (out of cow-pickup range)
    thief.hp = 1;
    const killer = s.vehicles[1];
    killer.pos = { x: thief.pos.x - 200, y: thief.pos.y };
    killer.angle = 0; // face +x toward thief
    killer.turret = 0;
    killer.weapon = 'railgun';
    const cmds = [emptyCommand(1), emptyCommand(2)];
    cmds[1].fire = true;
    stepWorld(s, cmds);
    const killEvents = drainEvents(s);
    expect(thief.alive).toBe(false);
    expect(enemyCow.state).toBe('dropped');
    expect(killEvents.some((e) => e.t === 'cowDropped')).toBe(true);

    // move the defender away — the cow must stay dropped (not auto-returned)
    killer.pos = { x: 200, y: 200 };
    stepN(s, 3, [emptyCommand(1), emptyCommand(2)]);
    expect(enemyCow.state).toBe('dropped');

    // friendly touch returns it home
    defender.pos = { ...enemyCow.pos };
    defender.alive = true;
    const ev2 = stepN(s, 2, [emptyCommand(1), emptyCommand(2)]);
    expect(enemyCow.state).toBe('atBase');
    expect(ev2.some((e) => e.t === 'cowReturned')).toBe(true);
  });

  it('reaching the cow limit ends the match', () => {
    const s = createWorld(baseConfig({ cowLimit: 1 }));
    stepN(s, TICK_RATE * 3 + 2);
    const thief = s.vehicles.find((v) => v.team === 0)!;
    const enemyCow = s.cows.find((c) => c.team === 1)!;
    thief.pos = { ...enemyCow.pos };
    stepN(s, 2, [emptyCommand(1), emptyCommand(2)]);
    thief.pos = { ...s.teams[0].baseCenter };
    const ev = stepN(s, 2, [emptyCommand(1), emptyCommand(2)]);
    expect(s.phase).toBe('over');
    expect(s.winner).toBe(0);
    expect(ev.some((e) => e.t === 'gameOver' && e.winner === 0)).toBe(true);
  });
});

describe('pathfinding', () => {
  it('finds a path around solid obstacles', () => {
    const map = getMap('arena');
    const from = { x: 3 * TILE, y: 12 * TILE };
    const to = { x: 36 * TILE, y: 12 * TILE };
    const path = findPath(map, from, to, false);
    expect(path.length).toBeGreaterThan(0);
    // every waypoint on a non-solid tile
    for (const p of path) {
      const t = map.tiles[Math.floor(p.y / TILE) * map.w + Math.floor(p.x / TILE)];
      expect(['bunker', 'rock']).not.toContain(t);
    }
  });
});

describe('bots', () => {
  it('a full bot match simulates without errors and produces events', () => {
    const s = createWorld(
      baseConfig({
        players: [
          { id: 1, name: 'B1', isBot: true, team: 0, vehicleKind: 'tank', botSkill: 0.5 },
          { id: 2, name: 'B2', isBot: true, team: 0, vehicleKind: 'hummer', botSkill: 0.5 },
          { id: 3, name: 'B3', isBot: true, team: 1, vehicleKind: 'hovercraft', botSkill: 0.5 },
          { id: 4, name: 'B4', isBot: true, team: 1, vehicleKind: 'tank', botSkill: 0.5 },
        ],
      }),
    );
    const events = stepN(s, TICK_RATE * 30, []);
    expect(s.tick).toBeGreaterThan(TICK_RATE * 30 - 1);
    // bots fired weapons
    expect(events.some((e) => e.t === 'fire')).toBe(true);
    // sanity: vehicles stay inside the map
    for (const v of s.vehicles) {
      expect(v.pos.x).toBeGreaterThanOrEqual(0);
      expect(v.pos.x).toBeLessThanOrEqual(s.map.widthPx);
      expect(v.pos.y).toBeGreaterThanOrEqual(0);
      expect(v.pos.y).toBeLessThanOrEqual(s.map.heightPx);
    }
  }, 20000);

  it('squad orders set a bot role', () => {
    const s = createWorld(
      baseConfig({
        players: [
          { id: 1, name: 'P1', isBot: false, team: 0, vehicleKind: 'tank', botSkill: 0.5 },
          { id: 2, name: 'B1', isBot: true, team: 0, vehicleKind: 'tank', botSkill: 0.5 },
        ],
      }),
    );
    stepN(s, TICK_RATE * 3 + 2);
    const bot = s.vehicles.find((v) => v.isBot)!;
    const cmd = emptyCommand(1);
    cmd.order = { botVehicleId: bot.id, role: 'defend' };
    stepWorld(s, [cmd, emptyCommand(2)]);
    expect(bot.ai!.orderedRole).toBe('defend');
  });
});

describe('determinism', () => {
  it('same seed + same commands = same outcome', () => {
    const run = () => {
      const s = createWorld(baseConfig());
      for (let i = 0; i < 600; i++) {
        const c1 = emptyCommand(1);
        const c2 = emptyCommand(2);
        c1.throttle = 1;
        c1.steer = Math.sin(i / 20);
        c2.throttle = 0.5;
        c2.fire = i % 30 === 0;
        stepWorld(s, [c1, c2]);
        drainEvents(s);
      }
      return s.vehicles.map((v) => [v.pos.x, v.pos.y, v.kills, v.deaths].join(',')).join('|');
    };
    expect(run()).toBe(run());
  });
});
