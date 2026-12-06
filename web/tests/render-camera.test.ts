import { describe, expect, it } from "vitest";
import { CAMERA_MARGIN, FIELD_MAX, FIELD_MIN } from "../src/core";
import { FIELD_WORLD_BOUNDS, fitCamera, hudBarPx, screenToCell, screenToWorld, worldToScreen } from "../src/render/camera";

describe("camera fit (CameraFitter)", () => {
  it("field world bounds cover x -18..17 / y -9..8 cells", () => {
    expect(FIELD_WORLD_BOUNDS).toEqual({ minX: FIELD_MIN.x, minY: FIELD_MIN.y, maxX: FIELD_MAX.x + 1, maxY: FIELD_MAX.y + 1 });
  });

  it("hud bar px follows the CanvasScaler geometric mean (54px at 1920x1080)", () => {
    expect(hudBarPx(1920, 1080)).toBeCloseTo(54);
    expect(hudBarPx(960, 540)).toBeCloseTo(27);
    expect(hudBarPx(0, 100)).toBe(0);
  });

  it("16:9 is width-bound: the field width (36) fits within width / margin", () => {
    const cam = fitCamera(1920, 1080);
    expect(cam.scale).toBeCloseTo(1920 / (36 * CAMERA_MARGIN), 6);
    expect(cam.cx).toBe(0);
    expect(cam.cy).toBe(0);
  });

  it("tall windows are height-bound and keep the field out from under the HUD bars", () => {
    const w = 800;
    const h = 800;
    const cam = fitCamera(w, h);
    const bar = hudBarPx(w, h);
    const top = worldToScreen(cam, 0, FIELD_WORLD_BOUNDS.maxY).y;
    const bottom = worldToScreen(cam, 0, FIELD_WORLD_BOUNDS.minY).y;
    expect(top).toBeGreaterThanOrEqual(bar - 1e-6);
    expect(bottom).toBeLessThanOrEqual(h - bar + 1e-6);
    const left = worldToScreen(cam, FIELD_WORLD_BOUNDS.minX, 0).x;
    expect(left).toBeGreaterThanOrEqual(-1e-6); // whole width fits too
  });

  it("whole field is always inside the canvas for several aspect ratios", () => {
    for (const [w, h] of [[1280, 720], [1920, 1080], [1024, 768], [2560, 1080], [900, 1200]]) {
      const cam = fitCamera(w, h);
      const a = worldToScreen(cam, FIELD_WORLD_BOUNDS.minX, FIELD_WORLD_BOUNDS.maxY);
      const b = worldToScreen(cam, FIELD_WORLD_BOUNDS.maxX, FIELD_WORLD_BOUNDS.minY);
      expect(a.x).toBeGreaterThanOrEqual(-1e-6);
      expect(a.y).toBeGreaterThanOrEqual(-1e-6);
      expect(b.x).toBeLessThanOrEqual(w + 1e-6);
      expect(b.y).toBeLessThanOrEqual(h + 1e-6);
    }
  });

  it("worldToScreen / screenToWorld are inverses and y is flipped", () => {
    const cam = fitCamera(1280, 720);
    const p = worldToScreen(cam, 3.25, -2.5);
    const w = screenToWorld(cam, p.x, p.y);
    expect(w.x).toBeCloseTo(3.25);
    expect(w.y).toBeCloseTo(-2.5);
    expect(worldToScreen(cam, 0, 1).y).toBeLessThan(worldToScreen(cam, 0, 0).y);
  });

  it("screenToCell picks the cell containing the pointer (cell centre = +0.5)", () => {
    const cam = fitCamera(1280, 720);
    const c = worldToScreen(cam, 5.5, -1.5);
    expect(screenToCell(cam, c.x, c.y)).toEqual({ x: 5, y: -2 });
    const edge = worldToScreen(cam, 5.01, -1.99);
    expect(screenToCell(cam, edge.x, edge.y)).toEqual({ x: 5, y: -2 });
    expect(screenToCell(cam, cam.width / 2 + 0.1, cam.height / 2 - 0.1)).toEqual({ x: 0, y: 0 });
  });

  it("degenerate canvas does not throw", () => {
    expect(() => fitCamera(0, 0)).not.toThrow();
  });
});
