import type { Vec2 } from './core/math';

export type VehicleKind = 'tank' | 'hummer' | 'hovercraft';
export type WeaponId =
  | 'machinegun'
  | 'rockets'
  | 'homing'
  | 'guided'
  | 'cluster'
  | 'railgun'
  | 'bfg'
  | 'mine';

export type TeamId = number; // 0..3
export type Role = 'freelance' | 'retrieve' | 'defend';

/** Input command for one player for one tick. The sim consumes ONLY these —
 *  the same shape will travel over the wire in a future networked version. */
export interface Command {
  playerId: number;
  /** -1 (full reverse) .. 1 (full throttle) */
  throttle: number;
  /** -1 (left) .. 1 (right) */
  steer: number;
  /** -1 (left) .. 1 (right) turret rotation */
  turret: number;
  fire: boolean;
  /** cycle to next weapon */
  weaponNext: boolean;
  /** direct weapon selection */
  weaponSlot?: WeaponId;
  mine: boolean;
  selfDestruct: boolean;
  horn: boolean;
  /** squad order (CTC): give one of your bot teammates a role */
  order?: { botVehicleId: number; role: Role };
  /** guided-missile steering: -1..1 turn applied to the controlled projectile */
  guide: number;
}

export function emptyCommand(playerId: number): Command {
  return {
    playerId,
    throttle: 0,
    steer: 0,
    turret: 0,
    fire: false,
    weaponNext: false,
    mine: false,
    selfDestruct: false,
    horn: false,
    guide: 0,
  };
}

export interface Vehicle {
  id: number;
  playerId: number; // owning "player slot" (humans and bots both are players)
  name: string;
  isBot: boolean;
  team: TeamId;
  kind: VehicleKind;
  pos: Vec2;
  vel: Vec2;
  /** body heading */
  angle: number;
  /** turret heading relative to body */
  turret: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnAt: number; // tick
  weapon: WeaponId;
  cooldownUntil: number; // tick
  selfDestructAt: number; // tick, -1 = not counting down
  minesActive: number;
  carryingCow: number; // cow id, -1 = none
  guidedProjId: number; // projectile currently steered by this vehicle
  bfgOrbId: number; // live BFG orb owned by this vehicle
  kills: number;
  deaths: number;
  captures: number;
  streakCount: number;
  lastKillTick: number;
  /** horn honk tick (for render/audio) */
  hornAt: number;
  ai?: BotBrain;
}

export interface BotBrain {
  role: Role;
  orderedRole: Role | null; // set by squad command, overrides default
  targetVehicleId: number;
  path: Vec2[];
  pathTick: number; // last tick path computed
  repathAt: number;
  thinkAt: number;
  wanderTarget: Vec2 | null;
  stuckSince: number;
  lastPos: Vec2;
  engageUntil: number;
}

export interface Projectile {
  id: number;
  ownerId: number; // vehicle id
  team: TeamId;
  kind: WeaponId;
  pos: Vec2;
  vel: Vec2;
  life: number; // ticks remaining
  damage: number;
  splash: number;
  splashDamage: number;
  /** homing/guided steering rate (rad/tick) */
  turnRate: number;
  targetId: number; // homing target vehicle id
  /** cluster bomblet flag */
  bomblet: boolean;
}

export interface Mine {
  id: number;
  ownerId: number;
  team: TeamId;
  pos: Vec2;
  armAt: number; // tick
  explodeAt: number; // tick (self-destruct fuse)
}

export type CowState = 'atBase' | 'carried' | 'dropped' | 'returning';

export interface Cow {
  id: number;
  team: TeamId; // owning team
  state: CowState;
  pos: Vec2;
  carrierId: number; // vehicle id when carried, -1 otherwise
  droppedAt: number;
  wanderTarget: Vec2;
  /** facing for render */
  angle: number;
}

export interface Wreck {
  id: number;
  kind: VehicleKind;
  team: TeamId;
  pos: Vec2;
  angle: number;
  fadeAt: number; // tick when it disappears
}

export interface TeamState {
  id: TeamId;
  color: number;
  name: string;
  captures: number;
  kills: number;
  baseTiles: Vec2[]; // tile-centre world positions
  baseCenter: Vec2;
}

export type SimEvent =
  | { t: 'fire'; kind: WeaponId; pos: Vec2; angle: number; ownerId: number }
  | { t: 'hit'; pos: Vec2 }
  | { t: 'explosion'; pos: Vec2; radius: number; big: boolean }
  | { t: 'rail'; from: Vec2; to: Vec2; team: TeamId }
  | { t: 'bfgDetonate'; pos: Vec2 }
  | { t: 'mineDrop'; pos: Vec2 }
  | { t: 'death'; vehicleId: number; killerId: number; pos: Vec2; suicide: boolean }
  | { t: 'respawn'; vehicleId: number; pos: Vec2 }
  | { t: 'cowStolen'; cowId: number; byId: number; cowTeam: TeamId }
  | { t: 'cowDropped'; cowId: number; pos: Vec2; cowTeam: TeamId }
  | { t: 'cowReturned'; cowId: number; cowTeam: TeamId; byId: number }
  | { t: 'capture'; team: TeamId; byId: number; captures: number }
  | { t: 'streak'; vehicleId: number; level: number }
  | { t: 'taunt'; fromId: number; toId: number; text: string }
  | { t: 'horn'; vehicleId: number }
  | { t: 'selfDestruct'; vehicleId: number }
  | { t: 'order'; botVehicleId: number; role: Role }
  | { t: 'gameOver'; winner: TeamId | null };

export interface PlayerSlot {
  id: number;
  name: string;
  isBot: boolean;
  team: TeamId;
  vehicleKind: VehicleKind;
  botSkill: number; // 0..1
}

export interface MatchConfig {
  mapId: string;
  seed: number;
  cowLimit: number;
  timeLimitSec: number; // 0 = none
  armorMul: number; // 1 = normal, 2 = twice as hard to kill
  players: PlayerSlot[];
}

export type MatchPhase = 'countdown' | 'playing' | 'over';
