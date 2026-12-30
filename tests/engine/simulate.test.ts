import { describe, expect, it } from "vitest";
import {
  createRng,
  drawArrivals,
  drawServiceMinutes,
  guessWait,
  quantile,
  simulateLunch,
  StallLine,
  type Canteen,
  type Stall,
} from "../../src/engine";
import { SAMPLE_CANTEEN } from "../../src/engine/sampleCanteen";
import { average, fixed, referenceWaits, runWithTimeLimit, simpleStall, smallCanteen } from "./helpers";

const SEEDS = Array.from({ length: 20 }, (_, i) => i);

describe("simulateLunch: rules that must always hold", () => {
  it("serves every arrival exactly once", () => {
    for (const canteen of [smallCanteen(), SAMPLE_CANTEEN]) {
      for (const seed of SEEDS) {
        const joined = simulateLunch(canteen, seed).served.map((c) => c.joinedAt);
        expect(joined.sort((a, b) => a - b)).toEqual(drawArrivals(canteen, createRng(seed)));
      }
    }
  });

  it("waits are never negative and nobody finishes before joining and waiting", () => {
    for (const seed of SEEDS) {
      for (const c of simulateLunch(SAMPLE_CANTEEN, seed).served) {
        expect(c.waited).toBeGreaterThanOrEqual(0);
        expect(c.finishedAt - c.joinedAt).toBeGreaterThan(c.waited);
      }
    }
  });

  it("looking does not change what happens, even at odd or repeated times", () => {
    const looks = [0, 650, 720, 720, 725.5, 731, 5000];
    // Compare in joining order: the order of the `served` list itself is not promised.
    const servedInOrder = (seed: number, lookAt: number[]) =>
      simulateLunch(SAMPLE_CANTEEN, seed, lookAt).served.sort((a, b) => a.joinedAt - b.joinedAt);
    for (const seed of SEEDS) expect(servedInOrder(seed, looks)).toEqual(servedInOrder(seed, []));
  });

  it("people at a stall = people who joined minus people who left", () => {
    const times = [710, 722, 730, 745, 760, 800];
    for (const seed of SEEDS) {
      const { served, looks } = simulateLunch(SAMPLE_CANTEEN, seed, times);
      for (const look of looks) {
        look.stalls.forEach((seen, stallIndex) => {
          const here = served.filter((c) => c.stallIndex === stallIndex && c.joinedAt < look.time && c.finishedAt > look.time);
          expect(seen.peopleAhead).toBe(here.length);
        });
      }
    }
  });

  it("each stall's waits match the separately written calculation", () => {
    const canteen = smallCanteen();
    for (const seed of SEEDS) {
      const { served } = simulateLunch(canteen, seed);
      canteen.stalls.forEach((stall, i) => {
        const here = served.filter((c) => c.stallIndex === i).sort((a, b) => a.joinedAt - b.joinedAt);
        const minutes = i === 0 ? 40 / 60 : 60 / 60;
        const expected = referenceWaits([stall.stages[0]!.staff], here.map((c) => ({ arrives: c.joinedAt, service: [minutes] })));
        here.forEach((c, n) => expect(c.waited).toBeCloseTo(expected[n]!.waited, 8));
      });
    }
  });

  it("same seed gives the same lunch, another seed a different one", () => {
    expect(simulateLunch(smallCanteen(), 1, [730])).toEqual(simulateLunch(smallCanteen(), 1, [730]));
    expect(simulateLunch(smallCanteen(), 1)).not.toEqual(simulateLunch(smallCanteen(), 2));
  });

  it("does not modify its inputs", () => {
    const canteen = smallCanteen();
    const looks = [740, 720];
    simulateLunch(canteen, 1, looks);
    expect(canteen).toEqual(smallCanteen());
    expect(looks).toEqual([740, 720]);
  });
});

