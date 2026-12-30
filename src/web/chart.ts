/** One small chart per stall: the typical wait as a line, the usual range as a band. */
import type { Estimate, StallEstimate } from "../engine";
import { pointAt } from "./answer";
import { el, plate, svg } from "./dom";
import { formatMinutes, formatTime, formatWait } from "./format";
import type { FormState } from "./state";

const HEIGHT = 190;
const MARGIN = { top: 14, right: 12, bottom: 26, left: 34 };

/** Round axis numbers: 0 / 5 / 10, 0 / 20 / 40 and so on. */
export function axisTicks(max: number): number[] {
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((s) => max / s <= 4) ?? Math.ceil(max / 4);
  return Array.from({ length: Math.max(2, Math.ceil(max / step) + 1) }, (_, i) => i * step);
}

export interface ChartHandle {
  node: HTMLElement;
  /** Move the "your time" marker. */
  mark: (time: number) => void;
}

export function stallChart(
  state: FormState,
  estimate: Estimate,
  index: number,
  maxWait: number,
  width: number,
  onPick: (time: number) => void,
): ChartHandle {
  const stall = estimate.stalls[index]!;
  const name = state.stalls[index]!.name;
  const from = estimate.times[0]!;
  const to = estimate.times.at(-1)!;
  const ticks = axisTicks(maxWait);
  const top = ticks.at(-1)!;
  const x = (time: number) => MARGIN.left + ((time - from) / (to - from || 1)) * (width - MARGIN.left - MARGIN.right);
  const y = (minutes: number) => HEIGHT - MARGIN.bottom - (minutes / top) * (HEIGHT - MARGIN.top - MARGIN.bottom);

  const picture = svg("svg", { width, height: HEIGHT, role: "img", tabindex: 0, "aria-label": describe(name, stall) });
  for (const tick of ticks) {
    picture.append(
      svg("line", { class: tick === 0 ? "axis" : "grid", x1: MARGIN.left, x2: width - MARGIN.right, y1: y(tick), y2: y(tick) }),
      svg("text", { x: MARGIN.left - 8, y: y(tick) + 4, "text-anchor": "end" }, String(tick)),
    );
  }
  const labelEvery = (to - from) / 30 > 5 ? 60 : 30;
  for (let t = Math.ceil(from / labelEvery) * labelEvery; t <= to; t += labelEvery) {
    // Skip labels that would be cut off at the edges.
    if (x(t) < MARGIN.left || x(t) > width - 20) continue;
    picture.append(svg("text", { x: x(t), y: HEIGHT - 7, "text-anchor": "middle" }, formatTime(t).replace(/\s[ap]m/, "")));
  }

  const path = (value: (i: number) => number, points = stall.points) =>
    points.map((p, i) => `${x(p.time).toFixed(1)},${y(value(i)).toFixed(1)}`);
  const upper = path((i) => stall.points[i]!.wait.high);
  const lower = path((i) => stall.points[i]!.wait.low).reverse();
  picture.append(
    svg("polygon", { class: "band", points: [...upper, ...lower].join(" ") }),
    svg("polyline", { class: "median", points: path((i) => stall.points[i]!.wait.median).join(" ") }),
  );

  const marker = svg("line", { class: "chosen", y1: MARGIN.top - 8, y2: y(0) });
  const markerDot = svg("circle", { class: "chosen-dot", r: 5 });
  const hair = svg("line", { class: "hair", y1: MARGIN.top, y2: y(0), visibility: "hidden" });
  picture.append(marker, markerDot, hair);

  const tip = el("div", { class: "tip" });
  tip.hidden = true;
  const frame = el("div", { class: "frame" }, picture, tip);
  let shown = from;

  const show = (time: number) => {
    const point = pointAt(stall, time);
    shown = point.time;
    hair.setAttribute("x1", String(x(shown)));
    hair.setAttribute("x2", String(x(shown)));
    hair.setAttribute("visibility", "visible");
    tip.replaceChildren(
      el("strong", {}, formatWait(point.wait)),
      el("span", {}, `typically ${formatMinutes(point.wait.median)}`),
      el("span", {}, `if you join at ${formatTime(shown)}`),
    );
    tip.hidden = false;
    // Flip sides past the middle so the box stays inside the chart.
    const right = x(shown) > width / 2;
    tip.style.left = right ? "auto" : `${x(shown) + 10}px`;
    tip.style.right = right ? `${width - x(shown) + 10}px` : "auto";
  };
  const hide = () => {
    hair.setAttribute("visibility", "hidden");
    tip.hidden = true;
  };
  const timeUnder = (event: MouseEvent) => {
    const px = event.clientX - picture.getBoundingClientRect().left;
    return from + ((px - MARGIN.left) / (width - MARGIN.left - MARGIN.right)) * (to - from);
  };

  picture.addEventListener("pointermove", (e) => show(timeUnder(e)));
  picture.addEventListener("pointerleave", hide);
  picture.addEventListener("click", (e) => onPick(pointAt(stall, timeUnder(e)).time));
  picture.addEventListener("focus", () => show(Number(picture.dataset.chosen)));
  picture.addEventListener("blur", hide);
  picture.addEventListener("keydown", (e) => {
    const step = estimate.times.length > 1 ? estimate.times[1]! - from : 0;
    if (e.key === "ArrowLeft") show(shown - step);
    else if (e.key === "ArrowRight") show(shown + step);
    else if (e.key === "Enter") onPick(shown);
    else if (e.key === "Escape") hide();
    else return;
    e.preventDefault();
  });

  return {
    node: el("figure", {}, el("figcaption", {}, plate(index + 1), " ", name), frame),
    mark: (time) => {
      const point = pointAt(stall, time);
      picture.dataset.chosen = String(point.time);
      for (const key of ["x1", "x2"]) marker.setAttribute(key, String(x(point.time)));
      markerDot.setAttribute("cx", String(x(point.time)));
      markerDot.setAttribute("cy", String(y(point.wait.median)));
    },
  };
}

function describe(name: string, stall: StallEstimate): string {
  const worst = stall.points.reduce((a, b) => (b.wait.median > a.wait.median ? b : a));
  return `${name}: the longest typical wait is ${formatMinutes(worst.wait.median)}, at ${formatTime(worst.time)}. Use the left and right arrow keys to read other times.`;
}

export function waitTable(state: FormState, estimate: Estimate): HTMLElement {
  return el(
    "div",
    { class: "table-scroll", tabindex: "0", role: "region", "aria-label": "Waits by time" },
    el(
      "table",
      {},
      el("caption", {}, "Typical wait, with the usual range below it"),
      el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Join at"), ...state.stalls.map((s) => el("th", { scope: "col" }, s.name)))),
      el(
        "tbody",
        {},
        ...estimate.times.map((time, t) =>
          el(
            "tr",
            {},
            el("th", { scope: "row" }, formatTime(time)),
            ...estimate.stalls.map(({ points }) =>
              el("td", {}, formatMinutes(points[t]!.wait.median), el("small", {}, formatWait(points[t]!.wait))),
            ),
          ),
        ),
      ),
    ),
  );
}
