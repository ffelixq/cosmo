import "@fontsource/dela-gothic-one/latin-400.css";
import "@fontsource-variable/onest/wght.css";
import "./style.css";

import type { Estimate } from "../engine";
import validation from "../validation/results.json";
import type { ValidationResults } from "../validation/types";
import { getAnswer, pointAt } from "./answer";
import { Board, busyness } from "./board";
import { byId, el, setUpDialog, showErrors } from "./dom";
import { openSection, openSectionsWithErrors, renderEditor } from "./editor";
import { formatMinutes, formatPeople, formatTime, formatWait } from "./format";
import { renderPlanner } from "./planner";
import type { SimReply, SimRequest } from "./simWorker";
import { stallColour } from "./stallLook";
import { breakWindow, fromHash, parseState, runsFor, sampleState, timesToSimulate, toCanteen, toHash, validate, type FormState } from "./state";
import { renderTrust } from "./trust";

const SAVE_KEY = "cosmo-setup";
const TYPING_PAUSE_MS = 250;

let state: FormState = fromHash(location.hash) ?? parseState(readSaved()) ?? sampleState();
let estimate: Estimate | null = null;
/** The setup that `estimate` belongs to. The live form may be ahead of it, or invalid. */
let shown: FormState = state;
/** The time on the slider. null = when you would get there straight from class. */
let pickedTime: number | null = null;
/** True while the board shows the suggested stall and time. */
let following = false;

// ---------- Saving ----------

function readSaved(): string | null {
  try {
    return localStorage.getItem(SAVE_KEY);
  } catch {
    return null; // Storage can be blocked, for example in private windows.
  }
}

function save(): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // The page still works, it just won't remember.
  }
}

// ---------- Simulating ----------

let worker: Worker | null = null;
let lastRequest = "";
let timer: ReturnType<typeof setTimeout> | undefined;

/** Called after every edit. */
function changed(): void {
  clearTimeout(timer);
  const errors = validate(state);
  showErrors(errors);
  openSectionsWithErrors();
  if (errors.size > 0) {
    stopWorker();
    setStatus("Fix the marked boxes", true);
    return;
  }
  save();
  setStatus("Working it out…", true);
  timer = setTimeout(simulate, TYPING_PAUSE_MS);
}

function simulate(): void {
  const request: SimRequest = {
    canteen: toCanteen(state),
    options: { ...timesToSimulate(state), runs: runsFor(state) },
  };
  const key = JSON.stringify(request);
  // Changing only the eating time or the stall needs no new simulation.
  if (estimate && key === lastRequest) return showResults(estimate);

  stopWorker(); // An older simulation may still be running. Its answer is out of date.
  const requestedFor = structuredClone(state);
  worker = new Worker(new URL("./simWorker.ts", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }: MessageEvent<SimReply>) => {
    stopWorker();
    if ("error" in data) return setStatus(data.error, true);
    lastRequest = key;
    showResults(data.estimate, requestedFor);
  };
  worker.onerror = () => setStatus("The simulation could not start. Reload the page to try again.", true);
  worker.postMessage(request);
}

function stopWorker(): void {
  worker?.terminate();
  worker = null;
}

// ---------- Showing results ----------

const slider = byId("join-time") as HTMLInputElement;
const breakDialog = byId("break") as HTMLDialogElement;
const stallDialog = byId("stall") as HTMLDialogElement;
const showBest = byId("show-best") as HTMLButtonElement;
const board = new Board(byId("board"), openStall);
let builtFor = "";

function setStatus(text: string, stale: boolean): void {
  byId("status").textContent = text;
  document.body.classList.toggle("stale", stale);
  if (stale) showBest.disabled = true;
}

function showResults(result: Estimate, forState = structuredClone(state)): void {
  estimate = result;
  shown = forState;
  showNote();
  buildBoard();
  setStatus("", false);
  const hills = busyness(result);
  const top = Math.max(4, ...hills);
  const line = hills.map((h, i) => `L${(i / Math.max(1, hills.length - 1)) * 100} ${49 - (46 * h) / top}`).join("");
  document.querySelector("#wave path")!.setAttribute("d", `M0 50${line}L100 50Z`);
  slider.max = String(result.times.length - 1);
  showAnswer();
  showTime();
}

function showNote(): void {
  const isSample = JSON.stringify(toCanteen(shown)) === JSON.stringify(toCanteen(sampleState()));
  byId("setup-note").replaceChildren(
    isSample ? "This canteen is made up. " : "This is the canteen you set up. ",
    el("a", { href: "#setup" }, isSample ? "Use yours" : "Edit it"),
  );
}

/** Only when the stalls themselves change, so rows don't flash after every edit. */
function buildBoard(): void {
  const stalls = JSON.stringify(shown.stalls.map((s) => [s.id, s.name]));
  if (stalls === builtFor) return;
  builtFor = stalls;
  board.build(shown);
}

function showAnswer(): void {
  const answer = getAnswer(shown, estimate!);
  const box = byId("answer");
  showBest.disabled = !answer.fits;
  box.classList.toggle("closed", !answer.fits);
  if (!answer.fits) {
    following = false;
    box.replaceChildren(
      el("p", { class: "answer-title" }, "Not enough time"),
      el("p", {}, answer.reason),
      el("p", {}, answer.changes.length > 1 ? "Any one of these would help:" : "What would help:"),
      el("ul", {}, ...answer.changes.map((c) => el("li", {}, c))),
    );
    return;
  }
  const index = shown.stalls.findIndex((s) => s.id === answer.stallId);
  box.replaceChildren(
    el("p", { class: "answer-title" }, `${shown.stalls[index]!.name} at ${formatTime(answer.joinAt)}`),
    el("p", {}, `Expect ${answer.wait} in line, with food in your hand by ${formatTime(answer.foodBy)}.`),
    el("p", {}, answer.sooner),
  );
}

