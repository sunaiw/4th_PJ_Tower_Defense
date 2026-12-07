// CO-OP rules in the core (P6): ownership, supply, costs, Union Power, Transfer, rewards, abilities, Siege Marker, spawn tables.
import { describe, expect, it } from "vitest";
import {
  FIXED_DT,
  applyCommand,
  createGame,
  drainEvents,
  enterSetup,
  expandMap,
  finishRewardPhase,
  hasWallTile,
  runSteps,
  showRewardSelection,
  step,
  type Command,
  type GameEvent,
  type GameState,
} from "../src/core";
import { getMaxPersonalCostForWave, getMaxUnionPowerForWave } from "../src/core/coop";
import { spawnEnemy } from "../src/core/enemies";
import { setTowerOccupant } from "../src/core/map";
import { recalculateSupplyNetwork } from "../src/core/supply";
import { createTower, damageTower } from "../src/core/towers";
import { SPAWNER_POSITIONS, TOWER_STATS } from "../src/core/data";
import { EnemyKind, GamePhase, OperatorAbilityType, RewardType, TowerType } from "../src/core/types";

const coop = (seed = 1, loadouts?: OperatorAbilityType[][]): GameState => createGame({ seed, coop: true, loadouts });
const cmd = (s: GameState, c: Command, p: number) => applyCommand(s, c, p);
const placeAs = (s: GameState, p: number, type: TowerType, x: number, y: number) =>
  cmd(s, { type: "placeTower", towerType: type, cell: { x, y } }, p);

/** Adds a tower bypassing cost / placement rules. */
function force(s: GameState, owner: number, type: TowerType, x: number, y: number) {
  const t = createTower(s, type, { x, y }, owner);
  setTowerOccupant(s.map, { x, y }, true);
  recalculateSupplyNetwork(s);
  return t;
}
const events = (s: GameState): GameEvent[] => drainEvents(s);
const toDefense = (s: GameState): void => {
  s.phase = GamePhase.Defense;
  s.spawner = { active: true, remaining: 0, timer: 9999, wave: s.wave }; // keep the wave open
};

describe("coop: game creation and cost layers", () => {
  it("creates two players, abilities on, Personal 3 each and no Union Power in wave 1", () => {
    const s = coop();
    expect(s.isCoop).toBe(true);
    expect(s.players.map((p) => p.id)).toEqual([0, 1]);
    expect(s.config.abilitiesEnabled).toBe(true);
    expect(s.coop.personalCost).toEqual([3, 3]);
    expect(s.coop.unionPower).toBe(0);
    expect(s.coop.transferRemaining).toBe(3);
  });

  it("matches the spec table for Personal / Union Power by wave", () => {
    const rows: [number, number, number][] = [
      [1, 3, 0], [2, 3, 0], [3, 4, 4], [5, 4, 4], [6, 4, 5], [8, 4, 5], [9, 5, 6], [11, 5, 6], [12, 5, 7], [20, 5, 7],
    ];
    for (const [w, p, u] of rows) {
      expect(getMaxPersonalCostForWave(w)).toBe(p);
      expect(getMaxUnionPowerForWave(w)).toBe(u);
    }
  });

  it("Personal types spend only the requester's pool; the tower gets the requester as owner", () => {
    const s = coop();
    expect(placeAs(s, 1, TowerType.Normal, 0, 0).ok).toBe(true);
    expect(s.coop.personalCost).toEqual([3, 1]);
    expect(s.towers[0].ownerId).toBe(1);
    expect(placeAs(s, 1, TowerType.Normal, 2, 0).ok).toBe(false); // 1 left, needs 2
    expect(placeAs(s, 0, TowerType.Normal, 2, 0).ok).toBe(true);
    expect(s.coop.personalCost).toEqual([1, 1]);
  });

  it("per-player kill bonus uses only that player's kills (min(kills/10, 3)) on top of the Personal cap", () => {
    const s = coop();
    s.phase = GamePhase.Reward;
    s.killCounts = [3, 25];
    showRewardSelection(s);
    finishRewardPhase(s); // wave 2: cap 3
    expect(s.coop.personalCost).toEqual([3, 5]);
    expect(s.killCounts).toEqual([0, 0]);
  });

  it("an unknown player id is refused and single player has no coop state", () => {
    const s = coop();
    expect(cmd(s, { type: "startWave" }, 2).ok).toBe(false);
    const single = createGame({ seed: 1 });
    expect(single.coop.unionPending).toBeNull();
    expect(single.players).toHaveLength(1);
  });
});

