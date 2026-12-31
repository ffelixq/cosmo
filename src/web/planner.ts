import { byId, field, input, select, toNumber } from "./dom";
import { fromTimeInput, toTimeInput } from "./format";
import type { FormState } from "./state";

/** The questions about your own break. */
export function renderPlanner(state: FormState, onChange: () => void): void {
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    state[key] = value;
    onChange();
  };
  const stalls: [string, string][] = state.stalls.map((s) => [s.id, s.name]);
  byId("planner").replaceChildren(
    field("classEnds", "My class ends at", input("time", toTimeInput(state.classEnds)), (v) => set("classEnds", fromTimeInput(v))),
    field("backInClass", "I must be back by", input("time", toTimeInput(state.backInClass)), (v) => set("backInClass", fromTimeInput(v))),
    field("walkMinutes", "Walk to the canteen (min)", input("number", state.walkMinutes, { min: "0", max: "30", inputmode: "numeric" }), (v) => set("walkMinutes", toNumber(v))),
    field("eatMinutes", "Time I need to eat (min)", input("number", state.eatMinutes, { min: "1", max: "90", inputmode: "numeric" }), (v) => set("eatMinutes", toNumber(v))),
    field("stallId", "I feel like", select([["any", "Anything"], ...stalls], state.stallId), (v) => set("stallId", v)),
  );
}
