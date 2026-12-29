import assert from "node:assert/strict";
import test from "node:test";

import { uncoveredSourceLinks, UNCOVERED_SOURCE_LINKS } from "../lib/national-search.js";

test("statistics marker yields the NPA statistics link and the bulletin list link", () => {
  assert.deepEqual(
    uncoveredSourceLinks([{ text: "本站目前還沒有收錄警政統計數字，統計請以內政部警政署公布的官方統計為準。", record_ids: [] }]),
    [
      { label: "警政統計（內政部警政署）", url: "https://www.npa.gov.tw/ch/app/folder/592" },
      { label: "警政統計通報（內政部警政署）", url: "https://www.npa.gov.tw/ch/app/data/list?module=wg057&id=2218" },
    ],
  );
});

test("law-only marker yields no bulletin list link", () => {
  const links = uncoveredSourceLinks([{ text: "本站目前還沒有收錄法規條文與函釋", record_ids: [] }]);
  assert.ok(!links.some(link => link.url.includes("wg057")));
});

test("statistics marker repeated in two sentences yields the bulletin link exactly once", () => {
  const links = uncoveredSourceLinks([
    { text: "本站目前還沒有收錄警政統計數字。", record_ids: [] },
    { text: "補充：本站目前還沒有收錄警政統計數字，請查官方網站。", record_ids: [] },
  ]);
  assert.equal(links.filter(link => link.url.includes("wg057")).length, 1);
});

test("UNCOVERED_SOURCE_LINKS has nine frozen entries with a distinct https url per marker", () => {
  assert.ok(Object.isFrozen(UNCOVERED_SOURCE_LINKS));
  assert.equal(UNCOVERED_SOURCE_LINKS.length, 9);
  const keys = new Set();
  for (const entry of UNCOVERED_SOURCE_LINKS) {
    assert.ok(Object.isFrozen(entry));
    assert.ok(entry.url.startsWith("https://"));
    keys.add(`${entry.marker} ${entry.url}`);
  }
  assert.equal(keys.size, UNCOVERED_SOURCE_LINKS.length);
  assert.equal(UNCOVERED_SOURCE_LINKS[4].label, "警政統計通報（內政部警政署）");
});
