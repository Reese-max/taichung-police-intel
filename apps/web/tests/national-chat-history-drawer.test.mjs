import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");

test("conversation history drawer exposes controls and restores focus", () => {
  for (const needle of [
    'aria-expanded={historyOpen}',
    'aria-controls="national-chat-history"',
    'id="national-chat-history"',
    '"Escape"',
    'historyToggleRef.current?.focus()',
    'removeEventListener("keydown"',
    '>關閉對話紀錄</button>',
    '>對話紀錄</button>',
    'aria-label="對話紀錄"',
  ]) assert.ok(page.includes(needle), `ask page is missing ${needle}`);
  assert.ok(!page.includes("dangerouslySetInnerHTML"));
});

test("conversation history drawer has mobile and reduced motion styles", () => {
  for (const needle of [".national-chat-history.is-open", ".national-chat-history-toggle", "max-width: 1099px"]) {
    assert.ok(css.includes(needle), `CSS is missing ${needle}`);
  }
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\.national-chat-history/);
});
