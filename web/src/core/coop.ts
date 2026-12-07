// CO-OP only rules shared by several modules (GameManager two-layer cost, Union Power approval, Transfer, notices).
// Original: GameManager.cs (Personal Cost / Union Power / Transfer), TowerManager.cs (Union pending flow),
// HUDManager.cs (Offline aggregation window). Nothing here runs in single player.
import {
  COOP,
  COOP_UNION_APPROVAL_TIMEOUT_SECONDS,
  COOP_UNION_POOL_TYPES,
  KILL_BONUS_DIVISOR,
  KILL_BONUS_MAX,
} from "./data";
import { cellToWorld, emit, getMaxCostForWave, type GameState } from "./state";
import { getPlacementRejectionReason, spawnTowerAs, type CommandResult } from "./towers";
import { GamePhase, type TowerType } from "./types";

const OFFLINE_AGGREGATE_WINDOW_SECONDS = 0.5;

/** GameManager.GetMaxPersonalCostForWave: ceil(max cost / 2) */
export function getMaxPersonalCostForWave(wave: number): number {
  return Math.ceil(getMaxCostForWave(wave) / COOP.personalCostDivisor);
}

/** GameManager.GetMaxUnionPowerForWave: 0 for wave <= 2, else 3 + min(wave / 3, 4) */
export function getMaxUnionPowerForWave(wave: number): number {
  if (wave <= COOP.unionPowerZeroUntilWave) return 0;
  return COOP.unionPowerBase + Math.min(Math.floor(wave / COOP.unionPowerWaveDivisor), COOP.unionPowerMaxWaveBonus);
}

/** TowerManager.IsUnionPoolType */
export function isUnionPoolType(type: TowerType): boolean {
  return COOP_UNION_POOL_TYPES.includes(type);
}

/**
 * Setup-start resource refill for CO-OP (GameLoopCoroutine, IsCoop part). Must run BEFORE killCounts are reset because
 * the per-player kill bonus uses the previous wave's kills.
 */
export function refillCoopResources(state: GameState): void {
  const c = state.coop;
  const cap = getMaxPersonalCostForWave(state.wave);
  for (let p = 0; p < 2; p++) {
    const bonus = Math.min(Math.floor(state.killCounts[p] / KILL_BONUS_DIVISOR), KILL_BONUS_MAX);
    c.personalCap[p] = cap;
    c.personalCost[p] = cap + bonus;
    c.damageDealt[p] = 0;
    c.rescues[p] = 0;
  }
  c.unionCap = getMaxUnionPowerForWave(state.wave);
  c.unionPower = c.unionCap;
  c.transferRemaining = COOP.transferMaxPerWave;
  c.unionPending = null;
  c.rewardHover = -1;
}

/** GameManager.SpendPersonalCost */
export function spendPersonalCost(state: GameState, ownerId: number, amount: number): boolean {
  const p = ownerId === 1 ? 1 : 0;
  if (state.coop.personalCost[p] >= amount) {
    state.coop.personalCost[p] -= amount;
    return true;
  }
  return false;
}

/** GameManager.AddPersonalCost: clamped to the wave cap (without the kill bonus) */
export function addPersonalCost(state: GameState, ownerId: number, amount: number): void {
  const p = ownerId === 1 ? 1 : 0;
  state.coop.personalCost[p] = Math.min(Math.max(state.coop.personalCost[p] + amount, 0), state.coop.personalCap[p]);
}

/** GameManager.SpendUnionPower */
export function spendUnionPower(state: GameState, amount: number): boolean {
  if (state.coop.unionPower >= amount) {
    state.coop.unionPower -= amount;
    return true;
  }
  return false;
}

/** GameManager.AddUnionPower: clamped to the wave cap */
export function addUnionPower(state: GameState, amount: number): void {
  state.coop.unionPower = Math.min(Math.max(state.coop.unionPower + amount, 0), state.coop.unionCap);
}

/** GameManager.TryTransferCost: Setup only, 1 Personal Cost to the partner, max 3 per wave, receiver is not clamped. */
export function tryTransferCost(state: GameState, fromOwnerId: number): CommandResult {
  const c = state.coop;
  if (!state.isCoop || state.phase !== GamePhase.Setup) return { ok: false, reason: "Transfer is only available during the Setup phase" };
  if (c.transferRemaining <= 0) return { ok: false, reason: "No transfers left this wave" };
  const from = fromOwnerId === 1 ? 1 : 0;
  const to = from === 0 ? 1 : 0;
  if (c.personalCost[from] < 1) return { ok: false, reason: "No cost to transfer" };
  c.personalCost[from] -= 1;
  c.personalCost[to] += 1;
  c.transferRemaining--;
  return { ok: true };
}

