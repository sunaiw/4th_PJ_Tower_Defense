// Enemy.cs port: movement along the A* path, targeting, Boss / BarricadeBuster, slow, taunt, wave scaling.
import {
  BARRICADE_BUSTER,
  BOSS,
  BOSS_LOCK_MIN_TOWERS,
  CORE_GRID_POS,
  DAMAGE_GROWTH_RATE_PER_WAVE,
  ENEMY_STATS,
  HP_GROWTH_RATE_PER_WAVE,
  SIEGE_MARKER,
  TARGET_SEARCH_INTERVAL,
} from "./data";
import { applyArmorReduction, emptyEffects, findNearestInRange, spawnBullet } from "./combat";
import { getInitialPath } from "./map";
import { rngInt } from "./rng";
import { findPath } from "./pathfinding";
import { addKill, cellToWorld, dist, emit, takeCoreDamage, worldToCell, type EnemyState, type GameState, type TowerState, type Vec } from "./state";
import { EnemyKind, GamePhase, TowerType, type Cell } from "./types";

/**
 * Replacement for Enemy.OnTriggerEnter2D/Stay2D ("boss locks on a tower it touches").
 * Unity: Boss collider = 1x1 box scaled x1.8 (half 0.9) vs tower 1x1 trigger (half 0.5) -> overlap when |dx|,|dy| < 1.4.
 * Browser port: circle distance <= 0.9 + 0.5 = 1.4 between centres.
 */
export const BOSS_CONTACT_RADIUS = BOSS.visualScale / 2 + 0.5;

type RegularKind = "Normal" | "Fast" | "Heavy" | "Bomber" | "Disruptor";

/** Enemy.GetHpScaleMultiplier: (1+0.13)^(wave-1) */
export function hpScale(wave: number): number {
  return Math.pow(1 + HP_GROWTH_RATE_PER_WAVE, Math.max(0, wave - 1));
}
/** Enemy.GetDamageScaleMultiplier: (1+0.10)^(wave-1) */
export function damageScale(wave: number): number {
  return Math.pow(1 + DAMAGE_GROWTH_RATE_PER_WAVE, Math.max(0, wave - 1));
}
/** Enemy.GetStandardEnemyHpForWave */
export function standardEnemyHpForWave(wave: number): number {
  return 6 * Math.pow(1 + HP_GROWTH_RATE_PER_WAVE, Math.max(0, wave - 1));
}

function blankEnemy(state: GameState, kind: EnemyKind, pos: Vec): EnemyState {
  return {
    id: state.nextEnemyId++,
    kind,
    pos: { x: pos.x, y: pos.y },
    speed: 0,
    maxHp: 0,
    hp: 0,
    armor: 0,
    coreDamage: 1,
    ignoreTowers: false,
    avoidThreats: true,
    attackRange: 0,
    fireRate: 0,
    damage: 0,
    attackSplashRadius: 0,
    attackSplashDamageRatio: 1,
    towerAttackSpeedDebuffPercent: 0,
    towerAttackSpeedDebuffDuration: 3,
    lockTargetAndStopMoving: false,
    isBoss: false,
    isBarricadeBuster: false,
    path: [],
    pathIndex: 0,
    fireCooldown: 0,
    targetSearchCooldown: 0,
    lockedTargetId: null,
    cachedTargetId: null,
    slowMultiplier: 1,
    slowTimer: 0,
    tauntPoint: { x: 0, y: 0 },
    tauntTimer: 0,
    lastDamageOwnerId: 0,
    bossLockedDuration: 0,
    bossEnrageStacksApplied: 0,
    markedOutpostId: null,
    siegeTargetLost: false,
    dead: false,
  };
}