describe("coop: ownership, Last Hit and permissions", () => {
  it("credits the kill to the owner of the tower whose bullet landed", () => {
    const s = coop();
    force(s, 1, TowerType.Normal, 0, 0);
    const e = spawnEnemy(s, EnemyKind.Normal, SPAWNER_POSITIONS[2], 1);
    e.pos = { x: 1.5, y: 0.5 };
    e.path = [];
    e.speed = 0;
    e.hp = 1;
    toDefense(s);
    runSteps(s, 120);
    expect(s.killCounts).toEqual([0, 1]);
    const kill = events(s).find((x) => x.type === "enemyKilled");
    expect(kill && kill.type === "enemyKilled" && kill.ownerId).toBe(1);
    expect(s.coop.damageDealt[1]).toBeGreaterThan(0);
    expect(s.coop.damageDealt[1]).toBeLessThanOrEqual(1.0001); // overkill is not counted
    expect(s.coop.damageDealt[0]).toBe(0);
  });

  it("cannot sell the partner's tower (toast), own tower refunds the Personal pool", () => {
    const s = coop();
    placeAs(s, 0, TowerType.Normal, 0, 0);
    const t = s.towers[0];
    events(s);
    const r = cmd(s, { type: "sellTower", towerId: t.id }, 1);
    expect(r).toEqual({ ok: false, reason: "Not your tower" });
    expect(events(s).some((e) => e.type === "toast" && e.message === "Not your tower" && e.ownerId === 1)).toBe(true);
    expect(s.coop.personalCost[0]).toBe(1);
    expect(cmd(s, { type: "sellTower", towerId: t.id }, 0).ok).toBe(true);
    expect(s.coop.personalCost[0]).toBe(3);
    expect(s.coop.personalCost[1]).toBe(3);
  });
});

