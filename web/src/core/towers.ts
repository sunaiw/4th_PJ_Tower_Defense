// Tower.cs + TowerManager.cs (placement / sell / registration) port.
import {
  HEAL_BUDGET_WINDOW_SECONDS,
  MAX_ARMOR,
  MAX_HEAL_PERCENT_PER_SECOND,
  OFFLINE_GRACE_SECONDS,
  REWARD_EFFECTS,
  SETUP_HEAL_RATIO,
  TARGET_SEARCH_INTERVAL,
  TOWER_DEFINITIONS,
  TOWER_STATS,
  ABILITY_EFFECTS,
  COOP_OFFLINE_GRACE_SECONDS,
  COOP_INTERLINK_FIRE_RATE_MULTIPLIER,
  COMBO,
} from "./data";
import { addPersonalCost, addUnionPower, isUnionPoolType, reportTowerOffline, spendPersonalCost, startUnionRequest } from "./coop";
import { applyArmorReduction, emptyEffects, findNearestInRange, spawnBullet } from "./combat";
import { notifyEnemiesToRecalculatePath } from "./enemies";
import { canPlaceTower, getActiveSpawners, setTowerOccupant } from "./map";
import { hasValidPath } from "./pathfinding";
import { hasAnyOutpost, isTowerSupplied, isWithinSupplyRange, recalculateSupplyNetwork } from "./supply";
import { addCost, cellToWorld, dist, emit, spendCost, worldToCell, type GameState, type TowerState } from "./state";
import { GamePhase, RewardType, TowerType, type Cell } from "./types";
import { CORE_GRID_POS } from "./data";

/** C# enum names (used in Unity log/limit messages). */
export const TOWER_ENUM_NAMES: Readonly<Record<TowerType, string>> = {
  [TowerType.Normal]: "Normal",
  [TowerType.Healer]: "Healer",
  [TowerType.Barricade]: "Barricade",
  [TowerType.Tank]: "Tank",
  [TowerType.Splash]: "Splash",
  [TowerType.Frost]: "Frost",
};

export type CommandResult = { ok: true } | { ok: false; reason: string };
const ok: CommandResult = { ok: true };
const fail = (reason: string): CommandResult => ({ ok: false, reason });

export function getDefinition(type: TowerType) {
  return TOWER_DEFINITIONS.find((d) => d.type === type);
}

export function getTower(state: GameState, id: number | null): TowerState | null {
  if (id === null) return null;
  const t = state.towers.find((x) => x.id === id);
  return t && !t.dead ? t : null;
}

/** TowerManager.GetPlacementCost */
export function getPlacementCost(type: TowerType): number {
  return getDefinition(type)?.cost ?? 0;
}

// ---------------------------------------------------------------- stats

/**
 * Tower.UpdateStatsFromRewards + ApplyRewardStats: rebuilds damage/fireRate/range/maxHp/armor/frost/piercing from the base
 * values and the acquired reward counts, then applies Overcharge (x2 fire rate) and Reinforce (+20 armor).
 * Outposts are never affected.
 */
