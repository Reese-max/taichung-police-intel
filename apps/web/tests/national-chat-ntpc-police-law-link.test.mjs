import assert from "node:assert/strict";
import test from "node:test";
import { chatCityLawLinks, CITY_POLICE_LAW_LINKS } from "../lib/national-chat.js";

const law = { sentences: [{ text: "本站目前還沒有收錄法規條文與函釋，法規內容請以全國法規資料庫等官方法規網站為準。", record_ids: [] }] };

const ntpcPolice = { label: "新北市政府警察局主管法規（警政類）", url: "https://web.law.ntpc.gov.tw/Scripts/Query2.aspx?no=C012&name=%E8%AD%A6%E6%94%BF%E9%A1%9E" };
const ntpcCity = { label: "新北市政府電子法規查詢系統", url: "https://web.law.ntpc.gov.tw/" };

test("CITY_POLICE_LAW_LINKS lists Taichung, New Taipei, then Kaohsiung", () => {
  assert.deepEqual(Object.keys(CITY_POLICE_LAW_LINKS), ["臺中市", "新北市", "高雄市"]);
});

test("CITY_POLICE_LAW_LINKS New Taipei entry has exact URL and label", () => {
  assert.equal(CITY_POLICE_LAW_LINKS["新北市"].url, "https://web.law.ntpc.gov.tw/Scripts/Query2.aspx?no=C012&name=%E8%AD%A6%E6%94%BF%E9%A1%9E");
  assert.equal(CITY_POLICE_LAW_LINKS["新北市"].label, "新北市政府警察局主管法規（警政類）");
});

test("chatCityLawLinks returns New Taipei police link before city system link", () => {
  const expected = [ntpcPolice, ntpcCity];
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: "新北市" }), expected);
  assert.deepEqual(chatCityLawLinks(law, { jurisdiction: " 新北市 " }), expected);
});

test("chatCityLawLinks returns empty for non-law answer with New Taipei jurisdiction", () => {
  const stats = { sentences: [{ text: "本站目前還沒有收錄警政統計數字，請以官方通報為準。", record_ids: [] }] };
  assert.deepEqual(chatCityLawLinks(stats, { jurisdiction: "新北市" }), []);
});

test("chatCityLawLinks returns copies that do not mutate CITY_POLICE_LAW_LINKS", () => {
  const links = chatCityLawLinks(law, { jurisdiction: "新北市" });
  links[0].label = "x";
  assert.equal(CITY_POLICE_LAW_LINKS["新北市"].label, "新北市政府警察局主管法規（警政類）");
});

test("臺中市 returns the police and city links; 臺南市 still returns one link", () => {
  const taichung = chatCityLawLinks(law, { jurisdiction: "臺中市" });
  assert.equal(taichung.length, 2);
  assert.equal(taichung[0].label, "臺中市政府警察局主管法規（警察類）");
  assert.equal(taichung[1].label, "臺中市政府主管法規共用系統");

  const tainan = chatCityLawLinks(law, { jurisdiction: "臺南市" });
  assert.equal(tainan.length, 1);
  assert.equal(tainan[0].label, "臺南市政府主管法規共用系統");
});