// P8 (smartphone): TouchGesture / safe-area / UI scale ports from the 10th Factory Line port, plus the touch placement,
// tap-select + SELL, pinch clamp and UI scale <-> camera consistency tests. All pure (no DOM).
import { describe, expect, it } from "vitest";
import { GamePhase, TowerType, applyCommand, isInsideField } from "../src/core";
import { Flow } from "../src/flow";
import { InputMode, initInputMode, setTouching } from "../src/input/inputMode";
import { isCoreCell, pickAt, resolveTap, sellOffer } from "../src/input/mapping";
import { TouchGesture, type Finger } from "../src/input/touchGesture";
import { TouchInput, type TouchFrame } from "../src/input/touchInput";
import { PLACE_OFFSET_PX, TAP_SLOP_PX, TouchWorld, type TouchContext } from "../src/input/touchWorld";
import { FIELD_WORLD_BOUNDS, MAX_ZOOM, clampCamera, fitCamera, hudBarPx, pinchCamera, resetCamera, screenToCell, screenToWorld, worldToScreen } from "../src/render/camera";
import { Session } from "../src/session";
import { Tutorial, tutorialPageText } from "../src/tutorial";
import { SaveStore, type KeyValueStore } from "../src/ui/saveStorage";
import { cardLabel, cardLabelCompact } from "../src/ui/hud";
import {
  NO_INSETS,
  SCALE_STEPS,
  TOUCH_MIN_BOTTOM_BAR,
  UI_SCALE_KEY,
  computeLayout,
  defaultScale,
  loadUiScale,
  nearestStep,
  parseSafeOverride,
  safeInsets,
  saveUiScale,
  stepScale,
} from "../src/ui/layout";
import { sellButtonPos } from "../src/ui/touchControls";
import { newGame, place } from "./helpers";

const F = (id: number, x: number, y: number): Finger => ({ id, x, y });
const step = (g: TouchGesture, ...fingers: Finger[]): void => g.update(fingers);

describe("TouchGesture (port of TouchGestureTests)", () => {
  it("single finger: down, held, up; the position is kept after the lift", () => {
    const g = new TouchGesture();
    step(g);
    expect(g.primaryDown).toBe(false);
    step(g, F(1, 100, 200));
    expect([g.primaryDown, g.primaryHeld, g.primaryUp]).toEqual([true, true, false]);
    expect(g.primaryPosition).toEqual({ x: 100, y: 200 });
    step(g, F(1, 120, 210));
    expect([g.primaryDown, g.primaryHeld]).toEqual([false, true]);
    expect(g.primaryPosition).toEqual({ x: 120, y: 210 });
    step(g);
    expect([g.primaryHeld, g.primaryUp]).toEqual([false, true]);
    expect(g.primaryPosition).toEqual({ x: 120, y: 210 });
    step(g);
    expect(g.primaryUp).toBe(false);
  });

  it("a second finger cancels the primary (no up) until every finger is lifted", () => {
    const g = new TouchGesture();
    step(g, F(1, 100, 100));
    step(g, F(1, 100, 100), F(2, 300, 100));
    expect([g.multiStarted, g.multi, g.primaryHeld, g.primaryUp]).toEqual([true, true, false, false]);
    step(g, F(1, 100, 100), F(2, 300, 100));
    expect([g.multiStarted, g.multi]).toEqual([false, true]);
    step(g, F(2, 300, 100));
    expect([g.multi, g.primaryHeld, g.primaryDown]).toEqual([true, false, false]);
    step(g);
    expect([g.multi, g.primaryUp]).toEqual([false, false]);
    step(g, F(3, 50, 50));
    expect([g.primaryDown, g.primaryHeld]).toEqual([true, true]);
  });

  it("two fingers landing together are multi-touch from the start", () => {
    const g = new TouchGesture();
    step(g, F(1, 100, 100), F(2, 200, 100));
    expect([g.multi, g.multiStarted, g.primaryDown, g.primaryHeld, g.pairValid]).toEqual([true, true, false, false, false]);
  });

  it("pinch: spreading gives a zoom factor above 1, pinching below 1", () => {
    const g = new TouchGesture();
    step(g, F(1, 400, 300), F(2, 600, 300));
    step(g, F(1, 350, 300), F(2, 650, 300));
    expect(g.pairValid).toBe(true);
    expect(g.zoomFactor).toBeCloseTo(300 / 200, 4);
    step(g, F(1, 400, 300), F(2, 600, 300));
    expect(g.zoomFactor).toBeCloseTo(200 / 300, 4);
  });

  it("two-finger pan: the centre moves without zoom", () => {
    const g = new TouchGesture();
    step(g, F(1, 400, 300), F(2, 600, 300));
    step(g, F(1, 430, 340), F(2, 630, 340));
    expect(g.prevCenter).toEqual({ x: 500, y: 300 });
    expect(g.center).toEqual({ x: 530, y: 340 });
    expect(g.zoomFactor).toBeCloseTo(1, 4);
  });

  it("a third finger does not change the pair; lifting the first finger switches the pair without a jump", () => {
    const g = new TouchGesture();
    step(g, F(1, 400, 300), F(2, 600, 300));
    step(g, F(1, 400, 300), F(2, 600, 300), F(3, 900, 900));
    expect(g.pairValid).toBe(true);
    expect(g.center).toEqual({ x: 500, y: 300 });
    const h = new TouchGesture();
    step(h, F(1, 400, 300), F(2, 600, 300), F(3, 800, 300));
    step(h, F(1, 400, 300), F(2, 600, 300), F(3, 800, 300));
    step(h, F(2, 600, 300), F(3, 800, 300));
    expect(h.pairValid).toBe(false);
    expect(h.zoomFactor).toBe(1);
    step(h, F(2, 600, 300), F(3, 700, 300));
    expect(h.pairValid).toBe(true);
    expect(h.zoomFactor).toBeCloseTo(0.5, 4);
  });

  it("a tap shorter than a frame still gives down then up", () => {
    const g = new TouchGesture();
    step(g, F(1, 10, 10));
    expect(g.primaryDown).toBe(true);
    step(g);
    expect(g.primaryUp).toBe(true);
  });
});

