import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer, FOLLOWUP_PHRASES, FOLLOWUP_NOTE }
  from "../../../workers/query-gateway/src/national-answer.js";

const answer = outcome => buildAskAnswer(
  [{ id: 1, kind: "council_qa", jurisdiction: "臺中市", title: "王明哲議員問警察局：監視器", event_date: "2026-05-20", proposer: "王明哲", authority: "警察局", outcome }],
  { total: 1, asks_interpellation: true, filters: {} });

const followupSentence = result =>
  result.sentences.find(entry => entry.text.startsWith("答復中含會後追蹤承諾"));

test("FOLLOWUP_PHRASES is frozen, unique, python-mirrored first, gateway pledges last", () => {
  assert.ok(Object.isFrozen(FOLLOWUP_PHRASES));
  assert.equal(new Set(FOLLOWUP_PHRASES).size, FOLLOWUP_PHRASES.length);
  assert.deepEqual(FOLLOWUP_PHRASES.slice(0, 10), ["會後提供", "會後補充", "書面資料", "書面答復", "書面回復", "專案報告", "送市府研究", "研究辦理", "再向議員報告", "儘速改善"]);
  assert.deepEqual(FOLLOWUP_PHRASES.slice(10), ["會後再提供", "提供議員", "會後向議員報告", "會後說明", "補充資料", "另行提供"]);
});

test("buildAskAnswer detects 會後再提供 and 提供議員 delivery pledges", () => {
  const sentence = followupSentence(answer("相關數據會後再提供，並提供議員參考"));
  assert.ok(sentence.text.startsWith("答復中含會後追蹤承諾的 1 筆"));
  assert.ok(sentence.text.includes("（承諾用語：會後再提供、提供議員）"));
  assert.deepEqual(sentence.record_ids, [1]);
  assert.ok(sentence.text.endsWith(FOLLOWUP_NOTE));
});

test("buildAskAnswer detects 補充資料 and 另行提供 delivery pledges", () => {
  const sentence = followupSentence(answer("本局另行提供補充資料"));
  assert.ok(sentence.text.includes("（承諾用語：補充資料、另行提供）"));
});

test("buildAskAnswer detects 會後向議員報告 and 會後說明 delivery pledges", () => {
  const report = followupSentence(answer("會後向議員報告"));
  assert.ok(report.text.includes("（承諾用語：會後向議員報告）"));
  assert.ok(!report.text.includes("再向議員報告"));
  const brief = followupSentence(answer("細節會後說明"));
  assert.ok(brief.text.includes("（承諾用語：會後說明）"));
});

test("buildAskAnswer pushes no follow-up sentence for outcomes without pledges", () => {
  const result = answer("持續加強取締");
  assert.ok(result.sentences.every(entry => !entry.text.startsWith("答復中含會後追蹤承諾")));
});
