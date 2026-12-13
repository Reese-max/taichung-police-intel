import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildAskAnswer, COUNCIL_QA_NOTE }
  from "../../../workers/query-gateway/src/national-answer.js";

const RECORDS = [
  { id: 1, kind: "council_qa", jurisdiction: "桃園市", proposer: "陳雅倫", title: "陳雅倫議員問警察局：詐騙", event_date: "2026-09-10", case_number: "警察局工作報告及說明", authority: null, outcome: "甲答" },
  { id: 2, kind: "council_qa", jurisdiction: "桃園市", proposer: "林大同", title: "林大同議員問警察局：交通", event_date: "2026-10-01", case_number: "市政總質詢", authority: null, outcome: "乙答" },
  { id: 3, kind: "council_qa", jurisdiction: "桃園市", proposer: "陳雅倫", title: "陳雅倫議員問警察局：監視器", event_date: "2026-09-05", case_number: "警察局工作報告及說明", authority: null, outcome: "丙答" },
  { id: 5, kind: "council_qa", jurisdiction: "桃園市", proposer: "陳雅倫", title: "陳雅倫議員問警察局：酒駕", event_date: "2026-08-01", case_number: "市政總質詢", authority: null, outcome: "丁答" },
];

const qaSentence = (councilor, meeting_type) => buildAskAnswer(RECORDS, { total: 4, asks_interpellation: true, filters: {}, councilor, meeting_type })
  .sentences.find(sentence => sentence.text.startsWith("質詢問答（依日期由新到舊）："));

test("buildAskAnswer limits the council_qa excerpt to the named councilor's records", () => {
  assert.deepEqual(qaSentence("陳雅倫", undefined), {
    text: "質詢問答（依日期由新到舊）：只計陳雅倫議員的 3 筆；"
      + "2026-09-10「陳雅倫議員問警察局：詐騙」，警察局答「甲答」；"
      + "2026-09-05「陳雅倫議員問警察局：監視器」，警察局答「丙答」；"
      + "2026-08-01「陳雅倫議員問警察局：酒駕」，警察局答「丁答」。"
      + COUNCIL_QA_NOTE,
    record_ids: [1, 3, 5],
  });
});

test("buildAskAnswer combines the councilor scope with the meeting type filter", () => {
  assert.deepEqual(qaSentence(" 陳雅倫 ", "工作報告"), {
    text: "質詢問答（依日期由新到舊）：只計陳雅倫議員、案號含「工作報告」的 2 筆；"
      + "2026-09-10「陳雅倫議員問警察局：詐騙」，警察局答「甲答」；"
      + "2026-09-05「陳雅倫議員問警察局：監視器」，警察局答「丙答」。"
      + COUNCIL_QA_NOTE,
    record_ids: [1, 3],
  });
});

test("buildAskAnswer keeps the councilor scope when no record matches the meeting type", () => {
  assert.deepEqual(qaSentence("陳雅倫", "業務質詢"), qaSentence("陳雅倫", undefined));
});

test("buildAskAnswer keeps the full council_qa pool when the councilor is absent or unmatched", () => {
  const expected = {
    text: "質詢問答（依日期由新到舊）："
      + "2026-10-01「林大同議員問警察局：交通」，警察局答「乙答」；"
      + "2026-09-10「陳雅倫議員問警察局：詐騙」，警察局答「甲答」；"
      + "2026-09-05「陳雅倫議員問警察局：監視器」，警察局答「丙答」。"
      + COUNCIL_QA_NOTE,
    record_ids: [2, 1, 3],
  };
  for (const councilor of ["王小明", undefined, null, "", "   "]) {
    assert.deepEqual(qaSentence(councilor, undefined), expected);
  }
});

test("national-ask passes the councilor name parsed from the question into buildAskAnswer", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.match(source, /buildAskAnswer\(result\.records, \{[^\n]*councilor: councilorName/);
});
