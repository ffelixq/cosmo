import type { ExpectedKind, ValidationCheck, ValidationResults, Verdict } from "../validation/types";
import { byId, el } from "./dom";

export const VERDICTS: Record<Verdict, { icon: string; words: string }> = {
  match: { icon: "✓", words: "Matches" },
  close: { icon: "≈", words: "Close" },
  differs: { icon: "✕", words: "Does not match" },
  "not-comparable": { icon: "?", words: "Can't compare" },
};

const KINDS: Record<ExpectedKind, string> = {
  formula: "Exact formula",
  "published simulation": "Paper's simulation",
  "observed-data replay": "Recorded times, worked out separately",
};

/** Keep small numbers readable without inventing precision. */
export function formatResult(value: number): string {
  if (value >= 100) return String(Math.round(value));
  return value.toFixed(value < 10 ? 2 : 1);
}

function badge(verdict: Verdict): HTMLElement {
  const { icon, words } = VERDICTS[verdict];
  return el("span", { class: `badge ${verdict}` }, el("span", { "aria-hidden": "true" }, icon), words);
}

function checkItem(check: ValidationCheck): HTMLElement {
  const source = check.sourceUrl ? el("a", { href: check.sourceUrl }, check.source) : check.source;
  const rows = check.rows.map((row) => {
    const ours = el("td", {}, formatResult(row.ours));
    if (row.ciLow !== undefined && row.ciHigh !== undefined) {
      ours.append(el("small", {}, `${formatResult(row.ciLow)} to ${formatResult(row.ciHigh)}`));
    }
    const label = el("th", { scope: "row" }, row.label);
    if (row.note) label.append(el("small", {}, row.note));
    // Shown as published, so a rounded "9" does not turn into "9.00".
    const expected = el("td", {}, String(Number(row.expected.toPrecision(4))), el("small", {}, KINDS[row.expectedKind]));
    return el("tr", {}, label, ours, expected, el("td", {}, badge(row.verdict)));
  });
  const head = ["Case", `Cosmo (${check.unit})`, `Compared with (${check.unit})`, "Result"];
  return el(
    "li",
    {},
    badge(check.verdict),
    el(
      "div",
      {},
      el("h3", {}, check.title),
      el("p", {}, check.summary),
      el(
        "details",
        {},
        el("summary", {}, "See the numbers"),
        el("p", {}, "Source: ", source),
        el(
          "div",
          { class: "table-scroll", tabindex: "0", role: "region", "aria-label": `Numbers for ${check.title}` },
          el("table", {}, el("thead", {}, el("tr", {}, ...head.map((h) => el("th", { scope: "col" }, h)))), el("tbody", {}, ...rows)),
        ),
      ),
    ),
  );
}

export function renderTrust({ checks, generatedWith }: ValidationResults): void {
  const count = (v: Verdict) => checks.filter((c) => c.verdict === v).length;
  const { matchWithinPercent, closeWithinPercent } = generatedWith;
  const explanation = `They test the queue maths against formulas and published studies. A match is within ${matchWithinPercent}%, or within the study's own rounding. Close is within ${closeWithinPercent}%. Each check takes the worst result among its cases.`;
  byId("trust").replaceChildren(
    el(
      "p",
      { class: "lead" },
      "The queue maths agrees with the textbook formulas. We can't say how close it is to a real canteen, because we have no measured waits to compare with.",
    ),
    el(
      "p",
      { class: "intro" },
      `We ran ${checks.length} checks on the queue engine. ${count("match")} match, ${count("close")} are close, ${count("differs")} do not match and ${count("not-comparable")} can't be compared fairly.`,
    ),
    el(
      "details",
      { class: "all-checks" },
      el("summary", {}, `See all ${checks.length} checks`),
      el("p", { class: "intro" }, explanation),
      el("ul", { class: "checks" }, ...checks.map(checkItem)),
    ),
    el("h3", {}, "What the numbers leave out"),
    el(
      "ul",
      { class: "limits" },
      el("li", {}, "The sample canteen is made up. This is not a prediction for any real school."),
      el(
        "li",
        {},
        "The sample serving and paying times come from ",
        el("a", { href: "https://doi.org/10.21121/eab.20250207" }, "Usluer (2025)"),
        ", a study of a university dining hall. Its card machine time stands in for paying.",
      ),
      el("li", {}, "The range covers random variation from day to day. It does not cover wrong inputs. If your student numbers are off, the range will be off too."),
      el("li", {}, "How people choose a stall, and how long they walk, are our assumptions."),
    ),
  );
}
