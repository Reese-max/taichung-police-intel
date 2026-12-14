import assert from "node:assert/strict";
import test from "node:test";
import { leadTemplateAnswer } from "../../../workers/query-gateway/src/national-lead.js";

const q = "臺北市議會今年有哪些關於警察執法爭議的書面質詢？";
const base = [{ text: "共找到 3 筆紀錄。", record_ids: [11, 12, 13] }];
const records = [
  { id: 11, kind: "council_written_interpellation", jurisdiction: "臺北市", proposer: "徐立信", event_date: "2026-04-02", title: "萬華分局警察執法爭議案" },
  { id: 12, kind: "council_written_interpellation", jurisdiction: "臺北市", proposer: "王大明議員", event_date: "2026-10-15T00:00:00", title: "請說明員警盤查程序是否符合比例原則" },
  { id: 13, kind: "council_written_interpellation", jurisdiction: "臺北市", proposer: "", event_date: null, title: "交通違規拖吊爭議" },
];

test("written-only records lead with the newest written interpellation", () => {
  assert.deepEqual(leadTemplateAnswer(base, records, [], {}, q)[0], {
    text: "本頁有 3 筆議員書面質詢，最近一筆是 2026-10-15 王大明議員「請說明員警盤查程序是否符合比例原則」。",
    record_ids: [11, 12, 13],
  });
});

test("undated written interpellation without a proposer says the date is not labelled", () => {
  const lead = leadTemplateAnswer(base, [records[2]], [], {}, q)[0];
  assert.equal(lead.text, "本頁有 1 筆議員書面質詢，最近一筆是 日期未標示「交通違規拖吊爭議」。");
});

test("long written-interpellation titles are shortened", () => {
  const record = { id: 14, kind: "council_written_interpellation", jurisdiction: "臺北市", proposer: "徐立信", event_date: "2026-05-01", title: "監".repeat(30) };
  const lead = leadTemplateAnswer(base, [record], [], {}, q)[0];
  assert.equal(lead.text, "本頁有 1 筆議員書面質詢，最近一筆是 2026-05-01 徐立信議員「" + "監".repeat(23) + "…」。");
});

test("council Q&A records keep the existing lead", () => {
  const mixed = [records[0], { id: 21, kind: "council_qa", proposer: "林小華", event_date: "2026-01-02", title: "詐騙" }];
  const lead = leadTemplateAnswer(base, mixed, [], {}, q)[0];
  assert.ok(lead.text.startsWith("本頁有 1 筆議會"));
});

test("records without qa, bills or written interpellations keep the generic fallback", () => {
  const lead = leadTemplateAnswer(base, [{ id: 31, kind: "tender", title: "警用機車採購" }], [], {}, q)[0];
  assert.equal(lead.text, "相關紀錄包括「警用機車採購」。");
});
