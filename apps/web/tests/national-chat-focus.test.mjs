import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatFocusTarget } from "../lib/national-chat.js";

test("chatFocusTarget after 停止 waits for the error turn then points at 重試", () => {
  assert.equal(chatFocusTarget("retry", [{ status: "done" }, { status: "error" }]), "retry");
  assert.equal(chatFocusTarget("retry", [{ status: "loading" }]), null);
  assert.equal(chatFocusTarget("retry", [{ status: "done" }]), "input");
});

test("chatFocusTarget after 重試 or 重新產生 points at 停止 while loading", () => {
  assert.equal(chatFocusTarget("stop", [{ status: "loading" }]), "stop");
  assert.equal(chatFocusTarget("stop", [{ status: "error" }]), "retry");
  assert.equal(chatFocusTarget("stop", [{ status: "done" }]), "input");
});

test("chatFocusTarget returns null for unknown pending or invalid turns", () => {
  for (const pending of [null, undefined, "other"]) {
    assert.equal(chatFocusTarget(pending, [{ status: "error" }]), null);
  }
  assert.equal(chatFocusTarget("retry", null), null);
  assert.equal(chatFocusTarget("retry", []), null);
  assert.equal(chatFocusTarget("retry", [null]), null);
});

test("chatFocusTarget does not mutate the turns array", () => {
  const turns = [{ status: "done" }, { status: "error" }];
  const copy = JSON.parse(JSON.stringify(turns));
  chatFocusTarget("retry", turns);
  chatFocusTarget("stop", turns);
  assert.deepEqual(turns, copy);
});

test("ask page wires focus handoff for 停止, 重試 and 重新產生 without raw HTML injection", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  for (const needle of [
    "chatFocusTarget(",
    "ref={stopButtonRef}",
    "ref={retryButtonRef}",
    'focusAfterRef.current = "retry"',
    'focusAfterRef.current = "stop"',
    ">停止</button>",
    ">重試</button>",
    ">重新產生</button>",
  ]) {
    assert.ok(page.includes(needle), `ask page is missing ${needle}`);
  }
  assert.ok(!page.includes("dangerouslySetInnerHTML"));
});
