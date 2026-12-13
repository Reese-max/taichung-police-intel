import assert from "node:assert/strict";
import test from "node:test";
import { uncoveredSourceNotes, uncoveredSourceSentence, emptyResultHintSentence, UNCOVERED_LAW_NOTE, UNCOVERED_STATS_NOTE, UNCOVERED_RECORDS_NOTE, UNCOVERED_LAW_KEYWORDS } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredSourceNotes flags everyday penalty phrasings", () => {
  assert.equal(uncoveredSourceNotes("酒駕怎麼罰？"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("無照駕駛罰多少錢"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("妨害秩序要怎麼處罰"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("拒絕酒測如何處罰"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("騎車滑手機會被罰嗎"), UNCOVERED_LAW_NOTE);
});

test("uncoveredSourceNotes flags everyday legal-basis phrasings", () => {
  assert.equal(uncoveredSourceNotes("盤查是依據哪一條法律"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("攔停是依據哪條法律"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("臨檢是依據第幾條"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("警察攔停的法源"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("這樣違反哪個法律"), UNCOVERED_LAW_NOTE);
});

test("uncoveredSourceNotes joins law and statistics notes", () => {
  assert.equal(uncoveredSourceNotes("酒駕怎麼罰？詐騙統計"), UNCOVERED_LAW_NOTE + UNCOVERED_STATS_NOTE);
});

test("uncoveredSourceNotes stays silent for council questions", () => {
  assert.equal(uncoveredSourceNotes("臺中市議會議員最近質詢警察局哪些詐騙議題？"), "");
  assert.equal(uncoveredSourceNotes("科技執法罰款收入怎麼用"), "");
  assert.equal(uncoveredSourceNotes("臺中市議員質詢過哪一條道路的測速照相？"), "");
  assert.equal(uncoveredSourceNotes("立法院最近有哪些和警察職權相關的議案？"), "");
  assert.equal(uncoveredSourceNotes("臺中市議會監視器的提案"), "");
});

test("emptyResultHintSentence appends the law note", () => {
  assert.ok(emptyResultHintSentence({}, "酒駕怎麼罰？").text.includes(UNCOVERED_LAW_NOTE));
});

test("uncoveredSourceSentence adds the records note for non-law records", () => {
  assert.deepEqual(
    uncoveredSourceSentence("拒絕酒測如何處罰", [{ id: 4, kind: "council_qa" }]),
    { text: UNCOVERED_LAW_NOTE + UNCOVERED_RECORDS_NOTE, record_ids: [] }
  );
});

test("UNCOVERED_LAW_KEYWORDS keeps the original entries and adds new ones", () => {
  assert.deepEqual(UNCOVERED_LAW_KEYWORDS.slice(0, 9), ["法規", "條文", "法條", "罰則", "函釋", "罰鍰", "自治條例", "施行細則", "法律依據"]);
  for (const keyword of ["怎麼罰", "罰多少", "怎麼處罰", "如何處罰", "會被罰", "哪一條法", "哪條法", "第幾條", "法源", "違反哪"]) {
    assert.ok(UNCOVERED_LAW_KEYWORDS.includes(keyword), keyword);
  }
});
