import { describe, expect, it } from "vitest";
import {
  FIXED_DT,
  applyCommand,
  canRelaySupply,
  drainEvents,
  expandMap,
  findPath,
  getMaxCostForWave,
  hasValidPath,
  isCellWalkable,
  isTowerSupplied,
  rngInt,
  rngNext,
  runSteps,
} from "../src/core";
import { spawnEnemy } from "../src/core/enemies";
import { damageTower } from "../src/core/towers";
import { CORE_GRID_POS, SPAWNER_POSITIONS } from "../src/core/data";
import { EnemyKind, GamePhase, TowerType } from "../src/core/types";
import { cmdPlace, forceTower, newGame, place, reason } from "./helpers";

describe("rng", () => {
  it("is deterministic per seed and stays in [0,1)", () => {
    const a = { rng: 123 };
    const b = { rng: 123 };
    for (let i = 0; i < 100; i++) {
      const v = rngNext(a);
      expect(v).toBe(rngNext(b));
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(rngInt({ rng: 5 }, 1)).toBe(0);
  });
});

describe("game start / cost", () => {
  it("starts in Setup wave 1 with life 10 and cost 6", () => {
    const s = newGame();
    expect(s.phase).toBe(GamePhase.Setup);
    expect(s.wave).toBe(1);
    expect(s.life).toBe(10);
    expect(s.cost).toBe(6);
    expect(s.isCoop).toBe(false);
    expect(s.players).toHaveLength(1);
  });
  it("max cost grows +1 per 3 waves up to 10", () => {
    expect([1, 3, 6, 9, 12, 20].map(getMaxCostForWave)).toEqual([6, 7, 8, 9, 10, 10]);
  });
});

describe("placement", () => {
  it("accepts a valid cell, spends cost, marks the cell", () => {
    const s = newGame();
    expect(cmdPlace(s, TowerType.Normal, 0, 0).ok).toBe(true);
    expect(s.cost).toBe(4);
    expect(s.towers).toHaveLength(1);
    expect(isCellWalkable(s.map, 0, 0)).toBe(false);
    expect(isCellWalkable(s.map, 0, 0, true)).toBe(true);
  });
  it("rejects walls / core / spawner / outside field with 'Cannot place here'", () => {
    const s = newGame();
    expect(reason(cmdPlace(s, TowerType.Normal, 0, 3))).toBe("Cannot place here"); // forest wall
    expect(reason(cmdPlace(s, TowerType.Normal, CORE_GRID_POS.x, CORE_GRID_POS.y))).toBe("Cannot place here");
    expect(reason(cmdPlace(s, TowerType.Normal, -18, -1))).toBe("Cannot place here"); // spawner footprint
    expect(reason(cmdPlace(s, TowerType.Normal, 40, 0))).toBe("Cannot place here");
    expect(reason(cmdPlace(s, TowerType.Normal, 0, -1))).toBeUndefined();
    expect(reason(cmdPlace(s, TowerType.Normal, 0, -1))).toBe("Cannot place here"); // occupied
  });
  it("rejects a placement that would block the whole corridor", () => {
    const s = newGame();
    expect(cmdPlace(s, TowerType.Normal, 0, -1).ok).toBe(true);
    const r = cmdPlace(s, TowerType.Normal, 0, 0);
    expect(reason(r)).toBe("This would block the path to the core");
    expect(s.towers).toHaveLength(1);
    expect(s.cost).toBe(4);
  });
  it("rejects locked towers, insufficient cost, and the Outpost per-setup limit", () => {
    const s = newGame();
    expect(reason(cmdPlace(s, TowerType.Healer, 0, 0))).toBe("Cannot place Healer before Wave 3!");
    expect(reason(cmdPlace(s, TowerType.Splash, 0, 0))).toBe("Cannot place Splash before Wave 5!");
    expect(cmdPlace(s, TowerType.Tank, 2, 0).ok).toBe(true);
    expect(cmdPlace(s, TowerType.Tank, 4, 0).ok).toBe(true);
    expect(reason(cmdPlace(s, TowerType.Tank, 6, 0))).toBe("Not enough cost to place this item!");

    const o = newGame();
    for (const x of [0, 2, 4]) expect(cmdPlace(o, TowerType.Barricade, x, 0).ok).toBe(true);
    expect(o.cost).toBe(6); // Outposts are free
    expect(reason(cmdPlace(o, TowerType.Barricade, 6, 0))).toBe("Placement limit (3) reached for Barricade in this setup phase!");
  });
  it("only allows Outposts during Defense and rejects cells with an enemy", () => {
    const s = newGame();
    s.phase = GamePhase.Defense;
    expect(reason(cmdPlace(s, TowerType.Normal, 0, 0))).toContain("Cannot place Normal during Defense phase");
    const e = spawnEnemy(s, EnemyKind.Normal, SPAWNER_POSITIONS[2], 1);
    e.pos = { x: 5.5, y: 0.5 };
    e.speed = 0;
    expect(reason(cmdPlace(s, TowerType.Barricade, 5, 0))).toBe("An enemy is standing here");
    expect(cmdPlace(s, TowerType.Barricade, 7, 0).ok).toBe(true);
  });
  it("supply range: out-of-range rejected, anti-softlock when no own Outpost", () => {
    const s = newGame();
    expect(cmdPlace(s, TowerType.Normal, 12, 0).ok).toBe(true); // no Outpost yet -> not checked
    expect(cmdPlace(s, TowerType.Barricade, 0, 0).ok).toBe(true);
    expect(reason(cmdPlace(s, TowerType.Normal, 10, -1))).toBe("Out of outpost supply range");
    expect(cmdPlace(s, TowerType.Normal, 2, -1).ok).toBe(true); // dist sqrt(5) <= 2.5
  });
  it("sell refunds only same-wave towers (Outposts always) and only in Setup", () => {
    const s = newGame();
    const t = place(s, TowerType.Normal, 0, 0);
    expect(applyCommand(s, { type: "sellTower", towerId: t.id }, 0).ok).toBe(true);
    expect(s.cost).toBe(6);
    expect(s.towers).toHaveLength(0);
    expect(isCellWalkable(s.map, 0, 0)).toBe(true);
    expect(reason(applyCommand(s, { type: "sellTower", towerId: 999 }, 0))).toBe("Tower not found");

    const old = place(s, TowerType.Normal, 0, 0);
    old.placedWave = 0;
    expect(reason(applyCommand(s, { type: "sellTower", towerId: old.id }, 0))).toBe("Cannot refund tower placed in previous waves.");
    const post = place(s, TowerType.Barricade, 4, 0);
    post.placedWave = 0;
    expect(applyCommand(s, { type: "sellTower", towerId: post.id }, 0).ok).toBe(true);
    s.phase = GamePhase.Defense;
    expect(applyCommand(s, { type: "sellTower", towerId: old.id }, 0).ok).toBe(false);
  });
  it("sell refund is clamped to the wave's max cost (Unity AddCost quirk)", () => {
    const s = newGame();
    const t = place(s, TowerType.Normal, 0, 0);
    s.cost = 6 + 3; // kill bonus above the cap
    applyCommand(s, { type: "sellTower", towerId: t.id }, 0);
    expect(s.cost).toBe(6);
  });
  it("rejects unknown players and commands after game over", () => {
    const s = newGame();
    expect(applyCommand(s, { type: "startWave" }, 7)).toEqual({ ok: false, reason: "Unknown player" });
    s.phase = GamePhase.GameOver;
    expect(applyCommand(s, { type: "startWave" }, 0).ok).toBe(false);
  });
});

describe("supply network & Offline cascade", () => {
  it("hop limit 2: relay-capable towers only within the hop budget", () => {
    const s = newGame();
    const o = place(s, TowerType.Barricade, 0, 0);
    const a = place(s, TowerType.Normal, 2, -1);
    const b = place(s, TowerType.Normal, 4, 0);
    expect(isTowerSupplied(s, o) && isTowerSupplied(s, a) && isTowerSupplied(s, b)).toBe(true);
    expect(s.supply.hops[0][o.id]).toBe(0);
    expect(s.supply.hops[0][a.id]).toBe(1);
    expect(s.supply.hops[0][b.id]).toBe(2);
    expect(canRelaySupply(s, a, 0)).toBe(true);
    expect(canRelaySupply(s, b, 0)).toBe(false); // already at the hop limit
    expect(reason(cmdPlace(s, TowerType.Normal, 6, 0))).toBe("Out of outpost supply range");
  });
  it("destroying the Outpost takes dependent towers Offline after the 3 s grace; anti-softlock towers stay online", () => {
    const s = newGame();
    const early = place(s, TowerType.Normal, 12, 0); // placed before any Outpost -> exempt
    const o = place(s, TowerType.Barricade, 0, 0);
    const a = place(s, TowerType.Normal, 2, -1);
    expect(early.requiresSupply).toBe(false);
    expect(a.requiresSupply).toBe(true);
    drainEvents(s);
    damageTower(s, o, 9999);
    expect(s.towers.find((t) => t.id === o.id)).toBeUndefined();
    expect(isTowerSupplied(s, a)).toBe(false);
    runSteps(s, Math.round(2.9 / FIXED_DT));
    expect(a.isOffline).toBe(false);
    runSteps(s, Math.round(0.3 / FIXED_DT));
    expect(a.isOffline).toBe(true);
    expect(early.isOffline).toBe(false);
    expect(drainEvents(s).some((e) => e.type === "towerOffline" && e.towerId === a.id)).toBe(true);
  });
  it("Offline towers do not shoot; a new Outpost reconnects them instantly", () => {
    const s = newGame();
    const o = place(s, TowerType.Barricade, 0, 0);
    const a = place(s, TowerType.Normal, 2, -1);
    damageTower(s, o, 9999);
    runSteps(s, 200);
    expect(a.isOffline).toBe(true);
    s.phase = GamePhase.Defense;
    const e = spawnEnemy(s, EnemyKind.Normal, SPAWNER_POSITIONS[2], 1);
    e.pos = { x: 3.5, y: 0.5 };
    e.speed = 0;
    e.hp = e.maxHp = 100;
    runSteps(s, 120);
    expect(e.hp).toBe(100);
    expect(s.bullets).toHaveLength(0);
    place(s, TowerType.Barricade, 0, 0);
    runSteps(s, 1);
    expect(a.isOffline).toBe(false);
  });
});

describe("pathfinding", () => {
  it("finds the straight corridor path and reports blocked routes", () => {
    const s = newGame();
    const p = findPath(s, SPAWNER_POSITIONS[2], CORE_GRID_POS);
    expect(p[0]).toEqual({ x: -17.5, y: -0.5 });
    expect(p[p.length - 1]).toEqual({ x: 16.5, y: -0.5 });
    expect(p).toHaveLength(35);
    expect(p.every((q) => q.y === -0.5)).toBe(true);
    expect(hasValidPath(s, SPAWNER_POSITIONS[2], CORE_GRID_POS)).toBe(true);
    forceTower(s, TowerType.Normal, 0, -1);
    forceTower(s, TowerType.Normal, 0, 0);
    expect(hasValidPath(s, SPAWNER_POSITIONS[2], CORE_GRID_POS)).toBe(false);
    expect(findPath(s, SPAWNER_POSITIONS[2], CORE_GRID_POS)).toEqual([]);
    expect(findPath(s, SPAWNER_POSITIONS[2], CORE_GRID_POS, true).length).toBeGreaterThan(0); // ignoreTowers
  });
  it("bends around a high-DPS tower (avoidThreats) but not when ignoring threats, Offline or Healer", () => {
    const s = newGame();
    expandMap(s, 6); // rows -4..3 open
    const t = forceTower(s, TowerType.Normal, 0, 0);
    t.damage = 5;
    t.fireRate = 1;
    const maxDev = (p: { y: number }[]) => Math.max(...p.map((q) => Math.abs(q.y + 0.5)));
    const avoid = findPath(s, SPAWNER_POSITIONS[2], CORE_GRID_POS, false, true);
    const direct = findPath(s, SPAWNER_POSITIONS[2], CORE_GRID_POS, false, false);
    expect(maxDev(direct)).toBe(0);
    expect(maxDev(avoid)).toBeGreaterThanOrEqual(2); // detours out of range 3
    t.isOffline = true;
    expect(maxDev(findPath(s, SPAWNER_POSITIONS[2], CORE_GRID_POS, false, true))).toBe(0);
    s.towers = s.towers.filter((x) => x !== t);
    const h = forceTower(s, TowerType.Healer, 6, -1);
    h.damage = 50;
    expect(maxDev(findPath(s, SPAWNER_POSITIONS[2], CORE_GRID_POS, false, true))).toBeLessThanOrEqual(1);
  });
  it("existing enemies re-path when a tower is placed", () => {
    const s = newGame();
    expandMap(s, 2);
    const e = spawnEnemy(s, EnemyKind.Normal, SPAWNER_POSITIONS[2], 1);
    e.pos = { x: -5.5, y: -0.5 };
    s.phase = GamePhase.Defense;
    forceTower(s, TowerType.Normal, 0, -1);
    place(s, TowerType.Barricade, 3, 0); // Defense-phase Outpost triggers notifyEnemiesToRecalculatePath
    expect(e.path.some((q) => q.x === 0.5 && q.y === -0.5)).toBe(false);
  });
});