/** Prefab values + Enemy.ScaleStats(wave) */
function makeRegular(state: GameState, kind: RegularKind, pos: Vec, wave: number): EnemyState {
  const s = ENEMY_STATS[kind];
  const e = blankEnemy(state, kind, pos);
  e.speed = s.speed;
  e.maxHp = s.maxHp;
  e.armor = s.armor;
  e.coreDamage = s.coreDamage;
  e.ignoreTowers = s.ignoreTowers;
  e.avoidThreats = s.avoidThreats;
  e.attackRange = s.attackRange;
  e.fireRate = s.fireRate;
  e.damage = s.damage;
  e.attackSplashRadius = s.attackSplashRadius;
  e.attackSplashDamageRatio = s.attackSplashDamageRatio;
  e.towerAttackSpeedDebuffPercent = s.towerAttackSpeedDebuffPercent;
  e.towerAttackSpeedDebuffDuration = s.towerAttackSpeedDebuffDuration;
  e.lockTargetAndStopMoving = s.lockTargetAndStopMoving;
  // Enemy.ScaleStats
  if (e.ignoreTowers) e.avoidThreats = false;
  if (e.lockTargetAndStopMoving) {
    e.ignoreTowers = false;
    e.avoidThreats = false;
  }
  e.maxHp = e.maxHp * hpScale(wave);
  e.damage = e.damage * damageScale(wave);
  e.hp = e.maxHp;
  return e;
}

/** Enemy.SetupBoss (base prefab = Enemy3 / Heavy) */
function makeBoss(state: GameState, pos: Vec, wave: number): EnemyState {
  const base = ENEMY_STATS[BOSS.baseKind];
  const e = blankEnemy(state, EnemyKind.Boss, pos);
  e.isBoss = true;
  const standardHp = base.maxHp * hpScale(wave);
  const standardDamage = base.damage * damageScale(wave);
  e.maxHp = standardHp * Math.sqrt(wave) * BOSS.hpSqrtWaveMultiplier;
  e.damage = standardDamage * (1 + (wave / BOSS.damageWaveDivisor) * BOSS.damageWaveStep);
  e.attackRange = BOSS.attackRange;
  e.fireRate = BOSS.fireRate;
  e.coreDamage = BOSS.coreDamage;
  e.speed = BOSS.speed;
  e.armor = BOSS.armor;
  e.lockTargetAndStopMoving = BOSS.lockTargetAndStopMoving;
  e.ignoreTowers = BOSS.ignoreTowers;
  e.avoidThreats = BOSS.avoidThreats;
  e.hp = e.maxHp;
  return e;
}

/** Enemy.SetupBarricadeBuster (base prefab = Enemy / Normal) */
function makeBuster(state: GameState, pos: Vec, wave: number): EnemyState {
  const e = blankEnemy(state, EnemyKind.BarricadeBuster, pos);
  e.isBarricadeBuster = true;
  e.maxHp = BARRICADE_BUSTER.baseMaxHp * hpScale(wave);
  e.speed = BARRICADE_BUSTER.speed;
  e.coreDamage = BARRICADE_BUSTER.coreDamage;
  e.attackRange = BARRICADE_BUSTER.attackRange;
  e.fireRate = BARRICADE_BUSTER.fireRate;
  e.damage = BARRICADE_BUSTER.damage; // growth not applied
  e.ignoreTowers = BARRICADE_BUSTER.ignoreTowers;
  e.avoidThreats = BARRICADE_BUSTER.avoidThreats;
  e.hp = e.maxHp;
  return e;
}

/**
 * Enemy.SetupSiegeMarker (base prefab = Enemy / Normal). CO-OP only. Marks one random Outpost (RNG draw only when one exists)
 * and announces it (HUDManager.ShowSiegeInboundWarning).
 */
function makeSiegeMarker(state: GameState, pos: Vec, wave: number): EnemyState {
  const e = blankEnemy(state, EnemyKind.SiegeMarker, pos);
  e.maxHp = SIEGE_MARKER.baseMaxHp * hpScale(wave);
  e.damage = SIEGE_MARKER.baseDamage * damageScale(wave);
  e.speed = SIEGE_MARKER.speed;
  e.fireRate = SIEGE_MARKER.fireRate;
  e.attackRange = SIEGE_MARKER.attackRange;
  e.armor = SIEGE_MARKER.armor;
  e.coreDamage = SIEGE_MARKER.coreDamage;
  e.ignoreTowers = SIEGE_MARKER.ignoreTowers;
  e.avoidThreats = SIEGE_MARKER.avoidThreats;
  e.hp = e.maxHp;
  const outposts = state.towers.filter((t) => !t.dead && t.type === TowerType.Barricade);
  if (outposts.length > 0) {
    const m = outposts[rngInt(state, outposts.length)];
    e.markedOutpostId = m.id;
    emit(state, { type: "siegeInbound", ownerId: m.ownerId, outpostNumber: m.outpostNumber, outpostId: m.id });
  }
  return e;
}

