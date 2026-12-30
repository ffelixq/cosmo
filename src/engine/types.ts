import type { Distribution } from "./random";

/**
 * Clock times are minutes after midnight (12:30pm = 750).
 * Service times are in seconds. Waits are reported in minutes.
 */

/** One step a customer goes through at a stall, such as "order" or "pay". */
export interface Stage {
  name: string;
  /** People (or machines) working on this step at the same time. */
  staff: number;
  /** Seconds each customer takes. Several entries are added together. */
  seconds: Distribution[];
  /** Share of customers who need this step, 0 to 1. Defaults to 1 (everyone). */
  probability?: number;
}

export interface Stall {
  id: string;
  name: string;
  /** Relative popularity. A stall with 2 attracts twice as many as a stall with 1. */
  popularity: number;
  /** Steps in order. Each step has one first-come-first-served line. */
  stages: Stage[];
}

/** A class whose students go to the canteen when it ends. */
export interface ClassGroup {
  id: string;
  name: string;
  /** Students who actually head to the canteen, not the whole class size. */
  students: number;
  endsAt: number;
  /** Minutes from the end of class to joining a line. */
  walkMinutes: Distribution;
}

/** A steady trickle of other customers, arriving at random. */
export interface WalkIns {
  from: number;
  to: number;
  perHour: number;
}

export interface Canteen {
  stalls: Stall[];
  classes: ClassGroup[];
  walkIns: WalkIns[];
  /**
   * How much a longer line puts people off, in minutes. When a stall's expected
   * wait grows by this much, its appeal falls to about 37%. Smaller = pickier.
   */
  queueTolerance: number;
}

export interface EstimateOptions {
  /** First and last arrival time to report on. */
  from: number;
  to: number;
  /** Gap between reported arrival times, in minutes. Default 2. */
  step?: number;
  /** How many lunches to simulate. Default 200. */
  runs?: number;
  /** Same seed + same inputs = same answer. Default 1. */
  seed?: number;
}

/** The middle value, plus the range that 8 in 10 simulated lunches fell in. */
export interface Range {
  /** 1 in 10 lunches were below this. */
  low: number;
  median: number;
  /** 1 in 10 lunches were above this. */
  high: number;
}

/** What to expect at one stall if you join the line at one time. */
export interface WaitPoint {
  time: number;
  /** Minutes spent standing in line, not counting being served. */
  wait: Range;
  /** Minutes from joining the line to walking away with food. */
  total: Range;
  /** People at the stall (in line or being served) when you join. */
  peopleAhead: Range;
}

export interface StallEstimate {
  stallId: string;
  points: WaitPoint[];
}

export interface Estimate {
  runs: number;
  times: number[];
  stalls: StallEstimate[];
}
