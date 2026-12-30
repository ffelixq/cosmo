/** The shape of results.json, which the website reads. */

/**
 * How well our number agrees with the number we compare it to. The rules are in verdict.ts.
 * "not-comparable" means a fair comparison is impossible, so we don't score it.
 */
export type Verdict = "match" | "close" | "differs" | "not-comparable";

/** Where the number we compare against comes from. */
export type ExpectedKind =
  /** An exact result from queueing theory. */
  | "formula"
  /** Somebody else's simulation. NOT a measured wait. */
  | "published simulation"
  /** Real recorded arrival and serving times, played through a separate hand calculation. */
  | "observed-data replay";

export interface ValidationRow {
  label: string;
  ours: number;
  /** 95% confidence interval for our average. Left out when nothing is random. */
  ciLow?: number;
  ciHigh?: number;
  expected: number;
  expectedKind: ExpectedKind;
  verdict: Verdict;
  note?: string;
}

export interface ValidationCheck {
  id: string;
  title: string;
  source: string;
  sourceUrl?: string;
  unit: "minutes" | "seconds";
  /** The worst verdict among the rows. */
  verdict: Verdict;
  summary: string;
  rows: ValidationRow[];
}

export interface ValidationResults {
  generatedWith: {
    /** True for a fast, rougher run. */
    quick: boolean;
    seed: number;
    /** Independent repeats behind each textbook and Jiao average. */
    runs: number;
    /** Customers in each of those repeats, including the warm-up we throw away. */
    customersPerRun: number;
    /** Share of each repeat thrown away while the line settles down, in percent. */
    warmUpPercent: number;
    /** Simulated lunches behind each Usluer average. */
    lunches: number;
    /** Largest difference that still counts, in percent. */
    matchWithinPercent: number;
    closeWithinPercent: number;
  };
  checks: ValidationCheck[];
}
