import { TILE } from '../core/constants';
import type { Vec2 } from '../core/math';
import type { TerrainId } from './terrain';

export interface MapData {
  id: string;
  name: string;
  /** grid dimensions in tiles */
  w: number;
  h: number;
  tiles: TerrainId[]; // row-major, h*w
  /** world size in px */
  widthPx: number;
  heightPx: number;
  spawns: Vec2[]; // world px, tile centres
  bases: { team: number; tiles: Vec2[]; center: Vec2 }[];
  teamCount: number;
}

const LEGEND: Record<string, TerrainId> = {
  '.': 'grass',
  ',': 'road',
  i: 'ice',
  s: 'snow',
  '~': 'water',
  d: 'desert',
  '#': 'bunker',
  r: 'rock',
  x: 'spawn',
  '0': 'base0',
  '1': 'base1',
  '2': 'base2',
  '3': 'base3',
};

/** Centre of the largest 4-connected cluster of base tiles. */
function largestClusterCenter(tiles: Vec2[]): Vec2 {
  const key = (p: Vec2) => `${Math.floor(p.x / TILE)},${Math.floor(p.y / TILE)}`;
  const remaining = new Map(tiles.map((p) => [key(p), p]));
  let best: Vec2[] = [];
  while (remaining.size > 0) {
    const [firstKey, first] = remaining.entries().next().value as [string, Vec2];
    remaining.delete(firstKey);
    const cluster: Vec2[] = [first];
    const queue: Vec2[] = [first];
    while (queue.length > 0) {
      const p = queue.pop()!;
      const cx = Math.floor(p.x / TILE);
      const cy = Math.floor(p.y / TILE);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nk = `${cx + dx},${cy + dy}`;
        const np = remaining.get(nk);
        if (np) {
          remaining.delete(nk);
          cluster.push(np);
          queue.push(np);
        }
      }
    }
    if (cluster.length > best.length) best = cluster;
  }
  return {
    x: best.reduce((s, p) => s + p.x, 0) / best.length,
    y: best.reduce((s, p) => s + p.y, 0) / best.length,
  };
}

export function parseMap(id: string, name: string, rows: string[]): MapData {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const tiles: TerrainId[] = new Array(w * h).fill('bunker');
  const spawns: Vec2[] = [];
  const baseTiles: Map<number, Vec2[]> = new Map();

  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < w; x++) {
      const ch = x < row.length ? row[x] : '#';
      const t = LEGEND[ch] ?? 'bunker';
      tiles[y * w + x] = t;
      const center = { x: x * TILE + TILE / 2, y: y * TILE + TILE / 2 };
      if (t === 'spawn') spawns.push(center);
      if (t.startsWith('base')) {
        const team = Number(t.slice(4));
        if (!baseTiles.has(team)) baseTiles.set(team, []);
        baseTiles.get(team)!.push(center);
      }
    }
  }

  const bases = [...baseTiles.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([team, list]) => {
      // A team's base can be several disjoint blobs — anchor the cow/defence
      // point on the largest contiguous cluster, not the naive average
      // (which could land in the middle of nowhere).
      const center = largestClusterCenter(list);
      return { team, tiles: list, center };
    });

  return {
    id,
    name,
    w,
    h,
    tiles,
    widthPx: w * TILE,
    heightPx: h * TILE,
    spawns,
    bases,
    teamCount: bases.length,
  };
}

/* ------------------------------------------------------------------ */
/* Map 1 — Arena: symmetric 2-team deathbox with road ring & bunkers  */
/* ------------------------------------------------------------------ */
const ARENA = [
  '########################################',
  '#0000......,,,,,,,,,,,,,,,,,,......1111#',
  '#0000,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,1111#',
  '#0x00,,,,,,,,..............,,,,,,,,11x1#',
  '#0000......,,..............,,......1111#',
  '#..........,,.###......###.,,..........#',
  '#..........,,.###......###.,,..........#',
  '#..........,,..............,,..........#',
  '#..........,,..............,,..........#',
  '#..........,,.....####.....,,..........#',
  '#.x........,,.....####.....,,........x.#',
  '#..........,,....ssssss....,,..........#',
  '#..........,,....ssssss....,,..........#',
  '#..........,,....ssssss....,,..........#',
  '#..........,,....ssssss....,,..........#',
  '#.x........,,.....####.....,,........x.#',
  '#..........,,.....####.....,,..........#',
  '#..........,,..............,,..........#',
  '#..........,,..............,,..........#',
  '#..........,,.###......###.,,..........#',
  '#..........,,.###......###.,,..........#',
  '#0000......,,..............,,......1111#',
  '#0x00,,,,,,,,..............,,,,,,,,11x1#',
  '#0000,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,1111#',
  '#0000......,,,,,,,,,,,,,,,,,,......1111#',
  '########################################',
];

