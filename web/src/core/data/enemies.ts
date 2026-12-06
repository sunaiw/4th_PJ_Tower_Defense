// Enemy numbers. Data only.
// Sources: Enemy.prefab .. Enemy5.prefab (serialized), Enemy.cs (consts, SetupBoss/SetupBarricadeBuster/SetupSiegeMarker, ScaleStats).
import { EnemyKind, type EnemyStats } from "../types";

/** Enemy.prefab..Enemy5.prefab: hpGrowthRatePerWave (identical in all five prefabs; Enemy.cs default 0.13f) */
export const HP_GROWTH_RATE_PER_WAVE = 0.13;
/** Enemy.prefab..Enemy5.prefab: damageGrowthRatePerWave (identical in all five prefabs; Enemy.cs default 0.10f) */
export const DAMAGE_GROWTH_RATE_PER_WAVE = 0.1;

/**
 * Prefab-serialized stats for the five regular enemies (Wave 1 values; scale with the formula above via Enemy.ScaleStats).
 * avoidThreats: Enemy.cs default true; forced false by Awake() when ignoreTowers, and by ScaleStats() when lockTargetAndStopMoving.
 */
export const ENEMY_STATS: Readonly<Record<"Normal" | "Fast" | "Heavy" | "Bomber" | "Disruptor", EnemyStats>> = {
  // Enemy.prefab
  [EnemyKind.Normal]: {
    speed: 2, maxHp: 6, armor: 0, coreDamage: 1, ignoreTowers: false,
    attackRange: 2, fireRate: 0.5, damage: 1,
    attackSplashRadius: 0, attackSplashDamageRatio: 1,
    towerAttackSpeedDebuffPercent: 0, towerAttackSpeedDebuffDuration: 3,
    lockTargetAndStopMoving: false, avoidThreats: true, sprite: "Enemies/Enemy.png",
  },
  // Enemy2.prefab (ignoreTowers -> avoidThreats false via Enemy.Awake)
  [EnemyKind.Fast]: {
    speed: 3, maxHp: 6, armor: 0, coreDamage: 1, ignoreTowers: true,
    attackRange: 1, fireRate: 0.5, damage: 1,
    attackSplashRadius: 0, attackSplashDamageRatio: 1,
    towerAttackSpeedDebuffPercent: 0, towerAttackSpeedDebuffDuration: 3,
    lockTargetAndStopMoving: false, avoidThreats: false, sprite: "Enemies/Enemy2.png",
  },
  // Enemy3.prefab (lockTargetAndStopMoving -> ignoreTowers/avoidThreats false via ScaleStats). Also the base of the Boss.
  [EnemyKind.Heavy]: {
    speed: 1, maxHp: 12, armor: 35, coreDamage: 1, ignoreTowers: false,
    attackRange: 1, fireRate: 0.5, damage: 1,
    attackSplashRadius: 0, attackSplashDamageRatio: 1,
    towerAttackSpeedDebuffPercent: 0, towerAttackSpeedDebuffDuration: 3,
    lockTargetAndStopMoving: true, avoidThreats: false, sprite: "Enemies/Enemy3.png",
  },
  // Enemy4.prefab (Bomber). avoidThreats stays at the C# default true (no override applies).
  [EnemyKind.Bomber]: {
    speed: 1.5, maxHp: 8, armor: 0, coreDamage: 1, ignoreTowers: false,
    attackRange: 2.5, fireRate: 0.4, damage: 1,
    attackSplashRadius: 1.5, attackSplashDamageRatio: 1,
    towerAttackSpeedDebuffPercent: 0, towerAttackSpeedDebuffDuration: 3,
    lockTargetAndStopMoving: false, avoidThreats: true, sprite: "Enemies/Enemy4.png",
  },
  // Enemy5.prefab (Disruptor). avoidThreats stays at the C# default true (no override applies).
  [EnemyKind.Disruptor]: {
    speed: 2, maxHp: 5, armor: 0, coreDamage: 1, ignoreTowers: false,
    attackRange: 2.5, fireRate: 0.5, damage: 0.5,
    attackSplashRadius: 0, attackSplashDamageRatio: 1,
    towerAttackSpeedDebuffPercent: 0.4, towerAttackSpeedDebuffDuration: 3,
    lockTargetAndStopMoving: false, avoidThreats: true, sprite: "Enemies/Enemy5.png",
  },
};