export function recomputeTowerStats(state: GameState, t: TowerState): void {
  if (t.type === TowerType.Barricade) return;
  const counts = state.rewardCounts;
  const n = (r: RewardType): number => counts[r] ?? 0;

  t.damage = t.baseDamage * (1 + n(RewardType.IncreaseTowerDamage) * REWARD_EFFECTS.damagePerStack);
  t.fireRate = t.baseFireRate * (1 + n(RewardType.IncreaseTowerFireRate) * REWARD_EFFECTS.fireRatePerStack);
  t.range = t.baseRange * (1 + n(RewardType.IncreaseTowerRange) * REWARD_EFFECTS.rangePerStack);

  const prevMaxHp = t.maxHp;
  t.maxHp = t.baseMaxHp * Math.pow(REWARD_EFFECTS.maxHpCompoundBase, n(RewardType.IncreaseTowerMaxHP));
  if (prevMaxHp > 0 && t.currentHp > 0) {
    const ratio = t.maxHp / prevMaxHp;
    t.currentHp = Math.min(t.maxHp, t.currentHp * ratio);
  } else {
    t.currentHp = t.maxHp;
  }

  t.armor = clampArmor(t.baseArmor + n(RewardType.IncreaseTowerArmor) * REWARD_EFFECTS.armorPointsPerStack);

  const frost = n(RewardType.FrostAction);
  t.frostSlowPercent = Math.min(frost * REWARD_EFFECTS.frostSlowPerStack, REWARD_EFFECTS.frostSlowMax);
  t.frostSlowDuration = REWARD_EFFECTS.frostSlowDurationSeconds;

  const pierce = n(RewardType.PiercingShot);
  t.piercingEnabled = pierce > 0;
  t.piercingDamageRatio =
    pierce > 0
      ? Math.min(
          REWARD_EFFECTS.piercingBaseRatio + (pierce - 1) * REWARD_EFFECTS.piercingRatioPerExtraStack,
          REWARD_EFFECTS.piercingRatioMax,
        )
      : 0;

  // CO-OP Interlink (x1.2 fire rate when supplied by both players' networks), applied before Overcharge
  if (t.interlinked) t.fireRate *= COOP_INTERLINK_FIRE_RATE_MULTIPLIER;
  if (t.overchargeTimer > 0) t.fireRate *= ABILITY_EFFECTS.overchargeFireRateMultiplier;
  if (t.reinforceArmorTimer > 0) t.armor = clampArmor(t.armor + COMBO.reinforceArmorBonusPoints);
}

const clampArmor = (v: number): number => Math.min(Math.max(v, 0), MAX_ARMOR);

/** RewardManager.OnRewardsUpdated subscribers: every tower rebuilds its stats. */
export function recomputeAllTowerStats(state: GameState): void {
  for (const t of state.towers) recomputeTowerStats(state, t);
}

// ---------------------------------------------------------------- lifecycle

/** Tower.Awake/Start + TowerManager.RegisterTower. Does not touch map occupancy or counts (see spawnTower). */
export function createTower(state: GameState, type: TowerType, cell: Cell, ownerId: number): TowerState {
  const s = TOWER_STATS[type];
  const t: TowerState = {
    id: state.nextTowerId++,
    type,
    cell: { x: cell.x, y: cell.y },
    pos: cellToWorld(cell),
    ownerId,
    range: s.range,
    fireRate: s.fireRate,
    damage: s.damage,
    maxHp: s.maxHp,
    armor: s.armor,
    currentHp: s.maxHp,
    baseRange: s.range,
    baseFireRate: s.fireRate,
    baseDamage: s.damage,
    baseMaxHp: s.maxHp,
    baseArmor: s.armor,
    fireCooldown: 0,
    cachedTargetId: null,
    targetSearchCooldown: 0,
    placedWave: state.wave,
    buildCost: getPlacementCost(type),
    outpostNumber: 0,
    frostSlowPercent: 0,
    frostSlowDuration: REWARD_EFFECTS.frostSlowDurationSeconds,
    piercingEnabled: false,
    piercingDamageRatio: 0,
    attackSpeedDebuffMultiplier: 1,
    attackSpeedDebuffTimer: 0,
    healBudgetWindowStart: 0,
    healReceivedInWindow: 0,
    requiresSupply: false,
    isOffline: false,
    interlinked: false,
    offlineGraceTimer: -1,
    overchargeTimer: 0,
    reinforceArmorTimer: 0,
    dead: false,
  };
  recomputeTowerStats(state, t);
  // Tower.Start: requiresSupply = the owner already had an Outpost when this tower was placed (Outpost itself: false)
  if (type !== TowerType.Barricade) t.requiresSupply = hasAnyOutpost(state, ownerId);
  state.towers.push(t);
  return t;
}

/** TowerManager.SpawnTower (after cost has been paid). */
export function spawnTowerAs(state: GameState, type: TowerType, cell: Cell, ownerId: number): TowerState {
  return spawnTower(state, type, cell, ownerId);
}

function spawnTower(state: GameState, type: TowerType, cell: Cell, ownerId: number): TowerState {
  const tower = createTower(state, type, cell, ownerId);
  if (type === TowerType.Barricade) {
    const idx = ownerId >= 0 && ownerId < state.nextOutpostNumber.length ? ownerId : 0;
    tower.outpostNumber = state.nextOutpostNumber[idx]++;
  }
  setTowerOccupant(state.map, cell, true);
  changePlacedCount(state, type, 1);
  emit(state, { type: "towerPlaced", towerId: tower.id, towerType: type, cell: { x: cell.x, y: cell.y }, ownerId });
  notifyEnemiesToRecalculatePath(state);
  recalculateSupplyNetwork(state);
  return tower;
}

