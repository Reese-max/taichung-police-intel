import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatUrlWithoutQuery } from "../lib/national-chat.js";

const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("chatUrlWithoutQuery removes q and keeps the relative path", () => {
  assert.equal(
    chatUrlWithoutQuery("https://h.example/taichung-police-intel/national/ask/?q=%E8%A9%90%E9%A8%99"),
    "/taichung-police-intel/national/ask/",
  );
  assert.equal(
    chatUrlWithoutQuery("https://h.example/national/ask/?q=a&utm=1#top"),
    "/national/ask/?utm=1#top",
  );
  assert.equal(
    chatUrlWithoutQuery("https://h.example/national/ask/?a=1"),
    "/national/ask/?a=1",
  );
});

test("chatUrlWithoutQuery returns null for invalid input", () => {
  assert.equal(chatUrlWithoutQuery(""), null);
  assert.equal(chatUrlWithoutQuery(42), null);
  assert.equal(chatUrlWithoutQuery(null), null);
  assert.equal(chatUrlWithoutQuery("not a url"), null);
});

test("page clears q from the address before asking", () => {
  assert.ok(page.includes("chatUrlWithoutQuery(window.location.href)"));
  assert.ok(page.includes('window.history.replaceState(null, "", cleaned)'));
  const cleanup = page.indexOf("chatUrlWithoutQuery(window.location.href)");
  assert.ok(cleanup > page.indexOf("if (initial) {"));
  assert.ok(cleanup < page.indexOf("ask(initial, []);"));
});
