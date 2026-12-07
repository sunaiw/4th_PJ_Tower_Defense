// Wire protocol for CO-OP (P6). Shared by the browser and the Worker: no DOM, no Cloudflare types, no core logic.
//
// Topology: the Durable Object only seats two players and relays text frames between the seats (it never parses game
// payloads). Seat 0 = host (runs the simulation), seat 1 = client. Everything below `Peer*` travels inside those frames.
import type { Command } from "../core/commands";
import type { OperatorAbilityType } from "../core/types";

/** Bump on any incompatible change of the messages below (host and client must be the same build, as in Unity). */
export const PROTOCOL_VERSION = 1;

/** Room codes avoid look-alike characters (no I, L, O, 0, 1). */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 6;
const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

/** Upper-cases and trims user input; null if it cannot be a room code. */
export function normalizeCode(input: string): string | null {
  const code = input.trim().toUpperCase();
  return CODE_RE.test(code) ? code : null;
}

export function randomCode(random32: () => number): string {
  let s = "";
  for (let i = 0; i < CODE_LENGTH; i++) s += CODE_ALPHABET[random32() % CODE_ALPHABET.length];
  return s;
}

export const API = {
  createRoom: "/api/room",
  room: (code: string): string => `/api/room/${code}`,
} as const;

/** Heartbeat strings (answered by the DO without waking it). */
export const PING = "ping";
export const PONG = "pong";

/** WebSocket close codes after which the client must not reconnect (mid-match reconnection is out of scope). */
export const CLOSE = {
  /** Join refused (room not found / full). An error message precedes it. */
  refused: 4001,
  /** The room no longer exists (host left or idle expiry). */
  roomClosed: 4003,
} as const;

/** Largest relayed text frame (a Wave-16 snapshot is ~25 KB; see tests/net.test.ts). */
export const MAX_FRAME_CHARS = 128 * 1024;

export type RoomErrorCode = "bad_code" | "not_found" | "room_full" | "too_large";

// ---------------------------------------------------------------- server (Durable Object) -> seat
export type ServerMessage =
  /** First message after joining: your seat (0 = host) and whether the partner is already there. */
  | { readonly t: "seat"; readonly code: string; readonly seat: 0 | 1; readonly peer: boolean; readonly v: number }
  /** The partner connected / disconnected. */
  | { readonly t: "peer"; readonly present: boolean }
  | { readonly t: "error"; readonly code: RoomErrorCode; readonly message: string };

// ---------------------------------------------------------------- seat <-> seat (relayed verbatim)
/** Operator Ability loadout: 2 distinct abilities (AbilityLoadoutUI). */
export type Loadout = readonly [OperatorAbilityType, OperatorAbilityType];

/** Quantised wire values (see snapshot.ts). Tuples keep a Wave-16 snapshot small. */
export type WireTower = readonly [
  id: number,
  type: number,
  cx: number,
  cy: number,
  owner: number,
  outpostNo: number,
  placedWave: number,
  hp: number,
  maxHp: number,
  range: number,
  /** 1 Offline, 2 requiresSupply, 4 Overcharged, 8 Reinforced */
  flags: number,
  /** offline grace timer left (-1 = not counting) */
  grace: number,
];
export type WireEnemy = readonly [
  id: number,
  /** index into WIRE_ENEMY_KINDS */
  kind: number,
  x: number,
  y: number,
  hp: number,
  maxHp: number,
  /** 1 slowed, 2 taunted */
  status: number,
  /** marked Outpost id (Siege Marker) or 0 */
  marked: number,
];

/** Host -> client, 10 Hz, full state (Unity 4-0b-3). */
export interface WireSnapshot {
  /** simulated seconds (core `state.time`) */
  time: number;
  phase: number;
  wave: number;
  life: number;
  initialLife: number;
  coreShield: boolean;
  mapExpandedWave: number;
  kills: [number, number];
  personal: [number, number];
  personalCap: [number, number];
  union: number;
  unionCap: number;
  transfer: number;
  damage: [number, number];
  rescues: [number, number];
  placed: number[];
  rewards: number[];
  /** [wave, [[rewardType, value], ...]] or null */
  offer: [number, [number, number][]] | null;
  hover: number;
  /** pending Union request: [towerType, requester, cx, cy, cost, secondsLeft] */
  pending: [number, number, number, number, number, number] | null;
  loadouts: [[number, number], [number, number]];
  cooldowns: [[number, number], [number, number]];
  /** Sync Combo window open for owner 0 / 1 (the partner cast within 2 s) */
  combo: [boolean, boolean];
  towers: WireTower[];
  enemies: WireEnemy[];
  /** host cursor [x, y] or null when not visible */
  cursor: [number, number] | null;
  over: boolean;
}

/** Fire events for client-side visual bullets (Unity 4-0b-4): [towerId, enemyId, fromX, fromY]. */
export type WireFire = readonly [towerId: number, enemyId: number, x: number, y: number];

/** Non-fire one-shot events (4-0b-3 event channel). */
export type WireEvent =
  | { readonly e: "toast"; readonly msg: string; readonly owner?: number }
  | { readonly e: "combo"; readonly name: string; readonly x: number; readonly y: number }
  | { readonly e: "outpostDown"; readonly owner: number }
  | { readonly e: "siege"; readonly owner: number; readonly no: number; readonly outpost: number }
  | { readonly e: "offline"; readonly owner: number; readonly count: number };

