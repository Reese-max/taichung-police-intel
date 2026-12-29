import assert from "node:assert/strict";
import test from "node:test";
import { emptyResultHintSentence, EMPTY_COVERAGE_NOTE, NATIONAL_JURISDICTION_SUGGESTION, LY_JURISDICTION_SUGGESTION } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("jurisdiction suggestion constants match the specified wording", () => {
  assert.equal(NATIONAL_JURISDICTION_SUGGESTION, "拿掉轄區「全國」，改查各縣市與中央機關的全部紀錄");
  assert.equal(LY_JURISDICTION_SUGGESTION, "拿掉「立法院」限制，改查議會質詢、採購與警政署等全部紀錄");
});

test("emptyResultHintSentence explains what dropping 全國 jurisdiction searches", () => {
  const result = emptyResultHintSentence({ q: "無人機", jurisdiction: "全國" });
  assert.deepEqual(result,
    { text: "可以改這樣問：換較短的關鍵字或同義詞（原關鍵字「無人機」）；" + NATIONAL_JURISDICTION_SUGGESTION + "。" + EMPTY_COVERAGE_NOTE, record_ids: [] });
  assert.ok(!result.text.includes("改查全國"));
});

test("emptyResultHintSentence explains what dropping 立法院 jurisdiction searches", () => {
  assert.deepEqual(emptyResultHintSentence({ q: "詐騙", jurisdiction: "立法院" }),
    { text: "可以改這樣問：換較短的關鍵字或同義詞（原關鍵字「詐騙」）；" + LY_JURISDICTION_SUGGESTION + "。" + EMPTY_COVERAGE_NOTE, record_ids: [] });
});

test("emptyResultHintSentence still prefers jurisdiction over the six-municipalities region", () => {
  const { text } = emptyResultHintSentence({ jurisdiction: "全國", region: "six" });
  assert.ok(text.includes(NATIONAL_JURISDICTION_SUGGESTION));
  assert.ok(!text.includes("拿掉六都限制"));
});

test("emptyResultHintSentence keeps the generic 改查全國 wording for other jurisdictions", () => {
  assert.ok(emptyResultHintSentence({ q: "酒駕", jurisdiction: "臺中市" }).text.includes("拿掉轄區「臺中市」改查全國"));
});
