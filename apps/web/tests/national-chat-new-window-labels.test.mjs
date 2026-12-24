import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const askPage = readFileSync(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("ask page labels 查官方網站 links as opening a new window", () => {
  assert.ok(askPage.includes("aria-label={`${link.label}（另開視窗）`}"));
});

test("ask page labels related-news item links as opening a new window", () => {
  assert.ok(askPage.includes("aria-label={`${item.title}（媒體報導，另開視窗）`}"));
});

test("ask page keeps the visible text of both links unchanged", () => {
  assert.ok(askPage.includes(">{link.label}</a>"));
  assert.ok(askPage.includes(">{item.title}</a>"));
});

test("every new-window link on the ask page tells screen-reader users", () => {
  const unlabeled = askPage.split("\n").filter(line =>
    line.includes('target="_blank"') && !line.includes("另開視窗") && !line.includes("aria-label={details.linkLabel}"));
  assert.deepEqual(unlabeled, []);
});
