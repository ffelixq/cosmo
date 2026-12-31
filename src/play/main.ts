import "@fontsource-variable/fraunces/opsz.css";
import "@fontsource-variable/hanken-grotesk/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "../web/style.css";
import "./play.css";

import { drawPeople, playDay, shiftClasses, SHIFT_CHOICES, type Canteen, type Day, type Fix, type PlanScore } from "../engine";
import { button, byId, el, select } from "../web/dom";
import { formatTime } from "../web/format";
import { parseState, sampleState, toCanteen } from "../web/state";
import type { Question, Reply } from "./playWorker";
import { describeShift, proposalText, rulesFor, roundPeople as shown, SAMPLE_RULES, SAMPLE_SCHOOL } from "./scenario";
import { Scene } from "./scene";
import { describeFix, explainWait, tellStory, type Cause } from "./story";

/** The computer plans on one set of days. Everyone is then scored on days it has not seen. */
const practiceDays = () => days(10, 1);
const scoreDays = () => days(20, 101);
/** Big schools take longer to simulate, so they get fewer days. */
function days(most: number, first: number): number[] {
  return Array.from({ length: Math.max(3, Math.round(most * Math.min(1, 500 / people()))) }, (_, i) => first + i);
}
/** Enough for five classes to finish properly, but stops a huge school from taking minutes. */
const maxPlans = () => Math.max(120, Math.round(1500 * Math.min(1, 500 / people())));
const people = () =>
  base.classes.reduce((n, c) => n + c.students, 0) + base.walkIns.reduce((n, w) => n + (w.perHour * (w.to - w.from)) / 60, 0);
/** Simulated minutes per real second. */
const SPEED = 2.5;
const REWIND_MS = 3500;
const calm = matchMedia("(prefers-reduced-motion: reduce)");

// ---------- What is going on ----------

const ownCanteen = readOwnCanteen();
let base: Canteen = SAMPLE_SCHOOL;
let breakMinutes = SAMPLE_RULES.breakMinutes;
let eatMinutes = SAMPLE_RULES.eatMinutes;
let shifts: number[] = [];
let seed = 1;

let canteen: Canteen = base;
let day: Day;
let time = 0;
let start = 0;
let end = 0;
let playing = false;
let selected: number | null = null;
let chain = new Set<number>();
let rewind: { from: number; to: number; began: number } | null = null;
let computerPlan: number[] | null = null;
let startScore: PlanScore | null = null;
let myScore: PlanScore | null = null;

const rules = () => rulesFor(base, breakMinutes, eatMinutes);
const short = (s: PlanScore) => s.rushed + s.none;

/** The canteen set up on the other page, if it was changed from the sample and has classes. */
function readOwnCanteen(): Canteen | null {
  try {
    const saved = parseState(localStorage.getItem("cosmo-setup"));
    if (!saved || !saved.classes.some((c) => c.students > 0)) return null;
    const own = toCanteen(saved);
    return JSON.stringify(own) === JSON.stringify(toCanteen(sampleState())) ? null : own;
  } catch {
    return null;
  }
}

// ---------- Asking the worker ----------

const worker = new Worker(new URL("./playWorker.ts", import.meta.url), { type: "module" });
const waiting = new Map<number, (reply: Reply) => void>();
let lastId = 0;
worker.onmessage = ({ data }: MessageEvent<{ id: number; reply: Reply }>) => {
  waiting.get(data.id)?.(data.reply);
  waiting.delete(data.id);
};
function ask(question: Question): Promise<Reply> {
  const id = ++lastId;
  worker.postMessage({ id, question });
  return new Promise((resolve) => waiting.set(id, resolve));
}

// ---------- The canteen ----------

const scene = new Scene(byId("scene") as HTMLCanvasElement);
const playButton = button("Play", () => (playing ? pause() : play()), "primary");
const clock = el("output", {});
const slider = el("input", { type: "range", step: "0.25", "aria-label": "Time of day" });
byId("controls").append(playButton, clock, slider);

/** Play the day again from the current plan. Keeps the clock and the chosen student. */
function replay(): void {
  canteen = shiftClasses(base, shifts);
  day = playDay(canteen, drawPeople(canteen, rules(), seed));
  const students = day.visits.filter((v) => v.person.classIndex !== null);
  start = Math.min(...students.map((v) => v.person.leavesAt)) - 2;
  end = Math.max(...students.map((v) => Math.max(v.person.backBy!, v.foodAt + v.person.walkBack))) + 1;
  time = Math.min(end, Math.max(start, time));
  slider.min = String(start);
  slider.max = String(end);
  if (selected !== null && !day.visits[selected]) selected = null;
  stopRewind();
  scene.load(canteen, day);
  showScore();
  showStudent();
  draw(false);
}

