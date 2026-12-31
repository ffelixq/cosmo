/** Turns an estimate into the words of the suggestion. No page code, so it can be tested. */
import { findBestTime, type Estimate, type StallEstimate, type WaitPoint } from "../engine";
import { formatTime, formatWait } from "./format";
import { breakWindow, type FormState } from "./state";

export type Answer =
  | { fits: true; stallId: string; joinAt: number; wait: string; foodBy: number; reason: string; sooner: string }
  | { fits: false; reason: string; changes: string[] };

/** Times are shown to the minute. Round up, so we never promise food too early. */
const roundUp = (minutes: number) => Math.ceil(minutes - 1e-9);

export function pointAt(stall: StallEstimate, time: number): WaitPoint {
  return stall.points.reduce((best, p) => (Math.abs(p.time - time) < Math.abs(best.time - time) ? p : best));
}

/** The stall and time that puts food in your hand first, even on a slow day. */
function quickestFood(stalls: StallEstimate[], earliest: number) {
  return stalls
    .flatMap((s) =>
      s.points
        .filter((p) => p.time >= earliest)
        .map((p) => ({ stallId: s.stallId, joinAt: p.time, wait: p.wait, foodBy: p.time + p.total.high })),
    )
    .reduce((first, option) => (option.foodBy < first.foodBy ? option : first));
}

export function getAnswer(state: FormState, estimate: Estimate): Answer {
  const { earliest, mustFinishBy } = breakWindow(state);
  const options = { earliest, mustFinishBy, eatMinutes: state.eatMinutes };
  const stallIds = state.stallId === "any" ? undefined : [state.stallId];
  const nameOf = (id: string) => state.stalls.find((s) => s.id === id)!.name;

  const best = findBestTime(estimate, { ...options, stallIds });
  if (best) {
    const considered = estimate.stalls.filter((s) => !stallIds || stallIds.includes(s.stallId));
    const quickest = quickestFood(considered, earliest);
    const saves = roundUp(best.foodBy) - roundUp(quickest.foodBy);
    return {
      fits: true,
      stallId: best.stallId,
      joinAt: best.joinAt,
      wait: formatWait(best.wait),
      foodBy: roundUp(best.foodBy),
      reason: `This is the shortest wait that still gets you back by ${formatTime(state.backInClass)}, with ${state.eatMinutes} min to eat.`,
      sooner:
        saves < 1
          ? "It is also the quickest way to get food."
          : `Want to eat sooner? Join ${nameOf(quickest.stallId)} at ${formatTime(quickest.joinAt)}. Expect ${formatWait(quickest.wait)} in line and food by ${formatTime(roundUp(quickest.foodBy))}.`,
    };
  }

  if (mustFinishBy <= earliest) {
    return {
      fits: false,
      reason: "Walking there and back takes your whole break.",
      changes: ["Get back to class later, or shorten the walk."],
    };
  }

  // Nothing fits: find how close the quickest option gets.
  const considered = estimate.stalls.filter((s) => !stallIds || stallIds.includes(s.stallId));
  const late = roundUp(quickestFood(considered, earliest).foodBy + state.eatMinutes - mustFinishBy);
  const changes: string[] = [];
  const other = stallIds && findBestTime(estimate, options);
  if (other) changes.push(`Try ${nameOf(other.stallId)} at ${formatTime(other.joinAt)} instead. It fits.`);
  if (state.eatMinutes - late >= 5) changes.push(`Eat in ${state.eatMinutes - late} min instead of ${state.eatMinutes}.`);
  if (late <= 120) changes.push(`Get back to class at ${formatTime(state.backInClass + late)} or later.`);
  else changes.push("Check the student numbers, staff and serving times in your canteen setup.");
  return {
    fits: false,
    reason: `The quickest choice would still make you ${late <= 120 ? `about ${late} min` : "over 2 hours"} late.`,
    changes,
  };
}
