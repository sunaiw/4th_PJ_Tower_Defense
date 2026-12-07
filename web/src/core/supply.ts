// Outpost supply network (TowerManager.cs: RecalculateSupplyNetwork / IsWithinSupplyRange / HasAnyOutpost).
// Hop-limited BFS from each owner's Outposts. State is (tower, usedAllyRelay) so Relay Extension (CO-OP) is order independent.
import { COOP_RELAY_EXTENSION_EXTRA_HOPS, MAX_SUPPLY_HOPS, SUPPLY_RADIUS } from "./data";
import { dist, type GameState, type TowerState, type Vec } from "./state";
import { TowerType } from "./types";
import { recomputeTowerStats } from "./towers";

/** TowerManager.RecalculateSupplyNetwork: single player computes owner 0 only; owner 1 stays empty. */
export function recalculateSupplyNetwork(state: GameState): void {
  state.supply = { hops: [{}, {}], relayable: [{}, {}] };
  const ownerCount = state.isCoop ? 2 : 1;
  for (let p = 0; p < ownerCount; p++) recalcForOwner(state, p);
  syncInterlink(state);
}

/** TowerManager.IsInterlinked: in both owners' supplied sets (never an Outpost, never in single player). */
export function isInterlinked(state: GameState, tower: TowerState): boolean {
  if (!state.isCoop || tower.type === TowerType.Barricade) return false;
  return state.supply.hops[0][tower.id] !== undefined && state.supply.hops[1][tower.id] !== undefined;
}

/** Tower.Update's wasInterlinked check: a membership change rebuilds that tower's stats (fireRate x1.2). */
function syncInterlink(state: GameState): void {
  for (const t of state.towers) {
    const now = isInterlinked(state, t);
    if (now !== t.interlinked) {
      t.interlinked = now;
      recomputeTowerStats(state, t);
    }
  }
}

/** TowerManager.RecalculateSupplyNetworkForOwner */
function recalcForOwner(state: GameState, ownerId: number): void {
  const towers = state.towers.filter((t) => !t.dead);
  const hopsByState: Map<number, number>[] = [new Map(), new Map()]; // [usedAllyRelay=false, true]
  const queue: { tower: TowerState; ally: boolean }[] = [];
  for (const t of towers) {
    if (t.type === TowerType.Barricade && t.ownerId === ownerId && !hopsByState[0].has(t.id)) {
      hopsByState[0].set(t.id, 0);
      queue.push({ tower: t, ally: false });
    }
  }
  let head = 0;
  while (head < queue.length) {
    const { tower: current, ally } = queue[head++];
    const stateIndex = ally ? 1 : 0;
    const currentHops = hopsByState[stateIndex].get(current.id) as number;
    const limit = ally ? MAX_SUPPLY_HOPS + COOP_RELAY_EXTENSION_EXTRA_HOPS : MAX_SUPPLY_HOPS;
    if (currentHops >= limit) continue;
    const neighborHops = currentHops + 1;
    for (const other of towers) {
      if (other === current) continue;
      if (dist(current.pos, other.pos) > SUPPLY_RADIUS) continue;
      const neighborAlly = ally || other.ownerId !== ownerId; // single player: every tower is owner 0, so never set
      const ni = neighborAlly ? 1 : 0;
      if (hopsByState[ni].has(other.id)) continue;
      hopsByState[ni].set(other.id, neighborHops);
      queue.push({ tower: other, ally: neighborAlly });
    }
  }

  const hops = state.supply.hops[ownerId];
  const relayable = state.supply.relayable[ownerId];
  for (const m of hopsByState) {
    for (const [id, h] of m) {
      if (hops[id] === undefined || h < hops[id]) hops[id] = h;
    }
  }
  for (let s = 0; s < 2; s++) {
    const limit = s === 1 ? MAX_SUPPLY_HOPS + COOP_RELAY_EXTENSION_EXTRA_HOPS : MAX_SUPPLY_HOPS;
    for (const [id, h] of hopsByState[s]) if (h < limit) relayable[id] = true;
  }
}

/** TowerManager.IsTowerSupplied: supplied by any player's network (Outposts count as supplied). */
export function isTowerSupplied(state: GameState, tower: TowerState): boolean {
  return state.supply.hops[0][tower.id] !== undefined || state.supply.hops[1][tower.id] !== undefined;
}

/** TowerManager.GetSupplyHops: smaller hop count of both networks, -1 if unsupplied */
export function getSupplyHops(state: GameState, tower: TowerState): number {
  const a = state.supply.hops[0][tower.id];
  const b = state.supply.hops[1][tower.id];
  if (a === undefined && b === undefined) return -1;
  if (a === undefined) return b;
  if (b === undefined) return a;
  return Math.min(a, b);
}

/** TowerManager.CanRelaySupply */
export function canRelaySupply(state: GameState, tower: TowerState, ownerId: number): boolean {
  if (ownerId < 0 || ownerId > 1) return false;
  return state.supply.relayable[ownerId][tower.id] === true;
}

/** TowerManager.HasAnyOutpost(ownerId) */
export function hasAnyOutpost(state: GameState, ownerId: number): boolean {
  return state.towers.some((t) => !t.dead && t.type === TowerType.Barricade && t.ownerId === ownerId);
}

/**
 * TowerManager.IsWithinSupplyRange: Outposts can go anywhere; with no own Outpost the check is skipped (anti-softlock);
 * otherwise the cell must be within SUPPLY_RADIUS of a relay-capable tower.
 */
export function isWithinSupplyRange(state: GameState, type: TowerType, center: Vec, ownerId: number): boolean {
  if (type === TowerType.Barricade) return true;
  if (!hasAnyOutpost(state, ownerId)) return true;
  for (const t of state.towers) {
    if (t.dead || !canRelaySupply(state, t, ownerId)) continue;
    if (dist(center, t.pos) <= SUPPLY_RADIUS) return true;
  }
  return false;
}
