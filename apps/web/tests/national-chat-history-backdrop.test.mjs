import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");

test("history backdrop renders only while the drawer is open and closes it on tap", () => {
  assert.ok(
    page.includes('{historyOpen && <div className="national-chat-history-backdrop" aria-hidden="true" onClick={closeHistory} />}'),
    "ask page is missing the conditional backdrop element"
  );
  const occurrences = page.split("onClick={closeHistory}").length - 1;
  assert.ok(occurrences >= 2, `expected onClick={closeHistory} at least 2 times, found ${occurrences}`);
  assert.ok(!page.includes("dangerouslySetInnerHTML"));
});

test("history backdrop has mobile dimming styles and is hidden on desktop", () => {
  assert.match(css, /\.national-chat-history-backdrop\s*\{[^}]*position:\s*fixed[^}]*\}/);
  assert.match(css, /\.national-chat-history-backdrop\s*\{[^}]*z-index:\s*29[^}]*\}/);
  assert.ok(
    css.includes(".national-chat-history-toggle, .national-chat-history-close, .national-chat-history-backdrop { display: none; }"),
    "CSS is missing the desktop rule that hides the backdrop"
  );
});
