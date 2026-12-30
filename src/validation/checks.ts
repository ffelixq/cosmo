/**
 * Accuracy checks. We run the same engine the website uses on problems where
 * somebody else has already worked out an answer, and compare.
 */
import { createRng, sample, simulateLunch, StallLine, type Canteen, type Distribution } from "../engine";
import { waitMD1, waitMM1, waitMMc, waitsOneServer } from "./formulas";
import { AHMAD, JIAO, USLUER } from "./published";
import type { ExpectedKind, ValidationCheck, ValidationResults, ValidationRow } from "./types";
import { CLOSE_WITHIN_PERCENT, judge, MATCH_WITHIN_PERCENT, worst } from "./verdict";

const SEED = 1;
const RUNS = 20;
/** Student's t value for a 95% interval from 20 independent runs (19 degrees of freedom). */
const T_95 = 2.093;
const WARM_UP = 0.1;

interface Average {
  mean: number;
  /** Half the width of the 95% confidence interval. */
  margin: number;
}

/** Average of 20 independent results, and how far off it could be through luck. */
function summarise(results: number[]): Average {
  const mean = average(results);
  const variance = results.reduce((sum, x) => sum + (x - mean) ** 2, 0) / (results.length - 1);
  return { mean, margin: T_95 * Math.sqrt(variance / results.length) };
}

const average = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const round = (x: number) => Math.round(x * 10_000) / 10_000;

/** Long-run average wait in minutes for one line with random arrivals. */
export function longRunWait(
  arrivalsPerMinute: number,
  service: Distribution, // in minutes
  servers: number,
  customers: number,
  seed: number,
): Average {
  const gap = { kind: "exponential", mean: 1 / arrivalsPerMinute } as const;
  const warmUp = customers * WARM_UP;
  // All runs draw from one generator, one after the other, so no run reuses another's numbers.
  const rng = createRng(seed);
  const results = Array.from({ length: RUNS }, () => {
    const line = new StallLine([servers]);
    let time = 0;
    let total = 0;
    for (let i = 0; i < customers; i++) {
      time += sample(gap, rng);
      // The line starts empty, so the first customers wait less than normal. Skip them.
      const onFinish = i < warmUp ? undefined : (r: { waited: number }) => void (total += r.waited);
      line.join({ serviceMinutes: [sample(service, rng)], onFinish }, time);
    }
    line.drain();
    return total / (customers - warmUp);
  });
  return summarise(results);
}

/** Average wait in minutes for everyone who arrives in the first `minutes`, starting from no line. */
function shortRunWait(arrivalsPerMinute: number, service: Distribution, servers: number, minutes: number): Average {
  const gap = { kind: "exponential", mean: 1 / arrivalsPerMinute } as const;
  const rng = createRng(SEED);
  const results = Array.from({ length: RUNS }, () => {
    const line = new StallLine([servers]);
    const waits: number[] = [];
    for (let time = sample(gap, rng); time < minutes; time += sample(gap, rng)) {
      line.join({ serviceMinutes: [sample(service, rng)], onFinish: (r) => waits.push(r.waited) }, time);
    }
    line.drain();
    return average(waits);
  });
  return summarise(results);
}

/** Build one row. `scale` turns minutes into the unit shown. */
function row(
  label: string,
  ours: Average,
  expected: number,
  expectedKind: ExpectedKind,
  { scale = 1, rounding = 0, note }: { scale?: number; rounding?: number; note?: string } = {},
): ValidationRow {
  const mean = ours.mean * scale;
  const margin = ours.margin * scale;
  return {
    label,
    ours: round(mean),
    ciLow: round(mean - margin),
    ciHigh: round(mean + margin),
    expected: round(expected),
    expectedKind,
    verdict: judge(mean, expected, rounding),
    ...(note && { note }),
  };
}

const percentOff = (r: ValidationRow) => (100 * (r.ours - r.expected)) / r.expected;
const biggestGap = (rows: ValidationRow[]) => Math.max(...rows.map((r) => Math.abs(percentOff(r)))).toFixed(1);

// ---------------------------------------------------------------- 1. Textbook

function textbookChecks(customers: number): ValidationCheck[] {
  const loads = [0.5, 0.8, 0.9];
  // One customer takes 1 minute on average, so each server finishes 1 per minute.
  const random: Distribution = { kind: "exponential", mean: 1 };
  const same: Distribution = { kind: "fixed", value: 1 };
  const cases = [
    { id: "textbook-mm1", title: "One server, random serving times (M/M/1)", service: random, servers: 1, formula: waitMM1 },
    { id: "textbook-md1", title: "One server, equal serving times (M/D/1)", service: same, servers: 1, formula: waitMD1 },
    {
      id: "textbook-mmc",
      title: "Three servers sharing one line (M/M/3, Erlang C)",
      service: random,
      servers: 3,
      formula: (a: number, s: number) => waitMMc(a, s, 3),
    },
  ];
  return cases.map(({ id, title, service, servers, formula }, c) => {
    const rows = loads.map((load, i) => {
      const arrivalRate = load * servers;
      const ours = longRunWait(arrivalRate, service, servers, customers, SEED + c * 10 + i);
      return row(`Servers busy ${load * 100}% of the time`, ours, formula(arrivalRate, 1), "formula");
    });
    return {
      id,
      title,
      source: "Standard queueing theory formula",
      unit: "minutes",
      verdict: worst(rows.map((r) => r.verdict)),
      summary: `Our simulation is within ${biggestGap(rows)}% of the exact answer at every load tested.`,
      rows,
    };
  });
}

