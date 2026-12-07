// One-finger / two-finger logic of the touch world input (pure: no DOM). Consumes TouchFrame (touchInput.ts) and says what to do.
//   - card selected: finger down shows the placement preview (a bit above the finger so the hand does not hide it), moving
//     adjusts it, lifting places. A second finger, or lifting over the HUD, cancels.
//   - nothing to place: a tap (no movement) picks a tower / the Core / empty ground.
//   - two fingers: pinch zoom + pan (the camera does the clamping). One finger never pans.
import { screenToCell, screenToWorld, type Camera } from "../render/camera";
import type { TouchFrame } from "./touchInput";
import type { Vec2 } from "./touchGesture";

/** The preview sits this far above the finger (screen px, independent of the zoom: it is the size of a fingertip). */
export const PLACE_OFFSET_PX = 44;
/** A finger that moved more than this (screen px) between down and up is not a tap. */
export const TAP_SLOP_PX = 10;
/** Tap-pick tolerance in screen px (converted to world units with the camera scale; at least 1 cell). */
export const PICK_RADIUS_PX = 22;

export interface TouchContext {
  camera: Camera;
  /** a tower card is selected and placing is possible: a finger puts down the preview */
  placing: boolean;
  /** is the screen point over the HUD / a button instead of the canvas? (checked when the finger lifts) */
  isOverUi: (x: number, y: number) => boolean;
  /** is (cx, cy) inside the field (preview cells outside are dropped) */
  insideField: (cx: number, cy: number) => boolean;
}

export type TouchOutcome =
  | { kind: "none" }
  /** finger lifted over the field with a card selected */
  | { kind: "place"; cell: { x: number; y: number } }
  /** nothing to place and the finger did not move: a tap at this screen / world position */
  | { kind: "tap"; screen: Vec2; world: Vec2; radiusWorld: number }
  /** a placement in progress was abandoned (second finger, lifted over the UI, browser cancel) */
  | { kind: "cancelled" };

export interface TouchStep {
  outcome: TouchOutcome;
  /** world position of the finger (for the CO-OP cursor); null when no finger is down */
  fingerWorld: Vec2 | null;
  /** pinch result to hand to the camera */
  pinch: { prevCenter: Vec2; center: Vec2; zoomFactor: number } | null;
}

type Mode = "idle" | "placing" | "tap" | "dead";

export class TouchWorld {
  private mode: Mode = "idle";
  private start: Vec2 = { x: 0, y: 0 };
  private moved = false;
  /** the cell the placement preview is on (null = no preview) */
  previewCell: { x: number; y: number } | null = null;

  get previewing(): boolean {
    return this.mode === "placing" && this.previewCell !== null;
  }

  reset(): void {
    this.mode = "idle";
    this.previewCell = null;
    this.moved = false;
  }

  private cellFor(ctx: TouchContext, p: Vec2): { x: number; y: number } | null {
    const c = screenToCell(ctx.camera, p.x, p.y - PLACE_OFFSET_PX);
    return ctx.insideField(c.x, c.y) ? c : null;
  }

  update(f: TouchFrame, ctx: TouchContext): TouchStep {
    let outcome: TouchOutcome = { kind: "none" };
    const wasPlacing = this.mode === "placing";
    const pinch = f.multi && f.pair ? f.pair : null;

    if (f.cancelled) {
      // a second finger / interruption: drop the one-finger action and ignore the finger until everything is lifted
      if (wasPlacing) outcome = { kind: "cancelled" };
      this.reset();
      this.mode = f.count > 0 ? "dead" : "idle";
    }
    if (f.count === 0 && !f.up) {
      if (this.mode === "dead") this.mode = "idle";
      return { outcome, fingerWorld: null, pinch };
    }
    if (f.multi) return { outcome, fingerWorld: screenToWorld(ctx.camera, f.pos.x, f.pos.y), pinch };

    if (this.mode === "dead") {
      if (f.up || f.count === 0) this.mode = "idle";
      return { outcome, fingerWorld: f.count > 0 ? screenToWorld(ctx.camera, f.pos.x, f.pos.y) : null, pinch };
    }

    if (f.down) {
      this.start = f.pos;
      this.moved = false;
      this.mode = ctx.placing ? "placing" : "tap";
    }
    if (this.mode === "placing" && (f.down || f.held)) this.previewCell = this.cellFor(ctx, f.pos);
    if (this.mode === "tap" && f.held && Math.hypot(f.pos.x - this.start.x, f.pos.y - this.start.y) > TAP_SLOP_PX) this.moved = true;

    if (f.up) {
      const overUi = ctx.isOverUi(f.pos.x, f.pos.y);
      if (this.mode === "placing") {
        const cell = this.cellFor(ctx, f.pos);
        outcome = overUi || !cell ? { kind: "cancelled" } : { kind: "place", cell };
      } else if (this.mode === "tap" && !this.moved && !overUi) {
        outcome = {
          kind: "tap",
          screen: f.pos,
          world: screenToWorld(ctx.camera, f.pos.x, f.pos.y),
          radiusWorld: Math.max(1, PICK_RADIUS_PX / ctx.camera.scale),
        };
      }
      this.reset();
      return { outcome, fingerWorld: null, pinch };
    }
    return { outcome, fingerWorld: screenToWorld(ctx.camera, f.pos.x, f.pos.y), pinch };
  }
}
