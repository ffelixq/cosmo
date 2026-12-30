import type { Range } from "../engine";

/** 750 -> "12:30 pm". The space is a non-breaking one, so a time never splits over two lines. */
export function formatTime(minutes: number): string {
  const whole = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const hour = Math.floor(whole / 60);
  const minute = String(whole % 60).padStart(2, "0");
  return `${hour % 12 || 12}:${minute}\u00a0${hour < 12 ? "am" : "pm"}`;
}

/** 750 -> "12:30", the format <input type="time"> uses (24-hour). */
export function toTimeInput(minutes: number): string {
  if (!Number.isFinite(minutes)) return "";
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** "12:30" -> 750. Anything unreadable becomes NaN, which validation then reports. */
export function fromTimeInput(text: string): number {
  const match = /^(\d{2}):(\d{2})/.exec(text);
  if (!match) return NaN;
  const [hour, minute] = [Number(match[1]), Number(match[2])];
  return hour < 24 && minute < 60 ? hour * 60 + minute : NaN;
}

/** Low is rounded down and high is rounded up, so the words never promise more than the simulation. */
export function formatWait({ low, high }: Pick<Range, "low" | "high">): string {
  if (high < 1) return "under 1 min";
  const from = Math.floor(low);
  const to = Math.ceil(high);
  if (from === 0) return `up to ${to} min`;
  return from === to ? `${to} min` : `${from} to ${to} min`;
}

export function formatPeople({ low, high }: Pick<Range, "low" | "high">): string {
  const from = Math.floor(low);
  const to = Math.ceil(high);
  if (to === 0) return "no one ahead";
  if (from === to) return `${to} ahead`;
  return from === 0 ? `up to ${to} ahead` : `${from} to ${to} ahead`;
}

/** One value for table cells and tooltips. */
export function formatMinutes(value: number): string {
  return value < 0.5 ? "under 1 min" : `${Math.round(value)} min`;
}
