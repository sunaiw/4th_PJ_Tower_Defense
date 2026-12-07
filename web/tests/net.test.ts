// P6 net layer: protocol validation, snapshot round trip + size, and a two-player loopback (CoopManager x2 over a fake room).
import { describe, expect, it } from "vitest";
import { FIXED_DT, createGame, runSteps, step, type GameState } from "../src/core";
import { spawnEnemy } from "../src/core/enemies";
import { createTower } from "../src/core/towers";
import { EnemyKind, GamePhase, TowerType } from "../src/core/types";
import { buildSnapshot, applySnapshot, eventsToWire } from "../src/net/snapshot";
import { CoopManager } from "../src/net/coop";
import type { SocketLike } from "../src/net/connection";
import { Session } from "../src/session";
import { Room, newRoomData } from "../worker/room";
import { isValidCommand, parsePeerMessage, normalizeCode, randomCode, PROTOCOL_VERSION, type WireSnapshot } from "../src/shared/protocol";

// ---------------------------------------------------------------- protocol
describe("protocol", () => {
  it("validates commands and rejects junk", () => {
    expect(isValidCommand({ type: "placeTower", towerType: 0, cell: { x: 1, y: 2 } })).toBe(true);
    expect(isValidCommand({ type: "respondUnion", approve: true })).toBe(true);
    expect(isValidCommand({ type: "placeTower", towerType: 0, cell: { x: "a", y: 2 } })).toBe(false);
    expect(isValidCommand({ type: "nope" })).toBe(false);
    expect(isValidCommand(null)).toBe(false);
  });
  it("parses peer messages, ignores garbage", () => {
    expect(parsePeerMessage('{"t":"cur","x":1,"y":2,"vis":true}')).not.toBeNull();
    expect(parsePeerMessage("not json")).toBeNull();
    expect(parsePeerMessage('{"t":"cmd","id":1,"cmd":{"type":"evil"}}')).toBeNull();
  });
  it("room codes normalise (case, spaces, ambiguous chars)", () => {
    const c = randomCode(() => 7);
    expect(normalizeCode(` ${c.toLowerCase()} `)).toBe(c);
    expect(normalizeCode("")).toBeNull();
  });
});

// ---------------------------------------------------------------- snapshot
function wave16State(): GameState {
  const s = createGame({ seed: 7, coop: true });
  s.wave = 16;
  s.phase = GamePhase.Defense;
  // a plausible Wave-16 board: ~45 towers and ~60 enemies
  let n = 0;
  for (let x = -10; x < 14 && n < 45; x += 2) {
    for (let y = -6; y < 7 && n < 45; y += 2) {
      const type = [TowerType.Normal, TowerType.Tank, TowerType.Splash, TowerType.Frost, TowerType.Healer][n % 5]!;
      const t = createTower(s, type, { x, y }, n % 2);
      if (t) n++;
    }
  }
  const kinds = [EnemyKind.Normal, EnemyKind.Fast, EnemyKind.Heavy, EnemyKind.Bomber];
  for (let i = 0; i < 60; i++) spawnEnemy(s, kinds[i % kinds.length]!, { x: -12 + (i % 30), y: -3 + (i % 7) }, 0);
  return s;
}

describe("snapshot", () => {
  it("round-trips towers / enemies / core state", () => {
    const a = createGame({ seed: 3, coop: true });
    createTower(a, TowerType.Barricade, { x: 4, y: 0 }, 1);
    runSteps(a, 120);
    const snap = JSON.parse(JSON.stringify(buildSnapshot(a, [1.5, 2.5]))) as WireSnapshot;
    const b = createGame({ seed: 3, coop: true });
    applySnapshot(b, snap);
    expect(b.towers.length).toBe(a.towers.length);
    expect(b.towers[0]!.ownerId).toBe(1);
    expect(b.wave).toBe(a.wave);
    expect(b.life).toBeCloseTo(a.life, 1);
    expect(b.coop.personalCost).toEqual(a.coop.personalCost);
    expect(snap.cursor).toEqual([1.5, 2.5]);
  });

  it("Wave-16-like snapshot size (recorded in spec.md)", () => {
    const s = wave16State();
    const msg = JSON.stringify({ t: "snap", s: buildSnapshot(s, [1, 2]), fire: eventsToWire([]).fire, ev: [] });
    const fire = Array.from({ length: 20 }, (_, i) => [i, i, 1.23, 4.56]);
    const withFire = JSON.stringify({ t: "snap", s: buildSnapshot(s, [1, 2]), fire, ev: [] });
    console.log(`SNAPSHOT_SIZE towers=${s.towers.length} enemies=${s.enemies.length} bytes=${msg.length} withFire20=${withFire.length}`);
    expect(s.towers.length).toBeGreaterThan(30);
    expect(s.enemies.length).toBeGreaterThan(50);
    expect(msg.length).toBeLessThan(32 * 1024); // far below MAX_FRAME_CHARS (128 KiB)
  });
});

