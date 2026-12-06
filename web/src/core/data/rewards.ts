// Reward (roguelike buff) numbers. Data only.
// Sources: RewardManager.cs, Tower.cs ApplyRewardStats(), Bullet.cs, GameManager.cs.
import { RewardType, type RewardWeight } from "../types";

/** RewardManager.cs: `const int MaxOffers = 3` (1 guaranteed HealCore card + 2 weighted buff cards) */
export const MAX_OFFERS = 3;
/** RewardManager.cs ShowRewardSelection: number of buff cards drawn from the pool */
export const BUFF_CARDS_DRAWN = 2;

/**
 * Weighted pool for the 2 buff cards. ORDER MATTERS (RNG): the draw walks this list accumulating weights
 * (`randValue <= currentSum`), then removes the chosen entry (and its weight) before the second draw.
 * RewardManager.cs ShowRewardSelection: targetTypes / weights lists.
 */
export const REWARD_POOL: readonly RewardWeight[] = [
  { type: RewardType.IncreaseTowerMaxHP, weight: 0.15 },
  { type: RewardType.IncreaseTowerRange, weight: 0.15 },
  { type: RewardType.IncreaseTowerFireRate, weight: 0.15 },
  { type: RewardType.IncreaseTowerArmor, weight: 0.1 },
  { type: RewardType.IncreaseTowerDamage, weight: 0.15 },
  { type: RewardType.FrostAction, weight: 0.1 },
  { type: RewardType.PiercingShot, weight: 0.1 },
  { type: RewardType.CoreShield, weight: 0.1 },
];

/** RewardManager.cs RewardTypeNames.ShortNames (card titles) */
export const REWARD_SHORT_NAMES: Readonly<Record<RewardType, string>> = {
  [RewardType.HealCore]: "Repair Core",
  [RewardType.IncreaseTowerDamage]: "Damage UP",
  [RewardType.IncreaseTowerFireRate]: "Speed UP",
  [RewardType.IncreaseTowerRange]: "Range UP",
  [RewardType.IncreaseTowerMaxHP]: "HP UP",
  [RewardType.IncreaseTowerArmor]: "Armor UP",
  [RewardType.FrostAction]: "Frost Action",
  [RewardType.PiercingShot]: "Piercing Shot",
  [RewardType.CoreShield]: "Core Shield",
};

/** RewardManager.cs BuildOfferText: card descriptions (English, shown in game) */
export const REWARD_DESCRIPTIONS: Readonly<Record<RewardType, string>> = {
  [RewardType.HealCore]: "Repair +2 Core HP", // value 2; see HEAL_CORE variants below
  [RewardType.IncreaseTowerDamage]: "All Tower ATK +10% per stack",
  [RewardType.IncreaseTowerFireRate]: "All Tower ATK Speed +10% per stack",
  [RewardType.IncreaseTowerRange]: "All Tower Range +10% per stack",
  [RewardType.IncreaseTowerMaxHP]: "All Tower Max HP +15% per stack (Compound)",
  [RewardType.IncreaseTowerArmor]: "All Tower Armor +5% per stack (max 90%)",
  [RewardType.FrostAction]: "Attacks slow enemy move & attack speed by 15% for 1s (stacks)",
  [RewardType.PiercingShot]: "Attacks pierce to hit 1 nearby enemy (50% DMG, +10%/stack)",
  [RewardType.CoreShield]: "Next wave: block 1 hit to the Core completely",
};

/** RewardManager.cs CreateOffer / BuildOfferText: the guaranteed HealCore card. */
export const HEAL_CORE = {
  /** default heal when life is between 6 and max-1 */
  defaultHeal: 2,
  /** heal when life <= emergencyLifeThreshold (and below max) */
  emergencyHeal: 3,
  emergencyLifeThreshold: 5,
  /** life >= max => card becomes "Fortify Core": Core max HP +1 (and life +1) */
  fortifyMaxLifeIncrease: 1,
  titles: { default: "Repair Core", emergency: "Emergency Repair", fortify: "Fortify Core" },
  descriptions: { default: "Repair +2 Core HP", emergency: "Repair +3 Core HP", fortify: "Core Max HP +1" },
} as const;

/** Tower.cs ApplyRewardStats(): effect per stack n (counts live per RewardType). Barricade is never affected. */
export const REWARD_EFFECTS = {
  /** damage = baseDamage * (1 + n * 0.10) (also scales Healer heal amount) */
  damagePerStack: 0.1,
  /** fireRate = baseFireRate * (1 + n * 0.10), always rebuilt from base */
  fireRatePerStack: 0.1,
  /** range = baseRange * (1 + n * 0.10) */
  rangePerStack: 0.1,
  /** maxHp = baseMaxHp * 1.15^n (compound); current HP scales by the same ratio */
  maxHpCompoundBase: 1.15,
  /** armor = baseArmor + n * 5, clamped to MAX_ARMOR (90) */
  armorPointsPerStack: 5,
  /** Frost Action: slow = min(n * 0.15, 0.60) for 1.0 second, on every tower's bullet */
  frostSlowPerStack: 0.15,
  frostSlowMax: 0.6,
  frostSlowDurationSeconds: 1,
  /** Piercing Shot: ratio = min(0.50 + (n-1) * 0.10, 1.0) of bullet damage to 1 other enemy within PIERCING_RANGE */
  piercingBaseRatio: 0.5,
  piercingRatioPerExtraStack: 0.1,
  piercingRatioMax: 1,
  /** Core Shield: absorbs the next single Core hit entirely (GameManager.ActivateCoreShield / TakeDamage) */
  coreShieldAbsorbedHits: 1,
} as const;

/** Bullet.cs / Tower.cs Shoot: a bullet carries max(frostSlowPercent, debuffSlowPercent) and max(durations). */
