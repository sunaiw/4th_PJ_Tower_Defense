// CombatUtils.cs + Bullet.cs + BulletPool.cs port. Bullets are core entities (homing, splash, piercing).
import { BULLET_SPEED, DISTANCE_TIE_EPSILON, MAX_ARMOR, PIERCING_RANGE } from "./data";
import { applyEnemySlow, damageEnemy } from "./enemies";
import { rngInt } from "./rng";
import { applyAttackSpeedDebuff, damageTower } from "./towers";
import { dist, emit, type BulletEffects, type BulletState, type EnemyState, type GameState, type TowerState, type Vec } from "./state";

/** CombatUtils.ApplyArmorReduction */
export function applyArmorReduction(damage: number, armor: number): number {
  const reduction = Math.min(Math.max(armor, 0), MAX_ARMOR) / 100;
  return damage * (1 - reduction);
}

/**
 * CombatUtils.FindNearestInRange: nearest candidate within range; candidates within DISTANCE_TIE_EPSILON of the best
 * distance tie and one is picked with the seeded RNG.
 */
export function findNearestInRange<T extends { pos: Vec; dead: boolean }>(
  state: GameState,
  origin: Vec,
  range: number,
  candidates: readonly T[],
  filter?: (c: T) => boolean,
): T | null {
  let shortest = Number.MAX_VALUE;
  let tied: T[] | null = null;
  for (const c of candidates) {
    if (c.dead) continue;
    if (filter && !filter(c)) continue;
    const d = dist(origin, c.pos);
    if (d > range) continue;
    if (d < shortest - DISTANCE_TIE_EPSILON) {
      shortest = d;
      tied = [c];
    } else if (d < shortest + DISTANCE_TIE_EPSILON) {
      if (d < shortest) shortest = d;
      (tied ??= []).push(c);
    }
  }
  if (!tied || tied.length === 0) return null;
  return tied.length === 1 ? tied[0] : tied[rngInt(state, tied.length)];
}

export function emptyEffects(ownerId = 0): BulletEffects {
  return {
    frostSlowPercent: 0,
    frostSlowDuration: 0,
    piercingEnabled: false,
    piercingDamageRatio: 0,
    splashRadius: 0,
    splashDamageRatio: 0,
    towerAttackSpeedDebuffPercent: 0,
    towerAttackSpeedDebuffDuration: 0,
    ownerId,
  };
}

/** Bullet.Spawn + Bullet.Seek */
export function spawnBullet(
  state: GameState,
  from: Vec,
  targetKind: "enemy" | "tower",
  targetId: number,
  damage: number,
  effects: BulletEffects,
  sourceId: number,
): BulletState {
  const b: BulletState = {
    id: state.nextBulletId++,
    pos: { x: from.x, y: from.y },
    speed: BULLET_SPEED,
    damage,
    targetKind,
    targetId,
    effects,
  };
  state.bullets.push(b);
  emit(state, { type: "bulletFired", bulletId: b.id, from: { x: from.x, y: from.y }, targetKind, targetId, sourceId });
  return b;
}

function findEnemy(state: GameState, id: number): EnemyState | null {
  const e = state.enemies.find((x) => x.id === id);
  return e && !e.dead ? e : null;
}
function findTower(state: GameState, id: number): TowerState | null {
  const t = state.towers.find((x) => x.id === id);
  return t && !t.dead ? t : null;
}

/** Bullet.Update for every bullet (target gone -> bullet returns to pool silently; arrival -> HitTarget). */
export function updateBullets(state: GameState, dt: number): void {
  const remaining: BulletState[] = [];
  for (const b of state.bullets) {
    const target = b.targetKind === "enemy" ? findEnemy(state, b.targetId) : findTower(state, b.targetId);
    if (!target) continue; // target destroyed -> ReturnToPool
    const dx = target.pos.x - b.pos.x;
    const dy = target.pos.y - b.pos.y;
    const d = Math.hypot(dx, dy);
    const step = b.speed * dt;
    if (d <= step) {
      hitTarget(state, b);
      continue;
    }
    b.pos.x += (dx / d) * step;
    b.pos.y += (dy / d) * step;
    remaining.push(b);
  }
  state.bullets = remaining;
}

/** Bullet.HitTarget. hitPosition = bullet position at arrival (Unity: transform.position before the hit). */
function hitTarget(state: GameState, b: BulletState): void {
  const hitPos: Vec = { x: b.pos.x, y: b.pos.y };
  const fx = b.effects;

  if (b.targetKind === "enemy") {
    const enemy = findEnemy(state, b.targetId);
    if (enemy) {
      enemy.lastDamageOwnerId = fx.ownerId; // Enemy.SetLastDamageOwner
      damageEnemy(state, enemy, b.damage);
      if (fx.frostSlowPercent > 0) applyEnemySlow(enemy, fx.frostSlowPercent, fx.frostSlowDuration);
    }
  } else {
    const tower = findTower(state, b.targetId);
    if (tower) {
      damageTower(state, tower, b.damage);
      if (fx.towerAttackSpeedDebuffPercent > 0) {
        applyAttackSpeedDebuff(tower, fx.towerAttackSpeedDebuffPercent, fx.towerAttackSpeedDebuffDuration);
      }
    }
  }

  if (fx.piercingEnabled && fx.piercingDamageRatio > 0) applyPiercingDamage(state, b, hitPos);
  if (fx.splashRadius > 0 && fx.splashDamageRatio > 0) applySplashDamage(state, b, hitPos);
}

/** Bullet.ApplyPiercingDamage: nearest OTHER enemy within PIERCING_RANGE of the hit point takes damage*ratio. */
function applyPiercingDamage(state: GameState, b: BulletState, hitPos: Vec): void {
  const fx = b.effects;
  const piercingDamage = b.damage * fx.piercingDamageRatio;
  let closest: EnemyState | null = null;
  let closestDist = Number.MAX_VALUE;
  for (const e of state.enemies) {
    if (e.dead) continue;
    if (b.targetKind === "enemy" && e.id === b.targetId) continue;
    const d = dist(hitPos, e.pos);
    if (d <= PIERCING_RANGE && d < closestDist) {
      closestDist = d;
      closest = e;
    }
  }
  if (closest) {
    closest.lastDamageOwnerId = fx.ownerId;
    damageEnemy(state, closest, piercingDamage);
    if (fx.frostSlowPercent > 0) applyEnemySlow(closest, fx.frostSlowPercent, fx.frostSlowDuration);
  }
}

/** Bullet.ApplySplashDamage: splash hits enemies for tower bullets, towers (incl. Outposts) for enemy bullets. */
function applySplashDamage(state: GameState, b: BulletState, hitPos: Vec): void {
  const fx = b.effects;
  const splashDamage = b.damage * fx.splashDamageRatio;
  if (splashDamage <= 0) return;
  if (b.targetKind === "enemy") {
    for (const e of [...state.enemies]) {
      if (e.dead || e.id === b.targetId) continue;
      if (dist(hitPos, e.pos) > fx.splashRadius) continue;
      e.lastDamageOwnerId = fx.ownerId;
      damageEnemy(state, e, splashDamage);
      if (fx.frostSlowPercent > 0) applyEnemySlow(e, fx.frostSlowPercent, fx.frostSlowDuration);
    }
  } else {
    for (const t of [...state.towers]) {
      if (t.dead || t.id === b.targetId) continue;
      if (dist(hitPos, t.pos) > fx.splashRadius) continue;
      damageTower(state, t, splashDamage);
    }
  }
}
