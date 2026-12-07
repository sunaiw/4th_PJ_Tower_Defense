// Public API of the browser port's logic core. No DOM / window / Canvas / performance / Math.random inside src/core.
export * from "./types";
export * from "./data";
export { seedToState, rngNext, rngInt, rngRange } from "./rng";
export {
  CellType,
  cellIndex,
  cellToWorld,
  worldToCell,
  dist,
  drainEvents,
  getMaxCostForWave,
  type AbilitiesState,
  type BulletEffects,
  type BulletState,
  type CreateGameOptions,
  type EnemyState,
  type GameConfig,
  type GameEvent,
  type GameState,
  type MapState,
  type PlayerInfo,
  type RewardOffer,
  type RewardOfferState,
  type SpawnerState,
  type SupplyCache,
  type TowerState,
  type Vec,
} from "./state";
export { FIXED_DT, createGame, step, runSteps, enterSetup, beginDefense, finishRewardPhase } from "./step";
export { applyCommand, type Command, type CommandResult } from "./commands";
export { buildInitialMap, canPlaceTower, expandMap, getActiveSpawners, getInitialPath, isCellWalkable, isInsideField, hasWallTile } from "./map";
export { findPath, hasValidPath, getCellDamageCost } from "./pathfinding";
export {
  getPlacementRejectionReason,
  getPlacementCost,
  getDefinition,
  canPlaceMoreInCurrentSetup,
  isPlacementAllowedInCurrentPhase,
  PLACEMENT_MESSAGES,
} from "./towers";
export { isTowerSupplied, getSupplyHops, canRelaySupply, hasAnyOutpost, recalculateSupplyNetwork } from "./supply";
export { applyArmorReduction } from "./combat";
export { selectRegularEnemyKind } from "./spawner";
export { showRewardSelection, buildOffer, computeRewardChooser } from "./rewards";
export { getMaxPersonalCostForWave, getMaxUnionPowerForWave, isUnionPoolType, canAffordPlacement } from "./coop";
export { getLoadout, getCooldownRemaining } from "./abilities";
export { captureSave, serializeSave, parseSave, restoreSave, SAVE_VERSION, type GameSaveData } from "./save";
