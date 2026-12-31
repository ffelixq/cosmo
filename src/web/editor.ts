import { button, byId, el, field, input, select, toNumber } from "./dom";
import { fromTimeInput, toTimeInput } from "./format";
import { stallColour } from "./stallLook";
import { LIMITS, newId, sampleState, type ClassForm, type FormState, type StallForm } from "./state";

interface Actions {
  /** A value changed. */
  changed: () => void;
  /** Rows were added or removed, so the forms need drawing again. */
  rebuilt: () => void;
  reset: () => void;
  copyLink: () => void;
}

/** Sections the person has open. Kept here because adding a row draws the forms again. */
const openSections = new Set<string>();

function section(id: string, title: string, summary: () => string, ...content: (Node | string)[]): HTMLElement {
  const now = el("span", { class: "section-now" }, summary());
  const node = el(
    "details",
    { class: "section", id: `section-${id}` },
    el("summary", {}, el("span", { class: "section-title" }, title), now),
    ...content,
  );
  node.open = openSections.has(id);
  node.addEventListener("toggle", () => {
    if (node.open) openSections.add(id);
    else openSections.delete(id);
    now.textContent = summary();
  });
  return node;
}

export function openSection(id: string): void {
  (byId(`section-${id}`) as HTMLDetailsElement).open = true;
}

/** An error message inside a closed section would be invisible. */
export function openSectionsWithErrors(): void {
  document.querySelectorAll<HTMLDetailsElement>("#editor details").forEach((node) => {
    if ([...node.querySelectorAll(".error")].some((e) => e.textContent)) node.open = true;
  });
}