describe("layout / safe area / UI scale (port of SafeAreaTests)", () => {
  it("safeInsets: top-left rect -> insets; empty rect -> zero", () => {
    expect(safeInsets({ x: 44, y: 0, width: 756, height: 360 }, 844, 390)).toEqual({ left: 44, top: 0, right: 44, bottom: 30 });
    expect(safeInsets({ x: 0, y: 0, width: 0, height: 0 }, 844, 390)).toEqual(NO_INSETS);
    expect(safeInsets({ x: 0, y: 0, width: 800, height: 400 }, 0, 0)).toEqual(NO_INSETS);
  });

  it("scale steps, defaults and stepping", () => {
    expect(SCALE_STEPS).toEqual([0.8, 1, 1.25, 1.5, 1.75, 2]);
    expect(defaultScale(true)).toBe(1.5);
    expect(defaultScale(false)).toBe(1);
    expect(nearestStep(1.4)).toBe(3);
    expect(stepScale(1.5, 1)).toBe(1.75);
    expect(stepScale(1.5, -1)).toBe(1.25);
    expect(stepScale(2, 1)).toBe(2); // clamped at the ends
    expect(stepScale(0.8, -1)).toBe(0.8);
  });

  it("the UI scale is saved to localStorage and read back; unusable values fall back to the default", () => {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    expect(loadUiScale(store, true)).toBe(1.5);
    expect(loadUiScale(store, false)).toBe(1);
    expect(saveUiScale(store, 1.75)).toBe(true);
    expect(mem.get(UI_SCALE_KEY)).toBe("1.75");
    expect(loadUiScale(store, false)).toBe(1.75);
    mem.set(UI_SCALE_KEY, "banana");
    expect(loadUiScale(store, true)).toBe(1.5);
    expect(loadUiScale(null, false)).toBe(1);
    expect(saveUiScale(null, 1)).toBe(false);
    const throwing = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(loadUiScale(throwing, true)).toBe(1.5);
    expect(saveUiScale(throwing, 2)).toBe(false);
  });

  it("?safe=l,t,r,b override parses; garbage is ignored", () => {
    expect(parseSafeOverride("40,0,40,20")).toEqual({ left: 40, top: 0, right: 40, bottom: 20 });
    expect(parseSafeOverride("1,2,3")).toBeNull();
    expect(parseSafeOverride("a,b,c,d")).toBeNull();
    expect(parseSafeOverride(null)).toBeNull();
  });

  it("the touch bottom bar is at least 44 px, the top bar follows the UI scale", () => {
    const l = computeLayout(844, 390, 1.5, true);
    expect(l.bottomBar).toBeGreaterThanOrEqual(TOUCH_MIN_BOTTOM_BAR);
    expect(l.topBar).toBeCloseTo(hudBarPx(844, 390, 1.5), 6);
    const pc = computeLayout(1920, 1080, 1, false);
    expect(pc.topBar).toBeCloseTo(54);
    expect(pc.bottomBar).toBeCloseTo(54);
  });
});