describe("arrivals and service times", () => {
  it("walk-ins arrive inside their window at about the right rate", () => {
    const canteen = smallCanteen({ classes: [], walkIns: [{ from: 600, to: 660, perHour: 50 }] });
    const days = Array.from({ length: 500 }, (_, seed) => drawArrivals(canteen, createRng(seed)));
    expect(days.flat().every((t) => t >= 600 && t < 660)).toBe(true);
    expect(Math.abs(average(days.map((d) => d.length)) - 50)).toBeLessThan(1.5);
  });

  it("students arrive in order, after class plus walking time", () => {
    const arrivals = drawArrivals(smallCanteen({ walkIns: [] }), createRng(1));
    expect(arrivals).toHaveLength(60);
    expect(arrivals).toEqual([...arrivals].sort((a, b) => a - b));
    expect(arrivals.every((t) => t >= 721 && t <= 728)).toBe(true);
  });

  it("adds up several times in one stage, turns seconds into minutes, and skips optional stages", () => {
    const stall: Stall = {
      ...simpleStall("x", 0),
      stages: [
        { name: "both", staff: 1, seconds: [fixed(60), fixed(30)] },
        { name: "sometimes", staff: 1, seconds: [fixed(60)], probability: 0.25 },
        { name: "never", staff: 1, seconds: [fixed(60)], probability: 0 },
        { name: "always", staff: 1, seconds: [fixed(6)], probability: 1 },
      ],
    };
    const rng = createRng(1);
    const draws = Array.from({ length: 10_000 }, () => drawServiceMinutes(stall, rng));
    expect(draws.every((d) => d[0] === 1.5 && d[2] === null && d[3] === 0.1)).toBe(true);
    expect(draws.filter((d) => d[1] !== null).length / draws.length).toBeCloseTo(0.25, 1);
  });
});

describe("choosing a stall", () => {
  const crowd = (students: number) => ({ ...smallCanteen().classes[0]!, students });
  const counts = (canteen: Canteen, seed: number) => {
    const n: number[] = canteen.stalls.map(() => 0);
    for (const c of simulateLunch(canteen, seed).served) n[c.stallIndex]!++;
    return n;
  };

  it("popularity 0 gets no one", () => {
    const stalls = [simpleStall("closed", 1, 1, 0), simpleStall("open", 40), simpleStall("closed too", 1, 1, 0)];
    for (const seed of SEEDS) {
      const [first, , last] = counts(smallCanteen({ stalls }), seed);
      expect([first, last]).toEqual([0, 0]);
    }
  });

  it("popularity 0 gets no one, even when people hate waiting", () => {
    // The empty, closed stall must not make every open stall look infinitely bad.
    const stalls = [simpleStall("closed", 1, 1, 0), simpleStall("open", 60)];
    expect(counts(smallCanteen({ stalls, queueTolerance: 0.001 }), 1)[0]).toBe(0);
  });

  it("with no lines, twice as popular means twice as many people", () => {
    const stalls = [simpleStall("a", 0, 1, 2), simpleStall("b", 0, 1, 1)];
    const [a, b] = counts(smallCanteen({ stalls, classes: [crowd(20_000)] }), 1);
    expect(a! / b!).toBeGreaterThan(1.9);
    expect(a! / b!).toBeLessThan(2.1);
  });

  it("a small queueTolerance keeps lines equal; a big one lets the popular stall fill up", () => {
    const stalls = [simpleStall("famous", 40, 1, 9), simpleStall("plain", 40, 1, 1)];
    const gap = (queueTolerance: number) => {
      const canteen = smallCanteen({ stalls, queueTolerance, walkIns: [], classes: [crowd(200)] });
      return average(
        SEEDS.map((seed) => {
          const [a, b] = simulateLunch(canteen, seed, [728]).looks[0]!.stalls;
          return Math.abs(a!.peopleAhead - b!.peopleAhead);
        }),
      );
    };
    expect(gap(0.01)).toBeLessThanOrEqual(1);
    expect(gap(1000)).toBeGreaterThan(50);
  });

  it("guessWait is 0 with a free server, then people to get through x time / staff", () => {
    const stall = simpleStall("s", 60, 2);
    const line = new StallLine([2]);
    const join = () => line.join({ serviceMinutes: [1] }, 0);
    join();
    expect(guessWait(stall, line)).toBe(0);
    join();
    expect(guessWait(stall, line)).toBe(0.5);
    join();
    expect(guessWait(stall, line)).toBe(1);
  });
});

