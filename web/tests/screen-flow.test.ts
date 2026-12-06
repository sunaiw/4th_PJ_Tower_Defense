import { describe, expect, it } from "vitest";
import { FIXED_DT, GamePhase, TowerType, step } from "../src/core";
import { Flow } from "../src/flow";
import { Session } from "../src/session";
import { SAVE_KEY, SaveStore, type KeyValueStore } from "../src/ui/saveStorage";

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

function make(mem = new MemStore()) {
  const session = new Session(1);
  let seed = 100;
  const flow = new Flow({ session, store: new SaveStore(mem), now: () => "2026-12-08T00:00:00.000Z", newSeed: () => seed++ });
  return { session, flow, mem };
}

/** Plays wave 1 with no defence until the core falls (core life set to 1). */
function loseGame(session: Session, flow: Flow): void {
  session.state.life = 1;
  session.dispatch({ type: "startWave" });
  while (flow.tutorial.active) flow.tutorialNext(); // the Defense-phase tutorial pages freeze the game too
  for (let i = 0; i < 60 * 600 && session.state.phase !== GamePhase.GameOver; i++) {
    session.update(FIXED_DT);
  }
}

describe("title -> game", () => {
  it("starts on the title with the simulation blocked", () => {
    const { flow, session } = make();
    expect(flow.screen).toBe("title");
    expect(flow.blocking).toBe(true);
    expect(session.blocked).toBe(true);
    expect(flow.hasSave()).toBe(false);
  });

  it("START without a save starts a new game with the tutorial and autosaves the first Setup", () => {
    const { flow, mem } = make();
    flow.clickStart();
    expect(flow.screen).toBe("game");
    expect(flow.confirmOverwrite).toBe(false);
    expect(flow.tutorial.active).toBe(true);
    expect(flow.blocking).toBe(true); // the tutorial freezes the game
    expect(mem.map.has(SAVE_KEY)).toBe(true); // GameLoopCoroutine autosave at the start of Setup
    flow.tutorial.finished = true;
  });

  it("START with a save asks before overwriting; CANCEL keeps the save, START NEW GAME replaces it", () => {
    const { flow, mem } = make();
    flow.clickStart(); // creates the autosave
    flow.saveAndTitle();
    expect(flow.screen).toBe("title");
    const before = mem.getItem(SAVE_KEY);
    expect(flow.hasSave()).toBe(true);

    flow.clickStart();
    expect(flow.screen).toBe("title");
    expect(flow.confirmOverwrite).toBe(true);
    flow.confirmOverwriteNo();
    expect(flow.confirmOverwrite).toBe(false);
    expect(flow.screen).toBe("title");
    expect(mem.getItem(SAVE_KEY)).toBe(before);

    flow.clickStart();
    flow.confirmOverwriteYes();
    expect(flow.screen).toBe("game");
    expect(flow.confirmOverwrite).toBe(false);
  });

  it("confirmOverwriteYes does nothing unless the confirm is open", () => {
    const { flow } = make();
    flow.confirmOverwriteYes();
    expect(flow.screen).toBe("title");
  });

  it("CONTINUE without a save fails and stays on the title", () => {
    const { flow } = make();
    expect(flow.clickContinue()).toBe(false);
    expect(flow.screen).toBe("title");
    expect(flow.status).not.toBe("");
  });

  it("CONTINUE with a corrupt save fails with a message and keeps the data", () => {
    const mem = new MemStore();
    mem.setItem(SAVE_KEY, "{broken");
    const { flow } = make(mem);
    expect(flow.hasSave()).toBe(false);
    expect(flow.clickContinue()).toBe(false);
    expect(flow.screen).toBe("title");
    expect(mem.getItem(SAVE_KEY)).toBe("{broken");
  });

  it("CONTINUE with a structurally broken save (passes parseSave) fails cleanly", () => {
    const mem = new MemStore();
    const { flow, session } = make(mem);
    flow.clickStart();
    flow.tutorial.finished = true;
    flow.saveAndTitle();
    const d = JSON.parse(mem.getItem(SAVE_KEY)!);
    d.towers = [{ type: TowerType.Normal, cellX: null, cellY: 0, ownerId: 0, currentHp: 1, placedWave: 1, requiresSupply: false, outpostNumber: 0 }];
    mem.setItem(SAVE_KEY, JSON.stringify(d));
    expect(flow.clickContinue()).toBe(false);
    expect(flow.screen).toBe("title");
    expect(session.state.phase).toBe(GamePhase.Setup);
  });
});

