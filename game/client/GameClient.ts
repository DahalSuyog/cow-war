import { Application } from 'pixi.js';
import { DT, STREAK_NAMES, TICK_RATE } from '../sim/core/constants';
import { createWorld, drainEvents, stepWorld, TEAM_COLORS, TEAM_NAMES } from '../sim/world';
import type { WorldState } from '../sim/state';
import type { Command, MatchConfig, Role, SimEvent } from '../sim/types';
import { WEAPONS } from '../sim/data/weapons';
import { GameRenderer, type Camera } from '../render/GameRenderer';
import { InputManager, P1_KEYS, P2_KEYS, type KeyMap } from './input';
import { AudioSynth, eventPos } from './audio';
import type { CenterMsg, FeedItem, HudState } from './hud';

const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;

const BASE_ZOOM_1P = 0.6;
const BASE_ZOOM_2P = 0.5;
const SPEED_ZOOM_BONUS = 0.12; // up to 12% extra zoom-out at speed
const MAX_SPEED_ZOOM = 180; // px/s

export interface ClientCallbacks {
  onHud: (hud: HudState) => void;
  onMenuKey: (playerIndex: number) => void;
}

/**
 * GameClient — glue between the pure sim, the Pixi renderer, DOM HUD and
 * WebAudio. Runs a fixed-timestep loop with interpolated rendering.
 * In a networked future this is where commands would be sent to a server
 * instead of straight into stepWorld().
 */
export class GameClient {
  private app: Application | null = null;
  private renderer: GameRenderer | null = null;
  private state: WorldState;
  private input: InputManager;
  private audio = new AudioSynth();
  private callbacks: ClientCallbacks;
  private humans: { playerId: number; keys: KeyMap; splitscreen: boolean }[];
  private raf = 0;
  private lastTime = 0;
  private accumulator = 0;
  private running = false;
  private feed: FeedItem[] = [];
  private center: CenterMsg[] = [];
  private nextFeedId = 1;
  private hudTimer = 0;
  private pendingOrders = new Map<number, { botVehicleId: number; role: Role }>();
  private destroyed = false;
  private paused = false;
  private cameras: Camera[] = [];
  private minimapDataUrl?: string;

  constructor(config: MatchConfig, humanPlayerIds: number[], callbacks: ClientCallbacks) {
    this.state = createWorld(config);
    this.callbacks = callbacks;
    const split = humanPlayerIds.length > 1;
    this.humans = humanPlayerIds.map((id, i) => ({
      playerId: id,
      keys: i === 0 ? P1_KEYS : P2_KEYS,
      splitscreen: split,
    }));
    this.input = new InputManager(
      (pi) => {
        if (pi < this.humans.length) callbacks.onMenuKey(pi);
      },
      () => this.audio.init(),
    );
  }

  async init(container: HTMLElement): Promise<void> {
    this.app = new Application();
    await this.app.init({
      resizeTo: container,
      background: 0x11151a,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio, 2),
      autoDensity: true,
    });
    container.appendChild(this.app.canvas);
    this.renderer = new GameRenderer(this.app);
    this.renderer.setMap(this.state);
    this.minimapDataUrl = this.renderer.getMinimapDataUrl();
    this.input.attach();
    this.running = true;
    this.lastTime = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  issueOrder(humanPlayerId: number, botVehicleId: number, role: Role): void {
    this.pendingOrders.set(humanPlayerId, { botVehicleId, role });
  }

  setMuted(m: boolean): void {
    this.audio.setMuted(m);
  }

  setPaused(p: boolean): void {
    this.paused = p;
  }

  get world(): WorldState {
    return this.state;
  }

  private loop = (time: number): void => {
    if (!this.running || this.destroyed) return;
    this.raf = requestAnimationFrame(this.loop);

    let frameDt = (time - this.lastTime) / 1000;
    this.lastTime = time;
    if (frameDt > 0.25) frameDt = 0.25;
    this.accumulator += frameDt;

    let steps = 0;
    if (!this.paused) {
      while (this.accumulator >= DT && steps < 5) {
        this.tick();
        this.accumulator -= DT;
        steps++;
      }
      if (steps === 5) this.accumulator = 0; // spiral of death guard
    }

    const alpha = Math.min(1, this.accumulator / DT);
    this.render(alpha, frameDt);

    // HUD updates ~15Hz
    this.hudTimer += frameDt;
    if (this.hudTimer >= 1 / 15) {
      this.hudTimer = 0;
      this.callbacks.onHud(this.buildHud());
    }
  };

