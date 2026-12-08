import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer, COUNCIL_INTERPELLATION_NOTE, councilInterpellationFoundNote }
  from "../../../workers/query-gateway/src/national-answer.js";

test("buildAskAnswer reports listed council transcript records instead of the missing note", () => {
  const records = [{ id: 1, kind: "council_transcript", jurisdiction: "桃園市", title: "第20次會議：警察局工作報告及說明", event_date: "2026-09-23" }];
  const answer = buildAskAnswer(records, { total: 1, total_capped: false, asks_interpellation: true, filters: { q: "監視器", jurisdiction: "桃園市" } });
  assert.equal(answer.sentences[0].text, "共找到 1 筆符合條件的紀錄，本頁列出 1 筆。本頁含 1 筆縣市議會質詢紀錄，內容請以官方原文為準。");
  assert.ok(answer.sentences.every(sentence => !sentence.text.includes(COUNCIL_INTERPELLATION_NOTE)));
});

test("buildAskAnswer counts only council interpellation kinds in the note", () => {
  const records = [
    { id: 1, kind: "bill", jurisdiction: "新北市", title: "a", event_date: "2026-01-01" },
    { id: 2, kind: "council_written_interpellation", jurisdiction: "新北市", title: "b", event_date: "2026-02-01" },
  ];
  const answer = buildAskAnswer(records, { total: 2, total_capped: false, asks_interpellation: true, filters: { q: "酒駕" } });
  assert.ok(answer.sentences[0].text.endsWith(councilInterpellationFoundNote(1)));
});

test("buildAskAnswer appends the missing note when no listed record is a council interpellation", () => {
  const records = [{ id: 1, kind: "bill", jurisdiction: "臺中市", title: "a", event_date: "2026-01-01" }];
  const answer = buildAskAnswer(records, { total: 1, total_capped: false, asks_interpellation: true, filters: { q: "酒駕", jurisdiction: "臺中市" } });
  assert.ok(answer.sentences[0].text.endsWith(COUNCIL_INTERPELLATION_NOTE));
  assert.ok(COUNCIL_INTERPELLATION_NOTE.includes("本頁結果沒有縣市議會質詢紀錄"));
});

test("buildAskAnswer appends the missing note to the empty-result sentence", () => {
  assert.deepEqual(
    buildAskAnswer([], { asks_interpellation: true, filters: { q: "酒駕", jurisdiction: "高雄市" } }).sentences,
    [{ text: "查詢條件：關鍵字「酒駕」、轄區 高雄市；查不到符合條件的紀錄。" + COUNCIL_INTERPELLATION_NOTE, record_ids: [] }]);
});

test("buildAskAnswer stays silent about council interpellation when asks_interpellation is false", () => {
  const records = [{ id: 1, kind: "council_transcript", jurisdiction: "桃園市", title: "第20次會議：警察局工作報告及說明", event_date: "2026-09-23" }];
  const answer = buildAskAnswer(records, { total: 1, total_capped: false, asks_interpellation: false, filters: { q: "監視器", jurisdiction: "桃園市" } });
  assert.ok(answer.sentences.every(sentence => !sentence.text.includes("縣市議會質詢紀錄")));
});

test("buildAskAnswer stays silent about council interpellation for 立法院-only filters", () => {
  const records = [{ id: 1, kind: "council_transcript", jurisdiction: "桃園市", title: "第20次會議：警察局工作報告及說明", event_date: "2026-09-23" }];
  const answer = buildAskAnswer(records, { total: 1, total_capped: false, asks_interpellation: true, filters: { q: "監視器", jurisdiction: "立法院" } });
  assert.ok(answer.sentences.every(sentence => !sentence.text.includes("縣市議會質詢紀錄")));
});

test("buildAskAnswer treats a non-string kind as non-interpellation", () => {
  const records = [{ id: 1, kind: 42, jurisdiction: "桃園市", title: "a", event_date: "2026-09-23" }];
  const answer = buildAskAnswer(records, { total: 1, total_capped: false, asks_interpellation: true, filters: { q: "監視器", jurisdiction: "桃園市" } });
  assert.ok(answer.sentences[0].text.endsWith(COUNCIL_INTERPELLATION_NOTE));
});
