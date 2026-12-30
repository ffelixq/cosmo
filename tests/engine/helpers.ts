import { Worker } from "node:worker_threads";
import { build } from "vite";
import type { Canteen, Distribution, Rng, Stall } from "../../src/engine";

export const fixed = (value: number): Distribution => ({ kind: "fixed", value });

/** A stall with one step where everyone takes `seconds`. */
export function simpleStall(id: string, seconds: number, staff = 1, popularity = 1): Stall {
  return { id, name: id, popularity, stages: [{ name: "Serve", staff, seconds: [fixed(seconds)] }] };
}

/** A small, valid canteen. Tests change one thing at a time. */
export function smallCanteen(changes: Partial<Canteen> = {}): Canteen {
  return {
    stalls: [simpleStall("a", 40), simpleStall("b", 60, 2)],
    classes: [
      { id: "c", name: "Class", students: 60, endsAt: 720, walkMinutes: { kind: "triangular", min: 1, mode: 3, max: 8 } },
    ],
    walkIns: [{ from: 700, to: 760, perHour: 30 }],
    queueTolerance: 5,
    ...changes,
  };
}

export const average = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
export const between = (rng: Rng, low: number, high: number) => low + rng() * (high - low);
export const wholeBetween = (rng: Rng, low: number, high: number) => Math.floor(between(rng, low, high + 1));

export interface Job {
  arrives: number;
  /** Minutes needed at each stage. null = skips it. */
  service: (number | null)[];
}

/**
 * A second, much simpler way to work out waits, sharing no code with the engine.
 * At each stage, take people in order of arrival and give each the staff member
 * who is free soonest. When they leave one stage is when they arrive at the next.
 */
export function referenceWaits(staffPerStage: number[], jobs: Job[]): { waited: number; finishedAt: number }[] {
  const people = jobs.map((job) => ({ job, clock: job.arrives, waited: 0 }));
  staffPerStage.forEach((staff, stage) => {
    const freeAt: number[] = Array(staff).fill(-Infinity);
    const inOrder = people.filter((p) => p.job.service[stage] !== null).sort((a, b) => a.clock - b.clock);
    for (const person of inOrder) {
      const soonest = freeAt.indexOf(Math.min(...freeAt));
      const starts = Math.max(person.clock, freeAt[soonest]!);
      person.waited += starts - person.clock;
      person.clock = starts + person.job.service[stage]!;
      freeAt[soonest] = person.clock;
    }
  });
  return people.map((p) => ({ waited: p.waited, finishedAt: p.clock }));
}

let bundled: Promise<string> | undefined;

/** Pack the engine into one plain JavaScript string that a worker can run. */
function bundleEngine(): Promise<string> {
  bundled ??= build({
    configFile: false,
    logLevel: "silent",
    publicDir: false,
    build: {
      write: false,
      minify: false,
      lib: { entry: new URL("../../src/engine/index.ts", import.meta.url).pathname, formats: ["cjs"], fileName: "engine" },
    },
  }).then((result) => {
    const first = Array.isArray(result) ? result[0]! : result;
    if (!("output" in first)) throw new Error("unexpected build result");
    return first.output[0].code;
  });
  return bundled;
}

/**
 * Run code that might loop forever. A stuck loop would freeze the test runner
 * itself, so it goes in a separate worker that we can stop.
 * Returns "returned", "threw: <message>", or "still running" after the limit.
 */
export async function runWithTimeLimit(code: string, limitMs = 700): Promise<string> {
  const engine = await bundleEngine();
  const source = `
    const { parentPort, workerData } = require("node:worker_threads");
    const engine = (() => { const module = { exports: {} }; const exports = module.exports; ${engine}
      return module.exports; })();
    parentPort.postMessage("started");
    try { new Function("engine", "canteen", workerData.code)(engine, workerData.canteen); parentPort.postMessage("returned"); }
    catch (e) { parentPort.postMessage("threw: " + e.message); }`;
  const worker = new Worker(source, {
    eval: true,
    workerData: { code, canteen: smallCanteen() },
    resourceLimits: { maxOldGenerationSizeMb: 256 },
  });
  let timer: NodeJS.Timeout | undefined;
  const outcome = await new Promise<string>((resolve) => {
    worker.on("message", (message: string) => {
      if (message === "started") timer = setTimeout(() => resolve("still running"), limitMs);
      else resolve(message);
    });
    worker.on("error", (e) => resolve(`crashed: ${String(e)}`));
  });
  clearTimeout(timer);
  await worker.terminate();
  return outcome;
}
