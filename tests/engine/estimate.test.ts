import { describe, expect, it } from "vitest";
import { estimateWaits, type Canteen, type Estimate } from "../../src/engine";
import { SAMPLE_CANTEEN } from "../../src/engine/sampleCanteen";
import { average, runWithTimeLimit, simpleStall, smallCanteen } from "./helpers";

const LUNCH = { from: 720, to: 790, step: 10 };
const points = (e: Estimate) => e.stalls.flatMap((s) => s.points);
const averageMedian = (e: Estimate) => average(points(e).map((p) => p.wait.median));

describe("estimateWaits: shape of the answer", () => {
  const estimate = estimateWaits(SAMPLE_CANTEEN, { ...LUNCH, runs: 50 });

  it("has one entry per stall and one point per time, in order", () => {
    expect(estimate.stalls.map((s) => s.stallId)).toEqual(SAMPLE_CANTEEN.stalls.map((s) => s.id));
    expect(estimate.times).toEqual([720, 730, 740, 750, 760, 770, 780, 790]);
    for (const s of estimate.stalls) expect(s.points.map((p) => p.time)).toEqual(estimate.times);
  });

  it("low <= median <= high, all real numbers of 0 or more, and total is longer than wait", () => {
    for (const p of points(estimate)) {
      for (const r of [p.wait, p.total, p.peopleAhead]) {
        expect(Number.isFinite(r.high) && r.low >= 0).toBe(true);
        expect(r.low).toBeLessThanOrEqual(r.median);
        expect(r.median).toBeLessThanOrEqual(r.high);
      }
      expect(p.total.median).toBeGreaterThan(p.wait.median);
    }
  });

  it("the same options always give the same answer", () => {
    expect(estimateWaits(SAMPLE_CANTEEN, { ...LUNCH, runs: 50 })).toEqual(estimate);
  });

  it("asking about more times does not change how many people are seen", () => {
    const fine = estimateWaits(SAMPLE_CANTEEN, { ...LUNCH, step: 5, runs: 200 });
    const coarse = estimateWaits(SAMPLE_CANTEEN, { ...LUNCH, step: 10, runs: 200 });
    // Everyone else's day is identical, so the number of people seen must be identical.
    coarse.stalls.forEach((s, i) =>
      s.points.forEach((p, t) => expect(fine.stalls[i]!.points[t * 2]!.peopleAhead).toEqual(p.peopleAhead)),
    );
  });
});

describe("the list of times", () => {
  const times = (from: number, to: number, step?: number) =>
    estimateWaits(smallCanteen(), { from, to, step, runs: 1 }).times;

  it("uses a 2-minute step by default and includes both ends", () => {
    expect(times(720, 726)).toEqual([720, 722, 724, 726]);
    expect(times(720, 720)).toEqual([720]);
  });

  it("stops before the end if the step does not fit", () => {
    expect(times(720, 725, 2)).toEqual([720, 722, 724]);
  });

  it.each([
    [720, 723, 0.1, 31],
    [720, 720.3, 0.1, 4],
    [720, 721, 1 / 3, 4],
    [0, 0.3, 0.1, 4],
    [0, 0.7, 0.1, 8],
    [720.1, 720.7, 0.2, 4],
  ])("from %d to %d in steps of %d keeps the end time", (from, to, step, count) => {
    const list = times(from, to, step);
    expect(list).toHaveLength(count);
    expect(list.at(-1)).toBeCloseTo(to, 8);
  });
});

describe("sensible reactions to changes", () => {
  const estimate = (canteen: Canteen) => estimateWaits(canteen, { ...LUNCH, runs: 200 });
  const withStaff = (extra: number): Canteen => ({
    ...SAMPLE_CANTEEN,
    stalls: SAMPLE_CANTEEN.stalls.map((s) => ({ ...s, stages: s.stages.map((g) => ({ ...g, staff: g.staff + extra })) })),
  });
  const withStudents = (times: number): Canteen => ({
    ...SAMPLE_CANTEEN,
    classes: SAMPLE_CANTEEN.classes.map((c) => ({ ...c, students: Math.round(c.students * times) })),
  });

  it("more staff makes waits shorter", () => {
    const waits = [0, 1, 2].map((extra) => averageMedian(estimate(withStaff(extra))));
    expect(waits[1]!).toBeLessThan(waits[0]!);
    expect(waits[2]!).toBeLessThanOrEqual(waits[1]!);
  });

  it("extra staff at one stall does not make the average wait meaningfully worse", () => {
    const before = averageMedian(estimate(SAMPLE_CANTEEN));
    SAMPLE_CANTEEN.stalls.forEach((_, chosen) => {
      const stalls = SAMPLE_CANTEEN.stalls.map((s, i) => (i === chosen ? withStaff(1).stalls[i]! : s));
      expect(averageMedian(estimate({ ...SAMPLE_CANTEEN, stalls }))).toBeLessThan(before + 0.1);
    });
  });

  it("more students makes waits longer", () => {
    const waits = [0, 0.5, 1, 2].map((times) => averageMedian(estimate(withStudents(times))));
    for (let i = 1; i < waits.length; i++) expect(waits[i]!).toBeGreaterThan(waits[i - 1]!);
  });

  it("only classes of 0 and no walk-ins means no wait at all", () => {
    const e = estimate({ ...withStudents(0), walkIns: [] });
    expect(points(e).every((p) => p.wait.high === 0 && p.peopleAhead.high === 0 && p.total.low > 0)).toBe(true);
  });
});

describe("how much the answer depends on luck", () => {
  it("another seed moves the median wait only slightly at 200 runs", () => {
    const [first, ...others] = [1, 2, 3, 4, 5].map((seed) => estimateWaits(SAMPLE_CANTEEN, { ...LUNCH, seed }));
    for (const other of others) {
      const moves = points(other).map((p, i) => Math.abs(p.wait.median - points(first!)[i]!.wait.median));
      expect(average(moves)).toBeLessThan(0.5);
      expect(Math.max(...moves)).toBeLessThan(2);
    }
  });
});

describe("bad options", () => {
  const good = { from: 720, to: 730 };
  it.each([
    ["end before start", { ...good, to: 700 }],
    ["NaN start", { ...good, from: NaN }],
    ["NaN end", { ...good, to: NaN }],
    ["step 0", { ...good, step: 0 }],
    ["negative step", { ...good, step: -1 }],
    ["NaN step", { ...good, step: NaN }],
    ["infinite step", { ...good, step: Infinity }],
    ["0 runs", { ...good, runs: 0 }],
    ["NaN runs", { ...good, runs: NaN }],
    ["half a run", { ...good, runs: 1.5 }],
  ])("%s gives a readable error", (_name, options) => {
    expect(() => estimateWaits(smallCanteen(), options)).toThrow(/Check/);
  });

  it("a broken canteen is reported too", () => {
    expect(() => estimateWaits(smallCanteen({ stalls: [simpleStall("x", 10, 0)] }), good)).toThrow(/staff/);
  });

  it.each([
    ["an endless end time", "engine.estimateWaits(canteen, { from: 720, to: Infinity })"],
    ["a start infinitely long ago", "engine.estimateWaits(canteen, { from: -Infinity, to: 720 })"],
    ["endless runs", "engine.estimateWaits(canteen, { from: 720, to: 730, runs: Infinity })"],
    ["a step too small to move the clock", "engine.estimateWaits(canteen, { from: 720, to: 730, step: 1e-20 })"],
  ])("%s does not freeze the program", async (_name, code) => {
    expect(await runWithTimeLimit(code)).toMatch(/^threw/);
  });
});
