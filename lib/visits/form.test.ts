import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { STARTERS, allQuestions, answerText, cleanSections, copyStarter, isAnswered, progress } from "./form";

describe("visit forms", () => {
  it("every starter is clean, with unique question ids and choices on every pick question", () => {
    for (const s of STARTERS) {
      const again = cleanSections(s.sections);
      assert.equal(allQuestions(again).length, allQuestions(s.sections).length, s.name);
      const ids = allQuestions(s.sections).map((x) => x.id);
      assert.equal(new Set(ids).size, ids.length, `${s.name} has duplicate ids`);
      for (const question of allQuestions(s.sections)) {
        if (question.type === "select" || question.type === "multi") assert.ok((question.options ?? []).length >= 2, `${s.name}: ${question.label}`);
      }
    }
  });

  it("asks the questions trades always ask", () => {
    const labels = allQuestions(STARTERS[0].sections).map((x) => x.label.toLowerCase()).join("|");
    for (const word of ["working hours", "bin placement", "noise", "elevator"]) assert.ok(labels.includes(word), word);
  });

  it("cleans messy input: trims, drops empty questions, dedupes ids and choices", () => {
    const out = cleanSections([
      { id: "a", title: "  Access ", questions: [{ id: "x", label: " Keys? ", type: "select", options: ["Yes", " Yes ", "", "No"] }, { id: "x", label: "Again", type: "nonsense" }, { label: "" }] },
      { title: "", questions: [] },
      "junk",
    ]);
    assert.equal(out.length, 1);
    assert.equal(out[0].title, "Access");
    assert.deepEqual(out[0].questions[0].options, ["Yes", "No"]);
    assert.equal(out[0].questions[1].type, "text");
    assert.notEqual(out[0].questions[0].id, out[0].questions[1].id);
    assert.deepEqual(cleanSections(null), []);
  });

  it("formats answers and counts progress", () => {
    const sections = copyStarter(STARTERS[0]);
    const [hours, noise] = allQuestions(sections);
    assert.equal(answerText(hours, { v: "Evenings only", note: "Gate locks at 9" }), "Evenings only. Gate locks at 9");
    assert.equal(answerText(noise, { v: ["A", "B"] }), "A, B");
    assert.equal(answerText(noise, undefined), "");
    assert.equal(isAnswered({ v: "" }), false);
    assert.equal(isAnswered({ v: 0 }), true);
    const p = progress(sections, { [hours.id]: { v: "Evenings only" }, [noise.id]: { note: "ask the super" } });
    assert.equal(p.answered, 2);
    assert.equal(p.total, allQuestions(sections).length);
  });
});
