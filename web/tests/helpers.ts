import { applyCommand, createGame, type GameState } from "../src/core";
import { createTower } from "../src/core/towers";
import { setTowerOccupant } from "../src/core/map";
import { recalculateSupplyNetwork } from "../src/core/supply";
import { TowerType } from "../src/core/types";

export function newGame(seed = 1): GameState {
  return createGame({ seed });
}

export const reason = (r: { ok: boolean; reason?: string }): string | undefined => (r.ok ? undefined : r.reason);

export const cmdPlace = (s: GameState, t: TowerType, x: number, y: number) =>
  applyCommand(s, { type: "placeTower", towerType: t, cell: { x, y } }, 0);

/** Places via the command path and asserts success. */
export function place(state: GameState, type: TowerType, x: number, y: number) {
  const r = cmdPlace(state, type, x, y);
  if (!r.ok) throw new Error(`place ${type} (${x},${y}) rejected: ${r.reason}`);
  return state.towers[state.towers.length - 1];
}

/** Adds a tower bypassing cost/placement rules (test fixture). */
export function forceTower(state: GameState, type: TowerType, x: number, y: number) {
  const t = createTower(state, type, { x, y }, 0);
  setTowerOccupant(state.map, { x, y }, true);
  recalculateSupplyNetwork(state);
  return t;
}
