import { describe, expect, it } from "vitest";
import tilemap from "./fixtures/tilemap.json";
import {
  BARRICADE_BUSTER_UNLOCK_WAVE,
  BASE_COST,
  BOSS,
  COOP_WALL_REMOVAL_MAX_Y,
  COOP_WALL_REMOVAL_MIN_Y,
  CORE_GRID_POS,
  ENEMY_STATS,
  FALLBACK_SPAWNER_INDEX,
  FIELD_MAX,
  FIELD_MIN,
  GROUND_TILE_MAX,
  GROUND_TILE_MIN,
  INITIAL_OPEN_ROWS,
  MAX_COST_CAP,
  REWARD_POOL,
  SINGLE_WALL_REMOVAL,
  SPAWNER_NEIGHBOR_WALLS,
  SPAWNER_POSITIONS,
  SPAWN_BANDS_DESC,
  TOWER_DEFINITIONS,
  TOWER_STATS,
} from "../src/core/data";
import { REWARD_TYPES, RewardType, TOWER_TYPES, TowerType } from "../src/core/types";

describe("tower tables", () => {
  it("has stats and exactly one definition for every TowerType", () => {
    for (const t of TOWER_TYPES) {
      expect(TOWER_STATS[t]).toBeDefined();
      expect(TOWER_DEFINITIONS.filter((d) => d.type === t)).toHaveLength(1);
    }
    expect(TOWER_DEFINITIONS).toHaveLength(TOWER_TYPES.length);
  });

  it("has sane numbers", () => {
    for (const t of TOWER_TYPES) {
      const s = TOWER_STATS[t];
      expect(s.maxHp).toBeGreaterThan(0);
      expect(s.armor).toBeGreaterThanOrEqual(0);
      expect(s.armor).toBeLessThanOrEqual(90);
      if (s.firesBullets) {
        expect(s.range).toBeGreaterThan(0);
        expect(s.fireRate).toBeGreaterThan(0);
        expect(s.damage).toBeGreaterThan(0);
      }
    }
    expect(TOWER_STATS[TowerType.Healer].range).toBeGreaterThan(0);
    for (const d of TOWER_DEFINITIONS) {
      expect(d.cost).toBeGreaterThanOrEqual(0);
      expect(d.unlockWave).toBeGreaterThanOrEqual(1);
      if (d.type !== TowerType.Barricade) expect(d.cost).toBeGreaterThan(0);
    }
    const outpost = TOWER_DEFINITIONS.find((d) => d.type === TowerType.Barricade)!;
    expect(outpost).toMatchObject({ cost: 0, maxPerSetup: 3, displayName: "Outpost" });
  });
});

describe("enemy tables", () => {
  it("has positive stats", () => {
    for (const s of Object.values(ENEMY_STATS)) {
      expect(s.speed).toBeGreaterThan(0);
      expect(s.maxHp).toBeGreaterThan(0);
      expect(s.attackRange).toBeGreaterThan(0);
      expect(s.fireRate).toBeGreaterThan(0);
      expect(s.damage).toBeGreaterThan(0);
    }
    expect(ENEMY_STATS[BOSS.baseKind].maxHp).toBe(12);
  });
});

describe("wave tables", () => {
  it("bands are sorted descending by fromWave and cover wave 1", () => {
    for (let i = 1; i < SPAWN_BANDS_DESC.length; i++) {
      expect(SPAWN_BANDS_DESC[i - 1].fromWave).toBeGreaterThan(SPAWN_BANDS_DESC[i].fromWave);
    }
    expect(SPAWN_BANDS_DESC[SPAWN_BANDS_DESC.length - 1].fromWave).toBe(1);
    for (const b of SPAWN_BANDS_DESC) {
      const sum = b.heavyRate + b.fastRate + b.bomberRate + b.disruptorRate;
      expect(sum).toBeLessThan(1);
    }
    expect(BARRICADE_BUSTER_UNLOCK_WAVE).toBe(4);
  });
});

describe("reward tables", () => {
  it("pool contains each buff type once, never HealCore, positive weights", () => {
    const types = REWARD_POOL.map((r) => r.type);
    expect(new Set(types).size).toBe(types.length);
    expect(types).not.toContain(RewardType.HealCore);
    expect(types).toHaveLength(REWARD_TYPES.length - 1);
    for (const r of REWARD_POOL) expect(r.weight).toBeGreaterThan(0);
  });
});

describe("cost constants", () => {
  it("matches the documented wave table (6,6,7,7,7,8,8,8,9,9,9,10)", () => {
    const base = (w: number) => Math.min(BASE_COST + Math.min(Math.floor(w / 3), 4), MAX_COST_CAP);
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(base)).toEqual([6, 6, 7, 7, 7, 8, 8, 8, 9, 9, 9, 10]);
  });
});

