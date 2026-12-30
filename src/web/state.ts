/**
 * What the person typed, and how it becomes the engine's Canteen.
 * No page code in here, so all of it can be tested.
 */
import type { Canteen, Distribution, Stage } from "../engine";
import { FOOD_SECONDS, PAY_SECONDS, SAMPLE_CANTEEN, WALK_MINUTES } from "../engine/sampleCanteen";
import { formatTime } from "./format";

export interface StallForm {
  id: string;
  name: string;
  popularity: number;
  staff: number;
  foodSeconds: number;
  paySeconds: number;
  /** 0 = the person serving also takes payment. */
  cashiers: number;
}

export interface ClassForm {
  id: string;
  name: string;
  students: number;
  endsAt: number;
  walkMinutes: number;
}

export interface FormState {
  classEnds: number;
  backInClass: number;
  walkMinutes: number;
  eatMinutes: number;
  /** A stall id, or "any". */
  stallId: string;
  stalls: StallForm[];
  classes: ClassForm[];
  opens: number;
  closes: number;
  walkInsPerHour: number;
  queueTolerance: number;
}

export const LIMITS = { stalls: 8, classes: 12, customers: 3000, openMinutes: 240 };
/** Minutes between the join times we simulate. */
export const STEP = 2;

/** The study's most common time. A person's own "typical" time replaces this. */
const typical = (d: Distribution) => (d.kind === "triangular" ? d.mode : 0);

/**
 * Stretch or shrink a triangular distribution so its most common value is `value`.
 * Minimum and maximum move in proportion, so times still vary from person to person.
 */
export function scaleTo(d: Distribution, value: number): Distribution {
  if (d.kind !== "triangular") return d;
  const factor = value / d.mode;
  return { kind: "triangular", min: d.min * factor, mode: value, max: d.max * factor };
}

export function sampleState(): FormState {
  const hours = SAMPLE_CANTEEN.walkIns[0]!;
  return {
    classEnds: 12 * 60 + 30,
    backInClass: 13 * 60 + 30,
    walkMinutes: 5,
    eatMinutes: 15,
    stallId: "any",
    stalls: SAMPLE_CANTEEN.stalls.map((s) => ({
      id: s.id,
      name: s.name,
      popularity: s.popularity,
      staff: s.stages[0]!.staff,
      foodSeconds: typical(FOOD_SECONDS),
      paySeconds: typical(PAY_SECONDS),
      cashiers: 0,
    })),
    classes: SAMPLE_CANTEEN.classes.map((c) => ({
      id: c.id,
      name: c.name,
      students: c.students,
      endsAt: c.endsAt,
      walkMinutes: typical(c.walkMinutes),
    })),
    opens: hours.from,
    closes: hours.to,
    walkInsPerHour: hours.perHour,
    queueTolerance: SAMPLE_CANTEEN.queueTolerance,
  };
}

/** Turn the form into what the engine needs. Only call this when validate() found nothing. */
export function toCanteen(state: FormState): Canteen {
  return {
    stalls: state.stalls.map((s) => {
      const food = scaleTo(FOOD_SECONDS, s.foodSeconds);
      const pay = scaleTo(PAY_SECONDS, s.paySeconds);
      const stages: Stage[] =
        s.cashiers === 0
          ? [{ name: "Order and pay", staff: s.staff, seconds: [food, pay] }]
          : [
              { name: "Order", staff: s.staff, seconds: [food] },
              { name: "Pay", staff: s.cashiers, seconds: [pay] },
            ];
      return { id: s.id, name: s.name, popularity: s.popularity, stages };
    }),
    classes: state.classes.map((c) => ({ ...c, walkMinutes: scaleTo(WALK_MINUTES, c.walkMinutes) })),
    walkIns: [{ from: state.opens, to: state.closes, perHour: state.walkInsPerHour }],
    queueTolerance: state.queueTolerance,
  };
}

/** The part of the break that can be spent getting food and eating it. */
export function breakWindow(state: FormState): { earliest: number; mustFinishBy: number } {
  return {
    earliest: Math.max(state.opens, state.classEnds + state.walkMinutes),
    mustFinishBy: state.backInClass - state.walkMinutes,
  };
}

/** Which times to simulate. Shifted slightly so that one of them is exactly `earliest`. */
export function timesToSimulate(state: FormState): { from: number; to: number; step: number } {
  const shift = (breakWindow(state).earliest - state.opens) % STEP;
  return { from: state.opens + shift, to: state.closes, step: STEP };
}

export function totalCustomers(state: FormState): number {
  const students = state.classes.reduce((n, c) => n + c.students, 0);
  return students + (state.walkInsPerHour * (state.closes - state.opens)) / 60;
}

/** Big canteens are slower to simulate, so they get fewer simulated lunches. */
export function runsFor(state: FormState): number {
  return Math.round(Math.min(200, Math.max(50, (200 * 700) / totalCustomers(state))));
}

