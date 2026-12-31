/** The school day being played. No page code, so it can be tested. */
import type { Canteen, Character, DayRules } from "../engine";
import { SAMPLE_CANTEEN, WALK_MINUTES } from "../engine/sampleCanteen";
import { formatTime } from "../web/format";

const group = (letter: string, students: number, endsAt: number) => ({
  id: `play-${letter}`,
  name: `Class ${letter}`,
  students,
  endsAt,
  walkMinutes: WALK_MINUTES,
});

/** Made up, like the sample canteen. Three classes ending together is what causes the rush. */
export const SAMPLE_SCHOOL: Canteen = {
  ...SAMPLE_CANTEEN,
  classes: [
    group("A", 70, 12 * 60),
    group("B", 60, 12 * 60),
    group("C", 60, 12 * 60),
    group("D", 70, 12 * 60 + 30),
    group("E", 60, 12 * 60 + 30),
  ],
};

export const SAMPLE_RULES = { breakMinutes: 45, eatMinutes: 15 };

/** Fictional people. Each one's need changes the simulation, not just the text. */
export function castFor(canteen: Canteen): Character[] {
  const onlyStall = Math.min(2, canteen.stalls.length - 1);
  const cast: Character[] = [
    {
      name: "Aisyah",
      classIndex: 0,
      onlyStall,
      about: `Eats halal, and ${canteen.stalls[onlyStall]!.name} is the only stall here that works. A shorter line elsewhere doesn't help.`,
    },
    { name: "Wei Jie", classIndex: 1, walkFactor: 2, about: "Uses a wheelchair. The step-free route takes twice as long, both ways." },
    { name: "Priya", classIndex: 2, delay: 8, about: "Stays back 8 minutes to ask the lecturer a question." },
    { name: "Hui Min", classIndex: 3, eatMinutes: 25, about: "Just got braces, so eating takes 25 minutes." },
  ];
  return cast.filter((c) => (canteen.classes[c.classIndex]?.students ?? 0) > 0);
}

export function rulesFor(canteen: Canteen, breakMinutes: number, eatMinutes: number): DayRules {
  return { breakMinutes, eatMinutes, characters: castFor(canteen) };
}

export function describeShift(minutes: number): string {
  if (minutes === 0) return "not moved";
  return `${Math.abs(minutes)} min ${minutes < 0 ? "earlier" : "later"}`;
}

/** Averages below one person are shown as "under 1", never rounded away to 0. */
export const roundPeople = (n: number) => (n > 0 && n < 1 ? "under 1" : String(Math.round(n)));

/** Plain text a student could send to their school. */
export function proposalText(canteen: Canteen, shifts: number[], before: number, after: number): string {
  const moves = canteen.classes
    .map((c, i) => ({ c, shift: shifts[i] ?? 0 }))
    .filter(({ shift }) => shift !== 0)
    .map(({ c, shift }) => `- ${c.name}: end at ${formatTime(c.endsAt + shift)} instead of ${formatTime(c.endsAt)} (${describeShift(shift)})`);
  return [
    "A small timetable change so more students get time to eat",
    "",
    ...(moves.length > 0 ? moves : ["- No classes moved"]),
    "",
    `In our simulation, students without enough time to eat go from ${roundPeople(before)} to ${roundPeople(after)} on an average day.`,
    "This is a simulation with assumed numbers, not a measurement. Check it with real class sizes and queue times first.",
    "Made with Cosmo: https://ffelixq.github.io/cosmo/play.html",
  ].join("\n");
}
