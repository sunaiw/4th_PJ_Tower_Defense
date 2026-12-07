// Room state machine (worker/room.ts): seating, relay routing, leave rules, expiry. No Cloudflare involved.
import { describe, expect, it } from "vitest";
import { IDLE_MS, MAX_LIFETIME_MS, Room, newRoomData } from "../worker/room";
import { CODE_ALPHABET, CODE_LENGTH, MAX_FRAME_CHARS, normalizeCode, randomCode } from "../src/shared/protocol";

const mk = (now = 0) => new Room(newRoomData("ABC234", now));

describe("room seating", () => {
  it("seats the host first (seat 0), then the client, and refuses a third player", () => {
    const r = mk();
    expect(r.join(1)).toEqual({ ok: true, seat: 0, peerPresent: false });
    expect(r.join(2)).toEqual({ ok: true, seat: 1, peerPresent: true });
    expect(r.join(3)).toEqual({ ok: false, error: "room_full" });
  });

  it("the client leaving frees seat 1 for another player; the host leaving closes the room", () => {
    const r = mk();
    r.join(1);
    r.join(2);
    expect(r.leave(1, 3)).toEqual({ notifyPeer: true, closed: false });
    expect(r.join(4)).toEqual({ ok: true, seat: 1, peerPresent: true });
    expect(r.leave(0, 5)).toEqual({ notifyPeer: true, closed: true });
    expect(r.join(6)).toEqual({ ok: false, error: "not_found" });
  });

  it("leaving an empty seat is a no-op", () => {
    const r = mk();
    r.join(1);
    expect(r.leave(1, 2)).toEqual({ notifyPeer: false, closed: false });
  });
});

describe("room relay", () => {
  it("routes to the other seat only when it is occupied, and rejects oversize frames", () => {
    const r = mk();
    r.join(1);
    expect(r.route(0, "{}")).toBeNull();
    r.join(2);
    expect(r.route(0, "{}")).toEqual({ to: 1 });
    expect(r.route(1, "{}")).toEqual({ to: 0 });
    expect(r.route(0, "x".repeat(MAX_FRAME_CHARS + 1))).toEqual({ error: "too_large" });
  });
});

describe("room expiry", () => {
  it("expires an abandoned room after the idle time, but keeps rooms with open sockets", () => {
    const r = mk(0);
    r.join(0);
    expect(r.tick(IDLE_MS - 1, 0)).toBe(false);
    expect(r.nextDeadline(IDLE_MS - 1)).toBeGreaterThan(IDLE_MS - 1);
    const kept = mk(0);
    kept.join(0);
    expect(kept.tick(IDLE_MS + 5, 1)).toBe(false); // heartbeat sockets keep it
    expect(kept.data.activeAt).toBe(IDLE_MS + 5);
    expect(r.tick(IDLE_MS, 0)).toBe(true);
    expect(r.closed).toBe(true);
    expect(r.nextDeadline(IDLE_MS)).toBeNull();
  });

  it("has a hard lifetime limit", () => {
    const r = mk(0);
    r.join(0);
    expect(r.tick(MAX_LIFETIME_MS, 2)).toBe(true);
  });
});

describe("room codes", () => {
  it("generates 6 unambiguous characters and normalises user input", () => {
    let n = 0;
    const code = randomCode(() => n++ * 7);
    expect(code).toHaveLength(CODE_LENGTH);
    for (const ch of code) expect(CODE_ALPHABET).toContain(ch);
    expect(normalizeCode(" abc234 ")).toBe("ABC234");
    expect(normalizeCode("ABC12")).toBeNull();
    expect(normalizeCode("ABCDE0")).toBeNull();
  });
});
