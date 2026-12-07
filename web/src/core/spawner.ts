// EnemySpawner.cs port. The SpawnWaveCoroutine / WaitForSeconds become a timer in state.spawner.
import {
  BARRICADE_BUSTER_SPAWN_RATE,
  BARRICADE_BUSTER_UNLOCK_WAVE,
  BOSS,
  COOP_SPAWN,
  BOSS_WAVE_ENEMY_COUNT,
  ENEMIES_PER_WAVE,
  SPAWN_BANDS_DESC,
  SPAWN_INTERVAL_SECONDS,
} from "./data";
import { spawnEnemy } from "./enemies";
import { getActiveSpawners } from "./map";
import { rngInt, rngNext } from "./rng";
import { emit, type GameState } from "./state";
import { EnemyKind } from "./types";

/** EnemySpawner.StartWave: boss waves (wave % 5 == 0) spawn exactly 1 enemy, others 5 * wave. */
export function startWave(state: GameState, wave: number): void {
  const count = wave % BOSS.waveInterval === 0 ? BOSS_WAVE_ENEMY_COUNT : ENEMIES_PER_WAVE * wave;
  state.spawner = { active: true, remaining: count, timer: 0, wave };
  emit(state, { type: "waveStarted", wave });
}

/** EnemySpawner.IsWaveRunning: still spawning (incl. the final interval wait) or enemies alive. */
export function isWaveRunning(state: GameState): boolean {
  return state.spawner.active || state.enemies.length > 0;
}

/**
 * EnemySpawner.SelectRegularEnemyPrefab: one RNG draw per spawn against cumulative rates heavy -> fast -> bomber -> disruptor;
 * remainder is Normal. Bands are checked from the highest wave down.
 */
export function selectRegularEnemyKind(state: GameState, wave: number, r: number = rngNext(state)): EnemyKind {
  const band = SPAWN_BANDS_DESC.find((b) => wave >= b.fromWave) ?? SPAWN_BANDS_DESC[SPAWN_BANDS_DESC.length - 1];
  let cumulative = band.heavyRate;
  if (r < cumulative) return EnemyKind.Heavy;
  cumulative += band.fastRate;
  if (r < cumulative) return EnemyKind.Fast;
  cumulative += band.bomberRate;
  if (r < cumulative) return EnemyKind.Bomber;
  cumulative += band.disruptorRate;
  if (r < cumulative) return EnemyKind.Disruptor;
  return EnemyKind.Normal;
}

/** One iteration of EnemySpawner.SpawnWaveCoroutine's loop body. */
function spawnOne(state: GameState): void {
  const wave = state.spawner.wave;
  // GetRandomSpawnGridPos: random among active spawners
  const active = getActiveSpawners(state.map);
  const cell = active[rngInt(state, active.length)];
  if (wave % BOSS.waveInterval === 0) {
    spawnEnemy(state, EnemyKind.Boss, cell, wave);
    return;
  }
  // EffectiveBarricadeBusterSpawnRate: 8% single player, 12% CO-OP
  const busterRate = state.isCoop ? COOP_SPAWN.barricadeBusterSpawnRate : BARRICADE_BUSTER_SPAWN_RATE;
  const isBuster = wave >= BARRICADE_BUSTER_UNLOCK_WAVE && rngNext(state) < busterRate;
  // CO-OP only: Siege Marker roll after a failed Buster roll (no RNG draw at all in single player)
  const isSiege = !isBuster && state.isCoop && wave >= COOP_SPAWN.siegeMarkerUnlockWave && rngNext(state) < COOP_SPAWN.siegeMarkerSpawnRate;
  const kind = isBuster ? EnemyKind.BarricadeBuster : isSiege ? EnemyKind.SiegeMarker : selectRegularEnemyKind(state, wave);
  spawnEnemy(state, kind, cell, wave);
}

/** Advances the spawner timer (EnemySpawner coroutine). Spawn, then wait SPAWN_INTERVAL_SECONDS (also after the last one). */
export function updateSpawner(state: GameState, dt: number): void {
  const sp = state.spawner;
  if (!sp.active) return;
  sp.timer -= dt;
  while (sp.active && sp.timer <= 0) {
    if (sp.remaining > 0) {
      spawnOne(state);
      sp.remaining--;
      sp.timer += state.isCoop ? COOP_SPAWN.spawnIntervalSeconds : SPAWN_INTERVAL_SECONDS; // EffectiveSpawnInterval
    } else {
      sp.active = false; // isSpawning = false
    }
  }
}
