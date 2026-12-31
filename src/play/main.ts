import "@fontsource/dela-gothic-one/latin-400.css";
import "@fontsource-variable/onest/wght.css";
import "../web/style.css";
import "./play.css";

import { drawPeople, playDay, shiftClasses, SHIFT_CHOICES, type Canteen, type Day, type Fix, type PlanScore } from "../engine";
import { button, byId, el, select, setUpDialog, svg } from "../web/dom";
import { formatTime } from "../web/format";
import { parseState, sampleState, toCanteen } from "../web/state";
import type { Question, Reply } from "./playWorker";
import { describeShift, proposalText, rulesFor, roundPeople as shown, SAMPLE_RULES, SAMPLE_SCHOOL } from "./scenario";
import { Scene } from "./scene";
import { describeFix, explainWait, headline, tellStory, type Cause } from "./story";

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

const scene = new Scene(byId("scene") as HTMLCanvasElement, () => day && draw(false));
const playButton = button("Play", () => (playing ? pause() : play()), "solid");
const clock = el("output", {});
const slider = el("input", { type: "range", step: "0.25", "aria-label": "Time of day" });
const anotherDay = button("Another day", () => {
  seed++;
  time = 0;
  selected = null;
  replay();
  play();
}, "again");
byId("controls").append(playButton, clock, anotherDay, slider);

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
  showCast();
  showCaption();
  draw(false);
}

function showScore(): void {
  const students = day.visits.filter((v) => v.person.backBy !== null);
  const text = headline(students.filter((v) => v.outcome !== "enough").length);
  // Only when it changes, so screen readers don't repeat it.
  if (byId("score").textContent !== text) byId("score").textContent = text;
  const dots = byId("dots");
  dots.classList.toggle("many", students.length > 600);
  dots.replaceChildren(...students.map((v) => el("i", { class: `dot ${v.outcome}`, "data-id": String(v.person.id) })));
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

const storyDialog = byId("story") as HTMLDialogElement;
setUpDialog(storyDialog);

function follow(id: number): void {
  pause();
  selected = id;
  stopRewind();
  showStory();
  showCaption();
  draw(false);
  if (!storyDialog.open) storyDialog.showModal();
  storyDialog.scrollTop = 0;
}

function startRewind(cause: Cause, foodAt: number): void {
  pause();
  storyDialog.close();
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
  showCaption(cause.text);
  byId("watch").scrollIntoView({ block: "start", behavior: calm.matches ? "auto" : "smooth" });
}

/** The next student who ran out of time, going round in order. */
function nextStruggling(): void {
  const list = day.visits.filter((v) => v.outcome === "none").concat(day.visits.filter((v) => v.outcome === "rushed"));
  const at = list.findIndex((v) => v.person.id === selected);
  const next = list[(at + 1) % list.length];
  if (next) follow(next.person.id);
}

/** The fictional students, plus a way through everyone who ran short. */
function showCast(): void {
  const cast = day.visits.filter((v) => v.person.character).map(({ person }) => button(person.character!.name, () => follow(person.id)));
  if (day.visits.some((v) => v.outcome !== "enough")) cast.push(button("Someone who ran short", nextStruggling));
  byId("cast").replaceChildren(...cast);
}

/** The line under the canteen: who is being followed, and what the rewind found. */
function showCaption(found = ""): void {
  if (selected === null) {
    byId("caption").replaceChildren(el("p", {}, "Press Play, or tap anyone in the picture to see their story."));
    return;
  }
  const { title } = tellStory(canteen, day.visits[selected]!);
  byId("caption").replaceChildren(
    ...(found ? [el("p", {}, `The red dots are the people served before ${title}. ${found}`)] : [el("p", {}, `Following ${title}.`)]),
    button("Open the story", () => follow(selected!)),
  );
}

let storyVersion = 0;
function showStory(): void {
  const version = ++storyVersion;
  const visit = day.visits[selected!]!;
  const story = tellStory(canteen, visit);
  const cause = explainWait(canteen, day, selected!);
  storyDialog.className = visit.outcome;
  const sheet = byId("story-sheet");
  sheet.replaceChildren(
    el("div", { class: "sheet-top" }, el("h2", { id: "story-title" }, story.title), el("button", { type: "button", "data-close": "" }, "Close")),
  );
  if (story.about) sheet.append(el("p", {}, story.about));
  sheet.append(
    el("p", { class: "left" }, story.left, el("small", {}, story.outcome)),
    el("ul", { class: "events" }, ...story.events.map((e) => el("li", {}, el("time", {}, formatTime(Math.floor(e.time))), e.text))),
    el("p", {}, cause.text),
  );
  if (cause.chain.length > 0) sheet.append(button("Rewind to where the line began", () => startRewind(cause, visit.foodAt), "solid"));
  if (visit.outcome !== "enough") {
    const list = el("ul", { class: "fixes" }, el("li", {}, "Replaying the day with one change at a time…"));
    sheet.append(el("h3", {}, "What would have helped"), list);
    void ask({ ask: "fixes", canteen, rules: rules(), seed, personId: selected! }).then((reply) => {
      if (version === storyVersion && "fixes" in reply) showFixes(list, reply.fixes);
    });
  }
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
        if (SHIFT_CHOICES.includes(total)) item.append(
            button("Try it", () => {
              moveClass(fix.classIndex, total);
              if (selected !== null) follow(selected);
            }),
          );
      }
      return item;
    }),
  );
}

