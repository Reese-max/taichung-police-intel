import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { RESULT_TABS, resultTabKeyTarget } from "../lib/national-result-tabs.js";

test("resultTabKeyTarget moves between result tabs with arrow keys, wrapping", () => {
  assert.equal(resultTabKeyTarget("ArrowRight", "official"), "news");
  assert.equal(resultTabKeyTarget("ArrowRight", "news"), "official");
  assert.equal(resultTabKeyTarget("ArrowLeft", "official"), "news");
  assert.equal(resultTabKeyTarget("ArrowLeft", "news"), "official");
  assert.equal(resultTabKeyTarget("Home", "news"), "official");
  assert.equal(resultTabKeyTarget("End", "official"), "news");
});

test("resultTabKeyTarget ignores other keys and unknown current tabs", () => {
  assert.equal(resultTabKeyTarget("Enter", "official"), null);
  assert.equal(resultTabKeyTarget("Tab", "news"), null);
  assert.equal(resultTabKeyTarget("ArrowDown", "official"), null);
  assert.equal(resultTabKeyTarget("ArrowRight", "bogus"), null);
  assert.equal(resultTabKeyTarget(undefined, "official"), null);
});

test("RESULT_TABS lists official then news", () => {
  assert.deepEqual(RESULT_TABS, ["official", "news"]);
});

test("national page wires roving tabindex and arrow-key handling on result tabs", async () => {
  const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
  for (const expected of [
    'from "../../lib/national-result-tabs.js"',
    "function onResultTabKey(event)",
    'tabIndex={resultTab === "official" ? 0 : -1}',
    'tabIndex={resultTab === "news" ? 0 : -1}',
  ]) assert.ok(page.includes(expected), expected);
  assert.equal((page.match(/onKeyDown=\{onResultTabKey\}/g) || []).length, 2);
});
