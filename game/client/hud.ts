import type { CowState, MatchPhase, Role, WeaponId } from '../sim/types';

export interface HudTeam {
  id: number;
  name: string;
  color: string; // css
  captures: number;
  kills: number;
}

export interface HudVehicle {
  id: number;
  playerId: number;
  name: string;
  team: number;
  kind: string;
  isBot: boolean;
  alive: boolean;
  hp: number;
  maxHp: number;
  weapon: WeaponId;
  mines: number;
  kills: number;
  deaths: number;
  captures: number;
  carryingCow: number;
  respawnIn: number; // seconds
  botRole?: Role;
  botOrderedRole?: Role | null;
}

export interface HudCow {
  id: number;
  team: number;
  state: CowState;
  carrierName: string | null;
}

export interface FeedItem {
  id: number;
  text: string;
  color: string;
  age: number; // seconds since created (client-maintained)
}

export interface CenterMsg {
  id: number;
  text: string;
  sub?: string;
  color: string;
  age: number;
}

export interface HudState {
  phase: MatchPhase;
  countdownSec: number;
  timeLeftSec: number; // -1 = none
  winner: number | null;
  cowLimit: number;
  teams: HudTeam[];
  vehicles: HudVehicle[];
  /** playerIds of local humans, index = viewport index */
  humans: number[];
  cows: HudCow[];
  feed: FeedItem[];
  center: CenterMsg[];
}
