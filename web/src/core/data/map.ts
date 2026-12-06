// Map layout data. Data only.
//
// SOURCE NOTE (exception to "YAML is the truth"): MainGame.unity serializes stale MapManager values
// (coreGridPos (-1,-1), only 4 spawners, neighborWall (-16,-5) etc.). MapManager.OnSingletonAwake() overwrites
// spawnerPositions / neighborWallPositions / coreGridPos / fieldMin / fieldMax at every run, so the CODE values
// below are the effective ones. The tilemap tile positions are taken from MainGame.unity (GroundTilemap / WallTilemap).
import type { Cell } from "../types";

/** MapManager.cs OnSingletonAwake: fieldMin / fieldMax (inclusive). Cells outside are never walkable / placeable. 36 x 18 cells. */
export const FIELD_MIN: Cell = { x: -18, y: -9 };
export const FIELD_MAX: Cell = { x: 17, y: 8 };
export const FIELD_WIDTH = FIELD_MAX.x - FIELD_MIN.x + 1; // 36
export const FIELD_HEIGHT = FIELD_MAX.y - FIELD_MIN.y + 1; // 18

/**
 * MainGame.unity GroundTilemap: floor tiles exist on EVERY cell of this rectangle (836 = 38 x 22 tiles, inclusive bounds).
 * It is larger than the logical field. Verified against the scene by tests/data.test.ts (fixture tilemap.json).
 */
export const GROUND_TILE_MIN: Cell = { x: -19, y: -11 };
export const GROUND_TILE_MAX: Cell = { x: 18, y: 10 };

/**
 * MainGame.unity WallTilemap: wall ("forest") tiles exist on every GROUND cell EXCEPT the rows below
 * (760 = 38 x 20 tiles). Rows y = -1 and y = 0 are the open corridor from the left spawner to the core.
 * MapManager.SealOutsideField() additionally walls any outside-field ground cell lacking a wall at start
 * (the two corridor ends x=-19 and x=18); those cells are outside the field so they have no gameplay effect.
 */
export const INITIAL_OPEN_ROWS: readonly number[] = [-1, 0];

/**
 * MapManager.cs InitializeGrid: Core and Spawners register a 2x2 footprint (x..x+1, y..y+1) AFTER walls are registered,
 * so footprint cells that were walls become Core/Spawner cells (walkable for A*, but not placeable).
 */
export const FOOTPRINT_SIZE = 2;

/** MapManager.cs OnSingletonAwake: coreGridPos (footprint (16..17, -1..0)). Scene YAML value (-1,-1) is stale. */
export const CORE_GRID_POS: Cell = { x: 16, y: -1 };

/** MapManager.cs OnSingletonAwake: spawnerPositions, top to bottom (index 2 = centre = fallback spawner). Scene YAML is stale (4 entries). */
export const SPAWNER_POSITIONS: readonly Cell[] = [
  { x: -18, y: 7 }, // top
  { x: -18, y: 3 }, // mid-top
  { x: -18, y: -1 }, // centre (active from the start; fallback)
  { x: -18, y: -5 }, // mid-bottom
  { x: -18, y: -9 }, // bottom
];

/**
 * MapManager.cs OnSingletonAwake: neighborWallPositions (same index as SPAWNER_POSITIONS).
 * A spawner is active when its neighbour cell has no wall tile. Centre (-16,0) is in an open row, so it is active from the start.
 * GetActiveSpawners() falls back to SPAWNER_POSITIONS[FALLBACK_SPAWNER_INDEX] if none is active.
 */
export const SPAWNER_NEIGHBOR_WALLS: readonly Cell[] = [
  { x: -16, y: 8 },
  { x: -16, y: 4 },
  { x: -16, y: 0 },
  { x: -16, y: -5 },
  { x: -16, y: -9 },
];
export const FALLBACK_SPAWNER_INDEX = 2;

/** MapManager.cs ExpandMap: `if (waveNumber > 16) return;` (no more wall removal after clearing wave 16) */
export const MAX_EXPAND_WAVE = 16;

export interface WallRemovalRange {
  readonly minY: number;
  readonly maxY: number;
}

/**
 * SINGLE PLAYER wall removal after clearing wave N: remove walls with minY <= y <= maxY inside the field.
 * MapManager.cs ExpandMap: minY = -(N / 2 + 1), maxY = (N + 1) / 2 (C# integer division, N >= 1).
 * Index 0 is wave 1. Generated here from the formula; cumulative because ranges only grow.
 */
export const SINGLE_WALL_REMOVAL: readonly WallRemovalRange[] = Array.from(
  { length: MAX_EXPAND_WAVE },
  (_, i): WallRemovalRange => {
    const n = i + 1;
    return { minY: -(Math.floor(n / 2) + 1), maxY: Math.floor((n + 1) / 2) };
  },
);

/**
 * CO-OP ONLY wall removal table (MapManager.cs CoopWallRemovalMinY / CoopWallRemovalMaxY). Index = clear wave N - 1.
 * Clamped: waves beyond 12 reuse the last row (no further expansion). Used instead of the formula when isCoop.
 */
export const COOP_WALL_REMOVAL_MIN_Y: readonly number[] = [-1, -2, -3, -4, -5, -6, -6, -7, -8, -8, -8, -9];
export const COOP_WALL_REMOVAL_MAX_Y: readonly number[] = [1, 1, 4, 4, 4, 5, 6, 6, 8, 8, 8, 8];
