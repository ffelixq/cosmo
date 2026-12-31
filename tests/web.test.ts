import { describe, expect, it } from "vitest";
import { estimateWaits, mean } from "../src/engine";
import { FOOD_SECONDS, SAMPLE_CANTEEN } from "../src/engine/sampleCanteen";
import { getAnswer } from "../src/web/answer";
import { busyness, sortRows } from "../src/web/board";
import { dishFor } from "../src/web/stallLook";
import { formatPeople, formatTime, formatWait, fromTimeInput, toTimeInput } from "../src/web/format";
import {
  fromHash,
  newId,
  parseState,
  runsFor,
  sampleState,
  scaleTo,
  timesToSimulate,
  toCanteen,
  toHash,
  validate,
  type FormState,
} from "../src/web/state";

const estimateFor = (s: FormState) => estimateWaits(toCanteen(s), { ...timesToSimulate(s), runs: 40 });

describe("formatting", () => {
  it("shows 12-hour times", () => {
    expect([0, 690, 720, 750, 1439, 1440].map((t) => formatTime(t).replace("\u00a0", " "))).toEqual([
      "12:00 am", "11:30 am", "12:00 pm", "12:30 pm", "11:59 pm", "12:00 am",
    ]);
  });

  it("reads and writes time inputs", () => {
    expect(toTimeInput(545)).toBe("09:05");
    expect(fromTimeInput("09:05")).toBe(545);
    for (const bad of ["", "25:00", "12:75", "lunch"]) expect(fromTimeInput(bad)).toBeNaN();
  });

  it("words wait ranges without ever saying 0 to 0", () => {
    expect(formatWait({ low: 0, high: 0 })).toBe("under 1 min");
    expect(formatWait({ low: 0.2, high: 2.1 })).toBe("up to 3 min");
    expect(formatWait({ low: 6.4, high: 9.3 })).toBe("6 to 10 min");
    expect(formatWait({ low: 5, high: 5 })).toBe("5 min");
  });

  it("words people ahead", () => {
    expect(formatPeople({ low: 0, high: 0 })).toBe("no one ahead");
    expect(formatPeople({ low: 3, high: 8.2 })).toBe("3 to 9 ahead");
  });

});

describe("form to engine", () => {
  it("turns the sample form back into the sample canteen", () => {
    expect(toCanteen(sampleState())).toEqual(SAMPLE_CANTEEN);
    expect(validate(sampleState()).size).toBe(0);
  });

  it("scales serving times but keeps their variation", () => {
    expect(scaleTo(FOOD_SECONDS, 80)).toEqual({ kind: "triangular", min: 60, mode: 80, max: 90 });
    expect(mean(scaleTo(FOOD_SECONDS, 80))).toBeCloseTo(2 * mean(FOOD_SECONDS));
  });

  it("makes a separate cashier a second line", () => {
    const s = sampleState();
    s.stalls[0]!.cashiers = 2;
    expect(toCanteen(s).stalls[0]!.stages.map((x) => [x.name, x.staff])).toEqual([["Order", 2], ["Pay", 2]]);
  });

  it("simulates the exact time you arrive", () => {
    const s = { ...sampleState(), classEnds: 736 };
    expect(estimateFor(s).times).toContain(741);
  });

  it("uses fewer runs for big canteens", () => {
    const s = sampleState();
    expect(runsFor(s)).toBe(200);
    s.classes[0]!.students = 2600;
    expect(runsFor(s)).toBe(50);
  });
});

describe("validation", () => {
  const problems = (edit: (s: FormState) => void) => {
    const s = sampleState();
    edit(s);
    return [...validate(s).keys()];
  };

  it("points at the field that is wrong", () => {
    expect(problems((s) => (s.stalls[0]!.staff = 0))).toEqual(["chicken-rice.staff"]);
    expect(problems((s) => (s.stalls[0]!.staff = 1.5))).toEqual(["chicken-rice.staff"]);
    expect(problems((s) => (s.eatMinutes = NaN))).toEqual(["eatMinutes"]);
    expect(problems((s) => (s.classes[0]!.name = " "))).toEqual(["a.name"]);
    expect(problems((s) => (s.backInClass = s.classEnds))).toEqual(["backInClass"]);
    expect(problems((s) => (s.closes = s.opens))).toEqual(["closes"]);
    expect(problems((s) => (s.stallId = "gone"))).toEqual(["stallId"]);
  });

  it("limits the size of the canteen", () => {
    expect(problems((s) => (s.classes[0]!.students = 2900))).toEqual(["classes"]);
    expect(problems((s) => (s.stalls = []))).toEqual(["stalls"]);
    expect(problems((s) => s.stalls.forEach((x) => (x.popularity = 0)))).toEqual(["stalls"]);
  });
});