/** The Outpost a Siege Marker is currently after (null once it is gone / for every other enemy). */
export function getMarkedOutpost(state: GameState, e: EnemyState): TowerState | null {
  return e.markedOutpostId === null ? null : towerById(state, e.markedOutpostId);
}

/**
 * EnemySpawner.SpawnEnemy: builds the enemy (kind + wave scaling), computes its A* path from the spawner cell (falls back to
 * the straight route) and registers it.
 */
export function spawnEnemy(state: GameState, kind: EnemyKind, spawnCell: Cell, wave: number): EnemyState {
  const pos = cellToWorld(spawnCell);
  let e: EnemyState;
  if (kind === EnemyKind.Boss) e = makeBoss(state, pos, wave);
  else if (kind === EnemyKind.BarricadeBuster) e = makeBuster(state, pos, wave);
  else if (kind === EnemyKind.SiegeMarker) e = makeSiegeMarker(state, pos, wave);
  else e = makeRegular(state, kind as RegularKind, pos, wave);
  state.enemies.push(e);

  let path = findPath(state, spawnCell, getPathTargetCell(state, e), e.ignoreTowers, e.avoidThreats);
  if (path.length === 0) path = getInitialPath(spawnCell);
  setPath(e, path);
  emit(state, { type: "enemySpawned", enemyId: e.id, kind, pos: { x: e.pos.x, y: e.pos.y } });
  return e;
}

/** Enemy.GetPathTargetGridPos: a Siege Marker with a live marked Outpost heads for that Outpost, everyone else for the core. */
export function getPathTargetCell(state: GameState, e: EnemyState): Cell {
  const m = getMarkedOutpost(state, e);
  return m ? m.cell : CORE_GRID_POS;
}

/** Enemy.SetPath */
function setPath(e: EnemyState, path: Vec[]): void {
  e.path = path;
  e.pathIndex = 0;
  if (path.length > 0) e.pos = { x: path[0].x, y: path[0].y };
}

/** Enemy.UpdatePath: keep the physical position; skip waypoint 0 if the enemy is already past it. */
function updatePath(e: EnemyState, path: Vec[]): void {
  e.path = path;
  e.pathIndex = 0;
  if (path.length > 1) {
    const dirX = path[1].x - path[0].x;
    const dirY = path[1].y - path[0].y;
    const toX = e.pos.x - path[0].x;
    const toY = e.pos.y - path[0].y;
    if (dirX * toX + dirY * toY > 0) e.pathIndex = 1;
  }
}

/** TowerManager.NotifyEnemiesToRecalculatePath */
export function notifyEnemiesToRecalculatePath(state: GameState): void {
  for (const e of state.enemies) {
    if (e.dead) continue;
    const path = findPath(state, worldToCell(e.pos), getPathTargetCell(state, e), e.ignoreTowers, e.avoidThreats);
    if (path.length > 0) updatePath(e, path);
  }
}

/** Enemy.RecalculatePathToCurrentTarget (after Taunt Beacon ends) */
function recalculatePathToCurrentTarget(state: GameState, e: EnemyState): void {
  const cur = worldToCell(e.pos);
  let path = findPath(state, cur, getPathTargetCell(state, e), e.ignoreTowers, e.avoidThreats);
  if (path.length === 0) path = getInitialPath(cur);
  if (path.length > 0) updatePath(e, path);
}

function towerById(state: GameState, id: number | null): TowerState | null {
  return id === null ? null : (state.towers.find((t) => t.id === id && !t.dead) ?? null);
}