function showScore(): void {
  const count = { enough: 0, rushed: 0, none: 0 };
  for (const v of day.visits) if (v.person.backBy !== null) count[v.outcome]++;
  byId("score").replaceChildren(
    el("b", {}, String(count.enough)), " have time to eat, ",
    el("b", {}, String(count.rushed)), " have to rush, and ",
    el("b", {}, String(count.none)), " get no time at all.",
  );
}

function draw(glide: boolean): void {
  scene.draw({ time, selected, chain }, glide && !calm.matches);
  clock.textContent = formatTime(Math.floor(time));
  slider.value = String(time);
  slider.setAttribute("aria-valuetext", formatTime(Math.floor(time)));
}

let lastFrame = 0;
let frameWanted = false;
function wake(): void {
  if (frameWanted) return;
  frameWanted = true;
  lastFrame = performance.now();
  requestAnimationFrame(frame);
}

function frame(now: number): void {
  frameWanted = false;
  const seconds = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (rewind) {
    const share = Math.min(1, (now - rewind.began) / REWIND_MS);
    const eased = share * share * (3 - 2 * share);
    time = rewind.from + (rewind.to - rewind.from) * eased;
    if (share === 1) rewind = null;
  } else if (playing) {
    time += seconds * SPEED;
    if (time >= end) {
      time = end;
      pause();
    }
  }
  draw(true);
  if (playing || rewind) {
    frameWanted = true;
    requestAnimationFrame(frame);
  }
}

function play(): void {
  if (time >= end) time = start;
  stopRewind();
  playing = true;
  playButton.textContent = "Pause";
  wake();
}

function pause(): void {
  playing = false;
  playButton.textContent = "Play";
}

function stopRewind(): void {
  rewind = null;
  chain = new Set();
}

slider.addEventListener("input", () => {
  pause();
  rewind = null;
  time = Number(slider.value);
  draw(false);
});
byId("scene").addEventListener("click", (e) => {
  const id = scene.personAt(e.offsetX, e.offsetY);
  if (id !== null) follow(id);
});

// ---------- One student ----------

function follow(id: number): void {
  selected = id;
  stopRewind();
  showStudent();
  draw(false);
}

function startRewind(cause: Cause, foodAt: number): void {
  pause();
  chain = new Set(cause.chain.map((v) => v.person.id));
  const from = Math.max(foodAt, cause.startedAt);
  if (calm.matches) {
    time = cause.startedAt;
    draw(false);
  } else {
    time = from;
    rewind = { from, to: cause.startedAt, began: performance.now() };
    wake();
  }
  byId("scene").scrollIntoView({ block: "center", behavior: calm.matches ? "auto" : "smooth" });
}

/** The next student who ran out of time, going round in order. */
function nextStruggling(): void {
  const list = day.visits.filter((v) => v.outcome === "none").concat(day.visits.filter((v) => v.outcome === "rushed"));
  const at = list.findIndex((v) => v.person.id === selected);
  const next = list[(at + 1) % list.length];
  if (next) follow(next.person.id);
}

let storyVersion = 0;
function showStudent(): void {
  const version = ++storyVersion;
  const struggling = day.visits.some((v) => v.outcome !== "enough");
  const picker = el(
    "div",
    { class: "picker" },
    ...day.visits
      .filter((v) => v.person.character)
      .map(({ person }) => {
        const node = button(person.character!.name, () => follow(person.id));
        node.setAttribute("aria-pressed", String(person.id === selected));
        return node;
      }),
  );
  if (struggling) picker.append(button("Someone who ran short", nextStruggling));

  if (selected === null) {
    byId("student").replaceChildren(picker, el("p", { class: "intro" }, "Pick a name, or tap anyone in the canteen, to see how their lunch went."));
    return;
  }
  const visit = day.visits[selected]!;
  const story = tellStory(canteen, visit);
  const cause = explainWait(canteen, day, selected);
  const box = el("div", { class: "story" }, el("h3", {}, story.title));
  if (story.about) box.append(el("p", {}, story.about));
  box.append(
    el("p", { class: `verdict ${visit.outcome}` }, story.outcome),
    el("ul", { class: "events" }, ...story.events.map((e) => el("li", {}, el("time", {}, formatTime(Math.floor(e.time))), e.text))),
  );
  if (cause.chain.length > 0) {
    box.append(
      button("Rewind to where it began", () => startRewind(cause, visit.foodAt), "primary"),
      el("p", {}, cause.text),
    );
  } else box.append(el("p", {}, cause.text));

  if (visit.outcome !== "enough") {
    const list = el("ul", { class: "fixes" }, el("li", {}, "Replaying the day with one change at a time…"));
    box.append(el("h4", {}, "What would have given them time to eat"), list);
    void ask({ ask: "fixes", canteen, rules: rules(), seed, personId: selected }).then((reply) => {
      if (version === storyVersion && "fixes" in reply) showFixes(list, reply.fixes);
    });
  }
  byId("student").replaceChildren(picker, box);
}

