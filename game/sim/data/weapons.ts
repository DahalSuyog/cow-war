import type { WeaponId } from '../types';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  cooldown: number; // seconds
  damage: number;
  projectileSpeed: number; // px/s (0 = hitscan)
  splash: number; // blast radius px (0 = direct only)
  splashDamage: number;
  life: number; // seconds
  spread: number; // radians of random spread
  /** homing/guided steering rate rad/s (0 = dumb) */
  steerRate: number;
  /** cluster: number of bomblets spawned on impact */
  bomblets: number;
  recoil: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  machinegun: {
    id: 'machinegun',
    name: 'Machine Gun',
    cooldown: 0.12,
    damage: 6,
    projectileSpeed: 660,
    splash: 0,
    splashDamage: 0,
    life: 0.85,
    spread: 0.05,
    steerRate: 0,
    bomblets: 0,
    recoil: 0,
  },
  rockets: {
    id: 'rockets',
    name: 'Rockets',
    cooldown: 0.55,
    damage: 26,
    projectileSpeed: 390,
    splash: 52,
    splashDamage: 16,
    life: 2.4,
    spread: 0.02,
    steerRate: 0,
    bomblets: 0,
    recoil: 30,
  },
  homing: {
    id: 'homing',
    name: 'Homing Missile',
    cooldown: 0.9,
    damage: 30,
    projectileSpeed: 350,
    splash: 44,
    splashDamage: 14,
    life: 3.2,
    spread: 0,
    steerRate: 2.6,
    bomblets: 0,
    recoil: 25,
  },
  guided: {
    id: 'guided',
    name: 'Guided Missile',
    cooldown: 1.0,
    damage: 34,
    projectileSpeed: 330,
    splash: 58,
    splashDamage: 18,
    life: 4.5,
    spread: 0,
    steerRate: 3.2,
    bomblets: 0,
    recoil: 25,
  },
  cluster: {
    id: 'cluster',
    name: 'Cluster Bomb',
    cooldown: 1.1,
    damage: 10,
    projectileSpeed: 300,
    splash: 30,
    splashDamage: 8,
    life: 1.6,
    spread: 0.03,
    steerRate: 0,
    bomblets: 6,
    recoil: 20,
  },
  railgun: {
    id: 'railgun',
    name: 'Railgun',
    cooldown: 1.3,
    damage: 42,
    projectileSpeed: 0, // hitscan
    splash: 0,
    splashDamage: 0,
    life: 0,
    spread: 0,
    steerRate: 0,
    bomblets: 0,
    recoil: 45,
  },
  bfg: {
    id: 'bfg',
    name: 'BFG',
    cooldown: 1.6,
    damage: 20,
    projectileSpeed: 210,
    splash: 170,
    splashDamage: 95,
    life: 6.0,
    spread: 0,
    steerRate: 0,
    bomblets: 0,
    recoil: 60,
  },
  mine: {
    id: 'mine',
    name: 'Mine',
    cooldown: 0.4,
    damage: 46,
    projectileSpeed: 0,
    splash: 68,
    splashDamage: 30,
    life: 0,
    spread: 0,
    steerRate: 0,
    bomblets: 0,
    recoil: 0,
  },
};

export const WEAPON_ORDER: WeaponId[] = [
  'machinegun',
  'rockets',
  'homing',
  'guided',
  'cluster',
  'railgun',
  'bfg',
  'mine',
];
