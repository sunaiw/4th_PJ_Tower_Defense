// Operator Ability / Sync Combo numbers. CO-OP ONLY. Data only.
// Sources: OperatorAbilityManager.cs consts, Tower.cs consts. (Not serialized in any scene/prefab: the component is added at runtime.)
import { ComboKind, OperatorAbilityType } from "../types";

/** OperatorAbilityManager.cs: default loadouts (player1Loadout / player2Loadout field initializers). CO-OP ONLY */
export const DEFAULT_LOADOUTS = {
  player0: [OperatorAbilityType.Overcharge, OperatorAbilityType.FieldRepair],
  player1: [OperatorAbilityType.FreezeZone, OperatorAbilityType.TauntBeacon],
} as const;

/** OperatorAbilityManager.cs: *Cooldown consts (seconds, scaled by game speed) */
export const ABILITY_COOLDOWN_SECONDS: Readonly<Record<OperatorAbilityType, number>> = {
  [OperatorAbilityType.Overcharge]: 25,
  [OperatorAbilityType.FieldRepair]: 30,
  [OperatorAbilityType.FreezeZone]: 35,
  [OperatorAbilityType.TauntBeacon]: 45,
};

export const ABILITY_NAMES: Readonly<Record<OperatorAbilityType, string>> = {
  [OperatorAbilityType.Overcharge]: "Overcharge",
  [OperatorAbilityType.FieldRepair]: "Field Repair",
  [OperatorAbilityType.FreezeZone]: "Freeze Zone",
  [OperatorAbilityType.TauntBeacon]: "Taunt Beacon",
};

/** OperatorAbilityManager.cs single-effect consts. Only usable in the Defense phase. */
export const ABILITY_EFFECTS = {
  /** OverchargeDuration (s). Target = nearest tower within overchargePickTolerance of the cursor. */
  overchargeDurationSeconds: 5,
  /** Tower.cs OverchargeFireRateMultiplier */
  overchargeFireRateMultiplier: 2,
  /** OverchargeTargetPickTolerance (cells) */
  overchargePickTolerance: 0.6,
  /** FieldRepairRadius / FieldRepairHealPercent (of maxHp; ignores the per-second heal cap; Barricade excluded) */
  fieldRepairRadius: 3,
  fieldRepairHealPercent: 0.3,
  /** FreezeZoneRadius / SlowPercent / SlowDuration (enemies) */
  freezeZoneRadius: 3,
  freezeZoneSlowPercent: 0.5,
  freezeZoneSlowDurationSeconds: 3,
  /** TauntBeaconRadius / Duration (enemies are pulled to the point and stop attacking) */
  tauntBeaconRadius: 4,
  tauntBeaconDurationSeconds: 5,
} as const;

/** OperatorAbilityManager.cs Sync Combo consts. */
export const COMBO = {
  /** ComboWindowSeconds: second cast within this time ... */
  windowSeconds: 2,
  /** ComboRadius: ... and within this distance of the first cast, by a different player */
  radius: 3,
  /** ComboCooldownReductionRatio: both casters' CDs are cut by 20% */
  cooldownReductionRatio: 0.2,
  /** FocusFireRangeMultiplier */
  focusFireRangeMultiplier: 1.5,
  /** DeepFreezeSlowPercent / Duration */
  deepFreezeSlowPercent: 0.7,
  deepFreezeSlowDurationSeconds: 8,
  /** ReinforceDuration (s); Tower.cs ReinforceArmorBonusPoints = +20 armor points (capped at 90) */
  reinforceDurationSeconds: 8,
  reinforceArmorBonusPoints: 20,
  /** ShatterDamagePercentOfBaselineHp: damage = 0.40 * (6.0 * 1.13^(wave-1)) to slowed enemies within radius */
  shatterDamagePercentOfBaselineHp: 0.4,
} as const;

/** OperatorAbilityManager.ResolveComboKind: same type pairs. Priority: same-type > Shatter(Overcharge+Freeze) > FocusFire(any Taunt) > Reinforce(FieldRepair+Overcharge/Freeze). */
export const COMBO_SAME_TYPE: Readonly<Record<OperatorAbilityType, ComboKind>> = {
  [OperatorAbilityType.Overcharge]: ComboKind.FullBurst,
  [OperatorAbilityType.FreezeZone]: ComboKind.DeepFreeze,
  [OperatorAbilityType.FieldRepair]: ComboKind.FullRestore,
  [OperatorAbilityType.TauntBeacon]: ComboKind.FocusFire,
};

export const COMBO_NAMES: Readonly<Record<ComboKind, string>> = {
  [ComboKind.FullBurst]: "Full Burst",
  [ComboKind.DeepFreeze]: "Deep Freeze",
  [ComboKind.FullRestore]: "Full Restore",
  [ComboKind.Shatter]: "Shatter",
  [ComboKind.FocusFire]: "Focus Fire",
  [ComboKind.Reinforce]: "Reinforce",
};
