import { describe, expect, it } from "vitest";
import { GamePhase, TowerType, captureSave, createGame, serializeSave } from "../src/core";
import { tryRestore, validateSave } from "../src/flow";
import { SAVE_KEY, SaveStore, type KeyValueStore } from "../src/ui/saveStorage";
import { cmdPlace, newGame } from "./helpers";

class MemStore implements KeyValueStore {
  map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v);
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

function setupSave() {
  const s = newGame(7);
  cmdPlace(s, TowerType.Barricade, 10, 0);
  cmdPlace(s, TowerType.Normal, 12, -1);
  return captureSave(s, "2026-12-08T00:00:00.000Z")!;
}

describe("SaveStore (localStorage wrapper)", () => {
  it("round-trips a save through the storage and reports hasSave", () => {
    const mem = new MemStore();
    const store = new SaveStore(mem);
    expect(store.hasSave()).toBe(false);
    expect(store.load()).toBeNull();
    const data = setupSave();
    expect(store.save(data)).toBe(true);
    expect(mem.map.has(SAVE_KEY)).toBe(true);
    expect(store.hasSave()).toBe(true);
    expect(store.load()).toEqual(data);
  });

  it("save(null) (not in the Setup phase) writes nothing", () => {
    const mem = new MemStore();
    const store = new SaveStore(mem);
    expect(store.save(null)).toBe(false);
    expect(mem.map.size).toBe(0);
  });

  it("corrupt JSON / foreign data / old version = no save, and the stored text is left alone", () => {
    for (const junk of ["{not json", "123", "null", "[]", JSON.stringify({ saveVersion: 99 }), JSON.stringify({ saveVersion: 1, currentWave: "x" })]) {
      const mem = new MemStore();
      mem.setItem(SAVE_KEY, junk);
      const store = new SaveStore(mem);
      expect(store.hasSave()).toBe(false);
      expect(store.load()).toBeNull();
      expect(mem.getItem(SAVE_KEY)).toBe(junk);
    }
  });

  it("delete removes the save", () => {
    const mem = new MemStore();
    const store = new SaveStore(mem);
    store.save(setupSave());
    store.delete();
    expect(store.hasSave()).toBe(false);
  });

  it("a throwing storage (quota, blocked, SecurityError) never throws out of the wrapper", () => {
    const bad: KeyValueStore = {
      getItem() {
        throw new Error("denied");
      },
      setItem() {
        throw new Error("quota");
      },
      removeItem() {
        throw new Error("denied");
      },
    };
    const store = new SaveStore(bad);
    expect(store.hasSave()).toBe(false);
    expect(store.save(setupSave())).toBe(false);
    expect(() => store.delete()).not.toThrow();
  });

  it("no storage at all (null) behaves as an empty, read-only store", () => {
    const store = new SaveStore(null);
    expect(store.hasSave()).toBe(false);
    expect(store.save(setupSave())).toBe(false);
    expect(() => store.delete()).not.toThrow();
  });
});

describe("restoring a stored save", () => {
  it("restores the saved board", () => {
    const data = setupSave();
    const restored = tryRestore(data, 1)!;
    expect(restored).not.toBeNull();
    expect(restored.phase).toBe(GamePhase.Setup);
    expect(restored.towers.length).toBe(2);
    expect(restored.cost).toBe(data.cost);
  });

  it("structurally broken saves that pass parseSave are rejected instead of throwing", () => {
    const base = JSON.parse(serializeSave(setupSave()));
    const cases: Record<string, (d: any) => void> = {
      "tower with null cell": (d) => (d.towers[0].cellX = null),
      "tower outside the field": (d) => (d.towers[0].cellX = 500),
      "unknown tower type": (d) => (d.towers[0].type = 99),
      "wave 0": (d) => (d.currentWave = 0),
      "fractional wave": (d) => (d.currentWave = 1.5),
      "zero life": (d) => (d.life = 0),
      "reward entry null": (d) => (d.rewardCounts[0] = null),
      "tower entry null": (d) => (d.towers[0] = null),
    };
    for (const [name, mutate] of Object.entries(cases)) {
      const d = structuredClone(base);
      mutate(d);
      const json = JSON.stringify(d);
      const mem = new MemStore();
      mem.setItem(SAVE_KEY, json);
      const loaded = new SaveStore(mem).load();
      // either parseSave already refuses it, or tryRestore must
      if (loaded) {
        expect(validateSave(loaded), name).not.toBeNull();
        expect(tryRestore(loaded, 1), name).toBeNull();
      }
    }
  });

  it("createGame is a valid restore target for its own capture at wave 1", () => {
    const g = createGame({ seed: 3 });
    expect(tryRestore(captureSave(g, "")!, 3)).not.toBeNull();
  });
});
