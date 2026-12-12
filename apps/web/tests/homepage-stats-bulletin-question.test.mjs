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

test("HOME_COMMON_QUESTIONS has exactly 10 entries", () => {
  const block = commonQuestionsBlock();
  const count = block.split('question: "').length - 1;
  assert.equal(count, 10, `expected 10 question entries, got ${count}`);
});

test("警政統計 comes before 打詐成效 and 警政署新聞稿", () => {
  const block = commonQuestionsBlock();
  const statsIndex = block.indexOf('label: "警政統計"');
  const fraudIndex = block.indexOf('label: "打詐成效"');
  const bulletinIndex = block.indexOf('label: "警政署新聞稿"');
  assert.ok(statsIndex >= 0, "警政統計 entry found");
  assert.ok(fraudIndex >= 0, "打詐成效 entry found");
  assert.ok(bulletinIndex >= 0, "警政署新聞稿 entry found");
  assert.ok(statsIndex < fraudIndex, "警政統計 appears before 打詐成效");
  assert.ok(fraudIndex < bulletinIndex, "打詐成效 appears before 警政署新聞稿");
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
