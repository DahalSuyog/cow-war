import { Container, Graphics, Matrix, RenderTexture, Sprite, Text, TextStyle, Texture, type Application } from 'pixi.js';
import type { Vec2 } from '../sim/core/math';
import { lerp, angleLerp } from '../sim/core/math';
import type { WorldState } from '../sim/state';
import type { SimEvent, Vehicle } from '../sim/types';
import { VEHICLES } from '../sim/data/vehicles';
import { TEAM_COLORS } from '../sim/world';
import { EffectsManager } from './effects';
import { buildMapSprite, createTextures, type GameTextures } from './textures';

interface Snap {
  x: number;
  y: number;
  angle: number;
  turret: number;
}

interface VehicleView {
  root: Container;
  body: Sprite;
  turret: Sprite;
  shadow: Sprite;
  label: Text;
  hpBar: Graphics;
  cowIcon: Sprite;
  ring: Graphics;
}

interface EntityView {
  root: Container;
  main: Sprite;
  shadow?: Sprite;
}

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

const NAME_STYLE = new TextStyle({
  fontFamily: 'monospace',
  fontSize: 11,
  fill: 0xffffff,
  stroke: { color: 0x000000, width: 3 },
});

export class GameRenderer {
  private app: Application;
  private textures: GameTextures;
  readonly world = new Container();
  readonly fx: EffectsManager;

  private groundLayer = new Container();
  private wreckLayer = new Container();
  private mineLayer = new Container();
  private cowLayer = new Container();
  private vehicleLayer = new Container();
  private projLayer = new Container();

  private vehicleViews = new Map<number, VehicleView>();
  private cowViews = new Map<number, EntityView>();
  private projViews = new Map<number, EntityView>();
  private mineViews = new Map<number, EntityView>();
  private wreckViews = new Map<number, EntityView>();

  private prevSnap = new Map<number, Snap>();
  private curSnap = new Map<number, Snap>();

  private viewTextures: RenderTexture[] = [];
  private viewSprites: Sprite[] = [];
  private borderGfx = new Graphics();
  private minimapTexture?: RenderTexture;

  constructor(app: Application) {
    this.app = app;
    this.textures = createTextures(app.renderer);
    this.fx = new EffectsManager(this.textures);

    this.world.addChild(this.groundLayer);
    this.world.addChild(this.wreckLayer);
    this.world.addChild(this.mineLayer);
    this.world.addChild(this.cowLayer);
    this.world.addChild(this.vehicleLayer);
    this.world.addChild(this.projLayer);
    this.world.addChild(this.fx.container);
  }

  setMap(state: WorldState): void {
    this.groundLayer.removeChildren();
    const { container } = buildMapSprite(
      this.app.renderer,
      state.map.tiles,
      state.map.w,
      state.map.h,
      this.textures,
    );
    this.groundLayer.addChild(container);
    this.createMinimapTexture(state.map);
  }

  private createMinimapTexture(map: { widthPx: number; heightPx: number }): void {
    this.minimapTexture?.destroy(true);
    const width = 200;
    const height = Math.max(40, Math.round(width * (map.heightPx / map.widthPx)));
    const rt = RenderTexture.create({ width, height });
    const m = new Matrix();
    m.scale(width / map.widthPx, height / map.heightPx);
    this.app.renderer.render({ container: this.groundLayer, target: rt, transform: m, clear: true });
    this.minimapTexture = rt;
  }

  getMinimapDataUrl(): string | undefined {
    if (!this.minimapTexture) return undefined;
    const canvas = this.app.renderer.extract.canvas(this.minimapTexture) as HTMLCanvasElement;
    return canvas.toDataURL('image/png');
  }

  /** Called once per sim tick — snapshots entity transforms for interpolation. */
  snapshot(state: WorldState): void {
    this.prevSnap = this.curSnap;
    this.curSnap = new Map();
    const snap = (id: number, x: number, y: number, angle: number, turret: number) => {
      this.curSnap.set(id, { x, y, angle, turret });
    };
    for (const v of state.vehicles) snap(v.id, v.pos.x, v.pos.y, v.angle, v.turret);
    for (const c of state.cows) snap(c.id + 100000, c.pos.x, c.pos.y, c.angle, 0);
    for (const p of state.projectiles) {
      this.curSnap.set(p.id + 200000, {
        x: p.pos.x,
        y: p.pos.y,
        angle: Math.atan2(p.vel.y, p.vel.x),
        turret: 0,
      });
    }
  }

