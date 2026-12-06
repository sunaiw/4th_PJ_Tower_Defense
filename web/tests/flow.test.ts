import { describe, expect, it } from "vitest";
import {
  FIXED_DT,
  applyCommand,
  buildOffer,
  captureSave,
  createGame,
  drainEvents,
  expandMap,
  getActiveSpawners,
  getCooldownRemaining,
  getMaxCostForWave,
  hasWallTile,
  isCellWalkable,
  parseSave,
  restoreSave,
  runSteps,
  selectRegularEnemyKind,
  serializeSave,
  showRewardSelection,
  step,
  type GameState,
} from "../src/core";
import { spawnEnemy } from "../src/core/enemies";
import { selectReward } from "../src/core/rewards";
import { startWave, updateSpawner } from "../src/core/spawner";
import { SPAWNER_POSITIONS } from "../src/core/data";
import { EnemyKind, GamePhase, OperatorAbilityType, REWARD_TYPES, RewardType, TowerType } from "../src/core/types";
import { cmdPlace, forceTower, newGame, place, reason } from "./helpers";

describe("spawn table", () => {
  const draw = (wave: number, n: number, seed = 2024) => {
    const s = newGame(seed);
    const c: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const k = selectRegularEnemyKind(s, wave);
      c[k] = (c[k] ?? 0) + 1;
    }
    return c;
  };
  it("wave 1-2 are all Normal", () => {
    expect(draw(2, 500)).toEqual({ Normal: 500 });
  });
  it("distribution matches the band rates with a fixed seed", () => {
    const n = 20000;
    const w10 = draw(10, n);
    expect(w10.Heavy / n).toBeCloseTo(0.2, 1);
    expect(w10.Fast / n).toBeCloseTo(0.2, 1);
    expect(w10.Bomber / n).toBeCloseTo(0.1, 1);
    expect(w10.Disruptor ?? 0).toBe(0);
    expect(w10.Normal / n).toBeCloseTo(0.5, 1);
    const w15 = draw(15, n);
    expect(w15.Disruptor / n).toBeCloseTo(0.15, 1);
    expect(w15.Normal / n).toBeCloseTo(0.3, 1);
    const w3 = draw(3, n);
    expect(w3.Fast / n).toBeCloseTo(0.1, 1);
    expect(w3.Heavy ?? 0).toBe(0);
    expect(draw(10, 1000)).toEqual(draw(10, 1000)); // deterministic
  });
  it("BarricadeBusters only appear from wave 4 (~8%)", () => {
    const count = (wave: number) => {
      const s = newGame(7);
      startWave(s, wave);
      s.spawner.remaining = 4000;
      let busters = 0;
      for (let i = 0; i < 4000; i++) {
        s.spawner.timer = 0;
        updateSpawner(s, 0);
        if (s.enemies[s.enemies.length - 1].kind === EnemyKind.BarricadeBuster) busters++;
        s.enemies.length = 0;
      }
      return busters;
    };
    expect(count(3)).toBe(0);
    const b = count(6) / 4000;
    expect(b).toBeGreaterThan(0.06);
    expect(b).toBeLessThan(0.1);
  });
});

