import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chatCityLawLinks, CITY_LAW_LINKS } from "../lib/national-chat.js";

const askPage = readFileSync(fileURLToPath(new URL("../app/national/ask/page.js", import.meta.url)), "utf8");

const law = { sentences: [{ text: "本站目前還沒有收錄法規條文與函釋，法規內容請以全國法規資料庫等官方法規網站為準。", record_ids: [] }] };

test("chatCityLawLinks returns the asked city's official regulation system", () => {
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: "臺中市" }), [
    { label: "臺中市政府警察局主管法規（警察類）", url: "https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M&CategoryID=0313" },
    { label: "臺中市政府主管法規共用系統", url: "https://law.taichung.gov.tw/" },
  ]);
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: "新北市" }), [
    { label: "新北市政府警察局主管法規（警政類）", url: "https://web.law.ntpc.gov.tw/Scripts/Query2.aspx?no=C012&name=%E8%AD%A6%E6%94%BF%E9%A1%9E" },
    { label: "新北市政府電子法規查詢系統", url: "https://web.law.ntpc.gov.tw/" },
  ]);
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: "臺南市" }), [
    { label: "臺南市政府主管法規共用系統", url: "https://law01.tainan.gov.tw/GLRSNEWSOUT/" },
  ]);
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: "高雄市" }), [
    { label: "高雄市政府警察局主管法規", url: "https://outlaw.kcg.gov.tw/LawCategoryContentList.aspx?CategoryID=08" },
    { label: "高雄市政府主管法規共用系統", url: "https://outlaw.kcg.gov.tw/" },
  ]);
});

test("chatCityLawLinks normalizes 台 and surrounding whitespace", () => {
  const links = [
    { label: "臺中市政府警察局主管法規（警察類）", url: "https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M&CategoryID=0313" },
    { label: "臺中市政府主管法規共用系統", url: "https://law.taichung.gov.tw/" },
  ];
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: "台中市" }), links);
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: " 臺中市 " }), links);
});

test("chatCityLawLinks returns no link for unlisted or missing jurisdictions", () => {
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: "臺北市" }), []);
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: "桃園市" }), []);
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: "" }), []);
  assert.deepEqual(chatCityLawLinks(law, {}), []);
  assert.deepEqual(chatCityLawLinks(law, null), []);
  assert.deepEqual(chatCityLawLinks(law, undefined), []);
  assert.deepEqual(Object.keys(CITY_LAW_LINKS).sort(), ["新北市", "臺中市", "臺南市", "高雄市"].sort());
});

test("chatCityLawLinks requires the uncovered-law note and a valid answer", () => {
  const stats = { sentences: [{ text: "本站目前還沒有收錄警政統計數字，請以官方通報為準。", record_ids: [] }] };
  assert.deepEqual(chatCityLawLinks(stats, { jurisdiction: "臺中市" }), []);
  assert.deepEqual(chatCityLawLinks(null, { jurisdiction: "臺中市" }), []);
  assert.deepEqual(chatCityLawLinks({}, { jurisdiction: "臺中市" }), []);
  assert.deepEqual(chatCityLawLinks({ sentences: "x" }, { jurisdiction: "臺中市" }), []);
});

test("chatCityLawLinks also matches the law-order note", () => {
  const lawOrder = { sentences: [{ text: "本站目前還沒有收錄法規條文全文與函釋，只收錄內政部警政署發布的法規命令與法規草案預告的標題、日期與摘要；條文內容請開啟下列官方原文查證。", record_ids: [] }] };
  assert.deepEqual(chatCityLawLinks(lawOrder, { jurisdiction: "高雄市" }), [
    { label: "高雄市政府警察局主管法規", url: "https://outlaw.kcg.gov.tw/LawCategoryContentList.aspx?CategoryID=08" },
    { label: "高雄市政府主管法規共用系統", url: "https://outlaw.kcg.gov.tw/" },
  ]);
});

test("ask page appends city law links to the footer official links", () => {
  assert.ok(askPage.includes("chatCityLawLinks(turn.data.answer, turn.data.filters)"));
  assert.ok(askPage.includes("chatAnswerFooter(turn.data.answer)"));
  assert.ok(askPage.includes("officialLinks.map("));
});
