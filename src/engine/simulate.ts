import { createRng, mean, sample, type Rng } from "./random";
import { StallLine } from "./stallLine";
import type { Canteen, Estimate, EstimateOptions, Range, Stall } from "./types";

/** Work out when every customer reaches the canteen on one simulated day. */
export function drawArrivals(canteen: Canteen, rng: Rng): number[] {
  const arrivals: number[] = [];
  for (const group of canteen.classes) {
    for (let i = 0; i < group.students; i++) {
      arrivals.push(group.endsAt + Math.max(0, sample(group.walkMinutes, rng)));
    }
  }
  for (const { from, to, perHour } of canteen.walkIns) {
    if (perHour <= 0) continue;
    // Random gaps with the right average produce a realistic uneven trickle.
    const gap = { kind: "exponential", mean: 60 / perHour } as const;
    for (let t = from + sample(gap, rng); t < to; t += sample(gap, rng)) arrivals.push(t);
  }
  return arrivals.sort((a, b) => a - b);
}

/** Decide how long one customer will take at each stage. */
export function drawServiceMinutes(stall: Stall, rng: Rng): (number | null)[] {
  return stall.stages.map((stage) => {
    if (stage.probability !== undefined && rng() >= stage.probability) return null;
    return stage.seconds.reduce((total, d) => total + sample(d, rng), 0) / 60;
  });
}

/** Average minutes the first stage needs per customer. */
function averageServiceMinutes(stall: Stall): number {
  const first = stall.stages[0]!;
  return first.seconds.reduce((total, d) => total + mean(d), 0) / 60;
}

/** What a newcomer would guess from looking: people to get through x time each / staff. */
export function guessWait(stall: Stall, line: StallLine): number {
  if (!line.isFull) return 0;
  return ((line.lineLength + 1) * averageServiceMinutes(stall)) / stall.stages[0]!.staff;
}

/** Popular stalls attract more people, but long lines put people off. */
function chooseStall(canteen: Canteen, lines: StallLine[], rng: Rng): number {
  const guesses = canteen.stalls.map((stall, i) => guessWait(stall, lines[i]!));
  // Comparing with the shortest guess keeps the numbers from rounding to zero.
  const shortest = Math.min(...guesses);
  const appeal = canteen.stalls.map(
    (stall, i) => stall.popularity * Math.exp(-(guesses[i]! - shortest) / canteen.queueTolerance),
  );
  let pick = rng() * appeal.reduce((a, b) => a + b, 0);
  for (let i = 0; i < appeal.length; i++) {
    pick -= appeal[i]!;
    if (pick < 0) return i;
  }
  return appeal.findLastIndex((a) => a > 0);
}

export interface ServedCustomer {
  stallIndex: number;
  joinedAt: number;
  /** Minutes in line. */
  waited: number;
  finishedAt: number;
}

export interface Look {
  time: number;
  /** One entry per stall, in the same order as canteen.stalls. */
  stalls: { wait: number; total: number; peopleAhead: number }[];
}

/**
 * Simulate one lunch. At each time in `lookAt`, also record what an extra person
 * joining each stall at that moment would experience.
 */
export function simulateLunch(
  canteen: Canteen,
  seed: number,
  lookAt: number[] = [],
): { served: ServedCustomer[]; looks: Look[] } {
  assertValid(canteen);
  const rng = createRng(seed);
  // A separate generator, so looking never changes what happens to everyone else.
  const lookRng = createRng(seed ^ 0x5bd1e995);
  const arrivals = drawArrivals(canteen, rng);
  const lines = canteen.stalls.map((s) => new StallLine(s.stages.map((stage) => stage.staff)));
  const served: ServedCustomer[] = [];
  const looks: Look[] = [];
  const pendingLooks = [...lookAt].sort((a, b) => a - b);

  const look = (time: number) => {
    looks.push({
      time,
      stalls: canteen.stalls.map((stall, i) => {
        const line = lines[i]!;
        line.advanceTo(time);
        return { peopleAhead: line.people, ...line.probe(drawServiceMinutes(stall, lookRng), time) };
      }),
    });
  };

  for (const time of arrivals) {
    while (pendingLooks.length > 0 && pendingLooks[0]! <= time) look(pendingLooks.shift()!);
    lines.forEach((line) => line.advanceTo(time));
    const stallIndex = chooseStall(canteen, lines, rng);
    lines[stallIndex]!.join(
      {
        serviceMinutes: drawServiceMinutes(canteen.stalls[stallIndex]!, rng),
        onFinish: ({ waited, finishedAt }) =>
          served.push({ stallIndex, joinedAt: time, waited, finishedAt }),
      },
      time,
    );
  }
  pendingLooks.forEach(look);
  lines.forEach((line) => line.drain());
  return { served, looks };
}

