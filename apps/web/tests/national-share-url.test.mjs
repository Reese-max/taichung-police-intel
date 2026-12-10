import { test, describe } from "node:test";
import { deepStrictEqual, strictEqual, ok } from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { askShareSearch, filtersShareSearch, questionFromQuery, filtersFromQuery } from "../lib/national-search.js";

describe("askShareSearch", () => {
  test("builds ?ask= with the trimmed question encoded", () => {
    strictEqual(askShareSearch("  酒駕 取締？ "), "?ask=" + encodeURIComponent("酒駕 取締？"));
  });

  test("returns empty string for missing or invalid questions", () => {
    strictEqual(askShareSearch(""), "");
    strictEqual(askShareSearch("   "), "");
    strictEqual(askShareSearch("警".repeat(201)), "");
    strictEqual(askShareSearch("a\0b"), "");
    strictEqual(askShareSearch(null), "");
    strictEqual(askShareSearch(undefined), "");
    strictEqual(askShareSearch(42), "");
  });

  test("accepts a question of exactly 200 characters", () => {
    ok(askShareSearch("警".repeat(200)) !== "");
  });

  test("round trips through questionFromQuery", () => {
    const q = "臺中市議會議員最近質詢警察局哪些議題？";
    strictEqual(questionFromQuery(askShareSearch(q)), q);
  });
});

describe("filtersShareSearch", () => {
  test("builds a query from non-empty values in fixed key order", () => {
    strictEqual(
      filtersShareSearch({ q: " 酒駕 ", jurisdiction: "臺中市", kind: "", from: "2026-01-01", to: "", topic: "police", sort: "recent" }),
      "?q=" + encodeURIComponent("酒駕") + "&jurisdiction=" + encodeURIComponent("臺中市") + "&from=2026-01-01&topic=police&sort=recent",
    );
  });

  test("round trips through filtersFromQuery", () => {
    const f = { q: "監視器 採購", jurisdiction: "桃園市", kind: "tender", from: "2026-01-01", to: "2026-03-31", topic: "police", sort: "recent" };
    deepStrictEqual(filtersFromQuery(filtersShareSearch(f)), f);
  });

  test("drops invalid values", () => {
    strictEqual(filtersShareSearch({ q: "", jurisdiction: "火星", kind: "xx", from: "2026-13-01", to: "", topic: "other", sort: "old" }), "");
    strictEqual(filtersShareSearch({ q: "酒駕", from: "2026-03-01", to: "2026-01-01" }), "?q=" + encodeURIComponent("酒駕"));
    strictEqual(filtersShareSearch(null), "");
    strictEqual(filtersShareSearch("q=1"), "");
    strictEqual(filtersShareSearch({}), "");
  });
});

describe("page.js integration", () => {
  test("page source syncs the address bar via replaceState", async () => {
    const source = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
    ok(source.includes("window.history.replaceState"));
    ok(source.includes("syncAddress(askShareSearch(text))"));
    ok(source.includes("syncAddress(filtersShareSearch(submitted))"));
    ok(source.includes('syncAddress("")'));
  });
});
