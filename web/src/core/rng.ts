// Seeded RNG (mulberry32). The whole RNG state is one uint32 stored in GameState.rng so it serializes
// and replays deterministically. core must never use Math.random (replaces UnityEngine.Random).

/** Anything that owns an `rng` uint32 slot (GameState). */
export interface RngHolder {
  rng: number;
}

/** Normalizes any number to a uint32 seed. */
export function seedToState(seed: number): number {
  return (seed >>> 0) || 0x9e3779b9;
}

/** Random.value equivalent: float in [0, 1). Advances state. */
export function rngNext(h: RngHolder): number {
  h.rng = (h.rng + 0x6d2b79f5) >>> 0;
  let t = h.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Random.Range(int min, int maxExclusive) equivalent. */
export function rngInt(h: RngHolder, maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  return Math.floor(rngNext(h) * maxExclusive);
}

/** Random.Range(float min, float max) equivalent. */
export function rngRange(h: RngHolder, min: number, max: number): number {
  return min + rngNext(h) * (max - min);
}