describe("UI scale <-> camera fit consistency", () => {
  it("hudBarPx(.., scale) is scale times the unscaled bar, and equals the layout bar (what the CSS --bar-h gets)", () => {
    for (const s of SCALE_STEPS) {
      const l = computeLayout(844, 390, s);
      expect(l.topBar).toBeCloseTo(hudBarPx(844, 390, 1) * s, 6);
      expect(l.u * 54).toBeCloseTo(l.topBar, 6);
    }
  });

  it("the fitted field never goes under the bars for any UI scale / size / insets", () => {
    for (const [w, h] of [[844, 390], [667, 375], [1280, 720], [1920, 1080], [1024, 768]]) {
      for (const s of SCALE_STEPS) {
        for (const mobile of [false, true]) {
          for (const ins of [NO_INSETS, { left: 44, right: 44, top: 0, bottom: 21 }]) {
            const l = computeLayout(w, h, s, mobile, ins);
            const cam = fitCamera(w, h, FIELD_WORLD_BOUNDS, undefined, l);
            const tl = worldToScreen(cam, FIELD_WORLD_BOUNDS.minX, FIELD_WORLD_BOUNDS.maxY);
            const br = worldToScreen(cam, FIELD_WORLD_BOUNDS.maxX, FIELD_WORLD_BOUNDS.minY);
            const eps = 1e-6;
            expect(tl.y).toBeGreaterThanOrEqual(ins.top + l.topBar - eps);
            expect(br.y).toBeLessThanOrEqual(h - ins.bottom - l.bottomBar + eps);
            expect(tl.x).toBeGreaterThanOrEqual(ins.left - eps);
            expect(br.x).toBeLessThanOrEqual(w - ins.right + eps);
          }
        }
      }
    }
  });

  it("a bigger UI scale gives a smaller field (the bars grow, the field gives way)", () => {
    const a = fitCamera(844, 390, FIELD_WORLD_BOUNDS, undefined, computeLayout(844, 390, 1));
    const b = fitCamera(844, 390, FIELD_WORLD_BOUNDS, undefined, computeLayout(844, 390, 2));
    expect(b.scale).toBeLessThan(a.scale);
  });

  it("without a layout the camera is the P2 fit (UI scale 1, no insets)", () => {
    const a = fitCamera(1280, 720);
    const b = fitCamera(1280, 720, FIELD_WORLD_BOUNDS, undefined, computeLayout(1280, 720, 1, false, NO_INSETS));
    expect(a).toEqual(b);
    expect(a.sx).toBe(640);
    expect(a.sy).toBe(360);
  });

  it("asymmetric insets move the field centre to the middle of the usable area", () => {
    const l = computeLayout(844, 390, 1, true, { left: 60, right: 0, top: 0, bottom: 0 });
    const cam = fitCamera(844, 390, FIELD_WORLD_BOUNDS, undefined, l);
    const c = worldToScreen(cam, 0, 0);
    expect(c.x).toBeCloseTo((l.usable.x0 + l.usable.x1) / 2);
    expect(screenToWorld(cam, c.x, c.y).x).toBeCloseTo(0);
  });
});