describe("coop: Dual Supply Network", () => {
  it("runs one BFS per owner; a tower is supplied by the owner's own Outposts only as origin", () => {
    const s = coop();
    force(s, 0, TowerType.Barricade, 0, 0);
    const t = force(s, 0, TowerType.Normal, 2, 0);
    expect(s.supply.hops[0][t.id]).toBe(1);
    expect(s.supply.hops[1][t.id]).toBeUndefined();
  });

  it("Relay Extension: going through the partner's tower raises the hop limit from 2 to 3", () => {
    const s = coop();
    force(s, 0, TowerType.Barricade, 0, 0);
    force(s, 0, TowerType.Normal, 2, 0);
    const ally = force(s, 1, TowerType.Normal, 4, 0);
    const far = force(s, 0, TowerType.Normal, 6, 0);
    expect(s.supply.hops[0][ally.id]).toBe(2);
    expect(s.supply.hops[0][far.id]).toBe(3); // would be unreachable (limit 2) without the ally relay
    expect(far.requiresSupply).toBe(true);
    // without the relay tower the far tower drops out of owner 0's network
    const s2 = coop();
    force(s2, 0, TowerType.Barricade, 0, 0);
    force(s2, 0, TowerType.Normal, 2, 0);
    force(s2, 0, TowerType.Normal, 4, 0);
    const far2 = force(s2, 0, TowerType.Normal, 6, 0);
    expect(s2.supply.hops[0][far2.id]).toBeUndefined();
  });

  it("placement checks only the requester's own network, but the partner's towers relay", () => {
    const s = coop();
    force(s, 0, TowerType.Barricade, 0, 0);
    force(s, 1, TowerType.Barricade, 12, 0);
    // owner 1 cannot use owner 0's Outpost at x=0
    expect(placeAs(s, 1, TowerType.Normal, 2, 0).ok).toBe(false);
    expect(placeAs(s, 1, TowerType.Normal, 10, 0).ok).toBe(true);
    // a tower next to the partner's tower is allowed when it is relayable in the requester's own network
    force(s, 0, TowerType.Normal, 2, 0);
    force(s, 1, TowerType.Normal, 4, 0);
    expect(placeAs(s, 0, TowerType.Normal, 6, 0).ok).toBe(true);
  });

  it("Interlink: supplied by both networks -> fireRate x1.2; Outposts never; breaking it restores the rate", () => {
    const s = coop();
    const o0 = force(s, 0, TowerType.Barricade, 0, 0);
    const o1 = force(s, 1, TowerType.Barricade, 4, 0);
    const t = force(s, 0, TowerType.Normal, 2, 0);
    expect(t.interlinked).toBe(true);
    expect(t.fireRate).toBeCloseTo(TOWER_STATS[TowerType.Normal].fireRate * 1.2);
    expect(o0.interlinked).toBe(false);
    expect(o1.interlinked).toBe(false);
    damageTower(s, o1, 99999); // partner's Outpost destroyed
    expect(t.interlinked).toBe(false);
    expect(t.fireRate).toBeCloseTo(TOWER_STATS[TowerType.Normal].fireRate);
  });

  it("Interlink offline resistance: losing one network keeps the tower Online", () => {
    const s = coop();
    force(s, 0, TowerType.Barricade, 0, 0);
    const o1 = force(s, 1, TowerType.Barricade, 4, 0);
    const t = force(s, 0, TowerType.Normal, 2, 0);
    damageTower(s, o1, 99999);
    runSteps(s, 60 * 8);
    expect(t.isOffline).toBe(false);
  });

  it("Offline grace is 5 s in CO-OP (3 s in single player)", () => {
    const s = coop();
    const o = force(s, 0, TowerType.Barricade, 0, 0);
    const t = force(s, 0, TowerType.Normal, 2, 0);
    damageTower(s, o, 99999);
    runSteps(s, Math.round(4.9 / FIXED_DT));
    expect(t.isOffline).toBe(false);
    runSteps(s, Math.round(0.3 / FIXED_DT));
    expect(t.isOffline).toBe(true);
    const single = createGame({ seed: 1 });
    const o2 = createTower(single, TowerType.Barricade, { x: 0, y: 0 }, 0);
    const t2 = createTower(single, TowerType.Normal, { x: 2, y: 0 }, 0);
    single.towers.push();
    recalculateSupplyNetwork(single);
    damageTower(single, o2, 99999);
    runSteps(single, Math.round(3.2 / FIXED_DT));
    expect(t2.isOffline).toBe(true);
  });

  it("anti-softlock is per player: the partner's Outpost does not switch off my unsupplied towers", () => {
    const s = coop();
    const mine = force(s, 0, TowerType.Normal, 0, 0); // placed while owner 0 had no Outpost
    expect(mine.requiresSupply).toBe(false);
    force(s, 1, TowerType.Barricade, 8, 0);
    runSteps(s, 60 * 10);
    expect(mine.isOffline).toBe(false);
  });

  it("Rescue: an Outpost placed in Defense that reconnects the partner's cut-off towers counts once; Outpost down is announced", () => {
    const s = coop();
    const o1 = force(s, 1, TowerType.Barricade, 0, 0);
    const t = force(s, 1, TowerType.Normal, 2, 0);
    toDefense(s);
    events(s);
    damageTower(s, o1, 99999);
    const down = events(s).find((e) => e.type === "outpostDown");
    expect(down && down.type === "outpostDown" && down.ownerId).toBe(1);
    expect(s.supply.hops[1][t.id]).toBeUndefined();
    expect(placeAs(s, 0, TowerType.Barricade, 4, 0).ok).toBe(true);
    expect(s.coop.rescues).toEqual([1, 0]);
    expect(s.supply.hops[0][t.id]).toBe(1);
    expect(t.interlinked).toBe(false);
    // an Outpost that helps nobody is not a rescue
    expect(placeAs(s, 0, TowerType.Barricade, 12, 0).ok).toBe(true);
    expect(s.coop.rescues).toEqual([1, 0]);
  });

  it("aggregates Offline notices per owner into one event after the 0.5 s window", () => {
    const s = coop();
    const o = force(s, 0, TowerType.Barricade, 0, 0);
    force(s, 0, TowerType.Normal, 2, 0);
    force(s, 0, TowerType.Tank, 2, -1);
    damageTower(s, o, 99999);
    runSteps(s, Math.round(6 / FIXED_DT));
    const ev = events(s).filter((e) => e.type === "towersOffline");
    expect(ev).toHaveLength(1);
    expect(ev[0]).toEqual({ type: "towersOffline", ownerId: 0, count: 2 });
  });
});

