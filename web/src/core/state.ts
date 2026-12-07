// GameState definition + GameManager-level helpers (cost, life, kills, events).
// Original: GameManager.cs (fields / SpendCost / AddCost / TakeDamage / HealLife / IncreaseMaxLife / AddKill).
// The whole state is plain JSON-serializable data (no Map/Set/class instances).
import {
  BASE_COST,
  COST_MAX_WAVE_BONUS,
  COST_WAVE_DIVISOR,
  FIELD_HEIGHT,
  FIELD_MIN,
  FIELD_WIDTH,
  INITIAL_LIFE,
  MAX_COST_CAP,
} from "./data";
import { seedToState } from "./rng";
import {
  GamePhase,
  OperatorAbilityType,
  REWARD_TYPES,
  TOWER_TYPES,
  type Cell,
  type EnemyKind,
  type RewardType,
  type TowerType,
} from "./types";

/** World position. Cell (cx, cy) has its centre at (cx + 0.5, cy + 0.5) (Unity Tilemap.GetCellCenterWorld, cellSize 1). */
export interface Vec {
  x: number;
  y: number;
}

/** MapManager.cs: enum CellType */
export const CellType = { Walkable: 0, Wall: 1, Tower: 2, Core: 3, Spawner: 4 } as const;
export type CellType = (typeof CellType)[keyof typeof CellType];

export interface PlayerInfo {
  id: number;
  name: string;
}

export interface GameConfig {
  /**
   * Operator Abilities usable. Unity: CO-OP only (OperatorAbilityManager returns when !IsCoop).
   * Browser port default: true (plan P3 offers abilities in single player). Set false for a Unity-faithful single player.
   */
  abilitiesEnabled: boolean;
}

export interface MapState {
  /** wallTilemap.HasTile per field cell (index = cellIndex). 1 = forest wall tile present. */
  walls: number[];
  /** MapManager.gridOccupancy per field cell: CellType. Core/Spawner footprints override Wall here (tile stays). */
  occ: number[];
}

export interface TowerState {
  id: number;
  type: TowerType;
  cell: Cell;
  pos: Vec;
  /** Tower.OwnerId (0 in single player). */
  ownerId: number;
  // current values (after reward buffs); base* = prefab values
  range: number;
  fireRate: number;
  damage: number;
  maxHp: number;
  armor: number;
  currentHp: number;
  baseRange: number;
  baseFireRate: number;
  baseDamage: number;
  baseMaxHp: number;
  baseArmor: number;
  fireCooldown: number;
  /** cachedTarget (enemy id) */
  cachedTargetId: number | null;
  targetSearchCooldown: number;
  placedWave: number;
  buildCost: number;
  /** Outpost serial number per owner (1-based). 0 for other types. */
  outpostNumber: number;
  frostSlowPercent: number;
  frostSlowDuration: number;
  piercingEnabled: boolean;
  piercingDamageRatio: number;
  attackSpeedDebuffMultiplier: number;
  attackSpeedDebuffTimer: number;
  healBudgetWindowStart: number;
  healReceivedInWindow: number;
  requiresSupply: boolean;
  isOffline: boolean;
  /** CO-OP Interlink: supplied by both players' networks (non-Outpost only). Recomputed by the supply BFS. */
  interlinked: boolean;
  /** >= 0: counting down grace; -1: not counting */
  offlineGraceTimer: number;
  overchargeTimer: number;
  reinforceArmorTimer: number;
  dead: boolean;
}

export interface EnemyState {
  id: number;
  kind: EnemyKind;
  pos: Vec;
  speed: number;
  maxHp: number;
  hp: number;
  armor: number;
  coreDamage: number;
  ignoreTowers: boolean;
  avoidThreats: boolean;
  attackRange: number;
  fireRate: number;
  damage: number;
  attackSplashRadius: number;
  attackSplashDamageRatio: number;
  towerAttackSpeedDebuffPercent: number;
  towerAttackSpeedDebuffDuration: number;
  lockTargetAndStopMoving: boolean;
  isBoss: boolean;
  isBarricadeBuster: boolean;
  path: Vec[];
  pathIndex: number;
  fireCooldown: number;
  targetSearchCooldown: number;
  lockedTargetId: number | null;
  cachedTargetId: number | null;
  slowMultiplier: number;
  slowTimer: number;
  tauntPoint: Vec;
  tauntTimer: number;
  lastDamageOwnerId: number;
  bossLockedDuration: number;
  bossEnrageStacksApplied: number;
  /** CO-OP Siege Marker: the Outpost tower id chosen at spawn (null otherwise). Enemy.markedOutpost */
  markedOutpostId: number | null;
  /** Enemy.siegeTargetLost: the mark vanished and the path was re-targeted to the core (done once) */
  siegeTargetLost: boolean;
  dead: boolean;
}