describe("map expansion", () => {
  it("removes walls cumulatively by the formula and unlocks spawners", () => {
    const s = newGame();
    expect(getActiveSpawners(s.map)).toEqual([SPAWNER_POSITIONS[2]]);
    expandMap(s, 1);
    expect(hasWallTile(s.map, { x: 0, y: 1 })).toBe(false);
    expect(hasWallTile(s.map, { x: 0, y: 2 })).toBe(true);
    expect(isCellWalkable(s.map, 0, 1)).toBe(true);
    expect(isCellWalkable(s.map, 0, 2)).toBe(false);
    expandMap(s, 4); // -3..2
    expect(isCellWalkable(s.map, 5, -3)).toBe(true);
    expect(isCellWalkable(s.map, 5, 3)).toBe(false);
    expect(getActiveSpawners(s.map)).toHaveLength(1);
    expandMap(s, 7); // maxY 4 -> mid-top spawner
    expect(getActiveSpawners(s.map).map((c) => c.y)).toEqual([3, -1]);
    expandMap(s, 8); // minY -5 -> mid-bottom
    expect(getActiveSpawners(s.map).map((c) => c.y)).toEqual([3, -1, -5]);
    expandMap(s, 15); // maxY 8 -> top
    expect(getActiveSpawners(s.map).map((c) => c.y)).toEqual([7, 3, -1, -5]);
    expandMap(s, 16); // minY -9 -> bottom
    expect(getActiveSpawners(s.map)).toHaveLength(5);
    const before = JSON.stringify(s.map);
    expandMap(s, 17); // no-op
    expect(JSON.stringify(s.map)).toBe(before);
  });
  it("never opens cells outside the field and keeps Core/Spawner cells non-placeable", () => {
    const s = newGame();
    expandMap(s, 16);
    expect(isCellWalkable(s.map, -19, 0)).toBe(false);
    expect(isCellWalkable(s.map, 18, 0)).toBe(false);
    expect(isCellWalkable(s.map, 5, 10)).toBe(false);
    expect(cmdPlace(s, TowerType.Normal, 16, 3).ok).toBe(true); // opened forest becomes placeable
    expect(reason(cmdPlace(s, TowerType.Normal, 16, -1))).toBe("Cannot place here"); // core footprint
  });
  it("Core/Spawner footprint cells inside wall rows are walkable although the wall tile remains", () => {
    const s = newGame();
    expect(isCellWalkable(s.map, -18, 7)).toBe(true);
    expect(hasWallTile(s.map, { x: -18, y: 7 })).toBe(true);
  });
});

describe("wave flow", () => {
  it("Setup -> Defense -> Reward -> Setup(wave+1) with cost, kill bonus and map expansion", () => {
    const s = newGame(5);
    const events: string[] = [];
    const t = place(s, TowerType.Tank, 0, 0);
    expect(applyCommand(s, { type: "startWave" }, 0).ok).toBe(true);
    expect(s.phase).toBe(GamePhase.Defense);
    expect(applyCommand(s, { type: "startWave" }, 0).ok).toBe(false);
    t.damage = 100; // kill everything fast
    let guard = 0;
    while (s.phase === GamePhase.Defense && guard++ < 60 * 120) {
      step(s);
      events.push(...drainEvents(s).map((e) => e.type));
    }
    expect(s.phase).toBe(GamePhase.Reward);
    expect(events).toContain("waveCleared");
    expect(s.rewardOffer?.offers).toHaveLength(3);
    expect(s.mapExpandedWave).toBe(1);
    expect(hasWallTile(s.map, { x: 0, y: 1 })).toBe(false);
    const kills = s.killCounts[0];
    expect(kills + (10 - s.life)).toBe(5); // every enemy either died or hit the core
    expect(applyCommand(s, { type: "pickReward", index: 0 }, 0).ok).toBe(true);
    expect(s.phase).toBe(GamePhase.Setup);
    expect(s.wave).toBe(2);
    expect(s.cost).toBe(getMaxCostForWave(2) + Math.min(Math.floor(kills / 10), 3));
    expect(s.killCounts).toEqual([0, 0]);
    expect(s.placedCounts.every((c) => c === 0)).toBe(true);
  });
  it("kill bonus: +1 cost per 10 kills (max +3) on top of the cap", () => {
    const s = newGame();
    s.killCounts = [25, 7];
    s.phase = GamePhase.Reward;
    showRewardSelection(s);
    applyCommand(s, { type: "pickReward", index: 0 }, 0);
    expect(s.cost).toBe(getMaxCostForWave(2) + 3);
  });
  it("Setup start heals every tower (incl. Outposts) by 50% max HP", () => {
    const s = newGame();
    const t = place(s, TowerType.Tank, 0, 0);
    const o = place(s, TowerType.Barricade, 4, 0);
    t.currentHp = 10;
    o.currentHp = 4;
    s.phase = GamePhase.Reward;
    showRewardSelection(s);
    applyCommand(s, { type: "pickReward", index: 0 }, 0);
    expect(t.currentHp).toBeCloseTo(25); // +15 of 30
    expect(o.currentHp).toBeCloseTo(14); // +10 of 20
  });
  it("Defense-phase Outpost placement shares the per-setup count", () => {
    const s = newGame();
    place(s, TowerType.Barricade, 0, 0);
    place(s, TowerType.Barricade, 4, 0);
    s.phase = GamePhase.Defense;
    expect(cmdPlace(s, TowerType.Barricade, 8, 0).ok).toBe(true);
    expect(reason(cmdPlace(s, TowerType.Barricade, 10, 0))).toContain("Placement limit (3)");
  });
  it("a game over mid-wave stops the simulation", () => {
    const s = newGame();
    s.life = 1;
    applyCommand(s, { type: "startWave" }, 0);
    let guard = 0;
    while (s.phase === GamePhase.Defense && guard++ < 60 * 200) step(s);
    expect(s.phase).toBe(GamePhase.GameOver);
    expect(s.life).toBe(0);
  });
});

