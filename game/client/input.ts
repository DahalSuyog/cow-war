import type { Command, WeaponId } from '../sim/types';
import { emptyCommand } from '../sim/types';
import { WEAPON_ORDER } from '../sim/data/weapons';

export interface KeyMap {
  up: string;
  down: string;
  left: string;
  right: string;
  fire: string;
  weaponNext: string;
  mine: string;
  selfDestruct: string;
  turretLeft: string;
  turretRight: string;
  horn: string;
  commandMenu: string;
}

/** RecWar-faithful layouts, browser-safe. */
export const P1_KEYS: KeyMap = {
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
  fire: 'ControlRight',
  weaponNext: 'ShiftRight',
  mine: 'Enter',
  selfDestruct: 'Backslash',
  turretLeft: 'Comma',
  turretRight: 'Period',
  horn: 'Backspace',
  commandMenu: 'Digit0',
};

export const P2_KEYS: KeyMap = {
  up: 'KeyE',
  down: 'KeyD',
  left: 'KeyS',
  right: 'KeyF',
  fire: 'KeyZ',
  weaponNext: 'KeyA',
  mine: 'KeyX',
  selfDestruct: 'KeyC',
  turretLeft: 'KeyW',
  turretRight: 'KeyR',
  horn: 'KeyQ',
  commandMenu: 'KeyT',
};

const SLOT_KEYS: Record<string, WeaponId> = {
  Digit1: 'machinegun',
  Digit2: 'rockets',
  Digit3: 'homing',
  Digit4: 'guided',
  Digit5: 'cluster',
  Digit6: 'railgun',
  Digit7: 'bfg',
};

export class InputManager {
  private pressed = new Set<string>();
  private onMenuKey: (playerIndex: number) => void;
  private onAnyKey: () => void;
  private attached = false;
  private downHandler: (e: KeyboardEvent) => void;
  private upHandler: (e: KeyboardEvent) => void;

  constructor(onMenuKey: (playerIndex: number) => void, onAnyKey: () => void) {
    this.onMenuKey = onMenuKey;
    this.onAnyKey = onAnyKey;
    this.downHandler = (e) => {
      if (this.isGameKey(e.code)) e.preventDefault();
      if (!e.repeat) {
        this.pressed.add(e.code);
        if (e.code === P1_KEYS.commandMenu) this.onMenuKey(0);
        if (e.code === P2_KEYS.commandMenu) this.onMenuKey(1);
        this.onAnyKey();
      }
    };
    this.upHandler = (e) => {
      this.pressed.delete(e.code);
    };
  }

  private isGameKey(code: string): boolean {
    if (code.startsWith('Arrow')) return true;
    for (const km of [P1_KEYS, P2_KEYS]) {
      if (Object.values(km).includes(code)) return true;
    }
    return code in SLOT_KEYS;
  }

  attach(): void {
    if (this.attached) return;
    window.addEventListener('keydown', this.downHandler);
    window.addEventListener('keyup', this.upHandler);
    this.attached = true;
  }

  detach(): void {
    window.removeEventListener('keydown', this.downHandler);
    window.removeEventListener('keyup', this.upHandler);
    this.pressed.clear();
    this.attached = false;
  }

  isDown(code: string): boolean {
    return this.pressed.has(code);
  }

  buildCommand(playerId: number, map: KeyMap, allowWeaponSlots: boolean): Command {
    const cmd = emptyCommand(playerId);
    const p = this.pressed;
    cmd.throttle = (p.has(map.up) ? 1 : 0) + (p.has(map.down) ? -1 : 0);
    cmd.steer = (p.has(map.right) ? 1 : 0) + (p.has(map.left) ? -1 : 0);
    cmd.turret = (p.has(map.turretRight) ? 1 : 0) + (p.has(map.turretLeft) ? -1 : 0);
    cmd.fire = p.has(map.fire);
    cmd.weaponNext = p.has(map.weaponNext);
    cmd.mine = p.has(map.mine);
    cmd.selfDestruct = p.has(map.selfDestruct);
    cmd.horn = p.has(map.horn);
    // guided missiles steer with the steer keys too
    cmd.guide = cmd.steer;
    if (allowWeaponSlots) {
      for (const [code, w] of Object.entries(SLOT_KEYS)) {
        if (p.has(code)) {
          cmd.weaponSlot = w;
          break;
        }
      }
    }
    return cmd;
  }
}

export { WEAPON_ORDER };
