import type { Estimate } from "../engine";
import { pointAt } from "./answer";
import { el, plate } from "./dom";
import { formatPeople, formatWait } from "./format";
import type { FormState } from "./state";

/** One row per stall: a bar from the low to the high wait, and the same thing in words. */
export function compareRows(state: FormState, estimate: Estimate, time: number, maxWait: number): HTMLElement {
  const percent = (minutes: number) => `${Math.min(100, (minutes / maxWait) * 100)}%`;
  return el(
    "ul",
    { class: "compare-rows" },
    ...estimate.stalls.map((stall, i) => {
      const point = pointAt(stall, time);
      const bar = el("span", { class: "bar" });
      bar.style.left = percent(point.wait.low);
      bar.style.right = `calc(100% - ${percent(point.wait.high)})`;
      const dot = el("span", { class: "dot" });
      dot.style.left = percent(point.wait.median);
      return el(
        "li",
        {},
        el("span", { class: "stall-name" }, plate(i + 1), " ", state.stalls[i]!.name),
        el("span", { class: "track", "aria-hidden": "true" }, bar, dot),
        el("span", { class: "wait" }, formatWait(point.wait)),
        el("span", { class: "people" }, formatPeople(point.peopleAhead)),
      );
    }),
  );
}