describe("camera zoom / pan (pinch)", () => {
  const w = 844;
  const h = 390;
  const base = () => fitCamera(w, h, FIELD_WORLD_BOUNDS, undefined, computeLayout(w, h, 1.5, true));

  it("pinching out never goes beyond MAX_ZOOM, pinching in never below the fit", () => {
    let cam = base();
    for (let i = 0; i < 20; i++) cam = pinchCamera(cam, { x: 400, y: 200 }, { x: 400, y: 200 }, 1.5);
    expect(cam.zoom).toBe(MAX_ZOOM);
    expect(cam.scale).toBeCloseTo(cam.fitScale * MAX_ZOOM);
    for (let i = 0; i < 40; i++) cam = pinchCamera(cam, { x: 400, y: 200 }, { x: 400, y: 200 }, 0.5);
    expect(cam.zoom).toBe(1);
    expect(cam.scale).toBeCloseTo(cam.fitScale);
  });

  it("zooming out all the way returns exactly to the fit (field centred)", () => {
    let cam = base();
    cam = pinchCamera(cam, { x: 700, y: 120 }, { x: 650, y: 130 }, 2.5);
    expect(cam.zoom).toBeCloseTo(2.5);
    cam = pinchCamera(cam, { x: 300, y: 300 }, { x: 320, y: 280 }, 0.1);
    const fit = base();
    expect(cam.zoom).toBe(1);
    expect(cam.cx).toBeCloseTo(fit.cx);
    expect(cam.cy).toBeCloseTo(fit.cy);
    expect(resetCamera(cam)).toEqual(fit);
  });

  it("the world point under the pinch centre stays under the fingers (when not clamped)", () => {
    const cam = base();
    const p = { x: 420, y: 195 };
    const before = screenToWorld(cam, p.x, p.y);
    const z = pinchCamera(cam, p, p, 2);
    const after = screenToWorld(z, p.x, p.y);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });

  it("two-finger pan moves the view and is clamped to the field", () => {
    let cam = pinchCamera(base(), { x: 422, y: 195 }, { x: 422, y: 195 }, 3);
    const c0 = cam.cx;
    cam = pinchCamera(cam, { x: 300, y: 200 }, { x: 350, y: 200 }, 1); // fingers move right: the field follows -> view moves left
    expect(cam.cx).toBeLessThan(c0);
    for (let i = 0; i < 100; i++) cam = pinchCamera(cam, { x: 100, y: 200 }, { x: 800, y: 200 }, 1);
    const visW = (cam.usable.x1 - cam.usable.x0) / cam.scale;
    expect(cam.cx).toBeCloseTo(FIELD_WORLD_BOUNDS.minX + visW / 2, 6); // field's left edge sits on the usable area's left edge
    const tl = worldToScreen(cam, FIELD_WORLD_BOUNDS.minX, FIELD_WORLD_BOUNDS.maxY);
    expect(tl.x).toBeCloseTo(cam.usable.x0, 4);
  });

  it("clamp: when zoomed in the bars never cover empty space beyond the field edge (top row can reach the usable top)", () => {
    let cam = pinchCamera(base(), { x: 422, y: 195 }, { x: 422, y: 195 }, 3);
    for (let i = 0; i < 100; i++) cam = pinchCamera(cam, { x: 400, y: 100 }, { x: 400, y: 380 }, 1);
    const top = worldToScreen(cam, 0, FIELD_WORLD_BOUNDS.maxY).y;
    expect(top).toBeCloseTo(cam.usable.y0, 4);
    expect(clampCamera(cam).cy).toBeCloseTo(cam.cy);
  });

  it("picking uses the same camera as drawing after a zoom", () => {
    const cam = pinchCamera(base(), { x: 600, y: 150 }, { x: 600, y: 150 }, 2);
    const s = worldToScreen(cam, 7.5, 3.5);
    expect(screenToCell(cam, s.x, s.y)).toEqual({ x: 7, y: 3 });
  });
});

// ---------------------------------------------------------------- touch world (one finger)
const cam0 = (): ReturnType<typeof fitCamera> => fitCamera(844, 390, FIELD_WORLD_BOUNDS, undefined, computeLayout(844, 390, 1.5, true));

function ctxOf(over: Partial<TouchContext> = {}): TouchContext {
  return { camera: cam0(), placing: true, isOverUi: () => false, insideField: isInsideField, ...over };
}

/** Screen position of a cell centre, shifted so that the preview offset lands on that cell. */
function fingerFor(cell: { x: number; y: number }, cam = cam0()): { x: number; y: number } {
  const p = worldToScreen(cam, cell.x + 0.5, cell.y + 0.5);
  return { x: p.x, y: p.y + PLACE_OFFSET_PX };
}

