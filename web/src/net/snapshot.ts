// Snapshot build (host) and apply (client mirror). Unity: CoopStateSyncManager (4-0b-3 full state at 10 Hz).
// The client never steps the core: its GameState is overwritten from these messages, so the renderer / HUD / preview
// work on it unchanged. Floats are rounded to keep a Wave-16 snapshot small (see tests/net.test.ts for the measured size).
import {
  EnemyKind,
  TOWER_STATS,
  buildOffer,
  cellToWorld,
  expandMap,
  recalculateSupplyNetwork,
  type EnemyState,
  type GameEvent,
  type GameState,
  type TowerState,
  type TowerType,
} from "../core";
import { isComboWindowOpenFor } from "../core/abilities";
import { setTowerOccupant } from "../core/map";
import { WIRE_ENEMY_KINDS } from "../shared/protocol";
import type { WireEnemy, WireEvent, WireFire, WireSnapshot, WireTower } from "../shared/protocol";

const r2 = (v: number): number => Math.round(v * 100) / 100;
const r1 = (v: number): number => Math.round(v * 10) / 10;

export function buildSnapshot(state: GameState, hostCursor: [number, number] | null): WireSnapshot {
  const c = state.coop;
  const towers: WireTower[] = [];
  for (const t of state.towers) {
    if (t.dead) continue;
    towers.push([
      t.id,
      t.type,
      t.cell.x,
      t.cell.y,
      t.ownerId,
      t.outpostNumber,
      t.placedWave,
      r1(t.currentHp),
      r1(t.maxHp),
      r2(t.range),
      (t.isOffline ? 1 : 0) | (t.requiresSupply ? 2 : 0) | (t.overchargeTimer > 0 ? 4 : 0) | (t.reinforceArmorTimer > 0 ? 8 : 0),
      t.offlineGraceTimer < 0 ? -1 : r1(t.offlineGraceTimer),
    ]);
  }
  const enemies: WireEnemy[] = [];
  for (const e of state.enemies) {
    if (e.dead) continue;
    enemies.push([
      e.id,
      Math.max(0, WIRE_ENEMY_KINDS.indexOf(e.kind as (typeof WIRE_ENEMY_KINDS)[number])),
      r2(e.pos.x),
      r2(e.pos.y),
      r1(e.hp),
      r1(e.maxHp),
      (e.slowTimer > 0 ? 1 : 0) | (e.tauntTimer > 0 ? 2 : 0),
      e.markedOutpostId ?? 0,
    ]);
  }
  const ro = state.rewardOffer;
  const pend = c.unionPending;
  return {
    time: r2(state.time),
    phase: state.phase,
    wave: state.wave,
    life: state.life,
    initialLife: state.initialLife,
    coreShield: state.coreShieldActive,
    mapExpandedWave: state.mapExpandedWave,
    kills: [state.killCounts[0], state.killCounts[1]],
    personal: [c.personalCost[0], c.personalCost[1]],
    personalCap: [c.personalCap[0], c.personalCap[1]],
    union: c.unionPower,
    unionCap: c.unionCap,
    transfer: c.transferRemaining,
    damage: [r1(c.damageDealt[0]), r1(c.damageDealt[1])],
    rescues: [c.rescues[0], c.rescues[1]],
    placed: [...state.placedCounts],
    rewards: [...state.rewardCounts],
    offer: ro ? [ro.wave, ro.offers.map((o) => [o.type, o.value] as [number, number])] : null,
    hover: c.rewardHover,
    pending: pend ? [pend.towerType, pend.requesterId, pend.cell.x, pend.cell.y, pend.cost, r1(pend.remaining)] : null,
    loadouts: [
      [state.abilities.loadouts[0][0], state.abilities.loadouts[0][1]],
      [state.abilities.loadouts[1][0], state.abilities.loadouts[1][1]],
    ],
    cooldowns: [
      [r1(state.abilities.cooldowns[0][0]), r1(state.abilities.cooldowns[0][1])],
      [r1(state.abilities.cooldowns[1][0]), r1(state.abilities.cooldowns[1][1])],
    ],
    combo: [isComboWindowOpenFor(state, 0), isComboWindowOpenFor(state, 1)],
    towers,
    enemies,
    cursor: hostCursor ? [r2(hostCursor[0]), r2(hostCursor[1])] : null,
    over: state.phase === 3,
  };
}

