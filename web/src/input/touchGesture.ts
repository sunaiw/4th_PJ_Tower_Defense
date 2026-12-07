// Per-frame multi-touch state machine for world input (port of 10th Factory Line TouchGesture / Unity TouchGesture.cs).
// One finger = the primary pointer. A second finger cancels it (multiStarted, no up) until all are lifted,
// while pinch / two-finger pan values come from the two oldest fingers.
export interface Vec2 {
  x: number;
  y: number;
}
export interface Finger {
  id: number;
  x: number;
  y: number;
}

const MIN_DISTANCE = 1;

const mid = (a: Vec2, b: Vec2): Vec2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export class TouchGesture {
  count = 0;
  multi = false;
  multiStarted = false;
  primaryDown = false;
  primaryHeld = false;
  primaryUp = false;
  /** kept at the last known value after the finger lifts */
  primaryPosition: Vec2 = { x: 0, y: 0 };
  /** the two-finger values below are valid this frame */
  pairValid = false;
  center: Vec2 = { x: 0, y: 0 };
  prevCenter: Vec2 = { x: 0, y: 0 };
  distance = 0;
  prevDistance = 0;

  private order: number[] = [];
  private prevPos = new Map<number, Vec2>();
  private prevCount = 0;
  private pairA: number | null = null;
  private pairB: number | null = null;

  /** Zoom factor this frame: fingers moving apart give more than 1 (zoom in). */
  get zoomFactor(): number {
    return this.pairValid && this.distance > MIN_DISTANCE && this.prevDistance > MIN_DISTANCE ? this.distance / this.prevDistance : 1;
  }

  update(fingers: readonly Finger[]): void {
    this.primaryDown = this.primaryUp = this.multiStarted = false;
    this.pairValid = false;

    const cur = new Map<number, Vec2>();
    for (const f of fingers) cur.set(f.id, { x: f.x, y: f.y });

    // keep the arrival order: drop lifted fingers, append new ones
    this.order = this.order.filter((id) => cur.has(id));
    for (const f of fingers) if (!this.order.includes(f.id)) this.order.push(f.id);

    const n = this.order.length;
    this.count = n;

    if (n === 0) {
      if (this.prevCount === 1 && !this.multi) this.primaryUp = true;
      this.multi = false;
      this.primaryHeld = false;
    } else {
      if (n >= 2 && !this.multi) {
        this.multi = true;
        this.multiStarted = true;
      }
      if (this.prevCount === 0 && n === 1) this.primaryDown = true;
      this.primaryHeld = !this.multi;
      if ((n === 1 && !this.multi) || this.prevCount === 0) this.primaryPosition = cur.get(this.order[0])!;
    }

    if (this.multi && n >= 2) {
      const a = this.order[0];
      const b = this.order[1];
      const pa = cur.get(a)!;
      const pb = cur.get(b)!;
      this.center = mid(pa, pb);
      this.distance = Math.hypot(pa.x - pb.x, pa.y - pb.y);
      const qa = this.prevPos.get(a);
      const qb = this.prevPos.get(b);
      if (a === this.pairA && b === this.pairB && qa && qb) {
        this.prevCenter = mid(qa, qb);
        this.prevDistance = Math.hypot(qa.x - qb.x, qa.y - qb.y);
        this.pairValid = true;
      }
      this.pairA = a;
      this.pairB = b;
    } else this.pairA = this.pairB = null;

    this.prevPos = cur;
    this.prevCount = n;
  }
}
