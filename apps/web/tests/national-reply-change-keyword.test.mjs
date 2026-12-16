import test from "node:test";
import assert from "node:assert/strict";

const { replyChangeLeadSentence } = await import(new URL("../../../workers/query-gateway/src/national-reply-change-lead.js", import.meta.url));
const { leadTemplateAnswer } = await import(new URL("../../../workers/query-gateway/src/national-lead.js", import.meta.url));

const A = { id: 21, kind: "council_qa", event_date: "2022-03-01", title: "酒駕取締", outcome: "加強取締酒駕" };
const B = { id: 22, kind: "council_qa", event_date: "2025-08-01", title: "酒駕取締", outcome: "已增加攔檢點" };
const C = { id: 23, kind: "council_qa", event_date: "2021-01-05", title: "路口監視器", outcome: "評估增設" };
const D = { id: 24, kind: "council_qa", event_date: "2026-02-02", title: "詐騙宣導", outcome: "持續宣導" };

const Q = "臺中市警察局對酒駕取締的質詢怎麼答？前後說法一致嗎？";

test("keyword narrows comparison to replies whose title matches", () => {
  assert.deepEqual(replyChangeLeadSentence([A, B, C, D], Q, "酒駕取締"), {
    text: "警察局最早一次答復在 2022-03-01，答「加強取締酒駕」；最近一次在 2025-08-01，答「已增加攔檢點」。",
    record_ids: [21, 22],
  });
});

test("without a keyword the earliest and latest replies are compared as before", () => {
  assert.deepEqual(replyChangeLeadSentence([A, B, C, D], Q).record_ids, [23, 24]);
});

test("whitespace-separated keyword terms must all appear in the title", () => {
  assert.deepEqual(replyChangeLeadSentence([A, B, C, D], Q, "酒駕 取締").record_ids, [21, 22]);
});

test("keyword matching no title falls back to all candidates", () => {
  assert.deepEqual(replyChangeLeadSentence([A, B, C, D], Q, "機車").record_ids, [23, 24]);
});

test("keyword narrowing to a single day uses the single-day sentence", () => {
  assert.deepEqual(replyChangeLeadSentence([A, B, C, D], Q, "監視器"), {
    text: "警察局在本頁只有 2021-01-05 這一天的答復，無法比對前後說法是否一致；當天答「評估增設」。",
    record_ids: [23],
  });
});

test("invalid keywords are ignored", () => {
  assert.deepEqual(replyChangeLeadSentence([A, B, C, D], Q, "酒駕取締酒駕取締酒駕取締").record_ids, [23, 24]);
  assert.deepEqual(replyChangeLeadSentence([A, B, C, D], Q, "「酒駕」").record_ids, [23, 24]);
});

test("leadTemplateAnswer passes the query keyword to the change lead", () => {
  const sentences = [{ text: "共找到 4 筆。", record_ids: [] }];
  assert.deepEqual(leadTemplateAnswer(sentences, [A, B, C, D], [], { q: "酒駕取締" }, Q)[0].record_ids, [21, 22]);
});
