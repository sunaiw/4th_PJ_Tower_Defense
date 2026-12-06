// Tower numbers. Data only.
// Sources: Tower.prefab family (serialized), MainGame.unity TowerManager.towerDefinitions, TowerManager.cs, Tower.cs.
import { TowerType, type TowerDefinition, type TowerStats } from "../types";

/** Prefab-serialized stats. Prefab file in the comment; field names match Tower.cs. */
export const TOWER_STATS: Readonly<Record<TowerType, TowerStats>> = {
  // Tower.prefab (towerType 0)
  [TowerType.Normal]: {
    range: 3, fireRate: 1, damage: 2, maxHp: 10, armor: 0,
    splashRadius: 0, splashDamageRatio: 1, debuffSlowPercent: 0, debuffSlowDuration: 0,
    firesBullets: true, sprite: "Towers/Tower.png", offlineSprite: "Towers/Tower_Offline.png",
  },
  // Healer.prefab (towerType 1). bulletPrefab null; `damage` is the heal amount per pulse.
  [TowerType.Healer]: {
    range: 3, fireRate: 1.5, damage: 1, maxHp: 5, armor: 0,
    splashRadius: 0, splashDamageRatio: 1, debuffSlowPercent: 0, debuffSlowDuration: 0,
    firesBullets: false, sprite: "Towers/Healer.png", offlineSprite: "Towers/Healer_Offline.png",
  },
  // Barricade.prefab (towerType 2) = "Outpost". No attack. Not affected by reward buffs (Tower.UpdateStatsFromRewards returns early).
  [TowerType.Barricade]: {
    range: 0, fireRate: 0, damage: 0, maxHp: 20, armor: 0,
    splashRadius: 0, splashDamageRatio: 1, debuffSlowPercent: 0, debuffSlowDuration: 0,
    firesBullets: false, sprite: "Towers/Barricade.png", offlineSprite: null,
  },
  // TankTower.prefab (towerType 3)
  [TowerType.Tank]: {
    range: 2, fireRate: 0.5, damage: 1.5, maxHp: 30, armor: 30,
    splashRadius: 0, splashDamageRatio: 1, debuffSlowPercent: 0, debuffSlowDuration: 0,
    firesBullets: true, sprite: "Towers/TankTower.png", offlineSprite: "Towers/TankTower_Offline.png",
  },
  // SplashTower.prefab (towerType 4)
  [TowerType.Splash]: {
    range: 3.5, fireRate: 0.5, damage: 1.5, maxHp: 10, armor: 0,
    splashRadius: 1.5, splashDamageRatio: 1, debuffSlowPercent: 0, debuffSlowDuration: 0,
    firesBullets: true, sprite: "Towers/SplashTower.png", offlineSprite: "Towers/SplashTower_Offline.png",
  },
  // FrostTower.prefab (towerType 5)
  [TowerType.Frost]: {
    range: 2.5, fireRate: 1, damage: 0.1, maxHp: 8, armor: 20,
    splashRadius: 0, splashDamageRatio: 1, debuffSlowPercent: 0.5, debuffSlowDuration: 3,
    firesBullets: true, sprite: "Towers/FrostTower.png", offlineSprite: "Towers/FrostTower_Offline.png",
  },
};

/**
 * Placement rules, in HUD card order (left to right).
 * MainGame.unity TowerManager.towerDefinitions (scene list is non-empty, so it is used;
 * TowerManager.CreateDefaultDefinitions() holds identical values and is used only when the list is empty).
 */
export const TOWER_DEFINITIONS: readonly TowerDefinition[] = [
  { type: TowerType.Normal, cost: 2, unlockWave: 1, maxPerSetup: 0, displayName: "Tower" },
  { type: TowerType.Tank, cost: 3, unlockWave: 1, maxPerSetup: 0, displayName: "Tank" },
  { type: TowerType.Healer, cost: 4, unlockWave: 3, maxPerSetup: 0, displayName: "Healer" },
  { type: TowerType.Splash, cost: 4, unlockWave: 5, maxPerSetup: 0, displayName: "Splash" },
  { type: TowerType.Frost, cost: 3, unlockWave: 4, maxPerSetup: 0, displayName: "Frost" },
  // "Outpost": cost 0, max 3 new placements per Setup (Defense-phase emergency placement shares the count)
  { type: TowerType.Barricade, cost: 0, unlockWave: 1, maxPerSetup: 3, displayName: "Outpost" },
];

/** Tower.prefab family: maxHealPercentPerSecond (all six prefabs). Heal received per second is capped at maxHp * this. */
export const MAX_HEAL_PERCENT_PER_SECOND = 0.15;
/** Tower.cs Heal(): budget window length in seconds (Time.time - healBudgetWindowStart >= 1f) */
export const HEAL_BUDGET_WINDOW_SECONDS = 1;

// ---- Offline cascade (Tower.cs) ----
/** Tower.prefab family: offlineGraceDuration (Tower.cs default 3.0f) */
export const OFFLINE_GRACE_SECONDS = 3;
/** Tower.prefab family: coopOfflineGraceDuration. CO-OP ONLY (Tower.EffectiveOfflineGraceDuration) */
export const COOP_OFFLINE_GRACE_SECONDS = 5;

// ---- Outpost supply network (TowerManager.cs) ----
/** MainGame.unity TowerManager.supplyRadius: 2.5 (also C# default) */
export const SUPPLY_RADIUS = 2.5;
/** MainGame.unity TowerManager.maxSupplyHops: 2 (also C# default) */
export const MAX_SUPPLY_HOPS = 2;
/** TowerManager.cs BFS: CO-OP Relay Extension. Once the path has gone through another owner's tower, limit is hops + 1. CO-OP ONLY */
export const COOP_RELAY_EXTENSION_EXTRA_HOPS = 1;
/** Tower.cs UpdateStatsFromRewards: Interlink (tower supplied by both players' networks) multiplies fireRate by 1.2. CO-OP ONLY */
export const COOP_INTERLINK_FIRE_RATE_MULTIPLIER = 1.2;
/** MainGame.unity TowerManager.unionApprovalTimeout: 10 (seconds). CO-OP ONLY */
export const COOP_UNION_APPROVAL_TIMEOUT_SECONDS = 10;
/** TowerManager.cs IsUnionPoolType: these types are bought with the shared Union Power and need partner approval. CO-OP ONLY */
export const COOP_UNION_POOL_TYPES: readonly TowerType[] = [TowerType.Healer, TowerType.Splash, TowerType.Frost];

/** Tower.cs: refund = placement cost (buildCost); only if placed in the current wave (Outposts: any wave). Setup phase only. */
export const SELL_REFUNDS_FULL_COST = true;

// ---- Tower-side effects of enemy / reward debuffs ----
/** Tower.cs ApplyRewardStats: reward-driven multipliers live in rewards.ts */
/** Visual only: Tower.prefab m_LocalScale 1x1 cell */
export const TOWER_VISUAL_SCALE = 1;
