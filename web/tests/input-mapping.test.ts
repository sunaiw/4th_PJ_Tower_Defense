import { describe, expect, it } from "vitest";
import { GamePhase, REWARD_SHORT_NAMES, RewardType, TOWER_DEFINITIONS, TowerType } from "../src/core";
import { cardTypeAt, findTowerAtCell, isCardAvailable, resolveKey, resolveLeftClick, resolveRightClick } from "../src/input/mapping";
import { getPlacementPreview, previewRange } from "../src/input/preview";
import { Session } from "../src/session";
import { cardLabel, formatSpeed } from "../src/ui/hud";
import { newGame, place } from "./helpers";

describe("input -> command mapping", () => {
  it("left click with a card selected issues placeTower", () => {
    const s = newGame();
    const a = resolveLeftClick(s, TowerType.Tank, { x: 3, y: -1 });
    expect(a).toEqual({ kind: "command", cmd: { type: "placeTower", towerType: TowerType.Tank, cell: { x: 3, y: -1 } } });
  });

  it("left click off the field does nothing", () => {
    expect(resolveLeftClick(newGame(), TowerType.Normal, null)).toEqual({ kind: "none" });
  });

  it("left click on a tower with no card toggles its range during Setup only", () => {
    const s = newGame();
    const t = place(s, TowerType.Normal, 3, -1);
    expect(resolveLeftClick(s, null, { x: 3, y: -1 })).toEqual({ kind: "toggleRange", towerId: t.id });
    s.phase = GamePhase.Defense;
    expect(resolveLeftClick(s, null, { x: 3, y: -1 })).toEqual({ kind: "none" });
    expect(resolveLeftClick(s, null, { x: 4, y: -1 })).toEqual({ kind: "none" });
  });

  it("right click on a tower sells it; on empty ground it deselects the card", () => {
    const s = newGame();
    const t = place(s, TowerType.Normal, 3, -1);
    expect(resolveRightClick(s, TowerType.Normal, { x: 3, y: -1 })).toEqual({ kind: "command", cmd: { type: "sellTower", towerId: t.id } });
    expect(resolveRightClick(s, TowerType.Normal, { x: 5, y: -1 })).toEqual({ kind: "select", towerType: null });
    expect(resolveRightClick(s, null, { x: 5, y: -1 })).toEqual({ kind: "none" });
    expect(findTowerAtCell(s, { x: 3, y: -1 })?.id).toBe(t.id);
  });

  it("keys: 1-6 cards, Esc, Space only in Setup, P, F; Reward phase digits pick rewards", () => {
    expect(resolveKey("1", GamePhase.Setup)).toEqual({ kind: "selectCard", index: 0 });
    expect(resolveKey("6", GamePhase.Defense)).toEqual({ kind: "selectCard", index: 5 });
    expect(resolveKey("7", GamePhase.Setup)).toBeNull();
    expect(resolveKey("Escape", GamePhase.Setup)).toEqual({ kind: "deselect" });
    expect(resolveKey(" ", GamePhase.Setup)).toEqual({ kind: "startWave" });
    expect(resolveKey(" ", GamePhase.Defense)).toBeNull();
    expect(resolveKey("p", GamePhase.Defense)).toEqual({ kind: "togglePause" });
    expect(resolveKey("F", GamePhase.Setup)).toEqual({ kind: "cycleSpeed" });
    expect(resolveKey("2", GamePhase.Reward)).toEqual({ kind: "pickReward", index: 1 });
    expect(resolveKey("x", GamePhase.Setup)).toBeNull();
  });

  it("card availability follows unlock wave, phase and the Outpost per-setup limit", () => {
    const s = newGame();
    expect(isCardAvailable(s, TowerType.Normal)).toBe(true);
    expect(isCardAvailable(s, TowerType.Healer)).toBe(false); // unlocks at wave 3
    s.wave = 3;
    expect(isCardAvailable(s, TowerType.Healer)).toBe(true);
    s.phase = GamePhase.Defense;
    expect(isCardAvailable(s, TowerType.Normal)).toBe(false); // Defense: Outpost only
    expect(isCardAvailable(s, TowerType.Barricade)).toBe(true);
    s.phase = GamePhase.Setup;
    for (let i = 0; i < 3; i++) place(s, TowerType.Barricade, 2 + i * 3, 0);
    expect(isCardAvailable(s, TowerType.Barricade)).toBe(false);
    s.phase = GamePhase.Reward;
    expect(isCardAvailable(s, TowerType.Normal)).toBe(false);
  });

  it("cardTypeAt uses HUD card order and respects availability", () => {
    const s = newGame();
    expect(TOWER_DEFINITIONS.map((d) => d.type)).toEqual([0, 3, 1, 4, 5, 2]);
    expect(cardTypeAt(s, 0)).toBe(TowerType.Normal);
    expect(cardTypeAt(s, 1)).toBe(TowerType.Tank);
    expect(cardTypeAt(s, 2)).toBeNull(); // Healer locked at wave 1
    expect(cardTypeAt(s, 9)).toBeNull();
  });
});

