import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const cssUrl = new URL("../app/national/national.css", import.meta.url);
const pageUrl = new URL("../app/national/ask/page.js", import.meta.url);

function ruleBody(css, selector) {
  const start = css.indexOf(selector + " {");
  assert.notEqual(start, -1, `national.css is missing a rule for ${selector}`);
  return css.slice(start, css.indexOf("}", start));
}

test("history search input is touch-sized and uses theme tokens", async () => {
  const css = await readFile(cssUrl, "utf8");
  const input = ruleBody(css, '.national-chat-history input[type="search"]');
  assert.match(input, /min-height:\s*44px/);
  assert.match(input, /width:\s*100%/);
  for (const token of ["var(--border)", "var(--text)", "var(--bg)"]) {
    assert.ok(input.includes(token), `history search input must use ${token}`);
  }
});

test("history search label uses the muted token style", async () => {
  const css = await readFile(cssUrl, "utf8");
  const label = ruleBody(css, ".national-chat-history label");
  assert.match(label, /display:\s*block/);
  assert.ok(label.includes("var(--text-muted)"));
});

test("starters, answer links and the history search share the chat focus ring", async () => {
  const css = await readFile(cssUrl, "utf8");
  const selectors = [
    ".national-chat-history label",
    '.national-chat-history input[type="search"]',
    '.national-chat-history input[type="search"]:focus-visible',
    ".national-chat-starters button:focus-visible",
    ".national-chat-answer a:focus-visible",
  ];
  for (const selector of selectors.slice(2)) {
    const body = ruleBody(css, selector);
    assert.match(body, /outline:\s*3px solid var\(--text\)/, `${selector} must use the chat focus ring`);
  }
  for (const selector of selectors) {
    const body = ruleBody(css, selector);
    assert.ok(!body.includes("--accent"), `${selector} must not use --accent`);
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(body), `${selector} must not use a hex color`);
  }
});

test("ask page still uses the ids and class names these rules style", async () => {
  const page = await readFile(pageUrl, "utf8");
  for (const needle of [
    "id='national-chat-history-search'",
    "type='search'",
    'className="national-chat-answer"',
    "national-chat-starters",
  ]) {
    assert.ok(page.includes(needle), `ask page is missing ${needle}`);
  }
});
