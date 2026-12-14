import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");
const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("composer button cannot take the whole row on mobile (shared .pq-btn-primary sets width:100%)", () => {
  assert.match(css, /\.national-chat-composer button\s*\{[^}]*flex:\s*0 0 auto[^}]*width:\s*auto[^}]*\}/);
});

test("composer lines up with the 760px conversation column, also beside the desktop history sidebar", () => {
  assert.match(css, /\.national-chat-composer\s*\{\s*padding-inline:\s*max\(16px, calc\(\(100% - 728px\) \/ 2\)\);\s*\}/);
  const wide = css.slice(css.indexOf("@media (min-width: 1100px) {"));
  assert.match(wide.slice(0, wide.indexOf("\n}")), /\.national-chat-composer\s*\{\s*padding-left:\s*calc\(max\(252px, calc\(\(100vw - 760px\) \/ 2\)\) \+ 16px\)/);
  // The column itself must still use the same offsets, or the composer drifts away from it.
  assert.match(css, /\.national-chat\s*\{\s*max-width:\s*760px;[^}]*padding:\s*24px 16px/);
  assert.match(css, /\.national-chat\s*\{\s*margin-left:\s*max\(252px, calc\(\(100vw - 760px\) \/ 2\)\);\s*\}/);
});

test("composer textarea has a placeholder", () => {
  assert.match(page, /<textarea id="national-chat-input"[^>]*placeholder="[^"]+"/);
});

test("新對話 and 複製整段對話 share the answer buttons' outline style", () => {
  assert.match(page, /className="national-chat-tool" onClick=\{startNewConversation\}/);
  assert.match(page, /className="national-chat-tool" onClick=\{copyConversation\}/);
  assert.match(css, /\.national-chat-tool, \.national-chat-action \{/);
});