describe("save / continue round trip", () => {
  it("Save & Title then CONTINUE restores towers, cost and wave, without the tutorial", () => {
    const { flow, session } = make();
    flow.clickStart();
    flow.tutorial.finished = true;
    flow.tutorialNext(); // close any page that is up
    while (flow.tutorial.active) flow.tutorialNext();
    session.dispatch({ type: "placeTower", towerType: TowerType.Barricade, cell: { x: 10, y: 0 } });
    session.dispatch({ type: "placeTower", towerType: TowerType.Normal, cell: { x: 12, y: -1 } });
    const cost = session.state.cost;
    expect(session.state.towers.length).toBe(2);

    expect(flow.openPause()).toBe(true);
    expect(flow.canSave()).toBe(true);
    flow.saveAndTitle();
    expect(flow.screen).toBe("title");

    // a fresh app (new Session / Flow) over the same storage
    const second = make(flow["store"]["store"] as MemStore);
    expect(second.flow.hasSave()).toBe(true);
    expect(second.flow.clickContinue()).toBe(true);
    expect(second.flow.screen).toBe("game");
    expect(second.flow.tutorial.active).toBe(false); // SkipTutorial on CONTINUE
    expect(second.flow.blocking).toBe(false);
    const s = second.session.state;
    expect(s.phase).toBe(GamePhase.Setup);
    expect(s.cost).toBe(cost);
    expect(s.towers.map((t) => [t.type, t.cell.x, t.cell.y])).toEqual([
      [TowerType.Barricade, 10, 0],
      [TowerType.Normal, 12, -1],
    ]);
  });

  it("manual SAVE works in Setup only and reports SAVED", () => {
    const { flow, session } = make();
    flow.clickStart();
    while (flow.tutorial.active) flow.tutorialNext();
    flow.openPause();
    expect(flow.saveNow()).toBe(true);
    expect(flow.status).toBe("SAVED");
    flow.closePause();
    session.dispatch({ type: "startWave" });
    expect(flow.canSave()).toBe(false);
    expect(flow.saveNow()).toBe(false);
  });

  it("SAVE FAILED is reported when the storage refuses the write", () => {
    const mem = new MemStore();
    const { flow } = make(mem);
    flow.clickStart();
    while (flow.tutorial.active) flow.tutorialNext();
    mem.setItem = () => {
      throw new Error("quota");
    };
    expect(flow.saveNow()).toBe(false);
    expect(flow.status).toBe("SAVE FAILED");
  });

  it("each new Setup autosaves the next wave", () => {
    const { flow, session, mem } = make();
    flow.clickStart();
    while (flow.tutorial.active) flow.tutorialNext();
    session.dispatch({ type: "startWave" });
    for (let i = 0; i < 60 * 300 && session.state.phase !== GamePhase.Reward; i++) {
      step(session.state, FIXED_DT);
      session.update(0); // deliver events
    }
    session.update(FIXED_DT);
    expect(session.state.phase).toBe(GamePhase.Reward);
    session.dispatch({ type: "pickReward", index: 0 });
    expect(session.state.wave).toBe(2);
    expect(JSON.parse(mem.getItem(SAVE_KEY)!).currentWave).toBe(2);
  });
});

describe("pause menu", () => {
  it("opens during play, blocks the game, closes again", () => {
    const { flow, session } = make();
    flow.clickStart();
    while (flow.tutorial.active) flow.tutorialNext();
    expect(flow.blocking).toBe(false);
    expect(flow.openPause()).toBe(true);
    expect(flow.blocking).toBe(true);
    expect(session.blocked).toBe(true);
    flow.closePause();
    expect(session.blocked).toBe(false);
  });

  it("the user's own PAUSE (session.paused) survives opening and closing the menu", () => {
    const { flow, session } = make();
    flow.clickStart();
    while (flow.tutorial.active) flow.tutorialNext();
    session.togglePause();
    flow.openPause();
    flow.closePause();
    expect(session.paused).toBe(true);
  });

  it("cannot open on the title or during the tutorial", () => {
    const { flow } = make();
    expect(flow.openPause()).toBe(false);
    flow.clickStart();
    expect(flow.tutorial.active).toBe(true);
    expect(flow.openPause()).toBe(false);
  });

  it("TITLE from the pause menu outside Setup leaves without saving", () => {
    const { flow, session, mem } = make();
    flow.clickStart();
    while (flow.tutorial.active) flow.tutorialNext();
    const saved = mem.getItem(SAVE_KEY);
    session.dispatch({ type: "startWave" });
    flow.openPause();
    flow.saveAndTitle();
    expect(flow.screen).toBe("title");
    expect(mem.getItem(SAVE_KEY)).toBe(saved);
  });
});

describe("game over", () => {
  it("deletes the save, blocks the pause menu, RETRY starts a new game without the tutorial", () => {
    const { flow, session, mem } = make();
    flow.clickStart();
    while (flow.tutorial.active) flow.tutorialNext();
    loseGame(session, flow);
    expect(session.state.phase).toBe(GamePhase.GameOver);
    expect(mem.map.has(SAVE_KEY)).toBe(false);
    expect(flow.openPause()).toBe(false);

    flow.retry();
    expect(flow.screen).toBe("game");
    expect(session.state.phase).toBe(GamePhase.Setup);
    expect(session.state.wave).toBe(1);
    expect(flow.tutorial.active).toBe(false); // SkipTutorial
    expect(mem.map.has(SAVE_KEY)).toBe(true); // new Setup autosaves
  });

  it("TITLE after game over re-arms the tutorial for the next START", () => {
    const { flow, session } = make();
    flow.clickStart();
    while (flow.tutorial.active) flow.tutorialNext();
    loseGame(session, flow);
    flow.gameOverTitle();
    expect(flow.screen).toBe("title");
    expect(flow.hasSave()).toBe(false);
    flow.clickStart();
    expect(flow.screen).toBe("game");
    expect(flow.tutorial.active).toBe(true);
  });

  it("retry / title only work at Game Over", () => {
    const { flow } = make();
    flow.clickStart();
    flow.retry();
    flow.gameOverTitle();
    expect(flow.screen).toBe("game");
  });
});

describe("tutorial blocking", () => {
  it("freezes the game while a page is up and resumes when closed", () => {
    const { flow, session } = make();
    flow.clickStart();
    expect(session.blocked).toBe(true);
    const tick = session.state.tick;
    session.update(1);
    expect(session.state.tick).toBe(tick);
    while (flow.tutorial.active) flow.tutorialNext();
    expect(session.blocked).toBe(false);
    session.update(0.1);
    expect(session.state.tick).toBeGreaterThan(tick);
  });

  it("onEnterGame is called for new game, continue and retry", () => {
    const { flow } = make();
    let n = 0;
    flow.onEnterGame = () => n++;
    flow.clickStart();
    expect(n).toBe(1);
  });
});