/** Update everything that depends on the time. */
function showTime(): void {
  if (!estimate) return;
  const answer = getAnswer(shown, estimate);
  const pick = following && answer.fits ? answer : null;
  const wanted = pick ? pick.joinAt : (pickedTime ?? breakWindow(shown).earliest);
  const time = pointAt(estimate.stalls[0]!, wanted).time;
  slider.value = String(estimate.times.indexOf(time));
  slider.setAttribute("aria-valuetext", formatTime(time));
  byId("time").textContent = formatTime(time);
  byId("status").textContent = pick
    ? `Back by ${formatTime(shown.backInClass)}, ${shown.eatMinutes} min to eat`
    : "Hills are the busy times";
  board.show(estimate, time, pick?.stallId ?? null);
}

/** One stall up close: the range behind the big number, and its whole lunch. */
function openStall(id: string): void {
  if (!estimate) return;
  const index = shown.stalls.findIndex((s) => s.id === id);
  const stall = estimate.stalls[index]!;
  const time = estimate.times[Number(slider.value)]!;
  const point = pointAt(stall, time);
  const longest = Math.max(4, ...stall.points.map((p) => p.wait.median));
  const peak = stall.points.reduce((a, b) => (b.wait.median > a.wait.median ? b : a));
  const bars = stall.points.map((p) => {
    const bar = el("i", p.time === time ? { class: "now" } : {});
    bar.style.height = `${4 + (96 * p.wait.median) / longest}%`;
    return bar;
  });
  const name = shown.stalls[index]!.name;
  const fact = (label: string, value: string) => el("div", {}, el("dt", {}, label), el("dd", {}, value));
  stallDialog.style.background = stallColour(index);
  byId("stall-sheet").replaceChildren(
    el("div", { class: "sheet-top" }, el("h2", { id: "stall-title" }, name), el("button", { type: "button", "data-close": "" }, "Close")),
    el(
      "dl",
      { class: "facts" },
      fact(`Join at ${formatTime(time)} and wait`, formatWait(point.wait)),
      fact("Food by", formatTime(Math.ceil(time + point.total.high))),
      fact("People ahead of you", formatPeople(point.peopleAhead).replace(" ahead", "")),
    ),
    el(
      "div",
      { class: "bars", role: "img", "aria-label": `The longest wait at ${name} is about ${formatMinutes(peak.wait.median)}, at ${formatTime(peak.time)}.` },
      ...bars,
    ),
    el("p", { class: "ends" }, el("span", {}, formatTime(estimate.times[0]!)), el("span", {}, formatTime(estimate.times.at(-1)!))),
    el("p", {}, `Taller bars are longer waits, and the black one is you. The worst time is ${formatTime(peak.time)}, about ${formatMinutes(peak.wait.median)}.`),
    el("p", { class: "fine" }, `From ${estimate.runs} simulated lunches. The wait and people ranges cover 8 in 10 of them. Food was ready by the time shown in 9 in 10.`),
  );
  stallDialog.showModal();
}

// ---------- Setting up the page ----------

function drawForms(): void {
  renderPlanner(state, changed);
  renderEditor(state, {
    changed: () => {
      renderPlanner(state, changed); // Stall names may have changed.
      changed();
    },
    rebuilt: () => {
      drawForms();
      changed();
    },
    reset: () => {
      // Keep the person's own break times. Only the canteen goes back to the sample.
      const { classEnds, backInClass, walkMinutes, eatMinutes } = validate(state).size === 0 ? state : sampleState();
      state = { ...sampleState(), classEnds, backInClass, walkMinutes, eatMinutes };
      pickedTime = null;
      drawForms();
      changed();
    },
    copyLink,
  });
}

async function copyLink(): Promise<void> {
  const note = byId("copy-status");
  if (validate(state).size > 0) {
    note.textContent = "Fix the marked boxes first.";
    return;
  }
  const link = location.href.split("#")[0] + toHash(state);
  try {
    await navigator.clipboard.writeText(link);
    note.textContent = "Link copied.";
  } catch {
    location.hash = toHash(state);
    note.textContent = "Copy the link from the address bar.";
  }
}

setUpDialog(breakDialog);
setUpDialog(stallDialog);
byId("open-break").addEventListener("click", () => breakDialog.showModal());
byId("setup-note").addEventListener("click", (e) => {
  if (e.target instanceof HTMLAnchorElement) openSection("stalls");
});
slider.addEventListener("input", () => {
  if (!estimate) return;
  following = false;
  pickedTime = estimate.times[Number(slider.value)]!;
  showTime();
});
showBest.addEventListener("click", () => {
  following = true;
  showTime();
  breakDialog.close();
  scrollTo({ top: 0 });
});
byId("planner").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!showBest.disabled) showBest.click();
});

renderTrust(validation as ValidationResults);
drawForms();
showNote();
buildBoard();

// A shared link is read once, then removed so later edits don't disagree with the address.
if (location.hash.startsWith("#setup=")) history.replaceState(null, "", location.pathname + location.search);
save();
showErrors(validate(state));
setStatus("Working it out…", true);
simulate();