export interface BulletEffects {
  frostSlowPercent: number;
  frostSlowDuration: number;
  piercingEnabled: boolean;
  piercingDamageRatio: number;
  splashRadius: number;
  splashDamageRatio: number;
  towerAttackSpeedDebuffPercent: number;
  towerAttackSpeedDebuffDuration: number;
  ownerId: number;
}

export interface BulletState {
  id: number;
  pos: Vec;
  speed: number;
  damage: number;
  /** "enemy" = fired by a tower at an enemy; "tower" = fired by an enemy at a tower */
  targetKind: "enemy" | "tower";
  targetId: number;
  effects: BulletEffects;
}

export interface SupplyCache {
  /** per owner (0/1): tower id -> hops from the owner's Outposts (supplied = key exists) */
  hops: Record<number, number>[];
  /** per owner: tower ids that can still relay supply (CanRelaySupply) */
  relayable: Record<number, true>[];
}

export interface SpawnerState {
  /** EnemySpawner.isSpawning */
  active: boolean;
  /** enemies still to spawn this wave */
  remaining: number;
  /** WaitForSeconds replacement (seconds until next coroutine step) */
  timer: number;
  /** EnemySpawner.currentSpawningWave */
  wave: number;
}

export interface RewardOffer {
  type: RewardType;
  title: string;
  description: string;
  /** HealCore: 2 / 3 (emergency) / -1 (fortify, max life +1). Others 0. */
  value: number;
}

export interface RewardOfferState {
  offers: RewardOffer[];
  /** wave being cleared */
  wave: number;
}

/** TowerManager pending Union Power request (Healer / Splash / Frost need the partner's approval). */
export interface UnionPending {
  towerType: TowerType;
  requesterId: number;
  cell: Cell;
  cost: number;
  /** seconds left before auto-cancel */
  remaining: number;
}

/** GameManager / OperatorAbilityManager.lastActivation (Sync Combo window) */
export interface AbilityActivation {
  ownerId: number;
  slot: number;
  type: OperatorAbilityType;
  pos: Vec;
  time: number;
}

/** CO-OP only state (all zero / empty in single player). */
export interface CoopState {
  /** GameManager.personalCost[owner] (Normal / Tank / Outpost). May exceed the cap after Transfer. */
  personalCost: number[];
  /** wave cap used by AddPersonalCost (excludes the kill bonus) */
  personalCap: number[];
  /** GameManager.unionPower (shared; Healer / Splash / Frost) and its wave cap */
  unionPower: number;
  unionCap: number;
  transferRemaining: number;
  unionPending: UnionPending | null;
  /** Step 4-10 contribution stats for the wave (reset at Setup start). Kills reuse killCounts. */
  damageDealt: number[];
  rescues: number[];
  lastActivation: AbilityActivation | null;
  /** Step 4-9 aggregation window per owner: timer < 0 = idle */
  offlineAgg: { count: number; timer: number }[];
  /** reward card the chooser is hovering (-1 = none). Step 4-8 ChooserHoverIndex */
  rewardHover: number;
}

export interface AbilitiesState {
  /** [ownerId][slot] */
  loadouts: OperatorAbilityType[][];
  /** [ownerId][slot] remaining cooldown seconds */
  cooldowns: number[][];
}

export type GameEvent =
  | { type: "toast"; message: string; ownerId?: number }
  | { type: "phaseChanged"; phase: GamePhase; wave: number }
  | { type: "waveStarted"; wave: number }
  | { type: "waveCleared"; wave: number }
  | { type: "mapExpanded"; wave: number }
  | { type: "enemySpawned"; enemyId: number; kind: EnemyKind; pos: Vec }
  | { type: "enemyKilled"; enemyId: number; kind: EnemyKind; pos: Vec; ownerId: number }
  | { type: "enemyReachedCore"; enemyId: number }
  | {
      type: "bulletFired";
      bulletId: number;
      from: Vec;
      targetKind: "enemy" | "tower";
      targetId: number;
      /** tower id (tower shot) or enemy id (enemy shot) */
      sourceId: number;
    }
  | { type: "towerPlaced"; towerId: number; towerType: TowerType; cell: Cell; ownerId: number }
  | { type: "towerSold"; towerId: number; towerType: TowerType; cell: Cell; refund: number }
  | { type: "towerDestroyed"; towerId: number; towerType: TowerType; cell: Cell; ownerId: number }
  | { type: "towerOffline"; towerId: number }
  | { type: "towerOnline"; towerId: number }
  | { type: "coreDamaged"; amount: number; life: number; shielded: boolean }
  | { type: "coreHealed"; amount: number; life: number; maxLife: number }
  | { type: "rewardOffered"; wave: number }
  | { type: "rewardPicked"; rewardType: RewardType; wave: number }
  | { type: "abilityUsed"; ownerId: number; slot: number; ability: OperatorAbilityType; position: Vec }
  | { type: "gameOver"; wave: number }
  // ---- CO-OP only ----
  /** Sync Combo triggered (banner + flash) */
  | { type: "comboTriggered"; name: string; position: Vec }
  /** Rescue warning: one of this owner's Outposts was destroyed */
  | { type: "outpostDown"; ownerId: number }
  /** Siege Marker spawned and marked an Outpost */
  | { type: "siegeInbound"; ownerId: number; outpostNumber: number; outpostId: number }
  /** Aggregated Offline notice (Step 4-9) */
  | { type: "towersOffline"; ownerId: number; count: number };