describe("map data vs scene tilemap fixture", () => {
  const key = (x: number, y: number) => `${x},${y}`;
  const toSet = (rows: Record<string, number[]>) => {
    const s = new Set<string>();
    for (const [y, xs] of Object.entries(rows)) for (const x of xs) s.add(key(x, Number(y)));
    return s;
  };
  const wallScene = toSet(tilemap.wall as Record<string, number[]>);
  const groundScene = toSet(tilemap.ground as Record<string, number[]>);

  it("ground covers the full rectangle", () => {
    const expected = new Set<string>();
    for (let y = GROUND_TILE_MIN.y; y <= GROUND_TILE_MAX.y; y++)
      for (let x = GROUND_TILE_MIN.x; x <= GROUND_TILE_MAX.x; x++) expected.add(key(x, y));
    expect(groundScene).toEqual(expected);
    expect(groundScene.size).toBe(836);
  });

  it("walls are every ground cell except the open rows", () => {
    const expected = new Set<string>();
    for (const k of groundScene) {
      const y = Number(k.split(",")[1]);
      if (!INITIAL_OPEN_ROWS.includes(y)) expected.add(k);
    }
    expect(wallScene).toEqual(expected);
    expect(wallScene.size).toBe(760);
  });

  it("spawners, core and neighbour walls sit inside the field", () => {
    const inField = (c: { x: number; y: number }) =>
      c.x >= FIELD_MIN.x && c.x <= FIELD_MAX.x && c.y >= FIELD_MIN.y && c.y <= FIELD_MAX.y;
    for (const c of [...SPAWNER_POSITIONS, ...SPAWNER_NEIGHBOR_WALLS, CORE_GRID_POS]) expect(inField(c)).toBe(true);
    expect(inField({ x: CORE_GRID_POS.x + 1, y: CORE_GRID_POS.y + 1 })).toBe(true);
    expect(SPAWNER_POSITIONS).toHaveLength(SPAWNER_NEIGHBOR_WALLS.length);
    expect(FALLBACK_SPAWNER_INDEX).toBe(2);
  });

  // Mirrors MapManager.GetActiveSpawners(): a spawner is active when its neighbour cell has no wall.
  const activeSpawnerCountAfter = (clearedWave: number | null, coop: boolean) => {
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    if (clearedWave !== null && clearedWave <= 16) {
      if (coop) {
        const i = Math.min(Math.max(clearedWave, 1), COOP_WALL_REMOVAL_MIN_Y.length) - 1;
        minY = COOP_WALL_REMOVAL_MIN_Y[i];
        maxY = COOP_WALL_REMOVAL_MAX_Y[i];
      } else {
        minY = SINGLE_WALL_REMOVAL[clearedWave - 1].minY;
        maxY = SINGLE_WALL_REMOVAL[clearedWave - 1].maxY;
      }
    }
    const active = SPAWNER_NEIGHBOR_WALLS.filter((c) => {
      const hasWall = wallScene.has(key(c.x, c.y)) && !(c.y >= minY && c.y <= maxY);
      return !hasWall;
    });
    return active.length === 0 ? 1 : active.length;
  };

  it("single-player spawner unlock timing (balance spec section 6)", () => {
    expect(activeSpawnerCountAfter(null, false)).toBe(1); // start: centre only
    expect(activeSpawnerCountAfter(6, false)).toBe(1);
    expect(activeSpawnerCountAfter(7, false)).toBe(2); // 2WAY after clearing wave 7
    expect(activeSpawnerCountAfter(8, false)).toBe(3);
    expect(activeSpawnerCountAfter(14, false)).toBe(3);
    expect(activeSpawnerCountAfter(15, false)).toBe(4);
    expect(activeSpawnerCountAfter(16, false)).toBe(5);
  });

  it("single-player wall ranges follow the spec table", () => {
    expect(SINGLE_WALL_REMOVAL[0]).toEqual({ minY: -1, maxY: 1 });
    expect(SINGLE_WALL_REMOVAL[3]).toEqual({ minY: -3, maxY: 2 });
    expect(SINGLE_WALL_REMOVAL[15]).toEqual({ minY: -9, maxY: 8 });
    for (let i = 1; i < SINGLE_WALL_REMOVAL.length; i++) {
      expect(SINGLE_WALL_REMOVAL[i].minY).toBeLessThanOrEqual(SINGLE_WALL_REMOVAL[i - 1].minY);
      expect(SINGLE_WALL_REMOVAL[i].maxY).toBeGreaterThanOrEqual(SINGLE_WALL_REMOVAL[i - 1].maxY);
    }
  });

  it("co-op spawner unlock timing (co-op spec: 2WAY after wave 3, 3WAY after 5, 4WAY after 9, 5WAY after 12)", () => {
    expect(activeSpawnerCountAfter(2, true)).toBe(1);
    expect(activeSpawnerCountAfter(3, true)).toBe(2);
    expect(activeSpawnerCountAfter(5, true)).toBe(3);
    expect(activeSpawnerCountAfter(9, true)).toBe(4);
    expect(activeSpawnerCountAfter(12, true)).toBe(5);
    expect(COOP_WALL_REMOVAL_MIN_Y).toHaveLength(12);
    expect(COOP_WALL_REMOVAL_MAX_Y).toHaveLength(12);
  });
});
