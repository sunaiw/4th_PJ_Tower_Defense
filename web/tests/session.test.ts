import { describe, expect, it } from "vitest";
import { FIXED_DT, GamePhase, TowerType } from "../src/core";
import { MAX_FRAME_DT, MAX_STEPS_PER_FRAME, Session, advanceAccumulator } from "../src/session";

describe("fixed-step accumulator", () => {
  it("runs one step per FIXED_DT and carries the remainder", () => {
    let acc = 0;
    let total = 0;
    for (let i = 0; i < 60; i++) {
      const r = advanceAccumulator(acc, 1 / 60, 1, false);
      acc = r.acc;
      total += r.steps;
    }
    expect(total).toBe(60);
    const r = advanceAccumulator(0, FIXED_DT * 2.5, 1, false);
    expect(r.steps).toBe(2);
    expect(r.acc).toBeCloseTo(FIXED_DT * 0.5);
  });

  it("game speed multiplies the step count (x3 -> 3 steps per 1/60 s)", () => {
    expect(advanceAccumulator(0, FIXED_DT, 3, false).steps).toBe(3);
    expect(advanceAccumulator(0, FIXED_DT, 2, false).steps).toBe(2);
  });

  it("pause stops stepping and keeps the accumulator", () => {
    expect(advanceAccumulator(0.01, 1, 3, true)).toEqual({ steps: 0, acc: 0.01 });
  });

  it("large frame gaps are clamped", () => {
    const r = advanceAccumulator(0, 5, 1, false);
    expect(r.steps).toBe(Math.floor(MAX_FRAME_DT / FIXED_DT + 1e-9));
    const fast = advanceAccumulator(0, 5, 3, false);
    expect(fast.steps).toBeLessThanOrEqual(MAX_STEPS_PER_FRAME);
  });

  it("ignores non-positive dt", () => {
    expect(advanceAccumulator(0.005, 0, 1, false)).toEqual({ steps: 0, acc: 0.005 });
    expect(advanceAccumulator(0.005, -1, 1, false)).toEqual({ steps: 0, acc: 0.005 });
  });
});

describe("Session", () => {
  it("update advances the core by simulated time only in Defense and respects pause", () => {
    const s = new Session(7);
    expect(s.dispatch({ type: "startWave" }).ok).toBe(true);
    expect(s.state.phase).toBe(GamePhase.Defense);
    const t0 = s.state.tick;
    s.update(0.05);
    expect(s.state.tick).toBeGreaterThan(t0);
    s.togglePause();
    const t1 = s.state.tick;
    s.update(0.05);
    expect(s.state.tick).toBe(t1);
  });

  it("speed cycles through the Unity steps and wraps", () => {
    const s = new Session(1);
    const seen = [s.speed];
    for (let i = 0; i < 5; i++) {
      s.cycleSpeed();
      seen.push(s.speed);
    }
    expect(seen).toEqual([1, 1.2, 1.5, 2, 3, 1]);
  });

  it("restart gives a fresh Setup game", () => {
    const s = new Session(1);
    s.dispatch({ type: "placeTower", towerType: TowerType.Normal, cell: { x: 3, y: -1 } });
    s.restart(2);
    expect(s.state.towers.length).toBe(0);
    expect(s.state.wave).toBe(1);
  });
});
