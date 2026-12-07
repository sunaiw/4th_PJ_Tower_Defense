// Placement preview (pure query on the core state). Port of TowerManager.UpdatePlacementPreview:
// green when placeable and affordable, red otherwise; the ring shows the tower's range (with Range UP rewards applied).
import {
  REWARD_EFFECTS,
  RewardType,
  TOWER_STATS,
  TowerType,
  canAffordPlacement,
  getDefinition,
  getPlacementCost,
  getPlacementRejectionReason,
  isPlacementAllowedInCurrentPhase,
  type Cell,
  type GameState,
} from "../core";

export interface PlacementPreview {
  cell: Cell;
  type: TowerType;
  valid: boolean;
  /** cost is enough (Unity colours red when unaffordable too) */
  affordable: boolean;
  /** rejection reason of the core check, null if the cell itself is fine */
  reason: string | null;
  /** range ring radius in cells (Outpost: 0.5 like Unity) */
  range: number;
}

/** Preview radius: Outpost 0.5, other towers base range x (1 + Range UP count * rangePerStack). */
export function previewRange(state: GameState, type: TowerType): number {
  if (type === TowerType.Barricade) return 0.5;
  const n = state.rewardCounts[RewardType.IncreaseTowerRange] ?? 0;
  return TOWER_STATS[type].range * (1 + n * REWARD_EFFECTS.rangePerStack);
}

export function getPlacementPreview(state: GameState, type: TowerType, cell: Cell, ownerId: number): PlacementPreview {
  const def = getDefinition(type);
  const allowedNow = isPlacementAllowedInCurrentPhase(state, type) && !!def && state.wave >= def.unlockWave;
  const reason = allowedNow ? getPlacementRejectionReason(state, type, cell, ownerId) : "Placement not allowed now";
  const affordable = canAffordPlacement(state, type, ownerId, getPlacementCost(type));
  return { cell, type, valid: reason === null && affordable, affordable, reason, range: previewRange(state, type) };
}
