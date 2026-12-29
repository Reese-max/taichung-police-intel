import assert from "node:assert/strict";
import test from "node:test";

import { uncoveredSourceLinks, UNCOVERED_SOURCE_LINKS } from "../lib/national-search.js";

test("law marker yields the MOJ law database link, the NPA police-law link and the MOI police-law link", () => {
  assert.deepEqual(
    uncoveredSourceLinks([{ text: "本站目前還沒有收錄法規條文與函釋，法規內容請以全國法規資料庫等官方法規網站為準。", record_ids: [] }]),
    [
      { label: "全國法規資料庫（法務部）", url: "https://law.moj.gov.tw/" },
      { label: "全國警察法規（內政部警政署）", url: "https://www.npa.gov.tw/ch/app/folder/622" },
      { label: "內政部主管法規（警政分類）", url: "https://glrs.moi.gov.tw/LawCategoryContentList.aspx?CategoryID=10" },
    ],
  );
});

test("statistics marker alone yields the NPA statistics links, no NPA law link", () => {
  assert.deepEqual(
    uncoveredSourceLinks([{ text: "本站目前還沒有收錄警政統計數字，統計請以內政部警政署公布的官方統計為準。", record_ids: [] }]),
    [
      { label: "警政統計（內政部警政署）", url: "https://www.npa.gov.tw/ch/app/folder/592" },
      { label: "警政統計通報（內政部警政署）", url: "https://www.npa.gov.tw/ch/app/data/list?module=wg057&id=2218" },
    ],
  );
});

test("repeated markers across sentences yield each link once, law links first", () => {
  const links = uncoveredSourceLinks([
    { text: "本站目前還沒有收錄法規條文與函釋。本站目前還沒有收錄警政統計數字。", record_ids: [] },
    { text: "補充：本站目前還沒有收錄法規條文，且本站目前還沒有收錄警政統計數字。", record_ids: [] },
  ]);
  assert.equal(links.length, 5);
  assert.deepEqual(
    links.map(link => link.url),
    [
      "https://law.moj.gov.tw/",
      "https://www.npa.gov.tw/ch/app/folder/622",
      "https://glrs.moi.gov.tw/LawCategoryContentList.aspx?CategoryID=10",
      "https://www.npa.gov.tw/ch/app/folder/592",
      "https://www.npa.gov.tw/ch/app/data/list?module=wg057&id=2218",
    ],
  );
});

test("UNCOVERED_SOURCE_LINKS entries are frozen with a distinct https url per marker", () => {
  assert.ok(Object.isFrozen(UNCOVERED_SOURCE_LINKS));
  const keys = new Set();
  for (const entry of UNCOVERED_SOURCE_LINKS) {
    assert.ok(Object.isFrozen(entry));
    assert.ok(entry.url.startsWith("https://"));
    const key = `${entry.marker} ${entry.url}`;
    assert.ok(!keys.has(key));
    keys.add(key);
  }
});