/** TowerManager.ChangePlacedCount */
export function changePlacedCount(state: GameState, type: TowerType, delta: number): void {
  state.placedCounts[type] = Math.max(0, (state.placedCounts[type] ?? 0) + delta);
}

/** TowerManager.CanPlaceMoreInCurrentSetup */
export function canPlaceMoreInCurrentSetup(state: GameState, type: TowerType): boolean {
  const def = getDefinition(type);
  if (!def) return false;
  if (def.maxPerSetup <= 0) return true;
  return (state.placedCounts[type] ?? 0) < def.maxPerSetup;
}

/** Tower.OnDestroy -> TowerManager.UnregisterTower: removes from the list, decrements the count if placed this wave. */
function unregisterTower(state: GameState, t: TowerState): void {
  const i = state.towers.indexOf(t);
  if (i < 0) return;
  state.towers.splice(i, 1);
  t.dead = true;
  if (t.placedWave === state.wave) changePlacedCount(state, t.type, -1);
  recalculateSupplyNetwork(state);
}

/** Tower.Die */
function destroyTower(state: GameState, t: TowerState): void {
  if (t.dead) return;
  setTowerOccupant(state.map, t.cell, false);
  emit(state, { type: "towerDestroyed", towerId: t.id, towerType: t.type, cell: { x: t.cell.x, y: t.cell.y }, ownerId: t.ownerId });
  if (state.isCoop && t.type === TowerType.Barricade) emit(state, { type: "outpostDown", ownerId: t.ownerId }); // HUDManager.ShowOutpostDownWarning
  // Unity: Destroy() is deferred, so the dying tower is still in the list (counted as a threat) during the re-path.
  notifyEnemiesToRecalculatePath(state);
  unregisterTower(state, t);
}

/** Tower.TakeDamage (armor applied; Outposts have armor 0 so BarricadeBuster 9999 is a one-hit kill). */
export function damageTower(state: GameState, t: TowerState, amount: number): void {
  if (t.dead) return;
  const final = applyArmorReduction(amount, t.armor);
  t.currentHp = Math.max(0, t.currentHp - final);
  if (t.currentHp <= 0) destroyTower(state, t);
}

/** Tower.Heal: per-second received-heal budget = maxHp * 15% (shared across all healers). */
export function healTower(state: GameState, t: TowerState, amount: number): void {
  if (t.type === TowerType.Barricade) return;
  if (state.time - t.healBudgetWindowStart >= HEAL_BUDGET_WINDOW_SECONDS) {
    t.healBudgetWindowStart = state.time;
    t.healReceivedInWindow = 0;
  }
  const cap = t.maxHp * MAX_HEAL_PERCENT_PER_SECOND;
  const allowed = Math.max(0, cap - t.healReceivedInWindow);
  const actual = Math.min(amount, allowed);
  if (actual <= 0) return;
  t.healReceivedInWindow += actual;
  t.currentHp = Math.min(t.maxHp, t.currentHp + actual);
}

/** Tower.HealUncapped (Field Repair etc.; ignores the per-second cap) */
export function healTowerUncapped(t: TowerState, amount: number): void {
  if (t.type === TowerType.Barricade || amount <= 0) return;
  t.currentHp = Math.min(t.maxHp, t.currentHp + amount);
}

/** Tower.ApplyAttackSpeedDebuff (stronger debuff wins; timer takes the longer) */
export function applyAttackSpeedDebuff(t: TowerState, percent: number, duration: number): void {
  if (t.type === TowerType.Barricade) return;
  const m = 1 - Math.min(Math.max(percent, 0), 1);
  if (m < t.attackSpeedDebuffMultiplier || t.attackSpeedDebuffTimer <= 0) t.attackSpeedDebuffMultiplier = m;
  t.attackSpeedDebuffTimer = Math.max(t.attackSpeedDebuffTimer, duration);
}

