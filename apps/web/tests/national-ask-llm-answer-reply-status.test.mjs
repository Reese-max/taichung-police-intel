import assert from "node:assert/strict";
import test from "node:test";
import { llmAnswerRecordLines } from "../../../workers/query-gateway/src/national-ask.js";
import { replyStatusLabel } from "../../../workers/query-gateway/src/national-reply-gap.js";

test("llmAnswerRecordLines marks a Taipei written interpellation whose official page has a reply link", () => {
  const line = llmAnswerRecordLines([{ id: 5, event_date: "2026-03-05", jurisdiction: "臺北市", title: "監視器書面質詢", outcome: "", case_number: "", proposer: "王小明", kind: "council_written_interpellation", official_url: "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=123" }]);
  assert.equal(line, "[5] 2026-03-05｜臺北市｜監視器書面質詢｜｜｜議員或提案人 王小明｜答復狀態 官方頁面已附答復連結（本站未收錄答復內容）");
  assert.ok(!line.includes("https://"));
});

test("llmAnswerRecordLines marks a Taipei written interpellation without a reply link", () => {
  const line = llmAnswerRecordLines([{ id: 5, event_date: "2026-03-05", jurisdiction: "臺北市", title: "監視器書面質詢", outcome: "", case_number: "", proposer: "王小明", kind: "council_written_interpellation", official_url: "https://gaz.tcc.gov.tw/detail?id=9" }]);
  assert.ok(line.endsWith("｜答復狀態 同步時官方頁面未見答復連結（不代表市府未答復）"));
});

test("llmAnswerRecordLines marks catalog-only records with no stored reply", () => {
  const line = llmAnswerRecordLines([{ id: 8, event_date: "2026-03-05", jurisdiction: "高雄市", title: "警消衛環部門業務質詢", outcome: "", case_number: "第4屆", proposer: "王小明", kind: "council_transcript", official_url: "https://example.org/8" }]);
  assert.ok(line.endsWith("｜答復狀態 本站未收錄答復內容"));
});

test("llmAnswerRecordLines omits the status segment for records outside the reply-gap kinds", () => {
  const lines = llmAnswerRecordLines([
    { id: 1, case_number: "第4屆", kind: "council_qa", jurisdiction: "臺北市", official_url: "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=1" },
    { id: 2, case_number: "第5屆" },
  ]).split("\n");
  assert.equal(lines.length, 2);
  assert.ok(!lines[0].includes("答復狀態"));
  assert.ok(!lines[1].includes("答復狀態"));
});

test("llmAnswerRecordLines puts the status segment right after case_number when there is no proposer", () => {
  const line = llmAnswerRecordLines([{ id: 3, event_date: "2026-03-05", jurisdiction: "臺中市", title: "交通執法質詢", outcome: "", case_number: "第4屆", kind: "council_transcript" }]);
  assert.ok(line.endsWith("｜第4屆｜答復狀態 本站未收錄答復內容"));
});

test("replyStatusLabel handles non-record inputs and falls back to the gap label", () => {
  assert.equal(replyStatusLabel(null), "");
  assert.equal(replyStatusLabel([]), "");
  assert.equal(replyStatusLabel({ kind: "council_written_interpellation", jurisdiction: "臺北市", official_url: 42 }), "本站未收錄答復內容");
});