/** Enemy.SetupBoss (base prefab: Enemy3.prefab). Waves that are multiples of BOSS_WAVE_INTERVAL spawn only the boss. */
export const BOSS = {
  /** EnemySpawner.cs: isBossWave = wave % 5 == 0 */
  waveInterval: 5,
  /** EnemySpawner.cs: bossPrefab = enemy3Prefab (fallback enemyPrefab) */
  baseKind: EnemyKind.Heavy,
  /** Enemy.cs SetupBoss: maxHp = base * (1+hpGrowth)^(wave-1) * sqrt(wave) * hpSqrtWaveMultiplier */
  hpSqrtWaveMultiplier: 3,
  /** Enemy.cs SetupBoss: damage = base * (1+dmgGrowth)^(wave-1) * (1 + wave / damageWaveDivisor * damageWaveStep) */
  damageWaveDivisor: 5,
  damageWaveStep: 0.1,
  attackRange: 3,
  fireRate: 1,
  coreDamage: 10,
  speed: 2,
  armor: 0,
  lockTargetAndStopMoving: true,
  ignoreTowers: false,
  avoidThreats: false,
  /** Enemy.cs ApplyBossVisuals: transform scale x1.8 */
  visualScale: 1.8,
  sprite: "Enemies/Boss.png",
  /** Enemy.prefab..: bossEnrageInterval (seconds of continuous lock per enrage stack) */
  enrageIntervalSeconds: 5,
  /** Enemy.prefab..: bossEnrageDamageStep (damage *= 1 + step per stack, compounding) */
  enrageDamageStep: 0.3,
} as const;

/** Enemy.SetupBarricadeBuster (base prefab: Enemy.prefab). Spawned by EnemySpawner roll, see waves.ts. */
export const BARRICADE_BUSTER = {
  /** Enemy.cs: maxHp = 6.0 * hpScale(wave) */
  baseMaxHp: 6,
  speed: 2,
  coreDamage: 1,
  attackRange: 1.5,
  fireRate: 0.33,
  /** Enemy.cs: damage = 9999 (damage growth is NOT applied) */
  damage: 9999,
  ignoreTowers: false,
  avoidThreats: false,
  armor: 0,
  /** Targets Barricade (Outpost) only */
  targetsBarricadeOnly: true,
  sprite: "Enemies/BarricadeBuster.png",
} as const;

/** Enemy.SetupSiegeMarker (base prefab: Enemy.prefab). CO-OP ONLY. */
export const SIEGE_MARKER = {
  /** Enemy.cs: maxHp = 12.0 * hpScale(wave) */
  baseMaxHp: 12,
  /** Enemy.cs: damage = 4.0 * damageScale(wave) */
  baseDamage: 4,
  speed: 1.2,
  fireRate: 0.5,
  attackRange: 1.5,
  armor: 0,
  coreDamage: 1,
  ignoreTowers: false,
  avoidThreats: false,
  sprite: "Enemies/SiegeMarker.png",
} as const;

/** Enemy.GetStandardEnemyHpForWave (used by Shatter combo, CO-OP): 6.0 * 1.13^(wave-1) */
export const STANDARD_ENEMY_BASE_HP = 6;

/** Enemy.cs: RemoteSnapDistance etc. are net-only and intentionally omitted. */
/** Enemy.cs Update: target re-search uses TARGET_SEARCH_INTERVAL (game.ts). Enemy target priority: Healer > normal tower > Barricade. */
/** Enemy prefab m_LocalScale = 1x1 cell (Boss x1.8) */
export const ENEMY_VISUAL_SCALE = 1;
