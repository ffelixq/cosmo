import { describe, expect, it } from "vitest";
import { createRng, estimateWaits, findBestTime, type Estimate } from "../../src/engine";
import { SAMPLE_CANTEEN } from "../../src/engine/sampleCanteen";
import { between } from "./helpers";

const range = (median: number, high = median) => ({ low: median, median, high });

/** Build an estimate by hand. Each point is [time, median wait, slow-case total]. */
function handMade(stalls: Record<string, [number, number, number][]>): Estimate {
  return {
    runs: 1,
    times: Object.values(stalls)[0]!.map(([time]) => time),
    stalls: Object.entries(stalls).map(([stallId, rows]) => ({
      stallId,
      points: rows.map(([time, wait, slowTotal]) => ({
        time,
        wait: range(wait),
        total: range(wait + 1, slowTotal),
        peopleAhead: range(0),
      })),
    })),
  };
}

const estimate = handMade({
  rice: [[720, 10, 14], [730, 6, 9], [740, 2, 4]],
  noodles: [[720, 8, 12], [730, 5, 8], [740, 4, 6]],
});
const relaxed = { earliest: 0, mustFinishBy: 900, eatMinutes: 15 };

describe("findBestTime", () => {
  it("picks the shortest typical wait", () => {
    expect(findBestTime(estimate, relaxed)).toMatchObject({ stallId: "rice", joinAt: 740, foodBy: 744, wait: { median: 2 } });
  });

  it("respects the earliest time, including that exact minute", () => {
    expect(findBestTime(estimate, { ...relaxed, earliest: 740 })?.joinAt).toBe(740);
    expect(findBestTime(estimate, { ...relaxed, earliest: 740.1 })).toBeNull();
  });

  it("respects the deadline and eating time, using the slow case", () => {
    // Rice at 740: food by 744, plus 15 minutes to eat = 759.
    expect(findBestTime(estimate, { ...relaxed, mustFinishBy: 759 })).toMatchObject({ stallId: "rice", joinAt: 740 });
    // One minute less: the best that still fits is noodles at 730 (738 + 15 = 753).
    expect(findBestTime(estimate, { ...relaxed, mustFinishBy: 758 })).toMatchObject({ stallId: "noodles", joinAt: 730 });
    // More eating time has the same effect.
    expect(findBestTime(estimate, { ...relaxed, mustFinishBy: 759, eatMinutes: 16 })?.joinAt).toBe(730);
  });

  it("returns null when nothing fits", () => {
    expect(findBestTime(estimate, { ...relaxed, mustFinishBy: 740 })).toBeNull();
    expect(findBestTime(estimate, { ...relaxed, eatMinutes: 500 })).toBeNull();
    expect(findBestTime({ runs: 1, times: [], stalls: [] }, relaxed)).toBeNull();
  });

  it("only considers the chosen stalls", () => {
    expect(findBestTime(estimate, { ...relaxed, stallIds: ["noodles"] })).toMatchObject({ stallId: "noodles", joinAt: 740 });
    expect(findBestTime(estimate, { ...relaxed, stallIds: [] })).toBeNull();
    expect(findBestTime(estimate, { ...relaxed, stallIds: ["unknown"] })).toBeNull();
  });

  it("waits within half a minute count as equal, so the earlier time wins", () => {
    const close = handMade({ a: [[720, 2.6, 4], [730, 2.5, 4], [740, 2, 4]] });
    expect(findBestTime(close, relaxed)?.joinAt).toBe(730);
  });

  it("at the same time, the shorter wait wins", () => {
    expect(findBestTime(handMade({ a: [[720, 2.3, 4]], b: [[720, 2, 4]] }), relaxed)?.stallId).toBe("b");
  });

  it.each(["earliest", "mustFinishBy", "eatMinutes"] as const)("a missing number for %s is never silently ignored", (key) => {
    let answer: unknown = null;
    try {
      answer = findBestTime(estimate, { ...relaxed, [key]: NaN });
    } catch {
      // Throwing is fine as well.
    }
    expect(answer).toBeNull();
  });

  it("agrees with checking every option one by one, on a real estimate", () => {
    const real = estimateWaits(SAMPLE_CANTEEN, { from: 720, to: 800, step: 5, runs: 30 });
    const rng = createRng(9);
    for (let i = 0; i < 300; i++) {
      const options = { earliest: between(rng, 710, 800), mustFinishBy: between(rng, 720, 860), eatMinutes: between(rng, 0, 30) };
      const allowed = real.stalls.flatMap((s) =>
        s.points.filter((p) => p.time >= options.earliest && p.time + p.total.high + options.eatMinutes <= options.mustFinishBy),
      );
      const best = findBestTime(real, options);
      if (!best) {
        expect(allowed).toEqual([]);
        continue;
      }
      expect(best.joinAt).toBeGreaterThanOrEqual(options.earliest);
      expect(best.foodBy + options.eatMinutes).toBeLessThanOrEqual(options.mustFinishBy);
      const shortest = Math.min(...allowed.map((p) => p.wait.median));
      expect(best.wait.median).toBeLessThanOrEqual(shortest + 0.5);
      // Nothing earlier was just as good.
      expect(allowed.some((p) => p.time < best.joinAt && p.wait.median <= shortest + 0.5)).toBe(false);
    }
  });
});
