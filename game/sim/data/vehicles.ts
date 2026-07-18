import type { VehicleKind } from '../types';

export interface VehicleDef {
  kind: VehicleKind;
  name: string;
  maxSpeed: number; // px/s
  reverseSpeed: number; // px/s
  accel: number; // px/s^2
  turnRate: number; // rad/s body rotation
  turretRate: number; // rad/s
  /** total turret arc in radians (TAU = full 360°) */
  turretArc: number;
  armor: number; // base hit points
  radius: number; // collision circle radius
  /** wheeled = car physics (no turning while stationary) */
  wheeled: boolean;
  /** tracked = can turn in place, inverted steering in reverse */
  tracked: boolean;
  hover: boolean;
}

export const VEHICLES: Record<VehicleKind, VehicleDef> = {
  tank: {
    kind: 'tank',
    name: 'Tank',
    maxSpeed: 165,
    reverseSpeed: 85,
    accel: 210,
    turnRate: 2.6,
    turretRate: 3.4,
    turretArc: Math.PI * 2,
    armor: 130,
    radius: 16,
    wheeled: false,
    tracked: true,
    hover: false,
  },
  hummer: {
    kind: 'hummer',
    name: 'Hummer',
    maxSpeed: 235,
    reverseSpeed: 95,
    accel: 270,
    turnRate: 2.3,
    turretRate: 4.0,
    turretArc: Math.PI * 2,
    armor: 85,
    radius: 15,
    wheeled: true,
    tracked: false,
    hover: false,
  },
  hovercraft: {
    kind: 'hovercraft',
    name: 'Hovercraft',
    maxSpeed: 195,
    reverseSpeed: 75,
    accel: 180,
    turnRate: 2.1,
    turretRate: 3.0,
    turretArc: Math.PI, // propulsion fans block the rear arc
    armor: 105,
    radius: 16,
    wheeled: false,
    tracked: false,
    hover: true,
  },
};