// ---------- Moving the classes ----------

function moveClass(index: number, minutes: number): void {
  shifts = base.classes.map((_, i) => (i === index ? minutes : (shifts[i] ?? 0)));
  planChanged();
}

function planChanged(): void {
  replay();
  showLanes();
  myScore = null;
  showComputer();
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
  showComputer();
}

/** The bars are made once and then only moved, so one can be dragged while the day replays. */
let lanes: { bar: HTMLElement; words: HTMLElement; earlier: HTMLButtonElement; later: HTMLButtonElement }[] = [];
const maxMove = Math.max(...SHIFT_CHOICES);
const lanesStart = () => Math.min(...base.classes.map((c) => c.endsAt)) - maxMove;
const lanesLength = () => Math.max(...base.classes.map((c) => c.endsAt)) + maxMove + breakMinutes - lanesStart();

function buildLanes(): void {
  const arrow = (path: string) => {
    const icon = svg("svg", { viewBox: "0 0 18 18", "aria-hidden": "true" });
    icon.append(svg("path", { d: path, fill: "none", stroke: "currentColor", "stroke-width": 3.5, "stroke-linecap": "round", "stroke-linejoin": "round" }));
    return icon;
  };
  lanes = base.classes.map((c, i) => {
    const words = el("span", {});
    const bar = el("div", { class: "lane-bar" }, el("b", {}, c.name), words);
    const step = (by: number, word: string, path: string) => {
      const node = button("", () => moveClass(i, (shifts[i] ?? 0) + by));
      node.setAttribute("aria-label", `End ${c.name} 5 min ${word}`);
      node.append(arrow(path));
      return node;
    };
    drag(bar, i);
    return { bar, words, earlier: step(-5, "earlier", "M12 3L5 9l7 6"), later: step(5, "later", "M6 3l7 6-7 6") };
  });
  byId("lanes").replaceChildren(...lanes.map(({ bar, earlier, later }) => el("li", {}, earlier, el("div", { class: "lane" }, bar), later)));
}

/** Drag a bar sideways. It snaps to every 5 minutes. */
function drag(bar: HTMLElement, index: number): void {
  let from: { x: number; shift: number } | null = null;
  bar.addEventListener("pointerdown", (e) => {
    from = { x: e.clientX, shift: shifts[index] ?? 0 };
    bar.setPointerCapture(e.pointerId);
  });
  bar.addEventListener("pointermove", (e) => {
    if (!from) return;
    const minutes = ((e.clientX - from.x) / bar.parentElement!.clientWidth) * lanesLength();
    const wanted = Math.round((from.shift + minutes) / 5) * 5;
    const shift = Math.max(-maxMove, Math.min(maxMove, wanted));
    if (shift !== (shifts[index] ?? 0)) moveClass(index, shift);
  });
  for (const stop of ["pointerup", "pointercancel"]) bar.addEventListener(stop, () => (from = null));
}

function showLanes(): void {
  base.classes.forEach((c, i) => {
    const shift = shifts[i] ?? 0;
    const { bar, words, earlier, later } = lanes[i]!;
    bar.style.left = `${((c.endsAt + shift - lanesStart()) / lanesLength()) * 100}%`;
    bar.style.width = `${(breakMinutes / lanesLength()) * 100}%`;
    bar.classList.toggle("moved", shift !== 0);
    bar.title = `${c.students} students, ${describeShift(shift)}`;
    words.textContent = formatTime(c.endsAt + shift);
    earlier.disabled = shift <= -maxMove;
    later.disabled = shift >= maxMove;
  });
  resetButton.disabled = !shifts.some((s) => s);
}

const resetButton = button("Put classes back", () => {
  shifts = [];
  planChanged();
});

function ruleField(id: string, label: string, choices: number[], value: number, set: (v: number) => void): HTMLElement {
  const box = select(choices.map((c) => [String(c), `${c} min`]), String(value));
  box.id = `rule-${id}`;
  box.addEventListener("input", () => {
    set(Number(box.value));
    startOver();
  });
  return el("div", { class: "field" }, el("label", { for: box.id }, label), box);
}

