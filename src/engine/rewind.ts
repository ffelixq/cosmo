/**
 * Why did this person run out of time? Two different answers:
 *
 * 1. traceBack follows the line backwards. You were served when someone finished,
 *    they were served when someone before them finished, and so on, back to a person
 *    who walked straight up. That person is where the line began.
 *
 * 2. findFixes replays the same day with one thing changed, and keeps the changes
 *    that would really have given this person time to eat.
 */
import { drawPeople, playDay, shiftClasses, type Day, type DayRules, type Visit } from "./day";
import type { Canteen } from "./types";

/** The people this person's wait depended on, latest first. Empty if they never waited. */
export function traceBack(day: Day, personId: number): Visit[] {
  const chain: Visit[] = [];
  let visit = day.visits[personId]!;
  let stage = visit.stages.length - 1;
  while (stage >= 0) {
    const after = visit.stages[stage]?.afterId ?? null;
    if (after === null) {
      stage--; // No wait here, so look at the step before it.
    } else {
      visit = day.visits[after]!;
      chain.push(visit); // That person was at the same step, so keep following it.
    }
  }
  // With two steps, someone can appear once for paying and once for ordering.
  return [...new Set(chain)];
}

/** How many of these people came from each class. Walk-ins are counted under null. */
export function countByClass(visits: Visit[]): { classIndex: number | null; people: number }[] {
  const counts = new Map<number | null, number>();
  for (const { person } of visits) counts.set(person.classIndex, (counts.get(person.classIndex) ?? 0) + 1);
  return [...counts].map(([classIndex, people]) => ({ classIndex, people })).sort((a, b) => b.people - a.people);
}

export type Fix =
  | { kind: "move-class"; classIndex: number; minutes: number; timeToEat: number }
  | { kind: "add-staff"; stallIndex: number; stageIndex: number; timeToEat: number };

/** Class moves to test, smallest first. */
const MOVES = [-5, 5, -10, 10, -15, 15];

export function findFixes(canteen: Canteen, rules: DayRules, seed: number, personId: number): Fix[] {
  const people = drawPeople(canteen, rules, seed);
  const before = playDay(canteen, people).visits[personId]!;
  const enough = (changed: Canteen): number | null => {
    const visit = playDay(changed, drawPeople(changed, rules, seed)).visits[personId]!;
    return visit.outcome === "enough" ? visit.timeToEat : null;
  };
  const fixes: Fix[] = [];
  canteen.classes.forEach((_, classIndex) => {
    for (const minutes of MOVES) {
      const shifts = canteen.classes.map((_, i) => (i === classIndex ? minutes : 0));
      const timeToEat = enough(shiftClasses(canteen, shifts));
      if (timeToEat !== null) {
        fixes.push({ kind: "move-class", classIndex, minutes, timeToEat });
        break; // The smallest move that works is enough.
      }
    }
  });
  const { stallIndex } = before;
  canteen.stalls[stallIndex]!.stages.forEach((_, stageIndex) => {
    const stalls = structuredClone(canteen.stalls);
    stalls[stallIndex]!.stages[stageIndex]!.staff += 1;
    const timeToEat = enough({ ...canteen, stalls });
    if (timeToEat !== null) fixes.push({ kind: "add-staff", stallIndex, stageIndex, timeToEat });
  });
  return fixes;
}