describe("unusual but valid canteens", () => {
  it("nobody comes: empty classes and walk-ins", () => {
    const { served, looks } = simulateLunch(smallCanteen({ classes: [], walkIns: [] }), 1, [720]);
    expect(served).toEqual([]);
    expect(looks[0]!.stalls.every((s) => s.wait === 0 && s.peopleAhead === 0)).toBe(true);
  });

  it("a class of 0 and a walk-in rate of 0 add nobody", () => {
    const canteen = smallCanteen({ walkIns: [{ from: 700, to: 760, perHour: 0 }] });
    canteen.classes[0]!.students = 0;
    expect(simulateLunch(canteen, 1).served).toEqual([]);
  });

  it("zero-second service: everyone is served and nobody waits", () => {
    const { served } = simulateLunch(smallCanteen({ stalls: [simpleStall("instant", 0)] }), 1);
    expect(served.length).toBeGreaterThanOrEqual(60);
    expect(served.every((c) => c.waited === 0 && c.finishedAt === c.joinedAt)).toBe(true);
  });

  it("everyone arriving at the same moment waits in turn", () => {
    const canteen = smallCanteen({
      stalls: [simpleStall("only", 60)],
      classes: [{ id: "c", name: "c", students: 5, endsAt: 720, walkMinutes: fixed(0) }],
      walkIns: [],
    });
    expect(simulateLunch(canteen, 1).served.map((c) => c.waited)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("mistakes in the inputs give a readable error", () => {
  type Change = (c: Canteen) => void;
  const cases: [string, Change][] = [
    ["no stalls", (c) => (c.stalls = [])],
    ["no steps at a stall", (c) => (c.stalls[0]!.stages = [])],
    ["0 staff", (c) => (c.stalls[0]!.stages[0]!.staff = 0)],
    ["half a staff member", (c) => (c.stalls[0]!.stages[0]!.staff = 1.5)],
    ["NaN staff", (c) => (c.stalls[0]!.stages[0]!.staff = NaN)],
    ["infinite staff", (c) => (c.stalls[0]!.stages[0]!.staff = Infinity)],
    ["negative serving time", (c) => (c.stalls[0]!.stages[0]!.seconds = [fixed(-1)])],
    ["NaN serving time", (c) => (c.stalls[0]!.stages[0]!.seconds = [fixed(NaN)])],
    ["infinite serving time", (c) => (c.stalls[0]!.stages[0]!.seconds = [fixed(Infinity)])],
    ["triangle in the wrong order", (c) => (c.stalls[0]!.stages[0]!.seconds = [{ kind: "triangular", min: 5, mode: 3, max: 9 }])],
    ["triangle with NaN", (c) => (c.stalls[0]!.stages[0]!.seconds = [{ kind: "triangular", min: 1, mode: NaN, max: 9 }])],
    ["exponential with mean 0", (c) => (c.stalls[0]!.stages[0]!.seconds = [{ kind: "exponential", mean: 0 }])],
    ["probability above 1", (c) => (c.stalls[0]!.stages[0]!.probability = 1.5)],
    ["probability below 0", (c) => (c.stalls[0]!.stages[0]!.probability = -0.1)],
    ["probability NaN", (c) => (c.stalls[0]!.stages[0]!.probability = NaN)],
    ["negative popularity", (c) => (c.stalls[0]!.popularity = -1)],
    ["NaN popularity", (c) => (c.stalls[0]!.popularity = NaN)],
    ["infinite popularity", (c) => (c.stalls[0]!.popularity = Infinity)],
    ["every popularity 0", (c) => c.stalls.forEach((s) => (s.popularity = 0))],
    ["queueTolerance 0", (c) => (c.queueTolerance = 0)],
    ["queueTolerance NaN", (c) => (c.queueTolerance = NaN)],
    ["negative students", (c) => (c.classes[0]!.students = -1)],
    ["half a student", (c) => (c.classes[0]!.students = 1.5)],
    ["NaN students", (c) => (c.classes[0]!.students = NaN)],
    ["NaN class end", (c) => (c.classes[0]!.endsAt = NaN)],
    ["negative walking time", (c) => (c.classes[0]!.walkMinutes = fixed(-5))],
    ["negative walk-in rate", (c) => (c.walkIns[0]!.perHour = -1)],
    ["infinite walk-in rate", (c) => (c.walkIns[0]!.perHour = Infinity)],
    ["walk-ins ending before they start", (c) => (c.walkIns[0]!.to = 600)],
    ["NaN walk-in start", (c) => (c.walkIns[0]!.from = NaN)],
    ["NaN walk-in end", (c) => (c.walkIns[0]!.to = NaN)],
  ];

  it.each(cases)("%s", (_name, change) => {
    const canteen = smallCanteen();
    change(canteen);
    let message = "";
    try {
      simulateLunch(canteen, 1);
    } catch (error) {
      message = (error as Error).message;
    }
    // A full sentence written for people, not something like "x is undefined".
    expect(message).toMatch(/^[A-Z][^]*\.$/i);
    expect(message).not.toMatch(/undefined|not a function|Cannot read/);
  });
});

describe("impossible inputs must not freeze the program", () => {
  it.each([
    ["walk-ins that never end", "canteen.walkIns[0].to = Infinity; engine.simulateLunch(canteen, 1)"],
    ["walk-ins that never started", "canteen.walkIns[0].from = -Infinity; engine.simulateLunch(canteen, 1)"],
    ["looking at a time that is not a number", "engine.simulateLunch(canteen, 1, [NaN])"],
    ["looking at an endless time", "engine.simulateLunch(canteen, 1, [Infinity])"],
    ["a billion students", "canteen.classes[0].students = 1e9; engine.simulateLunch(canteen, 1)"],
    ["a billion walk-ins per hour", "canteen.walkIns[0].perHour = 1e9; engine.simulateLunch(canteen, 1)"],
  ])("%s", async (_name, code) => {
    expect(await runWithTimeLimit(code)).toMatch(/^threw/);
  });
});

describe("quantile", () => {
  it("interpolates between sorted values", () => {
    expect(quantile([1, 2, 3], 0.5)).toBe(2);
    expect(quantile([0, 10], 0.1)).toBe(1);
    expect(quantile([4], 0.9)).toBe(4);
    expect([quantile([1, 5], 0), quantile([1, 5], 1)]).toEqual([1, 5]);
    expect(quantile([], 0.5)).toBeNaN();
  });
});

describe("a separate cashier", () => {
  it("counts the payment line too, so people avoid a stall with a slow cashier", () => {
    const fixed = (value: number) => [{ kind: "fixed" as const, value }];
    const canteen = {
      stalls: [
        {
          id: "slow-cashier",
          name: "Slow cashier",
          popularity: 1,
          stages: [
            { name: "Order", staff: 1, seconds: fixed(5) },
            { name: "Pay", staff: 1, seconds: fixed(60) },
          ],
        },
        { id: "simple", name: "Simple", popularity: 1, stages: [{ name: "All", staff: 1, seconds: fixed(60) }] },
      ],
      classes: [{ id: "c", name: "C", students: 80, endsAt: 0, walkMinutes: { kind: "triangular" as const, min: 0, mode: 5, max: 20 } }],
      walkIns: [],
      queueTolerance: 1,
    };
    const { served } = simulateLunch(canteen, 1);
    const atSlow = served.filter((c) => c.stallIndex === 0).length;
    expect(atSlow).toBeGreaterThan(30);
    expect(atSlow).toBeLessThan(50);
  });
});