describe("coop: Union Power approval flow and Transfer", () => {
  const atWave3 = (): GameState => {
    const s = coop();
    s.wave = 3;
    enterSetup(s, false);
    events(s);
    return s;
  };

  it("Healer needs the partner's approval; Union Power is spent only on approval", () => {
    const s = atWave3();
    expect(s.coop.unionPower).toBe(4);
    expect(placeAs(s, 0, TowerType.Healer, 0, 0).ok).toBe(true);
    expect(s.coop.unionPending?.requesterId).toBe(0);
    expect(s.towers).toHaveLength(0); // pending does not occupy the board
    expect(s.coop.unionPower).toBe(4);
    expect(cmd(s, { type: "respondUnion", approve: true }, 0)).toEqual({ ok: false, reason: "You cannot approve your own request" });
    expect(cmd(s, { type: "respondUnion", approve: true }, 1).ok).toBe(true);
    expect(s.towers).toHaveLength(1);
    expect(s.towers[0].ownerId).toBe(0);
    expect(s.towers[0].type).toBe(TowerType.Healer);
    expect(s.coop.unionPower).toBe(0);
    expect(s.coop.unionPending).toBeNull();
  });

  it("blocks other placements while pending; deny and a 10 s timeout cancel without spending", () => {
    const s = atWave3();
    placeAs(s, 1, TowerType.Healer, 0, 0);
    expect(cmd(s, { type: "placeTower", towerType: TowerType.Normal, cell: { x: 4, y: 0 } }, 0)).toEqual({
      ok: false,
      reason: "A union request is already pending",
    });
    expect(cmd(s, { type: "respondUnion", approve: false }, 0).ok).toBe(true); // anyone may deny
    expect(s.coop.unionPending).toBeNull();
    expect(s.coop.unionPower).toBe(4);
    placeAs(s, 1, TowerType.Healer, 0, 0);
    runSteps(s, Math.round(9.5 / FIXED_DT));
    expect(s.coop.unionPending).not.toBeNull();
    runSteps(s, Math.round(1 / FIXED_DT));
    expect(s.coop.unionPending).toBeNull();
    expect(s.towers).toHaveLength(0);
    expect(s.coop.unionPower).toBe(4);
  });

  it("is cancelled when Setup ends, and not available without enough Union Power (wave 1)", () => {
    const s = atWave3();
    placeAs(s, 0, TowerType.Healer, 0, 0);
    cmd(s, { type: "startWave" }, 0);
    expect(s.coop.unionPending).toBeNull();
    const w1 = coop();
    w1.wave = 3; // Healer unlocked but union power is still 0 from the wave-1 refill
    expect(placeAs(w1, 0, TowerType.Healer, 0, 0)).toEqual({ ok: false, reason: "Not enough Union Power" });
  });

  it("re-validates at approval: a cell taken in the meantime cancels the request", () => {
    const s = atWave3();
    placeAs(s, 0, TowerType.Healer, 0, 0);
    force(s, 1, TowerType.Normal, 0, 0); // someone else's tower lands there
    const r = cmd(s, { type: "respondUnion", approve: true }, 1);
    expect(r.ok).toBe(false);
    expect(s.coop.unionPower).toBe(4);
    expect(s.coop.unionPending).toBeNull();
  });

  it("selling a Union-pool tower refunds the shared pool", () => {
    const s = atWave3();
    placeAs(s, 0, TowerType.Healer, 0, 0);
    cmd(s, { type: "respondUnion", approve: true }, 1);
    expect(cmd(s, { type: "sellTower", towerId: s.towers[0].id }, 0).ok).toBe(true);
    expect(s.coop.unionPower).toBe(4);
  });

  it("Transfer moves 1 Personal Cost, max 3 per wave, no clamp for the receiver, Setup only", () => {
    const s = coop();
    expect(cmd(s, { type: "transferCost" }, 0).ok).toBe(true);
    expect(s.coop.personalCost).toEqual([2, 4]); // 4 > cap 3
    expect(s.coop.transferRemaining).toBe(2);
    expect(cmd(s, { type: "transferCost" }, 0).ok).toBe(true);
    expect(cmd(s, { type: "transferCost" }, 0).ok).toBe(true);
    expect(cmd(s, { type: "transferCost" }, 0).ok).toBe(false); // no transfers left (and 0 cost)
    expect(s.coop.personalCost).toEqual([0, 6]);
    const t = coop();
    toDefense(t);
    expect(cmd(t, { type: "transferCost" }, 0).ok).toBe(false);
    const empty = coop();
    empty.coop.personalCost[0] = 0;
    expect(cmd(empty, { type: "transferCost" }, 0).ok).toBe(false);
  });
});