/** Tower.ApplyOvercharge (Operator Ability). Longer duration wins. */
export function applyOvercharge(state: GameState, t: TowerState, duration: number): void {
  if (t.type === TowerType.Barricade) return;
  const wasActive = t.overchargeTimer > 0;
  t.overchargeTimer = Math.max(t.overchargeTimer, duration);
  if (!wasActive) recomputeTowerStats(state, t);
}

/** Tower.ApplyReinforce (Sync Combo: armor +20 points for the duration; longer wins) */
export function applyReinforce(state: GameState, t: TowerState, duration: number): void {
  if (t.type === TowerType.Barricade) return;
  const wasActive = t.reinforceArmorTimer > 0;
  t.reinforceArmorTimer = Math.max(t.reinforceArmorTimer, duration);
  if (!wasActive) recomputeTowerStats(state, t);
}

/** Tower.HealFull */
export function healTowerFull(t: TowerState): void {
  if (t.type === TowerType.Barricade) return;
  t.currentHp = t.maxHp;
}

/** Tower.ResetOfflineGraceTimer: a running countdown restarts from full on the next update. */
export function resetOfflineGraceTimer(t: TowerState): void {
  if (t.offlineGraceTimer >= 0) t.offlineGraceTimer = -1;
}

/** Tower.HandlePhaseChanged(Setup): HealPartial(0.5) for every tower including Outposts. */
export function healAllTowersPartial(state: GameState, ratio = SETUP_HEAL_RATIO): void {
  for (const t of state.towers) t.currentHp = Math.min(t.maxHp, t.currentHp + t.maxHp * ratio);
}

// ---------------------------------------------------------------- per-frame update

/** Tower.Update for every tower. */
export function updateTowers(state: GameState, dt: number): void {
  for (const t of [...state.towers]) {
    if (t.dead || t.type === TowerType.Barricade) continue;
    updateTower(state, t, dt);
  }
}

function updateTower(state: GameState, t: TowerState, dt: number): void {
  // attack speed debuff timer (runs in every phase)
  if (t.attackSpeedDebuffTimer > 0) {
    t.attackSpeedDebuffTimer -= dt;
    if (t.attackSpeedDebuffTimer <= 0) {
      t.attackSpeedDebuffMultiplier = 1;
      t.attackSpeedDebuffTimer = 0;
    }
  }
  t.fireCooldown -= dt * t.attackSpeedDebuffMultiplier;

  updateSupplyConnectionState(state, t, dt);

  let statsDirty = false;
  if (t.overchargeTimer > 0) {
    t.overchargeTimer -= dt;
    if (t.overchargeTimer <= 0) {
      t.overchargeTimer = 0;
      statsDirty = true;
    }
  }
  if (t.reinforceArmorTimer > 0) {
    t.reinforceArmorTimer -= dt;
    if (t.reinforceArmorTimer <= 0) {
      t.reinforceArmorTimer = 0;
      statsDirty = true;
    }
  }
  if (statsDirty) recomputeTowerStats(state, t);

  if (state.phase !== GamePhase.Defense) return;
  if (t.isOffline) return;

  if (t.type === TowerType.Healer) {
    if (t.fireCooldown <= 0) {
      healTowersInRange(state, t);
      t.fireCooldown = 1 / t.fireRate;
    }
    return;
  }

  // C-2 target cache: re-search every 0.2 s
  t.targetSearchCooldown -= dt;
  let cached = t.cachedTargetId !== null ? (state.enemies.find((e) => e.id === t.cachedTargetId && !e.dead) ?? null) : null;
  if (cached === null || t.targetSearchCooldown <= 0) {
    if (cached !== null && dist(t.pos, cached.pos) > t.range) cached = null;
    if (cached === null) cached = findNearestInRange(state, t.pos, t.range, state.enemies);
    t.cachedTargetId = cached ? cached.id : null;
    t.targetSearchCooldown = TARGET_SEARCH_INTERVAL;
  }
  if (cached !== null && t.fireCooldown <= 0) {
    shoot(state, t, cached.id);
    t.fireCooldown = 1 / t.fireRate;
  }
}

/** Tower.HealTowersInRange (includes itself; Outposts excluded) */
function healTowersInRange(state: GameState, healer: TowerState): void {
  for (const other of [...state.towers]) {
    if (other.dead || other.type === TowerType.Barricade) continue;
    if (dist(healer.pos, other.pos) <= healer.range) healTower(state, other, healer.damage);
  }
}

