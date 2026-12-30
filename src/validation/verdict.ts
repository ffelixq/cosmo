import type { Verdict } from "./types";

/** The only place the pass marks are set. They were chosen before looking at any result. */
export const MATCH_WITHIN_PERCENT = 2;
export const CLOSE_WITHIN_PERCENT = 10;

/**
 * Compare our number with the expected one.
 * `rounding` is half of the last digit a paper printed. A paper that prints "9"
 * could mean anything from 8.5 to 9.5, so we can't be blamed for that much.
 */
export function judge(ours: number, expected: number, rounding = 0): Verdict {
  const difference = Math.abs(ours - expected);
  if (difference <= rounding) return "match";
  const percent = (100 * difference) / Math.abs(expected);
  if (percent <= MATCH_WITHIN_PERCENT) return "match";
  if (percent <= CLOSE_WITHIN_PERCENT) return "close";
  return "differs";
}

/** A check is only as good as its worst row. */
export function worst(verdicts: Verdict[]): Verdict {
  const order: Verdict[] = ["not-comparable", "differs", "close", "match"];
  return order.find((v) => verdicts.includes(v)) ?? "not-comparable";
}