describe("saved and shared setups", () => {
  it("survives a round trip", () => {
    const s = sampleState();
    s.stalls[0]!.name = "Nasi lemak & 100% <b>good</b> 鸡饭";
    expect(parseState(JSON.stringify(s))).toEqual(s);
    expect(fromHash(toHash(s))).toEqual(s);
  });

  it("ignores broken data instead of crashing", () => {
    const { stalls: _, ...noStalls } = sampleState();
    const badStall = { ...sampleState(), stalls: [null] };
    const twins = sampleState();
    twins.stalls[1]!.id = twins.stalls[0]!.id;
    const tooBig = sampleState();
    tooBig.classes[0]!.students = 1e9;
    for (const bad of [null, "", "{", "null", "[]", "7", ...[noStalls, badStall, twins, tooBig].map((x) => JSON.stringify(x))]) {
      expect(parseState(bad)).toBeNull();
    }
    for (const bad of ["", "#setup", "#setup=%", "#setup=%7B"]) expect(fromHash(bad)).toBeNull();
  });

  it("never reuses an id", () => {
    const s = sampleState();
    s.stalls[0]!.id = "new-1";
    expect(newId(s)).toBe("new-2");
  });
});

describe("the answer", () => {
  it("suggests a time inside the break", () => {
    const s = sampleState();
    const answer = getAnswer(s, estimateFor(s));
    if (!answer.fits) throw new Error("expected something to fit");
    expect(answer.joinAt).toBeGreaterThanOrEqual(s.classEnds + s.walkMinutes);
    expect(answer.foodBy + s.eatMinutes).toBeLessThanOrEqual(s.backInClass - s.walkMinutes);
  });

  it("offers a sooner option only when it really is sooner", () => {
    const s = sampleState();
    const estimate = estimateFor(s);
    const answer = getAnswer(s, estimate);
    if (!answer.fits) throw new Error("expected something to fit");
    expect(answer.sooner).toMatch(/^Want to eat sooner\? Join .+ at 12:35/);
    const late = { ...s, classEnds: 13 * 60 + 40, backInClass: 14 * 60 + 40 };
    const quiet = getAnswer(late, estimateFor(late));
    expect(quiet).toMatchObject({ fits: true, sooner: "It is also the quickest way to get food." });
  });

  it("gives changes that really work when nothing fits", () => {
    const s = { ...sampleState(), classEnds: 750, backInClass: 775, eatMinutes: 20 };
    const answer = getAnswer(s, estimateFor(s));
    if (answer.fits) throw new Error("expected nothing to fit");
    const late = Number(/about (\d+) min late/.exec(answer.reason)![1]);
    const longer = { ...s, backInClass: s.backInClass + late };
    expect(getAnswer(longer, estimateFor(longer)).fits).toBe(true);
    const faster = { ...s, eatMinutes: s.eatMinutes - late };
    expect(getAnswer(faster, estimateFor(faster)).fits).toBe(true);
  });

  it("explains when walking uses up the break", () => {
    const s = { ...sampleState(), classEnds: 750, backInClass: 760 };
    expect(getAnswer(s, estimateFor(s))).toMatchObject({ fits: false, reason: expect.stringContaining("Walking") });
  });
});

describe("the board", () => {
  it("puts the shortest wait first and leaves ties where they were", () => {
    const rows = [{ id: "a", wait: 9.4 }, { id: "b", wait: 2 }, { id: "c", wait: 8.6 }];
    expect(sortRows(rows, ["a", "b", "c"])).toEqual(["b", "a", "c"]);
    expect(sortRows(rows, ["c", "b", "a"])).toEqual(["b", "c", "a"]);
  });

  it("draws one hill value per time", () => {
    const estimate = estimateWaits(SAMPLE_CANTEEN, { from: 720, to: 760, step: 10, runs: 5, seed: 1 });
    const hills = busyness(estimate);
    expect(hills).toHaveLength(estimate.times.length);
    expect(Math.max(...hills)).toBeGreaterThan(hills[0]!);
  });

  it("chooses a drawing from the stall's name", () => {
    const names = ["Chicken rice", "Noodles", "Mixed rice", "Western", "Teh and kopi", "Stall 5"];
    expect(names.map(dishFor)).toEqual(["chickenRice", "noodles", "tray", "burger", "drink", "plate"]);
  });
});
