import test from "node:test";
import assert from "node:assert/strict";
import { standaloneFromHistory } from "../../../workers/query-gateway/src/national-ask.js";

test("standaloneFromHistory keeps the previous topic for time-only follow-ups", () => {
  assert.equal(standaloneFromHistory("那去年呢？", ["臺中市議會議員質詢過哪些詐騙議題？"]), "去年臺中市議會議員質詢過哪些詐騙議題？");
  assert.equal(standaloneFromHistory("那去年呢？", ["臺中市議會今年有哪些詐騙質詢？"]), "去年臺中市議會有哪些詐騙質詢？");
  assert.equal(standaloneFromHistory("那 2025 年呢？", ["臺中市詐騙質詢"]), "2025 年臺中市詐騙質詢");
  assert.equal(standaloneFromHistory("去年有嗎？", ["臺中市詐騙質詢"]), "去年臺中市詐騙質詢");
  assert.equal(standaloneFromHistory("那最近半年呢？", ["桃園市交通質詢"]), "最近半年桃園市交通質詢");
  assert.equal(standaloneFromHistory("那上個月呢？", ["臺中市詐騙質詢"]), "上個月臺中市詐騙質詢");
});

test("standaloneFromHistory leaves non-time follow-ups unchanged", () => {
  assert.equal(standaloneFromHistory("那交通呢？", ["臺中市詐騙質詢"]), "臺中市交通質詢");
  assert.equal(standaloneFromHistory("那高雄市呢？", ["臺中市詐騙質詢"]), "高雄市詐騙質詢");
  assert.equal(standaloneFromHistory("他們最近一次是什麼時候問的？", ["臺中市議會哪些議員質詢過酒駕？"]), "臺中市議會哪些議員質詢過酒駕？");
});