  private tick(): void {
    const cmds: Command[] = this.humans.map((h, i) => {
      const cmd = this.input.buildCommand(h.playerId, h.keys, !h.splitscreen && i === 0);
      const order = this.pendingOrders.get(h.playerId);
      if (order) {
        cmd.order = order;
        this.pendingOrders.delete(h.playerId);
      }
      return cmd;
    });

    stepWorld(this.state, cmds);
    const events = drainEvents(this.state);
    this.renderer!.snapshot(this.state);

    for (const ev of events) {
      this.renderer!.onEvent(ev, this.state);
      this.audioOnEvent(ev);
      this.hudOnEvent(ev);
    }
  }

  private listenerPos(): { x: number; y: number } {
    // sound from the first human's perspective
    const v = this.state.vehicles.find((v) => v.playerId === this.humans[0]?.playerId);
    return v ? v.pos : { x: this.state.map.widthPx / 2, y: this.state.map.heightPx / 2 };
  }

  private audioOnEvent(ev: SimEvent): void {
    const pos = eventPos(ev);
    const lp = this.listenerPos();
    const dist = pos ? Math.hypot(pos.x - lp.x, pos.y - lp.y) : 0;
    this.audio.onEvent(ev, dist);
  }

  /* --------------------------- HUD messaging --------------------------- */

  private pushFeed(text: string, color = '#dfe3e8'): void {
    this.feed.push({ id: this.nextFeedId++, text, color, age: 0 });
    if (this.feed.length > 6) this.feed.shift();
  }

  private pushCenter(text: string, sub: string | undefined, color: string): void {
    this.center.push({ id: this.nextFeedId++, text, sub, color, age: 0 });
    if (this.center.length > 3) this.center.shift();
  }

  private vehicleName(id: number): string {
    return this.state.vehicles.find((v) => v.id === id)?.name ?? '???';
  }

  private hudOnEvent(ev: SimEvent): void {
    const teamCss = (t: number) => css(TEAM_COLORS[t]);
    switch (ev.t) {
      case 'death': {
        const victim = this.vehicleName(ev.vehicleId);
        if (ev.suicide || ev.killerId < 0) {
          this.pushFeed(`${victim} committed suicide`, '#9aa2ae');
        } else {
          const killer = this.state.vehicles.find((v) => v.id === ev.killerId);
          this.pushFeed(
            `${killer?.name ?? '???'} -> kill! ${victim}`,
            killer ? teamCss(killer.team) : '#dfe3e8',
          );
        }
        break;
      }
      case 'streak': {
        const name = STREAK_NAMES[ev.level] ?? 'Monster Kill';
        this.pushCenter(name, `${this.vehicleName(ev.vehicleId)}`, '#ffd24d');
        break;
      }
      case 'taunt': {
        const isToHuman = this.humans.some((h) => this.state.vehicles.find((v) => v.playerId === h.playerId)?.id === ev.toId);
        if (isToHuman) {
          this.pushCenter(`"${ev.text}"`, `— ${this.vehicleName(ev.fromId)}`, '#ff8a8a');
        } else {
          this.pushFeed(`${this.vehicleName(ev.fromId)}: ${ev.text}`, '#c9a0ff');
        }
        break;
      }
      case 'cowStolen': {
        const thief = this.state.vehicles.find((v) => v.id === ev.byId);
        const myTeam = thief?.team ?? -1;
        const isOurs = this.humans.some((h) => this.state.vehicles.find((v) => v.playerId === h.playerId)?.team === ev.cowTeam);
        if (isOurs) {
          this.pushCenter('YOUR COW HAS BEEN STOLEN!', `${thief?.name} took it`, '#ff5a5a');
        } else {
          this.pushFeed(`${thief?.name ?? '???'} stole ${TEAM_NAMES[ev.cowTeam]}'s cow`, teamCss(myTeam));
        }
        break;
      }
      case 'cowDropped':
        this.pushFeed(`${TEAM_NAMES[ev.cowTeam]}'s cow was dropped`, teamCss(ev.cowTeam));
        break;
      case 'cowReturned':
        this.pushFeed(`${TEAM_NAMES[ev.cowTeam]}'s cow returned to base`, teamCss(ev.cowTeam));
        break;
      case 'capture': {
        const scorer = this.state.vehicles.find((v) => v.id === ev.byId);
        this.pushCenter(
          `${TEAM_NAMES[ev.team].toUpperCase()} CAPTURED THE COW!`,
          `${scorer?.name ?? ''} — ${ev.captures}/${this.state.config.cowLimit}`,
          teamCss(ev.team),
        );
        break;
      }
      case 'gameOver': {
        if (ev.winner === null) {
          this.pushCenter("IT'S A DRAW!", 'Nobody gets the cow', '#dfe3e8');
        } else {
          this.pushCenter(`${TEAM_NAMES[ev.winner].toUpperCase()} ARE THE WINNERS`, 'Refresh or press Restart for another round', teamCss(ev.winner));
        }
        break;
      }
      case 'order': {
        const bot = this.state.vehicles.find((v) => v.id === ev.botVehicleId);
        this.pushFeed(`${bot?.name ?? 'Bot'} ordered to ${ev.role.toUpperCase()}`, '#9fd0ff');
        break;
      }
      case 'selfDestruct':
        this.pushFeed(`${this.vehicleName(ev.vehicleId)} is self-destructing!`, '#ff8a5a');
        break;
    }
  }

