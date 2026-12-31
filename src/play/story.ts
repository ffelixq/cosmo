/** Turns what happened to one person into plain sentences. No page code. */
import { countByClass, traceBack, type Canteen, type Day, type Fix, type Visit } from "../engine";
import { formatMinutes, formatTime } from "../web/format";
import { describeShift } from "./scenario";

export const OUTCOME_WORDS = {
  enough: "Had time to eat",
  rushed: "Had to rush",
  none: "No time to eat",
} as const;

export function headline(short: number): string {
  if (short === 0) return "Everyone gets time to eat";
  return short === 1 ? "1 student runs out of time to eat" : `${short} students run out of time to eat`;
}

export interface Story {
  title: string;
  about: string;
  /** Minutes left to eat, in a few big letters. */
  left: string;
  outcome: string;
  events: { time: number; text: string }[];
}

export function tellStory(canteen: Canteen, visit: Visit): Story {
  const { person } = visit;
  const from = person.classIndex === null ? null : canteen.classes[person.classIndex]!.name;
  const stall = canteen.stalls[visit.stallIndex]!.name;
  const events = [
    ...(from ? [{ time: person.leavesAt, text: `Left ${from}` }] : []),
    { time: person.joinsAt, text: `Joined the ${stall} line` },
    { time: visit.foodAt, text: `Got food after ${formatMinutes(visit.waited)} in line` },
    ...(person.backBy !== null ? [{ time: person.backBy, text: "Due back in class" }] : []),
  ];
  return {
    title: person.character?.name ?? (from ? `A student from ${from}` : "Someone who dropped by"),
    about: person.character ? `${person.character.about} (Fictional.)` : "",
    left: visit.timeToEat === null ? "No rush" : `${Math.max(0, Math.floor(visit.timeToEat))} min`,
    outcome: visit.timeToEat === null ? "No class to get back to" : `left to eat, needs ${person.eatMinutes}. ${OUTCOME_WORDS[visit.outcome]}.`,
    events,
  };
}

export interface Cause {
  text: string;
  /** When the line that caught them began. */
  startedAt: number;
  chain: Visit[];
}

export function explainWait(canteen: Canteen, day: Day, personId: number): Cause {
  const visit = day.visits[personId]!;
  const chain = traceBack(day, personId);
  if (chain.length === 0) {
    return { text: "There was no line to wait in, so the line wasn't the problem.", startedAt: visit.person.joinsAt, chain };
  }
  const first = chain.at(-1)!;
  const groups = countByClass(chain).map(
    ({ classIndex, people }) => `${people} from ${classIndex === null ? "outside these classes" : canteen.classes[classIndex]!.name}`,
  );
  const people = chain.length === 1 ? "1 person was" : `${chain.length} people were`;
  return {
    text: `This line began at ${formatTime(first.person.joinsAt)}. From then on it never cleared: ${people} served back to back before this turn came, ${listWords(groups)}.`,
    startedAt: first.person.joinsAt,
    chain,
  };
}

export function describeFix(canteen: Canteen, fix: Fix): string {
  const left = `${Math.floor(fix.timeToEat)} min to eat`;
  if (fix.kind === "move-class") {
    return `End ${canteen.classes[fix.classIndex]!.name} ${describeShift(fix.minutes)}: ${left}`;
  }
  return `One more person working at ${canteen.stalls[fix.stallIndex]!.name}: ${left}`;
}

export function listWords(items: string[]): string {
  return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}