describe("coop: alternating reward pick and hover share", () => {
  const reward = (wave: number): GameState => {
    const s = coop();
    s.wave = wave;
    s.phase = GamePhase.Reward;
    showRewardSelection(s);
    events(s);
    return s;
  };

  it("odd wave -> player 0 picks, even wave -> player 1; the other gets a toast", () => {
    const s = reward(1);
    expect(cmd(s, { type: "pickReward", index: 0 }, 1)).toEqual({ ok: false, reason: "It's not your turn to pick" });
    expect(events(s).some((e) => e.type === "toast" && e.message === "It's not your turn to pick" && e.ownerId === 1)).toBe(true);
    expect(s.phase).toBe(GamePhase.Reward);
    expect(cmd(s, { type: "pickReward", index: 0 }, 0).ok).toBe(true);
    expect(s.wave).toBe(2);

    const s2 = reward(2);
    expect(cmd(s2, { type: "pickReward", index: 1 }, 0).ok).toBe(false);
    expect(cmd(s2, { type: "pickReward", index: 1 }, 1).ok).toBe(true);
    expect(s2.wave).toBe(3);
    expect(s2.rewardCounts.reduce((a, b) => a + b, 0)).toBe(1);
  });

  it("only the chooser's hover is shared and it resets after the pick", () => {
    const s = reward(2);
    expect(cmd(s, { type: "hoverReward", index: 2 }, 0).ok).toBe(false);
    expect(s.coop.rewardHover).toBe(-1);
    expect(cmd(s, { type: "hoverReward", index: 2 }, 1).ok).toBe(true);
    expect(s.coop.rewardHover).toBe(2);
    expect(cmd(s, { type: "hoverReward", index: 7 }, 1).ok).toBe(false);
    cmd(s, { type: "pickReward", index: 2 }, 1);
    expect(s.coop.rewardHover).toBe(-1);
  });

  it("rewards apply to every tower of both players (global)", () => {
    const s = reward(1);
    const a = force(s, 0, TowerType.Normal, 0, 0);
    const b = force(s, 1, TowerType.Normal, 2, 0);
    s.rewardOffer = { wave: 1, offers: [{ type: RewardType.IncreaseTowerDamage, title: "x", description: "", value: 0 }] };
    cmd(s, { type: "pickReward", index: 0 }, 0);
    expect(a.damage).toBeGreaterThan(TOWER_STATS[TowerType.Normal].damage);
    expect(b.damage).toBeCloseTo(a.damage);
  });
});