  /* ------------------------------ rendering ---------------------------- */

  private render(alpha: number, frameDt: number): void {
    const r = this.renderer!;
    const app = this.app!;
    r.render(this.state, alpha);
    r.fx.update(frameDt);

    const w = app.screen.width;
    const h = app.screen.height;
    const viewW = this.humans.length > 1 ? w / 2 : w;

    const baseZoom = this.humans.length > 1 ? BASE_ZOOM_2P : BASE_ZOOM_1P;
    const cameras: Camera[] = this.humans.map((hu) => {
      const v = this.state.vehicles.find((v) => v.playerId === hu.playerId);
      const pos = v ? v.pos : { x: this.state.map.widthPx / 2, y: this.state.map.heightPx / 2 };
      const speed = v && v.alive ? Math.hypot(v.vel.x, v.vel.y) : 0;
      const zoom = baseZoom * (1 - Math.min(speed, MAX_SPEED_ZOOM) / MAX_SPEED_ZOOM * SPEED_ZOOM_BONUS);
      return r.cameraFor(pos, this.state.map, viewW, h, zoom);
    });
    this.cameras = cameras;
    r.present(cameras, w, h);

    // engine sounds for viewport owners
    for (const hu of this.humans) {
      const v = this.state.vehicles.find((v) => v.playerId === hu.playerId);
      const speed = v && v.alive ? Math.hypot(v.vel.x, v.vel.y) : 0;
      const throttle = v && v.alive ? this.input.isDown(hu.keys.up) ? 1 : this.input.isDown(hu.keys.down) ? -1 : 0 : 0;
      this.audio.updateEngine(hu.playerId, speed, throttle, !!v && v.alive);
    }

    // age HUD messages
    for (const f of this.feed) f.age += frameDt;
    for (const c of this.center) c.age += frameDt;
    this.feed = this.feed.filter((f) => f.age < 6);
    this.center = this.center.filter((c) => c.age < 4.5);
  }

  private buildHud(): HudState {
    const s = this.state;
    return {
      phase: s.phase,
      countdownSec: Math.max(0, Math.ceil((s.countdownUntil - s.tick) / TICK_RATE)),
      timeLeftSec: s.endsAt > 0 ? Math.max(0, Math.ceil((s.endsAt - s.tick) / TICK_RATE)) : -1,
      winner: s.winner,
      cowLimit: s.config.cowLimit,
      teams: s.teams.map((t) => ({
        id: t.id,
        name: TEAM_NAMES[t.id],
        color: css(t.color),
        captures: t.captures,
        kills: t.kills,
      })),
      vehicles: s.vehicles.map((v) => ({
        id: v.id,
        playerId: v.playerId,
        name: v.name,
        team: v.team,
        kind: v.kind,
        isBot: v.isBot,
        alive: v.alive,
        hp: Math.ceil(v.hp),
        maxHp: v.maxHp,
        weapon: v.weapon,
        mines: v.minesActive,
        kills: v.kills,
        deaths: v.deaths,
        captures: v.captures,
        carryingCow: v.carryingCow,
        respawnIn: v.alive ? 0 : Math.max(0, (v.respawnAt - s.tick) / TICK_RATE),
        x: v.pos.x,
        y: v.pos.y,
        botRole: v.ai?.role,
        botOrderedRole: v.ai?.orderedRole ?? null,
      })),
      humans: this.humans.map((h) => h.playerId),
      cows: s.cows.map((c) => ({
        id: c.id,
        team: c.team,
        state: c.state,
        carrierName: c.carrierId >= 0 ? this.vehicleName(c.carrierId) : null,
        x: c.pos.x,
        y: c.pos.y,
      })),
      feed: [...this.feed],
      center: [...this.center],
      cameras: this.cameras,
      minimap: this.minimapDataUrl,
      paused: this.paused,
      mapWidth: s.map.widthPx,
      mapHeight: s.map.heightPx,
    };
  }

  destroy(): void {
    this.destroyed = true;
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.input.detach();
    this.audio.stopEngines();
    if (this.app) {
      this.app.destroy(true, { children: true, texture: true });
      this.app = null;
    }
  }
}

export { WEAPONS };
