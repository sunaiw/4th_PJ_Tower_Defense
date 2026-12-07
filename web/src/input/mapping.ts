// Pure input -> intent mapping (no DOM). The controller feeds mouse/keyboard facts in and executes the result.
// Unity UX being ported (TowerManager / Tower.OnMouseOver / HUD cards):
//   - place: drag a HUD card onto the field (browser port: click a card to select it, then left click a cell)
//   - sell: right click on a tower (Setup phase only)
//   - range: hover shows a tower's range, left click on a tower in Setup toggles it
import {
  CORE_GRID_POS,
  GamePhase,
  TowerType,
  TOWER_DEFINITIONS,
  canPlaceMoreInCurrentSetup,
  getDefinition,
  isPlacementAllowedInCurrentPhase,
  type Cell,
  type Command,
  type GameState,
  type TowerState,
} from "../core";

export type InputAction =
  | { kind: "command"; cmd: Command }
  | { kind: "toggleRange"; towerId: number }
  | { kind: "select"; towerType: TowerType | null }
  | { kind: "none" };

/** Live tower at a cell (the core keeps one tower per cell). */
export function findTowerAtCell(state: GameState, c: Cell): TowerState | null {
  return state.towers.find((t) => !t.dead && t.cell.x === c.x && t.cell.y === c.y) ?? null;
}

/**
 * Left click on the field.
 *  - A tower type is selected -> placeTower command (the core validates and returns the rejection reason).
 *  - Nothing selected, a tower is under the cursor during Setup -> toggle its range ring (Tower.OnMouseOver).
 */
export function resolveLeftClick(state: GameState, selected: TowerType | null, cell: Cell | null): InputAction {
  if (!cell) return { kind: "none" };
  if (selected !== null) return { kind: "command", cmd: { type: "placeTower", towerType: selected, cell } };
  const tower = findTowerAtCell(state, cell);
  if (tower && state.phase === GamePhase.Setup) return { kind: "toggleRange", towerId: tower.id };
  return { kind: "none" };
}

/**
 * Right click on the field.
 *  - On a tower -> sellTower (the core enforces Setup-only and the refund rule).
 *  - Otherwise, with a card selected -> deselect (cancel placement).
 */
export function resolveRightClick(state: GameState, selected: TowerType | null, cell: Cell | null): InputAction {
  if (cell) {
    const tower = findTowerAtCell(state, cell);
    if (tower) return { kind: "command", cmd: { type: "sellTower", towerId: tower.id } };
  }
  if (selected !== null) return { kind: "select", towerType: null };
  return { kind: "none" };
}

export type KeyAction =
  | { kind: "selectCard"; index: number }
  | { kind: "deselect" }
  | { kind: "startWave" }
  | { kind: "togglePause" }
  | { kind: "cycleSpeed" }
  | { kind: "pickReward"; index: number };

/**
 * Keyboard shortcuts. Not in Unity (it is mouse-only apart from CO-OP keys); added for the browser version:
 * 1-6 select the HUD card (card order), Esc deselect, Space start wave, P pause, F speed.
 * During the Reward phase 1-3 pick the offered reward instead.
 */
export function resolveKey(key: string, phase: GamePhase): KeyAction | null {
  if (phase === GamePhase.Reward && /^[1-9]$/.test(key)) return { kind: "pickReward", index: Number(key) - 1 };
  if (/^[1-6]$/.test(key)) return { kind: "selectCard", index: Number(key) - 1 };
  switch (key) {
    case "Escape":
      return { kind: "deselect" };
    case " ":
    case "Enter":
      return phase === GamePhase.Setup ? { kind: "startWave" } : null;
    case "p":
    case "P":
      return { kind: "togglePause" };
    case "f":
    case "F":
      return { kind: "cycleSpeed" };
    default:
      return null;
  }
}

/** Card index (HUD order) -> tower type, or null if the card cannot be chosen right now. */
export function cardTypeAt(state: GameState, index: number): TowerType | null {
  const def = TOWER_DEFINITIONS[index];
  if (!def) return null;
  return isCardAvailable(state, def.type) ? def.type : null;
}

/** HUDManager.UpdateCardState: wave unlock + phase (Defense: Outpost only) + remaining per-setup count. */
export function isCardAvailable(state: GameState, type: TowerType): boolean {
  const def = getDefinition(type);
  if (!def) return false;
  return state.wave >= def.unlockWave && isPlacementAllowedInCurrentPhase(state, type) && canPlaceMoreInCurrentSetup(state, type);
}

// ---------------------------------------------------------------- touch selection (P8)

/** What a tap landed on: a tower, the core, or nothing. */
export type TouchPick = { kind: "tower"; towerId: number } | { kind: "core" } | null;

/** The Core occupies the 2x2 cells CORE_GRID_POS .. +1 (world rect [x, x+2) x [y, y+2)). */
export function isCoreCell(c: Cell): boolean {
  return c.x >= CORE_GRID_POS.x && c.x <= CORE_GRID_POS.x + 1 && c.y >= CORE_GRID_POS.y && c.y <= CORE_GRID_POS.y + 1;
}

/**
 * Picks what is under a finger. The cell under the finger wins; otherwise the nearest tower (or the Core) within
 * `radius` world units, because a fingertip is much bigger than a 17 px cell.
 */
export function pickAt(state: GameState, world: { x: number; y: number }, radius: number): TouchPick {
  const cell = { x: Math.floor(world.x), y: Math.floor(world.y) };
  const exact = findTowerAtCell(state, cell);
  if (exact) return { kind: "tower", towerId: exact.id };
  if (isCoreCell(cell)) return { kind: "core" };
  let best: TowerState | null = null;
  let bestD = radius;
  for (const t of state.towers) {
    if (t.dead) continue;
    const d = Math.hypot(t.pos.x - world.x, t.pos.y - world.y);
    if (d <= bestD) {
      best = t;
      bestD = d;
    }
  }
  if (best) return { kind: "tower", towerId: best.id };
  const cx = CORE_GRID_POS.x + 1;
  const cy = CORE_GRID_POS.y + 1;
  const dx = Math.max(Math.abs(world.x - cx) - 1, 0);
  const dy = Math.max(Math.abs(world.y - cy) - 1, 0);
  return Math.hypot(dx, dy) <= radius ? { kind: "core" } : null;
}

/** The touch "selection" (tower or Core): the same state the PC range toggle / hover shows. */
export type TouchSelection = { kind: "tower"; towerId: number } | { kind: "core" } | null;

/** Tapping the selected tower again clears it; tapping empty ground clears; the Core toggles too. */
export function resolveTap(current: TouchSelection, pick: TouchPick): TouchSelection {
  if (!pick) return null;
  if (current && current.kind === pick.kind && (pick.kind === "core" || (current.kind === "tower" && current.towerId === pick.towerId))) return null;
  return pick;
}

/**
 * The SELL button: only for a tower the core would actually sell (mirrors trySellTower: Setup phase, own tower in CO-OP,
 * built this wave or an Outpost). Returns the refund (= build cost), or null.
 */
export function sellOffer(state: GameState, towerId: number, playerId: number): { refund: number } | null {
  const t = state.towers.find((x) => x.id === towerId && !x.dead);
  if (!t || state.phase !== GamePhase.Setup) return null;
  if (state.isCoop && t.ownerId !== playerId) return null;
  if (!(t.type === TowerType.Barricade || t.placedWave === state.wave)) return null;
  return { refund: t.buildCost };
}
