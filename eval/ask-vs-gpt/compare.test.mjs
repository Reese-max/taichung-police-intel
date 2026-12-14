import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { compareRuns, formatComparison } from "./compare.mjs";

const COMPARE_PATH = fileURLToPath(new URL("./compare.mjs", import.meta.url));

function row(id, verdict, extra = {}) {
  return { id, category: "cat", question: "q", site: { ok: true, answer_kind: "llm" }, gpt: { ok: true }, verdict, reason: "", fabricated: false, ...extra };
}

test("win->loss is regressed, loss->tie improved, tie->invalid other, equal verdicts unchanged", () => {
  const before = { questions: [row("Q01", "win"), row("Q02", "loss"), row("Q03", "tie"), row("Q04", "win"), row("Q05", "invalid")] };
  const after = { questions: [row("Q01", "loss"), row("Q02", "tie"), row("Q03", "invalid"), row("Q04", "win"), row("Q05", "invalid")] };
  const result = compareRuns(before, after);
  assert.deepEqual(result.counts, { regressed: 1, improved: 1, other: 1, unchanged: 2 });
  const kindById = Object.fromEntries(result.changed.map((change) => [change.id, change.kind]));
  assert.deepEqual(kindById, { Q01: "regressed", Q02: "improved", Q03: "other" });
});

test("changed sorts regressed then improved then other, ids ascending within a kind", () => {
  const before = { questions: [row("Q03", "tie"), row("Q01", "win"), row("Q04", "loss"), row("Q02", "win"), row("Q05", "win")] };
  const after = { questions: [row("Q03", "invalid"), row("Q01", "invalid"), row("Q04", "tie"), row("Q02", "loss"), row("Q05", "loss")] };
  const result = compareRuns(before, after);
  assert.deepEqual(result.changed.map((change) => change.id), ["Q02", "Q05", "Q04", "Q01", "Q03"]);
});

test("ids present in one report land in only_before/only_after sorted; duplicate ids keep the first row", () => {
  const before = { questions: [row("Q02", "win"), row("Q01", "win"), row("Q01", "loss"), row("Q03", "tie")] };
  const after = { questions: [row("Q04", "win"), row("Q01", "loss"), row("Q05", "tie")] };
  const result = compareRuns(before, after);
  assert.deepEqual(result.only_before, ["Q02", "Q03"]);
  assert.deepEqual(result.only_after, ["Q04", "Q05"]);
  assert.equal(result.changed.length, 1);
  assert.equal(result.changed[0].before, "win");
  assert.equal(result.changed[0].kind, "regressed");
});

test("after_reason is cut to 120 characters and after_answer_kind comes from site.answer_kind", () => {
  const longReason = "r".repeat(200);
  const before = { questions: [row("Q01", "win"), row("Q02", "win")] };
  const after = { questions: [
    { ...row("Q01", "loss"), reason: longReason, site: { ok: true, answer_kind: "template" } },
    { ...row("Q02", "loss"), site: { ok: true, answer_kind: 5 } },
  ] };
  const result = compareRuns(before, after);
  const q01 = result.changed.find((change) => change.id === "Q01");
  assert.equal(q01.after_reason, "r".repeat(120));
  assert.equal(q01.after_answer_kind, "template");
  const q02 = result.changed.find((change) => change.id === "Q02");
  assert.equal(q02.after_answer_kind, "");
});

test("verdicts colliding with inherited Object property names stay unranked and classify as other", () => {
  const before = { questions: [row("Q01", "win"), row("Q02", "win"), row("Q03", "win")] };
  const after = { questions: [row("Q01", "constructor"), row("Q02", "__proto__"), row("Q03", "hasOwnProperty")] };
  const result = compareRuns(before, after);
  assert.deepEqual(result.counts, { regressed: 0, improved: 0, other: 3, unchanged: 0 });
  assert.ok(result.changed.every((change) => change.kind === "other"));
});

test("category falls back to the before row when the after row lacks one", () => {
  const before = { questions: [row("Q01", "win", { category: "from_before" })] };
  const after = { questions: [{ ...row("Q01", "loss"), category: null }] };
  const result = compareRuns(before, after);
  assert.equal(result.changed[0].category, "from_before");
});

test("compareRuns throws INVALID_REPORT for null, arrays, and objects without a questions array", () => {
  for (const bad of [null, [], {}, { questions: "nope" }]) {
    assert.throws(() => compareRuns(bad, { questions: [] }), { message: "INVALID_REPORT" });
    assert.throws(() => compareRuns({ questions: [] }, bad), { message: "INVALID_REPORT" });
  }
});

test("formatComparison prints the summary line then one line per change", () => {
  const before = { questions: [row("Q01", "win", { category: "councilor_history" }), row("Q02", "tie"), row("Q03", "win")] };
  const after = { questions: [{ ...row("Q01", "loss", { category: "councilor_history" }), reason: "fabricated numbers" }, row("Q02", "tie")] };
  const lines = formatComparison(compareRuns(before, after));
  assert.equal(lines[0], "ask-vs-gpt compare: regressed=1 improved=0 other=0 unchanged=1 only_before=1 only_after=0");
  assert.equal(lines[1], "REGRESSED Q01 councilor_history win -> loss | fabricated numbers");
  assert.equal(lines.length, 2);
});

test("CLI prints the summary and exits 0; exits 2 when --after is missing; exits 1 on invalid JSON", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "ask-vs-gpt-compare-"));
  const beforePath = path.join(dir, "before.json");
  const afterPath = path.join(dir, "after.json");
  writeFileSync(beforePath, JSON.stringify({ questions: [row("Q01", "win", { category: "councilor_history" })] }));
  writeFileSync(afterPath, JSON.stringify({ questions: [{ ...row("Q01", "loss", { category: "councilor_history" }), reason: "worse" }] }));

  const ok = spawnSync(process.execPath, [COMPARE_PATH, "--before", beforePath, "--after", afterPath], { encoding: "utf8" });
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /^ask-vs-gpt compare: regressed=1 improved=0 other=0 unchanged=0 only_before=0 only_after=0$/m);
  assert.match(ok.stdout, /^REGRESSED Q01 councilor_history win -> loss \| worse$/m);

  const missingAfter = spawnSync(process.execPath, [COMPARE_PATH, "--before", beforePath], { encoding: "utf8" });
  assert.equal(missingAfter.status, 2);
  assert.match(missingAfter.stderr, /USAGE: --before <report\.json> --after <report\.json>/);

  const badPath = path.join(dir, "bad.json");
  writeFileSync(badPath, "not json{");
  const invalid = spawnSync(process.execPath, [COMPARE_PATH, "--before", beforePath, "--after", badPath], { encoding: "utf8" });
  assert.equal(invalid.status, 1);
});
