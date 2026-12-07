// Finger bookkeeping between DOM pointer events and the per-frame TouchGesture. No DOM: the controller feeds events in.
import { TouchGesture, type Vec2 } from "./touchGesture";

interface Tracked {
  x: number;
  y: number;
  seen: boolean;
  ended: boolean;
}

/** What one frame of touch looks like to the world input. */
export interface TouchFrame {
  down: boolean;
  held: boolean;
  /** the finger lifted this frame and the gesture was not cancelled */
  up: boolean;
  /** a second finger landed / the browser took the pointer / the gesture was interrupted: drop whatever the finger was doing */
  cancelled: boolean;
  multi: boolean;
  pos: Vec2;
  /** valid two-finger values this frame */
  pair: { prevCenter: Vec2; center: Vec2; zoomFactor: number } | null;
  count: number;
}

export class TouchInput {
  readonly gesture = new TouchGesture();
  private readonly fingers = new Map<number, Tracked>();
  private cancelled = false;
  /** where the most recent finger lifted (the lift position can differ from the last frame's position) */
  private lastUp: Vec2 | null = null;

  down(id: number, x: number, y: number): void {
    this.fingers.set(id, { x, y, seen: false, ended: false });
  }

  move(id: number, x: number, y: number): void {
    const f = this.fingers.get(id);
    if (f && !f.ended) {
      f.x = x;
      f.y = y;
    }
  }

  up(id: number, x: number, y: number): void {
    const f = this.fingers.get(id);
    if (!f) return;
    f.x = x;
    f.y = y;
    f.ended = true;
  }

  /** The browser took the pointer (pointercancel): not a release. */
  cancel(id: number): void {
    if (this.fingers.delete(id)) this.cancelled = true;
  }

  /** Something else interfered (e.g. another finger touched a HUD button): abandon the current one-finger action. */
  interrupt(): void {
    if (this.fingers.size > 0) this.cancelled = true;
  }

  clear(): void {
    if (this.fingers.size > 0) this.cancelled = true;
    this.fingers.clear();
  }

  get active(): boolean {
    return this.fingers.size > 0;
  }

  /** Advances one frame. A finger that went down and up inside one frame is still reported this frame (its up comes next frame). */
  step(): TouchFrame {
    const list: { id: number; x: number; y: number }[] = [];
    for (const [id, f] of this.fingers) {
      if (f.ended && f.seen) {
        this.lastUp = { x: f.x, y: f.y };
        this.fingers.delete(id);
        continue;
      }
      f.seen = true;
      list.push({ id, x: f.x, y: f.y });
    }
    const g = this.gesture;
    g.update(list);
    const frame: TouchFrame = {
      down: g.primaryDown,
      held: g.primaryHeld,
      up: g.primaryUp && !this.cancelled,
      cancelled: g.multiStarted || this.cancelled,
      multi: g.multi,
      pos: g.primaryUp && this.lastUp ? { ...this.lastUp } : { x: g.primaryPosition.x, y: g.primaryPosition.y },
      pair: g.pairValid ? { prevCenter: g.prevCenter, center: g.center, zoomFactor: g.zoomFactor } : null,
      count: g.count,
    };
    this.cancelled = false;
    return frame;
  }
}