  private interp(id: number, alpha: number): Snap | undefined {
    const cur = this.curSnap.get(id);
    if (!cur) return undefined;
    const prev = this.prevSnap.get(id) ?? cur;
    return {
      x: lerp(prev.x, cur.x, alpha),
      y: lerp(prev.y, cur.y, alpha),
      angle: angleLerp(prev.angle, cur.angle, alpha),
      turret: angleLerp(prev.turret, cur.turret, alpha),
    };
  }

  /** Per-frame sync of views with sim state. */
  render(state: WorldState, alpha: number): void {
    this.syncVehicles(state, alpha);
    this.syncCows(state, alpha);
    this.syncProjectiles(state, alpha);
    this.syncMines(state);
    this.syncWrecks(state);
  }

  /* ------------------------------ vehicles ------------------------------ */

  private makeVehicleView(v: Vehicle): VehicleView {
    const root = new Container();
    const teamColor = TEAM_COLORS[v.team];

    const shadow = new Sprite(this.textures.shadow);
    shadow.anchor.set(0.5);
    shadow.x = 7;
    shadow.y = 9;
    shadow.scale.set(VEHICLES[v.kind].radius / 22);

    const body = new Sprite(this.textures.body[v.kind]);
    body.anchor.set(0.5);
    body.tint = teamColor;

    const turret = new Sprite(this.textures.turret[v.kind]);
    turret.anchor.set(0.5);
    turret.tint = teamColor;

    const ring = new Graphics();
    ring.circle(0, 0, VEHICLES[v.kind].radius + 6).stroke({ width: 2.5, color: teamColor, alpha: 0.9 });
    ring.visible = false;

    const label = new Text({ text: v.name, style: NAME_STYLE });
    label.anchor.set(0.5, 1);
    label.y = -VEHICLES[v.kind].radius - 8;
    label.tint = teamColor;

    const hpBar = new Graphics();

    const cowIcon = new Sprite(this.textures.cow);
    cowIcon.anchor.set(0.5);
    cowIcon.scale.set(0.45);
    cowIcon.y = -VEHICLES[v.kind].radius - 16;
    cowIcon.visible = false;

    root.addChild(shadow, body, turret, ring, hpBar, cowIcon, label);
    return { root, body, turret, shadow, label, hpBar, cowIcon, ring };
  }

  private syncVehicles(state: WorldState, alpha: number): void {
    const seen = new Set<number>();
    for (const v of state.vehicles) {
      if (!v.alive) continue;
      seen.add(v.id);
      let view = this.vehicleViews.get(v.id);
      if (!view) {
        view = this.makeVehicleView(v);
        this.vehicleViews.set(v.id, view);
        this.vehicleLayer.addChild(view.root);
      }
      const s = this.interp(v.id, alpha);
      if (!s) continue;
      view.root.x = s.x;
      view.root.y = s.y;
      view.body.rotation = s.angle;
      view.turret.rotation = s.angle + s.turret;
      view.shadow.rotation = 0;

      // carried cow indicator
      view.cowIcon.visible = v.carryingCow >= 0;
      view.ring.visible = v.carryingCow >= 0;
      if (view.ring.visible) {
        const pulse = 1 + Math.sin(state.tick * 0.15) * 0.08;
        view.ring.scale.set(pulse);
      }

      // hp bar only when damaged
      const ratio = v.hp / v.maxHp;
      view.hpBar.clear();
      if (ratio < 0.999) {
        const w = 34;
        const y = VEHICLES[v.kind].radius + 6;
        view.hpBar.rect(-w / 2, y, w, 4).fill({ color: 0x000000, alpha: 0.6 });
        const c = ratio > 0.5 ? 0x6ddf6d : ratio > 0.25 ? 0xffd24d : 0xff5a5a;
        view.hpBar.rect(-w / 2, y, w * Math.max(0, ratio), 4).fill({ color: c });
      }

      // self-destruct warning flash
      if (v.selfDestructAt >= 0) {
        view.body.tint = (state.tick >> 1) % 2 === 0 ? 0xffffff : 0xff3030;
      } else {
        view.body.tint = TEAM_COLORS[v.team];
      }
    }
    for (const [id, view] of this.vehicleViews) {
      if (!seen.has(id)) {
        this.vehicleLayer.removeChild(view.root);
        this.vehicleViews.delete(id);
      }
    }
  }

  /* -------------------------------- cows -------------------------------- */