/* ------------------------------------------------------------------ */
/* Map 2 — Castle Isles: 4 islands, water cross, road bridges, 4 teams */
/* ------------------------------------------------------------------ */
const CASTLE_ISLES = [
  '################################################',
  '#0000...............,,~~~~,,...............1111#',
  '#0000...............,,~~~~,,...............1111#',
  '#0x00...............,,~~~~,,...............11x1#',
  '#0000...............,,~~~~,,...............1111#',
  '#.......###.........,,~~~~,,.........###.......#',
  '#.......###.........,,~~~~,,.........###.......#',
  '#.............##....,,~~~~,,....##.............#',
  '#..x..........##....,,~~~~,,....##..........x..#',
  '#.............##....,,~~~~,,....##.............#',
  '#...................,,~~~~,,...................#',
  '#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#',
  '#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#',
  '#~~~~~~~~~~~~~~~~~~~,,~~~~,,~~~~~~~~~~~~~~~~~~~#',
  '#~~~~~~~~~~~~~~~~~~~,,~~~~,,~~~~~~~~~~~~~~~~~~~#',
  '#~~~~~~~~~~~~~~~~~~~,,~~~~,,~~~~~~~~~~~~~~~~~~~#',
  '#~~~~~~~~~~~~~~~~~~~,,~~~~,,~~~~~~~~~~~~~~~~~~~#',
  '#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#',
  '#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#',
  '#...................,,~~~~,,...................#',
  '#.............##....,,~~~~,,....##.............#',
  '#..x..........##....,,~~~~,,....##..........x..#',
  '#.............##....,,~~~~,,....##.............#',
  '#.......###.........,,~~~~,,.........###.......#',
  '#.......###.........,,~~~~,,.........###.......#',
  '#2222...............,,~~~~,,...............3333#',
  '#2x22...............,,~~~~,,...............33x3#',
  '#2222...............,,~~~~,,...............3333#',
  '#2222...............,,~~~~,,...............3333#',
  '################################################',
];

/* ------------------------------------------------------------------ */
/* Map 3 — Ice Rink: slippery chaos, 2 teams                          */
/* ------------------------------------------------------------------ */
const ICE_RINK = [
  '############################################',
  '#0000iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii1111#',
  '#0000iiiiissssiiiiiiiiiiiiiiiissssiiiii1111#',
  '#0x00iiiiissssiiiiiiiiiiiiiiiissssiiiii11x1#',
  '#0000iiiiissssiiiiiiiiiiiiiiiissssiiiii1111#',
  '#iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii#',
  '#iiiiirrrrriiiiiiiiiiiiiiiiiiiiiirrrrriiiii#',
  '#iiiiiriiiriiiiiiiiiiiiiiiiiiiiiiriiiriiiii#',
  '#iiiiiriiiriiiiiiiissssssiiiiiiiiriiiriiiii#',
  '#iiiiirrrrriiiiiiiissssssiiiiiiiirrrrriiiii#',
  '#iiiiiiiiiiiiiiiiiissssssiiiiiiiiiiiiiiiiii#',
  '#iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii#',
  '#iixiiiiiiiiiiiiiiiirrrriiiiiiiiiiiiiiiixii#',
  '#iixiiiiiiiiiiiiiiiirrrriiiiiiiiiiiiiiiixii#',
  '#iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii#',
  '#iiiiiiiiiiiiiiiiiissssssiiiiiiiiiiiiiiiiii#',
  '#iiiiirrrrriiiiiiiissssssiiiiiiiirrrrriiiii#',
  '#iiiiiriiiriiiiiiiissssssiiiiiiiiriiiriiiii#',
  '#iiiiiriiiriiiiiiiiiiiiiiiiiiiiiiriiiriiiii#',
  '#iiiiirrrrriiiiiiiiiiiiiiiiiiiiiirrrrriiiii#',
  '#iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii#',
  '#0000iiiiissssiiiiiiiiiiiiiiiissssiiiii1111#',
  '#0x00iiiiissssiiiiiiiiiiiiiiiissssiiiii11x1#',
  '#0000iiiiissssiiiiiiiiiiiiiiiissssiiiii1111#',
  '#0000iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii1111#',
  '############################################',
];

export const MAPS: MapData[] = [
  parseMap('arena', 'Arena', ARENA),
  parseMap('castle-isles', 'Castle Isles', CASTLE_ISLES),
  parseMap('ice-rink', 'Ice Rink', ICE_RINK),
];

export function getMap(id: string): MapData {
  const m = MAPS.find((m) => m.id === id);
  if (!m) throw new Error(`Unknown map: ${id}`);
  return m;
}
