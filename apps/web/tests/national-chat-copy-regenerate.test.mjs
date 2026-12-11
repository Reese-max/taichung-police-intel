import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { regenerateTarget } from "../lib/national-chat.js";

test("regenerateTarget returns the question and remaining turns only for a last done turn", () => {
  const turns = [{ id: 1, question: "Q1", status: "done" }, { id: 2, question: " Q2 ", status: "done" }];
  const result = regenerateTarget(turns, 2);
  assert.deepEqual(result, { question: "Q2", turns: [turns[0]] });
  assert.equal(result.turns[0], turns[0]);
  assert.equal(turns.length, 2);
  assert.equal(regenerateTarget(turns, 1), null);
  assert.equal(regenerateTarget([{ id: 3, question: "Q", status: "error" }], 3), null);
  assert.equal(regenerateTarget([{ id: 4, question: "Q", status: "loading" }], 4), null);
  assert.equal(regenerateTarget([{ id: 5, question: "  ", status: "done" }], 5), null);
  assert.equal(regenerateTarget(turns, 99), null);
  assert.equal(regenerateTarget(null, 2), null);
});

test("ask page wires copy and regenerate without raw HTML injection", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  for (const needle of [
    "answerCopyText(turn.question",
    "navigator.clipboard.writeText(",
    "regenerateTarget(turns, id)",
    ">複製</button>",
    ">重新產生</button>",
    "已複製答案與出處。",
    "無法自動複製，請手動選取回答文字。",
  ]) {
    assert.ok(page.includes(needle), `ask page is missing ${needle}`);
  }
  assert.ok(!page.includes("dangerouslySetInnerHTML"));
});