function run(ti: TouchInput, tw: TouchWorld, ctx: TouchContext) {
  const f: TouchFrame = ti.step();
  return { f, s: tw.update(f, ctx) };
}

describe("touch placement: release to place", () => {
  it("finger down shows the preview above the finger, moving adjusts it, lifting places there", () => {
    const ti = new TouchInput();
    const tw = new TouchWorld();
    const ctx = ctxOf();
    const a = fingerFor({ x: 3, y: -1 });
    ti.down(1, a.x, a.y);
    let r = run(ti, tw, ctx);
    expect(r.s.outcome).toEqual({ kind: "none" });
    expect(tw.previewCell).toEqual({ x: 3, y: -1 });
    const b = fingerFor({ x: 5, y: 2 });
    ti.move(1, b.x, b.y);
    r = run(ti, tw, ctx);
    expect(tw.previewCell).toEqual({ x: 5, y: 2 });
    expect(r.s.outcome).toEqual({ kind: "none" });
    ti.up(1, b.x, b.y);
    r = run(ti, tw, ctx);
    expect(r.s.outcome).toEqual({ kind: "place", cell: { x: 5, y: 2 } });
    expect(tw.previewCell).toBeNull();
  });

  it("nothing is placed while the finger is still down", () => {
    const ti = new TouchInput();
    const tw = new TouchWorld();
    const a = fingerFor({ x: 0, y: 0 });
    ti.down(1, a.x, a.y);
    for (let i = 0; i < 5; i++) expect(run(ti, tw, ctxOf()).s.outcome.kind).toBe("none");
  });

  it("a second finger cancels the placement (no place on either lift)", () => {
    const ti = new TouchInput();
    const tw = new TouchWorld();
    const ctx = ctxOf();
    const a = fingerFor({ x: 3, y: -1 });
    ti.down(1, a.x, a.y);
    run(ti, tw, ctx);
    expect(tw.previewing).toBe(true);
    ti.down(2, 100, 100);
    const r = run(ti, tw, ctx);
    expect(r.s.outcome).toEqual({ kind: "cancelled" });
    expect(tw.previewCell).toBeNull();
    ti.up(2, 100, 100);
    ti.up(1, a.x, a.y);
    const outcomes = [run(ti, tw, ctx).s.outcome.kind, run(ti, tw, ctx).s.outcome.kind, run(ti, tw, ctx).s.outcome.kind];
    expect(outcomes).toEqual(["none", "none", "none"]);
    // after everything is lifted a new finger works again
    ti.down(3, a.x, a.y);
    run(ti, tw, ctx);
    expect(tw.previewCell).toEqual({ x: 3, y: -1 });
  });

  it("lifting over the UI cancels", () => {
    const ti = new TouchInput();
    const tw = new TouchWorld();
    const a = fingerFor({ x: 3, y: -1 });
    ti.down(1, a.x, a.y);
    run(ti, tw, ctxOf());
    ti.up(1, a.x, a.y);
    expect(run(ti, tw, ctxOf({ isOverUi: () => true })).s.outcome).toEqual({ kind: "cancelled" });
  });

  it("lifting outside the field does not place", () => {
    const ti = new TouchInput();
    const tw = new TouchWorld();
    ti.down(1, 5, 5); // far top-left corner: outside the field
    run(ti, tw, ctxOf());
    expect(tw.previewCell).toBeNull();
    ti.up(1, 5, 5);
    expect(run(ti, tw, ctxOf()).s.outcome.kind).toBe("cancelled");
  });

  it("the browser taking the pointer (pointercancel) cancels without placing", () => {
    const ti = new TouchInput();
    const tw = new TouchWorld();
    const a = fingerFor({ x: 3, y: -1 });
    ti.down(1, a.x, a.y);
    run(ti, tw, ctxOf());
    ti.cancel(1);
    expect(run(ti, tw, ctxOf()).s.outcome).toEqual({ kind: "cancelled" });
    expect(tw.previewCell).toBeNull();
  });

  it("another finger touching a HUD button interrupts the placing finger (it is ignored until lifted)", () => {
    const ti = new TouchInput();
    const tw = new TouchWorld();
    const a = fingerFor({ x: 3, y: -1 });
    ti.down(1, a.x, a.y);
    run(ti, tw, ctxOf());
    ti.interrupt();
    expect(run(ti, tw, ctxOf()).s.outcome).toEqual({ kind: "cancelled" });
    ti.up(1, a.x, a.y);
    expect(run(ti, tw, ctxOf()).s.outcome.kind).toBe("none");
    expect(run(ti, tw, ctxOf()).s.outcome.kind).toBe("none");
  });

  it("a very fast tap (down and up inside one frame) still places", () => {
    const ti = new TouchInput();
    const tw = new TouchWorld();
    const a = fingerFor({ x: 6, y: 1 });
    ti.down(1, a.x, a.y);
    ti.up(1, a.x, a.y);
    let r = run(ti, tw, ctxOf());
    expect(r.s.outcome.kind).toBe("none");
    r = run(ti, tw, ctxOf());
    expect(r.s.outcome).toEqual({ kind: "place", cell: { x: 6, y: 1 } });
  });
});

