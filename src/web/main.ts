import "@fontsource-variable/fraunces/opsz.css";
import "@fontsource-variable/hanken-grotesk/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "./style.css";

import type { Estimate } from "../engine";
import validation from "../validation/results.json";
import type { ValidationResults } from "../validation/types";
import { getAnswer, pointAt } from "./answer";
import { axisTicks, stallChart, waitTable, type ChartHandle } from "./chart";
import { compareRows } from "./compare";
import { button, byId, el, plate, showErrors } from "./dom";
import { openSection, openSectionsWithErrors, renderEditor } from "./editor";
import { formatTime } from "./format";
import { renderPlanner } from "./planner";
import type { SimReply, SimRequest } from "./simWorker";
import { breakWindow, fromHash, parseState, runsFor, sampleState, timesToSimulate, toCanteen, toHash, validate, type FormState } from "./state";
import { renderTrust } from "./trust";

const SAVE_KEY = "cosmo-setup";
const TYPING_PAUSE_MS = 250;

let state: FormState = fromHash(location.hash) ?? parseState(readSaved()) ?? sampleState();
let estimate: Estimate | null = null;
/** The setup that `estimate` belongs to. The live form may be ahead of it, or invalid. */
let shown: FormState = state;
/** The time picked for comparing stalls. null = follow the suggestion. */
let pickedTime: number | null = null;
let charts: ChartHandle[] = [];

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
    setStatus("Fix the marked boxes to update these results.", true);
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

const status = el("p", { id: "status", role: "status" });
const slider = el("input", { type: "range", id: "join-time", min: "0", step: "1" });
const sliderTime = el("output", { for: "join-time" });
const followButton = button("Back to the suggested time", () => {
  pickedTime = null;
  showChosenTime();
});
const rows = el("div", {});
const chartGrid = el("div", { class: "chart-grid" });
const tableBox = el("details", {}, el("summary", {}, "Show every time as a table"));

function setStatus(text: string, stale: boolean): void {
  status.textContent = text;
  document.body.classList.toggle("stale", stale);
}

function showResults(result: Estimate, forState = structuredClone(state)): void {
  estimate = result;
  shown = forState;
  const isSample = JSON.stringify(toCanteen(shown)) === JSON.stringify(toCanteen(sampleState()));
  byId("setup-note").replaceChildren(
    isSample ? "These results are for a made-up sample canteen. " : "These results are for the canteen you set up. ",
    el("a", { href: "#setup" }, isSample ? "Change it to match yours" : "Edit your canteen"),
  );
  setStatus(`From ${result.runs} simulated lunches.`, false);
  showAnswer();
  drawCharts();
  slider.max = String(result.times.length - 1);
  showChosenTime();
}

function showAnswer(): void {
  const answer = getAnswer(shown, estimate!);
  const sign = el("div", { class: "sign" });
  const counter = el("div", { class: "counter" });
  if (answer.fits) {
    const index = shown.stalls.findIndex((s) => s.id === answer.stallId);
    const name = shown.stalls[index]!.name;
    sign.append(plate(index + 1), el("p", { class: "sign-name" }, name));
    const fact = (label: string, value: string, className = "") =>
      el("div", { class: className }, el("dt", {}, label), el("dd", {}, value));
    counter.append(
      el(
        "dl",
        {},
        fact("Join the line at", formatTime(answer.joinAt), "queue-number"),
        fact("Expected wait", answer.wait),
        fact("Food in hand by", formatTime(answer.foodBy)),
      ),
      el("p", { class: "sentence" }, answer.reason),
      el("p", {}, answer.sooner),
      el("p", { class: "fine" }, "8 in 10 simulated lunches fell in this wait range. Food was ready by the time shown in 9 in 10."),
    );
  } else {
    sign.classList.add("closed");
    sign.append(el("p", { class: "sign-name" }, "Not enough time"));
    counter.append(
      el("p", { class: "sentence" }, answer.reason),
      el("p", {}, answer.changes.length > 1 ? "Any one of these would help:" : "What would help:"),
      el("ul", {}, ...answer.changes.map((c) => el("li", {}, c))),
    );
  }
  byId("answer").replaceChildren(sign, counter, status);
}

function maxWait(): number {
  return axisTicks(Math.max(4, ...estimate!.stalls.flatMap((s) => s.points.map((p) => p.wait.high)))).at(-1)!;
}

function drawCharts(): void {
  if (!estimate) return;
  // Draw at the real width, so text keeps its size on small screens.
  const columns = chartGrid.clientWidth >= 640 ? 2 : 1;
  const width = Math.floor((chartGrid.clientWidth - (columns - 1) * 32) / columns);
  charts = shown.stalls.map((_, i) => stallChart(shown, estimate!, i, maxWait(), width, pick));
  chartGrid.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
  chartGrid.replaceChildren(...charts.map((c) => c.node));
  tableBox.querySelector(".table-scroll")?.remove();
  tableBox.append(waitTable(shown, estimate));
}

function pick(time: number): void {
  pickedTime = time;
  showChosenTime();
}

/** Update everything that depends on the time being compared. */
function showChosenTime(): void {
  if (!estimate) return;
  const answer = getAnswer(shown, estimate);
  const suggested = answer.fits ? answer.joinAt : breakWindow(shown).earliest;
  const time = pointAt(estimate.stalls[0]!, pickedTime ?? suggested).time;
  slider.value = String(estimate.times.indexOf(time));
  slider.setAttribute("aria-valuetext", formatTime(time));
  sliderTime.textContent = formatTime(time);
  followButton.hidden = time === suggested;
  rows.replaceChildren(compareRows(shown, estimate, time, maxWait()));
  charts.forEach((c) => c.mark(time));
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

byId("setup-note").addEventListener("click", (e) => {
  if (e.target instanceof HTMLAnchorElement) openSection("stalls");
});
slider.addEventListener("input", () => pick(estimate!.times[Number(slider.value)]!));
byId("planner").addEventListener("submit", (e) => e.preventDefault());
byId("answer").append(status);
byId("compare").append(
  el("div", { class: "slider-row" }, el("label", { for: "join-time" }, "If you join at"), sliderTime, slider, followButton),
  rows,
);
byId("charts").append(
  el(
    "ul",
    { class: "legend" },
    el("li", {}, el("span", { class: "key-line" }), "Typical wait"),
    el("li", {}, el("span", { class: "key-band" }), "8 in 10 simulated lunches"),
    el("li", {}, el("span", { class: "key-chosen" }), "The time you are comparing"),
  ),
  el("p", { class: "intro" }, "Minutes in line, by the time you join. Select a point on any chart to compare stalls at that time."),
  chartGrid,
  tableBox,
  el("p", {}, "Why do the lines spike? ", el("a", { href: "./play.html" }, "Watch the rush happen, and try to fix it")),
);
renderTrust(validation as ValidationResults);
drawForms();

// A shared link is read once, then removed so later edits don't disagree with the address.
if (location.hash.startsWith("#setup=")) history.replaceState(null, "", location.pathname + location.search);
save();
showErrors(validate(state));
setStatus("Working it out…", true);
simulate();

let lastWidth = 0;
new ResizeObserver(() => {
  if (chartGrid.clientWidth === lastWidth) return;
  lastWidth = chartGrid.clientWidth;
  drawCharts();
  showChosenTime();
}).observe(chartGrid);
