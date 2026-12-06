import { describe, expect, it } from "vitest";
import { MARGIN_CELLS, TEXELS_PER_CELL, buildMask, computeForestLayers, sampleMask, sampleNoise, type NoiseTexture } from "../src/render/forest";

const flatNoise = (v = 128): NoiseTexture => ({ w: 4, h: 4, data: new Uint8Array(16).fill(v) });

describe("ForestEdge mask (ForestEdgeRenderer.RebuildMask)", () => {
  // ground 0..9 x 0..9, corridor = rows y 4 and 5
  const isForest = (x: number, y: number): boolean => !(x >= 0 && x <= 9 && (y === 4 || y === 5));
  const mask = buildMask({ x: 0, y: 0 }, { x: 9, y: 9 }, isForest);

  it("has 4 texels per cell and a 6-cell margin around the ground bounds", () => {
    expect(mask.cellsX).toBe(10 + MARGIN_CELLS * 2);
    expect(mask.w).toBe(mask.cellsX * TEXELS_PER_CELL);
    expect(mask.minX).toBe(-MARGIN_CELLS);
  });

  it("is 1 deep in the forest, 0 in the middle of a 2-cell corridor, and a smooth ramp in between", () => {
    expect(sampleMask(mask, 5, 8.5)).toBeCloseTo(1, 5);
    expect(sampleMask(mask, -3, 5)).toBeCloseTo(1, 5);
    const mid = sampleMask(mask, 5, 5); // corridor centre (the boundary of rows 4 and 5)
    expect(mid).toBeLessThan(0.2);
    const edge = sampleMask(mask, 5, 6); // corridor / forest boundary
    expect(edge).toBeGreaterThan(0.2);
    expect(edge).toBeLessThan(0.8);
    expect(sampleMask(mask, 5, 5.5)).toBeLessThan(sampleMask(mask, 5, 6.5));
  });

  it("is edge clamped (outside the mask stays forest)", () => {
    expect(sampleMask(mask, 500, 500)).toBeCloseTo(1, 5);
  });
});

describe("ForestEdge shader port", () => {
  const isForest = (x: number, y: number): boolean => !(x >= 0 && x <= 11 && y >= 4 && y <= 7);
  const mask = buildMask({ x: 0, y: 0 }, { x: 11, y: 11 }, isForest);
  const region = { minX: -2, minY: -2, cols: 16, rows: 16, ppc: 8 };
  const layers = computeForestLayers(mask, flatNoise(), region);
  const px = (wx: number, wy: number): number => {
    const x = Math.floor((wx - region.minX) * region.ppc);
    const y = Math.floor((region.minY + region.rows - wy) * region.ppc);
    return (y * layers.width + x) * 4;
  };

  it("sizes the layers cols*ppc x rows*ppc", () => {
    expect(layers.width).toBe(128);
    expect(layers.height).toBe(128);
    expect(layers.foliage.length).toBe(128 * 128 * 4);
  });

  it("foliage covers the deep forest and leaves the corridor open", () => {
    expect(layers.foliage[px(5, 10) + 3]).toBe(255);
    expect(layers.foliage[px(-1, 5) + 3]).toBe(255);
    expect(layers.foliage[px(5, 5.5) + 3]).toBe(0);
  });

  it("the earth/moss verge and the contact shadow sit on the corridor side of the edge", () => {
    const nearEdge = layers.base[px(5, 5.1) + 3];
    expect(nearEdge).toBeGreaterThan(0);
    expect(layers.base[px(5, 5.5) + 3]).toBeLessThan(255);
  });

  it("the foliage rim is darkened right at the edge and not deep inside", () => {
    expect(layers.rim[px(5, 10) + 3]).toBe(0);
  });
});

describe("noise sampling", () => {
  it("wraps (repeat) and is bilinear", () => {
    const t: NoiseTexture = { w: 2, h: 2, data: new Uint8Array([0, 255, 0, 255]) };
    expect(sampleNoise(t, 0.25, 0.5)).toBeCloseTo(0, 5);
    expect(sampleNoise(t, 0.75, 0.5)).toBeCloseTo(1, 5);
    expect(sampleNoise(t, 1.25, 0.5)).toBeCloseTo(0, 5);
    expect(sampleNoise(t, 0.5, 0.5)).toBeCloseTo(0.5, 5);
  });
});
