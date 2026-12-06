import { describe, expect, it } from "vitest";
import { applyArmorReduction, drainEvents, runSteps, step } from "../src/core";
import { emptyEffects, spawnBullet } from "../src/core/combat";
import { spawnEnemy } from "../src/core/enemies";
import { startWave, updateSpawner } from "../src/core/spawner";
import { takeCoreDamage } from "../src/core/state";
import { damageTower, healTower } from "../src/core/towers";
import { ENEMY_STATS, SPAWNER_POSITIONS, TOWER_STATS } from "../src/core/data";
import { EnemyKind, GamePhase, RewardType, TowerType } from "../src/core/types";
import { forceTower, newGame } from "./helpers";

describe("combat numbers", () => {
  it("armor reduction and cap", () => {
    expect(applyArmorReduction(10, 30)).toBeCloseTo(7);
    expect(applyArmorReduction(10, 0)).toBe(10);
    expect(applyArmorReduction(10, 200)).toBeCloseTo(1); // capped at 90
    expect(applyArmorReduction(10, -5)).toBe(10);
  });
  it("Tank armor 30 reduces enemy bullet damage; Outpost takes full damage", () => {
    const s = newGame();
    const tank = forceTower(s, TowerType.Tank, 0, 0);
    damageTower(s, tank, 10);
    expect(tank.currentHp).toBeCloseTo(30 - 7);
    const o = forceTower(s, TowerType.Barricade, 4, 0);
    damageTower(s, o, 9999);
    expect(o.dead).toBe(true);
  });
  it("enemy wave scaling (HP x1.13^(w-1), damage x1.1^(w-1)) and Heavy armor", () => {
    const s = newGame();
    const e = spawnEnemy(s, EnemyKind.Heavy, SPAWNER_POSITIONS[2], 1);
    expect(e.maxHp).toBe(12);
    expect(e.armor).toBe(ENEMY_STATS.Heavy.armor);
    const e5 = spawnEnemy(s, EnemyKind.Normal, SPAWNER_POSITIONS[2], 5);
    expect(e5.maxHp).toBeCloseTo(6 * Math.pow(1.13, 4));
    expect(e5.damage).toBeCloseTo(Math.pow(1.1, 4));
  });
  it("Boss and BarricadeBuster setup", () => {
    const s = newGame();
    const boss = spawnEnemy(s, EnemyKind.Boss, SPAWNER_POSITIONS[2], 5);
    expect(boss.isBoss).toBe(true);
    expect(boss.maxHp).toBeCloseTo(12 * Math.pow(1.13, 4) * Math.sqrt(5) * 3);
    expect(boss.damage).toBeCloseTo(Math.pow(1.1, 4) * (1 + (5 / 5) * 0.1));
    expect(boss.coreDamage).toBe(10);
    expect(boss.attackRange).toBe(3);
    const bb = spawnEnemy(s, EnemyKind.BarricadeBuster, SPAWNER_POSITIONS[2], 6);
    expect(bb.damage).toBe(9999);
    expect(bb.maxHp).toBeCloseTo(6 * Math.pow(1.13, 5));
  });
  it("Healer heal is capped at 15% max HP per second across all healers", () => {
    const s = newGame();
    const t = forceTower(s, TowerType.Normal, 0, 0); // maxHp 10 -> cap 1.5/s
    t.currentHp = 1;
    healTower(s, t, 1);
    expect(t.currentHp).toBeCloseTo(2);
    healTower(s, t, 1);
    expect(t.currentHp).toBeCloseTo(2.5); // only 0.5 left in the window
    healTower(s, t, 1);
    expect(t.currentHp).toBeCloseTo(2.5);
    s.time += 1;
    healTower(s, t, 1);
    expect(t.currentHp).toBeCloseTo(3.5);
  });
  it("Healer pulses in the Defense phase and never heals Outposts", () => {
    const s = newGame();
    s.wave = 3;
    const h = forceTower(s, TowerType.Healer, 0, 0);
    const t = forceTower(s, TowerType.Normal, 2, 0);
    const o = forceTower(s, TowerType.Barricade, 1, -1);
    t.currentHp = 2;
    o.currentHp = 5;
    s.phase = GamePhase.Defense;
    const e = spawnEnemy(s, EnemyKind.Normal, SPAWNER_POSITIONS[2], 1);
    e.pos = { x: 15.5, y: 0.5 };
    e.speed = 0;
    runSteps(s, 5);
    expect(t.currentHp).toBeGreaterThan(2);
    expect(o.currentHp).toBe(5);
    expect(h.currentHp).toBe(h.maxHp);
  });
  it("Splash bullet damages enemies within 1.5 of the impact (not the far one)", () => {
    const s = newGame();
    forceTower(s, TowerType.Splash, 0, 0);
    s.phase = GamePhase.Defense;
    const mk = (x: number, y: number) => {
      const e = spawnEnemy(s, EnemyKind.Normal, SPAWNER_POSITIONS[2], 1);
      e.pos = { x, y };
      e.speed = 0;
      e.hp = e.maxHp = 100;
      return e;
    };
    const target = mk(3.5, 0.5); // nearest, in range 3.5 (dist 3)
    const near = mk(4.5, 1.0); // 1.12 from target
    const far = mk(5.5, 0.5); // 2.0 from target
    runSteps(s, 60); // first shot fires immediately, bullet speed 10
    const dmg = TOWER_STATS[TowerType.Splash].damage;
    expect(target.hp).toBeCloseTo(100 - dmg);
    expect(near.hp).toBeCloseTo(100 - dmg);
    expect(far.hp).toBe(100);
  });
  it("Frost bullets slow enemies by 50% for 3 s", () => {
    const s = newGame();
    s.wave = 4;
    forceTower(s, TowerType.Frost, 0, 0);
    s.phase = GamePhase.Defense;
    const e = spawnEnemy(s, EnemyKind.Normal, SPAWNER_POSITIONS[2], 1);
    e.pos = { x: 2.5, y: 0.5 };
    e.speed = 0;
    e.hp = e.maxHp = 100;
    runSteps(s, 30);
    expect(e.slowMultiplier).toBeCloseTo(0.5);
    expect(e.slowTimer).toBeGreaterThan(0);
  });
  it("enemy bullets hit towers; Disruptor debuffs attack speed; Bomber splashes neighbouring towers", () => {
    const s = newGame();
    s.phase = GamePhase.Defense;
    const t1 = forceTower(s, TowerType.Normal, 0, 0);
    const t2 = forceTower(s, TowerType.Normal, 1, 0);
    const d = spawnEnemy(s, EnemyKind.Disruptor, SPAWNER_POSITIONS[2], 1);
    d.pos = { x: -1.5, y: 0.5 };
    d.speed = 0;
    d.hp = d.maxHp = 1000;
    runSteps(s, 30);
    expect(t1.currentHp).toBeLessThan(t1.maxHp);
    expect(t1.attackSpeedDebuffMultiplier).toBeCloseTo(0.6);
    s.enemies = [];
    const hp2 = t2.currentHp;
    const b = spawnEnemy(s, EnemyKind.Bomber, SPAWNER_POSITIONS[2], 1);
    b.pos = { x: -1.5, y: 0.5 };
    b.speed = 0;
    b.hp = b.maxHp = 1000;
    runSteps(s, 60);
    expect(t2.currentHp).toBeLessThan(hp2); // 1.5 splash reaches the neighbour of t1
  });
  it("Piercing hits one other enemy within 1.5 of the impact at the reward ratio", () => {
    const s = newGame();
    s.rewardCounts[RewardType.PiercingShot] = 2;
    const t = forceTower(s, TowerType.Normal, 0, 0);
    expect(t.piercingDamageRatio).toBeCloseTo(0.6);
    s.phase = GamePhase.Defense;
    const mk = (x: number) => {
      const e = spawnEnemy(s, EnemyKind.Normal, SPAWNER_POSITIONS[2], 1);
      e.pos = { x, y: 0.5 };
      e.speed = 0;
      e.hp = e.maxHp = 100;
      return e;
    };
    const a = mk(2.5);
    const b = mk(3.5);
    const c = mk(4.2); // farther than b from the hit point
    runSteps(s, 30);
    expect(a.hp).toBeCloseTo(98);
    expect(b.hp).toBeCloseTo(100 - 2 * 0.6);
    expect(c.hp).toBe(100);
  });
  it("bullets with a vanished target disappear without damage", () => {
    const s = newGame();
    const e = spawnEnemy(s, EnemyKind.Normal, SPAWNER_POSITIONS[2], 1);
    spawnBullet(s, { x: 0, y: 0 }, "enemy", e.id, 5, emptyEffects(), 0);
    e.dead = true;
    s.enemies = [];
    step(s);
    expect(s.bullets).toHaveLength(0);
  });
  it("kills are credited to the last-hit owner and emit events", () => {
    const s = newGame();
    forceTower(s, TowerType.Normal, 0, 0);
    s.phase = GamePhase.Defense;
    const e = spawnEnemy(s, EnemyKind.Normal, SPAWNER_POSITIONS[2], 1);
    e.pos = { x: 2.5, y: 0.5 };
    e.speed = 0;
    e.hp = e.maxHp = 1;
    drainEvents(s);
    runSteps(s, 30);
    expect(s.killCounts[0]).toBe(1);
    expect(drainEvents(s).some((ev) => ev.type === "enemyKilled")).toBe(true);
  });
});

