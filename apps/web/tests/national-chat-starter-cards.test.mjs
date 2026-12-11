import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");

test("starter buttons render the label and the full question text", () => {
  for (const needle of [
    'className="national-chat-starter"',
    '<span className="national-chat-starter-label">{item.label}</span>',
    '<span className="national-chat-starter-question">{item.question}</span>',
  ]) {
    assert.ok(askPage.includes(needle), `ask page is missing ${needle}`);
  }
});

test("starter group drops the title tooltip but keeps the ask handler", () => {
  const start = askPage.indexOf("CHAT_STARTER_QUESTIONS.map(");
  assert.notEqual(start, -1);
  const block = askPage.slice(start, askPage.indexOf("</div>", start));
  assert.ok(!block.includes("title={item.question}"), "starter group still uses a title tooltip");
  assert.ok(block.includes("onClick={() => ask(item.question)}"));
});

test("follow-up suggestion groups still render the plain question text", () => {
  const matches = askPage.match(/>\{item\.question\}<\/button>/g) || [];
  assert.ok(matches.length >= 2, `expected at least 2 follow-up buttons, found ${matches.length}`);
});

test("starter cards stack label above the question", () => {
  const start = css.indexOf(".national-chat-starters .national-chat-starter {");
  assert.notEqual(start, -1);
  const block = css.slice(start, css.indexOf("}", start));
  assert.ok(block.includes("flex-direction: column"));
  assert.ok(block.includes("text-align: left"));
});

test("starter question text uses the muted token and the label rule exists", () => {
  const start = css.indexOf(".national-chat-starter-question {");
  assert.notEqual(start, -1);
  const block = css.slice(start, css.indexOf("}", start));
  assert.ok(block.includes("var(--text-muted)"));
  assert.ok(css.includes(".national-chat-starter-label {"));
});
