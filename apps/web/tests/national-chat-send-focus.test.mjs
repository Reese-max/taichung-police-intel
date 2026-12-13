import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
const askStart = askPage.indexOf("async function ask(");
assert.notEqual(askStart, -1);
const stopStart = askPage.indexOf("function stopAsking(", askStart);
assert.notEqual(stopStart, -1);
const body = askPage.slice(askStart, stopStart);

test("focusAfterAnswer only arms the stop handoff while 停止 still has focus", () => {
  const start = askPage.indexOf("function focusAfterAnswer() {");
  assert.notEqual(start, -1);
  const block = askPage.slice(start, askStart);
  assert.ok(block.includes("document.activeElement === stopButtonRef.current"));
  assert.ok(block.includes('focusAfterRef.current = "stop"'));
});

test("ask marks the focus handoff before the loading turn is appended", () => {
  const needle = "document.activeElement instanceof HTMLButtonElement";
  const index = body.indexOf(needle);
  assert.notEqual(index, -1);
  assert.ok(index < body.indexOf('status: "loading"'));
});

test("ask hands focus off before writing the done or error turn", () => {
  const calls = [];
  let index = body.indexOf("focusAfterAnswer();");
  while (index !== -1) {
    calls.push(index);
    index = body.indexOf("focusAfterAnswer();", index + 1);
  }
  assert.ok(calls.length >= 2, `expected at least 2 focusAfterAnswer() calls, found ${calls.length}`);
  assert.ok(calls[0] < body.indexOf('status: "done"'));
  const last = calls[calls.length - 1];
  assert.ok(last > body.indexOf("catch (reason)"));
  assert.ok(last < body.indexOf('status: "error"'));
});

test("starter and suggestion buttons keep the direct ask handler without raw HTML injection", () => {
  assert.ok(askPage.includes("onClick={() => ask(item.question)}"));
  assert.ok(!askPage.includes("dangerouslySetInnerHTML"));
});
