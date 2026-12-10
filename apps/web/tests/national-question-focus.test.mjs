import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { wantsQuestionFocus } from "../lib/national-search.js";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");

test("wantsQuestionFocus matches only #national-question", () => {
  assert.equal(wantsQuestionFocus("#national-question"), true);
  for (const hash of ["", "#national-q", "#national-question-x", "national-question", null, undefined, 42]) {
    assert.equal(wantsQuestionFocus(hash), false, JSON.stringify(hash));
  }
});

test("national page focuses the question box on #national-question", () => {
  assert.match(page, /wantsQuestionFocus\(window\.location\.hash\)/);
  assert.match(page, /ref=\{questionInput\}/);
  assert.match(page, /questionInput\.current\?\.focus\(\)/);
  assert.match(page, /addEventListener\("hashchange"/);
  assert.match(page, /removeEventListener\("hashchange"/);
});

test("mount effect keeps ?ask= first and focuses before reading filters", () => {
  const askIndex = page.indexOf("questionFromQuery(window.location.search)");
  const focusIndex = page.indexOf("wantsQuestionFocus(window.location.hash)");
  const filtersIndex = page.indexOf("filtersFromQuery(window.location.search)");
  assert.ok(askIndex !== -1 && focusIndex !== -1 && filtersIndex !== -1);
  assert.ok(askIndex < focusIndex, "?ask= branch must run before the focus check");
  assert.ok(focusIndex < filtersIndex, "focus check must run before filtersFromQuery");
});
