import { describe, expect, it } from "vitest";
import { drawPeople, findFixes, findPlan, playDay, scorePlan, shiftClasses, traceBack, betterPlan, SHIFT_CHOICES, type Canteen, type DayRules } from "../../src/engine";
import { SAMPLE_SCHOOL, SAMPLE_RULES, rulesFor } from "../../src/play/scenario";

const rules = rulesFor(SAMPLE_SCHOOL, SAMPLE_RULES.breakMinutes, SAMPLE_RULES.eatMinutes);
const dayOf = (canteen: Canteen, seed: number, r: DayRules = rules) => playDay(canteen, drawPeople(canteen, r, seed));

/** The sample school with a separate cashier at every stall. */
const twoStep: Canteen = {
  ...SAMPLE_SCHOOL,
  stalls: SAMPLE_SCHOOL.stalls.map((s) => ({
    ...s,
    stages: [
      { name: "Order", staff: s.stages[0]!.staff, seconds: [s.stages[0]!.seconds[0]!] },
      { name: "Pay", staff: 1, seconds: [s.stages[0]!.seconds[1]!] },
    ],
  })),
};

describe("playing one day", () => {
  it("gives the same day for the same seed", () => {
    expect(dayOf(SAMPLE_SCHOOL, 3)).toEqual(dayOf(SAMPLE_SCHOOL, 3));
  });

  it("feeds everyone once, and waits add up", () => {
    for (const canteen of [SAMPLE_SCHOOL, twoStep]) {
      const people = drawPeople(canteen, rules, 1);
      const { visits } = playDay(canteen, people);
      expect(visits.map((v) => v.person.id)).toEqual(people.map((p) => p.id));
      for (const v of visits) {
        const work = v.person.serviceMinutes[v.stallIndex]!.reduce<number>((a, b) => a + (b ?? 0), 0);
        expect(v.foodAt).toBeCloseTo(v.person.joinsAt + v.waited + work, 8);
      }
    }
  });

  it("moving one class keeps everyone else's luck the same", () => {
    const before = drawPeople(SAMPLE_SCHOOL, rules, 5);
    const after = drawPeople(shiftClasses(SAMPLE_SCHOOL, [10]), rules, 5);
    after.forEach((p, i) => {
      expect(p.serviceMinutes).toEqual(before[i]!.serviceMinutes);
      expect(p.choice).toBe(before[i]!.choice);
      expect(p.joinsAt - before[i]!.joinsAt).toBeCloseTo(p.classIndex === 0 ? 10 : 0, 8);
    });
  });

  it("each character's need really changes their day", () => {
    const plain = drawPeople(SAMPLE_SCHOOL, { ...rules, characters: [] }, 1);
    const { visits } = dayOf(SAMPLE_SCHOOL, 1);
    const find = (name: string) => visits.find((v) => v.person.character?.name === name)!;
    expect(find("Aisyah").stallIndex).toBe(2);
    expect(find("Wei Jie").person.walkBack).toBeCloseTo(plain[find("Wei Jie").person.id]!.walkBack * 2, 8);
    expect(find("Priya").person.leavesAt).toBe(12 * 60 + 8);
    expect(find("Hui Min").person.eatMinutes).toBe(25);
  });
});

describe("rewind", () => {
  it("links a wait to unbroken service, back to someone who did not wait", () => {
    const day = dayOf(SAMPLE_SCHOOL, 1);
    for (const visit of day.visits) {
      const chain = traceBack(day, visit.person.id);
      if (visit.waited === 0) {
        expect(chain).toEqual([]);
        continue;
      }
      expect(chain.at(-1)!.waited).toBe(0);
      // Each person is served the moment the one before them finishes.
      let later = visit;
      for (const earlier of chain) {
        expect(earlier.stallIndex).toBe(visit.stallIndex);
        expect(later.stages[0]!.servedAt).toBeCloseTo(earlier.foodAt, 8);
        later = earlier;
      }
    }
  });

  it("also works with a separate cashier", () => {
    const day = dayOf(twoStep, 1);
    for (const visit of day.visits) {
      const chain = traceBack(day, visit.person.id);
      expect(chain.length > 0).toBe(visit.waited > 1e-9);
      // The first person walked straight up to order. They may still have queued to pay later.
      if (chain.length > 0) expect(chain.at(-1)!.stages[0]!.afterId).toBeNull();
    }
  });

  it("only suggests fixes that work when the day is replayed", () => {
    const day = dayOf(SAMPLE_SCHOOL, 1);
    const late = day.visits.filter((v) => v.outcome !== "enough").slice(0, 8);
    expect(late.length).toBe(8);
    let tested = 0;
    for (const visit of late) {
      for (const fix of findFixes(SAMPLE_SCHOOL, rules, 1, visit.person.id)) {
        if (fix.kind !== "move-class") continue;
        const shifts = SAMPLE_SCHOOL.classes.map((_, i) => (i === fix.classIndex ? fix.minutes : 0));
        expect(dayOf(shiftClasses(SAMPLE_SCHOOL, shifts), 1).visits[visit.person.id]!.outcome).toBe("enough");
        tested++;
      }
    }
    expect(tested).toBeGreaterThan(0);
  });
});

describe("the computer's plan", () => {
  it("stays within the allowed moves and clearly helps on days it has not seen", () => {
    const { shifts } = findPlan(SAMPLE_SCHOOL, rules, [1, 2, 3, 4]);
    expect(shifts.every((s) => SHIFT_CHOICES.includes(s))).toBe(true);
    const unseen = [101, 102, 103, 104, 105, 106];
    const before = scorePlan(SAMPLE_SCHOOL, rules, [], unseen);
    const after = scorePlan(SAMPLE_SCHOOL, rules, shifts, unseen);
    expect(before.rushed + before.none).toBeGreaterThan(40);
    expect(after.rushed + after.none).toBeLessThan(10);
    expect(after.enough + after.rushed + after.none).toBeCloseTo(320, 8);
  });

  it("prefers fewer people short of time, then smaller moves", () => {
    const score = { enough: 10, rushed: 1, none: 0, wait: 2 };
    expect(betterPlan({ score, shifts: [5] }, { score, shifts: [10] })).toBe(true);
    expect(betterPlan({ score: { ...score, rushed: 0 }, shifts: [20] }, { score, shifts: [0] })).toBe(true);
  });

  it("copes with no classes and with one", () => {
    expect(findPlan({ ...SAMPLE_SCHOOL, classes: [] }, { ...rules, characters: [] }, [1]).shifts).toEqual([]);
    const one = { ...SAMPLE_SCHOOL, classes: SAMPLE_SCHOOL.classes.slice(0, 1) };
    expect(findPlan(one, rules, [1]).shifts).toHaveLength(1);
  });
});