const moveTowards = (cur: number, target: number, maxDelta: number): number =>
  Math.abs(target - cur) <= maxDelta ? target : cur + Math.sign(target - cur) * maxDelta;

/** Enemy.MoveAlongPath: axis-aligned stepping (x first, then y) toward the current waypoint. */
function moveAlongPath(state: GameState, e: EnemyState, dt: number): void {
  if (e.path.length === 0 || e.pathIndex >= e.path.length) return;
  const target = e.path[e.pathIndex];
  const step = e.speed * e.slowMultiplier * dt;
  const xAligned = Math.abs(e.pos.x - target.x) < 0.005;
  const yAligned = Math.abs(e.pos.y - target.y) < 0.005;
  if (!xAligned) e.pos.x = moveTowards(e.pos.x, target.x, step);
  else if (!yAligned) e.pos.y = moveTowards(e.pos.y, target.y, step);

  if (Math.abs(e.pos.x - target.x) < 0.05 && Math.abs(e.pos.y - target.y) < 0.05) {
    e.pos = { x: target.x, y: target.y };
    e.pathIndex++;
    if (e.pathIndex >= e.path.length) reachCore(state, e);
  }
}

/** Enemy.MoveTowardsTauntPoint */
function moveTowardsTauntPoint(e: EnemyState, dt: number): void {
  const step = e.speed * e.slowMultiplier * dt;
  const dx = e.tauntPoint.x - e.pos.x;
  const dy = e.tauntPoint.y - e.pos.y;
  const d = Math.hypot(dx, dy);
  if (d <= step) e.pos = { x: e.tauntPoint.x, y: e.tauntPoint.y };
  else {
    e.pos.x += (dx / d) * step;
    e.pos.y += (dy / d) * step;
  }
}

/** Enemy.ReachCore */
function reachCore(state: GameState, e: EnemyState): void {
  // Siege Marker: the path ends at the marked Outpost, which is not the core; wait there to lock on.
  if (e.kind === EnemyKind.SiegeMarker && getMarkedOutpost(state, e) !== null) return;
  emit(state, { type: "enemyReachedCore", enemyId: e.id });
  takeCoreDamage(state, e.coreDamage);
  destroyEnemy(state, e);
}

/** Enemy.DestroySelf */
function destroyEnemy(state: GameState, e: EnemyState): void {
  if (e.dead) return;
  e.dead = true;
  const i = state.enemies.indexOf(e);
  if (i >= 0) state.enemies.splice(i, 1);
}

/** Enemy.TakeDamage (+ Die: kill bonus goes to the last-hit owner) */
export function damageEnemy(state: GameState, e: EnemyState, amount: number): void {
  if (e.dead) return;
  const final = applyArmorReduction(amount, e.armor);
  // Step 4-10: contribution = HP actually removed (no overkill), credited to the last-hit owner
  if (state.isCoop) state.coop.damageDealt[e.lastDamageOwnerId === 1 ? 1 : 0] += Math.min(final, Math.max(0, e.hp));
  e.hp -= final;
  if (e.hp <= 0) {
    addKill(state, e.lastDamageOwnerId);
    emit(state, { type: "enemyKilled", enemyId: e.id, kind: e.kind, pos: { x: e.pos.x, y: e.pos.y }, ownerId: e.lastDamageOwnerId });
    destroyEnemy(state, e);
  }
}

/** Enemy.ApplySlow (stronger slow wins; timer takes the longer) */
export function applyEnemySlow(e: EnemyState, percent: number, duration: number): void {
  const m = 1 - Math.min(Math.max(percent, 0), 1);
  if (m < e.slowMultiplier || e.slowTimer <= 0) e.slowMultiplier = m;
  e.slowTimer = Math.max(e.slowTimer, duration);
}

/** Enemy.ApplyTaunt (Taunt Beacon) */
export function applyTaunt(e: EnemyState, point: Vec, duration: number): void {
  e.tauntPoint = { x: point.x, y: point.y };
  e.tauntTimer = duration;
  e.lockedTargetId = null;
  e.cachedTargetId = null;
  if (e.isBoss) {
    e.bossEnrageStacksApplied = 0;
    e.bossLockedDuration = 0;
  }
}