export function renderEditor(state: FormState, actions: Actions): void {
  const number = <T>(row: T, id: string, key: keyof T & string, label: string, min: number, max: number, hint?: string) =>
    field(
      id ? `${id}.${key}` : key,
      label,
      input("number", String(row[key]), { min: String(min), max: String(max), step: "any", inputmode: "decimal" }),
      (v) => {
        (row[key] as number) = toNumber(v);
        actions.changed();
      },
      hint,
    );
  const text = (row: StallForm | ClassForm, label: string) =>
    field(`${row.id}.name`, label, input("text", row.name, { maxlength: "40" }), (v) => {
      row.name = v;
      actions.changed();
    });
  const clock = <T>(row: T, id: string, key: keyof T & string, label: string) =>
    field(id ? `${id}.${key}` : key, label, input("time", toTimeInput(row[key] as number)), (v) => {
      (row[key] as number) = fromTimeInput(v);
      actions.changed();
    });
  const remove = <T extends { id: string; name: string }>(list: T[], row: T, what: string) => {
    const node = button("Remove", () => {
      list.splice(list.indexOf(row), 1);
      if (state.stallId === row.id) state.stallId = "any";
      actions.rebuilt();
      byId(`add-${what}`).focus();
    });
    node.setAttribute("aria-label", `Remove ${row.name || what}`);
    return node;
  };

  const stallRow = (s: StallForm, i: number) => {
    const cashiers = number(s, s.id, "cashiers", "Cashiers", 1, 20);
    cashiers.hidden = s.cashiers === 0;
    const payment = field(
      `${s.id}.payment`,
      "Who takes payment",
      select([["same", "Person serving"], ["separate", "Separate cashier"]], s.cashiers === 0 ? "same" : "separate"),
      (v) => {
        s.cashiers = v === "same" ? 0 : 1;
        cashiers.hidden = s.cashiers === 0;
        cashiers.querySelector("input")!.value = "1";
        actions.changed();
      },
    );
    const removeButton = remove(state.stalls, s, "stall");
    removeButton.disabled = state.stalls.length === 1;
    const row = el(
      "fieldset",
      { class: "row stall-row" },
      el("legend", {}, `Stall ${i + 1}`),
      text(s, "Stall name"),
      number(s, s.id, "popularity", "Popularity", 0, 10),
      number(s, s.id, "staff", "Staff serving", 1, 20),
      number(s, s.id, "foodSeconds", "Serving (sec)", 5, 600),
      number(s, s.id, "paySeconds", "Paying (sec)", 0, 300),
      payment,
      cashiers,
      removeButton,
    );
    row.style.background = stallColour(i);
    return row;
  };

  const classRow = (c: ClassForm, i: number) =>
    el(
      "fieldset",
      { class: "row class-row" },
      el("legend", { class: "sr-only" }, `Class group ${i + 1}`),
      text(c, "Class group"),
      number(c, c.id, "students", "Students going to eat", 0, LIMITS.customers),
      clock(c, c.id, "endsAt", "Class ends"),
      number(c, c.id, "walkMinutes", "Walk (min)", 0, 30),
      remove(state.classes, c, "class"),
    );

  const addStall = button("Add a stall", () => {
    const id = newId(state);
    state.stalls.push({ ...sampleState().stalls[1]!, id, name: `Stall ${state.stalls.length + 1}` });
    actions.rebuilt();
    byId(`field-${id}.name`).focus();
  });
  addStall.id = "add-stall";
  addStall.disabled = state.stalls.length >= LIMITS.stalls;

  const addClass = button("Add a class group", () => {
    const id = newId(state);
    state.classes.push({ id, name: `Class group ${state.classes.length + 1}`, students: 40, endsAt: state.opens + 30, walkMinutes: 5 });
    actions.rebuilt();
    byId(`field-${id}.name`).focus();
  });
  addClass.id = "add-class";
  addClass.disabled = state.classes.length >= LIMITS.classes;

  byId("editor").replaceChildren(
    el(
      "p",
      { class: "intro" },
      "The sample canteen is made up. Replace it with what you can see at yours, and the board changes to match. Your changes save in this browser only.",
    ),
    section("stalls", "Stalls", () => state.stalls.map((s) => s.name).join(", "), el(
      "p",
      { class: "intro" },
      "A stall with popularity 4 attracts twice as many people as one with 2. For serving and paying, enter the most common time. Real times still vary around it, in the same proportions as a published study: 30 to 45 seconds around 40 for serving, 9 to 17 around 15 for paying.",
    ),
    ...state.stalls.map(stallRow),
    el("p", { class: "error", "data-error-for": "stalls", role: "alert" }),
    addStall),
    section("classes", "Classes that come to eat", () => `${state.classes.length} ${state.classes.length === 1 ? "class" : "classes"}, ${state.classes.reduce((n, c) => n + (c.students || 0), 0)} students`,
    el("p", { class: "intro" }, "Count only the students who go to the canteen. The walk is the most common time. Some arrive sooner and some take over twice as long."),
    ...state.classes.map(classRow),
    el("p", { class: "error", "data-error-for": "classes", role: "alert" }),
    addClass),
    section("others", "Lunch hours and everyone else", () => "Opening times, walk-ins and how much lines put people off",
    el(
      "div",
      { class: "row other-row" },
      clock(state, "", "opens", "Lunch starts"),
      clock(state, "", "closes", "Lunch ends"),
      number(state, "", "walkInsPerHour", "Walk-ins per hour", 0, 1000, "Staff, visitors and students with no class"),
      field(
        "queueTolerance",
        "Long lines put people off",
        select(toleranceOptions(state.queueTolerance), String(state.queueTolerance)),
        (v) => {
          state.queueTolerance = Number(v);
          actions.changed();
        },
        "How easily people switch to a shorter line",
      ),
    )),
    el(
      "div",
      { class: "actions" },
      button("Reset to sample", actions.reset),
      button("Copy link to this setup", actions.copyLink),
      el("span", { id: "copy-status", role: "status" }),
    ),
  );
}

function toleranceOptions(current: number): [string, string][] {
  const options: [string, string][] = [["2", "A lot"], ["5", "Somewhat"], ["15", "Hardly at all"]];
  // A shared link can hold a value that isn't on the list.
  if (!options.some(([v]) => v === String(current))) options.push([String(current), `Custom (${current})`]);
  return options;
}
