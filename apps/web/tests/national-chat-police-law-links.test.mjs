import assert from "node:assert/strict";
import test from "node:test";
import { chatCityLawLinks, CITY_LAW_LINKS, CITY_POLICE_LAW_LINKS } from "../lib/national-chat.js";

const law = { sentences: [{ text: "本站目前還沒有收錄法規條文與函釋，法規內容請以全國法規資料庫等官方法規網站為準。", record_ids: [] }] };

const kaohsiungLinks = [
  { label: "高雄市政府警察局主管法規", url: "https://outlaw.kcg.gov.tw/LawCategoryContentList.aspx?CategoryID=08" },
  { label: "高雄市政府主管法規共用系統", url: "https://outlaw.kcg.gov.tw/" },
];

test("CITY_POLICE_LAW_LINKS lists the Kaohsiung police bureau regulation list", () => {
  assert.deepEqual(Object.keys(CITY_POLICE_LAW_LINKS), ["新北市", "高雄市"]);
  assert.equal(CITY_POLICE_LAW_LINKS["高雄市"].url, "https://outlaw.kcg.gov.tw/LawCategoryContentList.aspx?CategoryID=08");
});

test("chatCityLawLinks puts the Kaohsiung police link before the city system link", () => {
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: "高雄市" }), kaohsiungLinks);
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: " 高雄市 " }), kaohsiungLinks);
});

test("chatCityLawLinks keeps a single city link for cities without a police list", () => {
  for (const city of ["臺中市", "臺南市"]) {
    const links = chatCityLawLinks(law, { jurisdiction: city });
    assert.equal(links.length, 1);
    assert.equal(links[0].url, CITY_LAW_LINKS[city].url);
  }
});

test("chatCityLawLinks returns no link for cities missing from CITY_LAW_LINKS", () => {
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: "臺北市" }), []);
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: "桃園市" }), []);
});

test("chatCityLawLinks still requires the uncovered-law note for the police link", () => {
  const stats = { sentences: [{ text: "本站目前還沒有收錄警政統計數字，請以官方通報為準。", record_ids: [] }] };
  assert.deepEqual(chatCityLawLinks(stats, { jurisdiction: "高雄市" }), []);
});

test("chatCityLawLinks returns copies that do not mutate CITY_POLICE_LAW_LINKS", () => {
  const links = chatCityLawLinks(law, { jurisdiction: "高雄市" });
  links[0].label = "x";
  assert.equal(CITY_POLICE_LAW_LINKS["高雄市"].label, "高雄市政府警察局主管法規");
});