/** Enemy.FindTarget: Healer > normal tower > Outpost (Buster: Outposts only). */
function findTarget(state: GameState, e: EnemyState): TowerState | null {
  if (e.tauntTimer > 0) return null;
  const towers = state.towers;
  if (e.kind === EnemyKind.SiegeMarker) {
    // Enemy.FindTarget: only the marked Outpost, and only inside attackRange
    const m = getMarkedOutpost(state, e);
    return m && dist(e.pos, m.pos) <= e.attackRange ? m : null;
  }
  if (e.isBarricadeBuster) {
    return findNearestInRange(state, e.pos, e.attackRange, towers, (t) => t.type === TowerType.Barricade);
  }
  let best = findNearestInRange(state, e.pos, e.attackRange, towers, (t) => t.type !== TowerType.Barricade && t.type === TowerType.Healer);
  if (!best) {
    best = findNearestInRange(state, e.pos, e.attackRange, towers, (t) => t.type !== TowerType.Barricade && t.type !== TowerType.Healer);
  }
  if (!best) best = findNearestInRange(state, e.pos, e.attackRange, towers, (t) => t.type === TowerType.Barricade);
  return best;
}

/** Enemy.SearchForSpecialTargets (Buster re-targets Outposts; Boss locks when >= 3 non-Outpost towers are in range) */
function searchForSpecialTargets(state: GameState, e: EnemyState): void {
  if (e.tauntTimer > 0) {
    e.lockedTargetId = null;
    return;
  }
  if (e.isBarricadeBuster) {
    const t = findNearestInRange(state, e.pos, e.attackRange, state.towers, (x) => x.type === TowerType.Barricade);
    e.lockedTargetId = t ? t.id : null;
  }
  if (e.kind === EnemyKind.SiegeMarker) {
    const m = getMarkedOutpost(state, e);
    e.lockedTargetId = m && dist(e.pos, m.pos) <= e.attackRange ? m.id : null;
  }
  if (e.isBoss && towerById(state, e.lockedTargetId) === null) {
    e.lockedTargetId = null;
    const inRange = state.towers.filter((t) => !t.dead && t.type !== TowerType.Barricade && dist(e.pos, t.pos) <= e.attackRange);
    if (inRange.length >= BOSS_LOCK_MIN_TOWERS) {
      const t = findNearestInRange(state, e.pos, e.attackRange, inRange);
      e.lockedTargetId = t ? t.id : null;
    }
  }
}

/** Enemy.TryLockBossTarget via OnTriggerEnter2D/Stay2D: boss touching a non-Outpost tower locks onto it. */
function tryLockBossByContact(state: GameState, e: EnemyState): void {
  if (!e.isBoss || towerById(state, e.lockedTargetId) !== null) return;
  const t = findNearestInRange(state, e.pos, BOSS_CONTACT_RADIUS, state.towers, (x) => x.type !== TowerType.Barricade);
  if (t) e.lockedTargetId = t.id;
}

/** Enemy.UpdateBossEnrage: damage x1.3 per full 5 s of continuous lock (compounding). */
function updateBossEnrage(e: EnemyState, target: TowerState | null, dt: number): void {
  if (target === null) {
    e.bossLockedDuration = 0;
    e.bossEnrageStacksApplied = 0;
    return;
  }
  e.bossLockedDuration += dt;
  const level = Math.floor(e.bossLockedDuration / BOSS.enrageIntervalSeconds);
  if (level > e.bossEnrageStacksApplied) {
    const newStacks = level - e.bossEnrageStacksApplied;
    e.damage *= Math.pow(1 + BOSS.enrageDamageStep, newStacks);
    e.bossEnrageStacksApplied = level;
  }
}

