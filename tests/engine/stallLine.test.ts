import { describe, expect, it } from "vitest";
import { createRng, StallLine, type Rng } from "../../src/engine";
import { between, referenceWaits, runWithTimeLimit, wholeBetween, type Job } from "./helpers";

/** Put everyone through the real StallLine. Results are in the same order as `jobs`. */
function runLine(staff: number[], jobs: Job[]) {
  const line = new StallLine(staff);
  const results: { waited: number; finishedAt: number }[] = [];
  let finished = 0;
  jobs.forEach((job, i) => {
    const onFinish = (r: { waited: number; finishedAt: number }) => {
      finished++;
      results[i] = r;
    };
    line.join({ serviceMinutes: job.service, onFinish }, job.arrives);
  });
  line.drain();
  expect(finished).toBe(jobs.length);
  expect(line.people).toBe(0);
  return results;
}

function randomJobs(rng: Rng, stages: number, skipChance = 0): Job[] {
  let clock = 0;
  return Array.from({ length: wholeBetween(rng, 1, 40) }, () => {
    clock += between(rng, 0, 2);
    const service = Array.from({ length: stages }, () => (rng() < skipChance ? null : between(rng, 0, 3)));
    return { arrives: clock, service };
  });
}

const job = (arrives: number, ...service: (number | null)[]): Job => ({ arrives, service });

describe("examples worked out by hand", () => {
  it("one server: each person waits for those in front", () => {
    // Serving: A 0-3, B 3-5, C 5-6. Then the stall is empty until D at 10.
    expect(runLine([1], [job(0, 3), job(1, 2), job(2, 1), job(10, 1)])).toEqual([
      { waited: 0, finishedAt: 3 },
      { waited: 2, finishedAt: 5 },
      { waited: 3, finishedAt: 6 },
      { waited: 0, finishedAt: 11 },
    ]);
  });

  it("two servers share one line", () => {
    // A 0-5 and B 0-2 are served at once. C takes B's place 2-6. D takes A's place 5-6.
    expect(runLine([2], [job(0, 5), job(0, 2), job(1, 4), job(1, 1)])).toEqual([
      { waited: 0, finishedAt: 5 },
      { waited: 0, finishedAt: 2 },
      { waited: 1, finishedAt: 6 },
      { waited: 4, finishedAt: 6 },
    ]);
  });

  it("two stages: waits at both are added up", () => {
    // Order: A 0-1, B 1-2. Pay: A 1-4, B arrives at 2 and waits until 4, 4-7.
    expect(runLine([1, 1], [job(0, 1, 3), job(0, 1, 3)])).toEqual([
      { waited: 0, finishedAt: 4 },
      { waited: 1 + 2, finishedAt: 7 },
    ]);
  });

  it("skipping a stage: B skips paying, C skips ordering, D skips both", () => {
    // Order: A 0-2, B 2-4. Pay: C 1-3, then A (ready at 2) 3-8.
    const results = runLine([1, 1], [job(0, 2, 5), job(0, 2, null), job(1, null, 2), job(1, null, null)]);
    expect(results).toEqual([
      { waited: 1, finishedAt: 8 },
      { waited: 2, finishedAt: 4 },
      { waited: 0, finishedAt: 3 },
      { waited: 0, finishedAt: 1 },
    ]);
  });

  it("someone arriving exactly when a server becomes free does not wait", () => {
    expect(runLine([1], [job(0, 2), job(2, 1)])[1]).toEqual({ waited: 0, finishedAt: 3 });
  });

  it("everything happening at the same moment still goes in order", () => {
    // Both servers finish at 1, just as E arrives. C and D were first.
    const results = runLine([2], [job(0, 1), job(0, 1), job(0, 1), job(0, 1), job(1, 1)]);
    expect(results.map((r) => r.waited)).toEqual([0, 0, 1, 1, 1]);
  });

  it("a hand-over between stages at the same moment causes no extra wait", () => {
    // A finishes paying at 2, exactly when B finishes ordering.
    expect(runLine([1, 1], [job(0, 1, 1), job(0, 1, 1)])[1]).toEqual({ waited: 1, finishedAt: 3 });
  });

  it("zero service time: nobody waits and nothing gets stuck", () => {
    const results = runLine([1, 1], Array.from({ length: 50 }, () => job(5, 0, 0)));
    expect(results.every((r) => r.waited === 0 && r.finishedAt === 5)).toBe(true);
  });

  it("counts people, line length and fullness", () => {
    const line = new StallLine([1, 1]);
    const seen = () => [line.people, line.visibleLines[0]!.waiting, line.visibleLines[0]!.allBusy];
    expect(seen()).toEqual([0, 0, false]);
    for (let i = 0; i < 3; i++) line.join({ serviceMinutes: [1, 10] }, 0);
    expect(seen()).toEqual([3, 2, true]);
    line.advanceTo(1);
    expect(seen()).toEqual([3, 1, true]);
    line.advanceTo(3); // everyone has ordered; one is paying and two wait to pay
    expect(seen()).toEqual([3, 0, false]);
  });
});