/** Every problem with the form: field name -> message. Empty means all good. */
export function validate(state: FormState): Map<string, string> {
  const errors = new Map<string, string>();
  const number = (field: string, value: number, min: number, max: number, whole = true) => {
    if (!Number.isFinite(value) || value < min || value > max || (whole && !Number.isInteger(value))) {
      errors.set(field, `Enter a ${whole ? "whole " : ""}number from ${min} to ${max}.`);
    }
  };
  const time = (field: string, value: number) => {
    if (!Number.isInteger(value) || value < 0 || value >= 1440) errors.set(field, "Enter a time.");
  };
  const name = (field: string, value: string) => {
    if (value.trim() === "" || value.length > 40) errors.set(field, "Enter a name, up to 40 letters.");
  };

  time("opens", state.opens);
  time("closes", state.closes);
  if (!errors.has("opens") && !errors.has("closes")) {
    const minutes = state.closes - state.opens;
    if (minutes < 30) errors.set("closes", "Must be at least 30 min after lunch starts.");
    else if (minutes > LIMITS.openMinutes) errors.set("closes", "Keep lunch to 4 hours or less.");
  }

  time("classEnds", state.classEnds);
  time("backInClass", state.backInClass);
  number("walkMinutes", state.walkMinutes, 0, 30);
  number("eatMinutes", state.eatMinutes, 1, 90);
  if (!["classEnds", "backInClass", "walkMinutes", "opens", "closes"].some((f) => errors.has(f))) {
    const { earliest, mustFinishBy } = breakWindow(state);
    const hours = `${formatTime(state.opens)} to ${formatTime(state.closes)}`;
    if (state.backInClass <= state.classEnds) errors.set("backInClass", "Must be after your class ends.");
    else if (earliest > state.closes) errors.set("classEnds", `Lunch runs ${hours} in this setup.`);
    else if (mustFinishBy <= state.opens) errors.set("backInClass", `Lunch runs ${hours} in this setup.`);
  }

  if (state.stalls.length < 1 || state.stalls.length > LIMITS.stalls) {
    errors.set("stalls", `Use 1 to ${LIMITS.stalls} stalls.`);
  }
  for (const s of state.stalls) {
    name(`${s.id}.name`, s.name);
    number(`${s.id}.popularity`, s.popularity, 0, 10, false);
    number(`${s.id}.staff`, s.staff, 1, 20);
    number(`${s.id}.foodSeconds`, s.foodSeconds, 5, 600, false);
    number(`${s.id}.paySeconds`, s.paySeconds, 0, 300, false);
    number(`${s.id}.cashiers`, s.cashiers, 0, 20);
  }
  if (state.stalls.length > 0 && state.stalls.every((s) => s.popularity === 0)) {
    errors.set("stalls", "At least one stall needs a popularity above 0.");
  }
  if (state.stallId !== "any" && !state.stalls.some((s) => s.id === state.stallId)) {
    errors.set("stallId", "Choose a stall.");
  }

  if (state.classes.length > LIMITS.classes) errors.set("classes", `Use up to ${LIMITS.classes} class groups.`);
  for (const c of state.classes) {
    name(`${c.id}.name`, c.name);
    number(`${c.id}.students`, c.students, 0, LIMITS.customers);
    time(`${c.id}.endsAt`, c.endsAt);
    number(`${c.id}.walkMinutes`, c.walkMinutes, 0, 30);
  }
  number("walkInsPerHour", state.walkInsPerHour, 0, 1000);
  number("queueTolerance", state.queueTolerance, 1, 60);
  if (totalCustomers(state) > LIMITS.customers) {
    errors.set("classes", `That is over ${LIMITS.customers} customers in one lunch. Lower the students or walk-ins.`);
  }
  return errors;
}

/** Read saved or shared text. Returns null for anything that isn't a complete, valid form. */
export function parseState(text: string | null): FormState | null {
  if (!text) return null;
  try {
    const raw = JSON.parse(text) as FormState;
    const blank = sampleState();
    if (!sameShape(raw, blank)) return null;
    if (!raw.stalls.every((s) => sameShape(s, blank.stalls[0]!))) return null;
    if (!raw.classes.every((c) => sameShape(c, blank.classes[0]!))) return null;
    const ids = [...raw.stalls, ...raw.classes].map((x) => x.id);
    if (new Set(ids).size !== ids.length || ids.includes("any")) return null;
    return validate(raw).size === 0 ? raw : null;
  } catch {
    return null;
  }
}

/** True when `value` has every field of `example`, each of the same type. */
function sameShape(value: unknown, example: object): boolean {
  if (typeof value !== "object" || value === null) return false;
  return Object.entries(example).every(([key, wanted]) => {
    const got = (value as Record<string, unknown>)[key];
    return Array.isArray(wanted) ? Array.isArray(got) : typeof got === typeof wanted;
  });
}

const HASH_START = "#setup=";

export function toHash(state: FormState): string {
  return HASH_START + encodeURIComponent(JSON.stringify(state));
}

export function fromHash(hash: string): FormState | null {
  if (!hash.startsWith(HASH_START)) return null;
  try {
    return parseState(decodeURIComponent(hash.slice(HASH_START.length)));
  } catch {
    return null; // decodeURIComponent throws on a broken link
  }
}

/** An id that no stall or class uses yet. */
export function newId(state: FormState): string {
  const used = new Set([...state.stalls, ...state.classes].map((x) => x.id));
  let n = 1;
  while (used.has(`new-${n}`)) n++;
  return `new-${n}`;
}
