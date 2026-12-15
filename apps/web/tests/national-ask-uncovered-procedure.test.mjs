import assert from "node:assert/strict";
import test from "node:test";
import { uncoveredSourceNotes, emptyResultHintSentence, UNCOVERED_LAW_NOTE, UNCOVERED_LAW_KEYWORDS, LAW_ORDER_SUGGESTION } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("UNCOVERED_LAW_KEYWORDS keeps the original 19 entries in order", () => {
  assert.deepEqual(UNCOVERED_LAW_KEYWORDS.slice(0, 19), ["法規", "條文", "法條", "罰則", "函釋", "罰鍰", "自治條例", "施行細則", "法律依據", "怎麼罰", "罰多少", "怎麼處罰", "如何處罰", "會被罰", "哪一條法", "哪條法", "第幾條", "法源", "違反哪"]);
});

test("UNCOVERED_LAW_KEYWORDS includes procedure phrasings", () => {
  for (const keyword of ["作業程序", "SOP", "sop", "作業要點", "執行要點"]) {
    assert.ok(UNCOVERED_LAW_KEYWORDS.includes(keyword), keyword);
  }
});

test("uncoveredSourceNotes flags procedure phrasings", () => {
  assert.equal(uncoveredSourceNotes("警察執行臨檢的作業程序是什麼？"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("員警處理家暴案件的SOP"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("處理家暴的sop"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("警察機關受理報案作業要點"), UNCOVERED_LAW_NOTE);
});

test("uncoveredSourceNotes stays silent for council questions", () => {
  assert.equal(uncoveredSourceNotes("臺中市議員最近質詢警察局哪些議題？"), "");
});

test("emptyResultHintSentence suggests law orders for procedure questions", () => {
  assert.ok(emptyResultHintSentence({ q: "臨檢" }, "臨檢作業程序", null).text.includes(LAW_ORDER_SUGGESTION));
});
