// ForestEdgeRenderer.cs + Assets/Art/Shaders/ForestEdge.shader as a CPU port (the shader runs once per wall change into
// small RGBA layers, not per frame). Pure functions: no DOM, so they are unit-tested with a synthetic noise texture.
//
// Mask (ForestEdgeRenderer.RebuildMask): forest = wall cell or cell without a ground tile = 1, corridor = 0, 4 texels per
// cell, 6 cells of margin around the ground bounds, two 3x3 box blurs (edge-clamped). The shader then perturbs the mask with
// three noise octaves and builds: foliage (the forest texture, rim-darkened), a moss/earth verge and a canopy contact shadow.

export const TEXELS_PER_CELL = 4;
export const MARGIN_CELLS = 6;

/** Resources/Art/ForestEdge.mat */
export const FOREST_PARAMS = {
  noiseAmp: 0.8,
  noiseScale: 0.35,
  vergeWidth: 0.4,
  vergeColorA: [0.13, 0.1, 0.07] as const,
  vergeColorB: [0.12, 0.2, 0.08] as const,
  shadowStrength: 0.3,
  rimDark: 0.5,
};

export interface Mask {
  w: number;
  h: number;
  /** 0..1, row 0 = lowest world y (Unity texture orientation) */
  data: Float32Array;
  /** world position of the lower-left corner and size in cells */
  minX: number;
  minY: number;
  cellsX: number;
  cellsY: number;
}

export interface NoiseTexture {
  w: number;
  h: number;
  /** R channel, 0..255, row 0 = top of the image */
  data: Uint8Array;
}

function blur(src: Float32Array, dst: Float32Array, w: number, h: number): void {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = Math.min(Math.max(y + dy, 0), h - 1);
        for (let dx = -1; dx <= 1; dx++) {
          const xx = Math.min(Math.max(x + dx, 0), w - 1);
          sum += src[yy * w + xx];
        }
      }
      dst[y * w + x] = sum / 9;
    }
  }
}

/**
 * ForestEdgeRenderer.RebuildMask. `groundMin` / `groundMax` = inclusive ground tile bounds (cellBounds); `isForest(x, y)` says
 * whether the cell is a wall tile or has no ground tile.
 */
export function buildMask(
  groundMin: { x: number; y: number },
  groundMax: { x: number; y: number },
  isForest: (x: number, y: number) => boolean,
): Mask {
  const minX = groundMin.x - MARGIN_CELLS;
  const minY = groundMin.y - MARGIN_CELLS;
  const cellsX = groundMax.x - groundMin.x + 1 + MARGIN_CELLS * 2;
  const cellsY = groundMax.y - groundMin.y + 1 + MARGIN_CELLS * 2;
  const w = cellsX * TEXELS_PER_CELL;
  const h = cellsY * TEXELS_PER_CELL;
  const raw = new Float32Array(w * h);
  for (let cy = 0; cy < cellsY; cy++) {
    for (let cx = 0; cx < cellsX; cx++) {
      if (!isForest(minX + cx, minY + cy)) continue;
      for (let ty = 0; ty < TEXELS_PER_CELL; ty++) {
        for (let tx = 0; tx < TEXELS_PER_CELL; tx++) raw[(cy * TEXELS_PER_CELL + ty) * w + cx * TEXELS_PER_CELL + tx] = 1;
      }
    }
  }
  const tmp = new Float32Array(w * h);
  blur(raw, tmp, w, h);
  blur(tmp, raw, w, h);
  return { w, h, data: raw, minX, minY, cellsX, cellsY };
}

/** Bilinear, clamp-to-edge sample of the mask at a world position (tex2D(_Mask, muv).r). */
export function sampleMask(m: Mask, wx: number, wy: number): number {
  const gx = ((wx - m.minX) / m.cellsX) * m.w - 0.5;
  const gy = ((wy - m.minY) / m.cellsY) * m.h - 0.5;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const at = (x: number, y: number): number => m.data[Math.min(Math.max(y, 0), m.h - 1) * m.w + Math.min(Math.max(x, 0), m.w - 1)];
  const a = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
  const b = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
  return a * (1 - fy) + b * fy;
}