describe("placement preview", () => {
  it("valid in the corridor, invalid in the forest or when unaffordable", () => {
    const s = newGame();
    expect(getPlacementPreview(s, TowerType.Normal, { x: 3, y: -1 }, 0).valid).toBe(true);
    const forest = getPlacementPreview(s, TowerType.Normal, { x: 3, y: 5 }, 0);
    expect(forest.valid).toBe(false);
    expect(forest.reason).toBe("Cannot place here");
    s.cost = 1;
    const poor = getPlacementPreview(s, TowerType.Normal, { x: 3, y: -1 }, 0);
    expect(poor.valid).toBe(false);
    expect(poor.affordable).toBe(false);
    expect(poor.reason).toBeNull();
  });

  it("range ring: Outpost 0.5, towers scale with Range UP rewards", () => {
    const s = newGame();
    expect(previewRange(s, TowerType.Barricade)).toBe(0.5);
    expect(previewRange(s, TowerType.Normal)).toBe(3);
    s.rewardCounts[RewardType.IncreaseTowerRange] = 2;
    expect(previewRange(s, TowerType.Normal)).toBeCloseTo(3.6);
  });
});

describe("HUD helpers", () => {
  it("card labels follow HUDManager.UpdateCardState", () => {
    const s = newGame();
    expect(cardLabel(s, TowerType.Normal)).toBe("Tower (Cost: 2)");
    expect(cardLabel(s, TowerType.Healer)).toBe("Healer (W3)");
    expect(cardLabel(s, TowerType.Barricade)).toBe("Outpost (3 Left)");
    s.placedCounts[TowerType.Barricade] = 3;
    expect(cardLabel(s, TowerType.Barricade)).toBe("Outpost (Max)");
  });

  it("speed formatting matches GameSpeedController.FormatSpeed", () => {
    expect([1, 1.2, 1.5, 2, 3].map(formatSpeed)).toEqual(["1", "1.2", "1.5", "2", "3"]);
  });

  it("reward chip names exist for the tracked rewards", () => {
    expect(REWARD_SHORT_NAMES[RewardType.IncreaseTowerDamage]).toBe("Damage UP");
  });
});

describe("Session command path", () => {
  it("a rejected command toasts the reason exactly once", () => {
    const sess = new Session(5);
    const toasts: string[] = [];
    sess.onEvent((e) => {
      if (e.type === "toast") toasts.push(e.message);
    });
    sess.state.cost = 0;
    const r = sess.dispatch({ type: "placeTower", towerType: TowerType.Normal, cell: { x: 3, y: -1 } });
    expect(r.ok).toBe(false);
    expect(toasts).toEqual(["Not enough cost to place this item!"]);
    toasts.length = 0;
    sess.dispatch({ type: "placeTower", towerType: TowerType.Normal, cell: { x: 3, y: 5 } }); // core emits its own toast
    expect(toasts).toEqual(["Cannot place here"]);
  });
});