describe("coop: Operator Abilities and Sync Combo", () => {
  const OC = OperatorAbilityType.Overcharge;
  const FR = OperatorAbilityType.FieldRepair;
  const FZ = OperatorAbilityType.FreezeZone;
  const TB = OperatorAbilityType.TauntBeacon;
  const cast = (s: GameState, p: number, slot: number, x: number, y: number) =>
    cmd(s, { type: "useAbility", slot, position: { x, y } }, p);

  it("Shatter (Overcharge x Freeze Zone): extra damage to slowed enemies, credited to the second caster, CD -20%", () => {
    const s = coop(1, [[OC, FR], [FZ, TB]]);
    force(s, 0, TowerType.Normal, 0, 0);
    const e = spawnEnemy(s, EnemyKind.Normal, SPAWNER_POSITIONS[2], 1);
    e.pos = { x: 2.5, y: 0.5 };
    e.speed = 0;
    toDefense(s);
    const hp0 = e.hp;
    events(s);
    expect(cast(s, 0, 0, 0.5, 0.5).ok).toBe(true); // Overcharge the tower
    expect(s.coop.lastActivation?.ownerId).toBe(0);
    expect(cast(s, 1, 0, 2.5, 0.5).ok).toBe(true); // Freeze Zone within 3 and 2 s
    const ev = events(s);
    expect(ev.find((x) => x.type === "comboTriggered")).toMatchObject({ name: "Shatter" });
    expect(e.slowMultiplier).toBeCloseTo(0.5);
    expect(e.hp).toBeCloseTo(hp0 - 6 * 0.4);
    expect(e.lastDamageOwnerId).toBe(1);
    expect(s.abilities.cooldowns[1][0]).toBeCloseTo(35 * 0.8);
    expect(s.abilities.cooldowns[0][0]).toBeCloseTo(25 * 0.8);
    expect(s.coop.lastActivation).toBeNull();
  });

  it("no combo when too late (> 2 s), too far (> 3), or by the same player", () => {
    const s = coop(1, [[OC, FR], [OC, TB]]);
    const a = force(s, 0, TowerType.Normal, 0, 0);
    const b = force(s, 1, TowerType.Normal, 2, 0);
    toDefense(s);
    cast(s, 0, 0, 0.5, 0.5);
    runSteps(s, Math.round(2.2 / FIXED_DT));
    events(s);
    cast(s, 1, 0, 2.5, 0.5);
    expect(events(s).some((e) => e.type === "comboTriggered")).toBe(false);
    expect(s.abilities.cooldowns[1][0]).toBe(25);
    expect(a.overchargeTimer).toBeGreaterThan(0);
    expect(b.overchargeTimer).toBeGreaterThan(0);

    const far = coop(1, [[OC, FR], [OC, TB]]);
    force(far, 0, TowerType.Normal, 0, 0);
    force(far, 1, TowerType.Normal, 8, 0);
    toDefense(far);
    cast(far, 0, 0, 0.5, 0.5);
    cast(far, 1, 0, 8.5, 0.5);
    expect(events(far).some((e) => e.type === "comboTriggered")).toBe(false);

    const same = coop(1, [[OC, FR], [OC, TB]]);
    force(same, 0, TowerType.Normal, 0, 0);
    toDefense(same);
    cast(same, 0, 0, 0.5, 0.5);
    same.abilities.cooldowns[0][1] = 0;
    cast(same, 0, 1, 0.5, 0.5); // Field Repair by the same player
    expect(events(same).some((e) => e.type === "comboTriggered")).toBe(false);
  });

  it("Full Burst: Overcharge x Overcharge overcharges every tower within 3 of the second cast", () => {
    const s = coop(1, [[OC, FR], [OC, TB]]);
    force(s, 0, TowerType.Normal, 0, 0);
    force(s, 1, TowerType.Normal, 2, 0);
    const third = force(s, 1, TowerType.Tank, 3, -1);
    toDefense(s);
    cast(s, 0, 0, 0.5, 0.5);
    expect(third.overchargeTimer).toBe(0);
    cast(s, 1, 0, 2.5, 0.5);
    expect(events(s).find((e) => e.type === "comboTriggered")).toMatchObject({ name: "Full Burst" });
    expect(third.overchargeTimer).toBeGreaterThan(0);
  });

  it("Deep Freeze (70% for 8 s) and Full Restore (full heal, grace restarts)", () => {
    const s = coop(1, [[FZ, FR], [FZ, FR]]);
    const e = spawnEnemy(s, EnemyKind.Normal, SPAWNER_POSITIONS[2], 1);
    e.pos = { x: 5.5, y: 0.5 };
    e.speed = 0;
    toDefense(s);
    cast(s, 0, 0, 5.5, 0.5);
    cast(s, 1, 0, 6.5, 0.5);
    expect(e.slowMultiplier).toBeCloseTo(0.3);
    expect(e.slowTimer).toBe(8);

    const r = coop(1, [[FZ, FR], [FZ, FR]]);
    const o = force(r, 0, TowerType.Barricade, 0, 0);
    const t = force(r, 0, TowerType.Tank, 2, 0);
    toDefense(r);
    damageTower(r, o, 99999);
    runSteps(r, 120); // grace running (2 s)
    expect(t.offlineGraceTimer).toBeGreaterThan(0);
    t.currentHp = 1;
    cast(r, 0, 1, 2.5, 0.5);
    cast(r, 1, 1, 2.5, 0.5);
    expect(events(r).find((x) => x.type === "comboTriggered")).toMatchObject({ name: "Full Restore" });
    expect(t.currentHp).toBeCloseTo(t.maxHp);
    expect(t.offlineGraceTimer).toBe(-1); // restarts from the full 5 s on the next update
  });

  it("Reinforce (Field Repair x Overcharge): armor +20 for 8 s on towers in range", () => {
    const s = coop(1, [[OC, FR], [FR, TB]]);
    const t = force(s, 0, TowerType.Tank, 0, 0);
    const base = t.armor;
    toDefense(s);
    cast(s, 0, 0, 0.5, 0.5); // Overcharge
    cast(s, 1, 0, 1.5, 0.5); // Field Repair
    expect(events(s).find((e) => e.type === "comboTriggered")).toMatchObject({ name: "Reinforce" });
    expect(t.armor).toBe(base + 20);
    runSteps(s, Math.round(8.2 / FIXED_DT));
    expect(t.armor).toBe(base);
  });

  it("Focus Fire (Taunt Beacon x Freeze Zone): the other effect again at x1.5 range", () => {
    const s = coop(1, [[TB, FR], [FZ, OC]]);
    const near = spawnEnemy(s, EnemyKind.Normal, SPAWNER_POSITIONS[2], 1);
    near.pos = { x: 5.5, y: 0.5 };
    const edge = spawnEnemy(s, EnemyKind.Normal, SPAWNER_POSITIONS[2], 1);
    edge.pos = { x: 5.5 + 4, y: 0.5 }; // 4 from the Freeze Zone: outside 3, inside 4.5
    toDefense(s);
    cast(s, 0, 0, 5.5, 0.5);
    cast(s, 1, 0, 5.5, 0.5);
    expect(events(s).find((e) => e.type === "comboTriggered")).toMatchObject({ name: "Focus Fire" });
    expect(near.slowMultiplier).toBeCloseTo(0.5);
    expect(edge.slowMultiplier).toBeCloseTo(0.5);
  });

  it("is refused outside Defense and when disabled", () => {
    const s = coop();
    expect(cast(s, 0, 0, 0, 0).ok).toBe(false);
    const single = createGame({ seed: 1 });
    single.phase = GamePhase.Defense;
    expect(cast(single, 0, 0, 0, 0).ok).toBe(false);
  });
});

