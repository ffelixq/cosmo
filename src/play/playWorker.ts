/** Slow questions, answered away from the page so the animation stays smooth. */
import { findFixes, findPlan, scorePlan, type Canteen, type DayRules, type Fix, type PlanScore } from "../engine";

export type Question =
  | { ask: "fixes"; canteen: Canteen; rules: DayRules; seed: number; personId: number }
  | { ask: "score"; canteen: Canteen; rules: DayRules; shifts: number[]; seeds: number[] }
  | { ask: "plan"; canteen: Canteen; rules: DayRules; seeds: number[]; maxPlans: number };
export type Reply = { fixes: Fix[] } | { score: PlanScore } | { shifts: number[] };

self.onmessage = ({ data }: MessageEvent<{ id: number; question: Question }>) => {
  const q = data.question;
  const reply: Reply =
    q.ask === "fixes"
      ? { fixes: findFixes(q.canteen, q.rules, q.seed, q.personId) }
      : q.ask === "score"
        ? { score: scorePlan(q.canteen, q.rules, q.shifts, q.seeds) }
        : { shifts: findPlan(q.canteen, q.rules, q.seeds, q.maxPlans).shifts };
  self.postMessage({ id: data.id, reply });
};
