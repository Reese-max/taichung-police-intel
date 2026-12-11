import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { editTarget } from "../lib/national-chat.js";

test("editTarget returns the trimmed question and remaining turns for a last done turn", () => {
  const turns = [{ id: 1, question: "Q1", status: "done" }, { id: 2, question: " Q2 ", status: "done" }];
  const result = editTarget(turns, 2);
  assert.deepEqual(result, { question: "Q2", turns: [turns[0]] });
  assert.equal(result.turns[0], turns[0]);
  assert.equal(turns.length, 2);
});

test("editTarget returns an empty turn list for a single error turn", () => {
  const result = editTarget([{ id: 3, question: "Q", status: "error" }], 3);
  assert.deepEqual(result, { question: "Q", turns: [] });
});

test("editTarget returns null when the last turn cannot be edited", () => {
  const turns = [{ id: 1, question: "Q1", status: "done" }, { id: 2, question: "Q2", status: "done" }];
  assert.equal(editTarget(turns, 1), null);
  assert.equal(editTarget([{ id: 4, question: "Q", status: "loading" }], 4), null);
  assert.equal(editTarget([{ id: 5, question: "  ", status: "done" }], 5), null);
  assert.equal(editTarget(turns, 99), null);
  assert.equal(editTarget(null, 2), null);
  assert.equal(editTarget([], 2), null);
});

test("ask page wires edit question without raw HTML injection", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  for (const needle of [
    "editTarget(turns, id)",
    ">修改問題</button>",
    "setDraft(target.question)",
    "onClick={() => editQuestion(turn.id)}",
  ]) {
    assert.ok(page.includes(needle), `ask page is missing ${needle}`);
  }
  assert.ok(!page.includes("dangerouslySetInnerHTML"));
});
