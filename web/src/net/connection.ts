// WebSocket to the room Durable Object. No reconnection (mid-match reconnection is out of scope, as in Unity):
// a dropped socket is reported once and the match ends.
import { API, CLOSE, PING, parsePeerMessage, parseServerMessage } from "../shared/protocol";
import type { PeerMessage, ServerMessage } from "../shared/protocol";

/** The part of the browser WebSocket used here (tests supply a fake). */
export interface SocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev?: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code: number }) => void) | null;
  onerror?: ((ev?: unknown) => void) | null;
}

export interface ConnectionHandlers {
  onServer(msg: ServerMessage): void;
  onPeer(msg: PeerMessage): void;
  /** the socket closed (code = WebSocket close code; CLOSE.refused / CLOSE.roomClosed are the server's reasons) */
  onClose(code: number): void;
}

/** Keeps the DO socket alive through idle proxies (answered by the DO without waking it). */
export const HEARTBEAT_MS = 20_000;

export function roomUrl(code: string, loc: { protocol: string; host: string } = globalThis.location ?? { protocol: "http:", host: "localhost:8787" }): string {
  return `${loc.protocol === "https:" ? "wss" : "ws"}://${loc.host}${API.room(code)}`;
}

export class RoomConnection {
  private socket: SocketLike | null;
  private beat: ReturnType<typeof setInterval> | null = null;
  private closed = false;

  constructor(
    code: string,
    private readonly handlers: ConnectionHandlers,
    create: (url: string) => SocketLike = (u) => new WebSocket(u) as unknown as SocketLike,
  ) {
    const s = create(roomUrl(code));
    this.socket = s;
    s.onopen = () => {
      this.beat = setInterval(() => this.rawSend(PING), HEARTBEAT_MS);
    };
    s.onmessage = (ev) => {
      if (typeof ev.data !== "string" || ev.data === "pong") return;
      const server = parseServerMessage(ev.data);
      if (server) return this.handlers.onServer(server);
      const peer = parsePeerMessage(ev.data);
      if (peer) this.handlers.onPeer(peer);
    };
    s.onclose = (ev) => this.finish(ev.code);
    s.onerror = () => this.finish(1006);
  }

  private rawSend(data: string): void {
    try {
      this.socket?.send(data);
    } catch {
      // closing
    }
  }

  send(msg: PeerMessage): void {
    this.rawSend(JSON.stringify(msg));
  }

  /** Leaves on purpose (no onClose callback). */
  close(): void {
    this.closed = true;
    this.teardown();
  }

  private teardown(): void {
    if (this.beat) clearInterval(this.beat);
    this.beat = null;
    const s = this.socket;
    this.socket = null;
    if (!s) return;
    s.onopen = s.onmessage = s.onclose = null;
    s.onerror = null;
    try {
      s.close(1000);
    } catch {
      // already closed
    }
  }

  private finish(code: number): void {
    if (this.closed) return;
    this.closed = true;
    this.teardown();
    this.handlers.onClose(code);
  }
}

/** POST /api/room -> room code. */
export async function createRoomCode(fetchFn: typeof fetch = fetch): Promise<string> {
  const res = await fetchFn(API.createRoom, { method: "POST" });
  if (!res.ok) throw new Error("Could not create a room");
  const body = (await res.json()) as { code?: unknown };
  if (typeof body.code !== "string") throw new Error("Could not create a room");
  return body.code;
}

export { CLOSE };
