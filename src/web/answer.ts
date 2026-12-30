/** Turns an estimate into the words on the signboard. No page code, so it can be tested. */
import { findBestTime, type Estimate, type StallEstimate, type WaitPoint } from "../engine";
import { formatTime, formatWait } from "./format";
import { breakWindow, type FormState } from "./state";

export type Answer =
  | { fits: true; stallId: string; joinAt: number; wait: string; foodBy: number; sentence: string; compare: string }
  | { fits: false; reason: string; changes: string[] };

/** Times are shown to the minute. Round up, so we never promise food too early. */
const roundUp = (minutes: number) => Math.ceil(minutes - 1e-9);

export function pointAt(stall: StallEstimate, time: number): WaitPoint {
  return stall.points.reduce((best, p) => (Math.abs(p.time - time) < Math.abs(best.time - time) ? p : best));
}

export function getAnswer(state: FormState, estimate: Estimate): Answer {
  const { earliest, mustFinishBy } = breakWindow(state);
  const options = { earliest, mustFinishBy, eatMinutes: state.eatMinutes };
  const stallIds = state.stallId === "any" ? undefined : [state.stallId];
  const nameOf = (id: string) => state.stalls.find((s) => s.id === id)!.name;

  const best = findBestTime(estimate, { ...options, stallIds });
  if (best) {
    const stall = estimate.stalls.find((s) => s.stallId === best.stallId)!;
    const goingStraight = pointAt(stall, earliest);
    const wait = formatWait(best.wait);
    const foodBy = roundUp(best.foodBy);
    return {
      fits: true,
      stallId: best.stallId,
      joinAt: best.joinAt,
      wait,
      foodBy,
      sentence: `Join the ${nameOf(best.stallId)} line at ${formatTime(best.joinAt)}. Expect to wait ${wait}, with food in hand by ${formatTime(foodBy)}.`,
      compare:
        best.joinAt === earliest
          ? "That is as early as you can get there, so go straight after class."
          : `If you join the same line as soon as you arrive, at ${formatTime(earliest)}, expect ${formatWait(goingStraight.wait)} in line and food by ${formatTime(roundUp(earliest + goingStraight.total.high))}.`,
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
  const quickestFinish = (stalls: StallEstimate[]) =>
    Math.min(
      ...stalls.flatMap((s) =>
        s.points.filter((p) => p.time >= earliest).map((p) => p.time + p.total.high + state.eatMinutes),
      ),
    );
  const considered = estimate.stalls.filter((s) => !stallIds || stallIds.includes(s.stallId));
  const late = roundUp(quickestFinish(considered) - mustFinishBy);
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
