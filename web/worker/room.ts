/**
 * Room state machine for one CO-OP room (2 seats). Pure logic with no Cloudflare dependency; the Durable Object
 * (gameRoom.ts) stores `data`, owns the sockets and the alarm. It never looks at game payloads: it only decides who may
 * sit down, who a frame is relayed to and when the room expires.
 */
import { MAX_FRAME_CHARS } from "../src/shared/protocol";
import type { RoomErrorCode } from "../src/shared/protocol";

/** An unused / quiet room is closed after this long without a join or leave and without any open socket at alarm time. */
export const IDLE_MS = 10 * 60_000;
/** Hard upper bound for one room's lifetime (a match is far shorter). */
export const MAX_LIFETIME_MS = 3 * 60 * 60_000;

export type Seat = 0 | 1;

export interface RoomData {
  code: string;
  createdAt: number;
  /** is seat 0 / seat 1 occupied */
  seated: [boolean, boolean];
  /** time of the last join / leave (the idle clock) */
  activeAt: number;
  closed: boolean;
}

export type JoinResult =
  | { readonly ok: true; readonly seat: Seat; readonly peerPresent: boolean }
  | { readonly ok: false; readonly error: RoomErrorCode };

export type LeaveResult = {
  /** the partner (if any) must be told it is alone now */
  readonly notifyPeer: boolean;
  /** the host left: the room is over for good */
  readonly closed: boolean;
};

export function newRoomData(code: string, now: number): RoomData {
  return { code, createdAt: now, seated: [false, false], activeAt: now, closed: false };
}

export class Room {
  constructor(readonly data: RoomData) {}

  get closed(): boolean {
    return this.data.closed;
  }

  /** Seat 0 (host) first, then seat 1; a third player is refused. */
  join(now: number): JoinResult {
    const d = this.data;
    if (d.closed) return { ok: false, error: "not_found" };
    const seat: Seat | null = !d.seated[0] ? 0 : !d.seated[1] ? 1 : null;
    if (seat === null) return { ok: false, error: "room_full" };
    d.seated[seat] = true;
    d.activeAt = now;
    return { ok: true, seat, peerPresent: d.seated[seat === 0 ? 1 : 0] };
  }

  /**
   * A seat disconnected. The host leaving closes the room (the match cannot continue; mid-match reconnection is out of scope).
   * The client leaving frees seat 1 again so another player can join the lobby.
   */
  leave(seat: Seat, now: number): LeaveResult {
    const d = this.data;
    if (!d.seated[seat]) return { notifyPeer: false, closed: d.closed };
    d.seated[seat] = false;
    d.activeAt = now;
    const peer = d.seated[seat === 0 ? 1 : 0];
    if (seat === 0) d.closed = true;
    return { notifyPeer: peer, closed: d.closed };
  }

  /** The seat a frame from `from` is relayed to, or null when the frame must be dropped (too large / nobody there). */
  route(from: Seat, frame: string): { to: Seat } | { error: RoomErrorCode } | null {
    if (frame.length > MAX_FRAME_CHARS) return { error: "too_large" };
    const to: Seat = from === 0 ? 1 : 0;
    return this.data.seated[to] ? { to } : null;
  }

  /**
   * Alarm handler. `openSockets` = live WebSockets of the DO right now. Quiet rooms with nobody connected expire after
   * IDLE_MS; rooms with open sockets (heartbeats) are kept and re-checked later. Returns true when the room was closed.
   */
  tick(now: number, openSockets: number): boolean {
    const d = this.data;
    if (d.closed) return true;
    if (now - d.createdAt >= MAX_LIFETIME_MS) d.closed = true;
    else if (openSockets === 0 && now - d.activeAt >= IDLE_MS) d.closed = true;
    else if (openSockets > 0) d.activeAt = now;
    return d.closed;
  }

  /** When the alarm should fire next (ms epoch); null when closed. */
  nextDeadline(now: number): number | null {
    if (this.data.closed) return null;
    return Math.max(now + 1000, Math.min(this.data.activeAt + IDLE_MS, this.data.createdAt + MAX_LIFETIME_MS));
  }
}
