import assert from "node:assert/strict";
import test from "node:test";
import { uncoveredSourceNotes, UNCOVERED_LAW_NOTE, UNCOVERED_STATS_NOTE, UNCOVERED_LAW_KEYWORDS, UNCOVERED_STATS_KEYWORDS } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredSourceNotes flags officer law phrasings", () => {
  assert.equal(uncoveredSourceNotes("酒駕罰鍰多少"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("臺中市自治條例"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("道路交通管理處罰條例施行細則"), UNCOVERED_LAW_NOTE);
  assert.equal(uncoveredSourceNotes("臨檢的法律依據"), UNCOVERED_LAW_NOTE);
});

test("uncoveredSourceNotes flags officer statistics phrasings", () => {
  assert.equal(uncoveredSourceNotes("詐騙破獲率"), UNCOVERED_STATS_NOTE);
  assert.equal(uncoveredSourceNotes("竊盜犯罪率"), UNCOVERED_STATS_NOTE);
  assert.equal(uncoveredSourceNotes("去年酒駕發生件數"), UNCOVERED_STATS_NOTE);
  assert.equal(uncoveredSourceNotes("毒品破獲件數"), UNCOVERED_STATS_NOTE);
  assert.equal(uncoveredSourceNotes("交通事故發生數"), UNCOVERED_STATS_NOTE);
});

test("uncoveredSourceNotes joins law and statistics notes", () => {
  assert.equal(uncoveredSourceNotes("酒駕罰鍰與犯罪率"), UNCOVERED_LAW_NOTE + UNCOVERED_STATS_NOTE);
});

test("uncoveredSourceNotes stays silent for other questions", () => {
  assert.equal(uncoveredSourceNotes("臺中市交通改善"), "");
  assert.equal(uncoveredSourceNotes("臺中市議會監視器的提案"), "");
});

test("old keywords are kept", () => {
  assert.ok(UNCOVERED_STATS_KEYWORDS.includes("統計"));
  assert.ok(UNCOVERED_LAW_KEYWORDS.includes("罰則"));
});