/** Bilinear, repeat-wrapped sample of the noise R channel at texture coordinate (u, v), v up. Returns 0..1. */
export function sampleNoise(t: NoiseTexture, u: number, v: number): number {
  const gx = u * t.w - 0.5;
  const gy = v * t.h - 0.5;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const wrap = (i: number, n: number): number => ((i % n) + n) % n;
  const at = (x: number, y: number): number => t.data[(t.h - 1 - wrap(y, t.h)) * t.w + wrap(x, t.w)];
  const a = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
  const b = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
  return (a * (1 - fy) + b * fy) / 255;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
}

export interface ForestRegion {
  /** world position of the lower-left corner, size in cells */
  minX: number;
  minY: number;
  cols: number;
  rows: number;
  /** output pixels per cell */
  ppc: number;
}

export interface ForestLayers {
  width: number;
  height: number;
  /** straight-alpha RGBA: the earth / moss verge and the canopy contact shadow (drawn over the ground) */
  base: Uint8ClampedArray;
  /** RGBA with only alpha used: foliage coverage (the forest texture is composited through it) */
  foliage: Uint8ClampedArray;
  /** RGBA, black with alpha = how much the foliage is darkened (rim) */
  rim: Uint8ClampedArray;
}

/** ForestEdge.shader frag(), evaluated on a pixel grid covering `region`. Row 0 = highest world y (canvas orientation). */
export function computeForestLayers(mask: Mask, noise: NoiseTexture, region: ForestRegion, p = FOREST_PARAMS): ForestLayers {
  const width = region.cols * region.ppc;
  const height = region.rows * region.ppc;
  const base = new Uint8ClampedArray(width * height * 4);
  const foliage = new Uint8ClampedArray(width * height * 4);
  const rimOut = new Uint8ClampedArray(width * height * 4);
  const top = region.minY + region.rows;
  for (let py = 0; py < height; py++) {
    const wy = top - (py + 0.5) / region.ppc;
    for (let px = 0; px < width; px++) {
      const wx = region.minX + (px + 0.5) / region.ppc;
      const m = sampleMask(mask, wx, wy);
      const n1 = sampleNoise(noise, wx * p.noiseScale, wy * p.noiseScale);
      const n2 = sampleNoise(noise, wx * (p.noiseScale * 3.1) + 0.37, wy * (p.noiseScale * 3.1) + 0.37);
      const n3 = sampleNoise(noise, wx * (p.noiseScale * 8.3) + 0.11, wy * (p.noiseScale * 8.3) + 0.11);
      const n = n1 * 0.5 + n2 * 0.3 + n3 * 0.2;
      const d = m + (n - 0.5) * p.noiseAmp;

      const foliageA = smoothstep(0.47, 0.53, d);
      const rim = smoothstep(0.5, 0.78, d);
      const rimDarkA = 1 - (1 - p.rimDark + p.rimDark * rim); // forest *= lerp(1 - rimDark, 1, rim)

      const vergeT = smoothstep(0.5 - p.vergeWidth, 0.5, d);
      const mossN = sampleNoise(noise, wx * 0.9 + 0.71, wy * 0.9 + 0.71);
      const mt = smoothstep(0.35, 0.65, mossN);
      const vr = p.vergeColorA[0] + (p.vergeColorB[0] - p.vergeColorA[0]) * mt;
      const vg = p.vergeColorA[1] + (p.vergeColorB[1] - p.vergeColorA[1]) * mt;
      const vb = p.vergeColorA[2] + (p.vergeColorB[2] - p.vergeColorA[2]) * mt;
      const vergeA = vergeT * (0.5 + 0.4 * n2);
      const shadowA = p.shadowStrength * smoothstep(0.5 - p.vergeWidth * 1.5, 0.5, d);
      const baseA = shadowA + vergeA * (1 - shadowA);
      const wS = shadowA * (1 - vergeA);
      const inv = 1 / Math.max(baseA, 1e-4);

      const i = (py * width + px) * 4;
      base[i] = (vr * vergeA + 0.02 * wS) * inv * 255;
      base[i + 1] = (vg * vergeA + 0.02 * wS) * inv * 255;
      base[i + 2] = (vb * vergeA + 0.03 * wS) * inv * 255;
      base[i + 3] = baseA * 255;
      foliage[i + 3] = foliageA * 255;
      rimOut[i + 3] = rimDarkA * 255;
    }
  }
  return { width, height, base, foliage, rim: rimOut };
}
