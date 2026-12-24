import assert from "node:assert/strict";
import test from "node:test";
import { chatCityLawLinks, CITY_POLICE_LAW_LINKS } from "../lib/national-chat.js";

const law = { sentences: [{ text: "本站目前還沒有收錄法規條文與函釋，法規內容請以全國法規資料庫等官方法規網站為準。", record_ids: [] }] };

const taichungLinks = [
  { label: "臺中市政府警察局主管法規（警察類）", url: "https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M&CategoryID=0313" },
  { label: "臺中市政府主管法規共用系統", url: "https://law.taichung.gov.tw/" },
];

test("CITY_POLICE_LAW_LINKS lists Taichung first", () => {
  assert.deepEqual(Object.keys(CITY_POLICE_LAW_LINKS), ["臺中市", "新北市", "高雄市"]);
});

test("CITY_POLICE_LAW_LINKS Taichung entry has exact URL and label", () => {
  assert.deepEqual(CITY_POLICE_LAW_LINKS["臺中市"], {
    label: "臺中市政府警察局主管法規（警察類）",
    url: "https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M&CategoryID=0313",
  });
});

test("chatCityLawLinks puts the Taichung police link before the city system link", () => {
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: "臺中市" }), taichungLinks);
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: "台中市" }), taichungLinks);
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: " 臺中市 " }), taichungLinks);
});

test("chatCityLawLinks returns empty for non-law answer with Taichung jurisdiction", () => {
  const stats = { sentences: [{ text: "本站目前還沒有收錄警政統計數字，請以官方通報為準。", record_ids: [] }] };
  assert.deepEqual(chatCityLawLinks(stats, { jurisdiction: "臺中市" }), []);
});

test("chatCityLawLinks returns copies that do not mutate CITY_POLICE_LAW_LINKS", () => {
  const links = chatCityLawLinks(law, { jurisdiction: "臺中市" });
  links[0].label = "x";
  assert.equal(CITY_POLICE_LAW_LINKS["臺中市"].label, "臺中市政府警察局主管法規（警察類）");
});

test("chatCityLawLinks keeps a single city link for Tainan", () => {
  const links = chatCityLawLinks(law, { jurisdiction: "臺南市" });
  assert.equal(links.length, 1);
  assert.equal(links[0].url, "https://law01.tainan.gov.tw/GLRSNEWSOUT/");
});
