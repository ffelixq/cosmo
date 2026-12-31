/**
 * Draws the canteen at any moment. Everyone's place depends only on the time, so
 * playing, rewinding and dragging the clock all use the same code.
 */
import { dishPicture, stallColour } from "../web/stallLook";
import { NO_TIME_MINUTES, type Canteen, type Day, type Visit } from "../engine";

export interface View {
  time: number;
  selected: number | null;
  /** People to light up while rewinding. */
  chain: Set<number>;
}

interface Fonts { display: string; body: string }
interface Spot { x: number; y: number }
type Status = "fine" | "rushed" | "none";

const INK = "#17130c";
const PAINT = { fine: "#ffffff", rushed: "#ffd400", none: INK };
/** People who were in the line first, while rewinding. */
const LIT = "#ff3b1f";
const COUNTER = 104;
const GAP = 11.5;
const PER_ROW = 6;
const TABLE = { across: 60, down: 42 };
const SEATS = 6;

/** How this person is doing if they got their food at `time` (or when they really did). */
export function statusAt(visit: Visit, time: number): Status {
  const { person } = visit;
  if (person.backBy === null) return "fine";
  const left = person.backBy - person.walkBack - Math.min(time, visit.foodAt);
  if (left >= person.eatMinutes) return "fine";
  return left < NO_TIME_MINUTES ? "none" : "rushed";
}

/** When they get up from the table. */
function leavesTable({ person, foodAt }: Visit): number {
  const full = foodAt + person.eatMinutes;
  return person.backBy === null ? full : Math.max(foodAt, Math.min(full, person.backBy - person.walkBack));
}

/** When each person reaches the line for each step. null = skips it. */
function stageArrivals(visit: Visit): (number | null)[] {
  let at = visit.person.joinsAt;
  return visit.stages.map((stage, s) => {
    if (!stage) return null;
    const arrived = at;
    at = stage.servedAt + (visit.person.serviceMinutes[visit.stallIndex]![s] ?? 0);
    return arrived;
  });
}

export class Scene {
  private context: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private shown = new Map<number, Spot>();
  private arrivals: (number | null)[][] = [];
  /** For each stall and step, visits in the order they joined. */
  private queues: { stall: number; stage: number; visits: Visit[] }[] = [];
  private seats: number[] = [];
  private tableSpots: Spot[] = [];
  private day!: Day;
  private canteen!: Canteen;
  private names = "";
  private dishes: HTMLImageElement[] = [];

  constructor(private canvas: HTMLCanvasElement, private redraw: () => void) {
    this.context = canvas.getContext("2d")!;
  }

  load(canteen: Canteen, day: Day): void {
    this.canteen = canteen;
    this.day = day;
    if (this.dishes.length !== canteen.stalls.length || this.names !== canteen.stalls.map((s) => s.name).join()) {
      this.names = canteen.stalls.map((s) => s.name).join();
      this.dishes = canteen.stalls.map((s) => dishPicture(s.name));
      for (const dish of this.dishes) dish.addEventListener("load", () => this.redraw());
    }
    this.shown.clear();
    this.arrivals = day.visits.map(stageArrivals);
    this.queues = canteen.stalls.flatMap((s, stall) =>
      s.stages.map((_, stage) => ({
        stall,
        stage,
        visits: day.visits
          .filter((v) => v.stallIndex === stall && v.stages[stage])
          .sort((a, b) => this.arrivals[a.person.id]![stage]! - this.arrivals[b.person.id]![stage]! || a.person.id - b.person.id),
      })),
    );
    // Give each person the first free seat when they get their food.
    const freeFrom: number[] = [];
    for (const v of [...day.visits].sort((a, b) => a.foodAt - b.foodAt)) {
      let seat = freeFrom.findIndex((t) => t <= v.foodAt);
      if (seat === -1) seat = freeFrom.length;
      freeFrom[seat] = leavesTable(v);
      this.seats[v.person.id] = seat;
    }
  }

  resize(): void {
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    const scale = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = this.width * scale;
    this.canvas.height = this.height * scale;
    this.context.setTransform(scale, 0, 0, scale, 0, 0);
    this.tableSpots = this.tables();
    this.shown.clear();
  }

  // ---------- Where things are ----------

  private stallX(stall: number): number {
    return ((stall + 0.5) * this.width) / this.canteen.stalls.length;
  }

  private stageX(stall: number, stage: number): number {
    const stages = this.canteen.stalls[stall]!.stages.length;
    const room = this.width / this.canteen.stalls.length;
    return this.stallX(stall) + (stage - (stages - 1) / 2) * (room / Math.max(2, stages));
  }

  private door(classIndex: number | null): Spot {
    const doors = this.canteen.classes.length + 1;
    const n = classIndex ?? this.canteen.classes.length;
    return { x: ((n + 0.5) * this.width) / doors, y: this.height - 34 };
  }