describe("touch tap: select / pinch / one finger never pans", () => {
  it("a tap (no card selected) reports the tapped position; moving past the slop is not a tap", () => {
    const ti = new TouchInput();
    const tw = new TouchWorld();
    const ctx = ctxOf({ placing: false });
    ti.down(1, 300, 200);
    run(ti, tw, ctx);
    ti.up(1, 301, 200);
    const r = run(ti, tw, ctx);
    expect(r.s.outcome.kind).toBe("tap");
    if (r.s.outcome.kind === "tap") {
      expect(r.s.outcome.screen).toEqual({ x: 301, y: 200 });
      expect(r.s.outcome.radiusWorld).toBeGreaterThanOrEqual(1);
    }
    ti.down(2, 300, 200);
    run(ti, tw, ctx);
    ti.move(2, 300 + TAP_SLOP_PX + 5, 200);
    run(ti, tw, ctx);
    ti.up(2, 300 + TAP_SLOP_PX + 5, 200);
    expect(run(ti, tw, ctx).s.outcome.kind).toBe("none");
  });

  it("a tap that ends over the UI does nothing", () => {
    const ti = new TouchInput();
    const tw = new TouchWorld();
    ti.down(1, 300, 200);
    run(ti, tw, ctxOf({ placing: false }));
    ti.up(1, 300, 200);
    expect(run(ti, tw, ctxOf({ placing: false, isOverUi: () => true })).s.outcome.kind).toBe("none");
  });

  it("two fingers give a pinch result and never a tap or place; one finger gives no pinch", () => {
    const ti = new TouchInput();
    const tw = new TouchWorld();
    const ctx = ctxOf({ placing: false });
    ti.down(1, 300, 200);
    expect(run(ti, tw, ctx).s.pinch).toBeNull();
    ti.move(1, 340, 230);
    expect(run(ti, tw, ctx).s.pinch).toBeNull(); // one finger never pans
    ti.down(2, 500, 200);
    run(ti, tw, ctx);
    ti.move(1, 300, 200);
    ti.move(2, 560, 200);
    const r = run(ti, tw, ctx);
    expect(r.s.pinch).not.toBeNull();
    expect(r.s.pinch!.zoomFactor).toBeGreaterThan(1);
    ti.up(1, 300, 200);
    ti.up(2, 560, 200);
    const kinds = [run(ti, tw, ctx).s.outcome.kind, run(ti, tw, ctx).s.outcome.kind];
    expect(kinds).toEqual(["none", "none"]);
  });
});

