/** Terrain physics — modelled on RecWar's TextureList (type + friction). */
export type TerrainId =
  | 'grass'
  | 'road'
  | 'ice'
  | 'snow'
  | 'water'
  | 'desert'
  | 'bunker'
  | 'rock'
  | 'spawn'
  | 'base0'
  | 'base1'
  | 'base2'
  | 'base3';

export interface TerrainDef {
  id: TerrainId;
  solid: boolean; // impassable wall
  water: boolean; // blocks/slows ground vehicles, hovercraft passes
  accelMul: number; // engine power multiplier
  drag: number; // linear velocity damping rate
  grip: number; // lateral velocity kill rate (low = drift)
  spawn: boolean;
  baseTeam: number; // -1 = not a base
}

const base = (id: TerrainId, over: Partial<TerrainDef>): TerrainDef => ({
  id,
  solid: false,
  water: false,
  accelMul: 1,
  drag: 1.2,
  grip: 6,
  spawn: false,
  baseTeam: -1,
  ...over,
});

export const TERRAIN: Record<TerrainId, TerrainDef> = {
  grass: base('grass', {}),
  road: base('road', { accelMul: 1.4, drag: 1.4, grip: 8 }),
  ice: base('ice', { accelMul: 0.55, drag: 0.25, grip: 0.8 }),
  snow: base('snow', { accelMul: 0.75, drag: 0.7, grip: 3 }),
  water: base('water', { water: true, accelMul: 0.45, drag: 3.2, grip: 4 }),
  desert: base('desert', { accelMul: 1.05, drag: 1.4, grip: 5.5 }),
  bunker: base('bunker', { solid: true }),
  rock: base('rock', { solid: true }),
  spawn: base('spawn', { spawn: true, accelMul: 1.3, grip: 8 }),
  base0: base('base0', { baseTeam: 0, accelMul: 1.2, grip: 8 }),
  base1: base('base1', { baseTeam: 1, accelMul: 1.2, grip: 8 }),
  base2: base('base2', { baseTeam: 2, accelMul: 1.2, grip: 8 }),
  base3: base('base3', { baseTeam: 3, accelMul: 1.2, grip: 8 }),
};

/** Hovercraft gets its own physics treatment per-terrain (floats over water/ice). */
export const HOVER_TERRAIN: Partial<Record<TerrainId, { accelMul: number; drag: number; grip: number }>> = {
  water: { accelMul: 1.15, drag: 0.9, grip: 2.2 },
  ice: { accelMul: 0.95, drag: 0.35, grip: 1.2 },
  grass: { accelMul: 1, drag: 0.7, grip: 2.0 },
  road: { accelMul: 1.3, drag: 0.9, grip: 2.6 },
  snow: { accelMul: 0.9, drag: 0.6, grip: 1.8 },
  desert: { accelMul: 1, drag: 0.8, grip: 2.0 },
  spawn: { accelMul: 1.3, drag: 0.9, grip: 2.6 },
  base0: { accelMul: 1.2, drag: 0.9, grip: 2.6 },
  base1: { accelMul: 1.2, drag: 0.9, grip: 2.6 },
  base2: { accelMul: 1.2, drag: 0.9, grip: 2.6 },
  base3: { accelMul: 1.2, drag: 0.9, grip: 2.6 },
};