describe("rewards", () => {
  const toReward = (s: GameState) => {
    s.phase = GamePhase.Reward;
    showRewardSelection(s);
  };
  const pick = (s: GameState, type: RewardType, value = 0) => {
    s.phase = GamePhase.Reward;
    s.rewardOffer = { offers: [buildOffer(type, value)], wave: s.wave };
    return selectReward(s, 0); // direct (no phase change) so the Setup heal does not interfere
  };
  it("offers 3 unique types incl. HealCore, deterministic per seed", () => {
    const a = newGame(11);
    const b = newGame(11);
    toReward(a);
    toReward(b);
    expect(a.rewardOffer).toEqual(b.rewardOffer);
    const types = a.rewardOffer!.offers.map((o) => o.type);
    expect(new Set(types).size).toBe(3);
    expect(types).toContain(RewardType.HealCore);
  });
  it("HealCore card depends on life: Fortify (full), Emergency (<=5), default 2", () => {
    const heal = (life: number) => {
      const s = newGame();
      s.life = life;
      toReward(s);
      return s.rewardOffer!.offers.find((o) => o.type === RewardType.HealCore)!;
    };
    expect(heal(10)).toMatchObject({ value: -1, title: "Fortify Core" });
    expect(heal(4)).toMatchObject({ value: 3, title: "Emergency Repair" });
    expect(heal(5)).toMatchObject({ value: 3 });
    expect(heal(8)).toMatchObject({ value: 2, title: "Repair Core" });
  });
  it("weighted pool: every type shows up over many draws, roughly by weight", () => {
    const counts = new Array<number>(REWARD_TYPES.length).fill(0);
    const s = newGame(99);
    for (let i = 0; i < 3000; i++) {
      showRewardSelection(s);
      for (const o of s.rewardOffer!.offers) counts[o.type]++;
    }
    for (const t of REWARD_TYPES) expect(counts[t]).toBeGreaterThan(0);
    expect(counts[RewardType.HealCore]).toBe(3000);
    expect(counts[RewardType.IncreaseTowerMaxHP]).toBeGreaterThan(counts[RewardType.IncreaseTowerArmor]);
  });
  it("stat rewards rebuild tower stats from base (damage/speed/range/HP/armor); Outposts unaffected", () => {
    const s = newGame();
    const t = forceTower(s, TowerType.Tank, 0, 0);
    const o = forceTower(s, TowerType.Barricade, 6, 0);
    t.currentHp = 15;
    for (const r of [RewardType.IncreaseTowerDamage, RewardType.IncreaseTowerDamage, RewardType.IncreaseTowerFireRate, RewardType.IncreaseTowerRange]) {
      expect(pick(s, r).ok).toBe(true);
    }
    expect(t.damage).toBeCloseTo(1.5 * 1.2);
    expect(t.fireRate).toBeCloseTo(0.5 * 1.1);
    expect(t.range).toBeCloseTo(2 * 1.1);
    pick(s, RewardType.IncreaseTowerMaxHP);
    expect(t.maxHp).toBeCloseTo(30 * 1.15);
    expect(t.currentHp).toBeCloseTo(15 * 1.15); // scaled by the same ratio
    pick(s, RewardType.IncreaseTowerArmor);
    expect(t.armor).toBe(35);
    expect(o.maxHp).toBe(20);
    expect(o.armor).toBe(0);
    s.rewardCounts[RewardType.IncreaseTowerArmor] = 100;
    pick(s, RewardType.IncreaseTowerArmor);
    expect(t.armor).toBe(90); // capped
    const n = forceTower(s, TowerType.Normal, 3, -1); // new towers get the stacks immediately
    expect(n.damage).toBeCloseTo(2 * 1.2);
    expect(n.maxHp).toBeCloseTo(10 * 1.15);
    expect(n.currentHp).toBeCloseTo(n.maxHp);
  });
  it("Frost Action caps at 60%, Piercing starts at 50% and grows 10% per stack", () => {
    const s = newGame();
    const t = forceTower(s, TowerType.Normal, 0, 0);
    for (let i = 0; i < 5; i++) pick(s, RewardType.FrostAction);
    expect(t.frostSlowPercent).toBeCloseTo(0.6);
    expect(t.frostSlowDuration).toBe(1);
    pick(s, RewardType.PiercingShot);
    expect(t.piercingEnabled).toBe(true);
    expect(t.piercingDamageRatio).toBeCloseTo(0.5);
    pick(s, RewardType.PiercingShot);
    expect(t.piercingDamageRatio).toBeCloseTo(0.6);
  });
  it("HealCore effects and Core Shield", () => {
    const s = newGame();
    s.life = 4;
    pick(s, RewardType.HealCore, 3);
    expect(s.life).toBe(7);
    s.life = 9;
    pick(s, RewardType.HealCore, 2);
    expect(s.life).toBe(10); // clamped to max
    pick(s, RewardType.HealCore, -1);
    expect(s.initialLife).toBe(11);
    expect(s.life).toBe(11);
    pick(s, RewardType.CoreShield);
    expect(s.coreShieldActive).toBe(true);
    expect(s.rewardCounts[RewardType.CoreShield]).toBe(1);
  });
  it("pickReward is rejected outside the Reward phase / with a bad index", () => {
    const s = newGame();
    expect(applyCommand(s, { type: "pickReward", index: 0 }, 0).ok).toBe(false);
    toReward(s);
    expect(applyCommand(s, { type: "pickReward", index: 9 }, 0).ok).toBe(false);
    expect(s.phase).toBe(GamePhase.Reward);
  });
});

