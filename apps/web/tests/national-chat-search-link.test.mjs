import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { chatSearchPagePath } from "../lib/national-chat.js";

const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("chatSearchPagePath links an answered turn to /national/ with the same filters", () => {
  assert.equal(
    chatSearchPagePath({
      records: [{ id: 1 }],
      filters: { q: "詐騙", jurisdiction: "臺中市", kind: "", from: "", to: "" },
      paging: {},
    }),
    "/national/?q=" + encodeURIComponent("詐騙") + "&jurisdiction=" + encodeURIComponent("臺中市"),
  );
});

test("chatSearchPagePath keeps share param order q, jurisdiction, kind, from, to", () => {
  assert.equal(
    chatSearchPagePath({
      records: [{ id: 1 }],
      filters: { q: "詐騙", jurisdiction: "臺中市", kind: "bill", from: "2026-01-01", to: "2026-06-30" },
      paging: {},
    }),
    "/national/?q=" + encodeURIComponent("詐騙")
      + "&jurisdiction=" + encodeURIComponent("臺中市")
      + "&kind=bill&from=2026-01-01&to=2026-06-30",
  );
});

test("chatSearchPagePath drops filters the search page would reject", () => {
  assert.equal(
    chatSearchPagePath({
      records: [{ id: 1 }],
      filters: { q: "詐騙", jurisdiction: "火星", kind: "", from: "", to: "" },
      paging: {},
    }),
    "/national/?q=" + encodeURIComponent("詐騙"),
  );
});

test("chatSearchPagePath returns empty when the link cannot reproduce the answer", () => {
  const filters = { q: "詐騙", jurisdiction: "", kind: "", from: "", to: "" };
  assert.equal(chatSearchPagePath(null), "");
  assert.equal(chatSearchPagePath({}), "");
  assert.equal(chatSearchPagePath({ records: [], filters, paging: {} }), "");
  assert.equal(chatSearchPagePath({ records: [{ id: 1 }], filters, paging: { scope: "council" } }), "");
  assert.equal(chatSearchPagePath({ records: [{ id: 1 }], filters, paging: { region: "six" } }), "");
  assert.equal(
    chatSearchPagePath({ records: [{ id: 1 }], filters: { q: "", jurisdiction: "", kind: "", from: "", to: "" }, paging: {} }),
    "",
  );
});

test("ask page renders the search-page link with next/link", () => {
  assert.ok(page.includes('import Link from "next/link";'), "page.js imports next/link");
  assert.ok(page.includes("chatSearchPagePath(turn.data)"), "page.js computes the search path from turn data");
  assert.ok(page.includes("到查詢頁看相同條件的所有紀錄"), "page.js renders the search link label");
});