export type PeerMessage =
  /** lobby: a seat's current loadout / ready flag (both directions) */
  | { readonly t: "lobby"; readonly loadout: Loadout; readonly ready: boolean }
  /** host -> client: the match starts (seed is informational; the client never simulates) */
  | { readonly t: "start"; readonly v: number; readonly seed: number; readonly loadouts: readonly [Loadout, Loadout] }
  /** client -> host: a Command request (Unity CoopCommandManager). `id` is echoed in `res`. */
  | { readonly t: "cmd"; readonly id: number; readonly cmd: Command }
  /** host -> client: accept / reject result; `msg` is the toast text (also set for accepted commands that say something) */
  | { readonly t: "res"; readonly id: number; readonly ok: boolean; readonly msg?: string }
  /** host -> client: 10 Hz snapshot plus the one-shot events since the previous snapshot (one frame = one DO request) */
  | { readonly t: "snap"; readonly s: WireSnapshot; readonly fire: WireFire[]; readonly ev: WireEvent[] }
  /** cursor sync (CoopCursorSync), world coordinates; the host's own cursor rides inside the snapshot */
  | { readonly t: "cur"; readonly x: number; readonly y: number; readonly vis: boolean }
  /** the host ends the match (game over screen is derived from the snapshot; this is the explicit goodbye) */
  | { readonly t: "bye"; readonly reason: string };

export const WIRE_ENEMY_KINDS = ["Normal", "Fast", "Heavy", "Bomber", "Disruptor", "Boss", "BarricadeBuster", "SiegeMarker"] as const;

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isLoadout = (x: unknown): x is Loadout =>
  Array.isArray(x) && x.length === 2 && x.every((a) => Number.isInteger(a) && a >= 0 && a <= 3);

const COMMAND_TYPES = new Set([
  "placeTower",
  "sellTower",
  "startWave",
  "pickReward",
  "useAbility",
  "setLoadout",
  "respondUnion",
  "transferCost",
  "hoverReward",
]);

/**
 * Validates a client -> host command (the host never trusts the wire; the core re-validates the rules).
 * Only structure and finiteness are checked here.
 */
export function isValidCommand(c: unknown): c is Command {
  if (typeof c !== "object" || c === null) return false;
  const o = c as Record<string, unknown>;
  if (typeof o.type !== "string" || !COMMAND_TYPES.has(o.type)) return false;
  switch (o.type) {
    case "placeTower": {
      const cell = o.cell as Record<string, unknown> | undefined;
      return Number.isInteger(o.towerType) && !!cell && Number.isInteger(cell.x) && Number.isInteger(cell.y);
    }
    case "sellTower":
      return Number.isInteger(o.towerId);
    case "pickReward":
    case "hoverReward":
      return Number.isInteger(o.index);
    case "useAbility": {
      const p = o.position as Record<string, unknown> | undefined;
      return Number.isInteger(o.slot) && !!p && isNum(p.x) && isNum(p.y) && Math.abs(p.x) < 500 && Math.abs(p.y) < 500;
    }
    case "setLoadout":
      return isLoadout([o.slot1, o.slot2]);
    case "respondUnion":
      return typeof o.approve === "boolean";
    default:
      return true;
  }
}

/** Parses a relayed frame. Returns null for anything malformed (the receiver ignores it). */
export function parsePeerMessage(raw: unknown): PeerMessage | null {
  if (typeof raw !== "string" || raw.length > MAX_FRAME_CHARS) return null;
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof m !== "object" || m === null) return null;
  const o = m as Record<string, unknown>;
  switch (o.t) {
    case "lobby":
      return isLoadout(o.loadout) && typeof o.ready === "boolean" ? (m as PeerMessage) : null;
    case "start":
      return isNum(o.seed) && Array.isArray(o.loadouts) && o.loadouts.every(isLoadout) && o.loadouts.length === 2 ? (m as PeerMessage) : null;
    case "cmd":
      return Number.isInteger(o.id) && isValidCommand(o.cmd) ? (m as PeerMessage) : null;
    case "res":
      return Number.isInteger(o.id) && typeof o.ok === "boolean" ? (m as PeerMessage) : null;
    case "snap":
      return typeof o.s === "object" && o.s !== null && Array.isArray(o.fire) && Array.isArray(o.ev) ? (m as PeerMessage) : null;
    case "cur":
      return isNum(o.x) && isNum(o.y) && Math.abs(o.x) < 500 && Math.abs(o.y) < 500 && typeof o.vis === "boolean" ? (m as PeerMessage) : null;
    case "bye":
      return typeof o.reason === "string" ? (m as PeerMessage) : null;
    default:
      return null;
  }
}

export function parseServerMessage(raw: unknown): ServerMessage | null {
  if (typeof raw !== "string") return null;
  try {
    const m = JSON.parse(raw) as { t?: unknown };
    return m && (m.t === "seat" || m.t === "peer" || m.t === "error") ? (m as ServerMessage) : null;
  } catch {
    return null;
  }
}
