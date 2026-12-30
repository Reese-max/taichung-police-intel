import { test } from "node:test";
import assert from "node:assert/strict";
import { withoutReviewMeetings, CATALOG_EVERY_DATE_PREFIX } from "../../../workers/query-gateway/src/national-forecast.js";
import { catalogEveryMeetingLeadSentence, applyCatalogEveryMeetingLead, isCatalogSessionLead } from "../../../workers/query-gateway/src/national-forecast-lead.js";
import { applyCouncilPool } from "../../../workers/query-gateway/src/national-council-pool.js";

const CASE = "質詢答復譯文稿（警消衛環）";
const TAIL = "警消衛環部門業務報告與質詢";
const QUESTION = "高雄市議會有哪些議員每次業務質詢都會發言？";

function catalogRecords() {
  let id = 0;
  const rec = (session, meeting, proposer, day) => ({
    id: ++id, kind: "council_transcript",
    title: `${session}第${meeting}次會議--${TAIL}`,
    proposer, event_date: day, case_number: CASE,
  });
  return [
    rec("第4屆第6次定期大會", 10, "王大同", "2026-03-10"),
    rec("第4屆第6次定期大會", 11, "林小華", "2026-03-11"),
    rec("第4屆第7次定期大會", 15, "王大同", "2026-06-09"),
    rec("第4屆第7次定期大會", 16, "林小華", "2026-06-10"),
    rec("第4屆第8次定期大會", 22, "王大同", "2026-09-22"),
    rec("第4屆第8次定期大會", 23, "林小華、陳志明", "2026-09-23"),
  ];
}

test("session lead names councilors listed in every council session", () => {
  const lead = catalogEveryMeetingLeadSentence(catalogRecords(), QUESTION);
  assert.ok(lead.text.startsWith("本頁 3 個會期（第4屆第6次定期大會 至 第4屆第8次定期大會）每個會期都列名的議員："));
  assert.ok(lead.text.includes("王大同"));
  assert.ok(lead.text.includes("林小華"));
  assert.ok(!lead.text.includes("陳志明"));
  assert.ok(!lead.text.includes("質詢日"));
  assert.ok(!lead.text.includes("警消衛環部門業務報告與質詢"));
  assert.ok(isCatalogSessionLead(lead.text));
  assert.deepEqual(lead.record_ids, [1, 2, 3, 4, 5, 6]);
});

test("session lead ranks councilors by session count when none is everywhere", () => {
  const records = catalogRecords();
  records[1].proposer = "郭小文";
  records[2].proposer = "何大同";
  const lead = catalogEveryMeetingLeadSentence(records, QUESTION);
  assert.ok(lead.text.includes("沒有議員在每個會期都列名"));
  assert.ok(lead.text.includes("王大同（2 個會期）"));
});

test("reading meetings are dropped for business-interpellation questions", () => {
  const reading = { id: 99, kind: "council_transcript", title: "第4屆第8次定期大會第40次會議--二、三讀會", proposer: "張美玲", event_date: "2026-09-30", case_number: CASE };
  const lead = catalogEveryMeetingLeadSentence([...catalogRecords(), reading], QUESTION);
  assert.ok(!lead.text.includes("張美玲"));
  assert.ok(!lead.record_ids.includes(99));
  const filtered = withoutReviewMeetings([...catalogRecords(), reading], QUESTION);
  assert.ok(!filtered.some(record => record.id === 99));
  const both = { id: 100, kind: "council_transcript", title: "第4屆第8次定期大會第41次會議--二、三讀會及質詢", proposer: "張美玲", event_date: "2026-10-01", case_number: CASE };
  assert.ok(withoutReviewMeetings([both], QUESTION).some(record => record.id === 100));
});

test("records without a session label are reported but not counted", () => {
  const unlabeled = { id: 50, kind: "council_transcript", title: "警消衛環部門業務報告與質詢", proposer: "趙大同", event_date: "2026-09-25", case_number: CASE };
  const lead = catalogEveryMeetingLeadSentence([...catalogRecords(), unlabeled], QUESTION);
  assert.ok(lead.text.includes("另有 1 筆未標示會期，未計入"));
  assert.ok(!lead.text.includes("趙大同"));
});

test("more drops the oldest session and needs at least two left", () => {
  const lead = catalogEveryMeetingLeadSentence(catalogRecords(), QUESTION, { more: true });
  assert.ok(lead.text.startsWith("本頁 2 個會期（第4屆第7次定期大會 至 第4屆第8次定期大會）"));
  const two = catalogRecords().filter(record => !record.title.startsWith("第4屆第8次"));
  assert.equal(catalogEveryMeetingLeadSentence(two, QUESTION, { more: true }), null);
});

test("day-worded questions and unlabeled titles keep the day-based text", () => {
  const perMeeting = catalogEveryMeetingLeadSentence(catalogRecords(), "高雄市議會哪些議員每次、每一場業務質詢都會發言？");
  assert.ok(perMeeting.text.includes("質詢日"));
  const unlabeled = catalogRecords().map((record, index) => ({ ...record, title: `目錄紀錄${index}` }));
  const lead = catalogEveryMeetingLeadSentence(unlabeled, QUESTION);
  assert.ok(lead.text.includes("質詢日"));
});

test("applyCouncilPool swaps the page lead for the pooled session lead", () => {
  const all = catalogRecords();
  const pageRecords = all.slice(2);
  const pageLead = catalogEveryMeetingLeadSentence(pageRecords, QUESTION);
  const daySentence = { text: `${CATALOG_EVERY_DATE_PREFIX}共 4 個日期（2026-06-09 至 2026-09-23），每個日期都列名的議員：王大同、林小華。`, record_ids: [] };
  const { sentences, extras } = applyCouncilPool([pageLead, daySentence], pageRecords, all, QUESTION, { more: false });
  assert.ok(sentences[0].text.startsWith("本次查詢 3 個會期"));
  assert.ok(!sentences.some(sentence => sentence.text === pageLead.text));
  assert.ok(!sentences.some(sentence => typeof sentence.text === "string" && sentence.text.startsWith(CATALOG_EVERY_DATE_PREFIX)));
  assert.ok(sentences.some(sentence => typeof sentence.text === "string" && sentence.text.startsWith("以上統計本次查詢")));
  const allowed = new Set([...pageRecords.map(record => record.id), ...extras.map(record => record.id)]);
  for (const id of sentences[0].record_ids) assert.ok(allowed.has(id), `cited id ${id} missing`);
});

test("apply drops the every-date sentence only for a session lead", () => {
  const daySentence = { text: `${CATALOG_EVERY_DATE_PREFIX}共 4 個日期（x），每個日期都列名的議員：王大同。`, record_ids: [] };
  const generic = { text: "相關紀錄包括下列幾筆。", record_ids: [] };
  const sessionResult = applyCatalogEveryMeetingLead([generic, daySentence], catalogRecords(), QUESTION);
  assert.ok(isCatalogSessionLead(sessionResult[0].text));
  assert.equal(sessionResult.length, 1);
  const dayRecords = catalogRecords().map((record, index) => ({ ...record, title: `目錄紀錄${index}` }));
  const dayResult = applyCatalogEveryMeetingLead([generic, daySentence], dayRecords, QUESTION);
  assert.ok(dayResult[0].text.includes("質詢日"));
  assert.ok(dayResult.some(sentence => sentence.text.startsWith(CATALOG_EVERY_DATE_PREFIX)));
});