export interface GameState {
  version: 1;
  /** number of step() calls executed */
  tick: number;
  /** accumulated simulated seconds (replaces Time.time) */
  time: number;
  /** seeded RNG state (uint32). See rng.ts */
  rng: number;
  config: GameConfig;
  /** GameManager.IsCoop. */
  isCoop: boolean;
  players: PlayerInfo[];

  phase: GamePhase;
  /** GameManager.currentWave */
  wave: number;
  life: number;
  /** GameManager.initialLife (= current max life) */
  initialLife: number;
  cost: number;
  coreShieldActive: boolean;
  /** per owner kill count (this wave; reset at Setup start) */
  killCounts: number[];
  /** last wave given to ExpandMap */
  mapExpandedWave: number;

  map: MapState;
  towers: TowerState[];
  enemies: EnemyState[];
  bullets: BulletState[];
  nextTowerId: number;
  nextEnemyId: number;
  nextBulletId: number;

  /** placedCountsInCurrentSetup, indexed by TowerType */
  placedCounts: number[];
  /** nextOutpostNumberByOwner */
  nextOutpostNumber: number[];
  supply: SupplyCache;
  /** CO-OP only state (zeros in single player) */
  coop: CoopState;
  spawner: SpawnerState;
  /** acquiredRewardCounts, indexed by RewardType */
  rewardCounts: number[];
  rewardOffer: RewardOfferState | null;
  abilities: AbilitiesState;

  events: GameEvent[];
}

const MAX_BUFFERED_EVENTS = 4000;

/** Appends an event (presentation drains with drainEvents). Oldest events are dropped past a cap. */
export function emit(state: GameState, event: GameEvent): void {
  state.events.push(event);
  if (state.events.length > MAX_BUFFERED_EVENTS) state.events.splice(0, state.events.length - MAX_BUFFERED_EVENTS);
}

/** Returns and clears the buffered events. */
export function drainEvents(state: GameState): GameEvent[] {
  const ev = state.events;
  state.events = [];
  return ev;
}

// ---- grid helpers ----
export function cellIndex(x: number, y: number): number {
  return (y - FIELD_MIN.y) * FIELD_WIDTH + (x - FIELD_MIN.x);
}
export function cellKey(x: number, y: number): number {
  // unique key for any (possibly out-of-field) cell, used by A* maps
  return (y + 1000) * 4096 + (x + 1000);
}
/** MapManager.GridToWorld */
export function cellToWorld(c: Cell): Vec {
  return { x: c.x + 0.5, y: c.y + 0.5 };
}
/** MapManager.WorldToGrid */
export function worldToCell(p: Vec): Cell {
  return { x: Math.floor(p.x), y: Math.floor(p.y) };
}
export function dist(a: Vec, b: Vec): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
export const FIELD_CELL_COUNT = FIELD_WIDTH * FIELD_HEIGHT;

// ---- GameManager cost / life ----

/** GameManager.GetMaxCostForWave: min(BASE_COST + min(wave/3, 4), MAX_COST_CAP) (integer division) */
export function getMaxCostForWave(wave: number): number {
  const bonus = Math.min(Math.floor(wave / COST_WAVE_DIVISOR), COST_MAX_WAVE_BONUS);
  return Math.min(BASE_COST + bonus, MAX_COST_CAP);
}

/** GameManager.SpendCost */
export function spendCost(state: GameState, amount: number): boolean {
  if (state.cost >= amount) {
    state.cost -= amount;
    return true;
  }
  return false;
}

/** GameManager.AddCost: clamped to [0, GetMaxCostForWave(wave)] (NOT to the kill-bonus-inflated amount). */
export function addCost(state: GameState, amount: number): void {
  const max = getMaxCostForWave(state.wave);
  state.cost = Math.min(Math.max(state.cost + amount, 0), max);
}

/** GameManager.AddKill */
export function addKill(state: GameState, ownerId: number): void {
  const idx = ownerId >= 0 && ownerId < state.killCounts.length ? ownerId : 0;
  state.killCounts[idx]++;
}

