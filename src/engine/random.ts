/**
 * Random numbers.
 *
 * We use our own seeded generator instead of Math.random() so that the same
 * inputs always give the same answer. That makes results repeatable and testable.
 */

/** Returns a number from 0 (included) up to 1 (not included). */
export type Rng = () => number;

/** "mulberry32": a tiny, well-known public-domain generator. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How long something takes, or how that time varies. The unit is chosen by the caller. */
export type Distribution =
  /** Always the same. */
  | { kind: "fixed"; value: number }
  /** Has a minimum, a most common value (mode) and a maximum. */
  | { kind: "triangular"; min: number; mode: number; max: number }
  /** Many short times and a few long ones. Used by the textbook queue formulas. */
  | { kind: "exponential"; mean: number };

export function sample(d: Distribution, rng: Rng): number {
  switch (d.kind) {
    case "fixed":
      return d.value;
    case "exponential":
      return -d.mean * Math.log(1 - rng());
    case "triangular": {
      const { min, mode, max } = d;
      if (max === min) return min;
      const u = rng();
      const split = (mode - min) / (max - min);
      return u < split
        ? min + Math.sqrt(u * (max - min) * (mode - min))
        : max - Math.sqrt((1 - u) * (max - min) * (max - mode));
    }
  }
}

export function mean(d: Distribution): number {
  switch (d.kind) {
    case "fixed":
      return d.value;
    case "exponential":
      return d.mean;
    case "triangular":
      return (d.min + d.mode + d.max) / 3;
  }
}