describe("operator abilities", () => {
  const defense = (s: GameState) => {
    s.phase = GamePhase.Defense;
    s.spawner = { active: true, remaining: 0, timer: 9999, wave: 1 }; // keep the wave open
  };
  it("Overcharge doubles fire rate for 5 s, needs a tower under the cursor, cooldown 25 s", () => {
    const s = createGame({ seed: 1, config: { abilitiesEnabled: true } });
    const t = forceTower(s, TowerType.Normal, 0, 0);
    expect(applyCommand(s, { type: "useAbility", slot: 0, position: { x: 0.5, y: 0.5 } }, 0).ok).toBe(false); // Setup phase
    defense(s);
    expect(reason(applyCommand(s, { type: "useAbility", slot: 0, position: { x: 9, y: 9 } }, 0))).toBe("Overcharge: no tower under cursor");
    expect(getCooldownRemaining(s, 0, 0)).toBe(0);
    expect(applyCommand(s, { type: "useAbility", slot: 0, position: { x: 0.7, y: 0.6 } }, 0).ok).toBe(true);
    expect(t.fireRate).toBeCloseTo(2);
    expect(getCooldownRemaining(s, 0, 0)).toBe(25);
    expect(reason(applyCommand(s, { type: "useAbility", slot: 0, position: { x: 0.5, y: 0.5 } }, 0))).toBe("OVERCHARGE is on cooldown (25s)");
    runSteps(s, 5 * 60 + 2);
    expect(t.fireRate).toBeCloseTo(1); // effect ended
    expect(getCooldownRemaining(s, 0, 0)).toBeCloseTo(25 - (5 * 60 + 2) * FIXED_DT, 3);
    runSteps(s, 20 * 60);
    expect(getCooldownRemaining(s, 0, 0)).toBe(0);
    expect(applyCommand(s, { type: "useAbility", slot: 0, position: { x: 0.5, y: 0.5 } }, 0).ok).toBe(true);
  });
  it("Field Repair heals 30% max HP uncapped within 3, skipping Outposts and distant towers", () => {
    const s = createGame({ seed: 1, config: { abilitiesEnabled: true } });
    const a = forceTower(s, TowerType.Tank, 0, 0);
    const far = forceTower(s, TowerType.Tank, 10, 0);
    const o = forceTower(s, TowerType.Barricade, 1, -1);
    a.currentHp = 1;
    far.currentHp = 1;
    o.currentHp = 1;
    defense(s);
    expect(applyCommand(s, { type: "useAbility", slot: 1, position: { x: 0.5, y: 0.5 } }, 0).ok).toBe(true);
    expect(a.currentHp).toBeCloseTo(1 + 9);
    expect(far.currentHp).toBe(1);
    expect(o.currentHp).toBe(1);
    expect(getCooldownRemaining(s, 0, 1)).toBe(30);
  });
  it("Freeze Zone / Taunt Beacon (set via loadout in Setup) affect enemies in radius only", () => {
    const s = createGame({ seed: 1, config: { abilitiesEnabled: true } });
    expect(applyCommand(s, { type: "setLoadout", slot1: OperatorAbilityType.FreezeZone, slot2: OperatorAbilityType.TauntBeacon }, 0).ok).toBe(true);
    const mk = (x: number) => {
      const e = spawnEnemy(s, EnemyKind.Normal, SPAWNER_POSITIONS[2], 1);
      e.pos = { x, y: 0.5 };
      return e;
    };
    const near = mk(5.5);
    const far = mk(10.5);
    defense(s);
    expect(applyCommand(s, { type: "setLoadout", slot1: 0, slot2: 1 }, 0).ok).toBe(false);
    expect(applyCommand(s, { type: "useAbility", slot: 0, position: { x: 5.5, y: 0.5 } }, 0).ok).toBe(true);
    expect(near.slowMultiplier).toBeCloseTo(0.5);
    expect(far.slowMultiplier).toBe(1);
    expect(getCooldownRemaining(s, 0, 0)).toBe(35);
    expect(applyCommand(s, { type: "useAbility", slot: 1, position: { x: 5.5, y: 0.5 } }, 0).ok).toBe(true);
    expect(near.tauntTimer).toBe(5);
    expect(far.tauntTimer).toBe(0);
    runSteps(s, 60 * 6);
    expect(near.tauntTimer).toBe(0);
  });
  it("can be disabled via config (Unity-faithful single player)", () => {
    const s = createGame({ seed: 1, config: { abilitiesEnabled: false } });
    s.phase = GamePhase.Defense;
    expect(applyCommand(s, { type: "useAbility", slot: 0, position: { x: 0, y: 0 } }, 0).ok).toBe(false);
  });
});

