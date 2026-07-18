import { Container, Graphics, Sprite } from 'pixi.js';
import type { GameTextures } from './textures';
import type { Vec2 } from '../sim/core/math';

/** Render-side juice: particles, shockwaves, rail beams, screen shake.
 *  Purely cosmetic — never touches the sim. */

interface Particle {
  s: Sprite;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  drag: number;
  gravity: number;
}

interface Beam {
  g: Graphics;
  life: number;
  maxLife: number;
}

interface Ring {
  s: Sprite;
  life: number;
  maxLife: number;
  maxScale: number;
}

export class EffectsManager {
  readonly container = new Container();
  private textures: GameTextures;
  private particles: Particle[] = [];
  private beams: Beam[] = [];
  private rings: Ring[] = [];
  private pool: Sprite[] = [];
  shakeX = 0;
  shakeY = 0;
  private shakeMag = 0;

  constructor(textures: GameTextures) {
    this.textures = textures;
  }

  private getSprite(): Sprite {
    const s = this.pool.pop() ?? new Sprite(this.textures.glow);
    s.anchor.set(0.5);
    return s;
  }

  spawn(
    pos: Vec2,
    color: number,
    opts: Partial<{ count: number; speed: number; life: number; size: number; spread: number; gravity: number; additive: boolean }> = {},
  ): void {
    const count = opts.count ?? 10;
    const speed = opts.speed ?? 220;
    const life = opts.life ?? 0.5;
    const size = opts.size ?? 1;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.3 + Math.random() * 0.7);
      const s = this.getSprite();
      s.tint = color;
      s.alpha = 1;
      s.x = pos.x;
      s.y = pos.y;
      s.blendMode = 'add';
      const sc = size * (0.5 + Math.random() * 0.7);
      s.scale.set(sc);
      this.container.addChild(s);
      this.particles.push({
        s,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: life * (0.6 + Math.random() * 0.8),
        maxLife: life,
        startScale: sc,
        endScale: sc * 0.15,
        drag: 3,
        gravity: opts.gravity ?? 0,
      });
    }
  }

  explosion(pos: Vec2, radius: number, big: boolean): void {
    const scale = radius / 90;
    this.spawn(pos, 0xffd24d, { count: big ? 26 : 12, speed: 300 * scale, life: 0.55, size: 2.2 * scale });
    this.spawn(pos, 0xff7a3c, { count: big ? 20 : 8, speed: 200 * scale, life: 0.7, size: 2.8 * scale });
    this.spawn(pos, 0x555555, { count: big ? 12 : 5, speed: 90 * scale, life: 1.1, size: 3.2 * scale });
    this.shockwave(pos, radius * 2.2, big ? 0xffffff : 0xffcc88);
    this.addShake(big ? 14 : 6);
  }

  bfg(pos: Vec2): void {
    this.spawn(pos, 0x7dff9e, { count: 60, speed: 520, life: 0.9, size: 3.4 });
    this.spawn(pos, 0xd6ffe0, { count: 30, speed: 260, life: 1.2, size: 4.5 });
    this.shockwave(pos, 420, 0x9dffb4);
    this.addShake(22);
  }

  muzzle(pos: Vec2, color = 0xfff2b0): void {
    this.spawn(pos, color, { count: 3, speed: 90, life: 0.12, size: 1.1 });
  }

  hit(pos: Vec2): void {
    this.spawn(pos, 0xffe08a, { count: 5, speed: 160, life: 0.25, size: 0.9 });
  }

  respawn(pos: Vec2): void {
    this.spawn(pos, 0x9fd0ff, { count: 14, speed: 140, life: 0.6, size: 1.6 });
  }

  captureBurst(pos: Vec2, color: number): void {
    this.spawn(pos, color, { count: 40, speed: 380, life: 0.9, size: 2.4 });
    this.spawn(pos, 0xffffff, { count: 20, speed: 200, life: 1.1, size: 2.0 });
    this.shockwave(pos, 260, color);
  }

  railBeam(from: Vec2, to: Vec2, color: number): void {
    const g = new Graphics();
    g.moveTo(from.x, from.y).lineTo(to.x, to.y).stroke({ width: 4, color: 0xffffff, alpha: 0.95 });
    g.moveTo(from.x, from.y).lineTo(to.x, to.y).stroke({ width: 10, color, alpha: 0.35 });
    this.container.addChild(g);
    this.beams.push({ g, life: 0.35, maxLife: 0.35 });
    this.spawn(to, color, { count: 8, speed: 200, life: 0.4, size: 1.6 });
  }

  shockwave(pos: Vec2, maxRadius: number, color: number): void {
    const s = new Sprite(this.textures.ring);
    s.anchor.set(0.5);
    s.x = pos.x;
    s.y = pos.y;
    s.tint = color;
    s.scale.set(0.1);
    s.alpha = 0.9;
    this.container.addChild(s);
    this.rings.push({ s, life: 0.45, maxLife: 0.45, maxScale: maxRadius / 128 });
  }

  addShake(mag: number): void {
    this.shakeMag = Math.min(26, this.shakeMag + mag);
  }

  update(dt: number): void {
    // particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.container.removeChild(p.s);
        this.pool.push(p.s);
        this.particles.splice(i, 1);
        continue;
      }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy *= d;
      p.vy += p.gravity * dt;
      p.s.x += p.vx * dt;
      p.s.y += p.vy * dt;
      const t = p.life / p.maxLife;
      p.s.alpha = t;
      const sc = p.endScale + (p.startScale - p.endScale) * t;
      p.s.scale.set(sc);
    }
    // beams
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= dt;
      b.g.alpha = Math.max(0, b.life / b.maxLife);
      if (b.life <= 0) {
        this.container.removeChild(b.g);
        b.g.destroy();
        this.beams.splice(i, 1);
      }
    }
    // rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const t = 1 - r.life / r.maxLife;
      r.s.scale.set(0.1 + (r.maxScale - 0.1) * t);
      r.s.alpha = 0.9 * (1 - t);
      if (r.life <= 0) {
        this.container.removeChild(r.s);
        this.rings.splice(i, 1);
      }
    }
    // shake decay
    this.shakeMag *= Math.exp(-6 * dt);
    if (this.shakeMag < 0.1) this.shakeMag = 0;
    this.shakeX = (Math.random() * 2 - 1) * this.shakeMag;
    this.shakeY = (Math.random() * 2 - 1) * this.shakeMag;
  }
}
