import { TILE } from './core/constants';
import type { Vec2 } from './core/math';
import { RNG } from './core/rng';
import type { MapData } from './data/maps';
import { TERRAIN, type TerrainDef, type TerrainId } from './data/terrain';
import type {
  Cow,
  MatchConfig,
  MatchPhase,
  Mine,
  Projectile,
  SimEvent,
  TeamState,
  Vehicle,
  Wreck,
} from './types';

export interface WorldState {
  tick: number;
  rng: RNG;
  map: MapData;
  config: MatchConfig;
  phase: MatchPhase;
  countdownUntil: number; // tick when play starts
  endsAt: number; // tick when time limit hits (0 = none)
  winner: number | null;

  vehicles: Vehicle[];
  projectiles: Projectile[];
  mines: Mine[];
  cows: Cow[];
  wrecks: Wreck[];
  teams: TeamState[];

  /** events produced during the current tick — flushed by the caller */
  events: SimEvent[];

  nextEntityId: number;
}

export function nextId(state: WorldState): number {
  return state.nextEntityId++;
}

/* ----------------------------- terrain ---------------------------- */

export function terrainAtTile(map: MapData, tx: number, ty: number): TerrainDef {
  if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return TERRAIN.bunker;
  return TERRAIN[map.tiles[ty * map.w + tx] as TerrainId];
}

export function terrainAtPos(map: MapData, pos: Vec2): TerrainDef {
  return terrainAtTile(map, Math.floor(pos.x / TILE), Math.floor(pos.y / TILE));
}

export function tileIsSolid(map: MapData, tx: number, ty: number): boolean {
  return terrainAtTile(map, tx, ty).solid;
}

export function posIsSolid(map: MapData, pos: Vec2): boolean {
  return terrainAtPos(map, pos).solid;
}

export function findVehicle(state: WorldState, id: number): Vehicle | undefined {
  return state.vehicles.find((v) => v.id === id);
}

export function aliveEnemies(state: WorldState, team: number): Vehicle[] {
  return state.vehicles.filter((v) => v.alive && v.team !== team);
}

export function teamVehicles(state: WorldState, team: number): Vehicle[] {
  return state.vehicles.filter((v) => v.team === team);
}

/** Is `pos` on one of `team`'s base tiles? */
export function onBase(state: WorldState, pos: Vec2, team: number): boolean {
  const t = terrainAtPos(state.map, pos);
  return t.baseTeam === team;
}
