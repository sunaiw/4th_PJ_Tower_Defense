// CO-OP lobby + match orchestration (DOM-free). Room code create / join, two seats, ability loadout + ready, host Start,
// then the host / client halves. Any disconnect ends the match with a message (no mid-match reconnection, as in Unity).
import { createGame, type GameState, OperatorAbilityType } from "../core";
import type { Session } from "../session";
import { PROTOCOL_VERSION, normalizeCode } from "../shared/protocol";
import type { Loadout, PeerMessage, ServerMessage } from "../shared/protocol";
import { ClientMirror } from "./client";
import { RoomConnection, createRoomCode, type ConnectionHandlers, type SocketLike } from "./connection";
import { CoopHost } from "./host";
import { CLOSE } from "../shared/protocol";

/** English text per server error code (the worker's own message is only a fallback). */
const ROOM_ERROR_TEXT: Readonly<Record<string, string>> = {
  bad_code: "Bad room code",
  not_found: "Room not found",
  room_full: "Room is full",
  too_large: "Message too large",
};

export type CoopPhase = "off" | "connecting" | "lobby" | "playing" | "ended";

/** Default loadouts (OperatorAbilityManager player1Loadout / player2Loadout). */
export const DEFAULT_LOADOUTS: readonly [Loadout, Loadout] = [
  [OperatorAbilityType.Overcharge, OperatorAbilityType.FieldRepair],
  [OperatorAbilityType.FreezeZone, OperatorAbilityType.TauntBeacon],
];

export interface CoopDeps {
  session: Session;
  /** called when the match starts (flow enters the game screen without tutorial / saves) */
  onMatchStart(state: GameState): void;
  /** relayed host events / local toasts */
  now?: () => number;
  createSocket?: (url: string) => SocketLike;
  fetchFn?: typeof fetch;
  newSeed?: () => number;
}

/** AbilityLoadoutUI rules: exactly 2 distinct abilities per player (a loadout is always a valid pair here). */
export function isValidLoadout(l: Loadout): boolean {
  return l[0] !== l[1];
}

export class CoopManager {
  phase: CoopPhase = "off";
  /** 0 = host, 1 = client, null before the seat message */
  seat: 0 | 1 | null = null;
  code = "";
  peerPresent = false;
  myLoadout: Loadout;
  myReady = false;
  peerLoadout: Loadout;
  peerReady = false;
  /** message for the lobby (errors) and the end-of-match screen */
  message = "";
  host: CoopHost | null = null;
  mirror: ClientMirror | null = null;
  private conn: RoomConnection | null = null;
  private listeners: (() => void)[] = [];

  constructor(private readonly deps: CoopDeps) {
    this.myLoadout = DEFAULT_LOADOUTS[0];
    this.peerLoadout = DEFAULT_LOADOUTS[1];
  }

  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  private changed(): void {
    for (const l of this.listeners) l();
  }

  get isHost(): boolean {
    return this.seat === 0;
  }

  get active(): boolean {
    return this.phase !== "off";
  }

  /** Both seats are ready (the host presses Start once the client is ready; the host itself needs no ready flag). */
  get canStart(): boolean {
    return this.phase === "lobby" && this.isHost && this.peerPresent && this.peerReady && isValidLoadout(this.myLoadout) && isValidLoadout(this.peerLoadout);
  }

  // ---------------------------------------------------------------- entering a room
  async createRoom(): Promise<void> {
    this.reset("connecting");
    try {
      const code = await createRoomCode(this.deps.fetchFn);
      this.connect(code);
    } catch (e) {
      this.fail(e instanceof Error ? e.message : "Could not create a room");
    }
  }

  joinRoom(input: string): void {
    const code = normalizeCode(input);
    this.reset("connecting");
    if (!code) return this.fail("Enter the 6-character room code");
    this.connect(code);
  }

  private reset(phase: CoopPhase): void {
    this.conn?.close();
    this.conn = null;
    this.phase = phase;
    this.seat = null;
    this.code = "";
    this.peerPresent = false;
    this.myReady = false;
    this.peerReady = false;
    this.message = "";
    this.host = null;
    this.mirror = null;
    this.myLoadout = DEFAULT_LOADOUTS[0];
    this.peerLoadout = DEFAULT_LOADOUTS[1];
    this.changed();
  }

  private fail(message: string): void {
    this.conn?.close();
    this.conn = null;
    this.phase = "ended";
    this.message = message;
    this.changed();
  }

  private connect(code: string): void {
    const handlers: ConnectionHandlers = {
      onServer: (m) => this.onServer(m),
      onPeer: (m) => this.onPeer(m),
      onClose: (c) => this.onClose(c),
    };
    this.code = code;
    this.conn = new RoomConnection(code, handlers, this.deps.createSocket);
    this.changed();
  }

  // ---------------------------------------------------------------- messages
  private onServer(m: ServerMessage): void {
    if (m.t === "seat") {
      if (m.v !== PROTOCOL_VERSION) return this.fail("Version mismatch: reload the page");
      this.seat = m.seat;
      this.code = m.code;
      this.peerPresent = m.peer;
      this.phase = "lobby";
      // the default loadout of the seat (Blue / Orange defaults)
      this.myLoadout = DEFAULT_LOADOUTS[m.seat];
      this.peerLoadout = DEFAULT_LOADOUTS[m.seat === 0 ? 1 : 0];
      this.sendLobby();
    } else if (m.t === "peer") {
      this.peerPresent = m.present;
      if (m.present) this.sendLobby();
      else if (this.phase === "playing") return this.end("Your partner disconnected. The match is over.");
      else this.peerReady = false;
    } else if (m.t === "error") {
      return this.fail(ROOM_ERROR_TEXT[m.code] ?? m.message); // the client words it from the code (translated by tm() when shown)
    }
    this.changed();
  }