describe("compared with a separately written calculation", () => {
  it.each([
    { stages: 1, skip: 0 },
    { stages: 2, skip: 0 },
    { stages: 2, skip: 0.3 },
    { stages: 3, skip: 0.2 },
  ])("400 random cases agree: $stages stage(s), $skip chance of skipping", ({ stages, skip }) => {
    const rng = createRng(100 + stages + skip * 10);
    for (let i = 0; i < 400; i++) {
      const staff = Array.from({ length: stages }, () => wholeBetween(rng, 1, 4));
      const jobs = randomJobs(rng, stages, skip);
      const actual = runLine(staff, jobs);
      referenceWaits(staff, jobs).forEach((expected, n) => {
        expect(actual[n]!.waited).toBeCloseTo(expected.waited, 8);
        expect(actual[n]!.finishedAt).toBeCloseTo(expected.finishedAt, 8);
      });
    }
  });
});

describe("rules that must always hold", () => {
  it("first come, first served: nobody starts before someone ahead of them", () => {
    const rng = createRng(3);
    for (let i = 0; i < 200; i++) {
      const jobs = randomJobs(rng, 1);
      const starts = runLine([wholeBetween(rng, 1, 4)], jobs).map((r, n) => jobs[n]!.arrives + r.waited);
      for (let n = 1; n < starts.length; n++) expect(starts[n]!).toBeGreaterThanOrEqual(starts[n - 1]! - 1e-9);
    }
  });

  it("no staff member is idle while someone waits", () => {
    const rng = createRng(4);
    for (let i = 0; i < 100; i++) {
      const staff = wholeBetween(rng, 1, 4);
      const jobs = randomJobs(rng, 1);
      const people = runLine([staff], jobs).map((r, n) => ({
        joined: jobs[n]!.arrives,
        starts: jobs[n]!.arrives + r.waited,
        ends: r.finishedAt,
      }));
      // Between two neighbouring events nothing changes, so checking the middle is enough.
      const events = people.flatMap((p) => [p.joined, p.starts, p.ends]).sort((a, b) => a - b);
      for (let n = 1; n < events.length; n++) {
        if (events[n]! - events[n - 1]! < 1e-6) continue;
        const middle = (events[n]! + events[n - 1]!) / 2;
        const waiting = people.filter((p) => p.joined < middle && p.starts > middle).length;
        const serving = people.filter((p) => p.starts < middle && p.ends > middle).length;
        expect(serving).toBeLessThanOrEqual(staff);
        if (waiting > 0) expect(serving).toBe(staff);
      }
    }
  });
});

describe("probe (what if I joined now?)", () => {
  it("matches what a real person gets when nobody else joins", () => {
    const rng = createRng(5);
    for (let i = 0; i < 300; i++) {
      const staff = [wholeBetween(rng, 1, 3), wholeBetween(rng, 1, 3)];
      const line = new StallLine(staff);
      const jobs = randomJobs(rng, 2, 0.2);
      for (const j of jobs) line.join({ serviceMinutes: j.service }, j.arrives);
      const now = jobs.at(-1)!.arrives + between(rng, 0, 3);
      const me = [between(rng, 0, 3), rng() < 0.2 ? null : between(rng, 0, 3)];
      const guess = line.probe(me, now);
      let real = { waited: -1, finishedAt: -1 };
      line.join({ serviceMinutes: me, onFinish: (r) => (real = r) }, now);
      line.drain();
      expect(guess.wait).toBeCloseTo(real.waited, 8);
      expect(guess.total).toBeCloseTo(real.finishedAt - now, 8);
    }
  });

  it("changes nothing for the real line and never reports real people as finished", () => {
    const rng = createRng(6);
    for (let i = 0; i < 100; i++) {
      const jobs = randomJobs(rng, 2, 0.1);
      const run = (withProbes: boolean) => {
        const line = new StallLine([1, 2]);
        const log: string[] = [];
        jobs.forEach((j, n) => {
          line.join({ serviceMinutes: j.service, onFinish: (r) => log.push(`${n} ${r.waited} ${r.finishedAt}`) }, j.arrives);
          if (!withProbes) return;
          const before = [line.people, line.visibleLines[0]!.waiting, line.visibleLines[0]!.allBusy, log.length];
          line.probe([1, 1], j.arrives);
          line.probe([9, null], j.arrives);
          expect([line.people, line.visibleLines[0]!.waiting, line.visibleLines[0]!.allBusy, log.length]).toEqual(before);
        });
        line.drain();
        return log;
      };
      expect(run(true)).toEqual(run(false));
    }
  });

  it("an empty stall means no wait", () => {
    expect(new StallLine([1, 1]).probe([2, 3], 100)).toEqual({ wait: 0, total: 5 });
  });
});

describe("impossible inputs must not freeze the program", () => {
  it.each([
    ["a stall with no staff", "new engine.StallLine([0]).probe([1], 0)"],
    ["a service time that is not a number", "new engine.StallLine([1]).probe([NaN], 0)"],
    ["an endless service time", "new engine.StallLine([1]).probe([Infinity], 0)"],
    ["a time that is not a number", "new engine.StallLine([1]).probe([1], NaN)"],
    ["an endless time", "new engine.StallLine([1]).probe([1], Infinity)"],
  ])("probe: %s", async (_name, code) => {
    expect(await runWithTimeLimit(code)).toMatch(/^(threw|returned)/);
  });
});
