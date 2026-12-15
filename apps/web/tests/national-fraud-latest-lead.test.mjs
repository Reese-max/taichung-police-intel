import { test } from "node:test";
import assert from "node:assert/strict";
import { fraudLatestLeadSentence, applyOfficialLatestLead } from "../../../workers/query-gateway/src/national-official-lead.js";

const fraudRecords = [
  { id: 1, kind: "fraud_statistic", title: "打詐儀錶板執行成效（115年8月）：查緝詐欺集團10團、50人，查扣不法所得金額100，攔阻金額200", event_date: null },
  { id: 2, kind: "fraud_statistic", title: "打詐儀錶板執行成效（115年10月）：查緝詐欺集團12團、80人，查扣不法所得金額300，攔阻金額500", event_date: null },
  { id: 3, kind: "fraud_statistic", title: "打詐儀錶板執行成效（114年12月）：查緝詐欺集團8團、40人，查扣不法所得金額80，攔阻金額90", event_date: null },
  { id: 4, kind: "fraud_statistic", title: "打詐儀錶板執行成效（115年9月）：查緝詐欺集團9團、45人，查扣不法所得金額90，攔阻金額100", event_date: null },
];

test("fraud latest lead picks the newest month and lists two earlier months", () => {
  assert.deepEqual(fraudLatestLeadSentence(fraudRecords), {
    text: `本頁最新的打詐執行成效：${fraudRecords[1].title}；較早另列 115年9月、115年8月。`,
    record_ids: [2, 4, 1],
  });
});

test("fraud latest lead with a single record has no earlier-months clause", () => {
  const record = { id: 7, kind: "fraud_statistic", title: "打詐儀錶板執行成效（115年10月）：查緝詐欺集團12團、80人", event_date: null };
  assert.deepEqual(fraudLatestLeadSentence([record]), {
    text: `本頁最新的打詐執行成效：${record.title}。`,
    record_ids: [7],
  });
});

test("fraud latest lead returns null for ineligible input", () => {
  assert.equal(fraudLatestLeadSentence(null), null);
  assert.equal(fraudLatestLeadSentence("records"), null);
  assert.equal(fraudLatestLeadSentence([]), null);
  assert.equal(fraudLatestLeadSentence([
    { id: 1, kind: "police_law_order", title: "辦法", event_date: "2026-12-09" },
    { id: 2, kind: "council_qa", title: "質詢（115年10月）", event_date: null },
  ]), null);
  assert.equal(fraudLatestLeadSentence([
    { id: 1, kind: "fraud_statistic", title: "打詐儀錶板執行成效：查緝詐欺集團12團", event_date: null },
  ]), null);
  assert.equal(fraudLatestLeadSentence([
    { id: 1, kind: "fraud_statistic", title: "打詐儀錶板執行成效（115年13月）：查緝詐欺集團12團", event_date: null },
  ]), null);
});

test("fraud latest lead dedupes by id keeping the first occurrence", () => {
  const first = { id: 1, kind: "fraud_statistic", title: "打詐儀錶板執行成效（115年8月）：第一筆", event_date: null };
  const lead = fraudLatestLeadSentence([
    first,
    { id: 1, kind: "fraud_statistic", title: "打詐儀錶板執行成效（115年12月）：重複標題", event_date: null },
  ]);
  assert.deepEqual(lead, { text: `本頁最新的打詐執行成效：${first.title}。`, record_ids: [1] });
});

test("fraud latest lead reserves an id before matching the title", () => {
  assert.equal(fraudLatestLeadSentence([
    { id: 1, kind: "fraud_statistic", title: "打詐儀錶板執行成效：查緝詐欺集團12團", event_date: null },
    { id: 1, kind: "fraud_statistic", title: "打詐儀錶板執行成效（115年12月）：重複標題", event_date: null },
  ]), null);
});

test("applyOfficialLatestLead falls back to the fraud lead when no dated record exists", () => {
  const tail = { text: "其他", record_ids: [2] };
  const sentences = [{ text: "相關紀錄包括「x」。", record_ids: [1] }, tail];
  const result = applyOfficialLatestLead(sentences, fraudRecords);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], fraudLatestLeadSentence(fraudRecords));
  assert.strictEqual(result[1], tail);
});

test("applyOfficialLatestLead prefers a dated official record over the fraud lead", () => {
  const records = [
    ...fraudRecords,
    { id: 9, kind: "police_law_order", title: "修正辦法", event_date: "2026-12-11" },
  ];
  const sentences = [{ text: "相關紀錄包括「x」。", record_ids: [1] }];
  const result = applyOfficialLatestLead(sentences, records);
  assert.ok(result[0].text.startsWith("本頁日期最新的官方紀錄："));
});
