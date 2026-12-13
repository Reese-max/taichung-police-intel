import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chatShowsSuggestions } from "../lib/national-chat.js";

const askPage = readFileSync(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("chatShowsSuggestions only shows suggestions under the latest done turn", () => {
  const turns = [{ id: 1, status: "done" }, { id: 2, status: "done" }];
  assert.equal(chatShowsSuggestions(turns, 0), false);
  assert.equal(chatShowsSuggestions(turns, 1), true);
});

test("chatShowsSuggestions hides suggestions when the last turn is not done", () => {
  assert.equal(chatShowsSuggestions([{ id: 1, status: "done" }, { id: 2, status: "error" }], 1), false);
  assert.equal(chatShowsSuggestions([{ id: 1, status: "done" }, { id: 2, status: "loading" }], 1), false);
});

test("chatShowsSuggestions rejects out-of-range and non-integer indexes", () => {
  const turns = [{ id: 1, status: "done" }, { id: 2, status: "done" }];
  assert.equal(chatShowsSuggestions(turns, 2), false);
  assert.equal(chatShowsSuggestions(turns, -1), false);
  assert.equal(chatShowsSuggestions(turns, 1.5), false);
  assert.equal(chatShowsSuggestions(turns, "1"), false);
  assert.equal(chatShowsSuggestions(null, 0), false);
  assert.equal(chatShowsSuggestions([], 0), false);
  assert.equal(chatShowsSuggestions([null], 0), false);
});

test("chatShowsSuggestions does not mutate the turns array", () => {
  const turns = [{ id: 1, status: "done" }, { id: 2, status: "done" }];
  const before = structuredClone(turns);
  chatShowsSuggestions(turns, 1);
  assert.deepEqual(turns, before);
});

test("ask page gates suggestion groups behind chatShowsSuggestions", () => {
  assert.ok(askPage.includes("chatShowsSuggestions(turns, index)"));
  assert.ok(askPage.includes("suggestible ? chatFollowUpSuggestions("));
  assert.ok(askPage.includes("suggestible ? chatEmptyRetrySuggestions("));
  assert.ok(!askPage.includes('turn.status === "done" ? chatFollowUpSuggestions('));
});