  private inLine(stall: number, stage: number, place: number): Spot {
    const row = Math.floor(place / PER_ROW);
    const along = place % PER_ROW;
    const column = row % 2 === 0 ? along : PER_ROW - 1 - along;
    // A very long line would run into the tables, so its last rows overlap.
    const y = Math.min(COUNTER + 34 + row * GAP, this.height * 0.6);
    return { x: this.stageX(stall, stage) + (column - (PER_ROW - 1) / 2) * GAP, y };
  }

  /** The middle of every table, nearest the centre of the room first. */
  private tables(): Spot[] {
    const columns = Math.max(3, Math.floor((this.width - 16) / TABLE.across));
    const top = this.height * 0.63;
    const rows = Math.max(1, Math.floor((this.height - 48 - top) / TABLE.down));
    const middle = { x: this.width / 2, y: top + (rows * TABLE.down) / 2 };
    return Array.from({ length: columns * rows }, (_, i) => ({
      x: middle.x + ((i % columns) - (columns - 1) / 2) * TABLE.across,
      y: top + (Math.floor(i / columns) + 0.5) * TABLE.down,
    })).sort((a, b) => Math.hypot(a.x - middle.x, a.y - middle.y) - Math.hypot(b.x - middle.x, b.y - middle.y));
  }

  /** Three seats on each long side of a table. */
  private seat(personId: number): Spot {
    const n = this.seats[personId]! % (this.tableSpots.length * SEATS);
    const table = this.tableSpots[Math.floor(n / SEATS)]!;
    const place = n % SEATS;
    return { x: table.x + ((place % 3) - 1) * 14, y: table.y + (place < 3 ? -11 : 11) };
  }

  /** Everyone in the picture at this moment. */
  places(time: number): Map<number, Spot> {
    const spots = new Map<number, Spot>();
    for (const { stall, stage, visits } of this.queues) {
      let place = 0;
      const serving: Visit[] = [];
      for (const v of visits) {
        const arrived = this.arrivals[v.person.id]![stage]!;
        if (arrived > time) break;
        const { servedAt } = v.stages[stage]!;
        if (servedAt > time) spots.set(v.person.id, this.inLine(stall, stage, place++));
        else if (time < servedAt + (v.person.serviceMinutes[stall]![stage] ?? 0)) serving.push(v);
      }
      serving.forEach((v, i) =>
        spots.set(v.person.id, { x: this.stageX(stall, stage) + (i - (serving.length - 1) / 2) * 16, y: COUNTER + 13 }),
      );
      // People walking over head for the back of the line as it is now.
      for (const v of visits) {
        const { person } = v;
        if (stage !== v.stages.findIndex((s) => s)) continue;
        if (time < person.leavesAt || time >= person.joinsAt) continue;
        spots.set(person.id, between(this.door(person.classIndex), this.inLine(stall, stage, place), (time - person.leavesAt) / (person.joinsAt - person.leavesAt)));
      }
    }
    for (const v of this.day.visits) {
      if (time < v.foodAt) continue;
      const up = leavesTable(v);
      const walk = v.person.walkBack || 2;
      if (time < up) spots.set(v.person.id, this.seat(v.person.id));
      else if (time < up + walk) {
        const from = up > v.foodAt ? this.seat(v.person.id) : { x: this.stallX(v.stallIndex), y: COUNTER + 13 };
        spots.set(v.person.id, between(from, this.door(v.person.classIndex), (time - up) / walk));
      }
    }
    return spots;
  }

  /** The person nearest to a click, if there is one close by. */
  personAt(x: number, y: number): number | null {
    let best: number | null = null;
    let distance = 18;
    for (const [id, spot] of this.shown) {
      const d = Math.hypot(spot.x - x, spot.y - y);
      if (d < distance) [best, distance] = [id, d];
    }
    return best;
  }

  // ---------- Drawing ----------

  /** `glide` moves people smoothly between places instead of jumping. */
  draw(view: View, glide: boolean): void {
    const c = this.context;
    const style = getComputedStyle(this.canvas);
    const fonts = { display: style.getPropertyValue("--display-font"), body: style.getPropertyValue("--body-font") };
    c.clearRect(0, 0, this.width, this.height);
    this.drawRoom(fonts, view.time);

    const targets = this.places(view.time);
    for (const id of this.shown.keys()) if (!targets.has(id)) this.shown.delete(id);
    const rewinding = view.chain.size > 0;

    const ordered = [...targets].sort(([a], [b]) => this.rank(a, view) - this.rank(b, view));
    for (const [id, target] of ordered) {
      const old = this.shown.get(id);
      const spot = old && glide ? between(old, target, 0.3) : target;
      this.shown.set(id, spot);
      const visit = this.day.visits[id]!;
      const status = statusAt(visit, view.time);
      const chosen = id === view.selected;
      const lit = view.chain.has(id);
      c.globalAlpha = rewinding && !lit && !chosen ? 0.22 : visit.person.classIndex === null && !chosen && !lit ? 0.5 : 1;
      c.fillStyle = lit ? LIT : PAINT[status];
      const size = chosen || visit.person.character ? 6.5 : 4.5;
      c.beginPath();
      c.arc(spot.x, spot.y, size, 0, 7);
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = status === "rushed" ? 2 : 1.25;
      c.stroke();
      if (chosen) {
        c.lineWidth = 3;
        c.beginPath();
        c.arc(spot.x, spot.y, 11, 0, 7);
        c.stroke();
      }
    }
    // Names go on top of everyone. The chosen person's comes first, so it gets the best place.
    const taken: { left: number; right: number; y: number }[] = [];
    for (const [id] of ordered.reverse()) {
      const { person } = this.day.visits[id]!;
      if (id !== view.selected && !person.character) continue;
      c.globalAlpha = rewinding && id !== view.selected && !view.chain.has(id) ? 0.35 : 1;
      this.label(person.character?.name ?? "This student", this.shown.get(id)!, fonts, taken);
    }
    c.globalAlpha = 1;
  }

