import assert from "node:assert/strict";
import test from "node:test";

import { uncoveredSourceLinks, UNCOVERED_SOURCE_LINKS } from "../lib/national-search.js";

test("law marker yields the MOI police-category law link after the NPA law link", () => {
  assert.deepEqual(
    uncoveredSourceLinks([{ text: "本站目前還沒有收錄法規條文與函釋，法規內容請以全國法規資料庫等官方法規網站為準。", record_ids: [] }]),
    [
      { label: "全國法規資料庫（法務部）", url: "https://law.moj.gov.tw/" },
      { label: "全國警察法規（內政部警政署）", url: "https://www.npa.gov.tw/ch/app/folder/622" },
      { label: "內政部主管法規（警政分類）", url: "https://glrs.moi.gov.tw/LawCategoryContentList.aspx?CategoryID=10" },
    ],
  );
});

test("statistics marker alone yields no MOI police-category law link", () => {
  const links = uncoveredSourceLinks([{ text: "本站目前還沒有收錄警政統計數字，統計請以內政部警政署公布的官方統計為準。", record_ids: [] }]);
  assert.ok(!links.some(link => link.url.includes("glrs.moi.gov.tw")));
});

test("law marker repeated in two sentences yields the MOI link exactly once", () => {
  const links = uncoveredSourceLinks([
    { text: "本站目前還沒有收錄法規條文與函釋。", record_ids: [] },
    { text: "補充：本站目前還沒有收錄法規條文，請查官方網站。", record_ids: [] },
  ]);
  assert.equal(links.filter(link => link.url.includes("glrs.moi.gov.tw")).length, 1);
});

test("UNCOVERED_SOURCE_LINKS has five entries with a frozen MOI entry at index 2", () => {
  assert.equal(UNCOVERED_SOURCE_LINKS.length, 5);
  assert.ok(Object.isFrozen(UNCOVERED_SOURCE_LINKS[2]));
  assert.deepEqual(UNCOVERED_SOURCE_LINKS[2], {
    marker: "本站目前還沒有收錄法規條文",
    label: "內政部主管法規（警政分類）",
    url: "https://glrs.moi.gov.tw/LawCategoryContentList.aspx?CategoryID=10",
  });
});
