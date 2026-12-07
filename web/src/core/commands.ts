// All player actions go through Command -> applyCommand (same path for single player and the future CO-OP host).
import { setLoadout, tryActivateAbility } from "./abilities";
import { respondUnionRequest, tryTransferCost } from "./coop";
import { selectReward, setRewardHover } from "./rewards";
import { beginDefense, finishRewardPhase } from "./step";
import type { GameState, Vec } from "./state";
import { trySellTower, tryPlaceTower, type CommandResult } from "./towers";
import { GamePhase, type Cell, type OperatorAbilityType, type TowerType } from "./types";

export type { CommandResult } from "./towers";

export type Command =
  /** TowerManager.TryPlaceTower (drag & drop onto a cell) */
  | { type: "placeTower"; towerType: TowerType; cell: Cell }
  /** Tower.TrySell (right click on a tower, Setup only) */
  | { type: "sellTower"; towerId: number }
  /** GameManager.StartDefensePhase (START button) */
  | { type: "startWave" }
  /** RewardManager.SelectReward (card index in the shown offer order) */
  | { type: "pickReward"; index: number }
  /** OperatorAbilityManager.TryActivateAbility (key 1/2 at the cursor position, world coordinates) */
  | { type: "useAbility"; slot: number; position: Vec }
  /** OperatorAbilityManager.SetLoadout */
  | { type: "setLoadout"; slot1: OperatorAbilityType; slot2: OperatorAbilityType }
  // ---- CO-OP only ----
  /** TowerManager.HandleUnionResponse: F = approve (not your own request), G = deny */
  | { type: "respondUnion"; approve: boolean }
  /** GameManager.TryTransferCost (T): 1 Personal Cost to the partner, Setup only */
  | { type: "transferCost" }
  /** RewardManager.TrySetHoverAsOwner: reward card the chooser is hovering (-1 = none) */
  | { type: "hoverReward"; index: number };

/** Applies a command on behalf of `playerId`. Returns accept/reject; reject carries the reason string (English, toast-ready). */
export function applyCommand(state: GameState, cmd: Command, playerId: number): CommandResult {
  if (!state.players.some((p) => p.id === playerId)) return { ok: false, reason: "Unknown player" };
  if (state.phase === GamePhase.GameOver) return { ok: false, reason: "Game over" };

  switch (cmd.type) {
    case "placeTower":
      return tryPlaceTower(state, cmd.towerType, cmd.cell, playerId);
    case "sellTower":
      return trySellTower(state, cmd.towerId, playerId);
    case "startWave":
      if (state.phase !== GamePhase.Setup) return { ok: false, reason: "Wave can only be started during the Setup phase" };
      beginDefense(state);
      return { ok: true };
    case "pickReward": {
      if (state.phase !== GamePhase.Reward) return { ok: false, reason: "Not in the Reward phase" };
      const r = selectReward(state, cmd.index, playerId);
      if (!r.ok) return { ok: false, reason: r.reason };
      finishRewardPhase(state);
      return { ok: true };
    }
    case "useAbility":
      return tryActivateAbility(state, playerId, cmd.slot, cmd.position);
    case "setLoadout":
      return setLoadout(state, playerId, cmd.slot1, cmd.slot2);
    case "respondUnion":
      return respondUnionRequest(state, playerId, cmd.approve);
    case "transferCost":
      return tryTransferCost(state, playerId);
    case "hoverReward":
      return setRewardHover(state, playerId, cmd.index);
  }
}
