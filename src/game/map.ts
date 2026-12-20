import type { GridCoord, TileKind } from './types';

export const GRID_SIZE = 13;
export const GRID_CENTER = 6; // 0..12

// Base NW lane waypoints leading into the North gate of the 3x3 central Spire
const BASE_LANE: GridCoord[] = [
  { x: 1, z: 0 },
  { x: 1, z: 4 },
  { x: 3, z: 4 },
  { x: 3, z: 2 },
  { x: 6, z: 2 },
  { x: 6, z: 4 },
  { x: 6, z: 5 }, // Spire edge
];

function rotate90CW(pt: GridCoord): GridCoord {
  return { x: GRID_SIZE - 1 - pt.z, z: pt.x };
}

function buildLanes(): GridCoord[][] {
  const lanes: GridCoord[][] = [BASE_LANE];
  for (let i = 1; i < 4; i++) {
    lanes.push(lanes[i - 1].map(rotate90CW));
  }
  return lanes;
}

export const LANES: GridCoord[][] = buildLanes();

// Decorative pastel trees placed in outer calm spots so they never block prime corners
const DECOR_COORDS: GridCoord[] = [
  { x: 0, z: 0 },
  { x: 0, z: 2 },
  { x: 2, z: 0 },
  { x: 12, z: 0 },
  { x: 10, z: 0 },
  { x: 12, z: 2 },
  { x: 12, z: 12 },
  { x: 12, z: 10 },
  { x: 10, z: 12 },
  { x: 0, z: 12 },
  { x: 2, z: 12 },
  { x: 0, z: 10 },
];

function buildTileGrid(): TileKind[][] {
  const grid: TileKind[][] = Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => 'buildable' as TileKind)
  );

  // Mark 3x3 central Spire
  for (let x = 5; x <= 7; x++) {
    for (let z = 5; z <= 7; z++) {
      grid[z][x] = 'spire';
    }
  }

  // Rasterize all 4 lanes onto the grid
  for (const lane of LANES) {
    for (let i = 0; i < lane.length - 1; i++) {
      const a = lane[i];
      const b = lane[i + 1];
      const dx = Math.sign(b.x - a.x);
      const dz = Math.sign(b.z - a.z);
      let cx = a.x;
      let cz = a.z;
      while (true) {
        if (grid[cz][cx] !== 'spire') {
          grid[cz][cx] = 'lane';
        }
        if (cx === b.x && cz === b.z) break;
        cx += dx;
        cz += dz;
      }
    }
  }

  // Place decorative trees
  for (const d of DECOR_COORDS) {
    if (grid[d.z][d.x] === 'buildable') {
      grid[d.z][d.x] = 'decor';
    }
  }

  return grid;
}

export const TILE_GRID: TileKind[][] = buildTileGrid();

export function getTileKind(x: number, z: number): TileKind | null {
  if (x < 0 || z < 0 || x >= GRID_SIZE || z >= GRID_SIZE) return null;
  return TILE_GRID[z][x];
}

export function gridToWorld(x: number, z: number): { wx: number; wz: number } {
  return {
    wx: x - GRID_CENTER,
    wz: z - GRID_CENTER,
  };
}
