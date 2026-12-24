import assert from "node:assert/strict";
import test from "node:test";
import { uncoveredSourceNotes, emptyResultHintSentence, UNCOVERED_LAW_NOTE, UNCOVERED_LAW_KEYWORDS, LAW_ORDER_SUGGESTION } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("UNCOVERED_LAW_KEYWORDS keeps the original 24 entries in order", () => {
  assert.deepEqual(UNCOVERED_LAW_KEYWORDS.slice(0, 24), ["法規", "條文", "法條", "罰則", "函釋", "罰鍰", "自治條例", "施行細則", "法律依據", "怎麼罰", "罰多少", "怎麼處罰", "如何處罰", "會被罰", "哪一條法", "哪條法", "第幾條", "法源", "違反哪", "作業程序", "SOP", "sop", "作業要點", "執行要點"]);
});

test("UNCOVERED_LAW_KEYWORDS includes the which-law phrasings", () => {
  for (const keyword of ["違反什麼法", "依什麼法", "依據什麼法", "根據什麼法", "法律規定"]) {
    assert.ok(UNCOVERED_LAW_KEYWORDS.includes(keyword), keyword);
  }
});

test("uncoveredSourceNotes flags which-law phrasings", () => {
  assert.equal(uncoveredSourceNotes("無照駕駛違反什麼法？"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("攔停盤查依什麼法？"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("強制驗酒是依據什麼法？"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("噪音擾鄰根據什麼法開罰？"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("警察臨檢的法律規定是什麼？"), UNCOVERED_LAW_NOTE);
});

test("emptyResultHintSentence adds the law suggestion and note", () => {
  const hint = emptyResultHintSentence({ q: "臨檢" }, "警察臨檢的法律規定是什麼？", "");
  assert.ok(hint.text.includes(LAW_ORDER_SUGGESTION));
  assert.ok(hint.text.includes(UNCOVERED_LAW_NOTE));
});

test("uncoveredSourceNotes stays silent for council and bill questions", () => {
  assert.equal(uncoveredSourceNotes("臺中市議員最近質詢警察局哪些議題？"), "");
  assert.equal(uncoveredSourceNotes("新北市議會議員最常問警察局哪些主題？"), "");
  assert.equal(uncoveredSourceNotes("立法院最近有什麼法律案提到警察？"), "");
});