/** Tower.Shoot */
function shoot(state: GameState, t: TowerState, enemyId: number): void {
  const s = TOWER_STATS[t.type];
  const fx = emptyEffects(t.ownerId);
  fx.frostSlowPercent = Math.max(t.frostSlowPercent, s.debuffSlowPercent);
  fx.frostSlowDuration = Math.max(t.frostSlowDuration, s.debuffSlowDuration);
  fx.piercingEnabled = t.piercingEnabled;
  fx.piercingDamageRatio = t.piercingDamageRatio;
  fx.splashRadius = s.splashRadius;
  fx.splashDamageRatio = s.splashDamageRatio;
  spawnBullet(state, t.pos, "enemy", enemyId, t.damage, fx, t.id);
}

/**
 * Tower.UpdateSupplyConnectionState: Offline after losing supply for the grace period; instant recovery on reconnect.
 * Towers placed while the owner had no Outpost (requiresSupply=false) are permanently exempt.
 */
function updateSupplyConnectionState(state: GameState, t: TowerState, dt: number): void {
  const wasOffline = t.isOffline;
  if (!t.requiresSupply) {
    t.offlineGraceTimer = -1;
    t.isOffline = false;
  } else if (isTowerSupplied(state, t)) {
    t.offlineGraceTimer = -1;
    t.isOffline = false;
  } else if (!t.isOffline) {
    if (t.offlineGraceTimer < 0) {
      t.offlineGraceTimer = state.isCoop ? COOP_OFFLINE_GRACE_SECONDS : OFFLINE_GRACE_SECONDS;
    }
    t.offlineGraceTimer -= dt;
    if (t.offlineGraceTimer <= 0) {
      t.isOffline = true;
      t.offlineGraceTimer = -1;
      if (state.isCoop && t.type !== TowerType.Barricade) reportTowerOffline(state, t.ownerId); // Step 4-9
    }
  }
  if (wasOffline !== t.isOffline) {
    emit(state, { type: t.isOffline ? "towerOffline" : "towerOnline", towerId: t.id });
  }
}

// ---------------------------------------------------------------- placement (TowerManager)

/** Rejection reasons, verbatim from TowerManager.ReportPlacementRejection toast texts. */
export const PLACEMENT_MESSAGES = {
  terrain: "Cannot place here",
  enemyOccupied: "An enemy is standing here",
  outOfSupply: "Out of outpost supply range",
  pathBlocked: "This would block the path to the core",
} as const;

/** TowerManager.IsPlacementAllowedInCurrentPhase */
export function isPlacementAllowedInCurrentPhase(state: GameState, type: TowerType): boolean {
  if (state.phase === GamePhase.Setup) return true;
  return state.phase === GamePhase.Defense && type === TowerType.Barricade;
}

/** TowerManager.IsEnemyOccupyingCell */
function isEnemyOccupyingCell(state: GameState, c: Cell): boolean {
  return state.enemies.some((e) => {
    if (e.dead) return false;
    const g = worldToCell(e.pos);
    return g.x === c.x && g.y === c.y;
  });
}

/** TowerManager.CheckPathValidityWithTemporaryTower: every active spawner must still reach the core. */
function checkPathValidityWithTemporaryTower(state: GameState, c: Cell): boolean {
  setTowerOccupant(state.map, c, true);
  let valid = true;
  for (const sp of getActiveSpawners(state.map)) {
    if (!hasValidPath(state, sp, CORE_GRID_POS)) {
      valid = false;
      break;
    }
  }
  setTowerOccupant(state.map, c, false);
  return valid;
}

/**
 * TowerManager.GetPlacementRejectionReason. Order: terrain -> enemy on cell (Defense only) -> supply range -> path block (A*).
 * Returns the toast text or null when placement is valid.
 */
export function getPlacementRejectionReason(state: GameState, type: TowerType, c: Cell, ownerId: number): string | null {
  if (!canPlaceTower(state.map, c)) return PLACEMENT_MESSAGES.terrain;
  if (state.phase === GamePhase.Defense && isEnemyOccupyingCell(state, c)) return PLACEMENT_MESSAGES.enemyOccupied;
  if (!isWithinSupplyRange(state, type, cellToWorld(c), ownerId)) return PLACEMENT_MESSAGES.outOfSupply;
  if (!checkPathValidityWithTemporaryTower(state, c)) return PLACEMENT_MESSAGES.pathBlocked;
  return null;
}

