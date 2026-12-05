import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { validateAskResponse } from "../lib/national-search.js";

const base = {
  parser: { kind: "rules" },
  filters: { q: "交通改善" },
  notice: "請查證",
  records: [{ id: 1, title: "交通改善", official_url: "https://example.org/1" }],
};

test("validateAskResponse includes next_cursor, total, total_capped when provided and valid", () => {
  const result = validateAskResponse({ ...base, next_cursor: "abc_-1", total: 25, total_capped: false });
  assert.equal(result.next_cursor, "abc_-1");
  assert.equal(result.total, 25);
  assert.equal(result.total_capped, false);
  assert.equal(result.records[0].id, 1);
  assert.equal(result.notice, "請查證");
});

test("validateAskResponse returns next_cursor=null and omits total/total_capped when not provided", () => {
  const result = validateAskResponse(base);
  assert.equal(result.next_cursor, null);
  assert.equal("total" in result, false);
  assert.equal("total_capped" in result, false);
});

test("validateAskResponse omits total/total_capped when total provided without total_capped", () => {
  const result = validateAskResponse({ ...base, total: 25 });
  assert.equal("total" in result, false);
  assert.equal("total_capped" in result, false);
});

test("validateAskResponse throws INVALID_RESPONSE for malformed next_cursor values", () => {
  for (const cursor of [5, "", "bad cursor"]) {
    assert.throws(() => validateAskResponse({ ...base, next_cursor: cursor }), { code: "INVALID_RESPONSE" });
  }
});

test("page.js uses setResults({ ...data, filters }) without hardcoded next_cursor: null", async () => {
  const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
  assert.doesNotMatch(page, /next_cursor:\s*null/);
  assert.match(page, /setResults\(\{ \.\.\.data, filters \}\)/);
});