/** TowerManager.StartUnionPendingRequest */
export function startUnionRequest(state: GameState, towerType: TowerType, requesterId: number, cell: { x: number; y: number }, cost: number): void {
  state.coop.unionPending = {
    towerType,
    requesterId,
    cell: { x: cell.x, y: cell.y },
    cost,
    remaining: COOP_UNION_APPROVAL_TIMEOUT_SECONDS,
  };
  emit(state, { type: "toast", message: "Union request sent. Waiting for approval...", ownerId: requesterId });
}

/** TowerManager.ClearPendingUnionRequest */
export function clearUnionRequest(state: GameState): void {
  state.coop.unionPending = null;
}

/**
 * TowerManager.HandleUnionResponse (F = approve, G = deny). Approve is refused for the requester themself.
 * Deviation: the placement is validated again at approval (Unity spawns directly; the board may have changed in the 10 s).
 */
export function respondUnionRequest(state: GameState, responderId: number, approve: boolean): CommandResult {
  const pend = state.coop.unionPending;
  if (!state.isCoop || !pend) return { ok: false, reason: "No union request is pending" };
  if (!approve) {
    clearUnionRequest(state);
    emit(state, { type: "toast", message: "Union request denied", ownerId: pend.requesterId });
    return { ok: true };
  }
  if (responderId === pend.requesterId) return { ok: false, reason: "You cannot approve your own request" };
  const reason = getPlacementRejectionReason(state, pend.towerType, pend.cell, pend.requesterId);
  if (reason !== null) {
    clearUnionRequest(state);
    emit(state, { type: "toast", message: reason, ownerId: pend.requesterId });
    return { ok: false, reason };
  }
  if (!spendUnionPower(state, pend.cost)) {
    clearUnionRequest(state);
    emit(state, { type: "toast", message: "Not enough Union Power" });
    return { ok: false, reason: "Not enough Union Power" };
  }
  clearUnionRequest(state);
  spawnTowerAs(state, pend.towerType, pend.cell, pend.requesterId);
  return { ok: true };
}

/** HUDManager.ReportTowerOffline: opens a 0.5 s window per owner; the aggregated count is emitted once. */
export function reportTowerOffline(state: GameState, ownerId: number): void {
  const a = state.coop.offlineAgg[ownerId === 1 ? 1 : 0];
  if (a.timer < 0) a.timer = OFFLINE_AGGREGATE_WINDOW_SECONDS;
  a.count++;
}

/** Per-step CO-OP bookkeeping: union request timeout / phase end cancel, Offline aggregation windows. */
export function updateCoop(state: GameState, dt: number): void {
  if (!state.isCoop) return;
  const c = state.coop;
  const pend = c.unionPending;
  if (pend) {
    if (state.phase !== GamePhase.Setup) {
      clearUnionRequest(state);
    } else {
      pend.remaining -= dt;
      if (pend.remaining <= 0) {
        clearUnionRequest(state);
        emit(state, { type: "toast", message: "Union request timed out", ownerId: pend.requesterId });
      }
    }
  }
  for (let p = 0; p < 2; p++) {
    const a = c.offlineAgg[p];
    if (a.timer < 0) continue;
    a.timer -= dt;
    if (a.timer <= 0) {
      emit(state, { type: "towersOffline", ownerId: p, count: Math.min(Math.max(a.count, 1), 255) });
      a.count = 0;
      a.timer = -1;
    }
  }
}

/** Centre of a cell (used by the pending-request ghost). */
export function pendingGhostPos(state: GameState): { x: number; y: number } | null {
  const p = state.coop.unionPending;
  return p ? cellToWorld(p.cell) : null;
}

/** Presentation helper: can this owner pay for the tower from the right pool (Personal or Union)? */
export function canAffordPlacement(state: GameState, type: TowerType, ownerId: number, cost: number): boolean {
  if (!state.isCoop) return state.cost >= cost;
  return isUnionPoolType(type) ? state.coop.unionPower >= cost : (state.coop.personalCost[ownerId === 1 ? 1 : 0] ?? 0) >= cost;
}
