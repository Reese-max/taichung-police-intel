import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");

test("thread list has an accessible name and is not a live region", () => {
  assert.ok(page.includes('<ol className="national-chat-thread" aria-label="對話內容">'));
  assert.doesNotMatch(page, /className="national-chat-thread"[^>]*aria-live/);
});

test("each question names itself as the user's question for screen readers", () => {
  assert.ok(page.includes('<p className="national-chat-question"><span className="national-visually-hidden">你問：</span>{turn.question}</p>'));
});

test("each answer starts with a screen-reader-only numbered heading", () => {
  const heading = "<h2 className=\"national-visually-hidden\">{`第 ${index + 1} 題的回答`}</h2>";
  assert.ok(page.includes(heading));
  const answerIndex = page.indexOf('<div className="national-chat-answer">');
  const headingIndex = page.indexOf(heading);
  assert.notEqual(answerIndex, -1);
  assert.notEqual(headingIndex, -1);
  assert.ok(answerIndex < headingIndex);
  const between = page.slice(answerIndex + '<div className="national-chat-answer">'.length, headingIndex);
  assert.match(between, /^\s*$/);
});

test("the screen-reader-only helper class still exists in the stylesheet", () => {
  assert.ok(css.includes(".national-visually-hidden {"));
});
