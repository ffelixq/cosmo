import type { Distribution } from "./random";
import type { Canteen } from "./types";

/**
 * Serving times come from published studies. Everything else here (stall names,
 * staff, class sizes, class times, walking times) is MADE UP as a starting
 * example. It does not describe any real school.
 */

/** Seconds to receive lunch. Source: Usluer (2025), doi:10.21121/eab.20250207. */
export const FOOD_SECONDS: Distribution = { kind: "triangular", min: 30, mode: 40, max: 45 };

/** Seconds per card machine transaction. Source: Usluer (2025). Used as a stand-in for paying. */
export const PAY_SECONDS: Distribution = { kind: "triangular", min: 9, mode: 15, max: 17 };

/** Assumption: minutes from the end of class to joining a line. */
export const WALK_MINUTES: Distribution = { kind: "triangular", min: 2, mode: 5, max: 12 };

const stall = (id: string, name: string, popularity: number, staff: number) => ({
  id,
  name,
  popularity,
  // The same person serves and takes payment, so the two times add up.
  stages: [{ name: "Order and pay", staff, seconds: [FOOD_SECONDS, PAY_SECONDS] }],
});

export const SAMPLE_CANTEEN: Canteen = {
  stalls: [
    stall("chicken-rice", "Chicken rice", 3, 2),
    stall("noodles", "Noodles", 2, 1),
    stall("mixed-rice", "Mixed rice", 3, 2),
    stall("western", "Western", 2, 1),
  ],
  classes: [
    { id: "a", name: "Class group A", students: 110, endsAt: 12 * 60, walkMinutes: WALK_MINUTES },
    { id: "b", name: "Class group B", students: 160, endsAt: 12 * 60 + 30, walkMinutes: WALK_MINUTES },
    { id: "c", name: "Class group C", students: 90, endsAt: 13 * 60, walkMinutes: WALK_MINUTES },
  ],
  walkIns: [{ from: 11 * 60 + 30, to: 14 * 60, perHour: 40 }],
  queueTolerance: 5,
};