describe("tap select + SELL", () => {
  it("pickAt: exact cell, nearby tower within the finger radius, the Core, nothing", () => {
    const s = newGame();
    const t = place(s, TowerType.Normal, 3, -1);
    expect(pickAt(s, { x: 3.5, y: -0.5 }, 1)).toEqual({ kind: "tower", towerId: t.id });
    expect(pickAt(s, { x: 4.3, y: -0.2 }, 1)).toEqual({ kind: "tower", towerId: t.id }); // next cell, within 1 unit
    expect(pickAt(s, { x: 8.5, y: -0.5 }, 1)).toBeNull();
    expect(pickAt(s, { x: 16.5, y: -0.5 }, 1)).toEqual({ kind: "core" });
    expect(pickAt(s, { x: 18.5, y: -0.5 }, 1)).toEqual({ kind: "core" }); // within 1 unit of the Core's edge
    expect(isCoreCell({ x: 16, y: -1 })).toBe(true);
    expect(isCoreCell({ x: 15, y: -1 })).toBe(false);
  });

  it("resolveTap: select, tap again to deselect, switch, empty ground clears", () => {
    expect(resolveTap(null, { kind: "tower", towerId: 1 })).toEqual({ kind: "tower", towerId: 1 });
    expect(resolveTap({ kind: "tower", towerId: 1 }, { kind: "tower", towerId: 1 })).toBeNull();
    expect(resolveTap({ kind: "tower", towerId: 1 }, { kind: "tower", towerId: 2 })).toEqual({ kind: "tower", towerId: 2 });
    expect(resolveTap({ kind: "tower", towerId: 1 }, { kind: "core" })).toEqual({ kind: "core" });
    expect(resolveTap({ kind: "core" }, { kind: "core" })).toBeNull();
    expect(resolveTap({ kind: "tower", towerId: 1 }, null)).toBeNull();
  });

  it("SELL is offered only where the core would sell: Setup, built this wave (or an Outpost), own tower in CO-OP; the refund is the build cost", () => {
    const s = newGame();
    const t = place(s, TowerType.Normal, 3, -1);
    expect(sellOffer(s, t.id, 0)).toEqual({ refund: t.buildCost });
    const outpost = place(s, TowerType.Barricade, 6, -1);
    expect(sellOffer(s, outpost.id, 0)).toEqual({ refund: outpost.buildCost });
    s.phase = GamePhase.Defense;
    expect(sellOffer(s, t.id, 0)).toBeNull();
    s.phase = GamePhase.Setup;
    t.placedWave = s.wave - 1; // from an earlier wave: no refund
    expect(sellOffer(s, t.id, 0)).toBeNull();
    expect(sellOffer(s, outpost.id, 0)).not.toBeNull(); // Outposts are exempt
    expect(sellOffer(s, 9999, 0)).toBeNull();
    s.isCoop = true;
    outpost.ownerId = 1;
    expect(sellOffer(s, outpost.id, 0)).toBeNull(); // the partner's tower
    expect(sellOffer(s, outpost.id, 1)).not.toBeNull();
  });

  it("the SELL button command really sells and refunds (offer matches the core)", () => {
    const s = newGame();
    const t = place(s, TowerType.Normal, 3, -1);
    const before = s.cost;
    const offer = sellOffer(s, t.id, 0)!;
    expect(applyCommand(s, { type: "sellTower", towerId: t.id }, 0).ok).toBe(true);
    expect(s.cost).toBe(before + offer.refund);
    expect(sellOffer(s, t.id, 0)).toBeNull();
  });

  it("sellButtonPos: above the tower, below when there is no room, clamped into the usable area", () => {
    const usable = { x0: 0, y0: 40, x1: 800, y1: 340 };
    const above = sellButtonPos({ x: 400, y: 200 }, usable, 20);
    expect(above.y).toBeLessThan(200);
    const below = sellButtonPos({ x: 400, y: 50 }, usable, 20);
    expect(below.y).toBeGreaterThan(50);
    const edge = sellButtonPos({ x: 2, y: 200 }, usable, 20);
    expect(edge.x).toBe(48);
    const bottom = sellButtonPos({ x: 400, y: 339 }, usable, 20);
    expect(bottom.y + 44).toBeLessThanOrEqual(340);
  });
});

