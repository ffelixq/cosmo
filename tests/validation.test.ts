import { describe, expect, it } from "vitest";
import { longRunWait, replayAhmad, runValidation, usluerCanteen } from "../src/validation/checks";
import { waitMD1, waitMM1, waitMMc, waitsOneServer } from "../src/validation/formulas";
import { AHMAD, USLUER } from "../src/validation/published";
import saved from "../src/validation/results.json";
import { judge, worst } from "../src/validation/verdict";

describe("formulas", () => {
  it("gives known textbook answers", () => {
    expect(waitMM1(0.5, 1)).toBeCloseTo(1); // 0.5 / (1 - 0.5)
    expect(waitMD1(0.5, 1)).toBeCloseTo(0.5);
    expect(waitMMc(1, 1, 2)).toBeCloseTo(1 / 3); // chance of waiting 1/3, spare capacity 1
  });

  it("Erlang C with one server is the same as M/M/1", () => {
    expect(waitMMc(0.8, 1, 1)).toBeCloseTo(waitMM1(0.8, 1));
  });

  it("says the wait is endless when customers arrive too fast", () => {
    expect(waitMM1(1, 1)).toBe(Infinity);
    expect(waitMMc(19.3, 3.1, 6)).toBe(Infinity);
  });

  it("works out waits for a known list of customers", () => {
    // B arrives 2 min into A's 3 min, so waits 1. C arrives after everyone has left.
    expect(waitsOneServer([0, 2, 10], [3, 1, 1])).toEqual([0, 1, 0]);
  });
});

describe("verdicts", () => {
  it("follows the stated limits", () => {
    expect(judge(101.9, 100)).toBe("match");
    expect(judge(102.1, 100)).toBe("close");
    expect(judge(89, 100)).toBe("differs");
    expect(judge(0.6, 1)).toBe("differs");
    expect(judge(0.6, 1, 0.5)).toBe("match");
  });

  it("scores a check by its worst row", () => {
    expect(worst(["match", "differs", "close"])).toBe("differs");
    expect(worst(["match", "match"])).toBe("match");
  });
});

describe("engine against exact answers", () => {
  // 20 runs of 20,000 customers. The seeds are fixed, so these can't fail by chance.
  // 5% is more than three times the expected random error at these loads.
  const within5Percent = (ours: number, exact: number) => expect(Math.abs(ours / exact - 1)).toBeLessThan(0.05);

  it("one server, random times", () => {
    const ours = longRunWait(0.7, { kind: "exponential", mean: 1 }, 1, 20_000, 11);
    within5Percent(ours.mean, waitMM1(0.7, 1));
  });

  it("one server, equal times", () => {
    const ours = longRunWait(0.7, { kind: "fixed", value: 1 }, 1, 20_000, 12);
    within5Percent(ours.mean, waitMD1(0.7, 1));
  });

  it("three servers sharing one line", () => {
    const ours = longRunWait(2.1, { kind: "exponential", mean: 1 }, 3, 20_000, 13);
    within5Percent(ours.mean, waitMMc(2.1, 1, 3));
  });

  it("replays the 28 recorded customers", () => {
    const waits = replayAhmad();
    expect(waits).toHaveLength(28);
    expect(waits.reduce((a, b) => a + b) / 28).toBeCloseTo(4.5 / 28);
    expect(Math.max(...waits)).toBeCloseTo(1.5);
  });
});

it("the paper's mismatched gap for customer 20 does not change the waits", () => {
  const work = AHMAD.riceMinutes.map((rice, i) => rice + AHMAD.payMinutes[i]!);
  const earlier = AHMAD.arrivals.map((t, i) => (i >= 19 ? t - 2 : t));
  expect(waitsOneServer(earlier, work)).toEqual(waitsOneServer(AHMAD.arrivals, work));
});

describe("runValidation", () => {
  const quick = runValidation(true);

  it("gives the same answer every time", () => {
    expect(runValidation(true)).toEqual(quick);
  });

  it("has the same checks and rows as the saved full run", () => {
    const outline = (r: { checks: { id: string; rows: { label: string }[] }[] }) =>
      r.checks.map((c) => [c.id, c.rows.map((row) => row.label)]);
    expect(saved.generatedWith.quick).toBe(false);
    expect(outline(saved)).toEqual(outline(quick));
  });

  it("does not hide results that disagree", () => {
    const verdict = (id: string) => quick.checks.find((c) => c.id === id)?.verdict;
    expect(verdict("ahmad-published")).toBe("differs");
    expect(verdict("jiao-overloaded")).toBe("not-comparable");
  });

  it("spreads the same number of customers in the even-arrivals scenario", () => {
    const total = (i: number) => usluerCanteen(USLUER.scenarios[i]!).walkIns.reduce((n, w) => n + w.perHour, 0);
    expect(USLUER.scenarios[4]!.even).toBe(true);
    expect(total(4)).toBe(total(0));
  });
});
