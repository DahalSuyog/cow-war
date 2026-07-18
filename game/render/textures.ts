import { Container, FillGradient, Graphics, Sprite, Texture, type Renderer } from 'pixi.js';
import { TILE } from '../sim/core/constants';
import type { TerrainId } from '../sim/data/terrain';
import type { VehicleKind, WeaponId } from '../sim/types';
import { TEAM_COLORS } from '../sim/world';

/**
 * All textures are generated procedurally at boot — no asset downloads.
 * The 2.5D feel comes from gradient bevels (light top / dark side) and
 * offset soft shadows.
 */

export interface GameTextures {
  tiles: Record<TerrainId, Texture>;
  body: Record<VehicleKind, Texture>;
  turret: Record<VehicleKind, Texture>;
  wreck: Record<VehicleKind, Texture>;
  cow: Texture;
  projectile: Record<string, Texture>;
  mine: Texture;
  shadow: Texture;
  glow: Texture;
  ring: Texture;
}

const rgba = (hex: number, alpha: number): string => {
  const r = (hex >> 16) & 0xff;
  const g = (hex >> 8) & 0xff;
  const b = hex & 0xff;
  return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
};

/** Linear gradient in shape-local space (0-1 coords): (x0,y0) → (x1,y1). */
function grad(
  stops: { offset: number; color: number; alpha?: number }[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): FillGradient {
  return new FillGradient({
    type: 'linear',
    start: { x: x0, y: y0 },
    end: { x: x1, y: y1 },
    colorStops: stops.map((s) => ({ offset: s.offset, color: rgba(s.color, s.alpha ?? 1) })),
  });
}

/** Radial gradient centred in shape-local space. */
function radial(
  _cx: number,
  _cy: number,
  _r0: number,
  _r1: number,
  stops: { offset: number; color: number; alpha?: number }[],
): FillGradient {
  return new FillGradient({
    type: 'radial',
    center: { x: 0.5, y: 0.5 },
    innerRadius: 0.02,
    outerCenter: { x: 0.5, y: 0.5 },
    outerRadius: 0.5,
    colorStops: stops.map((s) => ({ offset: s.offset, color: rgba(s.color, s.alpha ?? 1) })),
  });
}

/* ------------------------------ tiles ------------------------------ */

function noise(g: Graphics, w: number, h: number, n: number, color: number, alphaMin: number, alphaMax: number, rnd: () => number): void {
  for (let i = 0; i < n; i++) {
    const a = alphaMin + rnd() * (alphaMax - alphaMin);
    g.circle(rnd() * w, rnd() * h, 0.8 + rnd() * 1.8).fill({ color, alpha: a });
  }
}

// deterministic pseudo-random for tile detail
function seeded(i: number): () => number {
  let s = i * 9301 + 49297;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function drawTile(id: TerrainId): Graphics {
  const g = new Graphics();
  const T = TILE;
  const rnd = seeded(id.length * 7 + id.charCodeAt(0));

  switch (id) {
    case 'grass':
      g.rect(0, 0, T, T).fill(0x3f7a35);
      noise(g, T, T, 26, 0x4c8a40, 0.25, 0.6, rnd);
      noise(g, T, T, 14, 0x35682c, 0.2, 0.5, rnd);
      break;
    case 'desert':
      g.rect(0, 0, T, T).fill(0xc2a05a);
      noise(g, T, T, 24, 0xd0b06a, 0.25, 0.5, rnd);
      noise(g, T, T, 10, 0xa8894a, 0.2, 0.45, rnd);
      break;
    case 'road':
      g.rect(0, 0, T, T).fill(0x565a60);
      noise(g, T, T, 16, 0x60646b, 0.3, 0.6, rnd);
      g.rect(0, T / 2 - 2, T, 4).fill({ color: 0xd8c85a, alpha: 0.85 });
      break;
    case 'ice':
      g.rect(0, 0, T, T).fill(0x9fc8dd);
      g.poly([8, 40, 26, 22, 44, 34, 30, 48]).fill({ color: 0xffffff, alpha: 0.18 });
      g.poly([30, 10, 52, 18, 40, 30]).fill({ color: 0xffffff, alpha: 0.14 });
      noise(g, T, T, 10, 0xffffff, 0.15, 0.35, rnd);
      break;
    case 'snow':
      g.rect(0, 0, T, T).fill(0xe6edf3);
      noise(g, T, T, 20, 0xffffff, 0.3, 0.6, rnd);
      noise(g, T, T, 10, 0xc9d6e2, 0.25, 0.5, rnd);
      break;
    case 'water': {
      g.rect(0, 0, T, T).fill(0x1f5f8a);
      // wave bands
      for (let y = 6; y < T; y += 14) {
        g.moveTo(0, y);
        for (let x = 0; x <= T; x += 8) {
          g.lineTo(x, y + Math.sin((x + y) * 0.35) * 3);
        }
        g.stroke({ width: 2, color: 0x3f82b5, alpha: 0.5 });
      }
      noise(g, T, T, 8, 0x6fb2dd, 0.15, 0.3, rnd);
      break;
    }
    case 'bunker': {
      // raised block: light top face, dark side, hard outline
      g.rect(0, 0, T, T).fill(0x2c2e33);
      g.rect(3, 3, T - 6, T - 6).fill(grad([
        { offset: 0, color: 0x8a8f99 },
        { offset: 1, color: 0x54575e },
      ], 0, 0, 0, 1));
      g.rect(3, 3, T - 6, 5).fill({ color: 0xb9bec8, alpha: 0.8 });
      g.rect(3, 3, 5, T - 6).fill({ color: 0x9aa0ab, alpha: 0.6 });
      g.rect(T - 8, 6, 5, T - 9).fill({ color: 0x33353a, alpha: 0.7 });
      g.rect(6, T - 8, T - 9, 5).fill({ color: 0x3a3d43, alpha: 0.7 });
      noise(g, T, T, 10, 0x6d727c, 0.2, 0.4, rnd);
      break;
    }
    case 'rock': {
      g.rect(0, 0, T, T).fill(0x5a4632);
      g.poly([10, 44, 20, 18, 44, 12, 56, 34, 46, 54, 22, 56]).fill(grad([
        { offset: 0, color: 0x9b8564 },
        { offset: 1, color: 0x5f4c36 },
      ], 0, 0, 1, 1));
      g.poly([20, 18, 44, 12, 40, 26, 24, 30]).fill({ color: 0xc4ad82, alpha: 0.5 });
      break;
    }
    case 'spawn': {
      g.rect(0, 0, T, T).fill(0x3f7a35);
      noise(g, T, T, 20, 0x4c8a40, 0.25, 0.5, rnd);
      g.circle(T / 2, T / 2, 16).stroke({ width: 3, color: 0xffffff, alpha: 0.55 });
      g.circle(T / 2, T / 2, 7).stroke({ width: 3, color: 0xffffff, alpha: 0.55 });
      break;
    }
    case 'base0':
    case 'base1':
    case 'base2':
    case 'base3': {
      const team = Number(id.slice(4));
      const c = TEAM_COLORS[team];
      g.rect(0, 0, T, T).fill(0x3d434c);
      g.rect(2, 2, T - 4, T - 4).fill({ color: c, alpha: 0.28 });
      g.rect(2, 2, T - 4, T - 4).stroke({ width: 2, color: c, alpha: 0.9 });
      // flag pole emblem
      g.rect(T / 2 - 2, T / 2 - 12, 3, 22).fill({ color: 0xdfe3e8, alpha: 0.9 });
      g.poly([T / 2 + 1, T / 2 - 12, T / 2 + 14, T / 2 - 7, T / 2 + 1, T / 2 - 2]).fill({ color: c });
      break;
    }
  }
  return g;
}

/* ----------------------------- vehicles ---------------------------- */

function drawTankBody(): Graphics {
  const g = new Graphics();
  // facing +x. tracks
  g.roundRect(6, 4, 46, 14, 4).fill(0x22252a);
  g.roundRect(6, 34, 46, 14, 4).fill(0x22252a);
  for (let x = 9; x < 50; x += 7) {
    g.rect(x, 5, 3, 12).fill(0x3a3e45);
    g.rect(x, 35, 3, 12).fill(0x3a3e45);
  }
  // hull with bevel (light top-left, dark bottom-right)
  g.roundRect(8, 14, 42, 24, 5).fill(grad([
    { offset: 0, color: 0xf2f4f6 },
    { offset: 0.55, color: 0xb9bfc6 },
    { offset: 1, color: 0x7d838c },
  ], 0, 0, 1, 1));
  g.roundRect(8, 14, 42, 24, 5).stroke({ width: 1.5, color: 0x2f3237, alpha: 0.7 });
  // front plate highlight
  g.poly([50, 18, 54, 26, 50, 34]).fill({ color: 0xffffff, alpha: 0.35 });
  return g;
}

function drawTankTurret(): Graphics {
  const g = new Graphics();
  // barrel
  g.rect(20, 23, 34, 6).fill(grad([
    { offset: 0, color: 0xd6dae0 },
    { offset: 1, color: 0x8a9098 },
  ], 0, 0, 0, 1));
  g.rect(50, 22, 7, 8).fill(0x3a3e45); // muzzle brake
  // turret dome
  g.circle(20, 26, 14).fill(grad([
    { offset: 0, color: 0xf6f8fa },
    { offset: 1, color: 0x878d96 },
  ], 0, 0, 1, 1));
  g.circle(20, 26, 14).stroke({ width: 1.5, color: 0x2f3237, alpha: 0.6 });
  g.circle(16, 22, 5).fill({ color: 0xffffff, alpha: 0.5 });
  return g;
}

function drawHummerBody(): Graphics {
  const g = new Graphics();
  // wheels
  g.roundRect(8, 2, 12, 8, 2).fill(0x1d1f23);
  g.roundRect(36, 2, 12, 8, 2).fill(0x1d1f23);
  g.roundRect(8, 42, 12, 8, 2).fill(0x1d1f23);
  g.roundRect(36, 42, 12, 8, 2).fill(0x1d1f23);
  // body
  g.roundRect(4, 8, 48, 36, 6).fill(grad([
    { offset: 0, color: 0xf4f6f8 },
    { offset: 0.5, color: 0xc3c9d0 },
    { offset: 1, color: 0x878d96 },
  ], 0, 0, 1, 1));
  g.roundRect(4, 8, 48, 36, 6).stroke({ width: 1.5, color: 0x2f3237, alpha: 0.7 });
  // windshield + windows (dark, not tinted much)
  g.poly([34, 13, 44, 15, 44, 37, 34, 39]).fill({ color: 0x22262e, alpha: 0.9 });
  g.rect(14, 13, 14, 5).fill({ color: 0x2a2f38, alpha: 0.85 });
  g.rect(14, 34, 14, 5).fill({ color: 0x2a2f38, alpha: 0.85 });
  // hood highlight
  g.poly([44, 15, 50, 18, 50, 34, 44, 37]).fill({ color: 0xffffff, alpha: 0.28 });
  return g;
}

function drawHummerTurret(): Graphics {
  const g = new Graphics();
  g.rect(18, 24, 30, 4).fill(grad([
    { offset: 0, color: 0xd6dae0 },
    { offset: 1, color: 0x8a9098 },
  ], 0, 0, 0, 1));
  g.circle(18, 26, 9).fill(grad([
    { offset: 0, color: 0xf6f8fa },
    { offset: 1, color: 0x878d96 },
  ], 0, 0, 1, 1));
  g.circle(18, 26, 9).stroke({ width: 1.5, color: 0x2f3237, alpha: 0.6 });
  return g;
}

function drawHoverBody(): Graphics {
  const g = new Graphics();
  // skirt (inflated rubber outline)
  g.ellipse(28, 26, 26, 20).fill(0x2b2e33);
  g.ellipse(28, 26, 23, 17).fill(grad([
    { offset: 0, color: 0xeef1f4 },
    { offset: 0.6, color: 0xb4bac2 },
    { offset: 1, color: 0x7d838c },
  ], 0, 0, 1, 1));
  // rear fans (the things that block the turret!)
  g.circle(8, 16, 7).fill(0x22252a);
  g.circle(8, 36, 7).fill(0x22252a);
  g.circle(8, 16, 5).fill(0x565d68);
  g.circle(8, 36, 5).fill(0x565d68);
  for (let a = 0; a < 3; a++) {
    const ang = (a / 3) * Math.PI * 2;
    g.poly([
      8, 16,
      8 + Math.cos(ang) * 5, 16 + Math.sin(ang) * 5,
      8 + Math.cos(ang + 0.5) * 5, 16 + Math.sin(ang + 0.5) * 5,
    ]).fill({ color: 0x9aa2ae, alpha: 0.8 });
    g.poly([
      8, 36,
      8 + Math.cos(ang) * 5, 36 + Math.sin(ang) * 5,
      8 + Math.cos(ang + 0.5) * 5, 36 + Math.sin(ang + 0.5) * 5,
    ]).fill({ color: 0x9aa2ae, alpha: 0.8 });
  }
  // cockpit
  g.ellipse(30, 26, 10, 8).fill({ color: 0x22262e, alpha: 0.9 });
  g.ellipse(32, 24, 5, 4).fill({ color: 0x7fb7dd, alpha: 0.6 });
  // nose highlight
  g.ellipse(44, 26, 6, 10).fill({ color: 0xffffff, alpha: 0.25 });
  return g;
}

function drawHoverTurret(): Graphics {
  const g = new Graphics();
  g.rect(20, 24, 26, 5).fill(grad([
    { offset: 0, color: 0xd6dae0 },
    { offset: 1, color: 0x8a9098 },
  ], 0, 24, 0, 29));
  g.circle(20, 26, 8).fill(grad([
    { offset: 0, color: 0xf6f8fa },
    { offset: 1, color: 0x878d96 },
  ], 0, 0, 1, 1));
  g.circle(20, 26, 8).stroke({ width: 1.5, color: 0x2f3237, alpha: 0.6 });
  return g;
}

/* -------------------------------- cow ------------------------------ */

function drawCow(): Graphics {
  const g = new Graphics();
  // facing +x — top-down cow
  g.ellipse(26, 26, 18, 12).fill(0xf5eeda); // body
  g.ellipse(26, 26, 18, 12).stroke({ width: 1.5, color: 0x4a4034, alpha: 0.6 });
  // spots
  g.ellipse(19, 21, 7, 5).fill(0x2e2a24);
  g.ellipse(32, 30, 6, 5).fill(0x2e2a24);
  g.ellipse(29, 19, 4, 3.5).fill(0x2e2a24);
  // head
  g.circle(44, 26, 8.5).fill(0xf5eeda);
  g.circle(44, 26, 8.5).stroke({ width: 1.5, color: 0x4a4034, alpha: 0.6 });
  // muzzle (big pink snout)
  g.ellipse(48.5, 26, 4.5, 5.5).fill(0xe8a9a0);
  g.circle(50, 24, 0.9).fill(0x7a4a44);
  g.circle(50, 28, 0.9).fill(0x7a4a44);
  // horns
  g.poly([42, 19, 45, 13, 46.5, 20]).fill(0xd8cfb8);
  g.poly([42, 33, 45, 39, 46.5, 32]).fill(0xd8cfb8);
  // ears
  g.ellipse(39, 18.5, 4, 2.5).fill(0xe8e0cc);
  g.ellipse(39, 33.5, 4, 2.5).fill(0xe8e0cc);
  // eyes
  g.circle(45, 22.5, 1.1).fill(0x2e2a24);
  g.circle(45, 29.5, 1.1).fill(0x2e2a24);
  // tail
  g.moveTo(9, 26).lineTo(3, 26).stroke({ width: 2, color: 0x4a4034 });
  g.circle(2.5, 26, 2.2).fill(0x2e2a24);
  // legs (top-down hints)
  g.rect(16, 12, 6, 4).fill(0xe8e0cc);
  g.rect(32, 12, 6, 4).fill(0xe8e0cc);
  g.rect(16, 36, 6, 4).fill(0xe8e0cc);
  g.rect(32, 36, 6, 4).fill(0xe8e0cc);
  return g;
}

/* --------------------------- projectiles --------------------------- */

function drawBullet(): Graphics {
  const g = new Graphics();
  g.circle(8, 8, 4).fill(radial(8, 8, 0, 8, [
    { offset: 0, color: 0xfff7c0 },
    { offset: 0.5, color: 0xffd24d, alpha: 0.8 },
    { offset: 1, color: 0xffd24d, alpha: 0 },
  ]));
  return g;
}

function drawRocket(): Graphics {
  const g = new Graphics();
  g.rect(4, 6, 12, 4).fill(0xd8dde3);
  g.poly([16, 4, 22, 8, 16, 12]).fill(0xe05a4e);
  g.poly([4, 4, 0, 6, 4, 8]).fill(0x8a9098);
  g.poly([4, 12, 0, 10, 4, 8]).fill(0x8a9098);
  return g;
}

function drawMissile(): Graphics {
  const g = new Graphics();
  g.rect(4, 6, 14, 5).fill(0xcfd6de);
  g.poly([18, 4, 26, 8.5, 18, 13]).fill(0x4d7dd8);
  g.rect(2, 3, 4, 4).fill(0x8a9098);
  g.rect(2, 10, 4, 4).fill(0x8a9098);
  return g;
}

function drawCluster(): Graphics {
  const g = new Graphics();
  g.circle(10, 10, 8).fill(0x3f4750);
  g.circle(10, 10, 8).stroke({ width: 1.5, color: 0x1d2126 });
  g.circle(7, 7, 2).fill(0xffd24d);
  g.circle(13, 9, 2).fill(0xffd24d);
  g.circle(9, 13, 2).fill(0xffd24d);
  return g;
}

function drawBfg(): Graphics {
  const g = new Graphics();
  g.circle(16, 16, 15).fill(radial(16, 16, 0, 15, [
    { offset: 0, color: 0xd6ffe0 },
    { offset: 0.4, color: 0x51e07c, alpha: 0.9 },
    { offset: 1, color: 0x1a8f4a, alpha: 0.15 },
  ]));
  g.circle(16, 16, 5).fill(0xeaffe0);
  return g;
}

function drawMine(): Graphics {
  const g = new Graphics();
  g.circle(10, 10, 8).fill(0x2b2f36);
  g.circle(10, 10, 8).stroke({ width: 1.5, color: 0x101215 });
  for (let a = 0; a < 8; a++) {
    const ang = (a / 8) * Math.PI * 2;
    g.circle(10 + Math.cos(ang) * 8, 10 + Math.sin(ang) * 8, 1.8).fill(0x565d68);
  }
  g.circle(10, 10, 3).fill(0xd84545);
  return g;
}

function drawShadow(): Graphics {
  const g = new Graphics();
  g.ellipse(32, 32, 28, 20).fill(radial(32, 32, 2, 26, [
    { offset: 0, color: 0x000000, alpha: 0.42 },
    { offset: 1, color: 0x000000, alpha: 0 },
  ]));
  return g;
}

function drawGlow(): Graphics {
  const g = new Graphics();
  g.circle(16, 16, 16).fill(radial(16, 16, 0, 16, [
    { offset: 0, color: 0xffffff, alpha: 1 },
    { offset: 0.35, color: 0xffffff, alpha: 0.55 },
    { offset: 1, color: 0xffffff, alpha: 0 },
  ]));
  return g;
}

function drawRing(): Graphics {
  const g = new Graphics();
  g.circle(64, 64, 60).stroke({ width: 6, color: 0xffffff, alpha: 0.9 });
  return g;
}

/* ----------------------------- factory ----------------------------- */

export function createTextures(renderer: Renderer): GameTextures {
  const gen = (g: Graphics): Texture => renderer.generateTexture(g);

  const tiles = {} as Record<TerrainId, Texture>;
  const tileIds: TerrainId[] = [
    'grass', 'road', 'ice', 'snow', 'water', 'desert',
    'bunker', 'rock', 'spawn', 'base0', 'base1', 'base2', 'base3',
  ];
  for (const id of tileIds) tiles[id] = gen(drawTile(id));

  return {
    tiles,
    body: {
      tank: gen(drawTankBody()),
      hummer: gen(drawHummerBody()),
      hovercraft: gen(drawHoverBody()),
    },
    turret: {
      tank: gen(drawTankTurret()),
      hummer: gen(drawHummerTurret()),
      hovercraft: gen(drawHoverTurret()),
    },
    wreck: {
      tank: gen(drawTankBody()),
      hummer: gen(drawHummerBody()),
      hovercraft: gen(drawHoverBody()),
    },
    cow: gen(drawCow()),
    projectile: {
      machinegun: gen(drawBullet()),
      rockets: gen(drawRocket()),
      homing: gen(drawMissile()),
      guided: gen(drawMissile()),
      cluster: gen(drawCluster()),
      bfg: gen(drawBfg()),
    } as Record<WeaponId, Texture>,
    mine: gen(drawMine()),
    shadow: gen(drawShadow()),
    glow: gen(drawGlow()),
    ring: gen(drawRing()),
  };
}

/** Bake the whole tile map into one big sprite for cheap rendering. */
export function buildMapSprite(renderer: Renderer, tiles: TerrainId[], w: number, h: number, textures: GameTextures): { container: Container; width: number; height: number } {
  const container = new Container();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = tiles[y * w + x];
      const s = new Sprite(textures.tiles[t]);
      s.x = x * TILE;
      s.y = y * TILE;
      container.addChild(s);
    }
  }
  return { container, width: w * TILE, height: h * TILE };
}