/** Enemy.Shoot */
function shoot(state: GameState, e: EnemyState, target: TowerState): void {
  const fx = emptyEffects(0);
  if (e.attackSplashRadius > 0 || e.towerAttackSpeedDebuffPercent > 0) {
    fx.splashRadius = e.attackSplashRadius;
    fx.splashDamageRatio = e.attackSplashDamageRatio;
    fx.towerAttackSpeedDebuffPercent = e.towerAttackSpeedDebuffPercent;
    fx.towerAttackSpeedDebuffDuration = e.towerAttackSpeedDebuffDuration;
  }
  spawnBullet(state, e.pos, "tower", target.id, e.damage, fx, e.id);
}

/** Enemy.Update for every enemy. */
export function updateEnemies(state: GameState, dt: number): void {
  for (const e of [...state.enemies]) {
    if (!e.dead) updateEnemy(state, e, dt);
  }
}

function updateEnemy(state: GameState, e: EnemyState, dt: number): void {
  if (e.slowTimer > 0) {
    e.slowTimer -= dt;
    if (e.slowTimer <= 0) {
      e.slowMultiplier = 1;
      e.slowTimer = 0;
    }
  }
  if (e.tauntTimer > 0) {
    e.tauntTimer -= dt;
    if (e.tauntTimer <= 0) {
      e.tauntTimer = 0;
      e.lockedTargetId = null;
      e.cachedTargetId = null;
      recalculatePathToCurrentTarget(state, e);
    }
  }

  if (state.phase !== GamePhase.Defense) {
    e.lockedTargetId = null;
    if (e.tauntTimer > 0) moveTowardsTauntPoint(e, dt);
    else moveAlongPath(state, e, dt);
    return;
  }

  e.targetSearchCooldown -= dt;
  if (e.targetSearchCooldown <= 0) {
    searchForSpecialTargets(state, e);
    e.targetSearchCooldown = TARGET_SEARCH_INTERVAL;
  }
  tryLockBossByContact(state, e);

  if (e.tauntTimer > 0) {
    moveTowardsTauntPoint(e, dt);
    return;
  }

  // drop stale locks (Unity: destroyed Tower compares == null)
  if (e.lockedTargetId !== null && towerById(state, e.lockedTargetId) === null) e.lockedTargetId = null;
  if (e.cachedTargetId !== null && towerById(state, e.cachedTargetId) === null) e.cachedTargetId = null;

  // Step 4-5 bug fix: the marked Outpost vanished (destroyed / sold): re-path to the core once (UpdatePath keeps the position)
  if (e.kind === EnemyKind.SiegeMarker && e.markedOutpostId !== null && !e.siegeTargetLost && getMarkedOutpost(state, e) === null) {
    e.siegeTargetLost = true;
    recalculatePathToCurrentTarget(state, e);
  }

  if ((e.isBarricadeBuster || e.kind === EnemyKind.SiegeMarker) && e.lockedTargetId !== null) {
    // stand still while an Outpost is in reach
  } else if (!e.lockTargetAndStopMoving || e.lockedTargetId === null) {
    moveAlongPath(state, e, dt);
    if (e.dead) return;
  }

  e.fireCooldown -= dt * e.slowMultiplier;

  let target: TowerState | null = null;
  if (e.isBoss) {
    target = towerById(state, e.lockedTargetId);
    updateBossEnrage(e, target, dt);
  } else if (e.lockTargetAndStopMoving) {
    if (e.lockedTargetId === null) {
      const t = findTarget(state, e);
      e.lockedTargetId = t ? t.id : null;
    }
    target = towerById(state, e.lockedTargetId);
  } else {
    // Unity quirk kept: after the search cooldown is reset above (<=0 -> 0.2) this only re-searches when the cache is empty,
    // so a found target stays cached until it dies, even if it is out of range later.
    if (e.targetSearchCooldown <= 0 || e.cachedTargetId === null) {
      const t = findTarget(state, e);
      e.cachedTargetId = t ? t.id : null;
    }
    target = towerById(state, e.cachedTargetId);
  }

  if (target !== null && e.fireCooldown <= 0) {
    shoot(state, e, target);
    e.fireCooldown = 1 / e.fireRate;
  }
}
