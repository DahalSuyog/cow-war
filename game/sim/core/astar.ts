import { TILE } from './constants';
import type { Vec2 } from './math';
import type { MapData } from '../data/maps';
import { TERRAIN } from '../data/terrain';

/**
 * A* over the tile grid. `hover` vehicles may cross water; ground vehicles
 * treat deep water as costly-but-passable (RecWar lets you ford water slowly).
 */
export function findPath(map: MapData, from: Vec2, to: Vec2, hover: boolean): Vec2[] {
  const sx = Math.floor(from.x / TILE);
  const sy = Math.floor(from.y / TILE);
  const tx = Math.floor(to.x / TILE);
  const ty = Math.floor(to.y / TILE);
  if (sx === tx && sy === ty) return [{ ...to }];

  const W = map.w;
  const H = map.h;
  const key = (x: number, y: number) => y * W + x;

  const passable = (x: number, y: number): number => {
    if (x < 0 || y < 0 || x >= W || y >= H) return Infinity;
    const t = TERRAIN[map.tiles[y * W + x]];
    if (t.solid) return Infinity;
    if (t.water && !hover) return 8; // expensive but possible
    return 1;
  };

  const open = new MinHeap();
  const gScore = new Map<number, number>();
  const cameFrom = new Map<number, number>();
  const h = (x: number, y: number) => Math.hypot(x - tx, y - ty);

  const start = key(sx, sy);
  gScore.set(start, 0);
  open.push(h(sx, sy), start);

  const DIRS = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414],
  ];

  let found = false;
  let guard = W * H * 4;
  while (open.size > 0 && guard-- > 0) {
    const cur = open.pop()!;
    const cx = cur % W;
    const cy = Math.floor(cur / W);
    if (cx === tx && cy === ty) {
      found = true;
      break;
    }
    const cg = gScore.get(cur)!;
    for (const [dx, dy, cost] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      const stepCost = passable(nx, ny);
      if (stepCost === Infinity) continue;
      // no corner cutting through solid diagonal gaps
      if (dx !== 0 && dy !== 0) {
        if (passable(cx + dx, cy) === Infinity || passable(cx, cy + dy) === Infinity) continue;
      }
      const nk = key(nx, ny);
      const ng = cg + cost * stepCost;
      if (ng < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, ng);
        cameFrom.set(nk, cur);
        open.push(ng + h(nx, ny), nk);
      }
    }
  }

  if (!found) return [{ ...to }];

  // reconstruct
  const cells: number[] = [];
  let cur = key(tx, ty);
  while (cur !== start) {
    cells.push(cur);
    cur = cameFrom.get(cur)!;
  }
  cells.reverse();

  // smooth: drop waypoints with clear line of sight
  const pts = cells.map((c) => ({
    x: (c % W) * TILE + TILE / 2,
    y: Math.floor(c / W) * TILE + TILE / 2,
  }));
  if (pts.length > 0) pts[pts.length - 1] = { ...to };

  const smoothed: Vec2[] = [];
  let anchor = { ...from };
  let i = 0;
  while (i < pts.length) {
    let j = pts.length - 1;
    for (; j > i; j--) {
      if (lineClear(map, anchor, pts[j], hover)) break;
    }
    smoothed.push(pts[j]);
    anchor = pts[j];
    i = j + 1;
  }
  return smoothed;
}

function lineClear(map: MapData, a: Vec2, b: Vec2, hover: boolean): boolean {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.ceil(d / (TILE / 2));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    const terr = TERRAIN[map.tiles[Math.floor(y / TILE) * map.w + Math.floor(x / TILE)]];
    if (!terr) return false;
    if (terr.solid) return false;
    if (terr.water && !hover) return false;
  }
  return true;
}

class MinHeap {
  private items: { prio: number; val: number }[] = [];

  get size(): number {
    return this.items.length;
  }

  push(prio: number, val: number): void {
    this.items.push({ prio, val });
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.items[parent].prio <= this.items[i].prio) break;
      [this.items[parent], this.items[i]] = [this.items[i], this.items[parent]];
      i = parent;
    }
  }

  pop(): number | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let smallest = i;
        if (l < this.items.length && this.items[l].prio < this.items[smallest].prio) smallest = l;
        if (r < this.items.length && this.items[r].prio < this.items[smallest].prio) smallest = r;
        if (smallest === i) break;
        [this.items[smallest], this.items[i]] = [this.items[i], this.items[smallest]];
        i = smallest;
      }
    }
    return top.val;
  }
}
