// Wave / spawner numbers. Data only.
// Sources: EnemySpawner.cs, MainGame.unity EnemySpawner component.
import type { WaveBandRates } from "../types";

/** EnemySpawner.cs StartWave: regular wave enemy count = ENEMIES_PER_WAVE * wave */
export const ENEMIES_PER_WAVE = 5;
/** EnemySpawner.cs StartWave: boss wave (wave % 5 == 0) spawns exactly 1 enemy (the boss) */
export const BOSS_WAVE_ENEMY_COUNT = 1;

/** MainGame.unity EnemySpawner.spawnInterval: 1 (seconds between spawns) */
export const SPAWN_INTERVAL_SECONDS = 1;

/** MainGame.unity EnemySpawner.barricadeBusterUnlockWave: 4 */
export const BARRICADE_BUSTER_UNLOCK_WAVE = 4;
/** MainGame.unity EnemySpawner.barricadeBusterSpawnRate: 0.08 (rolled first, per spawn, from the unlock wave) */
export const BARRICADE_BUSTER_SPAWN_RATE = 0.08;

/**
 * Regular-enemy mix by wave band. ORDER MATTERS: bands are listed from the highest wave down, exactly like the
 * if / else-if chain in EnemySpawner.SelectRegularEnemyPrefab (first band whose fromWave <= wave wins).
 * Roll order is cumulative: heavy -> fast -> bomber -> disruptor; the remainder is the Normal enemy.
 * One Random.value is drawn per spawn: r < heavy => Heavy(Enemy3); r < heavy+fast => Fast(Enemy2);
 * r < +bomber => Bomber(Enemy4); r < +disruptor => Disruptor(Enemy5); else Normal(Enemy).
 */
export const SPAWN_BANDS_DESC: readonly WaveBandRates[] = [
  { fromWave: 15, heavyRate: 0.2, fastRate: 0.2, bomberRate: 0.15, disruptorRate: 0.15 },
  { fromWave: 12, heavyRate: 0.2, fastRate: 0.2, bomberRate: 0.1, disruptorRate: 0.1 },
  { fromWave: 10, heavyRate: 0.2, fastRate: 0.2, bomberRate: 0.1, disruptorRate: 0 },
  { fromWave: 8, heavyRate: 0.15, fastRate: 0.15, bomberRate: 0.1, disruptorRate: 0 },
  { fromWave: 5, heavyRate: 0.15, fastRate: 0.15, bomberRate: 0, disruptorRate: 0 },
  { fromWave: 3, heavyRate: 0, fastRate: 0.1, bomberRate: 0, disruptorRate: 0 },
  // else (wave 1-2): all zero => 100% Normal
  { fromWave: 1, heavyRate: 0, fastRate: 0, bomberRate: 0, disruptorRate: 0 },
];

/** Spawn-roll order inside one spawn (EnemySpawner.SpawnWaveCoroutine). Boss waves skip all rolls. */
export const SPAWN_ROLL_ORDER = ["barricadeBuster", "siegeMarker(coop only)", "regularTable"] as const;

/** Fallback spawn cell when MapManager is missing (EnemySpawner.GetRandomSpawnGridPos) */
export const FALLBACK_SPAWN_CELL = { x: -18, y: -1 } as const;

// =====================================================================
// CO-OP ONLY
// =====================================================================
export const COOP_SPAWN = {
  /** MainGame.unity EnemySpawner.coopSpawnInterval: 0.7 */
  spawnIntervalSeconds: 0.7,
  /** MainGame.unity EnemySpawner.coopBarricadeBusterSpawnRate: 0.12 */
  barricadeBusterSpawnRate: 0.12,
  /** MainGame.unity EnemySpawner.siegeMarkerUnlockWave: 6 (never spawns in single player) */
  siegeMarkerUnlockWave: 6,
  /** MainGame.unity EnemySpawner.siegeMarkerSpawnRate: 0.06 (rolled after a failed Buster roll) */
  siegeMarkerSpawnRate: 0.06,
} as const;