  private syncCows(state: WorldState, alpha: number): void {
    const seen = new Set<number>();
    for (const c of state.cows) {
      seen.add(c.id);
      let view = this.cowViews.get(c.id);
      if (!view) {
        const root = new Container();
        const shadow = new Sprite(this.textures.shadow);
        shadow.anchor.set(0.5);
        shadow.scale.set(0.55);
        shadow.x = 4;
        shadow.y = 5;
        const main = new Sprite(this.textures.cow);
        main.anchor.set(0.5);
        root.addChild(shadow, main);
        view = { root, main, shadow };
        this.cowViews.set(c.id, view);
        this.cowLayer.addChild(root);
      }
      if (c.state === 'carried') {
        // hidden — the carrier wears the cow icon
        view.root.visible = false;
        continue;
      }
      view.root.visible = true;
      const s = this.interp(c.id + 100000, alpha);
      if (!s) continue;
      view.root.x = s.x;
      view.root.y = s.y;
      view.main!.rotation = s.angle;
      // dropped cows blink softly
      view.main!.alpha = c.state === 'dropped' ? 0.75 + Math.sin(state.tick * 0.2) * 0.25 : 1;
    }
    for (const [id, view] of this.cowViews) {
      if (!seen.has(id)) {
        this.cowLayer.removeChild(view.root);
        this.cowViews.delete(id);
      }
    }
  }

  /* ---------------------------- projectiles ----------------------------- */

  private syncProjectiles(state: WorldState, alpha: number): void {
    const seen = new Set<number>();
    for (const p of state.projectiles) {
      seen.add(p.id);
      let view = this.projViews.get(p.id);
      if (!view) {
        const root = new Container();
        const tex =
          p.kind === 'cluster' && p.bomblet ? this.textures.projectile.cluster : this.textures.projectile[p.kind];
        const main = new Sprite(tex);
        main.anchor.set(0.5);
        if (p.kind === 'guided') main.tint = 0x9fd0ff;
        if (p.bomblet) main.scale.set(0.6);
        root.addChild(main);
        view = { root, main };
        this.projViews.set(p.id, view);
        this.projLayer.addChild(root);
      }
      const s = this.interp(p.id + 200000, alpha);
      if (!s) continue;
      view.root.x = s.x;
      view.root.y = s.y;
      view.main!.rotation = s.angle;
      if (p.kind === 'bfg') {
        const pulse = 1 + Math.sin(state.tick * 0.3) * 0.15;
        view.main!.scale.set(pulse);
      }
    }
    for (const [id, view] of this.projViews) {
      if (!seen.has(id)) {
        this.projLayer.removeChild(view.root);
        this.projViews.delete(id);
      }
    }
  }

  /* ------------------------------- mines -------------------------------- */

  private syncMines(state: WorldState): void {
    const seen = new Set<number>();
    for (const m of state.mines) {
      seen.add(m.id);
      let view = this.mineViews.get(m.id);
      if (!view) {
        const root = new Container();
        const shadow = new Sprite(this.textures.shadow);
        shadow.anchor.set(0.5);
        shadow.scale.set(0.3);
        shadow.x = 3;
        shadow.y = 4;
        const main = new Sprite(this.textures.mine);
        main.anchor.set(0.5);
        root.addChild(shadow, main);
        view = { root, main };
        this.mineViews.set(m.id, view);
        this.mineLayer.addChild(root);
      }
      view.root.x = m.pos.x;
      view.root.y = m.pos.y;
      // armed mines blink red
      view.main!.alpha = state.tick >= m.armAt ? 0.7 + ((state.tick >> 3) % 2) * 0.3 : 0.5;
    }
    for (const [id, view] of this.mineViews) {
      if (!seen.has(id)) {
        this.mineLayer.removeChild(view.root);
        this.mineViews.delete(id);
      }
    }
  }

  /* ------------------------------- wrecks ------------------------------- */

  private syncWrecks(state: WorldState): void {
    const seen = new Set<number>();
    for (const w of state.wrecks) {
      seen.add(w.id);
      let view = this.wreckViews.get(w.id);
      if (!view) {
        const root = new Container();
        const shadow = new Sprite(this.textures.shadow);
        shadow.anchor.set(0.5);
        shadow.x = 7;
        shadow.y = 9;
        shadow.alpha = 0.5;
        const main = new Sprite(this.textures.wreck[w.kind]);
        main.anchor.set(0.5);
        main.tint = 0x2e2e2e;
        main.alpha = 0.85;
        root.addChild(shadow, main);
        root.x = w.pos.x;
        root.y = w.pos.y;
        main.rotation = w.angle;
        view = { root, main };
        this.wreckViews.set(w.id, view);
        this.wreckLayer.addChild(root);
      }
      const remain = w.fadeAt - state.tick;
      view.root.alpha = Math.min(1, remain / 240);
    }
    for (const [id, view] of this.wreckViews) {
      if (!seen.has(id)) {
        this.wreckLayer.removeChild(view.root);
        this.wreckViews.delete(id);
      }
    }
  }

