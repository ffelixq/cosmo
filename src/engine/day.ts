/**
 * One lunch, remembering everything that happens to each person.
 *
 * The estimator only needs waits. Here we also want to watch people, ask why
 * someone ran out of time, and replay the same day with one thing changed.
 *
 * The trick that makes a fair replay possible: every person has their own random
 * numbers, fixed by the day's seed. Move a class or add a cook, and everyone still
 * walks, chooses and orders with the same luck as before. Only the change differs.
 */
import { createRng, sample } from "./random";
import { chooseStall, drawServiceMinutes } from "./simulate";
import { StallLine, type Customer } from "./stallLine";
import type { Canteen } from "./types";

/** Someone with a need that the average hides. All characters are fictional. */
export interface Character {
  name: string;
  /** Position in canteen.classes. */
  classIndex: number;
  /** Shown on the page. Must describe exactly what the numbers below do. */
  about: string;
  /** Leaves class this many minutes late. */
  delay?: number;
  /** Walks this many times longer, both ways. */
  walkFactor?: number;
  /** Can only eat from the stall at this position. */
  onlyStall?: number;
  /** Needs this many minutes to eat. */
  eatMinutes?: number;
}

export interface DayRules {
  /** Minutes from the end of class until students must be back. */
  breakMinutes: number;
  /** Minutes most people need to eat. */
  eatMinutes: number;
  characters: Character[];
}

export interface Person {
  id: number;
  /** Position in canteen.classes, or null for a walk-in. */
  classIndex: number | null;
  character?: Character;
  /** Leaves class. For walk-ins, the same as joinsAt. */
  leavesAt: number;
  joinsAt: number;
  /** When they must be back in class. null = no deadline. */
  backBy: number | null;
  /** Minutes to walk back. */
  walkBack: number;
  eatMinutes: number;
  /** Their luck when choosing a stall, 0 to 1. */
  choice: number;
  /** How long they would take at each stall. */
  serviceMinutes: (number | null)[][];
}

/** enough = time to eat; rushed = only part of it; none = under 5 minutes. */
export type Outcome = "enough" | "rushed" | "none";
export const NO_TIME_MINUTES = 5;

export interface Visit {
  person: Person;
  stallIndex: number;
  /** For each stage: when it started, and whose turn had to end first. null = skipped. */
  stages: ({ servedAt: number; afterId: number | null } | null)[];
  waited: number;
  foodAt: number;
  /** Minutes left to eat. null for people with no deadline. */
  timeToEat: number | null;
  outcome: Outcome;
}

export interface Day {
  /** In order of person id. */
  visits: Visit[];
}

/** A different generator for every person, so changing one never shifts another's luck. */
function personRng(seed: number, group: number, index: number) {
  return createRng(Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(group + 1, 0x85ebca6b) ^ Math.imul(index + 1, 0xc2b2ae35));
}

export function drawPeople(canteen: Canteen, rules: DayRules, seed: number): Person[] {
  const people: Person[] = [];
  const add = (rng: () => number, person: Omit<Person, "id" | "choice" | "serviceMinutes">) =>
    people.push({
      ...person,
      id: people.length,
      choice: rng(),
      serviceMinutes: canteen.stalls.map((stall) => drawServiceMinutes(stall, rng)),
    });

  canteen.classes.forEach((group, classIndex) => {
    const characters = rules.characters.filter((c) => c.classIndex === classIndex);
    for (let i = 0; i < group.students; i++) {
      const rng = personRng(seed, classIndex, i);
      const character = characters[i];
      const walk = sample(group.walkMinutes, rng) * (character?.walkFactor ?? 1);
      const leavesAt = group.endsAt + (character?.delay ?? 0);
      add(rng, {
        classIndex,
        character,
        leavesAt,
        joinsAt: leavesAt + walk,
        backBy: group.endsAt + rules.breakMinutes,
        walkBack: walk,
        eatMinutes: character?.eatMinutes ?? rules.eatMinutes,
      });
    }
  });

  canteen.walkIns.forEach(({ from, to, perHour }, w) => {
    if (perHour <= 0) return;
    const gaps = personRng(seed, 1000 + w, 0);
    const gap = { kind: "exponential", mean: 60 / perHour } as const;
    let i = 1;
    for (let t = from + sample(gap, gaps); t < to; t += sample(gap, gaps)) {
      add(personRng(seed, 1000 + w, i++), {
        classIndex: null,
        leavesAt: t,
        joinsAt: t,
        backBy: null,
        walkBack: 0,
        eatMinutes: rules.eatMinutes,
      });
    }
  });
  return people;
}

export function playDay(canteen: Canteen, people: Person[]): Day {
  const lines = canteen.stalls.map((s) => new StallLine(s.stages.map((stage) => stage.staff)));
  const idOf = new Map<Customer, number>();
  const visits: Visit[] = [];

  for (const person of [...people].sort((a, b) => a.joinsAt - b.joinsAt || a.id - b.id)) {
    lines.forEach((line) => line.advanceTo(person.joinsAt));
    const only = person.character?.onlyStall;
    const stallIndex =
      only !== undefined && only < lines.length ? only : chooseStall(canteen, lines, () => person.choice);
    const visit: Visit = {
      person,
      stallIndex,
      stages: canteen.stalls[stallIndex]!.stages.map(() => null),
      waited: 0,
      foodAt: 0,
      timeToEat: null,
      outcome: "enough",
    };
    const customer: Customer = {
      serviceMinutes: person.serviceMinutes[stallIndex]!,
      onServe: (stage, servedAt, after) => {
        visit.stages[stage] = { servedAt, afterId: after ? idOf.get(after)! : null };
      },
      onFinish: ({ waited, finishedAt }) => {
        visit.waited = waited;
        visit.foodAt = finishedAt;
        if (person.backBy === null) return;
        visit.timeToEat = Math.max(0, person.backBy - person.walkBack - finishedAt);
        visit.outcome =
          visit.timeToEat >= person.eatMinutes ? "enough" : visit.timeToEat < NO_TIME_MINUTES ? "none" : "rushed";
      },
    };
    idOf.set(customer, person.id);
    visits[person.id] = visit;
    lines[stallIndex]!.join(customer, person.joinsAt);
  }
  lines.forEach((line) => line.drain());
  return { visits };
}

/** Move classes earlier (-) or later (+). Each class keeps the full length of its break. */
export function shiftClasses(canteen: Canteen, shifts: number[]): Canteen {
  return {
    ...canteen,
    classes: canteen.classes.map((c, i) => ({ ...c, endsAt: c.endsAt + (shifts[i] ?? 0) })),
  };
}
