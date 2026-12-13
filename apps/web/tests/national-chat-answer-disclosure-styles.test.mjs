import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const cssUrl = new URL("../app/national/national.css", import.meta.url);
const pageUrl = new URL("../app/national/ask/page.js", import.meta.url);

const COMBINED_NOTES =
  ".national-chat-understood, .national-chat-kind, .national-chat-as-of, .national-chat-official-links, .national-chat-search-link";

function ruleBody(css, selector) {
  const start = css.indexOf(selector + " {");
  assert.notEqual(start, -1, `national.css is missing a rule for ${selector}`);
  return css.slice(start, css.indexOf("}", start));
}

test("national-chat-more summary is touch-sized with a token-colored focus ring", async () => {
  const css = await readFile(cssUrl, "utf8");
  const summary = ruleBody(css, ".national-chat-more > summary");
  assert.match(summary, /min-height:\s*44px/);
  assert.match(summary, /cursor:\s*pointer/);
  assert.doesNotMatch(summary, /display\s*:/);
  const focus = ruleBody(css, ".national-chat-more > summary:focus-visible");
  assert.match(focus, /outline:\s*3px solid var\(--text\)/);
});

test("record list and footer notes share the muted token style", async () => {
  const css = await readFile(cssUrl, "utf8");
  const bodies = {
    more: ruleBody(css, ".national-chat-more"),
    summary: ruleBody(css, ".national-chat-more > summary"),
    summaryFocus: ruleBody(css, ".national-chat-more > summary:focus-visible"),
    recordsUl: ruleBody(css, ".national-chat-records ul"),
    recordsLi: ruleBody(css, ".national-chat-records li"),
    recordsA: ruleBody(css, ".national-chat-records a"),
    recordsP: ruleBody(css, ".national-chat-records p"),
    notes: ruleBody(css, COMBINED_NOTES),
    notesLinks: ruleBody(css, ".national-chat-official-links a, .national-chat-search-link a"),
    followupsP: ruleBody(css, ".national-chat-followups > p"),
  };
  assert.ok(bodies.recordsUl.includes("var(--text-muted)"));
  assert.ok(bodies.recordsUl.includes("font-size: .84rem"));
  assert.ok(bodies.recordsA.includes("color: var(--text)"));
  assert.ok(bodies.notes.includes("var(--text-muted)"));
  assert.match(bodies.followupsP, /flex-basis:\s*100%/);
  for (const [selector, body] of Object.entries(bodies)) {
    assert.ok(!body.includes("--accent"), `${selector} must not use --accent`);
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(body), `${selector} must not use a hex color`);
  }
});

test("ask page still uses the class names these rules style", async () => {
  const page = await readFile(pageUrl, "utf8");
  for (const needle of [
    'className="national-chat-more"',
    "national-chat-records",
    "national-chat-kind",
    "national-chat-as-of",
    "national-chat-official-links",
    "national-chat-search-link",
    "national-chat-followups",
  ]) {
    assert.ok(page.includes(needle), `ask page is missing ${needle}`);
  }
});