/**
 * TowerManager.TryPlaceTower (+ the unlock-wave check of StartDragPlacement, which is the only place Unity enforces it).
 */
export function tryPlaceTower(state: GameState, type: TowerType, c: Cell, requesterId: number): CommandResult {
  const def = getDefinition(type);
  if (!def) return fail(`No definition for ${TOWER_ENUM_NAMES[type]}`);

  if (!isPlacementAllowedInCurrentPhase(state, type)) {
    const phaseName = ["Setup", "Defense", "Reward", "GameOver"][state.phase];
    return fail(`Cannot place ${TOWER_ENUM_NAMES[type]} during ${phaseName} phase.`);
  }
  if (state.wave < def.unlockWave) return fail(`Cannot place ${TOWER_ENUM_NAMES[type]} before Wave ${def.unlockWave}!`);

  if (state.isCoop && state.coop.unionPending) {
    emit(state, { type: "toast", message: "A union request is already pending", ownerId: requesterId });
    return fail("A union request is already pending");
  }

  const reason = getPlacementRejectionReason(state, type, c, requesterId);
  if (reason !== null) {
    emit(state, { type: "toast", message: reason, ownerId: requesterId });
    return fail(reason);
  }
  if (!canPlaceMoreInCurrentSetup(state, type)) {
    return fail(`Placement limit (${def.maxPerSetup}) reached for ${TOWER_ENUM_NAMES[type]} in this setup phase!`);
  }
  if (state.isCoop) {
    if (isUnionPoolType(type)) {
      // Union Power layer: not spent now; the partner has to approve (respondUnion), then the tower is created.
      if (state.coop.unionPower < def.cost) return fail("Not enough Union Power");
      startUnionRequest(state, type, requesterId, c, def.cost);
      return ok;
    }
    if (!spendPersonalCost(state, requesterId, def.cost)) return fail("Not enough cost to place this item!");
    // Step 4-10 Rescue: an Outpost placed during Defense that reconnects the partner's unsupplied towers counts once.
    const rescuable =
      type === TowerType.Barricade && state.phase === GamePhase.Defense
        ? state.towers.filter((t) => !t.dead && t.type !== TowerType.Barricade && t.ownerId !== requesterId && t.requiresSupply && !isTowerSupplied(state, t))
        : [];
    spawnTower(state, type, c, requesterId);
    if (rescuable.length > 0 && rescuable.some((t) => !t.dead && isTowerSupplied(state, t))) {
      state.coop.rescues[requesterId === 1 ? 1 : 0]++;
    }
    return ok;
  }
  if (!spendCost(state, def.cost)) return fail("Not enough cost to place this item!");
  spawnTower(state, type, c, requesterId);
  return ok;
}

/** Tower.TrySell + Tower.TryRefundAndDestroy (Setup phase only; refund = build cost for towers placed this wave and all Outposts). */
export function trySellTower(state: GameState, towerId: number, requesterId: number): CommandResult {
  const t = getTower(state, towerId);
  if (!t) return fail("Tower not found");
  if (state.phase !== GamePhase.Setup) return fail("Towers can only be sold during the Setup phase");
  if (state.isCoop && t.ownerId !== requesterId) {
    emit(state, { type: "toast", message: "Not your tower", ownerId: requesterId });
    return fail("Not your tower");
  }
  if (!(t.type === TowerType.Barricade || t.placedWave === state.wave)) {
    return fail("Cannot refund tower placed in previous waves.");
  }
  if (state.isCoop) {
    // Tower.TryRefundAndDestroy: Personal types refund to the owner, Union types to the shared pool
    if (isUnionPoolType(t.type)) addUnionPower(state, t.buildCost);
    else addPersonalCost(state, t.ownerId, t.buildCost);
  } else addCost(state, t.buildCost);
  setTowerOccupant(state.map, t.cell, false);
  unregisterTower(state, t);
  notifyEnemiesToRecalculatePath(state);
  emit(state, { type: "towerSold", towerId: t.id, towerType: t.type, cell: { x: t.cell.x, y: t.cell.y }, refund: t.buildCost });
  return ok;
}
