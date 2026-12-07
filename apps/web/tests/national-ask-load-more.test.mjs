import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildSearchUrl, validateAskResponse } from "../lib/national-search.js";

test("search URL carries scope=council and region=six through paging", () => {
  const url = new URL(buildSearchUrl("https://gateway.example/", { q: "酒駕", scope: "council", region: "six" }, "abc"));
  assert.equal(url.searchParams.get("scope"), "council");
  assert.equal(url.searchParams.get("region"), "six");
  assert.equal(url.searchParams.get("cursor"), "abc");
  assert.equal(url.searchParams.get("q"), "酒駕");
});

test("scope and region omit empty values", () => {
  for (const [key, value] of [["scope", ""], ["scope", null], ["scope", undefined], ["region", ""], ["region", null], ["region", undefined]]) {
    const url = new URL(buildSearchUrl("https://gateway.example/", { [key]: value }));
    assert.equal(url.searchParams.has(key), false);
  }
});

test("scope and region accept only exact values", () => {
  for (const scope of ["all", " council", 1]) {
    assert.throws(() => buildSearchUrl("https://gateway.example/", { scope }), { code: "INVALID_ARGUMENTS" });
  }
  for (const region of ["north", " six", 1]) {
    assert.throws(() => buildSearchUrl("https://gateway.example/", { region }), { code: "INVALID_ARGUMENTS" });
  }
});

test("ask response keeps council scope and six region as paging conditions", () => {
  const base = { parser: { kind: "llm" }, filters: { q: "酒駕" }, notice: "n", records: [{ id: 1, official_url: "https://example.org/1" }] };
  assert.deepEqual(validateAskResponse({ ...base, scope: "council", filters: { q: "酒駕", region: "six" } }).paging, { scope: "council", region: "six" });
  assert.deepEqual(validateAskResponse(base).paging, {});
  assert.deepEqual(validateAskResponse({ ...base, scope: "other", filters: { q: "酒駕", region: "north" } }).paging, {});
});

test("page.js load-more reuses ask paging conditions", async () => {
  const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
  assert.match(page, /results\.paging/);
  assert.match(page, /setResults\(\{ \.\.\.data, filters \}\)/);
});
