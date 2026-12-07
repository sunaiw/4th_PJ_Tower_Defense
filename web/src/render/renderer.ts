// Canvas 2D renderer. Reads GameState only (never mutates it). World units = cells, y up (Unity convention);
// the camera maps them to CSS pixels. Sprites are pixel art, so image smoothing is off.
import {
  CORE_AND_SPAWNER_VISUAL_SCALE,
  CORE_GRID_POS,
  CellType,
  GROUND_TILE_MAX,
  GROUND_TILE_MIN,
  GamePhase,
  SUPPLY_RADIUS,
  TOWER_STATS,
  TowerType,
  canRelaySupply,
  cellIndex,
  getActiveSpawners,
  hasAnyOutpost,
  isInsideField,
  type Cell,
  type EnemyState,
  type GameState,
  type TowerState,
} from "../core";
import { BOSS_VISUAL_SCALE, ENEMY_SPRITES } from "./sprites";
import { buildMask, computeForestLayers, type NoiseTexture } from "./forest";
import { fitCamera, pinchCamera, worldToScreen, type Camera } from "./camera";
import { computeLayout, type Layout } from "../ui/layout";
import type { PlacementPreview } from "../input/preview";

const ART = "art/";
const TERRAIN_PX = 48; // px per cell in the cached terrain layer
const FOREST_FX_PPC = 32; // px per cell of the forest-edge shader layers (smooth gradients, upscaled with filtering)
const VIEW_MARGIN = 3; // cells of forest drawn around the ground tiles (the Unity quad covers the whole screen)
const TERRAIN_DIVISIONS = 16; // RegionTile divisions (Ground/Forest.png are 16x16 sub-tiles)

const IMAGE_PATHS: string[] = [
  "Terrain/Ground.png",
  "Terrain/Forest.png",
  "Terrain/ForestNoise.png",
  "Structures/Core_Round.png",
  "Structures/EnemySpawner_Round.png",
  "Bullets/Bullet.png",
  "Bullets/EnemyBullet.png",
  ...Object.values(TOWER_STATS).flatMap((s) => [s.sprite, ...(s.offlineSprite ? [s.offlineSprite] : [])]),
  ...Object.values(ENEMY_SPRITES),
];

export interface RenderView {
  /** cell under the mouse (null when the cursor is off the field) */
  hoverCell: Cell | null;
  /** HUD card selected for placement */
  selected: TowerType | null;
  /** preview for hoverCell + selected (computed by the caller from the core state) */
  preview: PlacementPreview | null;
  /** towers whose range ring was toggled on by clicking */
  rangeTowerIds: ReadonlySet<number>;
  /** CO-OP: local player id (supply overlay / affordability), partner cursor in world units, wall clock for blinking */
  playerId?: number;
  partnerCursor?: { x: number; y: number } | null;
  /** touch: the tapped tower / Core cell gets a gold outline (the Core outlines all 4 cells) */
  markCell?: { x: number; y: number } | null;
  nowMs?: number;
}

/** CO-OP owner colours (CoopManager player colours): Blue / Orange */
const OWNER_RGB: readonly Rgb[] = [
  [77, 153, 255],
  [255, 153, 51],
];
const OWNER_CSS = ["#4d99ff", "#ff9933"] as const;

type Rgb = readonly [number, number, number];
const GREEN: Rgb = [51, 255, 77];
const RED: Rgb = [255, 0, 0];
const OK_GREEN: Rgb = [0, 255, 0];
const TOWER_BLUE: Rgb = [51, 128, 255];