describe("save / load", () => {
  function playToWave3(seed: number): GameState {
    const s = newGame(seed);
    place(s, TowerType.Normal, 12, 0); // before any Outpost -> requiresSupply=false (anti-softlock exemption)
    place(s, TowerType.Barricade, 0, 0);
    place(s, TowerType.Normal, 2, -1);
    for (let w = 0; w < 2; w++) {
      s.towers.forEach((t) => (t.damage = 50)); // make the waves trivial
      applyCommand(s, { type: "startWave" }, 0);
      let guard = 0;
      while (s.phase === GamePhase.Defense && guard++ < 60 * 300) step(s);
      if (s.phase !== GamePhase.Reward) break;
      applyCommand(s, { type: "pickReward", index: 0 }, 0);
    }
    return s;
  }
  it("round-trips through JSON: captured data is identical after restore and play continues identically", () => {
    const s = playToWave3(31);
    expect(s.phase).toBe(GamePhase.Setup);
    expect(s.wave).toBe(3);
    const data = captureSave(s, "2026-12-07T00:00:00.000Z")!;
    const parsed = parseSave(serializeSave(data))!;
    expect(parsed).toEqual(data);
    expect(s.towers.some((t) => !t.requiresSupply)).toBe(true);
    expect(s.towers.some((t) => t.requiresSupply)).toBe(true);
    const r = restoreSave(parsed, { seed: 1 });
    // Outposts are restored first, so compare the tower list independent of order
    const byCell = (d: NonNullable<ReturnType<typeof captureSave>>) => ({
      ...d,
      towers: [...d.towers].sort((a, b) => a.cellX - b.cellX || a.cellY - b.cellY),
    });
    expect(byCell(captureSave(r, "2026-12-07T00:00:00.000Z")!)).toEqual(byCell(data));
    expect(r.wave).toBe(s.wave);
    expect(r.cost).toBe(s.cost);
    expect(r.life).toBe(s.life);
    const tv = (g: GameState) =>
      g.towers
        .map((t) => ({ k: [t.type, t.cell.x, t.cell.y, t.currentHp, t.placedWave, t.requiresSupply, t.outpostNumber], x: t.cell.x, y: t.cell.y }))
        .sort((a, b) => a.x - b.x || a.y - b.y)
        .map((o) => o.k);
    expect(tv(r)).toEqual(tv(s));
    expect(JSON.stringify(r.map)).toBe(JSON.stringify(s.map));
    expect(r.rewardCounts).toEqual(s.rewardCounts);
    expect(r.placedCounts).toEqual(s.placedCounts);
    expect(r.rng).toBe(s.rng);
    applyCommand(s, { type: "startWave" }, 0);
    applyCommand(r, { type: "startWave" }, 0);
    runSteps(s, 600);
    runSteps(r, 600);
    const view = (g: GameState) => g.enemies.map((e) => [e.kind, e.pos.x, e.pos.y, e.hp]);
    expect(view(r)).toEqual(view(s)); // ids differ (not saved); behaviour must not
  });
  it("is only available in Setup and rejects garbage / wrong versions", () => {
    const s = newGame();
    s.phase = GamePhase.Defense;
    expect(captureSave(s)).toBeNull();
    expect(parseSave("not json")).toBeNull();
    expect(parseSave("{}")).toBeNull();
    expect(parseSave(JSON.stringify({ saveVersion: 99 }))).toBeNull();
    s.phase = GamePhase.Setup;
    const data = captureSave(s)!;
    expect(parseSave(JSON.stringify({ ...data, saveVersion: 2 }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...data, life: "x" }))).toBeNull();
  });
});