describe("phone behaviour: portrait, background, compact labels, tutorial", () => {
  class Mem implements KeyValueStore {
    m = new Map<string, string>();
    getItem(k: string): string | null {
      return this.m.get(k) ?? null;
    }
    setItem(k: string, v: string): void {
      this.m.set(k, v);
    }
    removeItem(k: string): void {
      this.m.delete(k);
    }
  }
  const make = () => {
    const session = new Session(1);
    const mem = new Mem();
    const flow = new Flow({ session, store: new SaveStore(mem), now: () => "2026-12-08T00:00:00.000Z", newSeed: () => 1 });
    return { session, flow, mem };
  };

  it("portrait blocks the single-player simulation and input; CO-OP only blocks input", () => {
    const { session, flow } = make();
    flow.skipTutorial = true;
    flow.clickStart();
    expect(session.blocked).toBe(false);
    flow.setPortrait(true);
    expect(session.blocked).toBe(true);
    expect(flow.blocking).toBe(true);
    flow.setPortrait(false);
    expect(session.blocked).toBe(false);
    expect(flow.blocking).toBe(false);
    flow.coop = true;
    flow.setPortrait(true);
    expect(session.blocked).toBe(false); // the shared match cannot stop
    expect(flow.blocking).toBe(true);
  });

  it("the portrait block survives a phase change (Flow.syncBlocked does not undo it)", () => {
    const { session, flow } = make();
    flow.skipTutorial = true;
    flow.clickStart();
    flow.setPortrait(true);
    session.dispatch({ type: "startWave" }); // blocked sim, but the command still goes through the core
    flow.openPause();
    flow.closePause();
    expect(session.blocked).toBe(true);
  });

  it("page hidden: single player pauses; in Setup it also saves; CO-OP does nothing", () => {
    const { session, flow, mem } = make();
    flow.skipTutorial = true;
    flow.clickStart();
    mem.m.clear();
    flow.onPageHidden();
    expect(session.paused).toBe(true);
    expect(mem.m.size).toBe(1); // saved during Setup
    session.paused = false;
    session.dispatch({ type: "startWave" });
    mem.m.clear();
    flow.onPageHidden();
    expect(session.paused).toBe(true);
    expect(mem.m.size).toBe(0); // Defense: no save
    const c = make();
    c.flow.enterCoopGame(c.session.state);
    c.flow.onPageHidden();
    expect(c.session.paused).toBe(false);
  });

  it("compact card labels: cost, remaining count, unlock wave; the PC labels are unchanged", () => {
    const s = newGame();
    const cost = (t: TowerType) => cardLabelCompact(s, t);
    expect(cost(TowerType.Normal)).toBe("2");
    expect(cost(TowerType.Healer)).toBe("W3");
    expect(cost(TowerType.Barricade)).toBe("3");
    expect(cardLabel(s, TowerType.Normal)).toBe("Tower (Cost: 2)");
  });

  it("tutorial: touch wording replaces the placing / selling / range / HP pages only", () => {
    const touch = new Tutorial();
    touch.touch = true;
    touch.begin({ wave: 1, phase: GamePhase.Setup }, false);
    const pc = new Tutorial();
    pc.begin({ wave: 1, phase: GamePhase.Setup }, false);
    const texts = (tu: Tutorial): string[] => {
      const out: string[] = [];
      for (let i = 0; i < tu.pageCount; i++) {
        out.push(tu.text);
        tu.next();
      }
      return out;
    };
    const a = texts(touch);
    const b = texts(pc);
    expect(a.length).toBe(b.length);
    const changed = a.map((x, i) => x !== b[i]);
    expect(changed).toEqual([false, true, true, true, false, false, false, false, false, false]);
    expect(a[1]).toMatch(/Tap a card/);
    expect(a[2]).toMatch(/SELL/);
    expect(b[1]).toMatch(/left-click/); // PC text is unchanged
    expect(tutorialPageText("tut.defense.1", true)).toMatch(/Tap/);
    expect(tutorialPageText("tut.defense.1", false)).toMatch(/Hover/);
    for (const text of a) expect(text).not.toMatch(/right-click|left-click|hover/i);
  });

  it("InputMode: coarse pointer / ?touch=1 / ?mobile=1 set mobileUi; ?touch=1 forces finger mode", () => {
    initInputMode({ search: "", coarse: false });
    expect([InputMode.mobileUi, InputMode.isTouch, InputMode.forceTouch]).toEqual([false, false, false]);
    initInputMode({ search: "", coarse: true });
    expect([InputMode.mobileUi, InputMode.isTouch]).toEqual([true, true]);
    setTouching(false);
    expect(InputMode.isTouch).toBe(false);
    initInputMode({ search: "?touch=1", coarse: false });
    expect([InputMode.mobileUi, InputMode.isTouch, InputMode.forceTouch]).toEqual([true, true, true]);
    setTouching(false);
    expect(InputMode.isTouch).toBe(true); // forced
    initInputMode({ search: "?mobile=1", coarse: false });
    expect([InputMode.mobileUi, InputMode.forceTouch]).toEqual([true, false]);
    initInputMode({ search: "", coarse: false });
  });
});
