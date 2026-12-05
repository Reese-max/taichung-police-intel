import { test, describe } from "node:test";
import { deepStrictEqual, strictEqual, ok } from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { filtersFromQuery } from "../lib/national-search.js";

describe("filtersFromQuery", () => {
  test("returns expected object for ?topic=police", () => {
    const result = filtersFromQuery("?topic=police");
    deepStrictEqual(result, { q: "", jurisdiction: "", kind: "", from: "", to: "", topic: "police", sort: "" });
    deepStrictEqual(Object.keys(result), ["q", "jurisdiction", "kind", "from", "to", "topic", "sort"]);
  });

  test("parses full query with encoded values", () => {
    const query = "q=" + encodeURIComponent("  警察  ") + "&jurisdiction=" + encodeURIComponent("臺中市") + "&kind=bill&from=2026-01-01&to=2026-02-01&sort=recent";
    const result = filtersFromQuery(query);
    deepStrictEqual(result, {
      q: "警察",
      jurisdiction: "臺中市",
      kind: "bill",
      from: "2026-01-01",
      to: "2026-02-01",
      topic: "",
      sort: "recent",
    });
  });

  test("rejects invalid values and unknown parameters", () => {
    const query = "?topic=traffic&kind=foo&jurisdiction=" + encodeURIComponent("火星") + "&from=2026-02-30&sort=old&q=" + encodeURIComponent("  ") + "&extra=1";
    const result = filtersFromQuery(query);
    deepStrictEqual(result, { q: "", jurisdiction: "", kind: "", from: "", to: "", topic: "", sort: "" });
  });

  test("rejects from > to", () => {
    const result = filtersFromQuery("?from=2026-03-01&to=2026-01-01");
    strictEqual(result.from, "");
    strictEqual(result.to, "");
  });

  test("handles non-string inputs without throwing", () => {
    const empty = { q: "", jurisdiction: "", kind: "", from: "", to: "", topic: "", sort: "" };
    deepStrictEqual(filtersFromQuery(""), empty);
    deepStrictEqual(filtersFromQuery(undefined), empty);
    deepStrictEqual(filtersFromQuery(null), empty);
    deepStrictEqual(filtersFromQuery(42), empty);
  });
});

describe("page.js integration", () => {
  test("page source contains filtersFromQuery(window.location.search) and filters ?? draft", async () => {
    const source = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
    ok(source.includes("filtersFromQuery(window.location.search)"));
    ok(source.includes("filters ?? draft"));
  });
});