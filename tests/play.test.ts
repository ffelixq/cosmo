import { describe, expect, it } from "vitest";
import { drawPeople, playDay } from "../src/engine";
import { castFor, proposalText, rulesFor, SAMPLE_SCHOOL } from "../src/play/scenario";
import { explainWait, listWords, tellStory } from "../src/play/story";

const day = playDay(SAMPLE_SCHOOL, drawPeople(SAMPLE_SCHOOL, rulesFor(SAMPLE_SCHOOL, 45, 15), 1));

describe("stories", () => {
  it("labels every named character as fictional", () => {
    const cast = day.visits.filter((v) => v.person.character);
    expect(cast).toHaveLength(4);
    for (const v of cast) expect(tellStory(SAMPLE_SCHOOL, v).about).toContain("(Fictional.)");
  });

  it("counts the people behind a wait correctly", () => {
    for (const v of day.visits) {
      const { text, chain } = explainWait(SAMPLE_SCHOOL, day, v.person.id);
      if (chain.length < 2) continue;
      expect(text).toContain(`${chain.length} people were`);
      const counts = [...text.matchAll(/(\d+) from /g)].map((m) => Number(m[1]));
      expect(counts.reduce((a, b) => a + b, 0)).toBe(chain.length);
    }
  });

  it("joins lists in plain English", () => {
    expect([listWords([]), listWords(["a"]), listWords(["a", "b"]), listWords(["a", "b", "c"])]).toEqual(["", "a", "a and b", "a, b and c"]);
  });
});

describe("other canteens", () => {
  it("only casts characters whose class exists and has students", () => {
    const small = { ...SAMPLE_SCHOOL, stalls: SAMPLE_SCHOOL.stalls.slice(0, 1), classes: [{ ...SAMPLE_SCHOOL.classes[0]!, students: 0 }, SAMPLE_SCHOOL.classes[1]!] };
    expect(castFor(small).map((c) => c.name)).toEqual(["Wei Jie"]);
  });
});

describe("the proposal", () => {
  it("lists only moved classes and says it is a simulation", () => {
    const text = proposalText(SAMPLE_SCHOOL, [-10, 0, 0, 5, 0], 76, 12);
    expect(text.match(/^- Class/gm)).toHaveLength(2);
    expect(text).toContain("from 76 to 12");
    expect(text).toContain("not a measurement");
  });
});
