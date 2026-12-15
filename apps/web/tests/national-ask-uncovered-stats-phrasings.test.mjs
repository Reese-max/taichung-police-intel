import assert from "node:assert/strict";
import test from "node:test";
import { uncoveredSourceNotes, emptyResultHintSentence, UNCOVERED_STATS_NOTE, UNCOVERED_STATS_KEYWORDS, STATS_BULLETIN_SUGGESTION } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredSourceNotes flags officer statistics phrasings", () => {
  assert.equal(uncoveredSourceNotes("臺中市詐騙破案率"), UNCOVERED_STATS_NOTE);
  assert.equal(uncoveredSourceNotes("去年竊盜案件數"), UNCOVERED_STATS_NOTE);
  assert.equal(uncoveredSourceNotes("住宅竊盜發生率"), UNCOVERED_STATS_NOTE);
  assert.equal(uncoveredSourceNotes("今年交通事故死亡人數"), UNCOVERED_STATS_NOTE);
  assert.equal(uncoveredSourceNotes("酒駕事故受傷人數"), UNCOVERED_STATS_NOTE);
});

test("uncoveredSourceNotes stays silent for non-statistics questions", () => {
  assert.equal(uncoveredSourceNotes("臺中市議會監視器的提案"), "");
  assert.equal(uncoveredSourceNotes("臺中市議會吳佩芸議員質詢過哪些議題？"), "");
});

test("old keywords are kept", () => {
  for (const keyword of ["統計", "犯罪率", "破獲率", "發生件數", "破獲件數", "發生數"]) {
    assert.ok(UNCOVERED_STATS_KEYWORDS.includes(keyword), keyword);
  }
});

test("emptyResultHintSentence suggests stats bulletin and adds note for stats phrasings", () => {
  const hint = emptyResultHintSentence({ q: "詐騙" }, "臺中市詐騙破案率", null);
  assert.ok(hint.text.includes(STATS_BULLETIN_SUGGESTION));
  assert.ok(hint.text.includes(UNCOVERED_STATS_NOTE));
  assert.deepEqual(hint.record_ids, []);
});

test("emptyResultHintSentence keeps stats_bulletin kind guard", () => {
  const hint = emptyResultHintSentence({ kind: "stats_bulletin" }, "警政統計通報的破案率", null);
  assert.ok(!hint.text.includes(STATS_BULLETIN_SUGGESTION));
});