function showFixes(list: HTMLElement, fixes: Fix[]): void {
  if (fixes.length === 0) {
    list.replaceChildren(el("li", {}, "No single change we tried was enough. This one needs a few moves together."));
    return;
  }
  list.replaceChildren(
    ...fixes.map((fix) => {
      const item = el("li", {}, describeFix(canteen, fix));
      if (fix.kind === "move-class") {
        const total = (shifts[fix.classIndex] ?? 0) + fix.minutes;
        if (SHIFT_CHOICES.includes(total)) item.append(button("Try it", () => moveClass(fix.classIndex, total)));
      }
      return item;
    }),
  );
}

/** Start with a character's story, preferably one who runs out of time. */
function meetSomeone(): void {
  const cast = day.visits.filter((v) => v.person.character);
  const first = cast.find((v) => v.outcome === "none") ?? cast.find((v) => v.outcome === "rushed") ?? cast[0];
  selected = first?.person.id ?? null;
  showStudent();
  draw(false);
}

// ---------- Moving the classes ----------

function moveClass(index: number, minutes: number): void {
  shifts = base.classes.map((_, i) => (i === index ? minutes : (shifts[i] ?? 0)));
  planChanged();
}

function planChanged(): void {
  replay();
  showFix();
  void updateScore();
}

let scoreVersion = 0;
async function updateScore(): Promise<void> {
  const version = ++scoreVersion;
  const question = { ask: "score", canteen: base, rules: rules(), seeds: scoreDays() } as const;
  if (!startScore) {
    const reply = await ask({ ...question, shifts: [] });
    if (version !== scoreVersion) return;
    if ("score" in reply) startScore = reply.score;
  }
  const reply = await ask({ ...question, shifts });
  if (version !== scoreVersion || !("score" in reply)) return;
  myScore = reply.score;
  showFix();
}

function showFix(): void {
  const focused = document.activeElement?.id;
  const maxMove = Math.max(...SHIFT_CHOICES);
  const rows = base.classes.map((c, i) => {
    const shift = shifts[i] ?? 0;
    const step = (by: number, word: string) => {
      const node = button(word, () => moveClass(i, shift + by));
      node.id = `move-${i}-${word}`;
      node.setAttribute("aria-label", `End ${c.name} 5 min ${word.toLowerCase()}`);
      node.disabled = Math.abs(shift + by) > maxMove;
      return node;
    };
    return el(
      "li",
      {},
      el(
        "span",
        {},
        el("strong", {}, c.name),
        el("small", { class: shift ? "moved" : "" }, `${c.students} students, ends ${formatTime(c.endsAt + shift)}${shift ? ` (${describeShift(shift)})` : ""}`),
      ),
      el("span", { class: "stepper" }, step(-5, "Earlier"), step(5, "Later")),
    );
  });
  const reset = button("Put classes back", () => {
    shifts = [];
    planChanged();
  });
  reset.disabled = !shifts.some((s) => s);

  byId("fix").replaceChildren(
    el("p", { class: "intro" }, `Each class can end up to ${maxMove} minutes earlier or later, and still gets its full break.`),
    el("ul", { class: "class-moves" }, ...rows),
    el(
      "dl",
      { class: "tally", "aria-live": "polite" },
      el("div", {}, el("dt", {}, "Short of time before"), el("dd", {}, startScore ? shown(short(startScore)) : "…")),
      el("div", {}, el("dt", {}, "With your plan"), el("dd", {}, myScore ? shown(short(myScore)) : "…")),
    ),
    el("p", { class: "fine" }, `Students without enough time to eat, averaged over ${scoreDays().length} simulated days.`),
    el("div", { class: "actions" }, reset, copyButton(), el("span", { id: "copy-note", role: "status" })),
    computerBox(),
    el(
      "div",
      { class: "rules" },
      ruleField("break", "Length of break", [30, 40, 45, 50, 60, 75, 90], breakMinutes, (v) => (breakMinutes = v)),
      ruleField("eat", "Time needed to eat", [10, 15, 20, 25, 30], eatMinutes, (v) => (eatMinutes = v)),
    ),
  );
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
}

