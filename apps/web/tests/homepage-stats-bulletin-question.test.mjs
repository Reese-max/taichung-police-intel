import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildAskPath } from "../lib/national-search.js";

const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");

const STATS_ENTRY = '{ label: "警政統計", question: "警政署最近的警政統計通報公布了哪些統計？" },';
const STATS_QUESTION = "警政署最近的警政統計通報公布了哪些統計？";

function commonQuestionsBlock() {
  const start = frame.indexOf("const HOME_COMMON_QUESTIONS = [");
  assert.ok(start >= 0, "HOME_COMMON_QUESTIONS array found");
  const end = frame.indexOf("];", start);
  assert.ok(end > start, "HOME_COMMON_QUESTIONS array closes");
  return frame.slice(start, end);
}

test("homepage common questions include the 警政統計 entry", () => {
  assert.ok(frame.includes(STATS_ENTRY), `frame includes ${STATS_ENTRY}`);
});

test("HOME_COMMON_QUESTIONS has exactly 7 entries", () => {
  const block = commonQuestionsBlock();
  const count = block.split('question: "').length - 1;
  assert.equal(count, 7, `expected 7 question entries, got ${count}`);
});

test("警政統計 is the last common question", () => {
  const block = commonQuestionsBlock();
  const statsIndex = block.indexOf('label: "警政統計"');
  const procurementIndex = block.indexOf('label: "政府採購"');
  assert.ok(statsIndex >= 0, "警政統計 entry found");
  assert.ok(procurementIndex >= 0, "政府採購 entry found");
  assert.ok(statsIndex > procurementIndex, "警政統計 appears after 政府採購");
});

test("homepage intro mentions 警政統計通報", () => {
  assert.ok(
    frame.includes("立法院議案、政府採購與警政署警政統計通報，用一句話就能查"),
    "intro mentions 警政署警政統計通報"
  );
  assert.ok(
    !frame.includes("立法院議案與政府採購，用一句話就能查"),
    "intro no longer uses the old wording"
  );
});

test("警政統計 question deep-links to /national/?ask=", () => {
  assert.equal(
    buildAskPath(STATS_QUESTION),
    "/national/?ask=" + encodeURIComponent(STATS_QUESTION)
  );
});