/** Core events -> one-shot wire messages. Toasts for owner 0 are the host's own; everything else is relayed. */
export function eventsToWire(events: readonly GameEvent[]): { fire: WireFire[]; ev: WireEvent[] } {
  const fire: WireFire[] = [];
  const ev: WireEvent[] = [];
  for (const e of events) {
    switch (e.type) {
      case "bulletFired":
        if (e.targetKind === "enemy") fire.push([e.sourceId, e.targetId, r2(e.from.x), r2(e.from.y)]);
        break;
      case "toast":
        if (e.ownerId !== 0) ev.push({ e: "toast", msg: e.message, owner: e.ownerId });
        break;
      case "comboTriggered":
        ev.push({ e: "combo", name: e.name, x: r2(e.position.x), y: r2(e.position.y) });
        break;
      case "outpostDown":
        ev.push({ e: "outpostDown", owner: e.ownerId });
        break;
      case "siegeInbound":
        ev.push({ e: "siege", owner: e.ownerId, no: e.outpostNumber, outpost: e.outpostId });
        break;
      case "towersOffline":
        ev.push({ e: "offline", owner: e.ownerId, count: e.count });
        break;
      default:
        break;
    }
  }
  return { fire, ev };
}

/** Wire events -> GameEvents for the local presentation listeners. */
export function wireToEvents(ev: readonly WireEvent[]): GameEvent[] {
  const out: GameEvent[] = [];
  for (const e of ev) {
    switch (e.e) {
      case "toast":
        out.push({ type: "toast", message: e.msg, ownerId: e.owner });
        break;
      case "combo":
        out.push({ type: "comboTriggered", name: e.name, position: { x: e.x, y: e.y } });
        break;
      case "outpostDown":
        out.push({ type: "outpostDown", ownerId: e.owner });
        break;
      case "siege":
        out.push({ type: "siegeInbound", ownerId: e.owner, outpostNumber: e.no, outpostId: e.outpost });
        break;
      case "offline":
        out.push({ type: "towersOffline", ownerId: e.owner, count: e.count });
        break;
    }
  }
  return out;
}

function assignTower(t: TowerState, w: WireTower): void {
  t.currentHp = w[7];
  t.maxHp = w[8];
  t.range = w[9];
  t.isOffline = (w[10] & 1) !== 0;
  t.requiresSupply = (w[10] & 2) !== 0;
  t.overchargeTimer = (w[10] & 4) !== 0 ? 1 : 0;
  t.reinforceArmorTimer = (w[10] & 8) !== 0 ? 1 : 0;
  t.offlineGraceTimer = w[11];
}

function makeTower(w: WireTower): TowerState {
  const type = w[1] as TowerType;
  const s = TOWER_STATS[type];
  const t: TowerState = {
    id: w[0],
    type,
    cell: { x: w[2], y: w[3] },
    pos: cellToWorld({ x: w[2], y: w[3] }),
    ownerId: w[4],
    range: s.range,
    fireRate: s.fireRate,
    damage: s.damage,
    maxHp: s.maxHp,
    armor: s.armor,
    currentHp: s.maxHp,
    baseRange: s.range,
    baseFireRate: s.fireRate,
    baseDamage: s.damage,
    baseMaxHp: s.maxHp,
    baseArmor: s.armor,
    fireCooldown: 0,
    cachedTargetId: null,
    targetSearchCooldown: 0,
    placedWave: w[6],
    buildCost: 0,
    outpostNumber: w[5],
    frostSlowPercent: 0,
    frostSlowDuration: 0,
    piercingEnabled: false,
    piercingDamageRatio: 0,
    attackSpeedDebuffMultiplier: 1,
    attackSpeedDebuffTimer: 0,
    healBudgetWindowStart: 0,
    healReceivedInWindow: 0,
    requiresSupply: false,
    isOffline: false,
    interlinked: false,
    offlineGraceTimer: -1,
    overchargeTimer: 0,
    reinforceArmorTimer: 0,
    dead: false,
  };
  assignTower(t, w);
  return t;
}

function makeEnemy(w: WireEnemy): EnemyState {
  const kind = (WIRE_ENEMY_KINDS[w[1]] ?? EnemyKind.Normal) as EnemyKind;
  return {
    id: w[0],
    kind,
    pos: { x: w[2], y: w[3] },
    speed: 0,
    maxHp: w[5],
    hp: w[4],
    armor: 0,
    coreDamage: 1,
    ignoreTowers: false,
    avoidThreats: false,
    attackRange: 0,
    fireRate: 0,
    damage: 0,
    attackSplashRadius: 0,
    attackSplashDamageRatio: 1,
    towerAttackSpeedDebuffPercent: 0,
    towerAttackSpeedDebuffDuration: 0,
    lockTargetAndStopMoving: false,
    isBoss: kind === EnemyKind.Boss,
    isBarricadeBuster: kind === EnemyKind.BarricadeBuster,
    path: [],
    pathIndex: 0,
    fireCooldown: 0,
    targetSearchCooldown: 0,
    lockedTargetId: null,
    cachedTargetId: null,
    slowMultiplier: (w[6] & 1) !== 0 ? 0.5 : 1,
    slowTimer: (w[6] & 1) !== 0 ? 1 : 0,
    tauntPoint: { x: 0, y: 0 },
    tauntTimer: (w[6] & 2) !== 0 ? 1 : 0,
    lastDamageOwnerId: 0,
    bossLockedDuration: 0,
    bossEnrageStacksApplied: 0,
    markedOutpostId: w[7] === 0 ? null : w[7],
    siegeTargetLost: false,
    dead: false,
  };
}

