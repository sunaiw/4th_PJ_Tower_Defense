// CO-OP host (seat 0): runs the core (Session role "host"), applies the client's Command requests with playerId 1,
// and broadcasts a full snapshot + one-shot events at 10 Hz. Unity: CoopCommandManager + CoopStateSyncManager (host side).
import type { Command, GameEvent } from "../core";
import type { Session } from "../session";
import type { PeerMessage } from "../shared/protocol";
import { buildSnapshot, eventsToWire } from "./snapshot";

export const SNAPSHOT_INTERVAL_MS = 100;
/** Cursor messages: at most 10 Hz, only when moved, plus a keep-alive (CoopCursorSync). */
export const CURSOR_INTERVAL_MS = 100;
export const CURSOR_KEEPALIVE_MS = 500;

/** Commands only the host may issue (the client's Wave Start / loadout requests are refused, as Unity hides the buttons). */
const HOST_ONLY: ReadonlySet<Command["type"]> = new Set(["startWave", "setLoadout"]);

export interface CursorSample {
  x: number;
  y: number;
  vis: boolean;
}

export class CoopHost {
  private pending: GameEvent[] = [];
  private lastSnap = -Infinity;
  /** the partner's cursor (world), refreshed by `cur` messages */
  peerCursor: { x: number; y: number; at: number } | null = null;
  snapshotsSent = 0;

  constructor(
    private readonly session: Session,
    private readonly send: (m: PeerMessage) => void,
  ) {
    session.onEvent((e) => this.pending.push(e));
  }

  /** A message from the client. */
  onPeer(m: PeerMessage, nowMs: number): void {
    if (m.t === "cmd") {
      if (HOST_ONLY.has(m.cmd.type)) {
        this.send({ t: "res", id: m.id, ok: false, msg: "Only the host can do that" });
        return;
      }
      const r = this.session.applyRemote(m.cmd, 1);
      this.send({ t: "res", id: m.id, ok: r.ok, msg: r.msg });
    } else if (m.t === "cur") {
      this.peerCursor = m.vis ? { x: m.x, y: m.y, at: nowMs } : null;
    }
  }

  /** Call every frame; sends a snapshot when 100 ms have passed. Returns true if one was sent. */
  tick(nowMs: number, hostCursor: [number, number] | null): boolean {
    if (nowMs - this.lastSnap < SNAPSHOT_INTERVAL_MS) return false;
    this.lastSnap = nowMs;
    const { fire, ev } = eventsToWire(this.pending);
    this.pending = [];
    this.send({ t: "snap", s: buildSnapshot(this.session.state, hostCursor), fire, ev });
    this.snapshotsSent++;
    return true;
  }
}
