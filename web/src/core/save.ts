// SaveData.cs / SaveSystem.cs port as pure functions. localStorage access is P3 (presentation).
// Format follows セーブ・ロード機能仕様書.md (Setup phase only). Extra browser-only fields: rng, loadouts.
import { cellToWorld, type GameState } from "./state";
import { buildInitialMap, expandMap, setTowerOccupant } from "./map";
import { enterSetup } from "./step";
import { createEmptyState, type CreateGameOptions } from "./state";
import { recalculateSupplyNetwork } from "./supply";
import { createTower } from "./towers";
import { GamePhase, REWARD_TYPES, TOWER_TYPES, TowerType, type OperatorAbilityType } from "./types";

export const SAVE_VERSION = 1;

export interface TowerSaveData {
  type: number;
  cellX: number;
  cellY: number;
  ownerId: number;
  currentHp: number;
  placedWave: number;
  requiresSupply: boolean;
  outpostNumber: number;
}
export interface CountEntry {
  type: number;
  count: number;
}
export interface GameSaveData {
  saveVersion: number;
  savedAtUtc: string;
  currentWave: number;
  life: number;
  initialLife: number;
  cost: number;
  coreShieldActive: boolean;
  killCounts: number[];
  rewardCounts: CountEntry[];
  towers: TowerSaveData[];
  nextOutpostNumberByOwner: number[];
  placedCountsInCurrentSetup: CountEntry[];
  /** browser-only: RNG state so a loaded game continues the same random sequence */
  rng?: number;
  /** browser-only: operator ability loadouts [owner][slot] */
  loadouts?: number[][];
}

/** SaveSystem.CaptureCurrentState. Returns null outside the Setup phase (Unity never saves during Defense/Reward). */
export function captureSave(state: GameState, savedAtUtc = ""): GameSaveData | null {
  if (state.phase !== GamePhase.Setup) return null;
  return {
    saveVersion: SAVE_VERSION,
    savedAtUtc,
    currentWave: state.wave,
    life: state.life,
    initialLife: state.initialLife,
    cost: state.cost,
    coreShieldActive: state.coreShieldActive,
    killCounts: [state.killCounts[0], state.killCounts[1]],
    rewardCounts: REWARD_TYPES.map((t) => ({ type: t, count: state.rewardCounts[t] })),
    towers: state.towers.map((t) => ({
      type: t.type,
      cellX: t.cell.x,
      cellY: t.cell.y,
      ownerId: t.ownerId,
      currentHp: t.currentHp,
      placedWave: t.placedWave,
      requiresSupply: t.requiresSupply,
      outpostNumber: t.outpostNumber,
    })),
    nextOutpostNumberByOwner: [state.nextOutpostNumber[0], state.nextOutpostNumber[1]],
    placedCountsInCurrentSetup: TOWER_TYPES.map((t) => ({ type: t, count: state.placedCounts[t] })),
    rng: state.rng,
    loadouts: state.abilities.loadouts.map((l) => [...l]),
  };
}

/** SaveSystem.Save (serialization half) */
export function serializeSave(data: GameSaveData): string {
  return JSON.stringify(data);
}

/** SaveSystem.Load (parsing half): null for anything that is not a valid current-version save. */
export function parseSave(json: string): GameSaveData | null {
  try {
    const d = JSON.parse(json) as Partial<GameSaveData> | null;
    if (!d || typeof d !== "object" || d.saveVersion !== SAVE_VERSION) return null;
    const nums = [d.currentWave, d.life, d.initialLife, d.cost];
    if (nums.some((n) => typeof n !== "number" || !Number.isFinite(n))) return null;
    if (!Array.isArray(d.towers) || !Array.isArray(d.rewardCounts)) return null;
    if (!Array.isArray(d.killCounts) || !Array.isArray(d.nextOutpostNumberByOwner)) return null;
    return {
      ...(d as GameSaveData),
      coreShieldActive: !!d.coreShieldActive,
      placedCountsInCurrentSetup: Array.isArray(d.placedCountsInCurrentSetup) ? d.placedCountsInCurrentSetup : [],
    };
  } catch {
    return null;
  }
}

/**
 * GameManager.ApplyLoadedScalarState + RewardManager.ApplyLoadedState + MapManager.ExpandMap(wave-1) +
 * TowerManager.RestoreTowers. Outposts are restored first. The saved cost / kill counts are kept (no Setup reset), and towers
 * are NOT healed again on load (Unity would re-run HealPartial(0.5) on the first Setup event; deviation, keeps a save round-trip exact).
 */
export function restoreSave(data: GameSaveData, opts: CreateGameOptions): GameState {
  const state = createEmptyState(opts, buildInitialMap());
  state.wave = data.currentWave;
  state.life = data.life;
  state.initialLife = data.initialLife;
  state.cost = data.cost;
  state.coreShieldActive = data.coreShieldActive;
  state.killCounts = [data.killCounts[0] ?? 0, data.killCounts[1] ?? 0];
  for (const e of data.rewardCounts) if ((REWARD_TYPES as readonly number[]).includes(e.type)) state.rewardCounts[e.type] = e.count;
  if (data.currentWave > 1) {
    expandMap(state, data.currentWave - 1);
    state.mapExpandedWave = data.currentWave - 1;
  }
  const sorted = [...data.towers].sort((a, b) => Number(b.type === TowerType.Barricade) - Number(a.type === TowerType.Barricade));
  for (const s of sorted) {
    if (!TOWER_TYPES.includes(s.type as never)) continue;
    const cell = { x: s.cellX, y: s.cellY };
    const t = createTower(state, s.type as TowerType, cell, s.ownerId);
    t.pos = cellToWorld(cell);
    t.placedWave = s.placedWave;
    t.requiresSupply = s.requiresSupply;
    t.outpostNumber = s.outpostNumber;
    t.currentHp = Math.min(s.currentHp, t.maxHp);
    setTowerOccupant(state.map, cell, true);
  }
  if (data.nextOutpostNumberByOwner.length === 2) state.nextOutpostNumber = [...data.nextOutpostNumberByOwner];
  for (const e of data.placedCountsInCurrentSetup) if (TOWER_TYPES.includes(e.type as never)) state.placedCounts[e.type] = e.count;
  if (typeof data.rng === "number") state.rng = data.rng >>> 0;
  if (data.loadouts) state.abilities.loadouts = data.loadouts.map((l) => [...l] as OperatorAbilityType[]);
  recalculateSupplyNetwork(state);
  enterSetup(state, true);
  return state;
}
