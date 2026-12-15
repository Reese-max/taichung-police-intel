import assert from "node:assert/strict";
import test from "node:test";
import { leadTemplateAnswer } from "../../../workers/query-gateway/src/national-lead.js";

const base = [{ text: "共找到 3 筆紀錄。", record_ids: [11, 12, 15] }];
const A = { id: 11, kind: "council_written_interpellation", jurisdiction: "臺北市", proposer: "徐立信", event_date: "2026-04-02", title: "萬華分局警察執法爭議案" };
const B = { id: 12, kind: "council_written_interpellation", jurisdiction: "臺北市", proposer: "王大明議員", event_date: "2026-10-15T00:00:00", title: "請說明員警盤查程序是否符合比例原則" };
const C = { id: 15, kind: "council_written_interpellation", jurisdiction: "臺北市", proposer: "徐立信議員", event_date: "2026-06-20", title: "萬華分局巡邏警力配置" };
const councilorQ = "臺北市議會徐立信議員對萬華分局提過什麼質詢？";

test("written lead scopes to the councilor named in the question", () => {
  assert.deepStrictEqual(leadTemplateAnswer(base, [A, B, C], [], {}, councilorQ)[0], {
    text: "本頁有 2 筆徐立信議員的書面質詢，最近一筆是 2026-06-20「萬華分局巡邏警力配置」。",
    record_ids: [11, 15],
  });
});

test("question without a councilor name keeps the page-wide newest written interpellation", () => {
  assert.deepStrictEqual(leadTemplateAnswer(base, [A, B, C], [], {}, "臺北市議會今年有哪些關於警察執法爭議的書面質詢？")[0], {
    text: "本頁有 3 筆議員書面質詢，最近一筆是 2026-10-15 王大明議員「請說明員警盤查程序是否符合比例原則」。",
    record_ids: [11, 12, 15],
  });
});

test("a councilor absent from written proposers is ignored", () => {
  assert.deepStrictEqual(leadTemplateAnswer(base, [A, B, C], [], {}, "張三議員問過哪些書面質詢？")[0], {
    text: "本頁有 3 筆議員書面質詢，最近一筆是 2026-10-15 王大明議員「請說明員警盤查程序是否符合比例原則」。",
    record_ids: [11, 12, 15],
  });
});

test("multi-name proposer matches any listed councilor", () => {
  const D = { id: 16, kind: "council_written_interpellation", proposer: "張美玲、陳志強議員", event_date: "2026-01-05", title: "警察執法錄影規範" };
  assert.deepStrictEqual(leadTemplateAnswer(base, [B, D], [], {}, "陳志強議員問過哪些書面質詢？")[0], {
    text: "本頁有 1 筆陳志強議員的書面質詢，最近一筆是 2026-01-05「警察執法錄影規範」。",
    record_ids: [16],
  });
});

test("undated scoped written interpellation says the date is not labelled", () => {
  const E = { id: 17, kind: "council_written_interpellation", proposer: "徐立信", event_date: null, title: "交通違規拖吊爭議" };
  assert.deepStrictEqual(leadTemplateAnswer(base, [B, E], [], {}, councilorQ)[0], {
    text: "本頁有 1 筆徐立信議員的書面質詢，最近一筆是 日期未標示「交通違規拖吊爭議」。",
    record_ids: [17],
  });
});

test("written scoping does not apply when council Q&A records exist", () => {
  const mixed = [A, { id: 21, kind: "council_qa", proposer: "徐立信", event_date: "2026-01-02", title: "詐騙" }];
  const lead = leadTemplateAnswer(base, mixed, [], {}, councilorQ)[0];
  assert.ok(lead.text.startsWith("本頁有 1 筆議會"));
});
