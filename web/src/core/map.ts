// MapManager / RegionTile port: cells, field sealing, wall removal, spawner unlocking.
import {
  COOP_WALL_REMOVAL_MAX_Y,
  COOP_WALL_REMOVAL_MIN_Y,
  CORE_GRID_POS,
  FALLBACK_SPAWNER_INDEX,
  FIELD_MAX,
  FIELD_MIN,
  FOOTPRINT_SIZE,
  INITIAL_OPEN_ROWS,
  MAX_EXPAND_WAVE,
  SPAWNER_NEIGHBOR_WALLS,
  SPAWNER_POSITIONS,
} from "./data";
import { CellType, cellIndex, emit, FIELD_CELL_COUNT, type GameState, type MapState } from "./state";
import type { Cell } from "./types";

/** MapManager.IsInsideField */
export function isInsideField(x: number, y: number): boolean {
  return x >= FIELD_MIN.x && x <= FIELD_MAX.x && y >= FIELD_MIN.y && y <= FIELD_MAX.y;
}

/**
 * MapManager.InitializeGrid (+ SealOutsideField, which only affects cells outside the logical field).
 * Walls: every field cell except the open rows (GroundTilemap/WallTilemap per tests/fixtures/tilemap.json).
 * Core and Spawner 2x2 footprints are registered AFTER walls, so they override Wall in `occ` (the wall tile stays in `walls`).
 */
export function buildInitialMap(): MapState {
  const walls = new Array<number>(FIELD_CELL_COUNT).fill(0);
  const occ = new Array<number>(FIELD_CELL_COUNT).fill(CellType.Walkable);
  for (let y = FIELD_MIN.y; y <= FIELD_MAX.y; y++) {
    for (let x = FIELD_MIN.x; x <= FIELD_MAX.x; x++) {
      if (!INITIAL_OPEN_ROWS.includes(y)) {
        walls[cellIndex(x, y)] = 1;
        occ[cellIndex(x, y)] = CellType.Wall;
      }
    }
  }
  const register2x2 = (base: Cell, t: CellType): void => {
    for (let dx = 0; dx < FOOTPRINT_SIZE; dx++) {
      for (let dy = 0; dy < FOOTPRINT_SIZE; dy++) {
        const x = base.x + dx;
        const y = base.y + dy;
        if (isInsideField(x, y)) occ[cellIndex(x, y)] = t;
      }
    }
  };
  register2x2(CORE_GRID_POS, CellType.Core);
  for (const s of SPAWNER_POSITIONS) register2x2(s, CellType.Spawner);
  return { walls, occ };
}

/** Occupancy of a cell, or Wall for out-of-field cells (never walkable / placeable). */
function occAt(map: MapState, x: number, y: number): number {
  return isInsideField(x, y) ? map.occ[cellIndex(x, y)] : CellType.Wall;
}

/** MapManager.CanPlaceTower (ground tiles exist on the whole field; see spec.md) */
export function canPlaceTower(map: MapState, c: Cell): boolean {
  if (!isInsideField(c.x, c.y)) return false;
  const t = occAt(map, c.x, c.y);
  return !(t === CellType.Wall || t === CellType.Tower || t === CellType.Core || t === CellType.Spawner);
}

/** MapManager.SetTowerOccupant */
export function setTowerOccupant(map: MapState, c: Cell, occupied: boolean): void {
  if (!isInsideField(c.x, c.y)) return;
  const i = cellIndex(c.x, c.y);
  if (occupied) map.occ[i] = CellType.Tower;
  else if (map.occ[i] === CellType.Tower) map.occ[i] = CellType.Walkable;
}

/** MapManager.IsCellWalkable(cellPos, ignoreTowers) */
export function isCellWalkable(map: MapState, x: number, y: number, ignoreTowers = false): boolean {
  if (!isInsideField(x, y)) return false;
  const t = map.occ[cellIndex(x, y)];
  if (t === CellType.Wall) return false;
  if (t === CellType.Tower) return ignoreTowers;
  return true;
}

/** wallTilemap.HasTile */
export function hasWallTile(map: MapState, c: Cell): boolean {
  return isInsideField(c.x, c.y) && map.walls[cellIndex(c.x, c.y)] === 1;
}

/** MapManager.RemoveWall: removes the tile; clears occupancy only if it was Wall. */
export function removeWall(map: MapState, c: Cell): void {
  if (!hasWallTile(map, c)) return;
  const i = cellIndex(c.x, c.y);
  map.walls[i] = 0;
  if (map.occ[i] === CellType.Wall) map.occ[i] = CellType.Walkable;
}

/**
 * MapManager.GetActiveSpawners: spawners whose neighbour wall tile is gone; falls back to the centre spawner.
 */
export function getActiveSpawners(map: MapState): Cell[] {
  const active: Cell[] = [];
  for (let i = 0; i < SPAWNER_POSITIONS.length; i++) {
    if (!hasWallTile(map, SPAWNER_NEIGHBOR_WALLS[i])) active.push(SPAWNER_POSITIONS[i]);
  }
  if (active.length === 0) active.push(SPAWNER_POSITIONS[FALLBACK_SPAWNER_INDEX]);
  return active;
}

/** MapManager.GetCoopWallRemovalRange (CO-OP only; clamp to table length) */
function getCoopWallRemovalRange(wave: number): { minY: number; maxY: number } {
  const idx = Math.min(Math.max(wave, 1), COOP_WALL_REMOVAL_MIN_Y.length) - 1;
  return { minY: COOP_WALL_REMOVAL_MIN_Y[idx], maxY: COOP_WALL_REMOVAL_MAX_Y[idx] };
}

/** Wall removal range for a cleared wave N (single: minY=-(N/2+1), maxY=(N+1)/2 with integer division). */
export function getWallRemovalRange(wave: number, isCoop: boolean): { minY: number; maxY: number } {
  if (isCoop) return getCoopWallRemovalRange(wave); // CO-OP explicit table (MapManager.GetCoopWallRemovalRange)
  return { minY: -(Math.floor(wave / 2) + 1), maxY: Math.floor((wave + 1) / 2) };
}

/** MapManager.ExpandMap(waveNumber): cumulative wall removal inside the field. No-op for waves > 16. */
export function expandMap(state: GameState, wave: number): void {
  if (wave > MAX_EXPAND_WAVE) return;
  const { minY, maxY } = getWallRemovalRange(wave, state.isCoop);
  for (let y = FIELD_MIN.y; y <= FIELD_MAX.y; y++) {
    if (y < minY || y > maxY) continue;
    for (let x = FIELD_MIN.x; x <= FIELD_MAX.x; x++) removeWall(state.map, { x, y });
  }
  emit(state, { type: "mapExpanded", wave });
}

/** MapManager.GetInitialPath (straight fallback route; returns cell centres). x first, then y. */
export function getInitialPath(start: Cell, core: Cell = CORE_GRID_POS): { x: number; y: number }[] {
  const path: { x: number; y: number }[] = [];
  let cx = start.x;
  let cy = start.y;
  path.push({ x: cx + 0.5, y: cy + 0.5 });
  while (cx !== core.x) {
    cx += core.x > cx ? 1 : -1;
    path.push({ x: cx + 0.5, y: cy + 0.5 });
  }
  while (cy !== core.y) {
    cy += core.y > cy ? 1 : -1;
    path.push({ x: cx + 0.5, y: cy + 0.5 });
  }
  return path;
}
