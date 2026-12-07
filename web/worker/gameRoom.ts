/**
 * Durable Object adapter around Room: WebSocket Hibernation, the room record and the idle alarm.
 * No game logic: frames are forwarded verbatim to the other seat. Storage is written only on join / leave / alarm
 * (never per relayed frame), so the cost is the relayed messages themselves (1 billed request per 20 frames).
 */
import { DurableObject } from "cloudflare:workers";
import { CLOSE, PING, PONG, PROTOCOL_VERSION } from "../src/shared/protocol";
import type { RoomErrorCode, ServerMessage } from "../src/shared/protocol";
import type { Env } from "./env";
import { newRoomData, Room } from "./room";
import type { RoomData, Seat } from "./room";

const STORAGE_KEY = "room";

/** Kept on each socket so it survives hibernation. seat null = refused socket. */
interface Attachment {
  readonly seat: Seat | null;
}

const ERROR_TEXT: Record<RoomErrorCode, string> = {
  bad_code: "Bad room code",
  not_found: "Room not found",
  room_full: "Room is full",
  too_large: "Message too large",
};

function send(ws: WebSocket, msg: ServerMessage): void {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // closing; webSocketClose handles it
  }
}

function close(ws: WebSocket, code: number, reason: string): void {
  try {
    ws.close(code, reason);
  } catch {
    // already closed
  }
}

export class GameRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  /** Claims this code for a new room. False if it is already in use. */
  async reserve(code: string): Promise<boolean> {
    if (await this.load()) return false;
    await this.save(new Room(newRoomData(code, Date.now())));
    return true;
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    const room = await this.load();
    const joined = room ? room.join(Date.now()) : ({ ok: false, error: "not_found" } as const);
    this.ctx.acceptWebSocket(server);
    if (!room || !joined.ok) {
      // accept first: a browser cannot read the reason of a rejected HTTP upgrade
      server.serializeAttachment({ seat: null } satisfies Attachment);
      const error: RoomErrorCode = joined.ok ? "not_found" : joined.error;
      send(server, { t: "error", code: error, message: ERROR_TEXT[error] });
      close(server, CLOSE.refused, "refused");
      return new Response(null, { status: 101, webSocket: client });
    }
    server.serializeAttachment({ seat: joined.seat } satisfies Attachment);
    send(server, { t: "seat", code: room.data.code, seat: joined.seat, peer: joined.peerPresent, v: PROTOCOL_VERSION });
    if (joined.peerPresent) for (const ws of this.sockets(joined.seat === 0 ? 1 : 0)) send(ws, { t: "peer", present: true });
    await this.save(room);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const seat = this.seatOf(ws);
    if (seat === null || typeof raw !== "string") return;
    // Seat occupancy is stored; load is a single cached storage read, and nothing is written here.
    const room = await this.load();
    if (!room) return close(ws, CLOSE.roomClosed, "room closed");
    const r = room.route(seat, raw);
    if (r === null) return;
    if ("error" in r) return send(ws, { t: "error", code: r.error, message: ERROR_TEXT[r.error] });
    for (const peer of this.sockets(r.to)) {
      try {
        peer.send(raw);
      } catch {
        // peer is closing
      }
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.dropped(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.dropped(ws);
  }

  override async alarm(): Promise<void> {
    const room = await this.load();
    if (!room) return;
    room.tick(Date.now(), this.ctx.getWebSockets().length);
    await this.commit(room);
  }

  private async dropped(ws: WebSocket): Promise<void> {
    const seat = this.seatOf(ws);
    ws.serializeAttachment({ seat: null } satisfies Attachment);
    close(ws, 1000, "bye");
    if (seat === null) return;
    if (this.sockets(seat).length > 0) return;
    const room = await this.load();
    if (!room) return;
    const r = room.leave(seat, Date.now());
    if (r.notifyPeer) for (const p of this.sockets(seat === 0 ? 1 : 0)) send(p, { t: "peer", present: false });
    await this.commit(room);
  }

  private seatOf(ws: WebSocket): Seat | null {
    return (ws.deserializeAttachment() as Attachment | null)?.seat ?? null;
  }

  private sockets(seat: Seat): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => this.seatOf(ws) === seat);
  }

  private async load(): Promise<Room | null> {
    const data = await this.ctx.storage.get<RoomData>(STORAGE_KEY);
    return data ? new Room(data) : null;
  }

  private async save(room: Room): Promise<void> {
    await this.ctx.storage.put(STORAGE_KEY, room.data);
    const next = room.nextDeadline(Date.now());
    if (next !== null) await this.ctx.storage.setAlarm(next);
  }

  /** Persists the room, or deletes everything (and closes every socket) once it is closed. */
  private async commit(room: Room): Promise<void> {
    if (room.closed) {
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      for (const ws of this.ctx.getWebSockets()) close(ws, CLOSE.roomClosed, "room closed");
      return;
    }
    await this.save(room);
  }
}
