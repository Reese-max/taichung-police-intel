import { test } from "node:test";
import assert from "node:assert/strict";
import { withoutReviewMeetings, councilCatalogSpeakerSentence } from "../../../workers/query-gateway/src/national-forecast.js";
import { catalogLatestMeetingLeadSentence, catalogEveryMeetingLeadSentence } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const SURNAMES = "王李張陳林黃吳劉蔡楊許鄭謝郭洪邱曾廖賴周";
const NAMES = [...SURNAMES].map(surname => `${surname}明某`);
const CASE = "質詢答復譯文稿（警消衛環）";

const REVIEW = { id: 1, kind: "council_transcript", title: "115/10/16 警消衛環委員會分組審查", proposer: "張美玲", event_date: "2026-10-16", case_number: CASE };
const BIZ1 = { id: 2, kind: "council_transcript", title: "115/09/24 警消衛環部門業務質詢", proposer: NAMES.join("、"), event_date: "2026-09-24", case_number: CASE };
const BIZ2 = { id: 3, kind: "council_transcript", title: "115/04/20 警消衛環部門業務質詢", proposer: `${NAMES[0]}、周玉華`, event_date: "2026-04-20", case_number: CASE };
const records = [REVIEW, BIZ1, BIZ2];

const q1 = "高雄市議會最近一次警消衛環部門業務質詢是哪一天？有哪些議員發言？";

test("business-interpellation questions skip 分組審查 meetings and list every councilor", () => {
  const lead = catalogLatestMeetingLeadSentence(records, q1);
  assert.ok(lead.text.startsWith("最近一次是 2026-09-24"));
  for (const name of NAMES) assert.ok(lead.text.includes(name));
  assert.ok(!lead.text.includes("張美玲"));
  assert.ok(!lead.text.includes("等 20 位"));
  assert.deepEqual(lead.record_ids, [2]);
});

test("questions without 業務質詢 still answer the newest meeting", () => {
  const lead = catalogLatestMeetingLeadSentence(records, "高雄市議會最近一次質詢有哪些議員？");
  assert.ok(lead.text.startsWith("最近一次是 2026-10-16"));
});

test("a page holding only review meetings still gets an answer", () => {
  const lead = catalogLatestMeetingLeadSentence([REVIEW], q1);
  assert.ok(lead.text.startsWith("最近一次是 2026-10-16"));
});

test("every-meeting lead counts only 業務質詢 days and names the shared councilor", () => {
  const lead = catalogEveryMeetingLeadSentence(records, "高雄市議會哪幾位議員每次警消衛環業務質詢都會發言？");
  assert.ok(lead.text.includes("2 個質詢日"));
  assert.ok(lead.text.includes(NAMES[0]));
  assert.deepEqual(lead.record_ids, [2, 3]);
});

test("speaker sentence skips review meetings too", () => {
  const lead = councilCatalogSpeakerSentence(records, q1);
  assert.ok(lead !== null);
  assert.ok(!lead.text.includes("2026-10-16"));
});

test("withoutReviewMeetings passes through non-array input", () => {
  assert.strictEqual(withoutReviewMeetings(null, "業務質詢"), null);
});