describe("deterministic smoke simulation", () => {
  // fixed layout, tried in order each Setup; rejected placements are simply skipped
  const LAYOUT: [TowerType, number, number][] = [
    [TowerType.Barricade, 8, 0],
    [TowerType.Tank, 10, -1],
    [TowerType.Normal, 10, 0],
    [TowerType.Normal, 12, -1],
    [TowerType.Normal, 12, 0],
    [TowerType.Tank, 14, -1],
    [TowerType.Healer, 11, 1],
    [TowerType.Frost, 9, -2],
    [TowerType.Splash, 13, 1],
    [TowerType.Normal, 8, -1],
    [TowerType.Normal, 14, 1],
    [TowerType.Barricade, 6, 0],
    [TowerType.Normal, 6, -1],
  ];
  function simulate(seed: number, waves: number) {
    const s = newGame(seed);
    const log: string[] = [];
    let steps = 0;
    for (let w = 0; w < waves && s.phase !== GamePhase.GameOver; w++) {
      for (const [type, x, y] of LAYOUT) {
        if (s.cost <= 0 && type !== TowerType.Barricade) continue;
        applyCommand(s, { type: "placeTower", towerType: type, cell: { x, y } }, 0);
      }
      expect(applyCommand(s, { type: "startWave" }, 0).ok).toBe(true);
      let guard = 0;
      while (s.phase === GamePhase.Defense && guard++ < 60 * 400) {
        step(s);
        steps++;
      }
      if (s.phase === GamePhase.Reward) {
        expect(applyCommand(s, { type: "pickReward", index: 0 }, 0).ok).toBe(true);
      }
      drainEvents(s);
      log.push(`wave${s.wave} life${s.life} towers${s.towers.length} cost${s.cost}`);
    }
    return { s, log, steps };
  }
  it("runs up to 8 waves without throwing, passes boss wave 5 and ends in a sane phase", () => {
    const { s, steps } = simulate(2026, 8);
    expect(steps).toBeGreaterThan(1000);
    expect([GamePhase.Setup, GamePhase.GameOver]).toContain(s.phase);
    expect(s.wave).toBeGreaterThanOrEqual(6); // seed 2026: clears the wave-5 boss, game over on wave 6
    expect(s.towers.every((t) => t.currentHp > 0 && t.currentHp <= t.maxHp + 1e-9)).toBe(true);
    expect(s.life).toBeLessThanOrEqual(s.initialLife);
    expect(s.bullets.every((b) => Number.isFinite(b.pos.x) && Number.isFinite(b.pos.y))).toBe(true);
  });
  it("two runs with the same seed are identical; a different seed diverges", () => {
    const a = simulate(777, 6);
    const b = simulate(777, 6);
    expect(JSON.stringify(a.s)).toBe(JSON.stringify(b.s));
    expect(a.log).toEqual(b.log);
    expect(a.steps).toBe(b.steps);
    const c = simulate(778, 6);
    expect(JSON.stringify(c.s) === JSON.stringify(a.s)).toBe(false);
  });
});
