import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { uncoveredSourceLinks } from "../lib/national-search.js";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");

test("law marker in a sentence yields the MOJ law database link", () => {
  assert.deepEqual(
    uncoveredSourceLinks([{ text: "xx本站目前還沒有收錄法規條文與函釋", record_ids: [] }]),
    [
      { label: "全國法規資料庫（法務部）", url: "https://law.moj.gov.tw/" },
      { label: "全國警察法規（內政部警政署）", url: "https://www.npa.gov.tw/ch/app/folder/622" },
      { label: "內政部主管法規（警政分類）", url: "https://glrs.moi.gov.tw/LawCategoryContentList.aspx?CategoryID=10" },
    ],
  );
});

test("statistics marker alone yields the NPA statistics links", () => {
  assert.deepEqual(
    uncoveredSourceLinks([{ text: "本站目前還沒有收錄警政統計數字，統計請以內政部警政署公布的官方統計為準。", record_ids: [] }]),
    [
      { label: "警政統計（內政部警政署）", url: "https://www.npa.gov.tw/ch/app/folder/592" },
      { label: "警政統計通報（內政部警政署）", url: "https://www.npa.gov.tw/ch/app/data/list?module=wg057&id=2218" },
    ],
  );
});

test("both markers across sentences yield all links, law first, each at most once", () => {
  assert.deepEqual(
    uncoveredSourceLinks([
      { text: "本站目前還沒有收錄法規條文與函釋。本站目前還沒有收錄警政統計數字。", record_ids: [] },
      { text: "補充：本站目前還沒有收錄法規條文，請查官方網站。", record_ids: [] },
    ]),
    [
      { label: "全國法規資料庫（法務部）", url: "https://law.moj.gov.tw/" },
      { label: "全國警察法規（內政部警政署）", url: "https://www.npa.gov.tw/ch/app/folder/622" },
      { label: "內政部主管法規（警政分類）", url: "https://glrs.moi.gov.tw/LawCategoryContentList.aspx?CategoryID=10" },
      { label: "警政統計（內政部警政署）", url: "https://www.npa.gov.tw/ch/app/folder/592" },
      { label: "警政統計通報（內政部警政署）", url: "https://www.npa.gov.tw/ch/app/data/list?module=wg057&id=2218" },
    ],
  );
});

test("sentences without markers yield no links", () => {
  assert.deepEqual(uncoveredSourceLinks([{ text: "共找到 3 筆", record_ids: [1] }]), []);
});

test("non-array input and malformed entries yield no links", () => {
  assert.deepEqual(uncoveredSourceLinks(undefined), []);
  assert.deepEqual(uncoveredSourceLinks(null), []);
  assert.deepEqual(uncoveredSourceLinks("x"), []);
  assert.deepEqual(uncoveredSourceLinks([null, 5, { text: 7 }]), []);
});

test("national page renders official links for uncovered sources", () => {
  assert.ok(page.includes("uncoveredSourceLinks"));
  assert.ok(page.includes("national-answer-official-links"));
  assert.ok(page.includes("查官方網站："));
});
