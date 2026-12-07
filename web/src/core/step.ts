// GameManager.GameLoopCoroutine as an explicit state machine + the fixed-step update.
// Setup --startWave--> Defense --(spawning done && no enemies)--> Reward --pickReward--> Setup (wave+1) ... GameOver
import { KILL_BONUS_DIVISOR, KILL_BONUS_MAX } from "./data";
import { updateAbilities } from "./abilities";
import { refillCoopResources, updateCoop } from "./coop";
import { updateBullets } from "./combat";
import { updateEnemies } from "./enemies";
import { buildInitialMap, expandMap } from "./map";
import { showRewardSelection } from "./rewards";
import { isWaveRunning, startWave, updateSpawner } from "./spawner";
import { createEmptyState, emit, getMaxCostForWave, totalKills, type CreateGameOptions, type GameState } from "./state";
import { healAllTowersPartial, updateTowers } from "./towers";
import { GamePhase, TOWER_TYPES } from "./types";

const isOver = (state: GameState): boolean => state.phase === GamePhase.GameOver;

/** Fixed simulation step (seconds). Game speed multipliers = more steps per rendered frame. */
export const FIXED_DT = 1 / 60;

/** New game: GameManager.InitializeGame + MapManager.InitializeGrid + first Setup phase. */
export function createGame(opts: CreateGameOptions): GameState {
  const state = createEmptyState(opts, buildInitialMap());
  enterSetup(state, false);
  return state;
}

/**
 * Setup phase start (GameLoopCoroutine head + OnPhaseChanged(Setup) subscribers).
 * cost = maxCost(wave) + killBonus (min(kills/10, 3), may exceed the cap); kill counts reset; placement counts reset;
 * every tower (incl. Outposts) heals 50% max HP (Tower.HandlePhaseChanged). skipResourceReset = first Setup after a load.
 */
export function enterSetup(state: GameState, skipResourceReset: boolean): void {
  state.phase = GamePhase.Setup;
  if (!skipResourceReset) {
    const maxCost = getMaxCostForWave(state.wave);
    const killBonus = Math.min(Math.floor(totalKills(state) / KILL_BONUS_DIVISOR), KILL_BONUS_MAX);
    state.cost = state.isCoop ? 0 : maxCost + killBonus; // CO-OP uses the two-layer pools instead of the single cost
    if (state.isCoop) refillCoopResources(state); // reads the previous wave's per-player kills, so before the reset below
    state.killCounts = [0, 0];
    state.placedCounts = TOWER_TYPES.map(() => 0);
    healAllTowersPartial(state);
  }
  emit(state, { type: "phaseChanged", phase: GamePhase.Setup, wave: state.wave });
}

/** GameManager.StartDefensePhase + EnemySpawner.StartWave */
export function beginDefense(state: GameState): void {
  state.coop.unionPending = null; // a pending Union request is cancelled when Setup ends
  state.phase = GamePhase.Defense;
  emit(state, { type: "phaseChanged", phase: GamePhase.Defense, wave: state.wave });
  startWave(state, state.wave);
}

/** After the last enemy is gone: ExpandMap(wave) then the Reward phase with 3 offers. */
function completeWave(state: GameState): void {
  emit(state, { type: "waveCleared", wave: state.wave });
  expandMap(state, state.wave);
  state.mapExpandedWave = state.wave;
  state.phase = GamePhase.Reward;
  emit(state, { type: "phaseChanged", phase: GamePhase.Reward, wave: state.wave });
  showRewardSelection(state);
}

/** GameManager.CompleteRewardPhase -> currentWave++ -> next Setup */
export function finishRewardPhase(state: GameState): void {
  state.wave++;
  enterSetup(state, false);
}

/**
 * Advances the simulation by `dt` seconds (use FIXED_DT). No-op after GameOver.
 * Order: ability cooldowns, spawner, towers, enemies, bullets, wave-clear check.
 */
export function step(state: GameState, dt: number = FIXED_DT): void {
  if (isOver(state)) return;
  state.tick++;
  state.time += dt;

  updateAbilities(state, dt);
  updateCoop(state, dt);
  updateSpawner(state, dt);
  updateTowers(state, dt);
  updateEnemies(state, dt);
  if (isOver(state)) return;
  updateBullets(state, dt);
  if (isOver(state)) return;

  if (state.phase === GamePhase.Defense && !isWaveRunning(state)) completeWave(state);
}

/** Runs n fixed steps (helper for tests / catch-up after a lag spike). */
export function runSteps(state: GameState, n: number, dt: number = FIXED_DT): void {
  for (let i = 0; i < n; i++) step(state, dt);
}