// ---------------------------------------------------------------- loopback (fake DO using the real Room state machine)
class FakeSocket implements SocketLike {
  onopen: ((ev?: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;
  peer: FakeSocket | null = null;
  seat = -1;
  constructor(private hub: Hub) {}
  send(data: string): void {
    this.hub.relay(this, data);
  }
  close(): void {
    this.hub.leave(this);
  }
}

class Hub {
  room = new Room(newRoomData("ABCDEF", 0));
  socks: FakeSocket[] = [];
  create = (): FakeSocket => {
    const s = new FakeSocket(this);
    queueMicrotask(() => {
      const r = this.room.join(0);
      if (!r.ok) {
        s.onmessage?.({ data: JSON.stringify({ t: "error", code: r.error, message: r.error }) });
        s.onclose?.({ code: 4001 });
        return;
      }
      s.seat = r.seat;
      this.socks.push(s);
      s.onopen?.();
      s.onmessage?.({ data: JSON.stringify({ t: "seat", code: "ABCDEF", seat: r.seat, peer: r.peerPresent, v: PROTOCOL_VERSION }) });
      const other = this.socks.find((o) => o !== s);
      other?.onmessage?.({ data: JSON.stringify({ t: "peer", present: true }) });
    });
    return s;
  };
  relay(from: FakeSocket, data: string): void {
    const o = this.socks.find((x) => x !== from);
    if (o) queueMicrotask(() => o.onmessage?.({ data }));
  }
  leave(s: FakeSocket): void {
    this.socks = this.socks.filter((x) => x !== s);
    this.room.leave(s.seat as 0 | 1, 0);
    for (const o of this.socks) queueMicrotask(() => o.onmessage?.({ data: JSON.stringify({ t: "peer", present: false }) }));
  }
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

async function startMatch() {
  const hub = new Hub();
  let t = 1000;
  const mk = () => {
    const session = new Session();
    const mgr = new CoopManager({
      session,
      onMatchStart: (st) => session.setState(st),
      now: () => t,
      createSocket: () => hub.create(),
      fetchFn: (async () => new Response(JSON.stringify({ code: "ABCDEF" }))) as typeof fetch,
      newSeed: () => 42,
    });
    return { session, mgr };
  };
  const host = mk();
  const client = mk();
  await host.mgr.createRoom();
  await tick();
  client.mgr.joinRoom("abcdef");
  await tick();
  client.mgr.toggleReady();
  await tick();
  return { hub, host, client, advance: (ms: number) => (t += ms), now: () => t };
}

describe("CoopManager loopback", () => {
  it("seats, ready, start; both sides enter the match", async () => {
    const { host, client } = await startMatch();
    expect(host.mgr.seat).toBe(0);
    expect(client.mgr.seat).toBe(1);
    expect(host.mgr.canStart).toBe(true);
    expect(host.mgr.start()).toBe(true);
    await tick();
    expect(host.mgr.phase).toBe("playing");
    expect(client.mgr.phase).toBe("playing");
    expect(client.session.role).toBe("client");
    expect(client.session.playerId).toBe(1);
    expect(host.session.state.isCoop).toBe(true);
  });

  it("a client placement is applied by the host and mirrored back; the client never steps", async () => {
    const { host, client, advance } = await startMatch();
    host.mgr.start();
    await tick();
    // the client places an Outpost (personal pool of player 1)
    client.session.dispatch({ type: "placeTower", towerType: TowerType.Barricade, cell: { x: 10, y: 0 } });
    await tick();
    expect(host.session.state.towers.some((t) => t.type === TowerType.Barricade && t.ownerId === 1)).toBe(true);
    const clientTick0 = client.session.state.tick;
    advance(150);
    host.mgr.tick(1000 + 150, null);
    await tick();
    expect(client.session.state.towers.some((t) => t.type === TowerType.Barricade && t.ownerId === 1)).toBe(true);
    client.session.update(0.5);
    expect(client.session.state.tick).toBe(clientTick0); // the client never steps the core (state comes from snapshots only)
  });

  it("host-only commands from the client are refused", async () => {
    const { host, client } = await startMatch();
    host.mgr.start();
    await tick();
    client.session.dispatch({ type: "startWave" });
    await tick();
    expect(host.session.state.phase).toBe(GamePhase.Setup);
  });

  it("a disconnect ends the match with a message", async () => {
    const { host, client } = await startMatch();
    host.mgr.start();
    await tick();
    client.mgr.leave();
    await tick();
    expect(host.mgr.phase).toBe("ended");
    expect(host.mgr.message).toMatch(/partner disconnected/i);
  });

  it("a third player is refused", async () => {
    const { hub } = await startMatch();
    const third = new Session();
    const m = new CoopManager({ session: third, onMatchStart: () => {}, createSocket: () => hub.create(), fetchFn: (async () => new Response("{}")) as typeof fetch });
    m.joinRoom("ABCDEF");
    await tick();
    expect(m.phase).toBe("ended");
  });
});

void step;
void FIXED_DT;