// -------------------------------------------------------------- 2. Jiao et al.

function jiaoChecks(customers: number): ValidationCheck[] {
  const { arrivalsPerMinute, servedPerMinutePerWindow: rate, source, url } = JIAO;
  const service: Distribution = { kind: "exponential", mean: 1 / rate };
  const stable = JIAO.waitSeconds.filter((p) => arrivalsPerMinute < p.windows * rate);
  const overloaded = JIAO.waitSeconds.filter((p) => arrivalsPerMinute >= p.windows * rate);

  const ours = stable.map((p) => longRunWait(arrivalsPerMinute, service, p.windows, customers, SEED + p.windows));
  const exact = stable.map((p) => 60 * waitMMc(arrivalsPerMinute, rate, p.windows));

  const formulaRows = stable.map((p, i) => row(`${p.windows} windows`, ours[i]!, exact[i]!, "formula", { scale: 60 }));
  const publishedRows = stable.map((p, i) =>
    // The paper prints whole seconds, so allow half a second for its rounding.
    row(`${p.windows} windows`, ours[i]!, p.seconds, "published simulation", {
      scale: 60,
      rounding: 0.5,
      note: `The exact formula gives ${exact[i]!.toFixed(2)} s.`,
    }),
  );
  const disagree = publishedRows.filter((r) => r.verdict !== "match").length;
  const paperOffFormula = stable.filter((p, i) => judge(p.seconds, exact[i]!, 0.5) !== "match").length;

  const overloadedRows = overloaded.flatMap((p) =>
    [60, 120].map((minutes): ValidationRow => ({
      ...row(
        `${p.windows} windows, first ${minutes} minutes`,
        shortRunWait(arrivalsPerMinute, service, p.windows, minutes),
        p.seconds,
        "published simulation",
        { scale: 60 },
      ),
      verdict: "not-comparable",
    })),
  );

  const base = { sourceUrl: url, unit: "seconds" as const };
  return [
    {
      ...base,
      id: "jiao-formula",
      title: "University canteen, 7 to 11 windows, against the exact formula",
      source: `Inputs from ${source}. Answer from the Erlang C formula.`,
      verdict: worst(formulaRows.map((r) => r.verdict)),
      summary: `Using the paper's inputs, we are within ${biggestGap(formulaRows)}% of the exact answer.`,
      rows: formulaRows,
    },
    {
      ...base,
      id: "jiao-published",
      title: "The same canteen, against the paper's own simulation",
      source,
      verdict: worst(publishedRows.map((r) => r.verdict)),
      summary:
        `We disagree with the paper on ${disagree} of ${stable.length} rows. ` +
        `The paper itself is away from the exact formula on ${paperOffFormula} of ${stable.length} rows, after allowing for its rounding.`,
      rows: publishedRows,
    },
    {
      ...base,
      id: "jiao-overloaded",
      title: "The same canteen with too few windows (4 to 6)",
      source,
      verdict: worst(overloadedRows.map((r) => r.verdict)),
      summary:
        "People arrive faster than these windows can serve, so the line never settles and the average wait depends on how long you simulate. " +
        "The paper does not say how long it simulated, so no fair comparison is possible.",
      rows: overloadedRows,
    },
  ];
}

// ------------------------------------------------------------------ 3. Usluer

type UsluerScenario = (typeof USLUER.scenarios)[number];

/** The dining hall as one stall: card machines first (for some people), then cooks. */
export function usluerCanteen(s: UsluerScenario): Canteen {
  const hours = USLUER.arrivalsPerHour;
  return {
    stalls: [
      {
        id: "hall",
        name: "Dining hall",
        popularity: 1,
        stages: [
          { name: "Top up card", staff: s.machines, seconds: [USLUER.cardSeconds], probability: s.cardShare },
          { name: "Get food", staff: s.cooks, seconds: [USLUER.foodSeconds] },
        ],
      },
    ],
    classes: [],
    walkIns: hours.map((perHour, i) => ({
      from: (11 + i) * 60,
      to: (12 + i) * 60,
      perHour: s.even ? average([...hours]) : perHour,
    })),
    queueTolerance: 5, // Has no effect with a single stall.
  };
}