function ruleField(id: string, label: string, choices: number[], value: number, set: (v: number) => void): HTMLElement {
  const box = select(choices.map((c) => [String(c), `${c} min`]), String(value));
  box.id = `rule-${id}`;
  box.addEventListener("input", () => {
    set(Number(box.value));
    startOver();
  });
  return el("div", { class: "field" }, el("label", { for: box.id }, label), box);
}

function copyButton(): HTMLButtonElement {
  const node = button("Copy as a proposal", async () => {
    if (!startScore || !myScore) return;
    try {
      await navigator.clipboard.writeText(proposalText(base, shifts, short(startScore), short(myScore)));
      byId("copy-note").textContent = "Copied.";
    } catch {
      byId("copy-note").textContent = "Your browser blocked copying.";
    }
  });
  node.disabled = !myScore || !shifts.some((s) => s);
  return node;
}

// ---------- Against the computer ----------

let computerScore: PlanScore | null = null;
let searching = false;
let planVersion = 0;

function computerBox(): HTMLElement {
  const box = el("div", { class: "computer", role: "status" });
  if (searching) box.append(el("p", {}, "Trying lots of plans…"));
  else if (!computerPlan || !computerScore) box.append(button("Can you beat the computer?", () => void challenge(), "primary"));
  else {
    const mine = myScore ? short(myScore) : Infinity;
    const theirs = short(computerScore);
    const same = computerPlan.every((s, i) => s === (shifts[i] ?? 0));
    const result = same
      ? "This is the computer's plan."
      : Math.abs(mine - theirs) < 0.05
        ? "It's a tie."
        : mine < theirs
          ? "You beat the computer."
          : "The computer is ahead. Keep going, or look at its plan.";
    box.append(el("p", {}, el("strong", {}, `The computer's plan leaves ${shown(theirs)} short of time. `), result));
    if (!same) {
      box.append(
        button("Use the computer's plan", () => {
          shifts = [...computerPlan!];
          planChanged();
        }),
      );
    }
  }
  return box;
}

async function challenge(): Promise<void> {
  const version = planVersion;
  searching = true;
  showFix();
  const found = await ask({ ask: "plan", canteen: base, rules: rules(), seeds: practiceDays(), maxPlans: maxPlans() });
  if (version !== planVersion || !("shifts" in found)) return;
  const scored = await ask({ ask: "score", canteen: base, rules: rules(), shifts: found.shifts, seeds: scoreDays() });
  if (version !== planVersion || !("score" in scored)) return;
  searching = false;
  computerPlan = found.shifts;
  computerScore = scored.score;
  showFix();
}

// ---------- Starting ----------

/** The rules or the canteen changed, so old scores no longer count. */
function startOver(): void {
  planVersion++;
  searching = false;
  computerPlan = computerScore = startScore = myScore = null;
  planChanged();
  showSetting();
}

function showSetting(): void {
  const usingOwn = base === ownCanteen;
  const text = usingOwn
    ? "This is the canteen you set up. "
    : "In this made-up school, three classes end at the same time and everyone heads for the same four stalls. ";
  const extra: (Node | string)[] = [];
  if (ownCanteen) {
    extra.push(
      button(usingOwn ? "Use the sample school" : "Use my canteen", () => {
        base = usingOwn ? SAMPLE_SCHOOL : ownCanteen;
        shifts = [];
        time = 0;
        startOver();
        meetSomeone();
      }),
    );
  }
  byId("setting").replaceChildren(text, "Press play, find out who misses out, then fix it. ", ...extra);
}

byId("controls").append(
  button("Another day", () => {
    seed++;
    time = 0;
    replay();
    play();
  }),
);

new ResizeObserver(() => {
  scene.resize();
  if (day) draw(false);
}).observe(byId("scene"));
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => draw(false));
void document.fonts.ready.then(() => draw(false));

scene.resize();
showSetting();
planChanged();
meetSomeone();