describe("coop: spawner tables, Siege Marker and the wall table", () => {
  const countSpawns = (s: GameState, waveNo: number, n: number): Record<string, number> => {
    s.life = s.initialLife = 1e9;
    s.phase = GamePhase.Defense;
    s.wave = waveNo;
    s.spawner = { active: true, remaining: n, timer: 0, wave: waveNo };
    const c: Record<string, number> = {};
    for (let i = 0; i < 60 * 1000 && s.spawner.active; i++) {
      step(s);
      for (const e of drainEvents(s)) if (e.type === "enemySpawned") c[e.kind] = (c[e.kind] ?? 0) + 1;
    }
    return c;
  };

  it("CO-OP spawn interval is 0.7 s (single player 1.0 s)", () => {
    const s = coop();
    s.phase = GamePhase.Defense;
    s.spawner = { active: true, remaining: 10, timer: 0, wave: 1 };
    runSteps(s, 42);
    expect(s.enemies.length).toBe(2);
    const single = createGame({ seed: 1 });
    single.phase = GamePhase.Defense;
    single.spawner = { active: true, remaining: 10, timer: 0, wave: 1 };
    runSteps(single, 42);
    expect(single.enemies.length).toBe(1);
  });

  it("Siege Marker only spawns in CO-OP from wave 6, together with the 12% Buster rate", () => {
    const c = countSpawns(coop(7), 6, 600);
    expect(c.SiegeMarker).toBeGreaterThan(10);
    expect(c.SiegeMarker).toBeLessThan(70);
    expect(c.BarricadeBuster).toBeGreaterThan(40);
    const early = countSpawns(coop(7), 5, 100); // wave 5 is a boss wave; use a non-boss wave below the unlock
    expect(early.SiegeMarker ?? 0).toBe(0);
    const w4 = countSpawns(coop(7), 4, 300);
    expect(w4.SiegeMarker ?? 0).toBe(0);
    const single = countSpawns(createGame({ seed: 7 }), 6, 300);
    expect(single.SiegeMarker ?? 0).toBe(0);
  });

  it("marks a random Outpost, announces it, heads for it and re-targets the core once the mark is gone", () => {
    const s = coop();
    const o = force(s, 1, TowerType.Barricade, 6, 0);
    o.outpostNumber = 1;
    events(s);
    const e = spawnEnemy(s, EnemyKind.SiegeMarker, SPAWNER_POSITIONS[2], 6);
    expect(e.markedOutpostId).toBe(o.id);
    expect(events(s).find((x) => x.type === "siegeInbound")).toMatchObject({ ownerId: 1, outpostNumber: 1 });
    const last = e.path[e.path.length - 1];
    expect(last).toEqual({ x: 6.5, y: 0.5 });
    expect(e.maxHp).toBeCloseTo(12 * Math.pow(1.13, 5));
    expect(e.speed).toBe(1.2);

    toDefense(s);
    damageTower(s, o, 99999); // the Outpost is destroyed by someone else
    step(s);
    expect(e.siegeTargetLost).toBe(true);
    const end = e.path[e.path.length - 1];
    expect(end.x).toBeGreaterThan(16);
    // never hurts the core while still marked and standing at the Outpost cell
    const s2 = coop();
    const o2 = force(s2, 0, TowerType.Barricade, -10, 0);
    const m = spawnEnemy(s2, EnemyKind.SiegeMarker, SPAWNER_POSITIONS[2], 6);
    toDefense(s2);
    runSteps(s2, 60 * 30);
    expect(s2.life).toBe(s2.initialLife);
    expect(m.dead).toBe(false);
    expect(o2.currentHp).toBeLessThan(o2.maxHp); // it attacked the marked Outpost (4 damage x scale)
  });

  it("without any Outpost a Siege Marker is unmarked and goes for the core", () => {
    const s = coop();
    const m = spawnEnemy(s, EnemyKind.SiegeMarker, SPAWNER_POSITIONS[2], 6);
    expect(m.markedOutpostId).toBeNull();
    expect(m.path[m.path.length - 1].x).toBeGreaterThan(16);
  });

  it("uses the CO-OP wall table: clearing wave 3 opens up to y=4 (single player does not)", () => {
    const s = coop();
    expandMap(s, 3);
    expect(hasWallTile(s.map, { x: -16, y: 4 })).toBe(false);
    const single = createGame({ seed: 1 });
    expandMap(single, 3);
    expect(hasWallTile(single.map, { x: -16, y: 4 })).toBe(true);
  });
});