async function copyProposal(): Promise<void> {
  if (!startScore || !myScore) return;
  try {
    await navigator.clipboard.writeText(proposalText(base, shifts, short(startScore), short(myScore)));
    byId("copy-note").textContent = "Copied. Paste it into a message to your school.";
  } catch {
    byId("copy-note").textContent = "Your browser blocked copying.";
  }
}

// ---------- Against the computer ----------

let computerScore: PlanScore | null = null;
let searching = false;
let planVersion = 0;

function showComputer(): void {
  const mine = myScore ? short(myScore) : null;
  const theirs = computerScore ? short(computerScore) : null;
  const same = computerPlan?.every((s, i) => s === (shifts[i] ?? 0)) ?? false;
  let result = "";
  if (searching) result = "Trying lots of plans…";
  else if (theirs !== null && mine !== null) {
    result = same
      ? "This is the computer's plan."
      : Math.abs(mine - theirs) < 0.05
        ? "It's a tie."
        : mine < theirs
          ? "You beat the computer."
          : "The computer is ahead. Move the classes again, or look at its plan.";
  }
  const actions = el("div", { class: "actions" });
  if (theirs === null) {
    const go = button("Let the computer try", () => void challenge(), "solid");
    go.disabled = searching;
    actions.append(go);
  } else if (!same) {
    actions.append(
      button("Use the computer's plan", () => {
        shifts = [...computerPlan!];
        planChanged();
        byId("score").scrollIntoView({ block: "center", behavior: calm.matches ? "auto" : "smooth" });
      }),
    );
  }
  const copy = button("Copy as a proposal", () => void copyProposal());
  copy.disabled = !myScore || !shifts.some((s) => s);
  actions.append(copy);
  const before = startScore && shifts.some((s) => s) ? ` It was ${shown(short(startScore))} before you moved anything.` : "";
  byId("computer-box").replaceChildren(
    el("p", { class: "intro" }, `Fewest students short of time wins, on an average of ${scoreDays().length} simulated days.${before}`),
    el(
      "dl",
      { class: "versus" },
      el("div", {}, el("dt", {}, "Your plan"), el("dd", {}, mine === null ? "…" : shown(mine))),
      el("div", {}, el("dt", {}, "Computer's plan"), el("dd", {}, theirs === null ? "?" : shown(theirs))),
    ),
    el("p", { class: "result", role: "status" }, result),
    actions,
  );
}

async function challenge(): Promise<void> {
  const version = planVersion;
  searching = true;
  showComputer();
  const found = await ask({ ask: "plan", canteen: base, rules: rules(), seeds: practiceDays(), maxPlans: maxPlans() });
  if (version !== planVersion || !("shifts" in found)) return;
  const scored = await ask({ ask: "score", canteen: base, rules: rules(), shifts: found.shifts, seeds: scoreDays() });
  if (version !== planVersion || !("score" in scored)) return;
  searching = false;
  computerPlan = found.shifts;
  computerScore = scored.score;
  showComputer();
}

// ---------- Starting ----------

/** The rules or the canteen changed, so old scores no longer count. */
function startOver(): void {
  planVersion++;
  buildLanes();
  showRules();
  searching = false;
  computerPlan = computerScore = startScore = myScore = null;
  planChanged();
  showSetting();
}

function showSetting(): void {
  const usingOwn = base === ownCanteen;
  const text = usingOwn
    ? "This is the canteen you set up. "
    : "In this made-up school, three classes go to lunch at once. ";
  const extra: (Node | string)[] = [];
  if (ownCanteen) {
    extra.push(
      button(usingOwn ? "Use the sample school" : "Use my canteen", () => {
        base = usingOwn ? SAMPLE_SCHOOL : ownCanteen;
        shifts = [];
        time = 0;
        selected = null;
        startOver();
      }),
    );
  }
  byId("setting").replaceChildren(text, "Move their lunch times until everyone eats.", ...extra);
}

new ResizeObserver(() => {
  scene.resize();
  if (day) draw(false);
}).observe(byId("scene"));
void document.fonts.ready.then(() => draw(false));

byId("dots").addEventListener("click", (e) => {
  const id = (e.target as HTMLElement).dataset.id;
  if (id) follow(Number(id));
});
byId("plan-actions").append(resetButton);
byId("computer").append(el("div", { id: "computer-box" }), el("p", { id: "copy-note", role: "status" }), el("div", { id: "rules", class: "rules" }));

function showRules(): void {
  byId("rules").replaceChildren(
    ruleField("break", "Length of break", [30, 40, 45, 50, 60, 75, 90], breakMinutes, (v) => (breakMinutes = v)),
    ruleField("eat", "Time needed to eat", [10, 15, 20, 25, 30], eatMinutes, (v) => (eatMinutes = v)),
  );
}

scene.resize();
time = Math.min(...base.classes.map((c) => c.endsAt)) + 12; // Open on the rush, not on an empty room.
startOver();
