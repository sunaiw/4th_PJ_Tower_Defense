// CO-OP client (seat 1): a mirror of the host. It never steps the core: snapshots overwrite its GameState, enemy positions
// are interpolated between the last two snapshots (Unity 4-0b-4), tower shots become visual-only bullets, and Commands are
// sent to the host which answers with accept / reject toasts.
import { BULLET_SPEED, type BulletState, type Command, type EnemyState, type GameEvent } from "../core";
import type { Session } from "../session";
import type { PeerMessage, WireFire } from "../shared/protocol";
import { applySnapshot, wireToEvents } from "./snapshot";

/** Expected gap between snapshots; used when only one sample exists. */
const DEFAULT_INTERVAL_MS = 100;
/** A jump larger than this snaps instead of interpolating (RemoteSnapDistance). */
const SNAP_DISTANCE = 3;

interface Track {
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  t0: number;
  dur: number;
}

interface VisualBullet {
  id: number;
  x: number;
  y: number;
  targetId: number;
}

export class ClientMirror {
  private tracks = new Map<number, Track>();
  private bullets: VisualBullet[] = [];
  private nextBulletId = 1;
  private lastSnapAt = 0;
  private nextCmdId = 1;
  /** the host's cursor (world), from the snapshot */
  peerCursor: { x: number; y: number; at: number } | null = null;
  snapshotsReceived = 0;
  /** set when the host says goodbye or the snapshot reports game over */
  hostBye: string | null = null;

  constructor(
    private readonly session: Session,
    private readonly send: (m: PeerMessage) => void,
    private readonly now: () => number = () => performance.now(),
  ) {
    session.role = "client";
    session.playerId = 1;
    session.sendCommand = (cmd: Command) => this.send({ t: "cmd", id: this.nextCmdId++, cmd });
    session.mirrorTick = (dt) => this.update(dt);
  }

  onPeer(m: PeerMessage): GameEvent[] {
    const out: GameEvent[] = [];
    if (m.t === "snap") {
      this.applySnap(m);
      out.push(...wireToEvents(m.ev));
    } else if (m.t === "res") {
      if (m.msg) out.push({ type: "toast", message: m.msg, ownerId: 1 });
    } else if (m.t === "bye") {
      this.hostBye = m.reason;
    }
    return out;
  }

  private applySnap(m: Extract<PeerMessage, { t: "snap" }>): void {
    const t = this.now();
    const interval = this.lastSnapAt > 0 ? Math.min(Math.max(t - this.lastSnapAt, 20), 500) : DEFAULT_INTERVAL_MS;
    this.lastSnapAt = t;
    this.snapshotsReceived++;
    const state = this.session.state;
    const targets = applySnapshot(state, m.s);
    state.events = [];
    // enemy interpolation tracks: previous target -> new target over one snapshot interval
    const next = new Map<number, Track>();
    for (const e of state.enemies) {
      const tg = targets.get(e.id)!;
      const old = this.tracks.get(e.id);
      if (!old || Math.hypot(tg.x - old.tx, tg.y - old.ty) > SNAP_DISTANCE) {
        next.set(e.id, { fx: tg.x, fy: tg.y, tx: tg.x, ty: tg.y, t0: t, dur: interval });
      } else {
        next.set(e.id, { fx: old.tx, fy: old.ty, tx: tg.x, ty: tg.y, t0: t, dur: interval });
      }
    }
    this.tracks = next;
    for (const f of m.fire) this.spawnBullet(f);
    this.peerCursor = m.s.cursor ? { x: m.s.cursor[0], y: m.s.cursor[1], at: t } : null;
  }

  private spawnBullet(f: WireFire): void {
    const state = this.session.state;
    if (!state.towers.some((tw) => tw.id === f[0]) || !state.enemies.some((e) => e.id === f[1])) return; // events and state can disagree
    if (this.bullets.length > 400) return;
    this.bullets.push({ id: this.nextBulletId++, x: f[2], y: f[3], targetId: f[1] });
  }

  /** Per frame: interpolate enemies, move the visual bullets (no damage, ever) and expose them to the renderer. */
  update(realDt: number): void {
    const state = this.session.state;
    const t = this.now();
    const byId = new Map<number, EnemyState>();
    for (const e of state.enemies) {
      byId.set(e.id, e);
      const tr = this.tracks.get(e.id);
      if (!tr) continue;
      const k = Math.min(Math.max((t - tr.t0) / tr.dur, 0), 1);
      e.pos = { x: tr.fx + (tr.tx - tr.fx) * k, y: tr.fy + (tr.ty - tr.fy) * k };
    }
    const dt = Math.min(realDt, 0.1);
    const alive: VisualBullet[] = [];
    for (const b of this.bullets) {
      const e = byId.get(b.targetId);
      if (!e) continue;
      const dx = e.pos.x - b.x;
      const dy = e.pos.y - b.y;
      const d = Math.hypot(dx, dy);
      const step = BULLET_SPEED * dt;
      if (d <= step) continue;
      b.x += (dx / d) * step;
      b.y += (dy / d) * step;
      alive.push(b);
    }
    this.bullets = alive;
    state.bullets = alive.map(
      (b) =>
        ({
          id: b.id,
          pos: { x: b.x, y: b.y },
          speed: BULLET_SPEED,
          damage: 0,
          targetKind: "enemy",
          targetId: b.targetId,
          effects: {} as BulletState["effects"],
        }) satisfies BulletState,
    );
    state.events = [];
  }
}
