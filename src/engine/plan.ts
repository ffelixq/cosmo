/**
 * Fix the day: try different class end times and count who gets time to eat.
 */
import { drawPeople, playDay, shiftClasses, type DayRules } from "./day";
import type { Canteen } from "./types";

export interface PlanScore {
  /** Average students per day. */
  enough: number;
  rushed: number;
  none: number;
  /** Average minutes students spent in line. */
  wait: number;
}

/** Play the same set of days for every plan, so plans are compared fairly. */
export function scorePlan(canteen: Canteen, rules: DayRules, shifts: number[], seeds: number[]): PlanScore {
  const moved = shiftClasses(canteen, shifts);
  const total = { enough: 0, rushed: 0, none: 0, wait: 0 };
  let students = 0;
  for (const seed of seeds) {
    for (const visit of playDay(moved, drawPeople(moved, rules, seed)).visits) {
      if (visit.person.backBy === null) continue;
      total[visit.outcome]++;
      total.wait += visit.waited;
      students++;
    }
  }
  return {
    enough: total.enough / seeds.length,
    rushed: total.rushed / seeds.length,
    none: total.none / seeds.length,
    wait: students === 0 ? 0 : total.wait / students,
  };
}

/** Fewest students short of time wins. Then fewest with no time at all, then moving classes less. */
export function betterPlan(a: { score: PlanScore; shifts: number[] }, b: { score: PlanScore; shifts: number[] }): boolean {
  const key = ({ score, shifts }: typeof a) => [
    score.rushed + score.none,
    score.none,
    shifts.reduce((sum, s) => sum + Math.abs(s), 0),
  ];
  const [x, y] = [key(a), key(b)];
  for (let i = 0; i < x.length; i++) {
    if (Math.abs(x[i]! - y[i]!) > 1e-9) return x[i]! < y[i]!;
  }
  return false;
}

/** The moves allowed for each class, in minutes. */
export const SHIFT_CHOICES = [-20, -15, -10, -5, 0, 5, 10, 15, 20];

/**
 * Improve one class at a time: try every move for it, keep the best, go to the next,
 * and stop when a full round changes nothing. Starting from a few different plans
 * makes it less likely to get stuck. It finds a good plan, not always the perfect one.
 * `maxPlans` limits how many plans it may try, so a huge school does not take forever.
 */
export function findPlan(canteen: Canteen, rules: DayRules, seeds: number[], maxPlans = Infinity): { shifts: number[]; score: PlanScore } {
  const known = new Map<string, PlanScore>();
  const evaluate = (shifts: number[]) => {
    const key = shifts.join();
    if (!known.has(key)) known.set(key, scorePlan(canteen, rules, shifts, seeds));
    return { shifts, score: known.get(key)! };
  };
  const starts = [
    canteen.classes.map(() => 0),
    canteen.classes.map((_, i) => (i % 2 === 0 ? -10 : 10)),
    canteen.classes.map((_, i) => (i % 2 === 0 ? 10 : -10)),
  ];
  let best = evaluate(starts[0]!);
  for (const start of starts) {
    let current = evaluate(start);
    for (let improved = true; improved; ) {
      improved = false;
      canteen.classes.forEach((_, i) => {
        for (const move of SHIFT_CHOICES) {
          if (known.size >= maxPlans) return;
          const next = evaluate(current.shifts.map((s, j) => (j === i ? move : s)));
          if (betterPlan(next, current)) {
            current = next;
            improved = true;
          }
        }
      });
    }
    if (betterPlan(current, best)) best = current;
  }
  return best;
}
