// AStarPathfinding.cs port (min-heap A*, 4-neighbour, threat-cost avoidance).
import { ASTAR_DPS_THREAT_MULTIPLIER, ASTAR_MAX_ITERATIONS, ASTAR_STEP_COST } from "./data";
import { isCellWalkable } from "./map";
import { cellKey, cellToWorld, type GameState, type MapState, type TowerState, type Vec } from "./state";
import { TowerType, type Cell } from "./types";

interface Node {
  x: number;
  y: number;
  g: number;
  h: number;
  parent: Node | null;
}

const f = (n: Node): number => n.g + n.h;
/** Node.CompareTo: FCost, then HCost */
function compare(a: Node, b: Node): number {
  const c = f(a) - f(b);
  return c !== 0 ? c : a.h - b.h;
}

/** AStarPathfinding.MinHeap (ported verbatim so tie-breaking matches). */
class MinHeap {
  private heap: Node[] = [];
  get count(): number {
    return this.heap.length;
  }
  add(n: Node): void {
    this.heap.push(n);
    this.up(this.heap.length - 1);
  }
  extractMin(): Node | null {
    if (this.heap.length === 0) return null;
    const min = this.heap[0];
    const last = this.heap.length - 1;
    this.heap[0] = this.heap[last];
    this.heap.pop();
    if (this.heap.length > 0) this.down(0);
    return min;
  }
  update(n: Node): void {
    for (let i = 0; i < this.heap.length; i++) {
      if (this.heap[i] === n) {
        this.up(i);
        this.down(i);
        break;
      }
    }
  }
  private up(index: number): void {
    const h = this.heap;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (compare(h[index], h[parent]) < 0) {
        [h[index], h[parent]] = [h[parent], h[index]];
        index = parent;
      } else break;
    }
  }
  private down(index: number): void {
    const h = this.heap;
    const count = h.length;
    for (;;) {
      let smallest = index;
      const left = 2 * index + 1;
      const right = 2 * index + 2;
      if (left < count && compare(h[left], h[smallest]) < 0) smallest = left;
      if (right < count && compare(h[right], h[smallest]) < 0) smallest = right;
      if (smallest === index) break;
      [h[index], h[smallest]] = [h[smallest], h[index]];
      index = smallest;
    }
  }
}

/** up, down, left, right (Vector3Int.up/down/left/right order) */
const DIRS: readonly (readonly [number, number])[] = [
  [0, 1],
  [0, -1],
  [-1, 0],
  [1, 0],
];

const manhattan = (ax: number, ay: number, bx: number, by: number): number =>
  Math.abs(ax - bx) * 10 + Math.abs(ay - by) * 10;

/** Towers that count as threats (AStarPathfinding.GetCellDamageCost: not Outpost, not Healer, not Offline). */
function threatTowers(towers: readonly TowerState[]): TowerState[] {
  return towers.filter((t) => !t.dead && t.type !== TowerType.Barricade && t.type !== TowerType.Healer && !t.isOffline);
}

/** AStarPathfinding.GetCellDamageCost: round(sum of damage*fireRate of towers whose range covers the cell * multiplier) */
export function getCellDamageCost(threats: readonly TowerState[], cell: Cell): number {
  const c = cellToWorld(cell);
  let totalDps = 0;
  for (const t of threats) {
    if (Math.hypot(c.x - t.pos.x, c.y - t.pos.y) <= t.range) totalDps += t.damage * t.fireRate;
  }
  // Mathf.RoundToInt: banker's rounding (round half to even)
  return roundHalfEven(totalDps * ASTAR_DPS_THREAT_MULTIPLIER);
}

function roundHalfEven(v: number): number {
  const r = Math.round(v);
  return Math.abs(v % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

function findPathNode(
  map: MapState,
  towers: readonly TowerState[],
  start: Cell,
  end: Cell,
  ignoreTowers: boolean,
  avoidThreats: boolean,
): Node | null {
  const open = new MinHeap();
  const closed = new Set<number>();
  const openDict = new Map<number, Node>();
  const threats = avoidThreats ? threatTowers(towers) : [];
  const threatCache = new Map<number, number>();
  const threatCost = (x: number, y: number): number => {
    if (!avoidThreats || threats.length === 0) return 0;
    const k = cellKey(x, y);
    let v = threatCache.get(k);
    if (v === undefined) {
      v = getCellDamageCost(threats, { x, y });
      threatCache.set(k, v);
    }
    return v;
  };

  const startNode: Node = { x: start.x, y: start.y, g: 0, h: manhattan(start.x, start.y, end.x, end.y), parent: null };
  open.add(startNode);
  openDict.set(cellKey(start.x, start.y), startNode);

  let iterations = 0;
  while (open.count > 0 && iterations++ < ASTAR_MAX_ITERATIONS) {
    const cur = open.extractMin() as Node;
    const curKey = cellKey(cur.x, cur.y);
    openDict.delete(curKey);
    closed.add(curKey);

    if (cur.x === end.x && cur.y === end.y) return cur;

    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const nKey = cellKey(nx, ny);
      if (closed.has(nKey)) continue;

      let walkable = isCellWalkable(map, nx, ny, ignoreTowers);
      // start / goal are always connected even if currently blocked
      if ((nx === end.x && ny === end.y) || (nx === start.x && ny === start.y)) walkable = true;
      if (!walkable) continue;

      const newG = cur.g + ASTAR_STEP_COST + threatCost(nx, ny);
      const existing = openDict.get(nKey);
      if (existing) {
        if (newG < existing.g) {
          existing.g = newG;
          existing.parent = cur;
          open.update(existing);
        }
      } else {
        const node: Node = { x: nx, y: ny, g: newG, h: manhattan(nx, ny, end.x, end.y), parent: cur };
        open.add(node);
        openDict.set(nKey, node);
      }
    }
  }
  return null;
}

/** AStarPathfinding.FindPath: cell-centre waypoints from start to end, or [] when no path. */
export function findPath(
  state: GameState,
  start: Cell,
  end: Cell,
  ignoreTowers = false,
  avoidThreats = true,
): Vec[] {
  const endNode = findPathNode(state.map, state.towers, start, end, ignoreTowers, avoidThreats);
  if (!endNode) return [];
  const path: Vec[] = [];
  for (let n: Node | null = endNode; n; n = n.parent) path.push(cellToWorld(n));
  path.reverse();
  return path;
}

/**
 * AStarPathfinding.HasValidPath. Unity calls FindPathNode with the default avoidThreats=true; threat cost never
 * changes reachability (search is bounded by the 648-cell field < 2000 iterations), so it is skipped here for speed.
 */
export function hasValidPath(state: GameState, start: Cell, end: Cell): boolean {
  return findPathNode(state.map, state.towers, start, end, false, false) !== null;
}
