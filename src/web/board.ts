/** The menu board: one bright row per stall, shortest wait on top. */
import type { Estimate, WaitPoint } from "../engine";
import { pointAt } from "./answer";
import { el } from "./dom";
import { dishPicture, stallColour } from "./stallLook";
import type { FormState } from "./state";

export interface BoardRow {
  id: string;
  wait: number;
}

/**
 * Shortest wait first, comparing the whole minutes people see. Stalls with the same
 * number keep their places, so rows don't jump about while the time is dragged.
 */
export function sortRows(rows: BoardRow[], order: string[]): string[] {
  return [...rows]
    .sort((a, b) => Math.round(a.wait) - Math.round(b.wait) || order.indexOf(a.id) - order.indexOf(b.id))
    .map((r) => r.id);
}

/** The typical wait over all stalls, for each time. The hills on the time slider. */
export function busyness(estimate: Estimate): number[] {
  return estimate.times.map((_, i) => estimate.stalls.reduce((sum, s) => sum + s.points[i]!.wait.median, 0) / estimate.stalls.length);
}

export function peopleWords(point: WaitPoint): string {
  const people = Math.round(point.peopleAhead.median);
  if (people === 0) return "No line";
  return people === 1 ? "1 person there" : `${people} people there`;
}

interface Row {
  node: HTMLLIElement;
  number: HTMLElement;
  people: HTMLElement;
  tag: HTMLElement;
}

export class Board {
  private rows = new Map<string, Row>();
  private order: string[] = [];

  constructor(private list: HTMLElement, private onOpen: (stallId: string) => void) {}

  /** Draw the rows. Waits stay blank until `show` is called. */
  build(state: FormState): void {
    this.order = state.stalls.map((s) => s.id);
    this.rows.clear();
    state.stalls.forEach((stall, i) => {
      const number = el("b", {}, "–");
      const people = el("span", { class: "people" }, "Working it out…");
      const tag = el("span", { class: "tag" });
      tag.hidden = true;
      const open = el(
        "button",
        { type: "button", class: "stall" },
        dishPicture(stall.name),
        el("span", { class: "stall-words" }, el("span", { class: "stall-name" }, stall.name), people, tag),
        el("span", { class: "minutes" }, number, "min"),
      );
      open.addEventListener("click", () => this.onOpen(stall.id));
      const node = el("li", {}, open);
      node.style.background = stallColour(i);
      this.rows.set(stall.id, { node, number, people, tag });
    });
    this.list.replaceChildren(...[...this.rows.values()].map((r) => r.node));
  }

  /** `pickId` is the stall we suggest at this time, if we are showing a suggestion. */
  show(estimate: Estimate, time: number, pickId: string | null): void {
    const points = estimate.stalls.map((s) => ({ id: s.stallId, point: pointAt(s, time) }));
    let next = sortRows(points.map(({ id, point }) => ({ id, wait: point.wait.median })), this.order);
    if (pickId !== null) next = [pickId, ...next.filter((id) => id !== pickId)];
    for (const { id, point } of points) {
      const row = this.rows.get(id);
      if (!row) continue;
      const minutes = Math.round(point.wait.median);
      row.number.textContent = String(minutes);
      row.people.textContent = peopleWords(point);
      const words = id === pickId ? "Your best pick" : id === next[0] && minutes > 0 && pickId === null ? "Shortest wait" : "";
      row.tag.textContent = words;
      row.tag.hidden = words === "";
    }
    if (next.join() !== this.order.join()) this.move(next);
  }

  /** Slide the rows to their new places. */
  private move(next: string[]): void {
    const nodes = next.map((id) => this.rows.get(id)!.node);
    const focused = document.activeElement;
    const before = nodes.map((n) => n.getBoundingClientRect());
    this.list.append(...nodes);
    if (focused instanceof HTMLElement && this.list.contains(focused)) focused.focus({ preventScroll: true });
    this.order = next;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    nodes.forEach((node, i) => {
      for (const running of node.getAnimations()) running.cancel();
      const after = node.getBoundingClientRect();
      const [x, y] = [before[i]!.x - after.x, before[i]!.y - after.y];
      if (x || y) node.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.3,.9,.3,1)" });
    });
  }
}