function usluerCheck(lunchesPerRun: number): ValidationCheck {
  const rows: ValidationRow[] = USLUER.scenarios.map((s) => {
    const canteen = usluerCanteen(s);
    // Group the lunches into 20 batches, so the same confidence interval method applies.
    const batches = Array.from({ length: RUNS }, (_, run) =>
      average(
        Array.from({ length: lunchesPerRun }, (_, i) =>
          average(simulateLunch(canteen, SEED * 1000 + run * lunchesPerRun + i).served.map((c) => c.waited)),
        ),
      ),
    );
    return row(s.label, summarise(batches), s.minutes, "published simulation");
  });
  const count = (v: string) => rows.filter((r) => r.verdict === v).length;
  return {
    id: "usluer",
    title: "Campus dining hall with card machines and cooks",
    source: USLUER.source,
    sourceUrl: USLUER.url,
    unit: "minutes",
    verdict: worst(rows.map((r) => r.verdict)),
    summary:
      `Results across ${rows.length} scenarios. Match: ${count("match")}. Close: ${count("close")}. Differs: ${count("differs")}. ` +
      "The paper has two floors but does not say how the cooks are split, so we assume all cooks share one line. " +
      "Scenario S3 only moves students between floors, so we cannot model it.",
    rows,
  };
}

// ------------------------------------------------------------ 4. Ahmad et al.

/** Play the 28 real customers through our engine, with one worker doing both jobs. */
export function replayAhmad(): number[] {
  const line = new StallLine([1]);
  const waits: number[] = [];
  AHMAD.arrivals.forEach((time, i) => {
    const minutes = AHMAD.riceMinutes[i]! + AHMAD.payMinutes[i]!;
    line.join({ serviceMinutes: [minutes], onFinish: (r) => waits.push(r.waited) }, time);
  });
  line.drain();
  return waits;
}

function ahmadChecks(): ValidationCheck[] {
  const ours = replayAhmad();
  const work = AHMAD.riceMinutes.map((rice, i) => rice + AHMAD.payMinutes[i]!);
  const byHand = waitsOneServer(AHMAD.arrivals, work);
  // Nothing is random here, so there is no confidence interval.
  const exactRow = (label: string, mine: number, expected: number, expectedKind: ExpectedKind): ValidationRow => ({
    label,
    ours: round(mine),
    expected: round(expected),
    expectedKind,
    verdict: judge(mine, expected),
  });
  const replayRows = [
    exactRow("Average wait", average(ours), average(byHand), "observed-data replay"),
    exactRow("Longest wait", Math.max(...ours), Math.max(...byHand), "observed-data replay"),
  ];
  const publishedRows = [exactRow("Average wait", average(ours), AHMAD.simulatedWaitMinutes, "published simulation")];
  const totalWork = work.reduce((a, b) => a + b, 0);
  const verdict = worst(publishedRows.map((r) => r.verdict));
  return [
    {
      id: "ahmad-replay",
      title: "28 real customers replayed one by one",
      source: `Recorded times from ${AHMAD.source}`,
      sourceUrl: AHMAD.url,
      unit: "minutes",
      verdict: worst(replayRows.map((r) => r.verdict)),
      summary:
        "Our engine is compared with a separate one-line calculation on the same recorded times. " +
        "The waits are worked out from those times. They are not measured waits. " +
        "We add rice and payment together and leave out the time spent picking dishes.",
      rows: replayRows,
    },
    {
      id: "ahmad-published",
      title: "The same cafeteria, against the paper's own simulation",
      source: AHMAD.source,
      sourceUrl: AHMAD.url,
      unit: "minutes",
      verdict,
      summary:
        `${verdict === "differs" ? "Not reproduced. " : ""}The 28 customers needed ${totalWork.toFixed(1)} minutes of work, spread over about an hour, so long lines are not expected. ` +
        "The paper's figure comes from a different model with its own assumed times and extra dish stations. " +
        "The paper does not explain how the worker is shared or whether picking dishes counts as waiting.",
      rows: publishedRows,
    },
  ];
}

/** Run every check. `quick` uses fewer customers, so it is faster but rougher. */
export function runValidation(quick = false): ValidationResults {
  const customersPerRun = quick ? 5_000 : 500_000;
  const lunchesPerRun = quick ? 1 : 10;
  return {
    generatedWith: {
      quick,
      seed: SEED,
      runs: RUNS,
      customersPerRun,
      warmUpPercent: WARM_UP * 100,
      lunches: RUNS * lunchesPerRun,
      matchWithinPercent: MATCH_WITHIN_PERCENT,
      closeWithinPercent: CLOSE_WITHIN_PERCENT,
    },
    checks: [
      ...textbookChecks(customersPerRun),
      ...jiaoChecks(customersPerRun),
      usluerCheck(lunchesPerRun),
      ...ahmadChecks(),
    ],
  };
}