  /* ------------------------------- events ------------------------------- */

  onEvent(ev: SimEvent, state: WorldState): void {
    switch (ev.t) {
      case 'fire':
        this.fx.muzzle(ev.pos);
        if (ev.kind === 'bfg') this.fx.spawn(ev.pos, 0x7dff9e, { count: 8, speed: 140, life: 0.4, size: 2 });
        break;
      case 'hit':
        this.fx.hit(ev.pos);
        break;
      case 'explosion':
        this.fx.explosion(ev.pos, ev.radius, ev.big);
        break;
      case 'bfgDetonate':
        this.fx.bfg(ev.pos);
        break;
      case 'rail':
        this.fx.railBeam(ev.from, ev.to, TEAM_COLORS[ev.team]);
        break;
      case 'death':
        this.fx.spawn(ev.pos, 0xffffff, { count: 16, speed: 260, life: 0.6, size: 2 });
        break;
      case 'respawn':
        this.fx.respawn(ev.pos);
        break;
      case 'capture': {
        const team = state.teams[ev.team];
        this.fx.captureBurst(team.baseCenter, team.color);
        break;
      }
      case 'cowReturned': {
        const cow = state.cows.find((c) => c.id === ev.cowId);
        if (cow) this.fx.spawn(cow.pos, 0xffffff, { count: 10, speed: 120, life: 0.5, size: 1.4 });
        break;
      }
      case 'mineDrop':
        break;
    }
  }

  /* ------------------------------ viewports ----------------------------- */

  /** Render the world into N viewport textures and present side by side. */
  present(cameras: Camera[], screenW: number, screenH: number): void {
    const n = cameras.length;
    const viewW = n === 1 ? screenW : Math.floor(screenW / 2);
    const viewH = screenH;

    // (re)allocate render textures if layout changed
    if (
      this.viewTextures.length !== n ||
      this.viewTextures[0].width !== viewW ||
      this.viewTextures[0].height !== viewH
    ) {
      for (const rt of this.viewTextures) rt.destroy(true);
      for (const s of this.viewSprites) s.destroy();
      this.viewTextures = [];
      this.viewSprites = [];
      this.app.stage.removeChildren();
      for (let i = 0; i < n; i++) {
        const rt = RenderTexture.create({ width: viewW, height: viewH });
        const sprite = new Sprite(rt);
        sprite.x = i * viewW;
        this.app.stage.addChild(sprite);
        this.viewTextures.push(rt);
        this.viewSprites.push(sprite);
      }
      this.app.stage.addChild(this.borderGfx);
    }

    for (let i = 0; i < n; i++) {
      const cam = cameras[i];
      const tx = viewW / 2 - (cam.x + this.fx.shakeX) * cam.zoom;
      const ty = viewH / 2 - (cam.y + this.fx.shakeY) * cam.zoom;
      const m = new Matrix();
      m.set(cam.zoom, 0, 0, cam.zoom, tx, ty);
      this.app.renderer.render({ container: this.world, target: this.viewTextures[i], transform: m, clear: true });
    }

    // separator line for splitscreen
    this.borderGfx.clear();
    if (n > 1) {
      this.borderGfx.rect(viewW - 1, 0, 2, viewH).fill({ color: 0x111111 });
      this.borderGfx.rect(viewW - 0.5, 0, 1, viewH).fill({ color: 0x555555, alpha: 0.6 });
    }
  }

  /** Default camera for a tracked position. */
  cameraFor(pos: Vec2, map: { widthPx: number; heightPx: number }, viewW: number, viewH: number, zoom = 1): Camera {
    const halfW = viewW / 2 / zoom;
    const halfH = viewH / 2 / zoom;
    const x = map.widthPx <= halfW * 2 ? map.widthPx / 2 : Math.min(Math.max(pos.x, halfW), map.widthPx - halfW);
    const y = map.heightPx <= halfH * 2 ? map.heightPx / 2 : Math.min(Math.max(pos.y, halfH), map.heightPx - halfH);
    return { x, y, zoom };
  }
}