/**
 * Overwrites the mirror state from a snapshot. Enemy objects are kept by id (so the client can interpolate their
 * position); returns the new target position of every enemy.
 */
export function applySnapshot(state: GameState, s: WireSnapshot): Map<number, { x: number; y: number }> {
  state.time = s.time;
  state.phase = s.phase as GameState["phase"];
  state.wave = s.wave;
  state.life = s.life;
  state.initialLife = s.initialLife;
  state.coreShieldActive = s.coreShield;
  state.killCounts = [s.kills[0], s.kills[1]];
  state.placedCounts = [...s.placed];
  state.rewardCounts = [...s.rewards];
  state.abilities.loadouts = [[...s.loadouts[0]], [...s.loadouts[1]]] as GameState["abilities"]["loadouts"];
  state.abilities.cooldowns = [[...s.cooldowns[0]], [...s.cooldowns[1]]];
  const c = state.coop;
  c.personalCost = [s.personal[0], s.personal[1]];
  c.personalCap = [s.personalCap[0], s.personalCap[1]];
  c.unionPower = s.union;
  c.unionCap = s.unionCap;
  c.transferRemaining = s.transfer;
  c.damageDealt = [s.damage[0], s.damage[1]];
  c.rescues = [s.rescues[0], s.rescues[1]];
  c.rewardHover = s.hover;
  c.unionPending = s.pending
    ? { towerType: s.pending[0] as TowerType, requesterId: s.pending[1], cell: { x: s.pending[2], y: s.pending[3] }, cost: s.pending[4], remaining: s.pending[5] }
    : null;
  c.lastActivation = s.combo[0]
    ? { ownerId: 0, slot: 0, type: 0, pos: { x: 0, y: 0 }, time: s.time }
    : s.combo[1]
      ? { ownerId: 1, slot: 0, type: 0, pos: { x: 0, y: 0 }, time: s.time }
      : null;
  state.rewardOffer = s.offer
    ? { wave: s.offer[0], offers: s.offer[1].map(([type, value]) => buildOffer(type as never, value)) }
    : null;

  if (s.mapExpandedWave > state.mapExpandedWave) {
    expandMap(state, s.mapExpandedWave); // cumulative and monotone (the CO-OP table), so one call catches up
    state.mapExpandedWave = s.mapExpandedWave;
    state.events = [];
  }

  // towers: keyed by id; occupancy and the supply network are recomputed locally when the set changes
  const old = new Map(state.towers.map((t) => [t.id, t]));
  let changed = old.size !== s.towers.length;
  const next: TowerState[] = [];
  for (const w of s.towers) {
    const prev = old.get(w[0]);
    if (prev && prev.type === w[1] && prev.cell.x === w[2] && prev.cell.y === w[3] && prev.ownerId === w[4]) {
      prev.outpostNumber = w[5];
      assignTower(prev, w);
      old.delete(w[0]);
      next.push(prev);
    } else {
      changed = true;
      next.push(makeTower(w));
    }
  }
  for (const t of old.values()) {
    setTowerOccupant(state.map, t.cell, false);
    t.dead = true;
    changed = true;
  }
  for (const t of next) setTowerOccupant(state.map, t.cell, true);
  state.towers = next;
  if (changed) {
    recalculateSupplyNetwork(state); // also refreshes `interlinked` (rebuilding stats), so re-apply the wire values after
    for (let i = 0; i < next.length; i++) assignTower(next[i], s.towers[i]);
  }

  // enemies: keep objects for interpolation
  const oldE = new Map(state.enemies.map((e) => [e.id, e]));
  const targets = new Map<number, { x: number; y: number }>();
  const nextE: EnemyState[] = [];
  for (const w of s.enemies) {
    let e = oldE.get(w[0]);
    if (!e) e = makeEnemy(w);
    else {
      e.hp = w[4];
      e.maxHp = w[5];
      e.slowMultiplier = (w[6] & 1) !== 0 ? 0.5 : 1;
      e.markedOutpostId = w[7] === 0 ? null : w[7];
    }
    targets.set(e.id, { x: w[2], y: w[3] });
    nextE.push(e);
  }
  state.enemies = nextE;
  return targets;
}