  private rank(id: number, view: View): number {
    if (id === view.selected) return 3;
    if (this.day.visits[id]!.person.character) return 2;
    return view.chain.has(id) ? 1 : 0;
  }

  /** A name tag beside someone, moved down if another tag is already there. */
  private label(text: string, { x, y }: Spot, fonts: Fonts, taken: { left: number; right: number; y: number }[]): void {
    const c = this.context;
    c.font = `700 13px ${fonts.body}`;
    const wide = c.measureText(text).width + 10;
    const left = Math.max(2, Math.min(this.width - wide - 2, x + 12));
    while (taken.some((t) => Math.abs(t.y - y) < 20 && t.left < left + wide && left < t.right)) y += 5;
    taken.push({ left, right: left + wide, y });
    c.fillStyle = INK;
    c.beginPath();
    c.roundRect(left, y - 10, wide, 20, 7);
    c.fill();
    c.fillStyle = "#ffffff";
    c.textAlign = "left";
    c.fillText(text, left + 5, y + 4);
  }

  private box(x: number, y: number, wide: number, high: number, radius: number, fill: string): void {
    const c = this.context;
    c.beginPath();
    c.roundRect(x, y, wide, high, radius);
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 2.5;
    c.stroke();
  }

  private drawRoom(fonts: Fonts, time: number): void {
    const c = this.context;
    const room = this.width / this.canteen.stalls.length;
    c.textAlign = "center";
    this.canteen.stalls.forEach((stall, i) => {
      const left = i * room + 3;
      const wide = room - 6;
      this.box(left, 2, wide, COUNTER - 2, 14, stallColour(i));
      const dish = this.dishes[i];
      const high = Math.min(56, (wide - 12) * 0.675);
      if (dish?.complete) c.drawImage(dish, left + wide / 2 - high / 1.35, 28, high / 0.675, high);
      c.fillStyle = INK;
      let size = 19;
      do c.font = `400 ${size}px ${fonts.display}`;
      while (c.measureText(stall.name).width > wide - 8 && --size >= 10);
      c.fillText(fit(c, stall.name, wide - 8), left + wide / 2, 22);
      // One mark on the counter for each person working.
      stall.stages.forEach((stage, s) => {
        for (let n = 0; n < stage.staff; n++) {
          c.beginPath();
          c.arc(this.stageX(i, s) + (n - (stage.staff - 1) / 2) * 16, COUNTER - 9, 4.5, 0, 7);
          c.fill();
        }
      });
    });
    for (const table of this.tableSpots) this.box(table.x - 22, table.y - 5, 44, 10, 5, "#ffffff");
    const doors = this.canteen.classes.length + 1;
    const wide = this.width / doors;
    [...this.canteen.classes.map((g) => ({ name: g.name, endsAt: g.endsAt })), { name: "Others", endsAt: -1 }].forEach((d, i) => {
      const open = d.endsAt <= time;
      this.box(i * wide + 3, this.height - 28, wide - 6, 26, 9, open ? "#ffffff" : INK);
      c.fillStyle = open ? INK : "#ffffff";
      c.font = `700 ${wide < 90 ? 12 : 14}px ${fonts.body}`;
      c.fillText(fit(c, open || wide < 130 ? d.name : `${d.name} (in class)`, wide - 10), (i + 0.5) * wide, this.height - 10);
    });
  }
}

function between(a: Spot, b: Spot, share: number): Spot {
  const s = Math.max(0, Math.min(1, share));
  return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s };
}

/** Shorten text that is too wide, ending in "…". */
function fit(c: CanvasRenderingContext2D, text: string, width: number): string {
  if (c.measureText(text).width <= width) return text;
  let short = text;
  while (short.length > 1 && c.measureText(`${short}…`).width > width) short = short.slice(0, -1);
  return `${short.trimEnd()}…`;
}