function rgba(c: Rgb, a: number): string {
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private images = new Map<string, HTMLImageElement>();
  private tintCache = new Map<string, HTMLCanvasElement>();
  private terrain: HTMLCanvasElement | null = null;
  private terrainSig = -1;
  cam: Camera = fitCamera(1, 1);
  private dpr = 1;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
  }

  async load(): Promise<void> {
    await Promise.all(
      IMAGE_PATHS.map(
        (p) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => resolve();
            img.onerror = () => resolve(); // a missing image is drawn as nothing rather than breaking the game
            img.src = ART + p;
            this.images.set(p, img);
          }),
      ),
    );
  }

  /** Re-fits the camera to the canvas element's CSS size and sets the backing store for devicePixelRatio. */
  resize(layout?: Layout): void {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    // P8: the fit uses the same Layout as the DOM HUD (UI scale + safe-area insets); a resize / rotation resets zoom and pan to the fit
    this.cam = fitCamera(w, h, undefined, undefined, layout && layout.width === w && layout.height === h ? layout : computeLayout(w, h));
  }

  /** Two-finger pinch / pan from the touch input (zoom limited to the fit .. MAX_ZOOM, clamped to the field). */
  pinch(prev: { x: number; y: number }, center: { x: number; y: number }, zoomFactor: number): void {
    this.cam = pinchCamera(this.cam, prev, center, zoomFactor);
  }

  // ---------------------------------------------------------------- helpers
  private img(path: string): HTMLImageElement | null {
    const i = this.images.get(path);
    return i && i.complete && i.naturalWidth > 0 ? i : null;
  }

  /** Multiply-tinted copy of a sprite (cached). */
  private tinted(path: string, tint: Rgb): CanvasImageSource | null {
    const img = this.img(path);
    if (!img) return null;
    const key = `${path}|${tint.join(",")}`;
    let c = this.tintCache.get(key);
    if (!c) {
      c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext("2d")!;
      g.drawImage(img, 0, 0);
      g.globalCompositeOperation = "multiply";
      g.fillStyle = `rgb(${tint[0]},${tint[1]},${tint[2]})`;
      g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = "destination-in";
      g.drawImage(img, 0, 0);
      this.tintCache.set(key, c);
    }
    return c;
  }

  /** Draws a sprite centred on a world position with the given world size. */
  private sprite(src: CanvasImageSource | null, wx: number, wy: number, size: number, alpha = 1): void {
    if (!src) return;
    const p = worldToScreen(this.cam, wx, wy);
    const px = size * this.cam.scale;
    const ctx = this.ctx;
    ctx.globalAlpha = alpha;
    ctx.drawImage(src, p.x - px / 2, p.y - px / 2, px, px);
    ctx.globalAlpha = 1;
  }

  private ring(wx: number, wy: number, radius: number, color: Rgb, alpha: number): void {
    const p = worldToScreen(this.cam, wx, wy);
    const r = radius * this.cam.scale;
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    // TowerRangeIndicator: faint fill (0.12) with a crisp outline
    ctx.fillStyle = rgba(color, 0.12 * (alpha / 0.35));
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.04);
    ctx.strokeStyle = rgba(color, Math.min(1, 0.9 * (alpha / 0.35) * 0.75));
    ctx.stroke();
  }

  private hpBar(wx: number, wy: number, frac: number, widthCells = 0.8): void {
    const f = Math.min(Math.max(frac, 0), 1);
    const s = this.cam.scale;
    const p = worldToScreen(this.cam, wx, wy);
    const w = widthCells * s;
    const h = Math.max(3, 0.09 * s);
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(10,13,20,0.85)";
    ctx.fillRect(p.x - w / 2 - 1, p.y - h / 2 - 1, w + 2, h + 2);
    ctx.fillStyle = f > 0.5 ? "#3fdc4f" : f > 0.2 ? "#ffd633" : "#ff4040";
    ctx.fillRect(p.x - w / 2, p.y - h / 2, w * f, h);
  }

  private text(str: string, wx: number, wy: number, sizeCells: number, color: string): void {
    const p = worldToScreen(this.cam, wx, wy);
    const ctx = this.ctx;
    ctx.font = `bold ${Math.max(9, sizeCells * this.cam.scale)}px Arial, "Yu Gothic UI", "Meiryo", "Hiragino Sans", "Noto Sans JP", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(0,0,0,0.8)";
    ctx.strokeText(str, p.x, p.y);
    ctx.fillStyle = color;
    ctx.fillText(str, p.x, p.y);
  }

  // ---------------------------------------------------------------- terrain
  private noiseTex: NoiseTexture | null | undefined;

  /** ForestNoise.png R channel (read once). null when the image is missing. */
  private noise(): NoiseTexture | null {
    if (this.noiseTex !== undefined) return this.noiseTex;
    const img = this.img("Terrain/ForestNoise.png");
    if (!img) return (this.noiseTex = null);
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height).data;
    const data = new Uint8Array(c.width * c.height);
    for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
    return (this.noiseTex = { w: c.width, h: c.height, data });
  }

  /** Terrain layer: ground, then the ForestEdge look (earth/moss verge + contact shadow, then the rim-darkened forest texture). */
  private ensureTerrain(state: GameState): HTMLCanvasElement {
    let sig = 0;
    for (let i = 0; i < state.map.walls.length; i++) sig += state.map.walls[i] * (i + 1);
    if (this.terrain && sig === this.terrainSig) return this.terrain;
    this.terrainSig = sig;

    const minX = GROUND_TILE_MIN.x - VIEW_MARGIN;
    const minY = GROUND_TILE_MIN.y - VIEW_MARGIN;
    const maxX = GROUND_TILE_MAX.x + VIEW_MARGIN;
    const maxY = GROUND_TILE_MAX.y + VIEW_MARGIN;
    const cols = maxX - minX + 1;
    const rows = maxY - minY + 1;
    const c = this.terrain ?? document.createElement("canvas");
    c.width = cols * TERRAIN_PX;
    c.height = rows * TERRAIN_PX;
    const g = c.getContext("2d")!;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, c.width, c.height);
    const ground = this.img("Terrain/Ground.png");
    const forest = this.img("Terrain/Forest.png");
    const inGround = (x: number, y: number): boolean => x >= GROUND_TILE_MIN.x && x <= GROUND_TILE_MAX.x && y >= GROUND_TILE_MIN.y && y <= GROUND_TILE_MAX.y;
    // wall tile or no ground tile (ForestEdgeRenderer.RebuildMask); cells outside the logical field are sealed forest
    const isForest = (x: number, y: number): boolean => !inGround(x, y) || !isInsideField(x, y) || state.map.walls[cellIndex(x, y)] === 1;
    const sub = (dst: CanvasRenderingContext2D, tex: HTMLImageElement | null, x: number, y: number): void => {
      if (!tex) return;
      const cell = tex.naturalWidth / TERRAIN_DIVISIONS;
      const sx = (((x % TERRAIN_DIVISIONS) + TERRAIN_DIVISIONS) % TERRAIN_DIVISIONS) * cell;
      const cy = ((y % TERRAIN_DIVISIONS) + TERRAIN_DIVISIONS) % TERRAIN_DIVISIONS;
      const sy = (TERRAIN_DIVISIONS - 1 - cy) * cell; // texture y runs bottom-up in Unity
      dst.drawImage(tex, sx, sy, cell, cell, (x - minX) * TERRAIN_PX, (maxY - y) * TERRAIN_PX, TERRAIN_PX, TERRAIN_PX);
    };
    for (let y = GROUND_TILE_MIN.y; y <= GROUND_TILE_MAX.y; y++) {
      for (let x = GROUND_TILE_MIN.x; x <= GROUND_TILE_MAX.x; x++) sub(g, ground, x, y);
    }

    const noise = this.noise();
    if (!noise || !forest) {
      // no noise texture: plain forest cells (still better than nothing)
      for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) if (isForest(x, y)) sub(g, forest, x, y);
      this.terrain = c;
      return c;
    }

    const mask = buildMask(GROUND_TILE_MIN, GROUND_TILE_MAX, isForest);
    const layers = computeForestLayers(mask, noise, { minX, minY, cols, rows, ppc: FOREST_FX_PPC });
    const toCanvas = (data: Uint8ClampedArray): HTMLCanvasElement => {
      const t = document.createElement("canvas");
      t.width = layers.width;
      t.height = layers.height;
      t.getContext("2d")!.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, layers.width, layers.height), 0, 0);
      return t;
    };
    g.imageSmoothingEnabled = true;
    g.drawImage(toCanvas(layers.base), 0, 0, c.width, c.height); // verge + contact shadow over the ground

    // foliage: forest texture, darkened towards the rim, shown through the foliage coverage
    const f = document.createElement("canvas");
    f.width = c.width;
    f.height = c.height;
    const fg = f.getContext("2d")!;
    fg.imageSmoothingEnabled = false;
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) sub(fg, forest, x, y);
    fg.imageSmoothingEnabled = true;
    fg.globalCompositeOperation = "source-atop";
    fg.drawImage(toCanvas(layers.rim), 0, 0, c.width, c.height);
    fg.globalCompositeOperation = "destination-in";
    fg.drawImage(toCanvas(layers.foliage), 0, 0, c.width, c.height);
    g.drawImage(f, 0, 0);
    this.terrain = c;
    return c;
  }

  // ---------------------------------------------------------------- frame
  draw(state: GameState, view: RenderView): void {
    const ctx = this.ctx;
    const cam = this.cam;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#0b0d12";
    ctx.fillRect(0, 0, cam.width, cam.height);

    // terrain
    const terrain = this.ensureTerrain(state);
    const tl = worldToScreen(cam, GROUND_TILE_MIN.x - VIEW_MARGIN, GROUND_TILE_MAX.y + 1 + VIEW_MARGIN);
    ctx.drawImage(
      terrain,
      tl.x,
      tl.y,
      (GROUND_TILE_MAX.x - GROUND_TILE_MIN.x + 1 + VIEW_MARGIN * 2) * cam.scale,
      (GROUND_TILE_MAX.y - GROUND_TILE_MIN.y + 1 + VIEW_MARGIN * 2) * cam.scale,
    );

    // supply zone overlay while a (non-Outpost) card is selected: ring around every relay-capable tower
    const me = view.playerId ?? 0;
    const nowMs = view.nowMs ?? 0;
    const placing = view.selected !== null && state.phase !== GamePhase.Reward && state.phase !== GamePhase.GameOver;
    if (placing && view.selected !== TowerType.Barricade && hasAnyOutpost(state, me)) {
      for (const t of state.towers) {
        if (t.dead || !canRelaySupply(state, t, me)) continue;
        this.ring(t.pos.x, t.pos.y, SUPPLY_RADIUS, GREEN, 0.35);
      }
    }

    if (state.isCoop && placing && view.selected !== TowerType.Barricade && hasAnyOutpost(state, 1 - me)) {
      for (const t of state.towers) {
        if (t.dead || t.ownerId === me || !canRelaySupply(state, t, 1 - me)) continue;
        this.ring(t.pos.x, t.pos.y, SUPPLY_RADIUS, [150, 150, 150], 0.3); // partner network (needs Relay Extension to use)
      }
    }

    // tower range rings (hover or toggled)
    const hoverTower = view.hoverCell ? state.towers.find((t) => !t.dead && t.cell.x === view.hoverCell!.x && t.cell.y === view.hoverCell!.y) : undefined;
    for (const t of state.towers) {
      if (t.dead || t.type === TowerType.Barricade) continue;
      if (view.rangeTowerIds.has(t.id) || (hoverTower && hoverTower.id === t.id && view.selected === null)) {
        this.ring(t.pos.x, t.pos.y, t.range, TOWER_BLUE, 0.35);
      }
    }

    // spawners (only the unlocked ones exist in Unity: spawnerInstance.SetActive(isUnlocked))
    const spawnerImg = this.img("Structures/EnemySpawner_Round.png");
    for (const sp of getActiveSpawners(state.map)) {
      this.sprite(spawnerImg, sp.x + 1, sp.y + 1, CORE_AND_SPAWNER_VISUAL_SCALE);
    }
    // core
    const coreX = CORE_GRID_POS.x + 1;
    const coreY = CORE_GRID_POS.y + 1;
    this.sprite(this.img("Structures/Core_Round.png"), coreX, coreY, CORE_AND_SPAWNER_VISUAL_SCALE);
    if (state.coreShieldActive) {
      const p = worldToScreen(cam, coreX, coreY);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.15 * cam.scale, 0, Math.PI * 2);
      ctx.lineWidth = Math.max(2, 0.07 * cam.scale);
      ctx.strokeStyle = "rgba(110,220,255,0.85)";
      ctx.stroke();
    }

    // towers
    const setup = state.phase === GamePhase.Setup;
    for (const t of state.towers) {
      if (t.dead) continue;
      this.drawTower(state, t, setup);
      if (state.isCoop) this.drawOwnerMark(t, nowMs);
    }
    if (state.isCoop) this.drawCoopOverlays(state, nowMs);
    // enemies
    for (const e of state.enemies) {
      if (!e.dead) this.drawEnemy(e);
    }
    // bullets
    const bt = this.img("Bullets/Bullet.png");
    const bte = this.img("Bullets/EnemyBullet.png");
    for (const b of state.bullets) {
      this.sprite(b.targetKind === "enemy" ? bt : bte, b.pos.x, b.pos.y, 0.4 * 1);
    }
    // hp bars on top
    for (const t of state.towers) {
      if (!t.dead && t.currentHp < t.maxHp) this.hpBar(t.pos.x, t.pos.y + 0.58, t.currentHp / t.maxHp);
    }
    for (const e of state.enemies) {
      if (e.dead || e.hp >= e.maxHp) continue;
      const s = e.isBoss ? BOSS_VISUAL_SCALE : 1;
      this.hpBar(e.pos.x, e.pos.y + 0.5 * s + 0.08, e.hp / e.maxHp, 0.8 * s);
    }
    for (const t of state.towers) {
      if (!t.dead && t.type === TowerType.Barricade && t.outpostNumber > 0) {
        this.text(`#${t.outpostNumber}`, t.pos.x, t.pos.y + 0.78, 0.26, state.isCoop ? OWNER_CSS[t.ownerId === 1 ? 1 : 0] : "#4d99ff");
      }
    }

    // placement preview (ghost + range ring), green when valid
    if (placing && view.preview) {
      const pv = view.preview;
      const cx = pv.cell.x + 0.5;
      const cy = pv.cell.y + 0.5;
      this.ring(cx, cy, pv.range, pv.valid ? OK_GREEN : RED, 0.35);
      const st = TOWER_STATS[pv.type];
      const src = pv.valid ? this.img(st.sprite) : this.tinted(st.sprite, [255, 102, 102]);
      this.sprite(src, cx, cy, 1, 0.5);
    }

    if (state.isCoop && view.partnerCursor) this.drawCursor(view.partnerCursor.x, view.partnerCursor.y, OWNER_CSS[me === 1 ? 0 : 1]);

    if (view.markCell) {
      const mc = view.markCell;
      const onCore = mc.x >= CORE_GRID_POS.x && mc.x <= CORE_GRID_POS.x + 1 && mc.y >= CORE_GRID_POS.y && mc.y <= CORE_GRID_POS.y + 1;
      const o = onCore ? worldToScreen(cam, CORE_GRID_POS.x, CORE_GRID_POS.y + 2) : worldToScreen(cam, mc.x, mc.y + 1);
      const side = (onCore ? 2 : 1) * cam.scale;
      ctx.strokeStyle = "#ffd673";
      ctx.lineWidth = Math.max(2, 0.06 * cam.scale);
      ctx.strokeRect(o.x, o.y, side, side);
    }

    // core HP text on hover (CoreHPDisplay)
    const hc = view.hoverCell;
    if (hc && hc.x >= CORE_GRID_POS.x && hc.x <= CORE_GRID_POS.x + 1 && hc.y >= CORE_GRID_POS.y && hc.y <= CORE_GRID_POS.y + 1) {
      const f = state.life / state.initialLife;
      this.text(`HP: ${state.life.toFixed(1)}/${state.initialLife.toFixed(1)}`, coreX - 1.2, coreY + 1.5, 0.3, f > 0.5 ? "#33ff33" : f > 0.2 ? "#ffff33" : "#ff3333");
    }
    // enemy / tower hp text on hover
    if (hoverTower) {
      this.text(`HP ${hoverTower.currentHp.toFixed(1)}/${hoverTower.maxHp.toFixed(1)}`, hoverTower.pos.x, hoverTower.pos.y - 0.75, 0.26, "#ffffff");
    }
  }

  /** CO-OP: owner-coloured outline under each tower + Interlink pulse */
  private drawOwnerMark(t: TowerState, nowMs: number): void {
    const ctx = this.ctx;
    const p = worldToScreen(this.cam, t.pos.x, t.pos.y);
    const c = OWNER_RGB[t.ownerId === 1 ? 1 : 0]!;
    const half = 0.48 * this.cam.scale;
    ctx.lineWidth = Math.max(2, 0.05 * this.cam.scale);
    ctx.strokeStyle = rgba(c, 0.9);
    ctx.strokeRect(p.x - half, p.y - half, half * 2, half * 2);
    if (t.interlinked) {
      const pulse = 0.5 + 0.5 * Math.sin(nowMs / 250);
      ctx.beginPath();
      ctx.arc(p.x, p.y, (0.62 + 0.08 * pulse) * this.cam.scale, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,230,120,${0.35 + 0.4 * pulse})`;
      ctx.stroke();
    }
  }

  /** CO-OP: pending Union ghost (blinking) and the outpost a Siege Marker is aiming at */
  private drawCoopOverlays(state: GameState, nowMs: number): void {
    const blink = 0.35 + 0.35 * (0.5 + 0.5 * Math.sin(nowMs / 150));
    const u = state.coop.unionPending;
    if (u) this.sprite(this.img(TOWER_STATS[u.towerType].sprite), u.cell.x + 0.5, u.cell.y + 0.5, 1, blink);
    for (const e of state.enemies) {
      if (e.dead || e.markedOutpostId === null || e.markedOutpostId < 0) continue;
      const o = state.towers.find((t) => t.id === e.markedOutpostId && !t.dead);
      if (o) this.ring(o.pos.x, o.pos.y, 0.8, RED, blink + 0.2);
    }
  }

  private drawCursor(wx: number, wy: number, color: string): void {
    const ctx = this.ctx;
    const p = worldToScreen(this.cam, wx, wy);
    const k = Math.max(14, 0.45 * this.cam.scale);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 0.45 * k, p.y + 0.95 * k);
    ctx.lineTo(p.x + 0.17 * k, p.y + 0.78 * k);
    ctx.lineTo(p.x - 0.12 * k, p.y + 1.1 * k);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#000";
    ctx.stroke();
  }

  private drawTower(state: GameState, t: TowerState, setup: boolean): void {
    const st = TOWER_STATS[t.type];
    const offline = t.requiresSupply && t.isOffline && st.offlineSprite !== null;
    const path = offline ? st.offlineSprite! : st.sprite;
    // Tower.ComputePhaseBaseColor: towers from earlier waves are dim and 75% opaque during Setup
    const dim = setup && t.placedWave !== state.wave;
    const base = dim ? 0.5 : 1;
    const alpha = dim ? 0.75 : 1;
    // Tower.ComputeSupplyTintedColor: during the offline grace period the sprite blinks towards red (sin(t*10), x0.7)
    if (t.type !== TowerType.Barricade && t.requiresSupply && !t.isOffline && t.offlineGraceTimer >= 0) {
      const blink = Math.round(((Math.sin((performance.now() / 1000) * 10) + 1) / 2) * 0.7 * 8) / 8; // 8 levels keep the tint cache small
      const lerp = (a: number, b: number): number => Math.round((a + (b - a) * blink) * 255);
      this.sprite(this.tinted(path, [lerp(base, 1), lerp(base, 0.25), lerp(base, 0.2)]), t.pos.x, t.pos.y, 1, alpha);
    } else if (dim) {
      this.sprite(this.tinted(path, [128, 128, 128]), t.pos.x, t.pos.y, 1, alpha);
    } else {
      this.sprite(this.img(path), t.pos.x, t.pos.y, 1);
    }
  }

  private drawEnemy(e: EnemyState): void {
    const path = ENEMY_SPRITES[e.kind];
    const size = e.isBoss ? BOSS_VISUAL_SCALE : 1;
    const src = e.slowMultiplier < 1 ? this.tinted(path, [153, 217, 255]) : this.img(path);
    this.sprite(src, e.pos.x, e.pos.y, size);
  }
}

// keep CellType referenced for readers: occupancy is drawn via the sprites above, not per cell
void CellType;
