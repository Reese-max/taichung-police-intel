import { test, describe } from "node:test";
import { strictEqual, ok } from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { questionFromQuery } from "../lib/national-search.js";

describe("questionFromQuery", () => {
  test("returns decoded trimmed question for ?ask=", () => {
    const result = questionFromQuery("?ask=" + encodeURIComponent("  臺中市議會議員最近質詢警察局哪些議題？  "));
    strictEqual(result, "臺中市議會議員最近質詢警察局哪些議題？");
  });

  test("works without the leading ?", () => {
    strictEqual(questionFromQuery("ask=" + encodeURIComponent("酒駕")), "酒駕");
  });

  test("returns empty string for missing or invalid ask", () => {
    strictEqual(questionFromQuery(""), "");
    strictEqual(questionFromQuery("?q=abc"), "");
    strictEqual(questionFromQuery("?ask=" + encodeURIComponent("   ")), "");
    strictEqual(questionFromQuery("?ask=" + encodeURIComponent("警".repeat(201))), "");
    strictEqual(questionFromQuery("?ask=a%00b"), "");
  });

  test("handles non-string inputs without throwing", () => {
    strictEqual(questionFromQuery(undefined), "");
    strictEqual(questionFromQuery(null), "");
    strictEqual(questionFromQuery(42), "");
  });

  test("accepts a question of exactly 200 characters", () => {
    strictEqual(questionFromQuery("?ask=" + encodeURIComponent("警".repeat(200))), "警".repeat(200));
  });
});

describe("page.js integration", () => {
  test("page source reads ask before keyword filters", async () => {
    const source = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
    ok(source.includes("questionFromQuery(window.location.search)"));
    ok(source.includes("ask(initialQuestion)"));
    ok(source.indexOf("questionFromQuery(window.location.search)") < source.indexOf("filtersFromQuery(window.location.search)"));
  });
});