  private onPeer(m: PeerMessage): void {
    const now = (this.deps.now ?? (() => performance.now()))();
    if (this.phase === "lobby") {
      if (m.t === "lobby") {
        this.peerLoadout = m.loadout;
        this.peerReady = m.ready;
        this.changed();
      } else if (m.t === "start" && this.seat === 1) {
        if (m.v !== PROTOCOL_VERSION) return this.fail("Version mismatch: reload the page");
        this.beginClient(m.seed, m.loadouts);
      }
      return;
    }
    if (this.phase !== "playing") return;
    if (this.host) this.host.onPeer(m, now);
    else if (this.mirror) {
      const events = this.mirror.onPeer(m);
      this.deps.session.deliver(events);
      if (this.mirror.hostBye !== null) this.end(this.mirror.hostBye);
    }
  }

  private onClose(code: number): void {
    if (this.phase === "ended" || this.phase === "off") return;
    this.conn = null;
    if (code === CLOSE.refused) return; // an error message already explained it
    this.end(this.phase === "playing" ? "Connection lost. The match is over." : "Disconnected from the room.");
  }

  // ---------------------------------------------------------------- lobby actions
  setLoadout(l: Loadout): void {
    if (this.phase !== "lobby" || !isValidLoadout(l)) return;
    this.myLoadout = l;
    this.myReady = false; // changing the loadout cancels ready
    this.sendLobby();
    this.changed();
  }

  toggleReady(): void {
    if (this.phase !== "lobby") return;
    this.myReady = !this.myReady;
    this.sendLobby();
    this.changed();
  }

  private sendLobby(): void {
    this.conn?.send({ t: "lobby", loadout: this.myLoadout, ready: this.myReady });
  }

  /** Host: start the match. Seat 0's loadout is the host's, seat 1's the client's. */
  start(): boolean {
    if (!this.canStart || !this.conn) return false;
    const seed = (this.deps.newSeed ?? (() => Date.now() >>> 0))();
    const loadouts: readonly [Loadout, Loadout] = [this.myLoadout, this.peerLoadout];
    this.conn.send({ t: "start", v: PROTOCOL_VERSION, seed, loadouts });
    this.beginHost(seed, loadouts);
    return true;
  }

  private beginHost(seed: number, loadouts: readonly [Loadout, Loadout]): void {
    const s = this.deps.session;
    const state = createGame({ seed, coop: true, loadouts: [[...loadouts[0]], [...loadouts[1]]] });
    s.role = "host";
    s.playerId = 0;
    s.sendCommand = null;
    s.mirrorTick = null;
    this.host = new CoopHost(s, (m) => this.conn?.send(m));
    this.phase = "playing";
    this.deps.onMatchStart(state);
    this.changed();
  }

  private beginClient(seed: number, loadouts: readonly [Loadout, Loadout]): void {
    const s = this.deps.session;
    const state = createGame({ seed, coop: true, loadouts: [[...loadouts[0]], [...loadouts[1]]] });
    this.mirror = new ClientMirror(s, (m) => this.conn?.send(m), this.deps.now);
    this.phase = "playing";
    this.deps.onMatchStart(state);
    this.changed();
  }

  /** Per frame while playing: the host sends its snapshots, both sides send the cursor. */
  tick(nowMs: number, cursor: { x: number; y: number } | null): void {
    if (this.phase !== "playing") return;
    this.sendCursor(nowMs, cursor);
    if (this.host) this.host.tick(nowMs, cursor ? [cursor.x, cursor.y] : null);
  }

  private lastCursorSent = -Infinity;
  private lastCursor: { x: number; y: number; vis: boolean } | null = null;

  /** CoopCursorSync: client -> host (the host's own cursor travels inside the snapshot). Moved-only at 10 Hz + 0.5 s keep-alive. */
  private sendCursor(nowMs: number, cursor: { x: number; y: number } | null): void {
    if (!this.mirror) return;
    const cur = cursor ? { x: cursor.x, y: cursor.y, vis: true } : { x: 0, y: 0, vis: false };
    const since = nowMs - this.lastCursorSent;
    const moved = !this.lastCursor || this.lastCursor.vis !== cur.vis || Math.hypot(cur.x - this.lastCursor.x, cur.y - this.lastCursor.y) > 0.02;
    if (since < 100 || (!moved && since < 500)) return;
    this.lastCursorSent = nowMs;
    this.lastCursor = cur;
    this.conn?.send({ t: "cur", x: Math.round(cur.x * 100) / 100, y: Math.round(cur.y * 100) / 100, vis: cur.vis });
  }

  /** The partner's cursor in world coordinates, or null when it is stale (1.5 s without news) or hidden. */
  peerCursor(nowMs: number): { x: number; y: number } | null {
    const c = this.host?.peerCursor ?? this.mirror?.peerCursor ?? null;
    return c && nowMs - c.at < 1500 ? { x: c.x, y: c.y } : null;
  }

  // ---------------------------------------------------------------- leaving
  /** The player leaves (title button / game over TITLE). */
  leave(): void {
    if (this.host && this.conn) this.conn.send({ t: "bye", reason: "The host left the match." });
    this.conn?.close();
    this.conn = null;
    this.host = null;
    this.mirror = null;
    this.phase = "off";
    this.changed();
  }

  /** Match ended without the local player asking (disconnect / host bye). */
  private end(message: string): void {
    this.conn?.close();
    this.conn = null;
    this.phase = "ended";
    this.message = message;
    this.changed();
  }

  /** Host: announces the end of a finished match (game over) so the client can show it; the sockets stay until leave(). */
  get over(): boolean {
    return this.phase === "ended";
  }
}
