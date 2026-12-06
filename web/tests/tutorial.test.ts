import { describe, expect, it } from "vitest";
import { GamePhase } from "../src/core";
import { TUTORIAL_PAGES, Tutorial } from "../src/tutorial";

describe("Tutorial (TutorialUI)", () => {
  it("shows the Setup pages when a new game begins at wave 1", () => {
    const t = new Tutorial();
    t.begin({ wave: 1, phase: GamePhase.Setup }, false);
    expect(t.active).toBe(true);
    expect(t.pageCount).toBe(TUTORIAL_PAGES.setup.length);
    expect(t.text).toBe(TUTORIAL_PAGES.setup[0]);
    expect(t.indicator).toBe(`1 / ${TUTORIAL_PAGES.setup.length}`);
    expect(t.buttonLabel).toBe("Next");
  });

  it("skip (CONTINUE / RETRY) never shows anything, even later", () => {
    const t = new Tutorial();
    t.begin({ wave: 1, phase: GamePhase.Setup }, true);
    expect(t.active).toBe(false);
    t.onPhaseChanged(GamePhase.Defense, 1);
    t.onPhaseChanged(GamePhase.Setup, 2);
    expect(t.active).toBe(false);
  });

  it("does not show anything when a game is entered after wave 1", () => {
    const t = new Tutorial();
    t.begin({ wave: 3, phase: GamePhase.Setup }, false);
    expect(t.active).toBe(false);
  });

  it("Next walks through the pages, and closing the last page of a normal set only hides it", () => {
    const t = new Tutorial();
    t.begin({ wave: 1, phase: GamePhase.Setup }, false);
    for (let i = 1; i < TUTORIAL_PAGES.setup.length; i++) {
      t.next();
      expect(t.text).toBe(TUTORIAL_PAGES.setup[i]);
    }
    expect(t.buttonLabel).toBe("Next"); // only the final (wave 2) page says Close
    t.next();
    expect(t.active).toBe(false);
    expect(t.finished).toBe(false);
  });

  it("follows the phases of wave 1: Defense pages, Reward pages, then the wave 2 Setup final page closes for good", () => {
    const t = new Tutorial();
    t.begin({ wave: 1, phase: GamePhase.Setup }, false);
    t.onPhaseChanged(GamePhase.Defense, 1);
    expect(t.text).toBe(TUTORIAL_PAGES.defense[0]);
    t.onPhaseChanged(GamePhase.Reward, 1);
    expect(t.text).toBe(TUTORIAL_PAGES.reward[0]);
    t.onPhaseChanged(GamePhase.Setup, 2);
    expect(t.text).toBe(TUTORIAL_PAGES.wave2Setup[0]);
    expect(t.buttonLabel).toBe("Close");
    t.next();
    expect(t.active).toBe(false);
    expect(t.finished).toBe(true);
    t.onPhaseChanged(GamePhase.Defense, 2);
    t.onPhaseChanged(GamePhase.Setup, 3);
    expect(t.active).toBe(false);
  });

  it("a phase event while the final page is up does not replace it", () => {
    const t = new Tutorial();
    t.begin({ wave: 1, phase: GamePhase.Setup }, false);
    t.onPhaseChanged(GamePhase.Setup, 2);
    t.onPhaseChanged(GamePhase.Defense, 2);
    expect(t.text).toBe(TUTORIAL_PAGES.wave2Setup[0]);
  });

  it("Game Over ends the tutorial", () => {
    const t = new Tutorial();
    t.begin({ wave: 1, phase: GamePhase.Setup }, false);
    t.onPhaseChanged(GamePhase.GameOver, 1);
    expect(t.active).toBe(false);
    expect(t.finished).toBe(true);
  });

  it("the page texts keep Unity's wording (spot checks)", () => {
    expect(TUTORIAL_PAGES.setup[0]).toContain("The top bar shows WAVE");
    expect(TUTORIAL_PAGES.setup[9]).toBe("Once you're ready, press the button on screen to start the wave.");
    expect(TUTORIAL_PAGES.defense.length).toBe(3);
    expect(TUTORIAL_PAGES.reward[0]).toContain("choose 1 of 3 rewards");
    expect(TUTORIAL_PAGES.wave2Setup[0]).toContain("Core Shield lasts only for the next wave");
  });
});