describe("core / life", () => {
  it("Core Shield blocks exactly one hit; life 0 -> GameOver event", () => {
    const s = newGame();
    s.coreShieldActive = true;
    takeCoreDamage(s, 3);
    expect(s.life).toBe(10);
    expect(s.coreShieldActive).toBe(false);
    takeCoreDamage(s, 4);
    expect(s.life).toBe(6);
    drainEvents(s);
    takeCoreDamage(s, 99);
    expect(s.life).toBe(0);
    expect(s.phase).toBe(GamePhase.GameOver);
    expect(drainEvents(s).some((e) => e.type === "gameOver")).toBe(true);
    const tick = s.tick;
    step(s);
    expect(s.tick).toBe(tick); // no-op after game over
  });
  it("an enemy reaching the core damages it and disappears (no kill credit)", () => {
    const s = newGame();
    s.phase = GamePhase.Defense;
    s.spawner = { active: true, remaining: 0, timer: 99, wave: 1 };
    const e = spawnEnemy(s, EnemyKind.Normal, SPAWNER_POSITIONS[2], 1);
    e.path = [{ x: 15.5, y: -0.5 }, { x: 16.5, y: -0.5 }];
    e.pathIndex = 0;
    e.pos = { x: 15.6, y: -0.5 };
    e.speed = 5;
    runSteps(s, 60);
    expect(s.life).toBe(9);
    expect(s.enemies).toHaveLength(0);
    expect(s.killCounts[0]).toBe(0);
  });
});

describe("spawner", () => {
  it("regular wave count 5*wave, boss wave 1, 1 s interval incl. the trailing wait", () => {
    const s = newGame();
    startWave(s, 2);
    expect(s.spawner.remaining).toBe(10);
    let spawned = 0;
    let t = 0;
    while (s.spawner.active && t < 100) {
      const before = s.enemies.length;
      updateSpawner(s, 1 / 60);
      t += 1 / 60;
      spawned += s.enemies.length - before;
    }
    expect(spawned).toBe(10);
    expect(t).toBeGreaterThan(10);
    expect(t).toBeLessThan(11);
    const b = newGame();
    startWave(b, 5);
    expect(b.spawner.remaining).toBe(1);
    updateSpawner(b, 1 / 60);
    expect(b.enemies[0].kind).toBe(EnemyKind.Boss);
  });
});