/** GameManager.KillCount */
export function totalKills(state: GameState): number {
  return state.killCounts[0] + state.killCounts[1];
}

/** GameManager.HealLife */
export function healLife(state: GameState, amount: number): void {
  state.life = Math.min(state.initialLife, state.life + amount);
  emit(state, { type: "coreHealed", amount, life: state.life, maxLife: state.initialLife });
}

/** GameManager.IncreaseMaxLife */
export function increaseMaxLife(state: GameState, amount: number): void {
  state.initialLife += amount;
  state.life = Math.min(state.initialLife, state.life + amount);
  emit(state, { type: "coreHealed", amount, life: state.life, maxLife: state.initialLife });
}

/** GameManager.ActivateCoreShield */
export function activateCoreShield(state: GameState): void {
  state.coreShieldActive = true;
}

/** GameManager.TakeDamage (Core Shield absorbs one hit completely; life <= 0 -> GameOver). */
export function takeCoreDamage(state: GameState, damage: number): void {
  if (state.coreShieldActive) {
    state.coreShieldActive = false;
    emit(state, { type: "coreDamaged", amount: damage, life: state.life, shielded: true });
    return;
  }
  state.life = Math.max(0, state.life - damage);
  emit(state, { type: "coreDamaged", amount: damage, life: state.life, shielded: false });
  if (state.life <= 0 && state.phase !== GamePhase.GameOver) triggerGameOver(state);
}

/** GameManager.TriggerGameOver (save deletion is the caller's job on the "gameOver" event). */
export function triggerGameOver(state: GameState): void {
  state.phase = GamePhase.GameOver;
  emit(state, { type: "phaseChanged", phase: GamePhase.GameOver, wave: state.wave });
  emit(state, { type: "gameOver", wave: state.wave });
}

export interface CreateGameOptions {
  seed: number;
  config?: Partial<GameConfig>;
  /** CO-OP match: two players, abilities on, dual cost layers. */
  coop?: boolean;
  /** CO-OP ability loadouts [owner][slot] chosen in the lobby (applied at creation; setLoadout is Setup-only). */
  loadouts?: OperatorAbilityType[][];
}

export function emptyCoopState(): CoopState {
  return {
    personalCost: [0, 0],
    personalCap: [0, 0],
    unionPower: 0,
    unionCap: 0,
    transferRemaining: 0,
    unionPending: null,
    damageDealt: [0, 0],
    rescues: [0, 0],
    lastActivation: null,
    offlineAgg: [
      { count: 0, timer: -1 },
      { count: 0, timer: -1 },
    ],
    rewardHover: -1,
  };
}

/**
 * GameManager.InitializeGame + MapManager.InitializeGrid (map is built in map.ts via buildInitialMap).
 * Note: createGameState does not itself enter the first Setup phase; createGame() in index.ts / step.ts does.
 */
export function createEmptyState(opts: CreateGameOptions, map: MapState): GameState {
  return {
    version: 1,
    tick: 0,
    time: 0,
    rng: seedToState(opts.seed),
    config: { abilitiesEnabled: opts.coop === true, ...opts.config },
    isCoop: opts.coop === true,
    players: opts.coop === true ? [{ id: 0, name: "Player 1" }, { id: 1, name: "Player 2" }] : [{ id: 0, name: "Player 1" }],
    phase: GamePhase.Setup,
    wave: 1,
    life: INITIAL_LIFE,
    initialLife: INITIAL_LIFE,
    cost: getMaxCostForWave(1),
    coreShieldActive: false,
    killCounts: [0, 0],
    mapExpandedWave: 0,
    map,
    towers: [],
    enemies: [],
    bullets: [],
    nextTowerId: 1,
    nextEnemyId: 1,
    nextBulletId: 1,
    placedCounts: TOWER_TYPES.map(() => 0),
    nextOutpostNumber: [1, 1],
    supply: { hops: [{}, {}], relayable: [{}, {}] },
    coop: emptyCoopState(),
    spawner: { active: false, remaining: 0, timer: 0, wave: 1 },
    rewardCounts: REWARD_TYPES.map(() => 0),
    rewardOffer: null,
    abilities: {
      loadouts: opts.loadouts
        ? [
            [opts.loadouts[0][0], opts.loadouts[0][1]],
            [opts.loadouts[1][0], opts.loadouts[1][1]],
          ]
        : [
            [OperatorAbilityType.Overcharge, OperatorAbilityType.FieldRepair],
            [OperatorAbilityType.FreezeZone, OperatorAbilityType.TauntBeacon],
          ],
      cooldowns: [
        [0, 0],
        [0, 0],
      ],
    },
    events: [],
  };
}
