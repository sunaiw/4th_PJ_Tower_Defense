// Shared type definitions for the data tables (P0). No game logic here.
// Enum values mirror the C# enums (numeric values are the Unity serialized values).

/** TowerManager.cs / Tower.cs: enum TowerType { Normal = 0, Healer = 1, Barricade = 2, Tank = 3, Splash = 4, Frost = 5 } */
export const TowerType = {
  Normal: 0,
  Healer: 1,
  /** Displayed as "Outpost" (supply-network origin). Enum/prefab name kept for compatibility. */
  Barricade: 2,
  Tank: 3,
  Splash: 4,
  Frost: 5,
} as const;
export type TowerType = (typeof TowerType)[keyof typeof TowerType];
export const TOWER_TYPES: readonly TowerType[] = [0, 1, 2, 3, 4, 5];

/** RewardManager.cs: enum RewardType */
export const RewardType = {
  HealCore: 0,
  IncreaseTowerDamage: 1,
  IncreaseTowerFireRate: 2,
  IncreaseTowerRange: 3,
  IncreaseTowerMaxHP: 4,
  IncreaseTowerArmor: 5,
  FrostAction: 6,
  PiercingShot: 7,
  CoreShield: 8,
} as const;
export type RewardType = (typeof RewardType)[keyof typeof RewardType];
export const REWARD_TYPES: readonly RewardType[] = [0, 1, 2, 3, 4, 5, 6, 7, 8];

/** OperatorAbilityManager.cs: enum OperatorAbilityType (CO-OP only) */
export const OperatorAbilityType = {
  Overcharge: 0,
  FieldRepair: 1,
  FreezeZone: 2,
  TauntBeacon: 3,
} as const;
export type OperatorAbilityType = (typeof OperatorAbilityType)[keyof typeof OperatorAbilityType];
export const OPERATOR_ABILITY_TYPES: readonly OperatorAbilityType[] = [0, 1, 2, 3];

/** OperatorAbilityManager.cs: enum ComboKind (CO-OP only) */
export const ComboKind = {
  FullBurst: 0,
  DeepFreeze: 1,
  FullRestore: 2,
  Shatter: 3,
  FocusFire: 4,
  Reinforce: 5,
} as const;
export type ComboKind = (typeof ComboKind)[keyof typeof ComboKind];

/** GameManager.cs: enum GamePhase */
export const GamePhase = {
  Setup: 0,
  Defense: 1,
  Reward: 2,
  GameOver: 3,
} as const;
export type GamePhase = (typeof GamePhase)[keyof typeof GamePhase];

/** Enemy prefabs / runtime-built special enemies. Not a C# enum (EnemySpawner uses prefab references). */
export const EnemyKind = {
  /** Enemy.prefab (normal) */
  Normal: "Normal",
  /** Enemy2.prefab (fast, ignores towers) */
  Fast: "Fast",
  /** Enemy3.prefab (heavy, armored) */
  Heavy: "Heavy",
  /** Enemy4.prefab (Bomber, splash attack) */
  Bomber: "Bomber",
  /** Enemy5.prefab (Disruptor, tower attack-speed debuff) */
  Disruptor: "Disruptor",
  /** Enemy.SetupBoss (built from Enemy3.prefab) */
  Boss: "Boss",
  /** Enemy.SetupBarricadeBuster (built from Enemy.prefab) */
  BarricadeBuster: "BarricadeBuster",
  /** Enemy.SetupSiegeMarker (built from Enemy.prefab). CO-OP only. */
  SiegeMarker: "SiegeMarker",
} as const;
export type EnemyKind = (typeof EnemyKind)[keyof typeof EnemyKind];

/** Grid cell coordinate (Unity Vector3Int without z). */
export interface Cell {
  readonly x: number;
  readonly y: number;
}

/** Prefab-serialized tower stats (Tower.prefab family). */
export interface TowerStats {
  readonly range: number;
  /** shots (or heals for Healer) per second */
  readonly fireRate: number;
  /** damage per shot; heal amount for Healer */
  readonly damage: number;
  readonly maxHp: number;
  /** damage reduction percent (0..90) */
  readonly armor: number;
  readonly splashRadius: number;
  readonly splashDamageRatio: number;
  readonly debuffSlowPercent: number;
  readonly debuffSlowDuration: number;
  /** Fires a bullet at enemies (false for Healer/Barricade) */
  readonly firesBullets: boolean;
  /** Art file (public/art/Towers/...) */
  readonly sprite: string;
  readonly offlineSprite: string | null;
}

/** TowerManager.TowerDefinition (placement rules). */
export interface TowerDefinition {
  readonly type: TowerType;
  readonly cost: number;
  readonly unlockWave: number;
  /** per-Setup placement cap; 0 = unlimited */
  readonly maxPerSetup: number;
  readonly displayName: string;
}

/** Prefab-serialized enemy stats (Enemy*.prefab) plus effective avoidThreats. */
export interface EnemyStats {
  readonly speed: number;
  readonly maxHp: number;
  readonly armor: number;
  readonly coreDamage: number;
  readonly ignoreTowers: boolean;
  readonly attackRange: number;
  readonly fireRate: number;
  readonly damage: number;
  readonly attackSplashRadius: number;
  readonly attackSplashDamageRatio: number;
  readonly towerAttackSpeedDebuffPercent: number;
  readonly towerAttackSpeedDebuffDuration: number;
  readonly lockTargetAndStopMoving: boolean;
  /** Effective A* threat avoidance after Awake()/ScaleStats() overrides. */
  readonly avoidThreats: boolean;
  readonly sprite: string;
}

export interface WaveBandRates {
  /** inclusive lower bound of the wave band */
  readonly fromWave: number;
  readonly heavyRate: number;
  readonly fastRate: number;
  readonly bomberRate: number;
  readonly disruptorRate: number;
}

export interface RewardWeight {
  readonly type: RewardType;
  readonly weight: number;
}
