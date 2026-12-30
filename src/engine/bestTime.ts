import type { Estimate } from "./types";

export interface BestTimeOptions {
  /** Earliest you could join a line. */
  earliest: number;
  /** When you must have finished eating. */
  mustFinishBy: number;
  /** Minutes you want for eating. */
  eatMinutes: number;
  /** Only consider these stalls. Leave out to consider all. */
  stallIds?: string[];
}

export interface Suggestion {
  stallId: string;
  /** When to join the line. */
  joinAt: number;
  wait: { low: number; median: number; high: number };
  /** Time you'd have food in 9 out of 10 simulated lunches. */
  foodBy: number;
}

/** Waits this close together (in minutes) count as equal, so the earlier time wins. */
const SAME_WAIT = 0.5;

/**
 * Find the shortest typical wait that still leaves time to eat, using the slow
 * (1 in 10) case for safety. Returns null if nothing fits.
 */
export function findBestTime(estimate: Estimate, options: BestTimeOptions): Suggestion | null {
  const { earliest, mustFinishBy, eatMinutes } = options;
  if ([earliest, mustFinishBy, eatMinutes].some(Number.isNaN)) throw new Error("Fill in all the times.");
  const fits: Suggestion[] = [];
  for (const stall of estimate.stalls) {
    if (options.stallIds && !options.stallIds.includes(stall.stallId)) continue;
    for (const point of stall.points) {
      const foodBy = point.time + point.total.high;
      if (point.time < options.earliest) continue;
      if (foodBy + options.eatMinutes > options.mustFinishBy) continue;
      fits.push({ stallId: stall.stallId, joinAt: point.time, wait: point.wait, foodBy });
    }
  }
  if (fits.length === 0) return null;
  const shortest = Math.min(...fits.map((f) => f.wait.median));
  return fits
    .filter((f) => f.wait.median <= shortest + SAME_WAIT)
    .sort((a, b) => a.joinAt - b.joinAt || a.wait.median - b.wait.median)[0]!;
}