/** The value below which a share `q` of the numbers fall. Expects sorted input. */
export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const position = (sorted.length - 1) * q;
  const below = Math.floor(position);
  const a = sorted[below]!;
  const b = sorted[Math.min(below + 1, sorted.length - 1)]!;
  return a + (b - a) * (position - below);
}

function toRange(values: number[]): Range {
  const sorted = [...values].sort((a, b) => a - b);
  return { low: quantile(sorted, 0.1), median: quantile(sorted, 0.5), high: quantile(sorted, 0.9) };
}

/** Simulate many lunches and summarise the wait at every stall and arrival time. */
export function estimateWaits(canteen: Canteen, options: EstimateOptions): Estimate {
  const { from, to, step = 2, runs = 200, seed = 1 } = options;
  if (!(to >= from) || !(step > 0) || !(runs >= 1)) {
    throw new Error("Check the time range: 'to' must be after 'from', with a positive step and at least 1 run.");
  }
  const times: number[] = [];
  for (let i = 0; from + i * step <= to; i++) times.push(from + i * step);

  const lunches = Array.from({ length: runs }, (_, run) =>
    simulateLunch(canteen, (Math.imul(seed, 1_000_003) + run) >>> 0, times),
  );
  return {
    runs,
    times,
    stalls: canteen.stalls.map((stall, s) => ({
      stallId: stall.id,
      points: times.map((time, t) => {
        const here = lunches.map((lunch) => lunch.looks[t]!.stalls[s]!);
        return {
          time,
          wait: toRange(here.map((x) => x.wait)),
          total: toRange(here.map((x) => x.total)),
          peopleAhead: toRange(here.map((x) => x.peopleAhead)),
        };
      }),
    })),
  };
}

function assertValid(canteen: Canteen): void {
  const fail = (message: string): never => {
    throw new Error(message);
  };
  if (canteen.stalls.length === 0) fail("Add at least one stall.");
  if (!(canteen.queueTolerance > 0)) fail("Queue tolerance must be more than 0.");
  if (!canteen.stalls.some((s) => s.popularity > 0)) fail("At least one stall needs a popularity above 0.");
  for (const stall of canteen.stalls) {
    if (!(stall.popularity >= 0)) fail(`${stall.name}: popularity can't be negative.`);
    if (stall.stages.length === 0) fail(`${stall.name}: add at least one step.`);
    for (const stage of stall.stages) {
      if (!Number.isInteger(stage.staff) || stage.staff < 1) fail(`${stall.name}: staff must be a whole number, 1 or more.`);
      if (stage.seconds.some((d) => !validTime(d))) fail(`${stall.name}: check the serving times.`);
    }
  }
  for (const group of canteen.classes) {
    if (!Number.isInteger(group.students) || group.students < 0) fail(`${group.name}: students must be a whole number, 0 or more.`);
    if (!Number.isFinite(group.endsAt)) fail(`${group.name}: check the end time.`);
    if (!validTime(group.walkMinutes)) fail(`${group.name}: check the walking time.`);
  }
  for (const w of canteen.walkIns) {
    if (!(w.perHour >= 0) || !Number.isFinite(w.perHour)) fail("Walk-ins per hour can't be negative.");
  }
}

function validTime(d: import("./random").Distribution): boolean {
  if (d.kind === "fixed") return Number.isFinite(d.value) && d.value >= 0;
  if (d.kind === "exponential") return Number.isFinite(d.mean) && d.mean > 0;
  return Number.isFinite(d.max) && d.min >= 0 && d.min <= d.mode && d.mode <= d.max;
}
