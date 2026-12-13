import assert from "node:assert/strict";
import test from "node:test";
import { llmAnswerRecordLines } from "../../../workers/query-gateway/src/national-ask.js";

test("llmAnswerRecordLines appends the proposer segment when present", () => {
  const line = llmAnswerRecordLines([{ id: 7, event_date: "2026-03-05", jurisdiction: "高雄市", title: "警消衛環部門業務質詢", outcome: "", case_number: "第4屆", proposer: "王小明、李大華", official_url: "https://example.org/7" }]);
  assert.equal(line, "[7] 2026-03-05｜高雄市｜警消衛環部門業務質詢｜｜第4屆｜議員或提案人 王小明、李大華");
  assert.ok(!line.includes("https://"));
});

test("llmAnswerRecordLines cleans proposer whitespace and newlines", () => {
  const line = llmAnswerRecordLines([{ id: 1, case_number: "第4屆", proposer: "  陳雅倫\n林大同  " }]);
  assert.ok(line.endsWith("｜議員或提案人 陳雅倫 林大同"));
});

test("llmAnswerRecordLines clips the proposer to sixty code points", () => {
  const line = llmAnswerRecordLines([{ id: 1, case_number: "第4屆", proposer: "名".repeat(70) }]);
  assert.ok(line.includes("名".repeat(60)));
  assert.ok(!line.includes("名".repeat(61)));
});

test("llmAnswerRecordLines omits the proposer segment when absent or blank", () => {
  const cases = [
    { id: 1, case_number: "第4屆" },
    { id: 1, case_number: "第4屆", proposer: "" },
    { id: 1, case_number: "第4屆", proposer: "   " },
    { id: 1, case_number: "第4屆", proposer: null },
    { id: 1, case_number: "第4屆", proposer: 42 },
  ];
  for (const record of cases) {
    const line = llmAnswerRecordLines([record]);
    assert.ok(!line.includes("議員或提案人"));
    assert.ok(line.endsWith("｜第4屆"));
  }
});

test("llmAnswerRecordLines only marks records that have a proposer", () => {
  const lines = llmAnswerRecordLines([
    { id: 1, case_number: "第4屆", proposer: "王小明" },
    { id: 2, case_number: "第5屆" },
  ]).split("\n");
  assert.equal(lines.length, 2);
  assert.ok(lines[0].includes("議員或提案人"));
  assert.ok(!lines[1].includes("議員或提案人"));
  assert.ok(lines[1].endsWith("｜第5屆"));
});
