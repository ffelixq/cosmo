import { byId, el, field, input, select, toNumber } from "./dom";
import { fromTimeInput, toTimeInput } from "./format";
import type { FormState } from "./state";

/** The five questions about your own break. */
export function renderPlanner(state: FormState, onChange: () => void): void {
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    state[key] = value;
    onChange();
  };
  const stalls: [string, string][] = state.stalls.map((s, i) => [s.id, `${i + 1}. ${s.name}`]);
  byId("planner").replaceChildren(
    el("h2", {}, "Your break"),
    field("classEnds", "Your class ends", input("time", toTimeInput(state.classEnds)), (v) => set("classEnds", fromTimeInput(v))),
    field("backInClass", "Back in class by", input("time", toTimeInput(state.backInClass)), (v) => set("backInClass", fromTimeInput(v))),
    field("walkMinutes", "Walk each way (min)", input("number", state.walkMinutes, { min: "0", max: "30", inputmode: "numeric" }), (v) => set("walkMinutes", toNumber(v))),
    field("eatMinutes", "Time to eat (min)", input("number", state.eatMinutes, { min: "1", max: "90", inputmode: "numeric" }), (v) => set("eatMinutes", toNumber(v))),
    field("stallId", "Stall", select([["any", "Any stall"], ...stalls], state.stallId), (v) => set("stallId", v)),
  );
}
