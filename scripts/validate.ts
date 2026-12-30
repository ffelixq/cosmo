/** Run with `npm run validate`. Prints every check and rewrites the two result files. */
import { mkdirSync, writeFileSync } from "node:fs";
import { runValidation } from "../src/validation/checks";
import type { ExpectedKind, ValidationCheck, ValidationResults, ValidationRow, Verdict } from "../src/validation/types";

const VERDICT_WORDS: Record<Verdict, string> = {
  match: "Match",
  close: "Close",
  differs: "Differs",
  "not-comparable": "Not comparable",
};
const KIND_WORDS: Record<ExpectedKind, string> = {
  formula: "Exact formula",
  "published simulation": "Paper's simulation",
  "observed-data replay": "Separate calculation",
};

const number = (x: number) => x.toFixed(Math.abs(x) >= 100 ? 0 : 2);

/** Show a paper's figure exactly as printed, so we don't suggest extra precision. */
const expected = (r: ValidationRow) =>
  r.expectedKind === "published simulation" ? String(r.expected) : number(r.expected);

function range(r: ValidationRow): string {
  return r.ciLow === undefined || r.ciHigh === undefined ? "not random" : `${number(r.ciLow)} to ${number(r.ciHigh)}`;
}

function checkSection(c: ValidationCheck): string {
  const kind = KIND_WORDS[c.rows[0]!.expectedKind];
  const hasNotes = c.rows.some((r) => r.note);
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  const header = ["Case", `Ours (${c.unit})`, "95% range", kind, "Verdict", ...(hasNotes ? ["Note"] : [])];
  return [
    `### ${c.title}`,
    "",
    `Verdict: **${VERDICT_WORDS[c.verdict]}**. ${c.summary}`,
    "",
    line(header),
    line(header.map(() => "---")),
    ...c.rows.map((r) =>
      line([
        r.label,
        number(r.ours),
        range(r),
        expected(r),
        VERDICT_WORDS[r.verdict],
        ...(hasNotes ? [r.note ?? ""] : []),
      ]),
    ),
    "",
    `Source: ${c.sourceUrl ? `[${c.source}](${c.sourceUrl})` : c.source}`,
    "",
  ].join("\n");
}

function document({ generatedWith: g, checks }: ValidationResults): string {
  const count = (v: Verdict) => checks.filter((c) => c.verdict === v).length;
  return `# How we checked the simulation

This page is written by \`npm run validate\`. Do not edit it by hand.

## The short version

We ran our engine on ${checks.length} checks where the answer is published or can be worked out another way.
${count("match")} match, ${count("close")} close, ${count("differs")} differ, and ${count("not-comparable")} can't be compared fairly.
We did not adjust anything to get closer to a published number.

## What this proves, and what it does not

- It shows whether the queue logic is correct. The textbook formulas have exact answers, so a bug would show up there.
- It does **not** show that our estimates are right for a real canteen. We have no measured waits from one.
- The published waits below come from other people's simulations. They are not measured waits. Agreeing with them only means two models agree.
- To test real accuracy, someone would need to time real queues and compare them with our estimates.

## How the verdicts work

The program decides each verdict with these rules. A check gets the verdict of its worst row.

- **Match**: within ${g.matchWithinPercent}% of the expected number. A paper's whole-second figures also match if we are within half a second, because of rounding.
- **Close**: within ${g.closeWithinPercent}%.
- **Differs**: more than ${g.closeWithinPercent}% away.
- **Not comparable**: customers arrive at least as fast as they can be served, so there is no steady average to compare.

## How the runs work

- Textbook and 7 to 11 window rows: ${g.runs} separate runs of ${g.customersPerRun.toLocaleString("en")} customers each. We throw away the first ${g.warmUpPercent}% of each run, because the line starts empty.
- 4 to 6 window rows: ${g.runs} separate runs that start with no line, with nothing thrown away.
- Dining hall rows: ${g.lunches} simulated lunches each, grouped into ${g.runs} batches.
- The 95% range shows how much our average could move through luck alone. It does not cover wrong assumptions.
- The starting seed is ${g.seed}, so running it again gives the same numbers.

## Results

${checks.map(checkSection).join("\n")}
## Why some results differ

- **Jiao et al.** We use the paper's arrival and serving speeds. Our numbers agree with the exact formula for those speeds, and most of the paper's do not. The paper does not say how long it simulated. A short run could explain the gap, but we can't confirm that.
- **Usluer.** The paper has two floors and does not say how it splits the cooks. We put all the cooks behind one line. The paper reports a total across its lines, which may not be averaged the same way as ours. We report the average total wait per customer. When arrivals are spread evenly, the cooks are busy about 98% of the time, so small differences between models change the wait a lot.
- **Ahmad et al.** We could not reproduce the paper's simulated wait from its own recorded customers. The paper leaves out details we would need to rebuild its model. Its recorded times also disagree with themselves for customer 20, where the clock shows a 4 minute gap and the gap column says 2. We use the clock times. Using the 2 minute gap instead gives the same waits.
`;
}

const quick = process.argv.includes("--quick");
const results = runValidation(quick);

for (const check of results.checks) {
  console.log(`\n${check.title}: ${VERDICT_WORDS[check.verdict].toUpperCase()} (${check.unit})\n${check.summary}`);
  console.table(
    check.rows.map((r) => ({
      case: r.label,
      ours: number(r.ours),
      "95% range": range(r),
      expected: expected(r),
      verdict: VERDICT_WORDS[r.verdict],
    })),
  );
}

if (quick) {
  console.log("\nQuick run: no files were changed.");
} else {
  const root = new URL("../", import.meta.url);
  mkdirSync(new URL("docs/", root), { recursive: true });
  writeFileSync(new URL("docs/validation.md", root), document(results));
  writeFileSync(new URL("src/validation/results.json", root), JSON.stringify(results, null, 2) + "\n");
  console.log("\nWrote docs/validation.md and src/validation/results.json");
}
