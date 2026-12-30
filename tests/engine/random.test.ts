import { describe, expect, it } from "vitest";
import { createRng, mean, sample, type Distribution } from "../../src/engine";
import { average } from "./helpers";

const draw = (d: Distribution, count = 50_000, seed = 7) => {
  const rng = createRng(seed);
  return Array.from({ length: count }, () => sample(d, rng));
};

describe("createRng", () => {
  it("repeats exactly with the same seed and differs with another seed", () => {
    const take = (seed: number) => {
      const rng = createRng(seed);
      return Array.from({ length: 100 }, rng);
    };
    expect(take(5)).toEqual(take(5));
    expect(take(5)).not.toEqual(take(6));
  });

  it("spreads evenly over 0 to 1", () => {
    const rng = createRng(1);
    const buckets: number[] = Array(10).fill(0);
    for (let i = 0; i < 100_000; i++) {
      const x = rng();
      expect(x >= 0 && x < 1).toBe(true);
      buckets[Math.floor(x * 10)]!++;
    }
    for (const count of buckets) expect(Math.abs(count - 10_000)).toBeLessThan(500);
  });

  it("gives unrelated first numbers for neighbouring seeds (each simulated lunch uses the next seed)", () => {
    const firsts = Array.from({ length: 20_000 }, (_, seed) => createRng(seed)());
    expect(average(firsts)).toBeCloseTo(0.5, 1);
    // Correlation between one seed's first number and the next seed's.
    const m = average(firsts);
    const together = average(firsts.slice(1).map((x, i) => (x - m) * (firsts[i]! - m)));
    const spread = average(firsts.map((x) => (x - m) ** 2));
    expect(Math.abs(together / spread)).toBeLessThan(0.03);
  });
});

describe("sample", () => {
  it.each([
    [30, 40, 45],
    [2, 5, 12],
    [10, 10, 20], // most common value is the minimum
    [10, 20, 20], // most common value is the maximum
  ])("triangular %d/%d/%d stays in bounds and has the right mean", (min, mode, max) => {
    const d = { kind: "triangular", min, mode, max } as const;
    const values = draw(d);
    expect(Math.min(...values)).toBeGreaterThanOrEqual(min);
    expect(Math.max(...values)).toBeLessThanOrEqual(max);
    expect(mean(d)).toBeCloseTo((min + mode + max) / 3);
    expect(Math.abs(average(values) - mean(d))).toBeLessThan((max - min) * 0.01);
  });

  it("triangular puts the right share below the mode", () => {
    const values = draw({ kind: "triangular", min: 0, mode: 2, max: 10 });
    expect(values.filter((v) => v < 2).length / values.length).toBeCloseTo(0.2, 1);
  });

  it("a triangle with no width always gives the same number", () => {
    expect(new Set(draw({ kind: "triangular", min: 7, mode: 7, max: 7 }, 100))).toEqual(new Set([7]));
  });

  it("exponential is never negative and has the right mean and shape", () => {
    const values = draw({ kind: "exponential", mean: 4 });
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(values.every(Number.isFinite)).toBe(true);
    expect(Math.abs(average(values) - 4)).toBeLessThan(0.1);
    // About 37% (1/e) should be longer than the mean.
    expect(values.filter((v) => v > 4).length / values.length).toBeCloseTo(0.368, 1);
  });

  it("fixed never varies", () => {
    expect(new Set(draw({ kind: "fixed", value: 3 }, 100))).toEqual(new Set([3]));
    expect(mean({ kind: "fixed", value: 3 })).toBe(3);
  });
});
